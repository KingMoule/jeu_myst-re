// QA of L2 (docs/design/server-s3.md §4.4): what players type, as hostile input over raw sockets, and the data folder's lock.
// Every server is the test's own (port 0, a temp folder).
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { hostname, tmpdir, uptime } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { L_OUT, L_PLAYER, cleanLine } from '../src/game/realm/talk';
import { PROTO } from '../src/game/realm/wire';
import { VERSION, startServer, type ServerApp, type StartOptions } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import type { RealmOptions } from '../server/realm';
import { lockData } from '../server/storage';

const root = mkdtempSync(join(tmpdir(), 'hm-qal2-'));
const apps: ServerApp[] = [];
afterAll(async () => {
  for (const a of apps) await a.close();
  rmSync(root, { recursive: true, force: true });
});
let n = 0;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const until = async (what: () => boolean, ms = 8000) => {
  for (const end = Date.now() + ms; !what() && Date.now() < end; ) await sleep(5);
  return what();
};

// ------------------------------------------------------------------ servers, invites, devices
const cfgFor = (home: string): ServerConfig => ({ ...defaultConfig(home, join(home, 'app')), port: 0, folk: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), backupDir: join(home, 'backups'), realm: true });
function admin(app: ServerApp, path: string, body: unknown = {}): Promise<any> {
  const text = JSON.stringify(body);
  const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(app.storage.dataDir), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
  return new Promise((ok, no) => {
    const req = request({ socketPath: app.adminPath, path, method: 'POST', headers }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => ok(JSON.parse(t)));
    });
    req.on('error', no);
    req.end(text);
  });
}
interface Who {
  id: string;
  key: string;
  name: string;
}
const NAMES = 'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => `Qa${c}`);
/** Twenty-six people with an invite each, on a folder every test copies. */
let people: Who[] = [];
beforeAll(async () => {
  let skew = 0;
  const cfg = { ...cfgFor(join(root, 'base')), realm: false };
  const app = await startServer(cfg, { log: () => {}, now: () => Date.now() + skew });
  for (const name of NAMES) {
    skew += 1000; // (the admin's calls are limited: 2 a second)
    const j = await admin(app, '/api/admin/invites', { label: `LABEL_${name}` });
    people.push({ id: j.player.id, key: String(j.link).split('#k=')[1], name });
  }
  await app.close();
}, 60_000);

async function serve(realm: Partial<RealmOptions> = {}, deps: StartOptions['deps'] = {}, home?: string) {
  const at = home ?? join(root, `h${++n}`);
  if (!home) cpSync(join(root, 'base'), at, { recursive: true });
  const lines: string[] = [];
  const clock = { skew: 0 };
  const now = () => Date.now() + clock.skew;
  const app = await startServer(cfgFor(at), { now, log: (l) => lines.push(l), deps: { ...deps, realm: { warm: 'none', now, ...realm } } });
  apps.push(app);
  await app.realmReady;
  return { app, host: app.realm!, lines, clock, home: at };
}
type Served = Awaited<ReturnType<typeof serve>>;
const errors = (w: Served) => w.lines.filter((l) => /error/i.test(l));
/** A client's masked frame. */
function frame(body: Buffer | string, op = 0x81): Buffer {
  const p = Buffer.from(body as string);
  const head = p.length < 126 ? Buffer.from([op, 0x80 | p.length]) : p.length < 65536 ? Buffer.from([op, 0xfe, p.length >> 8, p.length & 255]) : Buffer.alloc(10);
  if (p.length >= 65536) (head[0] = op), (head[1] = 0xff), head.writeBigUInt64BE(BigInt(p.length), 2);
  const mask = [7, 1, 9, 3];
  for (let i = 0; i < p.length; i++) p[i] ^= mask[i & 3];
  return Buffer.concat([head, Buffer.from(mask), p]);
}

/** A device: its raw socket, and every message the server sent it. It answers no ping and closes nothing by itself. */
class Device {
  msgs: { t: string; d: any }[] = [];
  raw = '';
  closed = false;
  status = '';
  closeCode = 0;
  private buf = Buffer.alloc(0);
  private seq = 0;
  private constructor(readonly s: Socket) {
    s.on('data', (d) => this.data(d as Buffer));
    s.on('error', () => {});
    s.on('close', () => (this.closed = true));
  }
  static async open(w: Served, who: Who, hung = false): Promise<Device> {
    const r = await fetch(`${w.app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': who.key } });
    const t = ((await r.json()) as { ticket?: string }).ticket;
    return Device.knock(w, t ?? 'none', hung);
  }
  static async knock(w: Served, t: string, hung = false): Promise<Device> {
    const s = connect({ port: w.app.port, host: '127.0.0.1', allowHalfOpen: hung });
    const d = new Device(s);
    s.write(`GET /ws?t=${t} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
    await until(() => !!d.status || d.closed);
    return d;
  }
  hello(name?: string) {
    this.send({ t: 'hello', d: { proto: PROTO, build: VERSION, ...(name ? { name } : {}) } });
  }
  /** In the realm, or told why not. */
  settled = () => until(() => this.got('snap').length > 0 || this.got('bye').length > 0 || this.closed);
  static async join(w: Served, who: Who, hung = false): Promise<Device> {
    const d = await Device.open(w, who, hung);
    d.hello(who.name);
    await d.settled();
    return d;
  }
  private data(b: Buffer) {
    this.buf = Buffer.concat([this.buf, b]);
    if (!this.status) {
      const at = this.buf.indexOf('\r\n\r\n');
      if (at < 0) return;
      this.status = this.buf.toString('latin1', 9, 12);
      this.buf = this.buf.subarray(at + 4);
    }
    for (;;) {
      if (this.buf.length < 2) return;
      let len = this.buf[1] & 127;
      let at = 2;
      if (len === 126) (len = this.buf.length < 4 ? Infinity : this.buf.readUInt16BE(2)), (at = 4);
      else if (len === 127) (len = this.buf.length < 10 ? Infinity : Number(this.buf.readBigUInt64BE(2))), (at = 10);
      if (this.buf.length < at + len) return;
      const op = this.buf[0] & 15;
      if (op === 1) {
        const text = this.buf.toString('utf8', at, at + len);
        this.raw += text;
        this.msgs.push(JSON.parse(text));
      } else if (op === 8 && len >= 2) this.closeCode = this.buf.readUInt16BE(at);
      this.buf = this.buf.subarray(at + len);
    }
  }
  got = (t: string) => this.msgs.filter((m) => m.t === t).map((m) => m.d);
  bye = () => this.got('bye')[0]?.reason as string | undefined;
  send(m: unknown) {
    this.s.write(frame(JSON.stringify(m)));
  }
  op(o: string, a: unknown[]): number {
    this.send({ t: 'op', s: ++this.seq, d: { o, a } });
    return this.seq;
  }
  acked = (s: number) => this.got('ack').find((x) => x.s === s);
  async ask(o: string, a: unknown[]): Promise<any> {
    const s = this.op(o, a);
    await until(() => !!this.acked(s) || this.closed);
    return this.acked(s);
  }
}

/** `who` in the realm, one after the other. */
async function party(w: Served, who: Who[]): Promise<Device[]> {
  const out = [];
  for (const x of who) out.push(await Device.join(w, x));
  expect(out.map((d) => d.bye())).toEqual(who.map(() => undefined));
  return out;
}
/** The typed lines a device was sent since it came: [from, text, kind, flags]. */
const heard = (d: Device) => d.got('d').flatMap((m) => m.ev ?? []).filter((e: any[]) => e[0] === 'c' && e[5]).map((e: any[]) => [e[1], e[2], e[3], e[5]]);
let seq = 1000;
const say = async (d: Device, x: unknown, w?: 1): Promise<any> => {
  const s = ++seq;
  d.send({ t: 'chat', s, d: w ? { x, w } : { x } });
  await until(() => !!d.acked(s) || d.closed);
  return d.acked(s);
};
const onDisk = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== 'server.lock')
    .map((f) => readFileSync(join(f.parentPath, f.name)))
    .map((b) => (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString('utf8'))
    .join('\n');

describe('L2: hostile talk', () => {
  it('sixteen talk and whisper at once: each reads every line once and in one order, a whisper only by its two, nothing on disk, in the log or /status', async () => {
    const w = await serve();
    const who = people.slice(0, 16);
    const all = await party(w, who);
    await sleep(1000);
    const before = all[0].raw.length;
    const t = Date.now();
    await Promise.all(all.flatMap((d, i) => [0, 1, 2].map((k) => say(d, `ALOUD${i}_${k} ${'x'.repeat(185)}`))));
    await Promise.all(all.map((d, i) => say(d, `${who[(i + 1) % 16].name} HUSH${i}_`, 1)));
    await sleep(500);
    const open = all.map((d) => heard(d).filter((l) => l[2] === 'world').map((l) => `${l[0]}|${l[1].split(' ')[0]}`));
    expect(new Set(open[0]).size).toBe(48);
    for (const o of open) expect(o).toEqual(open[0]);
    for (const l of open[0]) expect(l.split('|')[0]).toBe(who[Number(/ALOUD(\d+)/.exec(l)![1])].name);
    all.forEach((d, i) => {
      const mine = heard(d).filter((l) => l[2] === 'whisper');
      expect(mine).toHaveLength(2);
      expect(mine).toContainEqual([who[(i + 1) % 16].name, `HUSH${i}_`, 'whisper', L_PLAYER | L_OUT]);
      expect(mine).toContainEqual([who[(i + 15) % 16].name, `HUSH${(i + 15) % 16}_`, 'whisper', L_PLAYER]);
      expect(new Set(d.raw.match(/HUSH\d+_/g))).toEqual(new Set([`HUSH${i}_`, `HUSH${(i + 15) % 16}_`]));
    });
    console.log(`16 talking: ${((all[0].raw.length - before) / (Date.now() - t)).toFixed(1)} kB/s a player, tick ${JSON.stringify((w.host.status() as any).tick)}`);
    await w.host.save('test');
    const status = await (await fetch(`${w.app.url}/status`)).text();
    for (const text of [w.lines.join('\n'), status, onDisk(w.app.storage.dataDir)]) expect(/ALOUD|HUSH/.test(text)).toBe(false);
    expect(errors(w)).toEqual([]);
  }, 60_000);

  it('a flood and an oversized line cost only their sender', async () => {
    const w = await serve();
    const [a, b, c] = await party(w, people.slice(0, 3));
    for (let i = 0; i < 2000; i++) a.send({ t: 'chat', s: i, d: { x: `flood ${i}` } });
    c.send({ t: 'chat', s: 1, d: { x: 'y'.repeat(20_000) } });
    await until(() => c.closed);
    expect(c.closed).toBe(true);
    expect(await say(b, 'still here')).toMatchObject({ ok: true });
    await sleep(300);
    expect(heard(b).filter((l) => /^flood/.test(l[1])).length).toBeLessThanOrEqual(8);
    expect(heard(b).at(-1)).toEqual([people[1].name, 'still here', 'world', L_PLAYER]);
    expect(b.raw).not.toContain('yyyy');
    expect(errors(w)).toEqual([]);
    // the longest that fits a message: cut
    expect(await say(b, 'z'.repeat(15_000))).toMatchObject({ ok: true });
    await until(() => /^z/.test(heard(b).at(-1)![1]));
    expect(heard(b).at(-1)![1]).toHaveLength(200);
  }, 30_000);

  // Variation selectors are marks, so up to two stay: on nothing, they show as nothing.
  it('a line of nothing visible is no line', () => {
    expect(cleanLine('\ufe0f')).toBeNull();
  });

  it('nobody can be called System', async () => {
    const w = await serve();
    const d = await Device.join(w, { ...people[0], name: 'System' });
    expect(d.got('hello').length + d.got('snap').length + d.got('bye').length).toBeGreaterThan(0);
    expect(d.bye()).toBe('name');
  });
});

describe('L2: the lock', () => {
  const dir = () => mkdtempSync(join(root, 'lock-'));
  it('a damaged lock of a while ago is no obstacle; a second holder is refused, and the first one keeps its lock', async () => {
    for (const text of ['', '\0'.repeat(120), '{"pid":12', 'null']) {
      const d = dir();
      const file = join(d, 'server.lock');
      writeFileSync(file, text);
      utimesSync(file, Date.now() / 1000 - 60, Date.now() / 1000 - 60);
      const l = await lockData(d);
      const mine = readFileSync(file, 'utf8');
      await expect(lockData(d)).rejects.toThrow(/in use by another server/);
      expect(readFileSync(file, 'utf8')).toBe(mine);
      await l.release();
      expect(existsSync(file)).toBe(false);
    }
  });

  // v0.211.0's lock left by a power cut, its number now another program's: it was written before this
  // machine started, so its server is gone for certain (os.uptime() against `startedAt`).
  it('an older version\'s lock from before the machine started is no obstacle', async () => {
    const d = dir();
    writeFileSync(join(d, 'server.lock'), JSON.stringify({ pid: process.ppid, startedAt: Date.now() - uptime() * 1000 - 3_600_000, host: hostname(), id: 'ab12' }));
    await (await lockData(d)).release();
  });

  // An unreadable lock dated in the future: the clock was set back.
  it('a damaged lock dated tomorrow is no obstacle', async () => {
    const d = dir();
    writeFileSync(join(d, 'server.lock'), '');
    utimesSync(join(d, 'server.lock'), Date.now() / 1000 + 86400, Date.now() / 1000 + 86400);
    await (await lockData(d)).release();
  });
});
