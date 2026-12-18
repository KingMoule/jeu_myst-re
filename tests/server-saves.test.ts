// S1.3: server mode for the client: the page tag injected into index.html, and the browser realm saved on the server
// per player (GET/PUT /api/save, revs, 409 between two devices, the 4 MB cap, the save bucket). Temp folders, an
// injected clock.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { request, type OutgoingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { SAVE_BODY_LIMIT } from '../server/limits';
import { injectServerMeta, SERVER_META } from '../server/static';

const tmp = mkdtempSync(join(tmpdir(), 'hm-saves-'));
const dataDir = join(tmp, 'home', 'data');
const dist = join(tmp, 'app', 'dist');
const PAGE = '<!doctype html><html><head><title>fixture</title></head><body><p>fixture-index</p></body></html>';
let clock = 1_700_000_000_000;
let app: ServerApp;
let config: ServerConfig;
let adminKey: string;

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  body: { ok: boolean; error?: string; [k: string]: unknown };
}

function call(path: string, o: { method?: string; headers?: OutgoingHttpHeaders; body?: string | Buffer; admin?: boolean; open?: boolean } = {}): Promise<Reply> {
  return new Promise((ok, fail) => {
    const where = o.admin ? { socketPath: app.adminPath } : { host: '127.0.0.1', port: app.port };
    const req = request({ ...where, path, method: o.method ?? 'GET', headers: o.headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (text += c));
      res.on('end', () => {
        req.destroy();
        let body: Reply['body'] = { ok: false };
        try {
          body = JSON.parse(text);
        } catch {
          // a page, not JSON
        }
        ok({ status: res.statusCode ?? 0, headers: res.headers, text, body });
      });
    });
    req.on('error', fail);
    if (o.body !== undefined) req.write(o.body);
    if (o.open) req.flushHeaders(); // leave the body unfinished: the server must answer without reading it all
    else req.end();
  });
}
const send = (method: string, body: unknown, key: string): Parameters<typeof call>[1] => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { method, body: text, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), 'X-HM-Key': key } };
};
const invite = async (label: string) => {
  clock += 1000;
  const text = JSON.stringify({ label });
  const r = await call('/api/admin/invites', {
    admin: true,
    method: 'POST',
    body: text,
    headers: { 'X-HM-Admin': adminKey, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) },
  });
  expect(r.status, r.text).toBe(200);
  return { id: (r.body.player as { id: string }).id, key: String(r.body.link).split('#k=')[1] };
};
const getSave = (key: string) => call('/api/save', { headers: { 'X-HM-Key': key } });
/** A PUT after the save bucket refilled (the clock moves 10 s). */
const putSave = (key: string, baseRev: number | null, packed: string, savedAt = clock) => {
  clock += 10_000;
  return call('/api/save', send('PUT', { baseRev, savedAt, packed }, key));
};

beforeAll(async () => {
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), PAGE);
  writeFileSync(join(dist, 'assets', 'main-abc123.js'), 'console.log("fixture");');
  config = { ...defaultConfig(join(tmp, 'home'), join(tmp, 'app')), port: 0, dataDir, buildDir: dist };
  app = await startServer(config, { log: () => {}, now: () => clock });
  adminKey = readFileSync(adminKeyFile(dataDir), 'utf8').trim();
});
afterAll(async () => {
  await app?.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe('server mode page tag (S1.3)', () => {
  it('injects the tag before </head> in every index.html answer, and nowhere else', async () => {
    for (const path of ['/', '/index.html', '/some/app/route']) {
      const r = await call(path);
      expect(r.status, path).toBe(200);
      expect(r.text).toBe(PAGE.replace('</head>', SERVER_META + '</head>'));
      expect(Number(r.headers['content-length'])).toBe(Buffer.byteLength(r.text));
      expect(r.headers['cache-control']).toBe('no-cache');
    }
    const head = await call('/', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.text).toBe('');
    expect((await call('/assets/main-abc123.js')).text).not.toContain('hm-server');
    // the build on disk keeps no tag: the same dist/ goes to GitHub Pages
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).not.toContain('hm-server');
    expect(readFileSync(join(__dirname, '..', 'index.html'), 'utf8')).not.toContain('hm-server');
  });

  it('serves a replaced index.html at once (cache keyed by mtime and size) and handles odd pages', async () => {
    writeFileSync(join(dist, 'index.html'), PAGE.replace('fixture-index', 'fixture-index-v2'));
    utimesSync(join(dist, 'index.html'), new Date(), new Date(Date.now() + 5000));
    expect((await call('/')).text).toContain('fixture-index-v2' + '</p>');
    expect(injectServerMeta('<p>no head</p>')).toBe(SERVER_META + '<p>no head</p>');
    expect(injectServerMeta('<HEAD></HEAD >')).toBe('<HEAD>' + SERVER_META + '</HEAD >');
    expect(injectServerMeta(injectServerMeta(PAGE))).toBe(injectServerMeta(PAGE));
  });
});

describe('saves on the server (S1.3)', () => {
  it('round trip: no save, first save, read back, next save on the returned rev; players never see each other', async () => {
    const a = await invite('A');
    const b = await invite('B');
    const none = await getSave(a.key);
    expect(none.status).toBe(200);
    expect(none.body).toEqual({ ok: true, rev: null, savedAt: null, packed: null });
    const packed = '{"name":"Rowan","time":12.5,"note":"— wide \u{1F5E1}"}';
    const first = await putSave(a.key, null, packed, 1234);
    expect(first.status, first.text).toBe(200);
    expect(first.body).toEqual({ ok: true, rev: 1 });
    const got = await getSave(a.key);
    expect(got.body).toEqual({ ok: true, rev: 1, savedAt: 1234, packed });
    expect(got.headers['cache-control']).toBe('no-store');
    const second = await putSave(a.key, 1, packed + ' ');
    expect(second.body).toEqual({ ok: true, rev: 2 });
    expect((await getSave(b.key)).body.rev).toBeNull();
    // still there after a restart (the head cache is rebuilt from storage)
    await app.close();
    app = await startServer(config, { log: () => {}, now: () => clock });
    const again = await getSave(a.key);
    expect(again.body.rev).toBe(2);
    expect(again.body.packed).toBe(packed + ' ');
    expect((await putSave(a.key, 2, packed)).body).toEqual({ ok: true, rev: 3 });
  });

  it('answers 409 with the current rev when another device saved in between', async () => {
    const { key } = await invite('Two devices');
    expect((await putSave(key, null, '{"d":"phone"}')).body.rev).toBe(1);
    // both devices loaded rev 1; the phone saves first
    expect((await putSave(key, 1, '{"d":"phone2"}', 5000)).body.rev).toBe(2);
    const pc = await putSave(key, 1, '{"d":"pc"}');
    expect(pc.status).toBe(409);
    expect(pc.body).toEqual({ ok: false, error: 'conflict', rev: 2, savedAt: 5000 });
    // a second "first save" is a conflict too, and nothing was overwritten
    expect((await putSave(key, null, '{"d":"new"}')).status).toBe(409);
    expect((await getSave(key)).body.packed).toBe('{"d":"phone2"}');
    // two saves on the same base sent at once: one wins, the other gets 409
    clock += 20_000;
    const [x, y] = await Promise.all([call('/api/save', send('PUT', { baseRev: 2, savedAt: 1, packed: '{"x":1}' }, key)), call('/api/save', send('PUT', { baseRev: 2, savedAt: 1, packed: '{"y":1}' }, key))]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
  });

  it('caps the body at 4 MB, limits writes to one per 10 s, validates every field', async () => {
    const { key } = await invite('Limits');
    const json = { 'Content-Type': 'application/json', 'X-HM-Key': key };
    clock += 10_000;
    const over = await call('/api/save', { method: 'PUT', open: true, headers: { ...json, 'Content-Length': SAVE_BODY_LIMIT + 1 } });
    expect(over.status).toBe(413);
    expect(over.body.error).toBe('too_large');
    clock += 10_000;
    const streamed = await call('/api/save', { method: 'PUT', open: true, body: Buffer.alloc(SAVE_BODY_LIMIT + 1024, 0x20), headers: { ...json, 'Transfer-Encoding': 'chunked' } });
    expect(streamed.status).toBe(413);
    // a real save of a few MB passes
    const fits = await putSave(key, null, 'y'.repeat(3 * 1024 * 1024));
    expect(fits.status).toBe(200);
    // the save bucket: burst 2, then one per 10 s
    clock += 60_000;
    expect((await call('/api/save', send('PUT', { baseRev: 1, savedAt: 1, packed: '{}' }, key))).status).toBe(200);
    expect((await call('/api/save', send('PUT', { baseRev: 2, savedAt: 1, packed: '{}' }, key))).status).toBe(200);
    const limited = await call('/api/save', send('PUT', { baseRev: 3, savedAt: 1, packed: '{}' }, key));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    for (const bad of [
      { baseRev: -1, savedAt: 1, packed: '{}' },
      { baseRev: 1.5, savedAt: 1, packed: '{}' },
      { baseRev: 3, savedAt: 'now', packed: '{}' },
      { baseRev: 3, savedAt: 1, packed: 7 },
      { baseRev: 3, savedAt: 1, packed: '{}', extra: true },
      { savedAt: 1, packed: '{}' },
    ]) {
      clock += 10_000;
      const v = await call('/api/save', send('PUT', bad, key));
      expect(v.status, JSON.stringify(bad)).toBe(400);
      expect(v.body.error).toBe('bad_request');
    }
    clock += 10_000;
    expect((await call('/api/save', { method: 'PUT', body: '{}', headers: { 'Content-Type': 'text/plain', 'X-HM-Key': key } })).status).toBe(415);
  });

  it('answers 401 for a missing, bad or revoked key, on read and on write', async () => {
    const { id, key } = await invite('Revoked');
    for (const k of [undefined, 'hm1_short', 'hm1_' + 'A'.repeat(43)]) {
      clock += 10_000;
      const headers: OutgoingHttpHeaders = k ? { 'X-HM-Key': k } : {};
      expect((await call('/api/save', { headers })).status).toBe(401);
      expect((await call('/api/save', { ...send('PUT', { baseRev: null, savedAt: 1, packed: '{}' }, k ?? ''), headers: { 'Content-Type': 'application/json', ...headers } })).status).toBe(401);
    }
    clock += 1000;
    const rv = await call(`/api/admin/players/${id}/revoke`, { admin: true, method: 'POST', headers: { 'X-HM-Admin': adminKey } });
    expect(rv.status).toBe(200);
    expect((await getSave(key)).status).toBe(401);
    expect((await putSave(key, null, '{}')).status).toBe(401);
  });
});
