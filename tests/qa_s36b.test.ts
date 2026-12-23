// QA of S3.6b (docs/design/server-s3.md "Build plan S3.6b" §4), written to break it: sixteen seats, over real sockets made of
// raw bytes. Every server is the test's own (port 0, a temp folder), its loop running as in play.
// The kill of the process: scripts/realmkill.ts. A vanished phone at the server's own times takes 80 s: S36B_LIVE=1.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { charOf } from '../src/game/actor';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { mailboxOf } from '../src/game/mail';
import { PROTO } from '../src/game/realm/wire';
import { VERSION, startServer, type ServerApp, type StartOptions } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import type { RealmOptions } from '../server/realm';
import { GRACE_MS, IDLE_MS, type Seat } from '../server/seats';
import { put, wealth } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qa36b-'));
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
const seatOf = (w: Served, pid: string) => (w.host as any).seats.in.get(pid) as Seat;
const charIn = (w: Served, pid: string) => charOf(w.host.game, seatOf(w, pid).actor);
const players = (w: Served) => w.host.status().players;
const errors = (w: Served) => w.lines.filter((l) => /error/i.test(l));
/** All the coin, goods and gear of the realm and of those seated, from memory. */
const inMemory = (w: Served, who: Who[]) =>
  wealth({ state: w.host.realmDoc().world as any, people: who.map((x) => ({ character: charIn(w, x.id) as any, world: seatOf(w, x.id).actor.mine as any })) });
/** The same as a stopped server's folder has it, read by a server started on it. */
const onDisk = async (w: Served, who: Who[]) => {
  const read = async (name: string) => (await w.app.storage.readDoc<any>(`realms/${w.host.id}/${name}`))!.doc;
  const docs = [];
  for (const x of who) docs.push(await read(`players/${x.id}`));
  return wealth({ state: (await read('state')).world, people: docs });
};

/** A client's masked frame. */
function frame(body: Buffer | string, op = 0x81): Buffer {
  const p = Buffer.from(body as string);
  const head = p.length < 126 ? Buffer.from([op, 0x80 | p.length]) : p.length < 65536 ? Buffer.from([op, 0xfe, p.length >> 8, p.length & 255]) : Buffer.alloc(10);
  if (p.length >= 65536) (head[0] = op), (head[1] = 0xff), head.writeBigUInt64BE(BigInt(p.length), 2);
  const mask = [7, 1, 9, 3];
  for (let i = 0; i < p.length; i++) p[i] ^= mask[i & 3];
  return Buffer.concat([head, Buffer.from(mask), p]);
}
const closing = (code: number) => frame(Buffer.from([code >> 8, code & 255]), 0x88);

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
/** Everyone at the Trading Post, with `logs` ash logs and `gold`. */
async function atPost(w: Served, who: Who[], logs: number, gold = 5000) {
  const post = await (async () => {
    let m: { x: number; y: number } | undefined;
    await until(() => !!(m = w.host.world.stations.find((s) => s.id === 'market')));
    return m!;
  })();
  for (const x of who) {
    put(w.host, x.id, post.x, post.y);
    w.host.as(x.id, () => {
      const g = w.host.game;
      g.p.gold = gold;
      addMat(g.p.inv, 'log_ash', logs);
    });
  }
  return post;
}

// ------------------------------------------------------------------ 1. a phone that vanishes, at the server's own times
describe('QA S3.6b: a phone that vanishes without a close', () => {
  it.runIf(process.env.S36B_LIVE)('real time, no option shortened: kept 45 to 75 s in all, then saved and free; back from a second phone before the server knows, or in the grace: at once, the same character', async () => {
    const w = await serve({ maxPlayers: 4 });
    const [gone, early, late, eye] = people;
    const who = [gone, early, late, eye];
    const d = await party(w, who);
    await atPost(w, who, 10);
    const all = inMemory(w, who);
    const ch = who.map((x) => charIn(w, x.id));
    // each sells in its last breath, then its network is gone: nothing is read, nothing is said, nothing is closed
    for (const x of d.slice(0, 3)) x.op('marketSell', ['log_ash', 900, 2]);
    expect(await until(() => d.slice(0, 3).every((x) => x.got('ack').length === 1))).toBe(true);
    for (const x of d.slice(0, 3)) x.s.pause();
    const t0 = Date.now();
    const alive = setInterval(() => eye && d[3].send({ t: 'ping', d: { t: 1 } }), 5000);
    const lost: number[] = [];
    let freed = 0;
    const watch = setInterval(() => {
      [gone, early, late].forEach((x, i) => (lost[i] ??= seatOf(w, x.id)?.lostAt ? Date.now() - t0 : (undefined as never)));
      if (!freed && !w.host.seated(gone.id)) freed = Date.now() - t0;
    }, 20);
    try {
      await sleep(20_000);
      const second = await Device.join(w, early);
      expect([second.bye(), charIn(w, early.id) === ch[1], players(w)]).toEqual([undefined, true, 4]);
      second.op('marketSell', ['log_ash', 901, 1]);
      const live = setInterval(() => second.send({ t: 'ping', d: { t: 1 } }), 5000);
      expect(await until(() => lost[2] !== undefined, 60_000)).toBe(true);
      expect(w.host.seated(late.id)).toBe(true);
      await sleep(10_000);
      expect([w.host.seated(late.id), w.host.seated(gone.id)]).toEqual([true, true]);
      const third = await Device.join(w, late);
      expect([third.bye(), charIn(w, late.id) === ch[2], seatOf(w, late.id).lostAt]).toEqual([undefined, true, null]);
      expect(await until(() => freed > 0, 30_000)).toBe(true);
      console.log(`vanished: noticed after ${lost[0]} ms, seat free after ${freed} ms`);
      expect(lost[0]).toBeGreaterThanOrEqual(44_000);
      expect(lost[0]).toBeLessThan(61_500);
      expect(freed - lost[0]).toBeGreaterThanOrEqual(GRACE_MS - 100);
      expect(freed).toBeLessThan(76_500);
      expect(lost[1]).toBeUndefined();
      await sleep(6000); // (past what is left of the third's first grace)
      expect([early, late, eye].map((x) => w.host.seated(x.id))).toEqual([true, true, true]);
      clearInterval(live);
      // the one who vanished comes back at last: as they left
      const back = await Device.join(w, gone);
      expect([back.bye(), players(w)]).toEqual([undefined, 4]);
      expect(inMemory(w, who)).toBe(all);
      expect(w.host.game.s.market.orders.filter((o) => o.mat === 'log_ash' && [900, 901].includes(o.price)).length).toBe(4);
      expect(errors(w)).toEqual([]);
    } finally {
      clearInterval(alive);
      clearInterval(watch);
      for (const x of d) x.s.destroy();
    }
    await w.app.close();
  }, 150_000);
});

// ------------------------------------------------------------------ 2. arrivals
describe('QA S3.6b: arrivals', () => {
  it('two at the same moment for the one idle seat (IDLE_MS itself, the clock moved): one is in, the other hears `full`, one is out, never 17', async () => {
    const w = await serve();
    const who = people.slice(0, 16);
    const d = await party(w, who);
    let most = 0;
    const watch = () => void (most = Math.max(most, players(w)));
    w.host.afterTick.add(watch);
    charIn(w, who[5].id).gold = 4321;
    w.clock.skew += IDLE_MS;
    d.forEach((x, i) => x.send(i === 5 ? { t: 'ping', d: { t: 1 } } : { t: 'stop', s: 1 }));
    expect(await until(() => d.every((x, i) => i === 5 || x.got('ack').length > 0))).toBe(true);
    const two = await Promise.all([people[16], people[17]].map((x) => Device.open(w, x)));
    two.forEach((x, i) => x.hello(people[16 + i].name));
    await Promise.all(two.map((x) => x.settled()));
    expect(two.map((x) => x.bye() ?? 'in').sort()).toEqual(['full', 'in']);
    expect(await until(() => d[5].bye() === 'idle')).toBe(true);
    await sleep(300);
    expect(d.filter((x) => x.bye()).length).toBe(1);
    expect([players(w), most]).toEqual([16, 16]);
    // (their document is one of a save's many, each flushed to the disk in turn: a busy machine takes more than those 300 ms)
    const kept = () => w.app.storage.readDoc<any>(`realms/${w.host.id}/players/${who[5].id}`);
    for (const end = Date.now() + 8000; !(await kept()) && Date.now() < end; ) await sleep(20);
    expect((await kept())?.doc.character.gold).toBe(4321);
    // the one who gave the seat up asks again: nobody is idle now
    const again = await Device.join(w, who[5]);
    expect([again.bye(), players(w)]).toEqual(['full', 16]);
    expect(errors(w)).toEqual([]);
    for (const x of [...d, ...two]) x.s.destroy();
    await w.app.close();
  }, 60_000);

  it('nor does someone whose character cannot be opened; the same newcomer with a name does get the seat', async () => {
    const w = await serve({ maxPlayers: 2 });
    const d = await party(w, people.slice(0, 2));
    await w.app.storage.writeDoc(`realms/${w.host.id}/players/${people[3].id}`, { v: 99, id: people[3].id });
    w.clock.skew += IDLE_MS;
    for (const x of d) x.send({ t: 'ping', d: { t: 1 } });
    await until(() => d.every((x) => x.got('pong').length > 0));
    const broken = await Device.open(w, people[3]);
    broken.hello();
    await broken.settled();
    expect([broken.bye(), players(w), d.map((x) => x.bye())]).toEqual(['broken', 2, [undefined, undefined]]);
    const named = await Device.open(w, people[2]);
    named.hello(people[2].name);
    await named.settled();
    expect([named.bye(), players(w), w.host.seated(people[2].id)]).toEqual([undefined, 2, true]);
    for (const x of [...d, broken, named]) x.s.destroy();
    await w.app.close();
  }, 40_000);
  it('someone who cannot come in yet (a new character who has given no name) puts no idle player out', async () => {
    const w = await serve({ maxPlayers: 2 });
    const d = await party(w, people.slice(0, 2));
    w.clock.skew += IDLE_MS;
    for (const x of d) x.send({ t: 'ping', d: { t: 1 } });
    await until(() => d.every((x) => x.got('pong').length > 0));
    // the page of a first visit: its hello has no name, and it is asked for one
    const first = await Device.open(w, people[2]);
    first.hello();
    await first.settled();
    const heard = [first.bye(), players(w)];
    console.log(`a hello without a name in a full realm with idle players: ${JSON.stringify(heard)}; the idle ones heard ${JSON.stringify(d.map((x) => x.bye()))}`);
    for (const x of [...d, first]) x.s.destroy();
    await w.app.close();
    expect(heard).toEqual(['name', 2]);
  }, 40_000);

  it('twenty at one moment for sixteen seats: sixteen are in, four hear `full`, all with numbers and names of their own; each sells a thing to the next: each receipt has one reader; a restart with every seat taken, three of them hung, cut or in the grace, loses nothing', async () => {
    const w = await serve();
    let most = 0;
    w.host.afterTick.add(() => void (most = Math.max(most, players(w))));
    const come = people.slice(0, 20);
    const devices = await Promise.all(come.map((x) => Device.open(w, x, true)));
    expect(devices.map((x) => x.status)).toEqual(come.map(() => '101'));
    devices.forEach((x, i) => x.hello(come[i].name));
    await Promise.all(devices.map((x) => x.settled()));
    await sleep(300);
    const inside = come.map((x, i) => [x, devices[i]] as const).filter(([, x]) => !x.bye());
    expect([inside.length, devices.filter((x) => x.bye() === 'full').length, most]).toEqual([16, 4, 16]);
    const who = inside.map(([x]) => x);
    const d = inside.map(([, x]) => x);
    expect(new Set(who.map((x) => seatOf(w, x.id).n)).size).toBe(16);

    // a round of gear: each lists a blade, the next one buys it
    await atPost(w, who, 5);
    who.forEach((x, i) => (charIn(w, x.id).inv[20] = { kind: 'item', item: Object.assign(makeItem(new RNG(i + 1), 'sword', 1, 1, 0), { uid: `blade_${x.name}`, name: `Blade of ${x.name}` }) }));
    const all = inMemory(w, who);
    for (const [i, x] of d.entries()) expect((await x.ask('listGear', [20, 100 + i])).ok, who[i].name).toBe(true);
    const listed = who.map((x) => w.host.game.s.market.listings.find((l) => l.item.uid === `blade_${x.name}`)!.id);
    // (the last is bought twice at one moment: one gets it)
    const buys = d.map((x, i) => x.op('buyGearListing', [listed[(i + 15) % 16]]));
    const twice = d[5].op('buyGearListing', [listed[15]]);
    expect(await until(() => d.every((x, i) => !!x.acked(buys[i])) && !!d[5].acked(twice))).toBe(true);
    expect([d[0].acked(buys[0]).ok, d[5].acked(twice).ok].filter(Boolean).length).toBe(1);
    expect(d.slice(1).every((x, i) => x.acked(buys[i + 1]).ok)).toBe(true);
    await until(() => d.every((x) => x.raw.includes('bought your')));
    await sleep(300);
    d.forEach((x, i) => {
      const receipts = x.raw.match(/bought your \[Blade of \w+\]/g) ?? [];
      expect(new Set(receipts), who[i].name).toEqual(new Set([`bought your [Blade of ${who[i].name}]`]));
    });
    // a tax is all that left: the gear is all there, once each
    const uids = (t: string) => (JSON.parse(t)[2] as string[]).filter((u) => u.startsWith('blade_'));
    expect(uids(inMemory(w, who))).toEqual(uids(all));

    // the stop: a trade in flight for each, one hung, one cut, one gone for a moment
    const before = inMemory(w, who);
    d[1].s.destroy();
    d[2].s.write(closing(1001));
    expect(await until(() => [1, 2].every((i) => seatOf(w, who[i].id).lostAt !== null))).toBe(true);
    const numbers = who.map((x) => seatOf(w, x.id).n);
    for (const x of d) if (!x.s.destroyed) x.op('marketSell', ['log_ash', 950, 1]);
    const t0 = Date.now();
    await w.app.close();
    const took = Date.now() - t0;
    expect(took).toBeLessThan(10_000);
    expect(d.filter((_, i) => i > 2).map((x) => x.bye())).toEqual(Array(13).fill('closing'));
    for (const x of devices) x.s.destroy();
    const v = await serve({}, {}, w.home);
    expect(await onDisk(v, who)).toBe(before);
    const back = await Promise.all(who.map((x) => Device.open(v, x)));
    for (const x of back) x.hello();
    await Promise.all(back.map((x) => x.settled()));
    expect(back.map((x) => x.bye())).toEqual(who.map(() => undefined));
    expect(who.map((x) => [seatOf(v, x.id).n, charIn(v, x.id).name])).toEqual(who.map((x, i) => [numbers[i], x.name]));
    expect(inMemory(v, who)).toBe(before);
    expect([...errors(w), ...errors(v)]).toEqual([]);
    for (const x of back) x.s.destroy();
    await v.app.close();
  }, 120_000);

  it('sixteen long walks at one moment: everyone has their first piece within sixteen ticks; one of them floods, three times: closed each time, and the others are answered', async () => {
    const w = await serve({ loop: false });
    const who = people.slice(0, 16);
    const joined: Device[] = [];
    for (const x of who) joined.push(await Device.join(w, x));
    for (let i = 0; i < 20; i++) w.host.tick();
    const hub = w.host.big.plan.hub('hollin_cross')!;
    for (const x of joined) x.send({ t: 'walk', s: 1, d: { x: hub.musterX, y: hub.musterY } });
    expect(await until(() => joined.every((x) => x.got('ack').length > 0))).toBe(true);
    expect(joined.map((x) => x.got('ack')[0].ok)).toEqual(who.map(() => true));
    const first = new Map<string, number>();
    const cost: number[] = [];
    for (let t = 1; t <= 40; t++) {
      cost.push(w.host.tick());
      for (const x of who) if (!first.has(x.id) && seatOf(w, x.id).actor.rt.path.length) first.set(x.id, t);
      await sleep(1);
    }
    expect(first.size).toBe(16);
    expect(Math.max(...first.values())).toBeLessThanOrEqual(16);
    console.log(`16 walks: first pieces by tick ${Math.max(...first.values())}; ticks ${cost.sort((a, b) => b - a).slice(0, 4).map((x) => x.toFixed(1))} ms at most`);
    const run = setInterval(() => w.host.tick(), 50);
    let foe = joined[0];
    const dropped = () => w.app.sockets!.stats().dropped;
    for (let k = 1; k <= 3; k++) {
      foe.s.write(Buffer.concat(Array(10_000).fill(frame('{"t":"stop"}'))));
      const t0 = Date.now();
      const s = joined[k].op('sortBags', []);
      expect(await until(() => !!joined[k].acked(s))).toBe(true);
      expect(Date.now() - t0).toBeLessThan(1000);
      expect(await until(() => foe.bye() === 'flood')).toBe(true);
      expect([dropped(), w.host.seated(who[0].id)]).toEqual([1001 * k, false]);
      foe.s.destroy();
      foe = await Device.join(w, who[0]);
      expect(foe.bye()).toBeUndefined();
    }
    clearInterval(run);
    expect(joined.slice(1).map((x) => x.bye())).toEqual(Array(15).fill(undefined));
    expect(errors(w)).toEqual([]);
    for (const x of [...joined, foe]) x.s.destroy();
    await w.app.close();
  }, 90_000);
});

// ------------------------------------------------------------------ 3. two devices of one player
describe('QA S3.6b: two devices of one player', () => {
  it('forty swaps as fast as they come, a sale in flight at each, the older device cut, closed, saying goodbye late or hung: one seat, the same character, no grace, no leave; no sale twice, every one acknowledged is on the book', async () => {
    const w = await serve({ maxPlayers: 2 });
    const [me, eye] = people;
    const [a, b] = await party(w, [me, eye]);
    await atPost(w, [me], 200);
    const seat = seatOf(w, me.id);
    const all = inMemory(w, [me, eye]);
    const saves = w.host.status().saves.count;
    let graces = 0;
    w.host.afterTick.add(() => void (seat.lostAt !== null && graces++));
    const acked: number[] = [];
    let cur = a;
    const olds: Device[] = [];
    for (let i = 0; i < 40; i++) {
      if (i % 10 === 9) await sleep(2100); // (a hung device is let go after 2 s, and the calls of a key are limited)
      const next = await Device.open(w, me, i % 10 === 4);
      expect(next.status, `swap ${i}`).toBe('101');
      // both at one moment, in either order
      const sale = () => cur.op('marketSell', ['log_ash', 1000 + i, 1]);
      let s: number;
      if (i % 2) (s = sale()), next.hello();
      else next.hello(), (s = sale());
      await next.settled();
      expect(next.bye(), `swap ${i}`).toBeUndefined();
      expect(await until(() => cur.bye() === 'elsewhere'), `swap ${i}`).toBe(true);
      if (cur.acked(s)?.ok) acked.push(1000 + i);
      cur.op('marketSell', ['log_ash', 5000 + i, 1]); // (a device that was told goes on talking)
      if (i % 4 === 0) cur.s.destroy();
      else if (i % 4 === 1) cur.s.write(closing(1000));
      else if (i % 4 === 2) cur.s.write(closing(1001));
      olds.push(cur);
      cur = next;
    }
    await sleep(300);
    const book = w.host.game.s.market.orders.filter((o) => o.owner === `p:${seat.n}`).map((o) => [o.price, o.qty]);
    expect(book.filter(([p]) => p >= 5000)).toEqual([]);
    expect(new Set(book.map(([p]) => p)).size).toBe(book.length);
    expect(book.every(([, q]) => q === 1)).toBe(true);
    for (const p of acked) expect(book.some(([x]) => x === p), `sale at ${p}`).toBe(true);
    expect(acked.length).toBeGreaterThan(5);
    expect([seatOf(w, me.id) === seat, players(w), graces, w.host.status().saves.count - saves]).toEqual([true, 2, 0, 0]);
    expect(inMemory(w, [me, eye])).toBe(all);
    expect([cur.bye(), b.bye()]).toEqual([undefined, undefined]);
    // the live one still has its frames, and one socket is left of all of them
    const f = cur.got('d').length;
    expect(await until(() => cur.got('d').length > f + 5)).toBe(true);
    for (const x of olds) x.s.destroy();
    expect(await until(() => w.app.sockets!.stats().sockets === 2)).toBe(true);
    expect(errors(w)).toEqual([]);
    for (const x of [cur, b]) x.s.destroy();
    await w.app.close();
  }, 90_000);

  it('a goodbye of one device and the hello of the other at one moment, in either order: the player ends up in, once, with everything', async () => {
    const w = await serve({ maxPlayers: 1 });
    const [me] = people;
    let cur = await Device.join(w, me);
    await atPost(w, [me], 50);
    const all = inMemory(w, [me]);
    for (let i = 0; i < 16; i++) {
      const next = await Device.open(w, me);
      if (i === 8) await sleep(1000);
      cur.op('marketSell', ['log_ash', 1000 + i, 1]);
      if (i % 2) cur.s.write(closing(1000)), next.hello();
      else next.hello(), cur.s.write(closing(1000));
      await next.settled();
      expect([i, next.bye(), players(w)]).toEqual([i, undefined, 1]);
      cur.s.destroy();
      cur = next;
    }
    await sleep(200);
    expect([w.host.seated(me.id), seatOf(w, me.id).lostAt]).toEqual([true, null]);
    expect(inMemory(w, [me])).toBe(all);
    cur.s.write(closing(1000));
    expect(await until(() => players(w) === 0)).toBe(true);
    expect(errors(w)).toEqual([]);
    cur.s.destroy();
    await w.app.close();
    const v = await serve({}, {}, w.home);
    expect(await onDisk(v, [me])).toBe(all);
    await v.app.close();
  }, 60_000);

  it('a purchase from someone whose line is cut, in their grace and after it: paid once, in the purse or in the mail', async () => {
    const w = await serve({ maxPlayers: 2, graceMs: 1500 });
    const who = people.slice(0, 2);
    const [me, eye] = who;
    const [a, b] = await party(w, who);
    await atPost(w, who, 20);
    expect((await a.ask('marketSell', ['log_ash', 200, 10])).ok).toBe(true);
    const goods = () => [charIn(w, eye.id).gold, countMat(charIn(w, eye.id).inv, 'log_ash')];
    a.s.destroy();
    expect(await until(() => seatOf(w, me.id).lostAt !== null)).toBe(true);
    const purse = () => w.host.as(me.id, () => w.host.game.p.gold + mailboxOf(w.host.game).gold);
    expect((await b.ask('marketBuy', ['log_ash', 200, 4])).ok).toBe(true);
    expect(w.host.seated(me.id)).toBe(true);
    const inGrace = purse();
    expect(inGrace).toBeGreaterThan(5000 + 4 * 200 * 0.8);
    expect(await until(() => !w.host.seated(me.id))).toBe(true);
    expect((await b.ask('marketBuy', ['log_ash', 200, 6])).ok).toBe(true);
    expect(goods()).toEqual([5000 - 2000, 30]);
    const back = await Device.join(w, me);
    expect(back.bye()).toBeUndefined();
    const paid = purse();
    expect(paid - 5000).toBeCloseTo(((inGrace - 5000) / 4) * 10, 1);
    // out and in again: not once more
    back.s.write(closing(1000));
    expect(await until(() => !w.host.seated(me.id))).toBe(true);
    back.s.destroy();
    const last = await Device.join(w, me);
    expect(purse()).toBe(paid);
    expect(errors(w)).toEqual([]);
    for (const x of [b, last]) x.s.destroy();
    await w.app.close();
  }, 40_000);
});

// ------------------------------------------------------------------ 4. hostile bytes
describe('QA S3.6b: hostile messages beside a seated player', () => {
  const deep = (k: number) => '['.repeat(k) + ']'.repeat(k);
  const text = (s: string) => frame(s);
  const bytes: [string, Buffer][] = [
    ['an empty text', text('')],
    ['null', text('null')],
    ['a list', text('[]')],
    ['no kind', text('{}')],
    ['a kind that is a number', text('{"t":5}')],
    ['a kind of the prototype', text('{"t":"__proto__","s":1,"d":{"__proto__":{"x":1}}}')],
    ['a second hello, as somebody else', text(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION, name: 'Other', pid: 'p_x' } }))],
    ['an op without a name', text('{"t":"op","s":1}')],
    ['an op of the prototype', text('{"t":"op","s":1,"d":{"o":"constructor","a":[]}}')],
    ['an op with nested arguments', text(`{"t":"op","s":1,"d":{"o":"marketSell","a":[${deep(4000)},1,1]}}`)],
    ['an op whose slots are nested', text(`{"t":"op","s":1,"d":{"o":"sellToVendor","a":[0],"x":{"0":${deep(4000)},"__proto__":1}}}`)],
    ['a number too large', text('{"t":"walk","s":1,"d":{"x":1e999,"y":-1e999}}')],
    ['a sale of a negative, a fraction, a huge price', Buffer.concat([[-5, 1], [1e308, 1e308], [0.0001, 0.5], [1, -3]].map(([p, q]) => text(JSON.stringify({ t: 'op', s: 1, d: { o: 'marketSell', a: ['log_ash', p, q] } }))))],
    ['a ping that asks for 16 kB back', text(`{"t":"ping","d":{"t":"${'x'.repeat(16_300)}"}}`)],
    ['a ping nested 8,000 deep', text(`{"t":"ping","d":{"t":${deep(8000)}}}`)],
    ['one byte over 16 kB', text('x'.repeat(16 * 1024 + 1))],
    ['4 GB announced', Buffer.from([0x81, 0xff, 0, 0, 0, 1, 0, 0, 0, 0, 1, 2, 3, 4])],
    ['binary', frame('{}', 0x82)],
    ['no mask', Buffer.from([0x81, 0x02, 0x7b, 0x7d])],
    ['a reserved bit', frame('{}', 0xc1)],
    ['not UTF-8', frame(Buffer.from([0xff, 0xfe, 0xfd]))],
    ['a continuation of nothing', frame('{}', 0x80)],
    ['70 fragments', Buffer.concat([frame('{', 0x01), ...Array(70).fill(frame(' ', 0x00))])],
    ['a close of one byte', frame(Buffer.from([3]), 0x88)],
    ['a ping frame of 126 bytes', frame(Buffer.alloc(126), 0x89)],
  ];
  it('each kind of bad message ends at most that socket: the neighbour misses nothing, the same character comes back at once, nothing is made or lost', async () => {
    const w = await serve();
    const eye = people[25];
    const [b] = await party(w, [eye]);
    const said: string[] = [];
    for (const [i, [what, msg]] of bytes.entries()) {
      const who = people[i % 25];
      const d = await Device.join(w, who);
      expect([what, d.bye()]).toEqual([what, undefined]);
      const all = inMemory(w, [who, eye]);
      const actor = seatOf(w, who.id).actor;
      d.s.write(msg);
      await sleep(60);
      const ack = await b.ask('sortBags', []);
      expect([what, !!ack, b.bye(), w.host.state]).toEqual([what, true, undefined, 'running']);
      said.push(`${what}: ${d.bye() ?? (d.closeCode || (d.closed ? 'cut' : 'stays'))}`);
      const again = await Device.join(w, who);
      expect([what, again.bye(), charIn(w, who.id).name]).toEqual([what, undefined, who.name]);
      expect(inMemory(w, [who, eye]), what).toBe(all);
      if (!d.bye() && !d.closed) expect(seatOf(w, who.id).actor, what).toBe(actor);
      again.s.write(closing(1000));
      expect(await until(() => !w.host.seated(who.id)), what).toBe(true);
      for (const x of [d, again]) x.s.destroy();
    }
    console.log(said.join(' | '));
    expect(({} as any).x).toBeUndefined();
    console.log(`log: ${JSON.stringify(errors(w))}`);
    expect(errors(w)).toEqual([]);
    b.s.destroy();
    await w.app.close();
  }, 120_000);
});

// ------------------------------------------------------------------ 5. invites
describe('QA S3.6b: invites', () => {
  it('revoked at every point of a stay (a ticket in hand, before the hello, while the character loads, in play, in the grace): out within a second or so, never in again, whole; a new key gives the same character back', async () => {
    const w = await serve({ graceMs: 60_000 });
    const [t, h, l, p, g, eye] = people;
    const every = [t, h, l, p, g];
    for (const x of every) (await Device.join(w, x)).s.write(closing(1000)); // (each has a character)
    expect(await until(() => players(w) === 0)).toBe(true);
    const e = await Device.join(w, eye);
    const ticketOf = async (x: Who) => ((await (await fetch(`${w.app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': x.key } })).json()) as any).ticket as string;
    const held = await ticketOf(t);
    const mute = await Device.open(w, h);
    const inPlay = await Device.join(w, p);
    charIn(w, p.id).gold = 4321;
    const cut = await Device.join(w, g);
    cut.s.destroy();
    expect(await until(() => seatOf(w, g.id).lostAt !== null)).toBe(true);
    // (its load takes 3 s here)
    const real = w.host.join.bind(w.host);
    w.host.join = async (pid, name) => (pid === l.id && (await sleep(3000)), real(pid, name));
    const loading = await Device.open(w, l);
    loading.hello();
    for (const x of every) {
      let j = await admin(w.app, `/api/admin/players/${x.id}/revoke`);
      while (!j.ok) await sleep(200), (j = await admin(w.app, `/api/admin/players/${x.id}/revoke`));
    }
    expect(await until(() => [mute, loading, inPlay].every((x) => x.bye() === 'revoked') && !w.host.seated(g.id) && !w.host.seated(p.id), 2500)).toBe(true);
    mute.hello();
    expect((await Device.knock(w, held)).status).toBe('401');
    await sleep(3300);
    expect([players(w), every.map((x) => w.host.seated(x.id)), e.bye()]).toEqual([1, every.map(() => false), undefined]);
    w.host.join = real;
    const shut = await fetch(`${w.app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': p.key } });
    expect(shut.status).toBe(401);
    let j = await admin(w.app, `/api/admin/players/${p.id}/rekey`);
    while (!j.ok) await sleep(200), (j = await admin(w.app, `/api/admin/players/${p.id}/rekey`));
    const back = await Device.join(w, { ...p, key: String(j.link).split('#k=')[1] });
    expect([back.bye(), back.got('welcome')[0].pid, charIn(w, p.id).gold]).toEqual([undefined, p.id, 4321]);
    expect(errors(w)).toEqual([]);
    for (const x of [mute, inPlay, loading, back, e]) x.s.destroy();
    await w.app.close();
  }, 60_000);
});

// ------------------------------------------------------------------ 6. privacy
describe('QA S3.6b: what the others are sent', () => {
  it("nothing of one player's bags, vault, purse, mail, map, orders' ids, own lines, id, label or key in any frame of two others: beside them, coming later, after they are cut, after they left", async () => {
    const w = await serve({ graceMs: 1500 });
    const who = people.slice(0, 3);
    const [me, near, later] = who;
    const [a, b] = await party(w, [me, near]);
    await atPost(w, [me, near], 5);
    const mark = (seed: number, uid: string) => Object.assign(makeItem(new RNG(seed), 'sword', 1, 1, 0), { uid, name: uid });
    const g = w.host.game;
    const speak = (tag: string) =>
      w.host.as(me.id, () => {
        g.system(`SECRET_system_${tag}`);
        g.toast(`SECRET_toast_${tag}`);
        g.say('', `SECRET_loot_${tag}`, 'loot');
        g.say('Somebody', `SECRET_whisper_${tag}`, 'whisper');
        g.say('', `SECRET_receipt_${tag}`, 'trade', undefined, true);
        g.emit('inv');
      });
    w.host.as(me.id, () => {
      g.p.gold = 48151623;
      g.p.inv[20] = { kind: 'item', item: mark(1, 'SECRET_bag') };
      g.p.stash[0] = { kind: 'item', item: mark(2, 'SECRET_vault') };
      const box = mailboxOf(g);
      box.items.push(mark(3, 'SECRET_mail'));
      box.gold = 42108151;
      g.actor.mine.realm2 = { explored: 'SECRET_map' } as never;
      g.dropLoot(g.p.x + 6, g.p.y, { kind: 'item', item: mark(4, 'SECRET_drop') }, 0); // (out of reach: it lies there)
    });
    speak('live');
    // (theirs have it: the marks do travel)
    expect(await until(() => ['SECRET_bag', 'SECRET_vault', 'SECRET_mail', 'SECRET_drop', 'SECRET_system_live', 'SECRET_whisper_live', 'SECRET_receipt_live', 'SECRET_toast_live', '48151623', '42108151'].every((x) => a.raw.includes(x)), 6000)).toBe(true);
    b.send({ t: 'resync' });
    const c = await Device.join(w, later);
    await until(() => b.got('snap').length === 2 && c.got('d').length > 25);
    a.s.destroy();
    expect(await until(() => seatOf(w, me.id).lostAt !== null)).toBe(true);
    speak('grace');
    b.send({ t: 'resync' });
    expect(await until(() => !w.host.seated(me.id))).toBe(true);
    const f = b.got('d').length;
    await until(() => b.got('d').length > f + 25);
    b.s.write(closing(1001));
    const b2 = await Device.join(w, near);
    await until(() => b2.got('d').length > 12);
    for (const [x, self] of [[b, near], [c, later], [b2, near]] as const) {
      expect(x.raw.match(/.{0,300}SECRET_\w+.{0,80}/g)).toBeNull();
      for (const no of ['48151623', '42108151', me.id, me.key.slice(4), self.key.slice(4), 'LABEL_', 'hm1_', 'hma_']) expect(x.raw.includes(no), no).toBe(false);
    }
    expect(w.lines.join('\n')).not.toMatch(/hm1_|hma_|SECRET_/);
    for (const x of [b, b2, c]) x.s.destroy();
    await w.app.close();
  }, 60_000);

  it('what one player picks up (coin, the name of a thing) is not written over their head on the screens of those near', async () => {
    const w = await serve({ maxPlayers: 2 });
    const who = people.slice(0, 2);
    const [a, b] = await party(w, who);
    await atPost(w, who, 0);
    w.host.as(who[0].id, () => {
      const g = w.host.game;
      g.dropLoot(g.p.x + 0.2, g.p.y, { kind: 'item', item: Object.assign(makeItem(new RNG(4), 'sword', 1, 1, 0), { name: 'SECRET_blade' }) }, 0);
      g.dropLoot(g.p.x, g.p.y, null, 7331);
    });
    await until(() => a.raw.includes('SECRET_blade') && a.raw.includes('+7331g'));
    await sleep(500);
    const read = [a, b].map((x) => [x.raw.includes('SECRET_blade'), x.raw.includes('+7331g')]);
    console.log(`picked up by one, read by both: ${JSON.stringify(read)}`);
    for (const x of [a, b]) x.s.destroy();
    await w.app.close();
    expect(read).toEqual([[true, true], [false, false]]);
  }, 30_000);
  it('side by side: B is sent nothing of what A gains (coin, goods, gear, xp, a level), and still sees the damage A deals', async () => {
    const w = await serve({ maxPlayers: 2 });
    const who = people.slice(0, 2);
    const [a, b] = await party(w, who);
    await atPost(w, who, 0);
    w.host.as(who[0].id, () => {
      const g = w.host.game;
      g.dropLoot(g.p.x, g.p.y, { kind: 'item', item: Object.assign(makeItem(new RNG(4), 'sword', 1, 1, 0), { name: 'SECRET_blade' }) }, 0);
      g.dropLoot(g.p.x, g.p.y, { kind: 'mat', id: 'log_ash', qty: 77 }, 0);
      g.dropLoot(g.p.x, g.p.y, null, 7331);
      g.addXp('mining', 5000);
      const m = g.spawnBoss(g.p.x + 1, g.p.y, 5, 'Post', '#aa3333', '#ffcc33');
      m.boss = false;
      g.hitMonster(m, 40, g.actor.ref);
    });
    // floaters as sent: ['f', x, y, text, color, ...]
    const read = (x: Device) => [...x.raw.matchAll(/\["f",[-\d.]+,[-\d.]+,"([^"]*)"/g)].map((m) => m[1]);
    const gains = [/SECRET_blade/, /\+7331g/, /\+77 /, / xp$/, /Mining \d+!/];
    expect(await until(() => gains.every((re) => read(a).some((t) => re.test(t))))).toBe(true);
    await sleep(300);
    const number = read(a).find((t) => /^✦?\d+$/.test(t))!;
    expect(number).toBeTruthy();
    expect(read(b)).toContain(number);
    expect(read(b).filter((t) => gains.some((re) => re.test(t)))).toEqual([]);
    // nor by another way: a toast, a line, the thing on the ground
    for (const re of [/SECRET_blade/, /7331/]) expect(b.raw).not.toMatch(re);
    for (const x of [a, b]) x.s.destroy();
    await w.app.close();
  }, 30_000);
  it('a message nested too deep is refused before anything reads it: `bad`, no line in the log however often; brackets inside a text are only text', async () => {
    const w = await serve({ maxPlayers: 2 });
    const [who] = people;
    for (let i = 0; i < 3; i++) {
      const d = await Device.join(w, who);
      d.s.write(frame(`{"t":"ping","d":{"t":${'['.repeat(8000)}${']'.repeat(8000)}}}`));
      expect(await until(() => d.bye() === 'bad')).toBe(true);
      d.s.destroy();
    }
    const d = await Device.join(w, who);
    d.s.write(frame(`{"t":"ping","d":{"t":"${'['.repeat(500)}"}}`));
    d.send({ t: 'ping', d: { t: 12.5 } });
    expect(await until(() => d.got('pong').length === 2)).toBe(true);
    expect([d.got('pong').map((x: any) => x.t), d.bye()]).toEqual([[0, 12.5], undefined]);
    expect(errors(w)).toEqual([]);
    d.s.destroy();
    await w.app.close();
  }, 30_000);
});
