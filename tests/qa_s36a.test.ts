// QA of S3.6a (docs/design/server-s3.md "Build plan S3.6" §7), written to break it: the last gate before the server holds
// a player's goods. Every byte of a client and every file of the folder is hostile here. Real servers on port 0 in temp
// folders; no hash of a session is pinned (GitHub runs another platform and another time zone).
// The kill of the process itself, at every step of a save: scripts/realmkill.ts (a test cannot kill its own runner).
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect as netConnect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';
import { OPS } from '../src/game/ops';
import { PROTO, checkName } from '../src/game/realm/wire';
import { VERSION, startServer, type ServerApp, type StartOptions } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { backupNow } from '../server/backup';
import { defaultConfig, type ServerConfig } from '../server/config';
import { runData } from '../server/datacli';
import type { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { BRYN, WICK, as, doc, layOut, open, put, v1, wealth, type V1Docs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qa36-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = (tag = 'd') => join(root, `${tag}${++n}`);
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const until = async (test: () => boolean, ms = 8000) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end; ) await sleep(5);
  return test();
};

// ------------------------------------------------------------------ a server, its invites, a client made of raw bytes
const configFor = (o: Partial<ServerConfig> = {}): ServerConfig => {
  const home = fresh('home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), backupDir: join(home, 'backups'), ...o };
};
const invite = (app: ServerApp, label: string) =>
  new Promise<{ id: string; key: string }>((ok, fail) => {
    const text = JSON.stringify({ label });
    const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(app.storage.dataDir), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
    const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => ((j) => ok({ id: j.player.id, key: String(j.link).split('#k=')[1] }))(JSON.parse(t)));
    });
    req.on('error', fail);
    req.end(text);
  });
const ticket = async (app: ServerApp, key: string) => ((await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } })).json()) as { ticket: string }).ticket;

/** A client's masked text frame. */
function frame(text: string): Buffer {
  const p = Buffer.from(text, 'utf8');
  const head = p.length < 126 ? Buffer.from([0x81, 0x80 | p.length]) : p.length < 65536 ? Buffer.from([0x81, 0xfe, p.length >> 8, p.length & 255]) : Buffer.alloc(10);
  if (p.length >= 65536) (head[0] = 0x81), (head[1] = 0xff), head.writeBigUInt64BE(BigInt(p.length), 2);
  const mask = [7, 1, 9, 3];
  for (let i = 0; i < p.length; i++) p[i] ^= mask[i & 3];
  return Buffer.concat([head, Buffer.from(mask), p]);
}
/** A device: its socket, and every message the server sent it. */
class Device {
  msgs: { t: string; d: any }[] = [];
  raw = '';
  closed = false;
  status = '';
  private buf = Buffer.alloc(0);
  private seq = 0;
  private constructor(readonly s: Socket) {
    s.on('data', (d) => this.data(d));
    s.on('error', () => {});
    s.on('close', () => (this.closed = true));
  }
  /** `hung`: it never closes its own side, whatever the server says or does short of a reset. */
  static async open(app: ServerApp, t: string, hung = false): Promise<Device> {
    const s = netConnect({ port: app.port, host: '127.0.0.1', allowHalfOpen: hung });
    const d = new Device(s);
    await new Promise((ok) => s.once('connect', ok));
    s.write(`GET /ws?t=${t} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
    await until(() => !!d.status || d.closed);
    return d;
  }
  /** Connected, and in the realm (or told why not). */
  static async join(app: ServerApp, key: string, name?: string, hung = false): Promise<Device> {
    const d = await Device.open(app, await ticket(app, key), hung);
    d.send({ t: 'hello', d: { proto: PROTO, build: VERSION, ...(name ? { name } : {}) } });
    await until(() => d.got('snap').length > 0 || d.got('bye').length > 0 || d.closed);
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
      if ((this.buf[0] & 15) === 1) {
        const text = this.buf.toString('utf8', at, at + len);
        this.raw += text;
        this.msgs.push(JSON.parse(text));
      }
      this.buf = this.buf.subarray(at + len);
    }
  }
  got = (t: string) => this.msgs.filter((m) => m.t === t).map((m) => m.d);
  send(m: unknown) {
    this.s.write(frame(JSON.stringify(m)));
  }
  op(o: string, a: unknown[]): Buffer {
    return frame(JSON.stringify({ t: 'op', s: ++this.seq, d: { o, a } }));
  }
  /** An op, and the server's answer to it. */
  async ask(o: string, a: unknown[]): Promise<any> {
    this.s.write(this.op(o, a));
    const s = this.seq;
    await until(() => this.got('ack').some((x) => x.s === s) || this.closed);
    return this.got('ack').find((x) => x.s === s);
  }
}

/** The S2 realm of the fixture without its adventurers (nobody else makes or spends a thing), its one player at the Trading Post. */
function closedRealm(wick: string, bryn: string, post: { x: number; y: number }): V1Docs {
  const d = JSON.parse(JSON.stringify(v1()).replaceAll(WICK, wick).replaceAll(BRYN, bryn)) as V1Docs;
  d.state.world.agents = [];
  d.state.world.nextAgentAt = 1e12;
  for (const p of Object.values(d.players)) (p.character.x = post.x + 0.5), (p.character.y = post.y + 0.5);
  return d;
}
let post = { x: 0, y: 0 };
/** A server that ran with the flag off, invited two people, and holds an S2 realm of theirs; then the flag goes on. */
async function grown(deps: NonNullable<StartOptions['deps']>['realm'] = {}, o: Partial<ServerConfig> = {}) {
  const cfg = configFor(o);
  const lines: string[] = [];
  let app = await startServer(cfg, { log: () => {} });
  const wick = await invite(app, 'one');
  const bryn = await invite(app, 'two');
  await app.close();
  await layOut(cfg.dataDir, closedRealm(wick.id, bryn.id, post));
  const start = async () => {
    app = await startServer({ ...cfg, realm: true }, { log: (l) => lines.push(l), deps: { realm: { warm: 'none', maxPlayers: 1, graceMs: 0, ...deps } } });
    await app.realmReady;
    return app;
  };
  return { cfg, wick, bryn, lines, start };
}
/** What a stopped server's folder says each character is (the newer of the carried and their own), and the realm. */
async function onDisk(dataDir: string, pids: string[]) {
  const st = await openStorage({ dataDir, saveVersionsKeep: 5 });
  const state = (await st.readDoc<any>(doc('state')))!.doc;
  const people = [];
  for (const pid of pids) {
    const own = (await st.readDoc<any>(doc(`players/${pid}`)))?.doc;
    const c = state.carry?.[pid];
    people.push(c && !(own?.seq >= c.seq) ? c : own);
  }
  await st.close();
  return { state: state.world, people, seq: state.seq };
}

beforeAll(async () => {
  const o = await open(await laid(v1()));
  await o.host.join(WICK); // (stations are known where the realm is awake)
  for (let i = 0; i < 20; i++) o.host.tick();
  const m = o.host.world.stations.find((s) => s.id === 'market')!;
  post = { x: m.x, y: m.y };
  await o.close();
}, 60_000);

// ------------------------------------------------------------------ 1. the handoff's check
describe('QA S3.6a: two devices of one character', () => {
  it('one write each through a connection cut before the ack, after it, and in the middle of a frame; a restart: nothing lost, nothing doubled, the older device told', async () => {
    const w = await grown();
    let app = await w.start();
    const all = wealth(await onDiskOf(app, w));
    const one = await Device.join(app, w.wick.key);
    expect(one.got('snap')).toHaveLength(1);
    // the first device's write, and the cable pulled before the answer
    one.s.write(one.op('marketSell', ['log_ash', 901, 7]));
    await until(() => app.realm!.game.s.market.orders.some((o) => o.price === 901));
    one.s.destroy();
    // the second comes at once (the server may still think the first is there), writes, has its answer, starts a third and dies in it
    const two = await Device.join(app, w.wick.key);
    expect(two.got('bye')).toEqual([]);
    const seen = two.got('snap')[0].gs.market.orders.filter((o: any) => o.price === 901);
    expect(seen).toMatchObject([{ owner: 'player', qty: 7 }]); // (told plainly: the first device's write is in its first picture)
    expect(await two.ask('marketSell', ['log_ash', 902, 5])).toEqual({ s: 1, ok: true });
    const half = two.op('marketSell', ['log_ash', 903, 11]);
    two.s.write(half.subarray(0, half.length - 9));
    await sleep(30);
    two.s.destroy();
    await until(() => app.realm!.player === null);
    await app.close();
    app = await w.start();
    const back = await Device.join(app, w.wick.key);
    const snap = back.got('snap')[0];
    expect(snap.gs.market.orders.filter((o: any) => o.price > 900).map((o: any) => [o.owner, o.price, o.qty])).toEqual([['player', 901, 7], ['player', 902, 5]]);
    expect(snap.me.full.inv.filter((e: any) => e?.id === 'log_ash').reduce((a: number, e: any) => a + e.qty, 0)).toBe(40 - 12);
    // and with the first device still open: it is told, closed, and what it sends after is nobody's
    const newer = await Device.join(app, w.wick.key);
    expect(newer.got('snap')).toHaveLength(1);
    expect(back.got('bye')).toEqual([{ reason: 'elsewhere' }]);
    back.s.write(back.op('marketSell', ['log_ash', 904, 1]));
    expect((await newer.ask('cancelMyOrder', [snap.gs.market.orders.find((o: any) => o.price === 901).id])).ok).toBe(true);
    expect(app.realm!.game.s.market.orders.some((o) => o.price === 904)).toBe(false);
    await app.close();
    expect(wealth(await onDisk(w.cfg.dataDir, [w.wick.id, w.bryn.id]))).toBe(all);
    expect(w.lines.filter((l) => /error/i.test(l))).toEqual([]);
  }, 60_000);

  it("S1's saves the same way: a write cut in its body is not one, one cut before its answer is, and the other device is told of it", async () => {
    const cfg = configFor();
    let clock = Date.now();
    const app = await startServer(cfg, { log: () => {}, now: () => clock });
    const { key } = await invite(app, 'one');
    const body = (baseRev: number | null, packed: string) => JSON.stringify({ baseRev, savedAt: Date.now(), packed });
    const put = (text: string, cut: number) =>
      new Promise<void>((ok) => {
        clock += 60_000; // (a write every ten seconds is the limit)
        const s = netConnect(app.port, '127.0.0.1', () => {
          s.write(`PUT /api/save HTTP/1.1\r\nHost: x\r\nX-HM-Key: ${key}\r\nContent-Type: application/json\r\nContent-Length: ${text.length}\r\n\r\n${text.slice(0, cut)}`);
          setTimeout(() => (s.destroy(), ok()), 60);
        });
        s.on('error', () => {});
      });
    const get = async () => (await (await fetch(`${app.url}/api/save`, { headers: { 'X-HM-Key': key } })).json()) as any;
    const first = body(null, 'device one, first');
    await put(first, first.length - 5);
    expect((await get()).rev).toBeNull();
    await put(first, first.length);
    expect(await get()).toMatchObject({ rev: 1, packed: 'device one, first' });
    // the second device (it never saw rev 1) is refused with the rev that beat it, and nothing of the first is lost
    clock += 60_000;
    const again = await fetch(`${app.url}/api/save`, { method: 'PUT', headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' }, body: body(null, 'device two') });
    expect([again.status, (await again.json()) as any]).toEqual([409, expect.objectContaining({ error: 'conflict', rev: 1 })]);
    await app.close();
    const st = await openStorage({ dataDir: cfg.dataDir, saveVersionsKeep: 5 });
    const pid = (await st.listDocs('players')).find((p) => p !== 'index')!;
    expect((await st.readDoc<any>(`players/${pid}`))!.doc.packed).toBe('device one, first');
    await st.close();
  }, 30_000);

  it('a backup is refused into a live folder; once stopped it gives everyone back the moment of the backup, the character connected at that moment too', async () => {
    const w = await grown();
    let app = await w.start();
    const env = { HM_DATA_DIR: w.cfg.dataDir, HM_BACKUP_DIR: w.cfg.backupDir };
    const d = await Device.join(app, w.wick.key);
    expect((await d.ask('marketSell', ['log_ash', 901, 7])).ok).toBe(true);
    await app.realm!.save('backup');
    const out: string[] = [];
    expect(await runData(['backup'], (l) => out.push(l), { env, cwd: root })).toBe(0);
    const [name] = readdirSync(w.cfg.backupDir);
    const then = wealth(await onDisk(join(copyOf(join(w.cfg.backupDir, name, 'data'))), [w.wick.id, w.bryn.id]));
    expect((await d.ask('marketSell', ['log_ash', 902, 30])).ok).toBe(true);
    // while they play: refused, and nobody notices
    expect(await runData(['move', 'import', join(w.cfg.backupDir, name), '--force'], (l) => out.push(l), { env, cwd: root })).toBe(1);
    expect(out.join('\n')).toMatch(/in use by another server|stop/i);
    expect((await d.ask('marketSell', ['log_ash', 903, 1])).ok).toBe(true);
    await app.close();
    expect(await runData(['move', 'import', join(w.cfg.backupDir, name), '--force'], (l) => out.push(l), { env, cwd: root })).toBe(0);
    app = await w.start();
    expect(app.realm!.state).toBe('running');
    expect(app.realm!.game.s.market.orders.filter((o) => o.price > 900).map((o) => o.price)).toEqual([901]);
    await app.close();
    expect(wealth(await onDisk(w.cfg.dataDir, [w.wick.id, w.bryn.id]))).toBe(then);
  }, 60_000);
});
const copyOf = (dir: string) => {
  const to = fresh('copy');
  cpSync(dir, to, { recursive: true });
  return to;
};
/** The realm and its two characters as they are on disk now, read past the running server's lock. */
async function onDiskOf(app: ServerApp, w: { cfg: ServerConfig; wick: { id: string }; bryn: { id: string } }) {
  await app.realm!.save('qa');
  const dir = copyOf(w.cfg.dataDir);
  rmSync(join(dir, 'server.lock'), { force: true });
  return onDisk(dir, [w.wick.id, w.bryn.id]);
}

// ------------------------------------------------------------------ 3. the migration
/** Every file of a realm's folder with its bytes. */
const files = (dir: string) => {
  const out: Record<string, string> = {};
  const walk = (d: string, rel: string) => {
    for (const e of readdirSync(join(d), { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name), `${rel}${e.name}/`) : (out[rel + e.name] = readFileSync(join(d, e.name)).toString('base64'));
  };
  walk(join(dir, 'realms'), '');
  return out;
};
const laid = async (docs: V1Docs) => {
  const dir = fresh();
  await layOut(dir, docs);
  return dir;
};
const read = async (dir: string, name: string) => {
  const st = await openStorage({ dataDir: dir, saveVersionsKeep: 5 }, { isAlive: () => false });
  const r = await st.readDoc<any>(doc(name));
  await st.close();
  return r;
};
const write = async (dir: string, name: string, d: unknown) => {
  const st = await openStorage({ dataDir: dir, saveVersionsKeep: 5 }, { isAlive: () => false });
  await st.writeDoc(doc(name), d);
  await st.close();
};
const sameButSeq = (d: any): string => JSON.stringify(d, (k, v) => (k === 'seq' || k === 'savedAt' ? 0 : v));

describe('QA S3.6a: the migration of the S2 realm', () => {
  it('the first start keeps the files it read; a second start changes nothing; the order of the first joins changes nothing', async () => {
    const dir = await laid(v1());
    const before = files(dir);
    await (await open(dir)).close();
    const after = files(dir);
    // the old state is there as its first version, byte for byte; Bryn's document and the register were not touched
    expect(after['realm2/state.versions/1.json.gz']).toBe(before['realm2/state.json.gz']);
    expect(after[`realm2/players/${WICK}.versions/1.json.gz`]).toBe(before[`realm2/players/${WICK}.json.gz`]);
    for (const f of [`realm2/players/${BRYN}.json.gz`, 'realm2/names.json.gz']) expect(after[f]).toBe(before[f]);
    const first = [await read(dir, 'state'), await read(dir, `players/${WICK}`)].map((r) => sameButSeq(r!.doc));
    await (await open(dir)).close();
    expect([await read(dir, 'state'), await read(dir, `players/${WICK}`)].map((r) => sameButSeq(r!.doc))).toEqual(first);
    // Bryn first, then Wick; Wick first, then Bryn: the same two people
    const got = [];
    for (const order of [[BRYN, WICK], [WICK, BRYN]]) {
      const o = await open(await laid(v1()), { maxPlayers: 2 });
      for (const pid of order) await o.host.join(pid);
      got.push([WICK, BRYN].map((pid) => as(o.host, pid, (g) => JSON.stringify([g.actor.ref, g.p, g.actor.mine]))));
      expect(o.errors).toEqual([]);
      await o.close();
    }
    expect(got[0]).toEqual(got[1]);
    expect(got[0].map((x) => JSON.parse(x)[0])).toEqual(['p:2', 'p:1']);
  }, 60_000);

  it('equal play time: always the same heir (the lower id), whichever joins first, and everything goes to them alone', async () => {
    for (const first of [WICK, BRYN]) {
      const docs = v1();
      docs.players[BRYN].character.stats.playSeconds = docs.players[WICK].character.stats.playSeconds;
      const o = await open(await laid(docs), { maxPlayers: 2 });
      await o.host.join(first);
      await o.host.join(first === WICK ? BRYN : WICK);
      expect(as(o.host, WICK, (g) => g.actor.mine.mailbox?.gold)).toBe(55);
      expect(as(o.host, BRYN, (g) => Object.keys(g.actor.mine))).toEqual(['realm2']);
      await o.close();
    }
  }, 60_000);

  it('a register that is missing or from an older backup: each keeps their number (their orders with it), nobody new is given one that is taken', async () => {
    for (const names of [null, { v: 1, names: { bryn: BRYN } }]) {
      const dir = await laid(v1());
      const o = await open(dir, { maxPlayers: 4 });
      for (const pid of [WICK, BRYN]) await o.host.join(pid);
      await o.host.join('p_cccccccccc', 'Cade');
      await o.close();
      rmSync(join(dir, 'realms/realm2/names.versions'), { recursive: true, force: true });
      rmSync(join(dir, 'realms/realm2/names.json.gz'));
      if (names) await write(dir, 'names', names);
      const b = await open(dir, { maxPlayers: 4 });
      await b.host.join('p_dddddddddd', 'Dara');
      for (const pid of [BRYN, 'p_cccccccccc', WICK]) await b.host.join(pid);
      expect(['p_dddddddddd', BRYN, 'p_cccccccccc', WICK].map((pid) => as(b.host, pid, (g) => g.actor.ref))).toEqual(['p:4', 'p:1', 'p:3', 'p:2']);
      expect(b.host.game.s.market.orders.filter((x) => x.owner === 'p:2')).toHaveLength(2);
      await b.close();
    }
  }, 60_000);

  it('a register that is missing: the name of a character who has not come back yet is still taken', async () => {
    const dir = await laid(v1());
    rmSync(join(dir, 'realms/realm2/names.json.gz'));
    const o = await open(dir, { maxPlayers: 4 });
    await expect(o.host.join('p_dddddddddd', 'bryn')).rejects.toThrow('taken');
    await expect(o.host.join('p_dddddddddd', 'WICK')).rejects.toThrow('taken');
    await o.close();
  }, 30_000);

  it('a register that is missing, and a character who is only in the realm\'s save: their name and number are theirs still', async () => {
    const dir = await laid(v1());
    const o = await open(dir, { maxPlayers: 4 });
    await o.host.join('p_cccccccccc', 'Cade');
    await o.host.save('periodic');
    const at = copyOf2(dir);
    await o.close();
    for (const f of ['names.json.gz', 'names.versions', 'players/p_cccccccccc.json.gz', 'players/p_cccccccccc.versions']) rmSync(join(at, 'realms/realm2', f), { recursive: true, force: true });
    const b = await open(at, { maxPlayers: 4 });
    await expect(b.host.join('p_dddddddddd', 'cade')).rejects.toThrow('taken');
    await b.host.join('p_dddddddddd', 'Dara');
    await b.host.join('p_cccccccccc');
    // (Bryn has not come back since the split, so nothing in the realm is under a number of his: he took the next one, 4)
    expect(['p_cccccccccc', 'p_dddddddddd'].map((pid) => as(b.host, pid, (g) => g.actor.ref))).toEqual(['p:3', 'p:5']);
    await b.close();
  }, 30_000);

  it("a document put under another character's id: refused, not overwritten, and its owner loses nothing", async () => {
    const dir = await laid(v1());
    await (await open(dir)).close();
    const f = (pid: string) => join(dir, `realms/realm2/players/${pid}.json.gz`);
    cpSync(f(WICK), f(BRYN));
    const o = await open(dir);
    await expect(o.host.join(BRYN)).rejects.toThrow(/another character/);
    await expect(o.host.join(BRYN, 'Bryn')).rejects.toThrow(/another character/);
    expect((await o.host.join(WICK)).gold).toBe(1234);
    await o.close();
    expect((await read(dir, `players/${BRYN}`))!.doc.id).toBe(WICK);
  }, 30_000);

  it('names: capitals and spaces are no difference, letters of another alphabet are refused', async () => {
    const o = await open(await laid(v1()), { maxPlayers: 4 });
    for (const name of ['wick', 'WICK', ' Wick ', 'bRYN']) await expect(o.host.join('p_dddddddddd', name), name).rejects.toMatchObject({ why: 'taken' });
    // Cyrillic, Greek, full width, a zero-width joiner, a right-to-left mark, a combining accent
    for (const name of ['W\u0456ck', 'W\u03b9ck', '\uff37ick', 'Wi\u200dck', '\u202eWick', 'Wi\u0301ck', 'p:2', '__proto__\u0000']) expect(checkName(name), JSON.stringify(name)).toHaveProperty('why');
    await o.close();
  }, 30_000);

  it('any document of a later version: refused and left as it is, byte for byte', async () => {
    for (const which of ['state', 'names', `players/${WICK}`]) {
      const dir = await laid(v1());
      if (which !== 'names') await (await open(dir)).close(); // (also after the split)
      await write(dir, which, { ...(await read(dir, which))!.doc, v: 3, later: 'x' });
      const file = join(dir, `realms/realm2/${which}.json.gz`);
      const before = readFileSync(file).toString('base64');
      if (which.startsWith('players/')) {
        const o = await open(dir);
        await expect(o.host.join(WICK)).rejects.toThrow(/version 3/);
        await expect(o.host.join(WICK, 'Wick')).rejects.toThrow(/version 3/);
        await o.host.save('qa');
        await o.close();
      } else {
        const said: string[] = [];
        const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
        const { RealmHost } = await import('../server/realm');
        const { host, ready } = RealmHost.begin({ storage: st, log: (l) => said.push(l), warm: 'none', loop: false });
        await expect(ready).rejects.toThrow(/version 3/);
        await host.save('qa');
        await host.close();
        await st.close();
        expect(said.join('\n')).toMatch(/failed to boot.*version 3/);
      }
      expect(readFileSync(file).toString('base64'), which).toBe(before);
    }
  }, 60_000);

  const harm: [string, (file: string) => void][] = [
    ['zero bytes', (f) => writeFileSync(f, '')],
    ['cut in half', (f) => writeFileSync(f, readFileSync(f).subarray(0, readFileSync(f).length >> 1))],
    ['noise', (f) => writeFileSync(f, Buffer.alloc(900, 7))],
  ];
  it('the newest of a document damaged: the one before it is read, and the log says so', async () => {
    for (const [how, break_] of harm)
      for (const which of ['state', 'names', `players/${WICK}`]) {
        const dir = await laid(v1());
        for (let i = 0; i < 2; i++) {
          const o = await open(dir);
          await o.host.join(WICK);
          await o.host.join('p_none', 'x').catch(() => {});
          await o.close();
        }
        if (which === 'names') await write(dir, 'names', (await read(dir, 'names'))!.doc);
        break_(join(dir, `realms/realm2/${which}.json.gz`));
        const said: string[] = [];
        const o = await open(dir, {}, { log: (l) => said.push(l) });
        const ch = await o.host.join(WICK);
        expect([ch.name, ch.gold], `${which}, ${how}`).toEqual(['Wick', 1234]);
        expect(as(o.host, WICK, (g) => [g.actor.ref, g.actor.mine.mailbox!.gold])).toEqual(['p:2', 55]);
        expect(said.join('\n'), `${which}, ${how}`).toMatch(new RegExp(`${which} is damaged[^]*${which} read from version`));
        expect(o.errors).toEqual([]);
        await o.close();
      }
  }, 120_000);

  it("a character's document damaged with no older version left: they are refused, nobody new is put over it", async () => {
    // the character: the plan's own word is "one that cannot be read is not let in, and nothing is written over them"
    const dir = await laid(v1());
    await (await open(dir)).close(); // (the split is done: it reads them all, and stops at one it cannot read)
    const file = join(dir, `realms/realm2/players/${BRYN}.json.gz`);
    writeFileSync(file, readFileSync(file).subarray(0, 200));
    const bytes = readFileSync(file).toString('base64');
    const o = await open(dir);
    const came = await o.host.join(BRYN, 'Bryn').then((c) => `a new character with ${c.gold} gold`, () => 'refused');
    await o.close();
    expect([came, readFileSync(file).toString('base64') === bytes]).toEqual(['refused', true]);
  }, 30_000);

  it('the realm document damaged with no older version left: the realm stays down, its file as it was', async () => {
    const dir = await laid(v1());
    const file = join(dir, 'realms/realm2/state.json.gz');
    writeFileSync(file, readFileSync(file).subarray(0, 200));
    const bytes = readFileSync(file).toString('base64');
    const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    const { RealmHost } = await import('../server/realm');
    const lines: string[] = [];
    const { host, ready } = RealmHost.begin({ storage: st, log: (l) => lines.push(l), warm: 'none', loop: false });
    await ready.catch(() => {});
    const was = host.state;
    expect(lines.at(-1)).toMatch(/left as they were.*newest backup.*Delete nothing/s);
    await host.close();
    await st.close();
    expect([was, readFileSync(file).toString('base64') === bytes]).toEqual(['failed', true]);
  }, 30_000);

  it("the split when the one who played cannot be read: their half of the realm goes to nobody else", async () => {
    for (const how of ['damaged', 'another id']) {
      const dir = await laid(v1());
      const file = join(dir, `realms/realm2/players/${WICK}.json.gz`);
      if (how === 'damaged') writeFileSync(file, '');
      else await write(dir, `players/${WICK}`, { ...v1().players[WICK], id: 'p_zzzzzzzzzz' });
      const st = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
      const { RealmHost } = await import('../server/realm');
      const { host, ready } = RealmHost.begin({ storage: st, log: () => {}, warm: 'none', loop: false });
      await ready.catch(() => {});
      const owners = host.state === 'running' ? host.game.s.market.orders.map((x) => x.owner) : 'not started';
      await host.close();
      await st.close();
      // (Bryn is p:1: ten minutes in, and not the one whose orders, mail and standing these are)
      expect(owners === 'not started' || !owners.includes('p:1'), `${how}: ${owners}`).toBe(true);
      expect((await read(dir, 'state'))!.doc.v, how).toBe(1); // still to be split, once the document is put right
      expect(existsSync(join(dir, 'realms/realm2/v1')), how).toBe(false); // (nothing at all is written)
    }
  }, 30_000);
});

describe('QA S3.6a: the end of a realm', () => {
  it('a player who leaves while the closing save is written: their save ends before the storage closes, no error is filed', async () => {
    const dir = await laid(v1());
    const o = await open(dir);
    await o.host.join(WICK);
    const closing = o.host.close();
    for (let i = 0; o.host.state === 'running' && i < 1000; i++) await null;
    expect(o.host.state).toBe('stopping'); // (the closing save has begun)
    const left = o.host.leave(WICK);
    await closing;
    await o.storage.close();
    await left;
    expect([o.errors, o.lines.filter((l) => /error/.test(l))]).toEqual([[], []]);
    expect((await read(dir, `players/${WICK}`))!.doc.character.gold).toBe(1234);
  }, 30_000);

  it('a realm that failed writes nothing more, whoever leaves and however it is closed', async () => {
    const dir = await laid(v1());
    const o = await open(dir);
    await o.host.join(WICK);
    const last = o.host.save('last');
    const queued = o.host.save('queued');
    o.host.state = 'failed'; // (ten failed ticks in a row, server/realm.ts loopTurn)
    as(o.host, WICK, (g) => (g.p.gold = 666));
    const left = o.host.leave(WICK);
    await o.host.close();
    await Promise.all([last, queued, left]);
    await o.storage.close();
    const st = (await read(dir, 'state'))!;
    expect([st.rev, st.doc.carry[WICK].character.gold]).toEqual([3, 1234]); // (laid, split, `last`)
  }, 30_000);
});

describe('QA S3.6a: the fixes of the review', () => {
  it('after 20 saves with both in, the documents from before the split are still the ones the old build wrote', async () => {
    const dir = await laid(v1());
    const o = await open(dir, { maxPlayers: 2 });
    for (const pid of [WICK, BRYN]) await o.host.join(pid);
    for (let i = 0; i < 20; i++) await o.host.save('periodic');
    await o.close();
    expect(readdirSync(join(dir, 'realms/realm2/state.versions')).includes('1.json.gz')).toBe(false); // (its own older versions are long gone)
    const was = v1();
    expect((await read(dir, 'v1/state'))!.doc).toEqual(was.state);
    expect((await read(dir, 'v1/names'))!.doc).toEqual(was.names);
    for (const pid of [WICK, BRYN]) expect((await read(dir, `v1/players/${pid}`))!.doc).toEqual(was.players[pid]);
  }, 30_000);

  it('an old device that hangs: the second has the seat at once, the first is told and dropped in a few seconds, its writes count once; a second cut on its way in leaves the seat free', async () => {
    const w = await grown();
    const app = await w.start();
    const all = wealth(await onDiskOf(app, w));
    const old = await Device.join(app, w.wick.key, undefined, true);
    expect((await old.ask('marketSell', ['log_ash', 901, 7])).ok).toBe(true);
    const t0 = Date.now();
    const two = await Device.join(app, w.wick.key);
    const seated = Date.now() - t0;
    expect(two.got('snap')).toHaveLength(1);
    expect(seated).toBeLessThan(2000);
    expect(old.got('bye')).toEqual([{ reason: 'elsewhere' }]);
    old.s.write(old.op('marketSell', ['log_ash', 902, 7]));
    expect(await until(() => app.sockets!.stats().sockets === 1, 4000)).toBe(true); // (the server lets go of it by itself)
    old.s.destroy();
    expect(app.realm!.game.s.market.orders.filter((o) => o.price > 900).map((o) => [o.price, o.qty])).toEqual([[901, 7]]);
    // again, the new one cut in the middle of its hello's answer: the seat is another player's right after
    two.s.destroy();
    await until(() => app.realm!.player === null);
    const hung = await Device.join(app, w.wick.key, undefined, true);
    const cut = await Device.open(app, await ticket(app, w.wick.key));
    cut.send({ t: 'hello', d: { proto: PROTO, build: VERSION } });
    await until(() => hung.got('bye').length > 0);
    cut.s.destroy();
    expect(await until(() => app.realm!.player === null, 4000)).toBe(true);
    const other = await Device.join(app, w.bryn.key);
    expect([other.got('bye'), other.got('snap').length]).toEqual([[], 1]);
    for (const d of [hung, other]) d.s.destroy();
    await app.close();
    expect(wealth(await onDisk(w.cfg.dataDir, [w.wick.id, w.bryn.id]))).toBe(all);
    expect(w.lines.filter((l) => /error/i.test(l))).toEqual([]);
  }, 40_000);

  it('a stop with clients that hang (playing, closing first, deaf, before their hello, in the middle of a frame): it ends, with the last trade saved', async () => {
    const w = await grown();
    const app = await w.start();
    const me = await Device.join(app, w.wick.key, undefined, true);
    const closing = await Device.open(app, await ticket(app, w.bryn.key), true);
    closing.s.write(Buffer.from([0x88, 0x82, 0, 0, 0, 0, 3, 232])); // (its own close frame, and then nothing)
    const mute = await Device.open(app, await ticket(app, w.bryn.key), true);
    const half = await Device.open(app, await ticket(app, w.bryn.key), true);
    half.s.write(frame('{"t":"hello"}').subarray(0, 6));
    expect((await me.ask('marketSell', ['log_ash', 901, 7])).ok).toBe(true);
    me.s.pause(); // (and reads nothing more)
    const t0 = Date.now();
    await app.close();
    const took = Date.now() - t0;
    expect(took).toBeLessThan(6000); // (main.ts gives up, unsaved, after ten seconds)
    const d = await onDisk(w.cfg.dataDir, [w.wick.id, w.bryn.id]);
    expect(d.state.market.orders.filter((o: any) => o.price === 901)).toMatchObject([{ owner: 'p:2', qty: 7 }]);
    expect(existsSync(join(w.cfg.dataDir, 'server.lock'))).toBe(false);
    expect(w.lines.filter((l) => /error/i.test(l))).toEqual([]);
    for (const x of [me, closing, mute, half]) x.s.destroy();
    console.log(`stop with four hung clients: ${took} ms`);
  }, 40_000);
});

// ------------------------------------------------------------------ 4. identity
describe('QA S3.6a: identity', () => {
  let app: ServerApp;
  let w: Awaited<ReturnType<typeof grown>>;
  let host: RealmHost;
  beforeAll(async () => {
    w = await grown({ maxPlayers: 2 });
    app = await w.start();
    host = app.realm!;
  }, 60_000);
  afterAll(() => app.close());

  it('a ticket opens one socket, for its own character, once: not twice, not while seated elsewhere, not after a revoke', async () => {
    const t = await ticket(app, w.wick.key);
    const a = await Device.open(app, t);
    expect(a.status).toBe('101');
    expect((await Device.open(app, t)).status).toBe('401');
    // hello that claims to be somebody else: the ticket says who it is
    a.send({ t: 'hello', d: { proto: PROTO, build: VERSION, name: 'Bryn', pid: w.bryn.id, id: w.bryn.id, ref: 'p:1' } });
    await until(() => a.got('welcome').length > 0);
    expect(a.got('welcome')[0].pid).toBe(w.wick.id);
    // two tickets asked for before: the second still seats the same character, one seat, the first device told
    const [t1, t2] = [await ticket(app, w.wick.key), await ticket(app, w.wick.key)];
    const both = await Promise.all([t1, t2].map((x) => Device.open(app, x)));
    for (const d of both) d.send({ t: 'hello', d: { proto: PROTO, build: VERSION } });
    await until(() => both.some((d) => d.got('snap').length > 0) && both.filter((d) => d.got('bye').length).length === 1);
    expect(a.got('bye')).toEqual([{ reason: 'elsewhere' }]);
    expect(both.map((d) => d.got('bye').length).sort()).toEqual([0, 1]);
    expect(host.status().players).toBe(1);
    expect((await Device.open(app, t1)).status).toBe('401');
    for (const bad of ['', 'x', w.wick.key, `${t2}%00`, '__proto__', 'constructor', 'a'.repeat(1500)]) expect((await Device.open(app, bad)).status, bad.slice(0, 20)).toBe('401');
    for (const d of both) d.s.destroy();
    await until(() => host.player === null);
  }, 30_000);

  it("another player's ref in every field of every op and intent: nothing of theirs moves, the realm goes on", async () => {
    const wick = await Device.join(app, w.wick.key);
    const bryn = await Device.join(app, w.bryn.key);
    expect([wick, bryn].map((d) => d.got('snap').length)).toEqual([1, 1]);
    const theirs = () => as(host, w.wick.id, (g) => JSON.stringify([g.p.gold, g.p.inv, g.p.equip, g.p.stash, g.p.xp, g.actor.mine.mailbox, g.actor.mine.contracts, g.s.market.orders.filter((o) => o.owner.includes('p:2')), g.s.market.listings.filter((l) => l.seller === 'p:2'), g.s.sponsorCargo]));
    const before = theirs();
    const refs: unknown[] = ['p:2', 'p:1', 'player', 'keeper', '~keeper', 'sponsor:p:2', 'constructor', '__proto__', 'toString', 'a'.repeat(64), 'a'.repeat(9000), 2, -1, 1e308, 0.5, null, true, [], {}, ['p:2'], { id: 'p:2' }];
    const mk = host.game.s.market;
    const ids = [...mk.orders.map((o) => o.id), ...mk.listings.map((l) => l.id)];
    for (const name of Object.keys(OPS))
      for (const r of [...refs, ...ids]) {
        const def = (OPS as Record<string, { args: readonly string[] }>)[name];
        if (['buyGearListing', 'marketBuy'].includes(name)) continue; // (a fair trade with them is allowed)
        host.op(w.bryn.id, name, def.args.map(() => r));
        host.op(w.bryn.id, name, def.args.map((_, i) => (i ? 1 : r)));
        host.op(w.bryn.id, name, [r]);
      }
    for (const r of refs) for (const name of ['p:2', '__proto__', 'constructor', r]) host.op(w.bryn.id, name, r, r);
    expect(theirs()).toBe(before);
    expect(({} as any).qty ?? ({} as any).player).toBeUndefined();
    // over the wire, more than a socket may say: dropped, answered or closed, never obeyed
    for (const r of refs) for (const t of ['atk', 'loot', 'walk', 'use', 'item', 'ab', 'join', 'as', '__proto__']) bryn.send({ t, s: 1, d: { id: r, x: r, y: r, slot: r, i: r, ref: 'p:2', pid: w.wick.id } });
    await sleep(300);
    expect(theirs()).toBe(before);
    expect(host.state).toBe('running');
    expect(wick.closed).toBe(false);
    for (const d of [wick, bryn]) d.s.destroy();
    await until(() => host.player === null);
    expect(w.lines.filter((l) => /error/i.test(l))).toEqual([]);
  }, 60_000);

  it("nothing of one character's own in any frame of the other's, in the same realm at the same time or one after the other", async () => {
    const wick = await Device.join(app, w.wick.key);
    as(host, w.wick.id, (g) => {
      const mark = (seed: number, uid: string) => Object.assign(makeItem(new RNG(seed), 'sword', 1, 1, 0), { uid });
      g.p.inv[20] = { kind: 'item', item: mark(1, 'SECRET_bag') };
      g.p.stash[0] = { kind: 'item', item: mark(2, 'SECRET_vault') };
      g.actor.mine.mailbox!.items.push(mark(3, 'SECRET_mail'));
      g.actor.mine.realm2 = { explored: 'SECRET_map' };
      g.actor.mine.places!.found.push('SECRET_place');
      (g.actor.mine.contracts!.rep as Record<string, number>).SECRET_rep = 5;
      g.dropLoot(g.p.x + 0.2, g.p.y, { kind: 'item', item: mark(4, 'SECRET_loot') }, 0);
      g.toast('SECRET_toast');
    });
    const bryn = await Device.join(app, w.bryn.key);
    bryn.send({ t: 'resync' });
    await until(() => bryn.got('snap').length === 2 && bryn.got('d').length > 70, 12_000);
    await until(() => wick.raw.includes('SECRET_mail'));
    expect(new Set(wick.raw.match(/SECRET_(bag|mail|loot|toast)/g))).toEqual(new Set(['SECRET_bag', 'SECRET_mail', 'SECRET_loot', 'SECRET_toast']));
    wick.s.destroy();
    await until(() => !host.seated(w.wick.id));
    bryn.s.destroy();
    await until(() => host.player === null);
    const after = await Device.join(app, w.bryn.key);
    await until(() => after.got('d').length > 25);
    for (const d of [bryn, after]) {
      expect(d.raw.match(/SECRET_\w+/g)).toBeNull();
      // neither ids, keys nor tickets of theirs
      expect(d.raw.includes(w.wick.id) || d.raw.includes(w.wick.key.slice(4)) || d.raw.includes(w.bryn.key.slice(4))).toBe(false);
    }
    after.s.destroy();
    await until(() => host.player === null);
  }, 40_000);

  it('/status: numbers and fixed words; no id, name, key, ticket or path', async () => {
    const wick = await Device.join(app, w.wick.key);
    const text = await (await fetch(`${app.url}/status`)).text();
    expect(JSON.parse(text).realm.players).toBe(1);
    for (const no of [w.wick.id, w.bryn.id, 'Wick', 'Bryn', 'p:1', 'p:2', 'hm1_', 'hma_', w.cfg.dataDir.slice(3).split('\\')[0] + '\\', '/ws?t', 'data\\\\', 'realms']) expect(text.toLowerCase().includes(no.toLowerCase()), no).toBe(false);
    // every string in it is a short word
    JSON.parse(text, (_k, v) => (typeof v === 'string' && expect(v).toMatch(/^[\w.:+ -]{0,32}$/), v));
    wick.s.destroy();
    await until(() => host.player === null);
  }, 20_000);
});

// ------------------------------------------------------------------ 5. abuse
describe('QA S3.6a: abuse beside a seated player', () => {
  it('10,000 intents in a second, 5 MB frames, half a hello, 60 sockets: the seated player plays on', async () => {
    const w = await grown({ maxPlayers: 2 });
    const app = await w.start();
    const host = app.realm!;
    const me = await Device.join(app, w.wick.key);
    const alive = async () => expect((await me.ask('marketSell', ['log_ash', 950, 1])).ok).toBe(true);
    const foe = await Device.join(app, w.bryn.key);
    // a flood of good, small intents
    const one = frame(JSON.stringify({ t: 'walk', d: { x: post.x + 3, y: post.y } }));
    const flood = Buffer.concat(Array.from({ length: 10_000 }, () => one));
    const t0 = Date.now();
    foe.s.write(flood);
    // (S3.6b: at the 1,001st refused it is closed, with its last word, and its seat is free)
    expect(await until(() => foe.closed)).toBe(true);
    const took = Date.now() - t0;
    expect(app.sockets!.stats().dropped).toBe(1001);
    expect(foe.got('bye')).toEqual([{ reason: 'flood' }]);
    await until(() => !host.seated(w.bryn.id));
    await alive();
    const foe2 = await Device.join(app, w.bryn.key);
    // a message of 5 MB: closed at its header
    const big = Buffer.concat([Buffer.from([0x81, 0xff]), Buffer.alloc(8), Buffer.alloc(5 * 1024 * 1024 + 4, 65)]);
    big.writeBigUInt64BE(BigInt(5 * 1024 * 1024), 2);
    foe2.s.write(big);
    expect(await until(() => foe2.closed)).toBe(true);
    await until(() => !host.seated(w.bryn.id));
    // many sockets that never say a whole hello
    const slow: Device[] = [];
    for (let i = 0; i < 20; i++) {
      const r = await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': w.bryn.key } });
      if (!r.ok) break; // (the calls of one key are limited)
      const d = await Device.open(app, ((await r.json()) as any).ticket);
      d.s.write(frame(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION } })).subarray(0, 5));
      slow.push(d);
    }
    for (let i = 0; i < 60; i++) slow.push(await Device.open(app, 'nothing'));
    expect(app.sockets!.stats().sockets).toBeLessThanOrEqual(48);
    await alive();
    const st = host.tickStatus();
    console.log(`flood taken in ${took} ms; tick p50 ${st.p50Ms} p95 ${st.p95Ms} max ${st.maxMs}, overruns ${st.overruns}, dropped steps ${st.dropped}, sockets ${app.sockets!.stats().sockets}`);
    expect(st.p50Ms).toBeLessThan(25); // (two seconds of ticks: the slowest are the ones that make a cold chunk)
    expect(host.state).toBe('running');
    for (const d of [me, foe, foe2, ...slow]) d.s.destroy();
    await app.close();
    expect(w.lines.filter((l) => /error/i.test(l))).toEqual([]);
  }, 60_000);
});

// ------------------------------------------------------------------ found open by QA, ruled and closed by the engine-programmer
describe('QA S3.6a: once open', () => {
  it('one key with sockets that never say hello leaves room for another player, and for its own next device once they are gone', async () => {
    const w = await grown({ maxPlayers: 2 });
    const app = await w.start();
    const held: Device[] = [];
    try {
      for (let i = 0; i < 16; i++) held.push(await Device.open(app, await ticket(app, w.bryn.key)));
      expect(held.filter((d) => d.status === '101').length).toBe(4);
      const me = await Device.open(app, await ticket(app, w.wick.key));
      held.push(me);
      expect(me.status).toBe('101');
      for (const d of held) d.s.destroy();
      await until(() => app.sockets!.stats().sockets === 0);
      const back = await Device.open(app, await ticket(app, w.bryn.key));
      held.push(back);
      expect(back.status).toBe('101');
    } finally {
      for (const d of held) d.s.destroy();
      await app.close();
    }
  }, 30_000);

  it('a backup taken while a player trades, leaves and comes back, and saves follow each other: restored, it is one moment, nothing doubled or missing', async () => {
    const dir = await laid(v1());
    const o = await open(dir);
    const h = o.host;
    await h.join(WICK);
    for (let i = 0; i < 20; i++) h.tick();
    await h.save('before');
    const at = async (from: string) => {
      const to = copyOf2(from);
      return [wealth(await onDisk(to, [WICK, BRYN])), (await read(to, 'state'))!.doc.world.market.orders.length];
    };
    const [all, orders] = (await at(dir)) as [string, number];
    // in the middle of the first reading he sells and leaves (a save); in the middle of the second he is back and sells (a save)
    let reads = 0;
    const onRead = async () => {
      if (++reads === 2 || reads === 12) {
        if (!h.seated(WICK)) await h.join(WICK);
        put(h, WICK, post.x, post.y);
        expect(h.op(WICK, 'marketSell', ['log_ash', 900 + reads, 7])).toEqual({ err: null });
        if (reads === 2) await h.leave(WICK);
        else await h.save('periodic');
      }
    };
    const b = await backupNow({ dataDir: dir, backupDir: fresh('backups'), backupMirrorDir: '', backupKeep: 3, version: VERSION, onRead }, 'nightly');
    await o.close();
    expect(await at(join(b.dir, 'data'))).toEqual([all, orders + 2]);
  }, 30_000);

  it('a realm that never holds still: the backup fails and says so, and leaves no half folder', async () => {
    const dir = await laid(v1());
    const to = fresh('backups');
    const file = join(dir, 'realms/realm2/state.json.gz');
    let n = 0;
    const onRead = () => writeFileSync(file, `save ${++n}`);
    await expect(backupNow({ dataDir: dir, backupDir: to, backupMirrorDir: '', backupKeep: 3, version: VERSION, onRead }, 'nightly')).rejects.toThrow('being saved all the while');
    expect(readdirSync(to)).toEqual([]);
  }, 30_000);
});
const copyOf2 = (dir: string) => {
  const to = copyOf(dir);
  rmSync(join(to, 'server.lock'), { force: true });
  return to;
};

// ------------------------------------------------------------------ 6. the flag off
describe('QA S3.6a: the flag off', () => {
  it('a folder with an S2 realm in it: the server never opens it, its routes are not there', async () => {
    const cfg = configFor();
    let app = await startServer(cfg, { log: () => {} });
    const { key } = await invite(app, 'one');
    await app.close();
    await layOut(cfg.dataDir, v1());
    const before = files(cfg.dataDir);
    app = await startServer(cfg, { log: () => {} });
    expect([app.realm, app.sockets]).toEqual([null, null]);
    expect((await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } })).status).toBe(404);
    expect(Object.keys((await (await fetch(`${app.url}/status`)).json()) as object)).not.toContain('realm');
    await app.close();
    expect(files(cfg.dataDir)).toEqual(before);
    expect(existsSync(join(cfg.dataDir, 'realms/realm2/damaged'))).toBe(false);
  }, 30_000);
});
