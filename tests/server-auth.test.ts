// S1.2: identity and limits: the admin key, invites with the key in the link's fragment, X-HM-Key, /api/me,
// revoke/rekey, token buckets, body caps, the local-only admin endpoint and its CLI. Temp folders, an injected clock.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { request, type OutgoingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { adminCall, runAdmin } from '../server/admin';
import { startServer, type ServerApp } from '../server/app';
import { ADMIN_KEY, adminKeyFile, PLAYER_KEY, sameDigest, sha256 } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { Buckets, RULES } from '../server/limits';

const tmp = mkdtempSync(join(tmpdir(), 'hm-auth-'));
const dataDir = join(tmp, 'home', 'data');
let clock = 1_700_000_000_000;
let app: ServerApp;
let config: ServerConfig;
let adminKey: string;
const quiet = { log: () => {}, now: () => clock };

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: { ok: boolean; error?: string; [k: string]: unknown };
}

/** A raw HTTP request on the public port, or on the admin endpoint with `admin: true`. */
function call(
  path: string,
  o: { method?: string; headers?: OutgoingHttpHeaders; body?: string | Buffer; admin?: boolean; open?: boolean } = {},
): Promise<Reply> {
  return new Promise((ok, fail) => {
    const where = o.admin ? { socketPath: app.adminPath } : { host: '127.0.0.1', port: app.port };
    const req = request({ ...where, path, method: o.method ?? 'GET', headers: o.headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (text += c));
      res.on('end', () => {
        req.destroy();
        ok({ status: res.statusCode ?? 0, headers: res.headers, body: JSON.parse(text) });
      });
    });
    req.on('error', (e) => fail(e));
    if (o.body !== undefined) req.write(o.body);
    if (o.open) req.flushHeaders(); // leave the body unfinished: the server must answer without reading it all
    else req.end();
  });
}
/** An admin call with the admin key; the clock moves a second so the admin bucket (2/s) never runs dry in tests. */
const admin = (path: string, o: Parameters<typeof call>[1] = {}) => {
  clock += 1000;
  return call(path, { ...o, admin: true, headers: { 'X-HM-Admin': adminKey, ...o.headers } });
};
const json = (body: unknown): { method: string; body: string; headers: OutgoingHttpHeaders } => {
  const text = JSON.stringify(body);
  return { method: 'POST', body: text, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } };
};
const invite = async (label: string) => {
  const r = await admin('/api/admin/invites', json({ label }));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const link = String(r.body.link);
  return { id: (r.body.player as { id: string }).id, link, key: link.split('#k=')[1] };
};
const me = (key?: string) => call('/api/me', { headers: key === undefined ? {} : { 'X-HM-Key': key } });
const cli = (args: string[], out: string[]) => {
  clock += 5000;
  return runAdmin(args, (l) => out.push(l), { env: { HM_DATA_DIR: dataDir }, home: join(tmp, 'home'), appRoot: join(tmp, 'app'), cwd: tmp });
};

beforeAll(async () => {
  mkdirSync(join(tmp, 'app'), { recursive: true });
  config = { ...defaultConfig(join(tmp, 'home'), join(tmp, 'app')), port: 0, dataDir, buildDir: join(tmp, 'app', 'dist') };
  app = await startServer(config, quiet);
  adminKey = readFileSync(adminKeyFile(dataDir), 'utf8').trim();
});
afterAll(async () => {
  await app?.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe('home server identity and limits (S1.2)', () => {
  it('creates an admin key once, and invites carry the player key in the link fragment', async () => {
    expect(adminKey).toMatch(ADMIN_KEY);
    if (process.platform !== 'win32') expect(statSync(adminKeyFile(dataDir)).mode & 0o777).toBe(0o600);
    const { id, link, key } = await invite('Émile');
    expect(id).toMatch(/^p_[a-z2-7]{10}$/);
    expect(link).toMatch(new RegExp(`^http://127\\.0\\.0\\.1:${app.port}/#k=hm1_[A-Za-z0-9_-]{43}$`));
    expect(key).toMatch(PLAYER_KEY);
    const r = await me(key);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, player: { id, label: 'Émile', realm: 'main', createdAt: clock } });
    expect(r.headers['cache-control']).toBe('no-store');
    const status = await call('/status');
    expect(status.body.players).toEqual({ total: 1, online: 1 }); // numbers only: no label, no id
    expect(JSON.stringify(status.body)).not.toMatch(/Émile|p_/);
  });

  it('answers 401 for a missing, malformed, unknown or revoked key; rekey gives a new working link', async () => {
    clock += 600_000; // a full failed-auth bucket
    const { id, key } = await invite('Ana');
    for (const bad of [undefined, '', 'hm1_short', key + 'x', 'hm1_' + 'A'.repeat(43), `${key}, ${key}`]) {
      const r = await me(bad);
      expect(r.status, String(bad)).toBe(401);
      expect(r.body).toEqual({ ok: false, error: 'unauthorized' });
    }
    expect((await admin(`/api/admin/players/${id}/revoke`, { method: 'POST' })).body).toEqual({ ok: true });
    expect((await me(key)).status).toBe(401);
    const list = await admin('/api/admin/players');
    expect((list.body.players as { id: string; revoked: boolean }[]).find((p) => p.id === id)?.revoked).toBe(true);
    const rekey = await admin(`/api/admin/players/${id}/rekey`, { method: 'POST' });
    const fresh = String(rekey.body.link).split('#k=')[1];
    expect(fresh).toMatch(PLAYER_KEY);
    expect((await me(fresh)).status).toBe(200);
    expect((await me(key)).status).toBe(401);
    expect((await admin('/api/admin/players/p_aaaaaaaaaa/revoke', { method: 'POST' })).status).toBe(404);
    expect((await admin('/api/admin/players/%zz/rekey', { method: 'POST' })).status).toBe(400);
  });

  it('rate-limits with token buckets: 429 with Retry-After, and failed keys never block a valid one', async () => {
    clock += 600_000;
    const { key } = await invite('Busy');
    for (let i = 0; i < RULES.api.burst; i++) expect((await me(key)).status).toBe(200);
    const limited = await me(key);
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('1');
    expect(limited.body).toEqual({ ok: false, error: 'rate_limited', retryInS: 1 });
    clock += 1000;
    expect((await me(key)).status).toBe(200);

    const unknown = 'hm1_' + 'B'.repeat(43);
    for (let i = 0; i < RULES.authFail.burst; i++) expect((await me(unknown)).status).toBe(401);
    const blocked = await me(unknown);
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('6'); // 10 a minute: one back every 6 s
    expect((await me(key)).status).toBe(200);

    // the bucket itself
    let t = 0;
    const b = new Buckets(() => t);
    const rule = { perS: 0.1, burst: 1 };
    expect(b.take('k', rule)).toEqual({ ok: true, retryInS: 0 });
    expect(b.take('k', rule)).toEqual({ ok: false, retryInS: 10 });
    t = 9000;
    expect(b.take('k', rule).ok).toBe(false);
    t = 10_000;
    expect(b.take('k', rule).ok).toBe(true);
  });

  it('caps bodies before parsing: 413 on Content-Length and while streaming, 415 for non-JSON, 400 for bad input', async () => {
    const r415 = await admin('/api/admin/invites', { method: 'POST', body: 'label=x', headers: { 'Content-Type': 'text/plain' } });
    expect(r415.status).toBe(415);
    expect(r415.body.error).toBe('unsupported_media');
    const declared = await admin('/api/admin/invites', {
      method: 'POST',
      open: true,
      headers: { 'Content-Type': 'application/json', 'Content-Length': 10_000_000 },
    });
    expect(declared.status).toBe(413);
    expect(declared.body.error).toBe('too_large');
    const streamed = await admin('/api/admin/invites', {
      method: 'POST',
      open: true,
      body: Buffer.alloc(70_000, 0x20),
      headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
    });
    expect(streamed.status).toBe(413);
    for (const [body, field] of [
      ['{"label":', 'body'],
      [JSON.stringify({ label: 'ok', admin: true }), 'body'],
      [JSON.stringify(['x']), 'body'],
      [JSON.stringify({ label: 'x'.repeat(25) }), 'label'],
      [JSON.stringify({ label: ' padded' }), 'label'],
      [JSON.stringify({ label: 'bell\u0007' }), 'label'],
      [JSON.stringify({ label: 'rtl‮' }), 'label'],
      [JSON.stringify({ label: 7 }), 'label'],
    ] as const) {
      const r = await admin('/api/admin/invites', { method: 'POST', body, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
      expect(r.status, body).toBe(400);
      expect(r.body, body).toEqual({ ok: false, error: 'bad_request', field });
    }
  });

  it('serves admin routes only on the local endpoint, never through a proxy or the public port', async () => {
    // the public port (what the tunnel forwards): admin routes do not exist there, even with the right key
    for (const headers of [{ 'X-HM-Admin': adminKey }, { 'X-HM-Admin': adminKey, 'X-Forwarded-For': '127.0.0.1' }]) {
      expect((await call('/api/admin/players', { headers })).status).toBe(404);
      expect((await call('/api/admin/invites', { ...json({ label: 'x' }), headers: { ...json({ label: 'x' }).headers, ...headers } })).status).toBe(404);
    }
    // the local endpoint refuses anything that came through a proxy
    for (const proxy of [
      { 'X-Forwarded-For': '203.0.113.9' },
      { 'X-Forwarded-Host': 'realm.example.test' },
      { Forwarded: 'for=203.0.113.9' },
      { Via: '1.1 tunnel' },
      { 'CF-Connecting-IP': '203.0.113.9' },
    ]) {
      const r = await admin('/api/admin/players', { headers: proxy });
      expect(r.status, JSON.stringify(proxy)).toBe(403);
      expect(r.body.error).toBe('forbidden');
    }
    // and needs the admin key
    clock += 600_000;
    expect((await call('/api/admin/players', { admin: true })).status).toBe(401);
    expect((await call('/api/admin/players', { admin: true, headers: { 'X-HM-Admin': 'hma_' + 'x'.repeat(43) } })).status).toBe(401);
    expect((await admin('/api/admin/players')).status).toBe(200);
    // it serves nothing but admin routes
    expect((await admin('/api/me')).status).toBe(404);
    expect((await admin('/status')).status).toBe(404);
  });

  it('stores keys only as hashes and compares digests in constant time', async () => {
    const { key } = await invite('Hashed');
    await app.close();
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d, { withFileTypes: true })) {
        if (f.isDirectory()) walk(join(d, f.name));
        else files.push(join(d, f.name));
      }
    };
    walk(dataDir);
    let hashes = 0;
    for (const f of files) {
      if (f === adminKeyFile(dataDir)) continue;
      const raw = readFileSync(f);
      const text = f.endsWith('.gz') ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
      expect(text, f).not.toContain('hm1_');
      expect(text, f).not.toContain(adminKey);
      if (text.includes(sha256(key).toString('hex'))) hashes++;
    }
    expect(hashes).toBeGreaterThan(0);
    expect(sameDigest(sha256('a'), sha256('a'))).toBe(true);
    expect(sameDigest(sha256('a'), sha256('b'))).toBe(false);
    expect(sameDigest(sha256('a'), Buffer.alloc(3))).toBe(false); // different lengths: false, never a throw
    const src = readFileSync(join(__dirname, '..', 'server', 'auth.ts'), 'utf8');
    expect(src).toMatch(/timingSafeEqual\(a, b\)/);
    expect(src.match(/sameDigest\(/g)?.length).toBeGreaterThanOrEqual(3); // the helper, player keys, admin key

    // a restart reads the index back: the same key still works
    app = await startServer(config, quiet);
    expect((await me(key)).status).toBe(200);
  });

  it('has an admin CLI that invites, lists, revokes and rekeys through the local endpoint', async () => {
    const out: string[] = [];
    expect(await cli(['invite', 'Cli Friend'], out)).toBe(0);
    const link = out.find((l) => l.includes('#k='))!;
    const key = link.split('#k=')[1];
    expect((await me(key)).status).toBe(200);
    const id = (await me(key)).body.player as { id: string };
    out.length = 0;
    expect(await cli(['players'], out)).toBe(0);
    expect(out.some((l) => l.startsWith(id.id) && l.includes('Cli Friend'))).toBe(true);
    expect(await cli(['revoke', id.id], out)).toBe(0);
    expect((await me(key)).status).toBe(401);
    out.length = 0;
    expect(await cli(['rekey', id.id, '--config', join(tmp, 'none.json')], out)).toBe(2); // a missing config file
    expect(await cli(['rekey', id.id], out)).toBe(0);
    expect((await me(out.find((l) => l.includes('#k='))!.split('#k=')[1])).status).toBe(200);
    out.length = 0;
    expect(await cli(['revoke', 'p_aaaaaaaaaa'], out)).toBe(1);
    expect(out).toEqual(['error: not_found']);
    expect(await cli(['nope'], out)).toBe(2);
    expect(await cli(['invite'], out)).toBe(2);
    // no server on that data folder
    out.length = 0;
    const code = await runAdmin(['players'], (l) => out.push(l), { env: { HM_DATA_DIR: join(tmp, 'other') }, home: tmp, appRoot: join(tmp, 'app'), cwd: tmp });
    expect(code).toBe(1);
    expect(out[0]).toMatch(/no server is running/);
    await expect(adminCall(join(tmp, 'other'), 'GET', '/api/admin/players')).rejects.toThrow();
  });
});
