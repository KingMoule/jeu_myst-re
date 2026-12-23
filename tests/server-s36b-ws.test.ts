// S3.6b (docs/design/server-s3.md "Build plan S3.6b" §2): several players over real sockets, one of them hostile, broken or
// unlucky; the others play on. A server of the test's own (a temp folder, port 0), its loop off: the test ticks it. Short
// times: a grace of 400 ms, a ping every 100 ms (a silence of 300 ms only where the case is about it: QUICK).
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { VERSION, startServer, type ServerApp, type StartOptions } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import type { RealmOptions } from '../server/realm';
import type { Seat } from '../server/seats';
import { MAT } from '../src/data/items';
import { charOf } from '../src/game/actor';
import { PROTO } from '../src/game/realm/wire';
import { wealth } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-s36bw-'));
const apps: ServerApp[] = [];
afterAll(async () => {
  for (const a of apps) await a.close();
  rmSync(root, { recursive: true, force: true });
});
const GRACE = 400;
let n = 0;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const until = async (what: () => boolean, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end && !what(); ) await sleep(5);
  return what();
};

/** A server with `seats` seats; `lines`: its log. */
async function serve(seats: number, realm: Partial<RealmOptions> = {}, deps: StartOptions['deps'] = {}, home = join(root, `h${++n}`), now: () => number = Date.now) {
  const lines: string[] = [];
  const cfg = { ...defaultConfig(home, join(home, 'app')), port: 0, folk: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true };
  const app = await startServer(cfg, { now, log: (l) => lines.push(l), deps: { ...PATIENT, ...deps, realm: { warm: 'none', loop: false, maxPlayers: seats, graceMs: GRACE, ...realm } } });
  apps.push(app);
  await app.realmReady;
  const host = app.realm!;
  /** Realm time passes for `ms`, the sockets carrying what it sends. */
  const run = async (ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end; ) host.tick(), await sleep(5);
  };
  return { app, host, lines, home, run };
}
type Served = Awaited<ReturnType<typeof serve>>;

function admin(app: ServerApp, path: string, body: unknown): Promise<any> {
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
const invite = async (app: ServerApp, label: string) => {
  let j = await admin(app, '/api/admin/invites', { label });
  while (!j.player) await sleep(300), (j = await admin(app, '/api/admin/invites', { label })); // (these calls are limited: 2 a second)
  return { id: String(j.player.id), key: String(j.link).split('#k=')[1] };
};
const ticket = async (app: ServerApp, key: string) => ((await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } })).json()) as { ticket: string }).ticket;

/** A page: `got` holds every message; `bye()` the last word it heard; `code` how its socket closed. */
async function page(app: ServerApp, key: string, name?: string) {
  const got: any[] = [];
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${await ticket(app, key)}`);
  ws.onmessage = (e) => void got.push(JSON.parse(String(e.data)));
  await new Promise((ok) => (ws.onopen = ok));
  const say = (m: unknown) => ws.send(JSON.stringify(m));
  say({ t: 'hello', d: { proto: PROTO, build: VERSION, ...(name ? { name } : {}) } });
  await until(() => got.some((m) => m.t === 'snap' || m.t === 'bye'));
  return { ws, got, say, frames: () => got.filter((m) => m.t === 'd').length, bye: () => got.find((m) => m.t === 'bye')?.d.reason as string | undefined };
}
/** A phone: its raw socket, which reads and says only what the test makes it (no pong, no close): `s.pause()` is a vanished network, `s.destroy()` a cut one. */
async function phone(app: ServerApp, key: string, name?: string) {
  const s: Socket = connect({ port: app.port, host: '127.0.0.1', allowHalfOpen: true });
  s.on('error', () => {});
  let text = '';
  s.on('data', (d) => (text += d.toString('latin1')));
  s.write(`GET /ws?t=${await ticket(app, key)} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  await until(() => text.includes('\r\n\r\n'));
  const body = Buffer.from(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION, ...(name ? { name } : {}) } }));
  s.write(Buffer.concat([Buffer.from([0x81, 0x80 | body.length, 0, 0, 0, 0]), body])); // (masked with zeros)
  return s;
}
/** `k` players with a page each, named Aa, Ab... */
async function party(w: Served, k: number) {
  const out = [];
  for (let i = 0; i < k; i++) {
    const who = await invite(w.app, `s${i}`);
    out.push({ ...who, ...(await page(w.app, who.key, `A${'abcdefghijklmnopqrst'[i]}`)) });
  }
  return out;
}
type Page = Awaited<ReturnType<typeof page>>;

/** A message as a phone sends it (short ones only; masked with zeros). */
const frame = (m: unknown) => {
  const body = Buffer.from(JSON.stringify(m));
  return Buffer.concat([Buffer.from([0x81, 0x80 | body.length, 0, 0, 0, 0]), body]);
};
/** What a phone is sent from now on, as text. */
const ears = (s: Socket) => {
  let text = '';
  s.on('data', (d) => (text += d.toString('latin1')));
  return () => text;
};
/** A phone that is in: its socket, and what it heard since. */
async function phoneIn(app: ServerApp, key: string, name?: string) {
  const s = await phone(app, key, name);
  const heard = ears(s);
  expect(await until(() => heard().includes('"t":"snap"'))).toBe(true);
  return { s, heard };
}
const seatOf = (w: Served, pid: string) => (w.host as any).seats.in.get(pid) as Seat;
const charIn = (w: Served, pid: string) => charOf(w.host.game, seatOf(w, pid).actor);
const sockets = (w: Served) => w.app.sockets!.stats().sockets;
/** The realm ticks until `what` holds. */
const spin = (w: Served, what: () => boolean, ms = 5000) => until(() => what() || (w.host.tick(), false), ms);
/** `k` ticks, the sockets carrying what they send between them. */
const ticks = async (w: Served, k: number) => {
  for (let i = 0; i < k; i++) w.host.tick(), await sleep(5);
};
/** A character's document, once the server has written the one it left with. */
const saved = async (w: Served, pid: string) => {
  expect(await until(() => !(w.host as any).seats.parked.has(pid))).toBe(true);
  return (await w.app.storage.readDoc<any>(`realms/${w.host.id}/players/${pid}`))?.doc;
};
/** An admin's call that must work (they are limited: 2 a second). */
const must = async (app: ServerApp, path: string) => {
  let j = await admin(app, path, {});
  for (let i = 0; i < 20 && !j.ok; i++) await sleep(300), (j = await admin(app, path, {}));
  expect(j.ok).toBe(true);
  return j;
};
/** An upgrade asked with this ticket: the HTTP status of the answer (the socket is dropped at once). */
const knock = (app: ServerApp, t: string) =>
  new Promise<number>((ok, no) => {
    const s = connect({ port: app.port, host: '127.0.0.1' });
    let text = '';
    s.on('error', no);
    s.on('data', (d) => {
      text += d.toString('latin1');
      if (text.includes('\r\n')) ok(Number(text.split(' ')[1])), s.destroy();
    });
    s.write(`GET /ws?t=${t} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  });
/** A character as JSON without its time played (the ticks of a test add to it). */
const whole = (c: any) => JSON.parse(JSON.stringify({ ...c, stats: { ...c.stats, playSeconds: 0 } }));
/** A silence long enough that the server only learns of a cut from the cut itself (the cases that are not about silence). */
const PATIENT = { realmLimits: { pingEveryMs: 100, idleMs: 60_000 } };
/** A silence of 300 ms: for the case that is about silence, and no other (a slow machine is silent that long by itself). */
const QUICK = { realmLimits: { pingEveryMs: 100, idleMs: 300 } };

describe('S3.6b: four players, one of them trouble', () => {
  it('all four are in, each with a character of their own, and hear the realm', async () => {
    const w = await serve(4);
    const p = await party(w, 4);
    expect(p.map((x) => w.host.seated(x.id))).toEqual([true, true, true, true]);
    expect(p.map((x) => x.got.find((m) => m.t === 'welcome').d.pid)).toEqual(p.map((x) => x.id));
    await w.run(300);
    // (frames are waited for, not timed; PATIENT: on a loaded machine the joins alone outlast a silence of 300 ms)
    expect(await spin(w, () => p.every((x) => x.frames() > 5), 15_000)).toBe(true);
    for (const x of p) expect(x.bye()).toBeUndefined();
    for (const x of p) x.ws.close(1000);
    expect(await until(() => w.host.status().players === 0)).toBe(true);
  }, 40_000);

  it('a thrower: one player\'s phase throws at every tick (`rt.path` made to throw): within twelve ticks they are out (their socket has heard `error`, if their view threw first, or `broken`), parked and saved; the three others have a frame for every second tick and no bye; `host.state` is running; a new page of theirs within BENCH_MS hears `broken` again', async () => {
    const w = await serve(4, { graceMs: 60_000 }); // (only the errors can put them out here)
    const [bad, ...rest] = await party(w, 4);
    charIn(w, bad.id).gold = 4321;
    Object.defineProperty(seatOf(w, bad.id).actor.rt, 'path', {
      get: () => {
        throw new Error('bad path');
      },
      configurable: true,
    });
    await ticks(w, 9);
    expect(w.host.seated(bad.id)).toBe(true);
    await ticks(w, 3);
    expect(w.host.seated(bad.id)).toBe(false);
    expect(await until(() => bad.bye() !== undefined)).toBe(true);
    expect(['error', 'broken']).toContain(bad.bye());
    expect((await saved(w, bad.id))?.character.gold).toBe(4321);
    await ticks(w, 8);
    expect(await until(() => rest.every((x) => x.frames() >= 10))).toBe(true);
    expect(rest.map((x) => [x.frames(), x.bye()])).toEqual(rest.map(() => [10, undefined]));
    expect(w.host.state).toBe('running');
    const again = await page(w.app, bad.key);
    expect([again.bye(), w.host.seated(bad.id)]).toEqual(['broken', false]);
    for (const x of [...rest, bad, again]) x.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('a view that throws (`siteState` for one player made to throw): that socket hears `error`, which the page comes back from, their seat stays, the three others miss no frame; ten in a row and they are out: the next page hears `broken`', async () => {
    const w = await serve(4, { graceMs: 60_000 });
    const [bad, ...rest] = await party(w, 4);
    charIn(w, bad.id).gold = 4321;
    const real = w.host.siteState.bind(w.host);
    let whole = false; // (their snapshots work, their next frame does not)
    w.host.siteState = (pid) => {
      if (pid === bad.id && !whole) throw new Error('bad site');
      return real(pid);
    };
    const before = rest.map((x) => x.frames());
    let done = 0;
    let p: Pick<Page, 'bye' | 'ws'> = bad;
    for (let i = 1; i <= 10; i++) {
      expect(w.host.seated(bad.id)).toBe(true);
      expect(await until(() => p.bye() !== undefined || (w.host.tick(), done++, false))).toBe(true);
      expect([i, p.bye()]).toEqual([i, 'error']);
      if (i === 10) break;
      whole = true;
      p = await page(w.app, bad.key);
      whole = false;
      expect(p.bye()).toBeUndefined();
    }
    w.host.tick(), done++;
    expect(w.host.seated(bad.id)).toBe(false);
    p = await page(w.app, bad.key);
    expect([p.bye(), w.host.seated(bad.id)]).toEqual(['broken', false]);
    expect((await saved(w, bad.id))?.character.gold).toBe(4321);
    const sent = Math.floor(w.host.tickStatus().ticks / 2);
    expect(await until(() => rest.every((x, k) => x.frames() - before[k] >= Math.floor(done / 2)))).toBe(true);
    expect(sent).toBeGreaterThan(9);
    expect([rest.map((x) => x.bye()), w.host.state]).toEqual([[undefined, undefined, undefined], 'running']);
    for (const x of rest) x.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('a flooder: 5,000 good intents in one write: `flood` after the 1,001st refused, the seat is free at once (no grace), the log has one line of it, `stats().dropped` is 1,001; the others\' ops are answered meanwhile', async () => {
    const w = await serve(4);
    const rest = await party(w, 3);
    const f = await invite(w.app, 'flood');
    const { s, heard } = await phoneIn(w.app, f.key, 'Flood');
    expect(w.host.full('p_other')).toBe(true);
    s.write(Buffer.concat(Array(5000).fill(frame({ t: 'stop' }))));
    for (const x of rest) x.say({ t: 'op', s: 1, d: { o: 'sortBags', a: [] } });
    expect(await until(() => heard().includes('"reason":"flood"'))).toBe(true);
    // (no tick has run: a grace would still hold the seat)
    expect([w.host.seated(f.id), w.host.full('p_other'), w.host.status().players]).toEqual([false, false, 3]);
    expect(await until(() => rest.every((x) => x.got.some((m) => m.t === 'ack' && m.d.s === 1)))).toBe(true);
    await w.run(200);
    expect(w.app.sockets!.stats().dropped).toBe(1001);
    expect(w.lines.filter((l) => l.includes('sent far too much'))).toEqual([`realm socket: ${f.id} sent far too much and is closed`]);
    expect(rest.map((x) => [w.host.seated(x.id), x.bye()])).toEqual(rest.map(() => [true, undefined]));
    s.destroy();
    for (const x of rest) x.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('900 refused in 10 s is not a flood: the socket stays, and an op after a breath is answered', async () => {
    const w = await serve(1);
    const [x] = await party(w, 1);
    const dropped = () => w.app.sockets!.stats().dropped;
    let said = 0;
    const read = () => w.host.status().intents.ok + dropped() >= said;
    const stop = () => (said++, x.say({ t: 'stop' }));
    for (let i = 0; i < 900; i++) stop();
    expect(await until(read)).toBe(true);
    // (the bucket let some through: top up until 900 have been refused)
    while (dropped() < 900) {
      stop();
      expect(await until(read)).toBe(true);
    }
    expect([dropped(), x.bye(), x.ws.readyState, w.host.seated(x.id)]).toEqual([900, undefined, 1, true]);
    await w.run(300); // (a breath: the bucket fills again)
    x.say({ t: 'op', s: 7, d: { o: 'sortBags', a: [] } });
    expect(await until(() => x.got.some((m) => m.t === 'ack' && m.d.s === 7))).toBe(true);
    expect([dropped(), x.bye()]).toEqual([900, undefined]);
    x.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('an op or a typed line over the limit is answered with a refusal, each by its own number, and nothing of it is done', async () => {
    const w = await serve(1);
    const [x] = await party(w, 1);
    const ran = { ops: 0 };
    const real = w.host.op.bind(w.host);
    w.host.op = (...a) => (ran.ops++, real(...a));
    for (let s = 1; s <= 120; s++) x.say(s % 10 ? { t: 'op', s, d: { o: 'sortBags', a: [] } } : { t: 'chat', s, d: { x: 'hello' } });
    x.say({ t: 'stop' }); // (no number: dropped in silence, as ever)
    expect(await until(() => x.got.filter((m) => m.t === 'ack').length >= 120)).toBe(true);
    const acks = x.got.filter((m) => m.t === 'ack').map((m) => m.d);
    expect(acks.map((d) => d.s)).toEqual(Array.from({ length: 120 }, (_, i) => i + 1));
    const busy = acks.filter((d) => d.err === 'busy');
    expect(busy.length).toBeGreaterThan(0);
    expect(ran.ops).toBe(108 - busy.length);
    expect(JSON.stringify({ t: 'ack', d: busy[0] }).length).toBeLessThan(60);
    expect(x.bye()).toBeUndefined();
    x.ws.close(1000);
    await w.app.close();
  }, 40_000);
});

describe('S3.6b: floods, slowly and early', () => {
  it('900 refused, ten seconds, 900 more: not a flood, the count starts again', async () => {
    let skew = 0;
    const w = await serve(1, {}, PATIENT, undefined, () => Date.now() + skew);
    const [x] = await party(w, 1);
    const dropped = () => w.app.sockets!.stats().dropped;
    let want = 0;
    for (const t of [0, 10_000]) {
      skew = t;
      want = dropped() + 900;
      while (dropped() < want) {
        // (the bucket lets a few through while we wait: never fewer than 30 at once)
        for (let i = Math.max(30, want - dropped()); i > 0; i--) x.say({ t: 'stop' });
        await until(() => dropped() >= want, 300);
      }
    }
    await sleep(100);
    expect(dropped()).toBeGreaterThanOrEqual(1800);
    expect([x.bye(), w.host.seated(x.id)]).toEqual([undefined, true]);
    x.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('a flood while the character still loads: closed at the 1,001st, and no seat is taken when it has', async () => {
    const w = await serve(2);
    const who = await invite(w.app, 'early');
    const enter = w.host.join.bind(w.host);
    let loaded = false;
    w.host.join = async (pid, name) => {
      await sleep(500);
      const ch = await enter(pid, name);
      loaded = true;
      return ch;
    };
    const s = await phone(w.app, who.key, 'Early');
    const heard = ears(s);
    s.write(Buffer.concat(Array(1500).fill(frame({ t: 'stop' }))));
    expect(await until(() => heard().includes('"reason":"flood"'))).toBe(true);
    expect([loaded, w.app.sockets!.stats().dropped]).toEqual([false, 1001]);
    expect(await until(() => loaded && !w.host.seated(who.id))).toBe(true);
    await sleep(50);
    expect(w.host.status().players).toBe(0);
    s.destroy();
    await w.app.close();
  }, 40_000);
  it('a first snapshot that cannot be made: `error` and no welcome; the seat waits for the grace', async () => {
    const w = await serve(1);
    const who = await invite(w.app, 'blind');
    const real = w.host.siteState.bind(w.host);
    w.host.siteState = () => {
      throw new Error('bad site');
    };
    const x = await page(w.app, who.key, 'Blind');
    expect(x.got.map((m) => [m.t, m.d.reason])).toEqual([['bye', 'error']]);
    expect(await until(() => seatOf(w, who.id)?.lostAt !== null)).toBe(true);
    w.host.siteState = real;
    const y = await page(w.app, who.key);
    expect([y.bye(), y.got.some((m) => m.t === 'snap')]).toEqual([undefined, true]);
    y.ws.close(1000);
    await w.app.close();
  }, 40_000);
});

describe('S3.6b: connections that end', () => {
  it('a vanished phone (its socket paused, no pong): the seat stays and the character is in the world until the server gives the socket up (idleMs), then GRACE_MS more; then parked and saved, the seat free; no line of error', async () => {
    const w = await serve(1, {}, QUICK);
    const who = await invite(w.app, 'v');
    const s = await phone(w.app, who.key, 'Van');
    const t0 = Date.now(); // (its hello, the last thing it says, is read after this)
    const heard = ears(s);
    expect(await until(() => heard().includes('"t":"snap"'))).toBe(true);
    s.pause();
    const seat = seatOf(w, who.id);
    charIn(w, who.id).gold = 4321;
    expect(w.host.full('p_other')).toBe(true);
    // until the server gives the socket up: seated, in the world
    expect(await until(() => sockets(w) === 0 || (w.host.tick(), false))).toBe(true);
    const lostAt = seat.lostAt!;
    expect(lostAt - t0).toBeGreaterThanOrEqual(300);
    expect([w.host.seated(who.id), w.host.game.players.has(who.id), w.host.points().length]).toEqual([true, true, 1]);
    // ...and GRACE_MS more
    expect(await spin(w, () => !w.host.seated(who.id))).toBe(true);
    expect(Date.now() - lostAt).toBeGreaterThanOrEqual(GRACE);
    expect([w.host.game.players.has(who.id), w.host.full('p_other'), w.host.status().players]).toEqual([false, false, 0]);
    expect((await saved(w, who.id))?.character.gold).toBe(4321);
    expect(w.lines.filter((l) => /^error/.test(l))).toEqual([]);
    s.destroy();
    await w.app.close();
  }, 40_000);
  it('a cut one (`destroy`, or `ws.close()` without a code, or 1001): the seat stays GRACE_MS; back within it, it is the same character object, with their action and path, and the first snapshot has their chat; nobody else saw them go', async () => {
    const w = await serve(4);
    const [eye] = await party(w, 1);
    const who = [await invite(w.app, 'c0'), await invite(w.app, 'c1'), await invite(w.app, 'c2')];
    const names = ['Destroyed', 'Closed', 'Away'];
    /** A device of the i-th, and its cut: destroyed, closed without a code, closed with 1001. */
    const device = async (i: number, name?: string) => {
      if (i === 1) {
        const p = await page(w.app, who[i].key, name);
        return { cut: () => p.ws.close(), snap: () => p.got.find((m) => m.t === 'snap')?.d };
      }
      const s = await phone(w.app, who[i].key, name);
      const got: any[] = [];
      let buf = Buffer.alloc(0);
      // (the server's frames: unmasked text)
      s.on('data', (d) => {
        buf = Buffer.concat([buf, d as Buffer]);
        for (;;) {
          if (buf.length < 2) return;
          const short = buf[1] & 0x7f;
          const at = short < 126 ? 2 : short === 126 ? 4 : 10;
          if (buf.length < at) return;
          const len = short < 126 ? short : short === 126 ? buf.readUInt16BE(2) : Number(buf.readBigUInt64BE(2));
          if (buf.length < at + len) return;
          if ((buf[0] & 0x0f) === 1) got.push(JSON.parse(buf.subarray(at, at + len).toString('utf8')));
          buf = buf.subarray(at + len);
        }
      });
      const cut = i === 0 ? () => void s.destroy() : () => void s.write(Buffer.from([0x88, 0x82, 0, 0, 0, 0, 0x03, 0xe9]));
      return { cut, snap: () => got.find((m) => m.t === 'snap')?.d };
    };
    const first: Awaited<ReturnType<typeof device>>[] = [];
    for (let i = 0; i < 3; i++) {
      first.push(await device(i, names[i]));
      expect(await until(() => !!first[i].snap())).toBe(true);
    }
    const from = eye.got.length;
    const again: typeof first = [];
    for (let i = 0; i < 3; i++) {
      const pid = who[i].id;
      const seat = seatOf(w, pid);
      const actor = seat.actor;
      const ch = charIn(w, pid);
      const [x, y] = [Math.floor(ch.x), Math.floor(ch.y)];
      const path: [number, number][] = [[x + 1, y], [x + 2, y]];
      const action = { type: 'station' as const, station: { x: x + 2, y } as any };
      actor.rt.path = path;
      actor.rt.action = action;
      w.host.as(pid, () => w.host.game.say('Hollow', `for ${names[i]} alone`, 'system'));
      first[i].cut();
      expect(await until(() => seat.lostAt !== null)).toBe(true); // (not a goodbye: the seat waits)
      expect([w.host.seated(pid), w.host.game.players.has(pid)]).toEqual([true, true]);
      again.push(await device(i));
      expect(await until(() => !!again[i].snap())).toBe(true);
      expect(seatOf(w, pid).actor).toBe(actor);
      expect(charIn(w, pid)).toBe(ch);
      expect(actor.rt.path).toBe(path);
      expect(actor.rt.action).toBe(action);
      expect(seat.lostAt).toBeNull();
      const snap = again[i].snap();
      expect([snap.me.pa, snap.me.ac]).toEqual([[x + 1, y, x + 2, y], ['station', x + 2, y]]);
      expect(snap.ch.map((l: unknown[]) => l[2])).toContain(`for ${names[i]} alone`);
      actor.rt.path = [];
      actor.rt.action = null;
    }
    await w.run(GRACE + 200); // (the grace of the cut connections does not end a stay taken up again)
    expect(who.map((x) => w.host.seated(x.id))).toEqual([true, true, true]);
    // nobody else saw them go: no leave (it saves), no word of them
    expect([w.host.status().saves.count, w.host.status().players, eye.bye()]).toEqual([0, 4, undefined]);
    // (`fk`: the bodies in view, where a player in the grace still stands, R2-live)
    const told = JSON.stringify(eye.got.slice(from), (k, v: unknown) => (k === 'fk' ? undefined : v));
    expect(told.length).toBeGreaterThan(100);
    for (const name of names) expect(told).not.toContain(name);
    // and not back: each seat stays GRACE_MS, then is free
    const seats = who.map((x) => seatOf(w, x.id));
    for (const d of again) d.cut();
    expect(await until(() => seats.every((s) => s.lostAt !== null))).toBe(true);
    expect(who.map((x) => w.host.seated(x.id))).toEqual([true, true, true]);
    const freed = [0, 0, 0];
    expect(
      await spin(w, () => {
        for (let i = 0; i < 3; i++) if (!freed[i] && !w.host.seated(who[i].id)) freed[i] = Date.now();
        return freed.every(Boolean);
      }),
    ).toBe(true);
    for (let i = 0; i < 3; i++) expect(freed[i] - seats[i].lostAt!).toBeGreaterThanOrEqual(GRACE);
    expect(w.host.seated(eye.id)).toBe(true);
    eye.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('`ws.close(1000)` is a goodbye: the seat is free at once', async () => {
    const w = await serve(2);
    const [a, b] = await party(w, 2);
    expect(w.host.full('p_other')).toBe(true);
    a.ws.close(1000);
    // (no tick runs: a grace would never end)
    expect(await until(() => !w.host.seated(a.id))).toBe(true);
    expect([w.host.full('p_other'), w.host.status().players, w.host.seated(b.id)]).toEqual([false, 1, true]);
    b.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('a second socket that never says hello holds no seat: the first leaves as ever (a goodbye at once, a cut after the grace), and no seat is left with nobody in it', async () => {
    const w = await serve(2);
    const who = await party(w, 2);
    for (const x of who) {
      const mute = new WebSocket(`ws://127.0.0.1:${w.app.port}/ws?t=${await ticket(w.app, x.key)}`);
      await new Promise((ok) => (mute.onopen = ok));
    }
    who[0].ws.close(1000);
    expect(await until(() => !w.host.seated(who[0].id))).toBe(true);
    who[1].ws.close();
    const seat = seatOf(w, who[1].id);
    expect(await until(() => seat.lostAt !== null)).toBe(true);
    expect(await spin(w, () => !w.host.seated(who[1].id))).toBe(true);
    await w.app.close();
  }, 40_000);
  it('two devices of one player: the second takes over; the first hears `elsewhere`, and closing (or vanishing) it afterwards never starts the grace, never ends the stay', async () => {
    const w = await serve(2);
    const [a] = await party(w, 1);
    const seat = seatOf(w, a.id);
    const actor = seat.actor;
    /** The older device's socket is gone for the server: the stay is as it was, past the grace too. */
    const stays = async (live: Page) => {
      expect(await until(() => sockets(w) === 1)).toBe(true);
      expect(seat.lostAt).toBeNull();
      const before = live.frames();
      await w.run(GRACE + 200);
      expect(await until(() => live.frames() > before)).toBe(true);
      expect(seatOf(w, a.id)).toBe(seat);
      expect([seat.actor === actor, seat.lostAt, live.bye(), w.host.status().saves.count]).toEqual([true, null, undefined, 0]);
    };
    // closed by the page
    const b = await page(w.app, a.key);
    expect(await until(() => a.bye() === 'elsewhere')).toBe(true);
    a.ws.close();
    await stays(b);
    // vanished: a phone, taken over, then cut without a word
    const c = await phoneIn(w.app, a.key);
    expect(await until(() => b.bye() === 'elsewhere')).toBe(true);
    b.ws.close();
    const d = await page(w.app, a.key);
    expect(await until(() => c.heard().includes('"reason":"elsewhere"'))).toBe(true);
    c.s.destroy();
    await stays(d);
    d.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('a revoked player hears `revoked` within a second of realm time and is parked; one whose connection was already lost, in the grace, is out too; `/ws` with a ticket from before is refused', async () => {
    const w = await serve(3, { graceMs: 60_000 }); // (the grace alone ends nothing here)
    const [a, b, c] = await party(w, 3);
    charIn(w, a.id).gold = 4321;
    charIn(w, b.id).gold = 1234;
    const [ta, tb] = [await ticket(w.app, a.key), await ticket(w.app, b.key)];
    const lost = seatOf(w, b.id);
    b.ws.close();
    expect(await until(() => lost.lostAt !== null)).toBe(true);
    await must(w.app, `/api/admin/players/${a.id}/revoke`);
    await must(w.app, `/api/admin/players/${b.id}/revoke`);
    expect([w.host.seated(a.id), w.host.seated(b.id)]).toEqual([true, true]);
    await ticks(w, w.host.hz); // (a second of realm time)
    expect([w.host.seated(a.id), w.host.seated(b.id), w.host.seated(c.id)]).toEqual([false, false, true]);
    expect(await until(() => a.bye() === 'revoked')).toBe(true);
    expect((await saved(w, a.id))?.character.gold).toBe(4321);
    expect((await saved(w, b.id))?.character.gold).toBe(1234);
    expect([await knock(w.app, ta), await knock(w.app, tb)]).toEqual([401, 401]);
    expect([c.bye(), c.ws.readyState]).toEqual([undefined, 1]);
    c.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('a new key for a player: the device with the old key hears `revoked`, the seat is theirs again with the new key, the character whole; another player\'s socket is untouched', async () => {
    const w = await serve(2, { graceMs: 60_000 });
    const [a, b] = await party(w, 2);
    const ch = charIn(w, a.id);
    ch.gold = 4321;
    const before = whole(ch);
    const link = (await must(w.app, `/api/admin/players/${a.id}/rekey`)).link as string;
    await ticks(w, w.host.hz);
    expect(await until(() => a.bye() === 'revoked')).toBe(true);
    expect(w.host.seated(a.id)).toBe(false); // (the seat waits for nobody)
    const back = await page(w.app, link.split('#k=')[1]);
    expect([back.bye(), back.got.find((m) => m.t === 'welcome')?.d.pid, w.host.seated(a.id)]).toEqual([undefined, a.id, true]);
    expect(whole(charIn(w, a.id))).toEqual(before);
    const frames = b.frames();
    await ticks(w, 10);
    expect(await until(() => b.frames() >= frames + 5 && back.frames() > 0)).toBe(true);
    expect([b.bye(), b.ws.readyState, w.host.seated(b.id), back.bye()]).toEqual([undefined, 1, true, undefined]);
    for (const x of [a, b, back]) x.ws.close(1000);
    await w.app.close();
  }, 40_000);
});

describe('S3.6b: a full realm', () => {
  it('sixteen seats: sixteen are in, each has frames; the 17th hears `full` and nobody is put out; `status().players` never passes 16', async () => {
    const w = await serve(16);
    let most = 0;
    const watch = setInterval(() => (most = Math.max(most, w.host.status().players)), 1);
    try {
      const p = await party(w, 16);
      const late = await invite(w.app, 'late');
      expect(p.map((x) => w.host.seated(x.id))).toEqual(p.map(() => true));
      await w.run(300);
      expect(await spin(w, () => p.every((x) => x.frames() >= 3))).toBe(true);
      const z = await page(w.app, late.key, 'Zz');
      expect([z.bye(), w.host.seated(late.id)]).toEqual(['full', false]);
      await w.run(300);
      expect(p.map((x) => [w.host.seated(x.id), x.bye()])).toEqual(p.map(() => [true, undefined]));
      expect([most, w.host.status().players]).toEqual([16, 16]);
      for (const x of [...p, z]) x.ws.close(1000);
    } finally {
      clearInterval(watch);
    }
    await w.app.close();
  }, 90_000);
  it('the 17th while one has done nothing for `idleMs` (short here): that one hears `idle`, is saved whole, the 17th is in; one who only sends pings is idle, one who had an op refused is not', async () => {
    const IDLE = 1500;
    const w = await serve(16, { idleMs: IDLE });
    const p = await party(w, 16); // (the first two came first: without what they do below, they have been still the longest)
    const late = await invite(w.app, 'late');
    const [refused, pinger] = p;
    charIn(w, pinger.id).gold = 4321;
    const before = whole(charIn(w, pinger.id));
    await w.run(IDLE + 100);
    refused.say({ t: 'op', s: 1, d: { o: 'no_such_op', a: [] } });
    pinger.say({ t: 'ping', d: { t: 1 } });
    expect(await until(() => refused.got.some((m) => m.t === 'ack') && pinger.got.some((m) => m.t === 'pong'))).toBe(true);
    expect(refused.got.find((m) => m.t === 'ack').d.ok).toBe(false);
    const z = await page(w.app, late.key, 'Zz');
    expect(await until(() => pinger.bye() === 'idle')).toBe(true);
    expect([z.bye(), w.host.seated(late.id), w.host.seated(pinger.id), w.host.seated(refused.id), w.host.status().players]).toEqual([undefined, true, false, true, 16]);
    expect(p.filter((x) => x !== pinger).map((x) => x.bye())).toEqual(Array(15).fill(undefined));
    expect(whole((await saved(w, pinger.id))?.character)).toEqual(before);
    for (const x of [...p, z]) x.ws.close(1000);
    await w.app.close();
  }, 90_000);
  it('48 sockets open: the 49th upgrade is refused (503) and those who play are untouched; the fifth of one key is refused', async () => {
    const w = await serve(4);
    const players = await party(w, 2);
    const others: string[] = [];
    for (let i = 0; i < 11; i++) others.push((await invite(w.app, `k${i}`)).key);
    const held: WebSocket[] = [];
    /** A socket that stays open and has not said hello. */
    const hold = async (key: string) => {
      const ws = new WebSocket(`ws://127.0.0.1:${w.app.port}/ws?t=${await ticket(w.app, key)}`);
      held.push(ws);
      expect(await new Promise((ok) => ((ws.onopen = () => ok('open')), (ws.onerror = () => ok('refused'))))).toBe('open');
    };
    for (let i = 0; i < 3; i++) await hold(players[0].key);
    // the fifth of one key (far from 48 in all)
    expect([sockets(w), await knock(w.app, await ticket(w.app, players[0].key))]).toEqual([5, 503]);
    for (let i = 0; i < 3; i++) await hold(players[1].key);
    for (const key of others.slice(0, 10)) for (let i = 0; i < 4; i++) await hold(key);
    // the 49th, of a key with none
    expect([sockets(w), await knock(w.app, await ticket(w.app, others[10]))]).toEqual([48, 503]);
    expect([sockets(w), w.app.sockets!.stats().playing]).toEqual([48, 2]);
    const before = players.map((x) => x.frames());
    await ticks(w, 10);
    for (const x of players) x.say({ t: 'op', s: 1, d: { o: 'sortBags', a: [] } });
    expect(await until(() => players.every((x, i) => x.frames() >= before[i] + 5 && x.got.some((m) => m.t === 'ack')))).toBe(true);
    expect(players.map((x) => [x.bye(), x.ws.readyState, w.host.seated(x.id)])).toEqual(players.map(() => [undefined, 1, true]));
    for (const ws of held) ws.close(1000);
    for (const x of players) x.ws.close(1000);
    await w.app.close();
  }, 40_000);
  it('a restart with sixteen in: `close()` tells everyone `closing`; the same folder comes up with everyone\'s goods (`wealth`), numbers and names, and all sixteen can come back', async () => {
    const home = join(root, `h${++n}`);
    const w = await serve(16, {}, {}, home);
    const p = await party(w, 16);
    const mat = Object.keys(MAT)[0];
    p.forEach((x, i) => {
      const c = charIn(w, x.id);
      c.gold = 100 + i;
      c.stash.push({ kind: 'mat', id: mat, qty: i + 1 });
    });
    /** Numbers and names by the register; all coin, goods and gear, of the realm and everyone, from memory. */
    const who = (v: Served) => p.map((x) => [x.id, (v.host as any).names.who[x.id].n, (v.host as any).names.who[x.id].name]);
    const inMemory = (v: Served) =>
      wealth({ state: v.host.realmDoc().world as any, people: p.map((x) => ({ character: charIn(v, x.id) as any, world: seatOf(v, x.id).actor.mine as any })) });
    const before = { goods: inMemory(w), who: who(w), seats: p.map((x) => [seatOf(w, x.id).n, charIn(w, x.id).name]) };
    await w.app.close();
    expect(await until(() => p.every((x) => x.bye() === 'closing'))).toBe(true);

    const v = await serve(16, {}, {}, home);
    const read = async (name: string) => (await v.app.storage.readDoc<any>(`realms/${v.host.id}/${name}`))!.doc;
    const people = [];
    for (const x of p) people.push(await read(`players/${x.id}`));
    expect(wealth({ state: (await read('state')).world, people })).toBe(before.goods);
    expect(who(v)).toEqual(before.who);
    const back = [];
    for (const x of p) back.push(await page(v.app, x.key));
    expect(back.map((x, i) => [x.bye(), v.host.seated(p[i].id)])).toEqual(p.map(() => [undefined, true]));
    expect(p.map((x) => [seatOf(v, x.id).n, charIn(v, x.id).name])).toEqual(before.seats);
    expect(inMemory(v)).toBe(before.goods);
    for (const x of back) x.ws.close(1000);
    await v.app.close();
  }, 120_000);
  it('a character document that cannot be read (its files damaged): `broken`, once each time, with no `retryInS`; three lines in the log (the storage\'s two, the realm\'s one) however many times they ask; the others play on, and the damaged files are as they were', async () => {
    const home = join(root, `h${++n}`);
    const w = await serve(2, {}, {}, home);
    const [a, b] = await party(w, 2);
    a.ws.close(1000);
    expect(await until(() => !w.host.seated(a.id))).toBe(true);
    await saved(w, a.id);
    await w.app.close();
    const dir = join(home, 'data', 'realms', w.host.id, 'players');
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && join(e.parentPath, e.name).includes(a.id)).map((e) => join(e.parentPath, e.name));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) writeFileSync(f, 'not a document');

    const v = await serve(2, {}, {}, home);
    const other = await page(v.app, b.key);
    const from = v.lines.length;
    for (let i = 0; i < 4; i++) {
      const p = await page(v.app, a.key);
      expect(p.got.filter((m) => m.t === 'bye').map((m) => m.d)).toEqual([{ reason: 'broken' }]);
      expect(v.host.seated(a.id)).toBe(false);
    }
    const told = v.lines.slice(from).filter((l) => l.includes(a.id));
    expect([told.length, told.filter((l) => l.startsWith('error: realm join')).length]).toEqual([3, 1]);
    expect(files.map((f) => readFileSync(f, 'utf8'))).toEqual(files.map(() => 'not a document'));
    await v.run(200);
    expect(await spin(v, () => other.frames() > 3, 15_000)).toBe(true);
    expect(other.bye()).toBeUndefined();
    other.ws.close(1000);
    await v.app.close();
  }, 40_000);
});

describe('a server that stops', () => {
  it('lets nobody in who was half way through the door: it stops, and its folder opens again', async () => {
    const s = await serve(2);
    const who = await invite(s.app, 'late');
    const t = await ticket(s.app, who.key);
    const raw = connect(s.app.port, '127.0.0.1');
    let heard = '';
    raw.on('data', (d) => (heard += d.toString('latin1')));
    raw.on('error', () => {});
    await new Promise<void>((ok) => raw.once('connect', () => ok()));
    // the first half of the request, then the server is told to stop, then the rest
    raw.write(`GET /ws?t=${t} HTTP/1.1\r\nHost: 127.0.0.1:${s.app.port}\r\nUpgrade: websocket\r\n`);
    await sleep(100);
    let stopped = false;
    const closing = s.app.close().then(() => (stopped = true));
    await sleep(20);
    raw.write('Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n');
    expect(await until(() => stopped, 8000)).toBe(true);
    expect(heard).not.toContain('101 ');
    raw.destroy();
    await closing;
    const again = await serve(2, {}, {}, s.home);
    expect(again.host.state).toBe('running');
  }, 60_000);
});
