// Ticket 2.1 (docs/design/skills-next.md §5): the hands. Kilncraft played headless, solo and on the realm's map; then
// through the realm server: the reach of the ops, a flood, two players at one cut, a restart in mid-fire, and the page
// (a click that digs, an aim gathered with) against the server.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CUT_HOLDS, CUT_REFILL, WARE } from '../src/data/kiln';
import { xpForLevel } from '../src/data/skills';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { RealmHost } from '../server/realm';
import { openStorage, type Storage } from '../server/storage';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { clayCut, clayLeft, digClay, type ClayCut } from '../src/game/kiln';
import { fireAt } from '../src/game/kilnfire';
import { act, opAt, OPS } from '../src/game/ops';
import { buildHarnessWorld, HARNESS_START, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import type { PlayerState } from '../src/game/state';
import type { GatherNode } from '../src/game/world';
import type { GameWorld } from '../src/game/worldlike';
import { VIEW_LEAVE, ViewEncoder } from '../src/game/realm/wire';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { bindGame, clickIntent } from '../src/net/realmview';
import { as, CLOCK, oneActs } from './s36-kit';

// (on a chunked map the awake ring fills a chunk a tick: nodes and stations are looked for once it has)
const RING_TICKS = 40;
const settle = (host: RealmHost) => {
  for (let i = 0; i < RING_TICKS; i++) host.tick();
};

/** The nearest shoal to (x, y) with a cut of red clay. */
function redCut(world: GameWorld, x: number, y: number): ClayCut {
  let best: ClayCut | null = null;
  let bd = Infinity;
  for (const n of world.nodes) {
    if (n.def.id !== 'fish_minnow') continue;
    const c = clayCut(world, n);
    const d = c ? Math.hypot(c.x - x, c.y - y) : Infinity;
    if (c?.clay === 'clay_red' && d < bd) ((best = c), (bd = d));
  }
  expect(best, 'a cut of red clay').toBeTruthy();
  return best!;
}
const stand = (p: PlayerState, x: number, y: number) => ((p.x = x + 0.5), (p.y = y + 0.5));

/** The game runs until `done`, the player kept whole (a shoal outside the walls has its beasts). */
function run(g: Game, done: () => boolean, secs = 200) {
  for (let i = 0; i < secs * 10 && !done(); i++) {
    g.p.hp = g.stats.maxHp;
    g.update(0.1);
  }
  expect(done(), 'it came about').toBe(true);
}

/** Tends the lit flask by the words alone, until it rings: a log whenever it is low or sinking. */
function tend(g: Game) {
  const fire = () => fireAt(g.p.kiln!, WARE.ware_flask, g.level('kilncraft'), g.now);
  run(g, () => {
    const f = fire();
    if (!f.done && !f.burning && (f.cue === 'low' || f.cue === 'sinking')) expect(act(g, 'kilnFeed', 'log_pine')).toBe('ok');
    return f.done;
  });
  expect(fire().trueFired).toBe(true);
}

/** From the goal to a drawn batch: the click on the cut, eight lumps, the Kiln, the fire. */
function firstBatch(g: Game, kiln: () => { x: number; y: number }, spot: { x: number; y: number }) {
  g.wallClock = () => CLOCK;
  g.p.goalsDone.push('brew');
  g.p.inv.fill(null);
  const cut = redCut(g.world, spot.x, spot.y);
  // from a few tiles off: the click walks there and digs
  const from = g.world.approachTile(cut.x, cut.y, spot.x, spot.y)!;
  stand(g.p, from[0], from[1]);
  g.clickWorld(cut.x + 0.5, cut.y + 0.5);
  expect(g.action?.type).toBe('dig');
  run(g, () => countMat(g.p.inv, 'clay_red') >= 8);
  expect([Math.floor(g.p.x), Math.floor(g.p.y)]).toEqual([cut.x, cut.y]);
  expect(countMat(g.p.inv, 'clay_red')).toBe(8);
  expect(g.p.xp.kilncraft).toBe(80);
  g.stopAction();
  addMat(g.p.inv, 'log_pine', 12);

  const st = kiln();
  stand(g.p, st.x, st.y);
  expect(opAt(OPS.kilnSet, g)).toBe(true);
  expect(act(g, 'kilnSet', 'ware_flask')).toBe('ok');
  expect(countMat(g.p.inv, 'clay_red')).toBe(0);
  tend(g);
  expect(g.p.goalsDone).not.toContain('fire');
  expect(act(g, 'kilnDraw')).toBe('ok');
  expect(countMat(g.p.inv, 'ware_flask')).toBe(10);
  expect(g.p.goalsDone).toContain('fire');
}

describe('kilnplay', () => {
  it('solo: from the goal to a drawn batch, headless', () => {
    const g = new Game(newGame('Potter', 1122), 1122);
    const yard = g.world.station('yard');
    firstBatch(g, () => yard, yard);
  }, 60_000);

  it('harness: the same, on the realm', () => {
    const cfg = harnessRealm();
    const g = new Game(harnessState('Potter', 1122), 7, cfg, buildHarnessWorld(cfg));
    for (let i = 0; i < RING_TICKS; i++) g.update(0.1);
    const home = { x: Math.floor(g.p.x), y: Math.floor(g.p.y) };
    const kiln = g.world.stationNear!('kiln', home.x, home.y);
    expect(kiln, 'the capital has a kiln').toBeTruthy();
    firstBatch(g, () => kiln!, home);
  }, 120_000);
});

const root = mkdtempSync(join(tmpdir(), 'hm-kilnplay-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A realm host on a folder of its own: no loop (the test ticks), the clock pinned. */
async function openHost(dir: string) {
  const storage: Storage = await openStorage({ dataDir: join(root, dir), saveVersionsKeep: 2 });
  const host = await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false, maxPlayers: 2 });
  host.game.wallClock = () => CLOCK;
  return { storage, host, close: async () => (await host.close(), await storage.close()) };
}
/** Ticks the realm, everyone in it kept whole. */
function tick(host: RealmHost, done: () => boolean, people: PlayerState[], ticks = 4000) {
  for (let i = 0; i < ticks && !done(); i++) {
    for (const p of people) p.hp = 100;
    host.tick();
  }
  expect(done(), 'it came about').toBe(true);
}
const until = (host: RealmHost, second: number, people: PlayerState[]) => tick(host, () => Math.floor(host.game.now) >= second, people);
function toKiln(host: RealmHost, p: PlayerState) {
  settle(host);
  const st = host.world.stationNear('kiln', p.x, p.y);
  expect(st, 'the capital has a kiln').toBeTruthy();
  stand(p, st!.x, st!.y);
}
const stock = (p: PlayerState) => (addMat(p.inv, 'clay_red', 8), addMat(p.inv, 'log_pine', 10));

describe('kilnplay on a host', () => {
  it('far from the kiln every op is refused', async () => {
    const { host, close } = await openHost('far');
    try {
      const p = await host.join('p1', 'Potter');
      stock(p);
      toKiln(host, p);
      p.x += 12;
      const before = JSON.stringify([p.kiln, p.inv]);
      const ops: [string, unknown[]][] = [['kilnSet', ['ware_flask']], ['kilnBank', ['ware_flask']], ['kilnFeed', ['log_pine']], ['kilnDraw', []], ['kilnClear', []]];
      for (const [o, a] of ops) expect(host.op('p1', o, a).err, o).toBe('range');
      expect(JSON.stringify([p.kiln, p.inv])).toBe(before);
      // and the clay: too far to dig, or no cut there
      expect(host.intent('p1', { t: 'dig', x: p.x + 500, y: p.y })).toBe('range');
      expect(host.intent('p1', { t: 'dig', x: p.x, y: p.y })).toBe('gone');
    } finally {
      await close();
    }
  }, 120_000);

  it('a flood of kilnFeed burns one log in 6 s', async () => {
    const { host, close } = await openHost('flood');
    try {
      const p = await host.join('p1', 'Potter');
      stock(p);
      toKiln(host, p);
      expect(host.op('p1', 'kilnSet', ['ware_flask']).err).toBeNull();
      const flood = () => Array.from({ length: 20 }, () => host.op('p1', 'kilnFeed', ['log_pine']).err);
      expect(flood()).toEqual([null, ...Array(19).fill('burning')]);
      const at = p.kiln!.at;
      until(host, at + 5, [p]);
      expect(new Set(flood())).toEqual(new Set(['burning']));
      expect(countMat(p.inv, 'log_pine')).toBe(9);
      until(host, at + 6, [p]);
      expect(flood().filter((e) => e === null)).toHaveLength(1);
      expect(countMat(p.inv, 'log_pine')).toBe(8);
    } finally {
      await close();
    }
  }, 120_000);

  it('two players at one cut, 32 lumps each', async () => {
    const { host, close } = await openHost('two');
    try {
      const a = await host.join('p1', 'Potter');
      const b = await host.join('p2', 'Other');
      settle(host);
      const cut = redCut(host.world, a.x, a.y);
      for (const [pid, p] of [['p1', a], ['p2', b]] as const) {
        p.inv.fill(null);
        stand(p, cut.x, cut.y);
        expect(host.intent(pid, { t: 'dig', x: cut.x, y: cut.y })).toBeNull();
      }
      const lumps = () => [countMat(a.inv, 'clay_red'), countMat(b.inv, 'clay_red')];
      tick(host, () => lumps().every((n) => n >= CUT_HOLDS), [a, b]);
      // one more lump's time: the cut is out for both, and both have stopped
      until(host, Math.floor(host.game.now) + 4, [a, b]);
      expect(lumps()).toEqual([CUT_HOLDS, CUT_HOLDS]);
      for (const pid of ['p1', 'p2']) {
        expect(as(host, pid, (g) => g.action)).toBeNull();
        expect(as(host, pid, (g) => clayLeft(g, cut.node))).toBe(0);
      }
    } finally {
      await close();
    }
  }, 180_000);

  it('a cut dug out stays so while its chunk sleeps and over a restart, and is full 300 s after the last lump', async () => {
    let h = await openHost('asleep');
    try {
      let a = await h.host.join('p1', 'Potter');
      let b = await h.host.join('p2', 'Other');
      settle(h.host);
      const home = [a.x, a.y];
      const cut = redCut(h.host.world, a.x, a.y);
      const dig = (pid: string, n: number) => as(h.host, pid, (g) => {
        for (let i = 0; i < n; i++) (g.p.inv.fill(null), expect(digClay(g, h.host.world.nodeOn(cut.node.x, cut.node.y)!)).toBe('ok'));
      });
      const left = () => ['p1', 'p2'].map((pid) => as(h.host, pid, (g) => clayLeft(g, h.host.world.nodeOn(cut.node.x, cut.node.y)!)));
      dig('p1', CUT_HOLDS);
      dig('p2', 5);
      const at = h.host.game.now;
      const node = h.host.world.nodeOn(cut.node.x, cut.node.y)!;
      expect(left()).toEqual([0, CUT_HOLDS - 5]);

      // both far away: the chunk sleeps, and what wakes is a new shoal
      const away = h.host.world.towns![0];
      for (const p of [a, b]) [p.x, p.y] = [away.x + 400.5, away.y + 0.5];
      tick(h.host, () => !h.host.world.nodes.includes(node), [a, b]);
      until(h.host, Math.floor(at) + 90, [a, b]);
      for (const p of [a, b]) [p.x, p.y] = home;
      settle(h.host);
      expect(h.host.world.nodeOn(cut.node.x, cut.node.y)).not.toBe(node);
      expect(left()).toEqual([0, CUT_HOLDS - 5]);

      await h.close();
      h = await openHost('asleep');
      a = await h.host.join('p1');
      b = await h.host.join('p2');
      settle(h.host);
      expect(left()).toEqual([0, CUT_HOLDS - 5]);
      expect(as(h.host, 'p1', (g) => digClay(g, h.host.world.nodeOn(cut.node.x, cut.node.y)!))).toBe('empty');
      tick(h.host, () => h.host.game.now >= at + CUT_REFILL, [a, b], 8000);
      expect(left()).toEqual([CUT_HOLDS, CUT_HOLDS]);
    } finally {
      await h.close();
    }
  }, 240_000);

  it('a host killed and restored in mid-fire: the same second, the same result', async () => {
    let h = await openHost('restart');
    try {
      let p = await h.host.join('p1', 'Potter');
      stock(p);
      toKiln(h.host, p);
      expect(h.host.op('p1', 'kilnSet', ['ware_flask']).err).toBeNull();
      expect(h.host.op('p1', 'kilnFeed', ['log_pine']).err).toBeNull();
      const at = p.kiln!.at;
      until(h.host, at + 7, [p]);
      expect(h.host.op('p1', 'kilnFeed', ['log_pine']).err).toBeNull();
      until(h.host, at + 11, [p]);
      const kiln = JSON.stringify(p.kiln);
      const then = JSON.stringify(fireAt(p.kiln!, WARE.ware_flask, 1, at + 60));
      const time = h.host.game.now;
      await h.close();

      h = await openHost('restart');
      expect(h.host.game.now).toBe(time);
      p = await h.host.join('p1');
      expect(JSON.stringify(p.kiln)).toBe(kiln);
      until(h.host, at + 60, [p]);
      expect(JSON.stringify(fireAt(p.kiln!, WARE.ware_flask, 1, h.host.game.now))).toBe(then);
      // the last log had burnt out long ago: the fire takes another
      expect(h.host.op('p1', 'kilnFeed', ['log_pine']).err).toBeNull();
    } finally {
      await h.close();
    }
  }, 180_000);
});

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
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const envFor = (app: ServerApp, key: string): RealmClientEnv => ({
  api: (path, init) => fetch(app.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
  wsUrl: (t) => `ws://127.0.0.1:${app.port}/ws?t=${encodeURIComponent(t)}`,
  WebSocket: globalThis.WebSocket,
  setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)),
});

describe('kilnplay: the page and the server', () => {
  let app: ServerApp;
  let host: RealmHost;
  let client: RealmClient;
  let cg: Game;
  let answers = 0;

  /** Ticks the realm and lets the client take every send (its game stepping too). */
  const flow = async (ticks = 4) => {
    for (let k = 0; k < ticks; k++) {
      host.game.p.hp = host.game.stats.maxHp;
      host.tick();
      if (k % 2) await sleep(1);
      cg.update(1 / 20);
    }
    for (let k = 0; k < 20; k++) await sleep(2);
    cg.update(1 / 60);
  };
  const flowTo = async (done: () => boolean) => {
    for (let k = 0; k < 100 && !done(); k++) await flow(10);
    expect(done(), 'it came about').toBe(true);
  };
  /** A panel's call, its op's answer, and the state that follows. */
  const ask = async (fn: () => unknown) => {
    const n = answers;
    fn();
    for (let k = 0; k < 3000 && answers === n; k++) await sleep(2);
    expect(answers, 'an answer came').toBe(n + 1);
    await flow();
  };

  beforeAll(async () => {
    const home = join(root, 'home');
    const config: ServerConfig = { ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), realm: true };
    app = await startServer(config, { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 1, graceMs: 0 }, realmHelloMs: 2000 } });
    await app.realmReady;
    host = oneActs(app.realm!);
    host.game.wallClock = () => CLOCK;
    const made = await admin(app, '/api/admin/invites', { label: 'potter' });
    client = new RealmClient(envFor(app, String(made.link).split('#k=')[1]), VERSION);
    client.name = 'Potter';
    await client.connect();
    const v = client.view;
    const cfg = harnessRealm();
    const world = buildHarnessWorld(cfg, HARNESS_START, v.sites.plan as never);
    const state = harnessState(v.player!.name);
    state.player = v.player!;
    state.time = v.time;
    cg = new Game(state, 7, cfg, world);
    bindGame(cg, v, client);
    const prev = v.onOpAnswer;
    v.onOpAnswer = (o, ok, err, msg) => (answers++, prev?.(o, ok, err, msg));
  }, 120_000);
  afterAll(() => {
    client?.close();
    return app?.close();
  });

  it('a click on a cut digs on the server, and the page sees it', async () => {
    await flow(RING_TICKS);
    const p = host.game.p;
    const cut = redCut(host.world, p.x, p.y);
    p.inv.fill(null);
    stand(p, cut.x, cut.y);
    await flow(10);
    expect(clickIntent(cg, client.view, cut.x + 0.5, cut.y + 0.5)).toEqual({ t: 'dig', x: cut.x, y: cut.y });
    cg.clickWorld(cut.x + 0.5, cut.y + 0.5);
    await flowTo(() => cg.action?.type === 'dig');
    expect(host.game.action?.type).toBe('dig');
    await flowTo(() => countMat(cg.p.inv, 'clay_red') >= 2);
    expect(countMat(cg.p.inv, 'clay_red')).toBe(countMat(p.inv, 'clay_red'));
    cg.stopAction();
    await flowTo(() => !cg.action);
  }, 120_000);

  it('the page knows what is left of a cut in view, told once, and fills it again by itself', async () => {
    const g = host.game;
    const p = g.p;
    const cut = redCut(host.world, p.x, p.y);
    const mine = () => clayLeft(cg, cg.world.nodeOn(cut.node.x, cut.node.y)!);
    const dig = (n: number) => {
      for (let i = 0; i < n; i++) (p.inv.fill(null), expect(digClay(g, cut.node)).toBe('ok'));
    };
    const enc = new ViewEncoder(g, () => ({}));
    const told = () => Array.from({ length: 10 }, () => enc.delta().cl).filter(Boolean);
    delete g.actor.mine.clay;
    expect(enc.snap().cl).toBeUndefined();
    expect(told()).toEqual([]);

    dig(3);
    const key = cut.node.y * host.world.mapW + cut.node.x;
    const at = g.actor.mine.clay![key][1];
    expect(told()).toEqual([[key, CUT_HOLDS - 3, Math.round(at * 100) / 100]]);
    // (again to one who joins again)
    expect(enc.snap().cl).toHaveLength(3);
    await flowTo(() => mine() === CUT_HOLDS - 3);
    dig(CUT_HOLDS - 3);
    await flowTo(() => mine() === 0);

    // out of the view nothing is said of it; back in it, it is
    const home = [p.x, p.y];
    told();
    p.x += VIEW_LEAVE * 2;
    const own = g.actor.mine.clay!;
    own[key] = [30, own[key][1]];
    expect(told()).toEqual([]);
    [p.x, p.y] = home;
    expect(told()).toHaveLength(1);
    own[key] = [CUT_HOLDS, own[key][1]];

    // no word when it is full again: the page counts for itself, by the realm's clock
    expect(client.view.clay[key]?.[0]).toBeGreaterThan(0);
    const was = own[key][1];
    own[key] = [CUT_HOLDS, g.now - CUT_REFILL + 1];
    await flowTo(() => client.view.clay[key]?.[1] !== was && mine() === CUT_HOLDS);
    expect(clayLeft(g, cut.node)).toBe(CUT_HOLDS);
    // a server that tells of none, and a page that reads none: as before
    client.view.clay = {};
    cg.update(1 / 60);
    expect(mine()).toBe(CUT_HOLDS);
  }, 120_000);

  it('gathering with an aim: its good, xp and time, on the page and on the server', async () => {
    const p = host.game.p;
    const g = host.game;
    const node: GatherNode = redCut(host.world, p.x, p.y).node;
    p.xp.fishing = xpForLevel(6);
    p.inv.fill(null);
    const at = host.world.approachTile(node.x, node.y, p.x, p.y)!;
    stand(p, at[0], at[1]);
    await flow(10);
    const mine = cg.world.nodeOn(node.x, node.y)!;
    const plain = g.playerGatherTime(node);
    await ask(() => act(cg, 'setAim', node.def.id, 'fish_perch'));
    expect(p.aims).toEqual({ fish_minnow: 'fish_perch' });
    expect(cg.p.aims).toEqual(p.aims);
    // perch: 3.0 s at its own level, so no bonus yet for a hand of level 6
    expect(g.playerGatherTime(node)).toBeCloseTo(3 / (1 + g.stats.gatherSpeed / 100), 5);
    expect(g.playerGatherTime(node)).toBeGreaterThan(plain);
    expect(cg.playerGatherTime(mine)).toBeCloseTo(g.playerGatherTime(node), 5);

    const xp = p.xp.fishing;
    cg.clickWorld(node.x + 0.5, node.y + 0.5);
    await flowTo(() => countMat(cg.p.inv, 'fish_perch') > 0);
    cg.stopAction();
    await flowTo(() => !cg.action);
    expect(countMat(p.inv, 'fish_minnow')).toBe(0);
    expect(countMat(cg.p.inv, 'fish_perch')).toBe(countMat(p.inv, 'fish_perch'));
    expect((p.xp.fishing - xp) % 15).toBe(0);
    expect(p.xp.fishing - xp).toBeGreaterThan(0);

    // back to the plain catch: the page forgets the aim too
    await ask(() => act(cg, 'setAim', node.def.id, node.def.yields));
    expect(p.aims).toBeUndefined();
    expect(cg.p.aims?.fish_minnow).toBeUndefined();
    expect(cg.playerGatherTime(mine)).toBeCloseTo(plain, 5);
  }, 120_000);
});
