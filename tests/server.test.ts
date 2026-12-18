// S1.0: the home server in-process on a free port, with a fixture client build in a temp folder.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StatusBody } from '../server/api';
import { startServer, type ServerApp } from '../server/app';
import { defaultConfig } from '../server/config';
import { resolveStatic } from '../server/static';

let tmp: string;
let app: ServerApp;
const SECRET = 'top-secret-outside-the-build';

/** A raw request: the path goes out exactly as written (fetch would normalise dot segments). */
function raw(path: string, method = 'GET'): Promise<{ status: number; type: string; body: string }> {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: app.port, path, method }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => ok({ status: res.statusCode ?? 0, type: String(res.headers['content-type'] ?? ''), body }));
    });
    req.on('error', fail);
    req.end();
  });
}

beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'hm-server-'));
  const dist = join(tmp, 'app', 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>fixture</title><p>fixture-index</p>');
  writeFileSync(join(dist, 'assets', 'main-abc123.js'), 'console.log("fixture");');
  writeFileSync(join(dist, 'assets', 'style.css'), 'body{}');
  writeFileSync(join(dist, '.hidden'), SECRET);
  writeFileSync(join(tmp, 'app', 'secret.txt'), SECRET);
  writeFileSync(join(tmp, 'secret.txt'), SECRET);
  const config = { ...defaultConfig(tmp, join(tmp, 'app')), port: 0, buildDir: dist, dataDir: join(tmp, 'home', 'data') };
  app = await startServer(config, { log: () => {} });
});

afterAll(async () => {
  await app?.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe('home server S1.0', () => {
  it('creates the data folder and listens on a free port', () => {
    expect(existsSync(join(tmp, 'home', 'data'))).toBe(true);
    expect(app.port).toBeGreaterThan(0);
  });

  it('answers /status with numbers only', async () => {
    const res = await fetch(`${app.url}/status`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    const body = (await res.json()) as StatusBody;
    // the S1.0 keys; later tickets add their own blocks (S1.6's full shape: tests/server-ops.test.ts)
    expect(Object.keys(body)).toEqual(expect.arrayContaining(['memMB', 'ok', 'players', 'uptimeS', 'version']));
    expect(body.players).toEqual({ total: 0, online: 0 });
    expect(body.ok).toBe(true);
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(Number.isInteger(body.uptimeS) && body.uptimeS >= 0).toBe(true);
    expect(body.memMB.rss).toBeGreaterThan(0);
    expect(body.memMB.heapUsed).toBeGreaterThan(0);
  });

  it('answers /api/health, and a JSON 404 or 405 for anything else under /api', async () => {
    expect(await (await fetch(`${app.url}/api/health`)).json()).toEqual({ ok: true });
    for (const path of ['/api/nope', '/api', '/api/health/x', '/ws']) {
      const r = await raw(path);
      expect(r.status, path).toBe(404);
      expect(r.type).toMatch(/application\/json/);
      expect(JSON.parse(r.body)).toEqual({ ok: false, error: 'not_found' });
    }
    const post = await raw('/api/health', 'POST');
    expect(post.status).toBe(405);
    expect(JSON.parse(post.body).error).toBe('method_not_allowed');
  });

  it('serves the client build with MIME types, and index.html for app routes', async () => {
    const index = await fetch(`${app.url}/`);
    expect(index.status).toBe(200);
    expect(index.headers.get('content-type')).toMatch(/text\/html/);
    expect(await index.text()).toContain('fixture-index');
    expect(index.headers.get('cache-control')).toBe('no-cache');
    expect(index.headers.get('referrer-policy')).toBe('no-referrer');

    const js = await fetch(`${app.url}/assets/main-abc123.js?v=1`);
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toMatch(/text\/javascript/);
    expect(js.headers.get('cache-control')).toMatch(/immutable/);
    expect((await fetch(`${app.url}/assets/style.css`)).headers.get('content-type')).toMatch(/text\/css/);

    // an app route without an extension is the page itself; a missing asset is a real 404, never HTML
    const route = await raw('/join/somewhere');
    expect(route.status).toBe(200);
    expect(route.body).toContain('fixture-index');
    const missing = await raw('/assets/missing.js');
    expect(missing.status).toBe(404);
    expect(missing.body).not.toContain('fixture-index');
    expect((await raw('/', 'POST')).status).toBe(405);
    expect((await raw('/', 'HEAD')).status).toBe(200);
  });

  it('never serves a file outside the build folder', async () => {
    const attempts = [
      '/../secret.txt',
      '/../../secret.txt',
      '/..%2fsecret.txt',
      '/..%2f..%2fsecret.txt',
      '/assets/..%2f..%2fsecret.txt',
      '/%2e%2e/%2e%2e/secret.txt',
      '/..%5c..%5csecret.txt',
      '/assets/..\\..\\secret.txt',
      '/C:%5cWindows%5cwin.ini',
      '/index.html::$DATA',
      '/.hidden',
      '/con',
      '/%00index.html',
      '/%E0%A4%A',
    ];
    for (const path of attempts) {
      const r = await raw(path);
      expect([400, 403, 404], path).toContain(r.status);
      expect(r.body, path).not.toContain(SECRET);
    }
    expect((await raw('/' + 'a'.repeat(3000))).status).toBe(414);
  });

  it('resolves paths inside the root only', () => {
    const root = join(tmp, 'app', 'dist');
    expect(resolveStatic(root, '/')).toEqual({ file: join(root, 'index.html') });
    expect(resolveStatic(root, '/assets/a.js')).toEqual({ file: join(root, 'assets', 'a.js') });
    expect(resolveStatic(root, '/a/../../x')).toEqual({ status: 403 });
    expect(resolveStatic(root, '/%2e%2e%5cx')).toEqual({ status: 403 });
    expect(resolveStatic(root, '/%zz')).toEqual({ status: 400 });
  });

  it('closes cleanly, and twice is fine', async () => {
    const other = await startServer({ ...defaultConfig(tmp, join(tmp, 'app')), port: 0, dataDir: join(tmp, 'd2') }, { log: () => {} });
    const lines: string[] = [];
    const third = await startServer(
      { ...defaultConfig(tmp, join(tmp, 'app')), port: 0, dataDir: join(tmp, 'd3'), buildDir: join(tmp, 'no-build') },
      { log: (l) => lines.push(l) },
    );
    await Promise.all([other.close(), third.close('SIGINT'), third.close('again')]);
    // a fresh data folder also says where its new admin key is (the path, never the key)
    expect(lines.shift()).toMatch(/^admin key created in .*admin\.key$/);
    expect(lines.length).toBe(2);
    expect(lines[0]).toMatch(/^start v\d+\.\d+\.\d+ http:\/\/127\.0\.0\.1:\d+ /);
    expect(lines[1]).toMatch(/^stop \(SIGINT\) after \d+ s$/);
    // the build folder of that config does not exist: the page says so instead of crashing
    expect(lines[0]).toContain('client=missing');
  });
});
