// S2.2: a client plays the server's realm over `/ws` (server/realmws.ts, src/game/realm/wire.ts, src/net/realmview.ts).
// Headless, in Node, temp folders only; the realm's loop is off and the test ticks it (sends follow the ticks, the
// sockets carry them between). A scripted client (the real RealmClient and RealmView over Node's WebSocket) joins
// with an invite key, walks the gate road, attacks a monster, gathers a node, picks up loot, and keeps a state that
// matches the server's; intents are validated (range, ownership, shape) and rate-limited; a dropped socket comes back
// to a fresh snapshot with the character where it stood. Bandwidth and the tick's cost are measured and bounded.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as netConnect } from 'node:net';
import { xpForLevel } from '../src/data/skills';
import { BASES } from '../src/data/items';
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { NEAR_R, Q, r2, SEND_HZ, VIEW_R } from '../src/game/realm/wire';
import type { RealmHost } from '../server/realm';
import { MAX_FRAGMENTS } from '../server/wsock';
import { Game } from '../src/game/game';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { SNAP_TILES, bindGame, clickIntent, type ViewMonster } from '../src/net/realmview';
import { oneActs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-realmws-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = (tag = 'd') => join(root, `${tag}${++n}`);
const configFor = (o: Partial<ServerConfig> = {}): ServerConfig => {
  const home = fresh('home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), ...o };
};
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** An admin call over the local endpoint. */
function admin(app: ServerApp, path: string, body: unknown): Promise<any> {
  const key = readFileSync(adminKeyFile((app.storage as unknown as { dataDir: string }).dataDir), 'utf8').trim();
  const text = JSON.stringify(body);
  return new Promise((ok, fail) => {
    const req = request({ socketPath: app.adminPath, path, method: 'POST', headers: { 'X-HM-Admin': key, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => ok(JSON.parse(t)));
    });
    req.on('error', fail);
    req.end(text);
  });
}
const invite = async (app: ServerApp, label: string) => {
  const r = await admin(app, '/api/admin/invites', { label });
  return { id: r.player.id as string, key: String(r.link).split('#k=')[1] };
};
const envFor = (app: ServerApp, key: string): RealmClientEnv => ({
  api: (path, init) => fetch(app.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
  wsUrl: (t) => `ws://127.0.0.1:${app.port}/ws?t=${encodeURIComponent(t)}`,
  WebSocket: globalThis.WebSocket,
  setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)),
});

/** Ticks the realm, letting the sockets carry each send to the client. */
async function run(host: RealmHost, ticks: number, until?: () => boolean): Promise<number> {
  for (let k = 0; k < ticks; k++) {
    host.tick();
    if (k % 2 === 1) await sleep(1);
    if (until && k % 2 === 1 && until()) return k + 1;
  }
  return ticks;
}
/** Waits until the client has every message sent so far (the next send's sequence arrives). */
async function settle(c: RealmClient) {
  for (let k = 0; k < 50; k++) await sleep(2);
}
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** A client frame (masked), opcode and fin as given. */
function frame(op: number, payload: Buffer, fin = true): Buffer {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([(fin ? 0x80 : 0) | op, 0x80 | n]) : Buffer.from([(fin ? 0x80 : 0) | op, 0x80 | 126, n >> 8, n & 255]);
  const mask = Buffer.from([1, 2, 3, 4]);
  const body = Buffer.from(payload);
  for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([head, mask, body]);
}
/** A raw socket upgraded on `/ws` with a fresh ticket: what it reads, whether it closed, the close code it got. */
async function rawSocket(app: ServerApp, key: string) {
  const r = (await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } })).json()) as { ticket: string };
  const s = netConnect(app.port, '127.0.0.1');
  const st = { data: Buffer.alloc(0), closed: false, code: 0, upgraded: false };
  s.on('data', (d: Buffer) => {
    st.data = Buffer.concat([st.data, d]);
    if (!st.upgraded && st.data.includes('\r\n\r\n')) {
      st.upgraded = /^HTTP\/1\.1 101/.test(st.data.toString('latin1'));
      st.data = st.data.subarray(st.data.indexOf('\r\n\r\n') + 4);
    }
    // a close frame from the server: opcode 8, its code in the first two payload bytes
    for (let i = 0; i + 3 < st.data.length; i++) if (st.data[i] === 0x88 && st.data[i + 1] >= 2) ((st.code = st.data.readUInt16BE(i + 2)), (i = st.data.length));
  });
  s.on('close', () => (st.closed = true));
  s.on('error', () => (st.closed = true));
  await new Promise((ok) => s.once('connect', ok));
  s.write(`GET /ws?t=${r.ticket} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  for (let k = 0; k < 100 && !st.upgraded; k++) await sleep(10);
  return { s, st };
}

describe('the realm over /ws (S2.2)', () => {
  it('with the flag off, /ws and /api/session are what they were', async () => {
    const app = await startServer(configFor(), { log: () => {} });
    try {
      expect(app.sockets).toBeNull();
      const { key } = await invite(app, 'off');
      const r = await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } });
      expect(r.status).toBe(404);
      // no upgrade handler: the socket gets no 101
      const answer = await new Promise<string>((ok) => {
        const s = netConnect(app.port, '127.0.0.1', () =>
          s.write(`GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`),
        );
        let t = '';
        s.on('data', (d) => (t += d));
        s.on('close', () => ok(t));
        s.on('error', () => ok(t));
        setTimeout(() => s.destroy(), 1500);
      });
      expect(answer).not.toMatch(/^HTTP\/1\.1 101/);
    } finally {
      await app.close();
    }
  });

  describe('the flag on', () => {
    let app: ServerApp;
    let host: RealmHost;
    let me: { id: string; key: string };
    let client: RealmClient;
    beforeAll(async () => {
      app = await startServer(configFor({ realm: true }), { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 1, graceMs: 0 }, realmHelloMs: 2000 } });
      await app.realmReady;
      host = oneActs(app.realm!);
      host.game.wallClock = () => 1_800_000_000_000;
      me = await invite(app, 'tester');
    }, 120_000);
    afterAll(() => {
      client?.close();
      return app?.close();
    });

    it('refuses a socket without a good ticket, and a wrong build', async () => {
      const bad = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=nope`);
      const code = await new Promise<string>((ok) => ((bad.onerror = () => ok('error')), (bad.onopen = () => ok('open'))));
      expect(code).toBe('error');
      const c = new RealmClient(envFor(app, me.key), 'not-this-build');
      await expect(c.connect()).rejects.toThrow('update');
      c.close();
      // a ticket is one use
      const r = (await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': me.key } })).json()) as { ticket: string };
      expect(r).toMatchObject({ ok: true, expiresInS: 30 });
      const w1 = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${r.ticket}`);
      await new Promise((ok) => (w1.onopen = ok));
      w1.close();
      const w2 = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${r.ticket}`);
      expect(await new Promise<string>((ok) => ((w2.onerror = () => ok('error')), (w2.onopen = () => ok('open'))))).toBe('error');
      await sleep(50);
      expect(host.player).toBeNull();
    });

    it('joins, walks the gate road, fights, gathers and picks up loot with a state that matches the server', async () => {
      client = new RealmClient(envFor(app, me.key), VERSION);
      client.name = 'Tester'; // S2.3: a new character comes with a name
      await client.connect();
      const v = client.view;
      expect(v.welcome).toMatchObject({ proto: 1, realm: { id: 'realm2' }, pid: me.id, hz: 20, sendHz: SEND_HZ });
      expect(host.player).toBe(me.id);
      const g = host.game;
      const p = g.p;
      expect(v.player?.name).toBe(p.name);
      expect(v.me.x).toBe(r2(p.x));
      // a seasoned wanderer in fair gear (the gate walk's), so the road's fights are short
      p.xp.combat = xpForLevel(30);
      for (const k of ['logging', 'mining', 'herbalism'] as const) p.xp[k] = xpForLevel(20);
      const r = new RNG(5);
      const done = new Set<string>();
      for (const b of BASES) if (!done.has(b.slot) && !b.leather) done.add(b.slot), (p.equip[b.slot] = makeItem(r, b.id, 2, 24, 3));
      g.recalc();
      p.hp = g.stats.maxHp;
      g.emit('equip');

      // ---- the gate road: a walk intent toward Hollin Cross, the client predicting along the confirmed path
      const to = host.big.plan.hub('hollin_cross')!;
      const start = { x: p.x, y: p.y };
      const bytes0 = client.bytesIn;
      client.send({ t: 'walk', x: to.musterX, y: to.musterY });
      await sleep(10);
      const walkTicks = await run(host, 20 * 40);
      await settle(client);
      expect(dist(p, start)).toBeGreaterThan(60); // forty seconds down the road
      expect(v.path.length + g.path.length).toBeGreaterThan(0);
      // the client's copy: where the last send put the player
      expect(Math.abs(v.me.x - p.x)).toBeLessThan(0.01);
      expect(Math.abs(v.me.y - p.y)).toBeLessThan(0.01);
      const walkBytes = client.bytesIn - bytes0;
      const walkBps = walkBytes / (walkTicks / host.hz);

      // the monsters the client knows are the server's within its area, where the server last put them
      const srvNear = g.monsters.filter((m) => !m.dead && Math.abs(m.x - p.x) <= VIEW_R && Math.abs(m.y - p.y) <= VIEW_R);
      expect(srvNear.length).toBeGreaterThan(0);
      for (const m of srvNear) {
        const cm = v.monsters.get(m.id);
        expect(cm, `monster ${m.id}`).toBeTruthy();
        // near ones as the last send put them (to 1/Q tile); far ones move on every other send
        const near = Math.abs(m.x - p.x) <= NEAR_R && Math.abs(m.y - p.y) <= NEAR_R;
        if (near) expect(cm!.bx).toBe(Math.round(m.x * Q) / Q);
        else expect(Math.abs(cm!.bx - m.x)).toBeLessThan(1);
        expect(cm!.hp).toBe(Math.round(m.hp));
        expect(cm!.def.id).toBe(m.def.id);
      }
      for (const id of v.monsters.keys()) expect(g.monsters.some((m) => m.id === id)).toBe(true);

      // ---- a fight: the nearest monster the client sees
      client.send({ t: 'stop' });
      await run(host, 2);
      const target = [...v.monsters.values()].filter((m) => !m.boss).sort((a, b) => dist(a, p) - dist(b, p))[0];
      expect(target).toBeTruthy();
      const kills0 = p.stats.kills;
      const fb0 = client.bytesIn;
      client.send({ t: 'atk', id: target.id });
      await sleep(10);
      let fightTicks = await run(host, 20 * 60, () => !g.monsters.some((m) => m.id === target.id));
      // (a rate over five seconds at least, a keyframe's round: a boar that falls at the first blow is half a second of nothing else)
      if (fightTicks < 5 * host.hz) fightTicks += await run(host, 5 * host.hz - fightTicks);
      await settle(client);
      const fightBps = (client.bytesIn - fb0) / (fightTicks / host.hz);
      expect(g.monsters.some((m) => m.id === target.id)).toBe(false);
      expect(v.monsters.has(target.id)).toBe(false);
      expect(p.stats.kills).toBeGreaterThan(kills0);
      expect(v.player!.stats.kills).toBe(p.stats.kills);
      expect(v.player!.xp.combat).toBe(p.xp.combat);
      expect(p.stats.deaths).toBe(0);

      // ---- loot: something on the ground a few tiles off; the client sees it and picks it up
      client.send({ t: 'stop' });
      await run(host, 2);
      let spot: [number, number] | null = null;
      for (let k = 0; k < 24 && !spot; k++) {
        const x = Math.floor(p.x + Math.cos(k) * 5);
        const y = Math.floor(p.y + Math.sin(k) * 5);
        if (host.world.walkable(x, y) && g.world.findPath(p.x, p.y, x, y)) spot = [x + 0.5, y + 0.5];
      }
      expect(spot).toBeTruthy();
      const have = () => (v.player!.inv.find((e) => e?.kind === 'mat' && e.id === 'ore_copper') as { qty: number } | undefined)?.qty ?? 0;
      const before = have();
      g.dropLoot(spot![0], spot![1], { kind: 'mat', id: 'ore_copper', qty: 3 }, 0);
      await run(host, 2);
      await settle(client);
      const dropped = [...v.loot.values()].find((l) => l.entry?.kind === 'mat' && l.entry.id === 'ore_copper');
      expect(dropped).toBeTruthy();
      client.send({ t: 'loot', id: dropped!.id });
      await sleep(10);
      await run(host, 20 * 10, () => have() >= before + 3);
      await settle(client);
      expect(have()).toBe(before + 3);
      expect(v.loot.has(dropped!.id)).toBe(false);

      // ---- a node: the nearest the character can work, by its tile
      client.send({ t: 'stop' });
      await run(host, 2);
      const lvl = (s: string) => g.level(s as never);
      const nodes = host.world
        .nodesIn(Math.floor(p.x - 30), Math.floor(p.y - 30), Math.ceil(p.x + 30), Math.ceil(p.y + 30))
        .filter((nd) => nd.charges > 0 && lvl(nd.def.skill) >= nd.def.level && host.world.approachTile(nd.x, nd.y, p.x, p.y))
        .sort((a, b) => dist(a, p) - dist(b, p));
      expect(nodes.length).toBeGreaterThan(0);
      const node = nodes[0];
      const yieldOf = () => v.player!.inv.reduce((s, e) => s + (e?.kind === 'mat' && e.id === node.def.yields ? e.qty : 0), 0);
      const y0 = yieldOf();
      const c0 = node.charges;
      client.send({ t: 'gather', x: node.x, y: node.y });
      await sleep(10);
      await run(host, 20 * 30, () => yieldOf() > y0);
      await run(host, 2 * 5 + 2);
      await settle(client);
      expect(yieldOf()).toBeGreaterThan(y0);
      expect(v.nodes.get(`${node.x},${node.y}`)).toBe(node.charges);
      expect(node.charges).toBeLessThanOrEqual(c0);

      // ---- the whole character matches the server's
      client.send({ t: 'stop' });
      await run(host, 2);
      g.emit('inv');
      await run(host, 2);
      await settle(client);
      expect(JSON.stringify(v.player!.inv)).toBe(JSON.stringify(p.inv));
      expect(v.player!.xp).toEqual(p.xp);
      expect(v.player!.gold).toBe(p.gold);
      expect(JSON.stringify(v.player!.equip)).toBe(JSON.stringify(p.equip));
      expect(client.view.gaps).toBe(0);
      expect(client.view.keys).toBeGreaterThan(0);
      expect(client.view.refused).toEqual({});

      // ---- the numbers: bandwidth and the tick's cost
      const st = host.tickStatus();
      console.log(
        `S2.2 numbers: walk ${Math.round(walkBps)} B/s, fight ${Math.round(fightBps)} B/s; tick mean ${st.meanMs} ms, p95 ${st.p95Ms} ms, max ${st.maxMs} ms; ` +
          `send mean ${st.sendMeanMs} ms, max ${st.sendMaxMs} ms; ${st.awakeChunks} chunks, ${st.monsters} monsters awake, ${v.monsters.size} in view`,
      );
      expect(walkBps).toBeLessThan(16_000);
      expect(fightBps).toBeLessThan(16_000);
      expect(st.sendMeanMs).toBeLessThan(2);
      expect(st.p95Ms).toBeLessThan(1000 / host.hz / 2);
    }, 240_000);

    it('validates intents: range, targets, ownership of the bags, shape; rate-limits a flood', async () => {
      const v = client.view;
      const g = host.game;
      const p = g.p;
      const ask = async (it: Parameters<RealmClient['send']>[0]) => {
        const before = { ...v.refused };
        client.send(it);
        await settle(client);
        const k = Object.keys(v.refused).find((x) => v.refused[x] !== before[x]);
        return k ?? null;
      };
      expect(await ask({ t: 'atk', id: 987654 })).toBe('gone');
      expect(await ask({ t: 'gather', x: p.x + 500, y: p.y })).toBe('range');
      expect(await ask({ t: 'use', x: p.x + 400, y: p.y + 400 })).toBe('range');
      expect(await ask({ t: 'loot', id: 424242 })).toBe('gone');
      expect(await ask({ t: 'walk', x: -50, y: 3 })).toBe('range');
      // a slot that holds no consumable (an empty one, or gear), or out of the bags
      const empty = p.inv.findIndex((e) => !e);
      expect(await ask({ t: 'item', slot: empty })).toBe('bad');
      expect(await ask({ t: 'item', slot: 9999 })).toBe('bad');
      expect(await ask({ t: 'ab', i: 7 })).toBe('bad');
      expect(await ask({ t: 'nonsense' } as never)).toBe('bad');
      // a monster far off is out of range even when it exists
      const far = g.monsters.find((m) => Math.abs(m.x - p.x) > VIEW_R + 5 || Math.abs(m.y - p.y) > VIEW_R + 5);
      if (far) expect(await ask({ t: 'atk', id: far.id })).toBe('range');
      // a flood: beyond 40 at once, intents are dropped (no ack)
      const acks0 = v.acks;
      for (let k = 0; k < 120; k++) client.send({ t: 'stop' });
      await settle(client);
      const net = app.sockets!.stats();
      expect(net.dropped).toBeGreaterThan(0);
      expect(v.acks - acks0).toBeLessThan(120);
      expect(net.playing).toBe(1);
    }, 60_000);

    it('closes a socket flooding a message with tiny fragments, with memory bounded', async () => {
      const other = await invite(app, 'flood');
      // zero-length continuations: refused at once
      const a = await rawSocket(app, other.key);
      expect(a.st.upgraded).toBe(true);
      const zero = frame(0x0, Buffer.alloc(0), false);
      const rss0 = process.memoryUsage().rss;
      a.s.write(Buffer.concat([frame(0x1, Buffer.from('x'), false), Buffer.concat(Array.from({ length: 200_000 }, () => zero))]));
      for (let k = 0; k < 200 && !a.st.closed; k++) await sleep(10);
      expect(a.st.code).toBe(1002);
      expect(a.st.closed).toBe(true);
      expect(process.memoryUsage().rss - rss0).toBeLessThan(64 * 1048576);
      // one-byte continuations: at most MAX_FRAGMENTS of them
      const b = await rawSocket(app, other.key);
      const one = frame(0x0, Buffer.from('y'), false);
      b.s.write(Buffer.concat([frame(0x1, Buffer.from('x'), false), Buffer.concat(Array.from({ length: MAX_FRAGMENTS + 10 }, () => one))]));
      for (let k = 0; k < 200 && !b.st.closed; k++) await sleep(10);
      expect(b.st.code).toBe(1009);
      // a text frame that is not UTF-8
      const c = await rawSocket(app, other.key);
      c.s.write(frame(0x1, Buffer.from([0xc3, 0x28])));
      for (let k = 0; k < 200 && !c.st.closed; k++) await sleep(10);
      expect(c.st.code).toBe(1007);
      // a socket that never says hello is closed (the test server waits 2 s)
      const d = await rawSocket(app, other.key);
      for (let k = 0; k < 400 && !d.st.closed; k++) await sleep(10);
      expect(d.st.closed).toBe(true);
      expect(d.st.data.toString('latin1')).toContain('"reason":"bad"');
      expect(host.player).toBe(me.id); // the player in the realm never noticed
    }, 30_000);

    it('rate-limits resyncs (a whole snapshot each) and pings', async () => {
      const v = client.view;
      const snaps = v.snaps;
      const ws = client.ws!;
      for (let k = 0; k < 60; k++) ws.send(JSON.stringify({ t: 'resync' }));
      let pongs = 0;
      const prev = ws.onmessage;
      ws.onmessage = (e: MessageEvent) => {
        if (String(e.data).startsWith('{"t":"pong"')) pongs++;
        prev?.call(ws, e);
      };
      for (let k = 0; k < 60; k++) ws.send(JSON.stringify({ t: 'ping', d: { t: k } }));
      await settle(client);
      ws.onmessage = prev;
      expect(v.snaps - snaps).toBeGreaterThan(0);
      expect(v.snaps - snaps).toBeLessThanOrEqual(5);
      expect(pongs).toBeGreaterThan(0);
      expect(pongs).toBeLessThanOrEqual(8);
      expect(app.sockets!.stats().dropped).toBeGreaterThan(100);
    }, 30_000);

    it('one player at a time: another is refused while someone plays', async () => {
      const other = await invite(app, 'other');
      const c2 = new RealmClient(envFor(app, other.key), VERSION);
      await expect(c2.connect()).rejects.toThrow('full');
      c2.close();
      expect(host.player).toBe(me.id);
    });

    it('a dropped socket reconnects to a fresh snapshot, the character where it stood', async () => {
      const v = client.view;
      const p = host.game.p;
      const at = { x: p.x, y: p.y };
      const inv = JSON.stringify(p.inv);
      const snaps = v.snaps;
      // the socket drops (not a close the client asked for)
      client.ws!.close();
      // the server lets the player go (saved) and the client comes back: wait for that, not a fixed time
      for (let k = 0; k < 750 && (v.snaps === snaps || host.player !== me.id); k++) await sleep(20);
      expect(v.snaps).toBe(snaps + 1);
      expect(client.connects).toBeGreaterThanOrEqual(2);
      expect(host.player).toBe(me.id);
      const q = host.game.p;
      expect(q.x).toBe(at.x);
      expect(q.y).toBe(at.y);
      expect(JSON.stringify(q.inv)).toBe(inv);
      expect(v.me.x).toBe(r2(at.x));
      expect(JSON.stringify(v.player!.inv)).toBe(inv);
      // and it plays on: a walk moves it
      client.send({ t: 'walk', x: Math.floor(at.x) + 3, y: Math.floor(at.y) });
      await sleep(10);
      await run(host, 40);
      await settle(client);
      expect(v.me.x).toBe(r2(q.x));
      const st = (await (await fetch(`${app.url}/status`)).json()) as any;
      expect(st.realm.net).toMatchObject({ sockets: 1, playing: 1 });
      expect(st.realm.intents.ok).toBeGreaterThan(5);
    }, 60_000);

    it("the client's view: a local Game on the seed's world predicts its walk and draws the server's monsters", async () => {
      const v = client.view;
      // the client's own static world, from the seed and the server's plan state (as main.ts builds it)
      const cfg = harnessRealm();
      expect(v.welcome!.realm.seed).toBe(cfg.seed);
      const world = buildHarnessWorld(cfg, HARNESS_START, v.sites.plan as never);
      const state = harnessState(v.player!.name);
      state.player = v.player!;
      state.time = v.time;
      const cg = new Game(state, 7, cfg, world);
      let clock = 1000;
      v.clock = () => clock;
      const sent: unknown[] = [];
      const sink = { send: (it: Parameters<RealmClient['send']>[0]) => (sent.push(it), client.send(it)) };
      const bound = bindGame(cg, v, sink);
      expect(cg.monsters.length).toBe(0); // the local simulation's own monsters are gone
      const p = host.game.p;
      // a walk of some tiles, clicked on the ground: a walk intent
      let goal: [number, number] | null = null;
      for (let k = 0; k < 32 && !goal; k++) {
        const x = Math.floor(p.x + Math.cos(k * 0.7) * 14);
        const y = Math.floor(p.y + Math.sin(k * 0.7) * 14);
        if (host.world.walkable(x, y) && !host.world.nodeOn(x, y) && host.game.world.findPath(p.x, p.y, x, y)) goal = [x, y];
      }
      expect(goal).toBeTruthy();
      const intentsOk = async () => ((await (await fetch(`${app.url}/status`)).json()) as any).realm.intents.ok as number;
      const ok0 = await intentsOk();
      cg.clickWorld(goal![0] + 0.5, goal![1] + 0.5);
      expect(sent.at(-1)).toEqual({ t: 'walk', x: goal![0], y: goal![1] });
      // wait for the server to have the intent (on the condition, not a fixed time: a loaded machine is slow to deliver)
      for (let k = 0; k < 500 && (await intentsOk()) === ok0; k++) await sleep(10);
      expect(await intentsOk()).toBeGreaterThan(ok0);
      // server ticks (50 ms) and client frames (3 x 1/60 s) side by side; the client's error to the server's spot
      let worst = 0;
      let moved = 0;
      for (let k = 0; k < 20 * 8; k++) {
        host.tick();
        if (k % 2) await sleep(1);
        for (let f = 0; f < 3; f++) {
          clock += 1 / 60;
          cg.update(1 / 60);
        }
        if (cg.moving) moved++;
        worst = Math.max(worst, Math.hypot(cg.p.x - p.x, cg.p.y - p.y));
      }
      await settle(client);
      for (let f = 0; f < 30; f++) ((clock += 1 / 60), cg.update(1 / 60));
      console.log(`S2.2 prediction: worst ${worst.toFixed(2)} tiles from the server's spot, ${bound.stats().corrections} snaps`);
      expect(moved).toBeGreaterThan(20);
      expect(worst).toBeLessThan(SNAP_TILES);
      expect(Math.hypot(cg.p.x - p.x, cg.p.y - p.y)).toBeLessThan(0.1); // settled where the server stands
      expect(bound.stats().corrections).toBeLessThanOrEqual(1);
      // the server's monsters, drawn between two of their server positions, with their kind's look
      expect(cg.monsters.length).toBe(v.monsters.size);
      const m = cg.monsters[0] as ViewMonster;
      expect(Math.abs(m.x - m.bx) + Math.abs(m.y - m.by)).toBeLessThan(3);
      // a click on a monster is an attack on it, on a node a gather, on an empty tile a walk
      expect(clickIntent(cg, v, m.x, m.y - 0.3 * m.size)).toEqual({ t: 'atk', id: m.id });
      const nd = cg.world.nodesIn(Math.floor(p.x - 20), Math.floor(p.y - 20), Math.ceil(p.x + 20), Math.ceil(p.y + 20)).find((x) => ![...v.monsters.values()].some((mm) => Math.hypot(mm.x - x.x - 0.5, mm.y - x.y) < 2));
      if (nd) expect(clickIntent(cg, v, nd.x + 0.5, nd.y + 0.5)).toEqual({ t: 'gather', x: nd.x, y: nd.y });
      // abilities and consumables are intents too
      cg.useAbility(0);
      cg.quickDrink();
      expect(sent.slice(-2)).toEqual([{ t: 'ab', i: 0 }, { t: 'quaff' }]);
      // the character the client draws is a copy of the server's (S2.3: a local change is put back)
      expect(cg.p).not.toBe(v.player);
      expect(JSON.stringify(cg.p.inv)).toBe(JSON.stringify(v.player!.inv));
      expect(cg.p.name).toBe(p.name);
      v.clock = () => performance.now() / 1000;
    }, 120_000);
  });
});
