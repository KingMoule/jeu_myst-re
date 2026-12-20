import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, migrate, newGame } from '../src/game/save';
import { CROFT_GATE, CROFT_H, CROFT_W, MAP_H, MAP_W, TOWN_X, TOWN_Y, World } from '../src/game/world';
import {
  CLAIM_COST,
  CROFT_NAME,
  HOMEFIRE,
  RACK_SECS,
  RACK_SIZE,
  REST_MULS,
  STORE_KINDS,
  STRUCT,
  STRUCTS,
  TROPHY_SLOTS,
  type HomeStructId,
} from '../src/data/homestead';
import {
  COARSE_VISIT_EVERY,
  HOME_REF,
  applyHomestead,
  build,
  buildBlock,
  claimCroft,
  croftClickAt,
  ensureHomestead,
  hangBlock,
  hangRack,
  homeDoing,
  homeLevel,
  homeRestMul,
  homeRuntime,
  homeVisitAct,
  homefire,
  homefireBoon,
  homesteadCoarse,
  homesteadSimTick,
  mountedTrophies,
  nearCroft,
  rackView,
  sendToPost,
  settleRack,
  smokeXp,
  storeMat,
  storeRoom,
  takeDown,
  takeMat,
  type HomesteadSave,
} from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { findGoalTarget } from '../src/game/goalmarker';
import { xpForLevel } from '../src/data/skills';
import { activityText } from '../src/game/profile';
import { brambleRows, cottageRows, railRows, smokehouseRows, storehouseRows, trophyRows, beamRows } from '../src/render/homestead';
import { newHoverHit, pickHover } from '../src/render/hover';
import type { AgentState } from '../src/game/state';

const SEEDS = [WORLD_SEED, 4242, 3141, 7, 123456, 31337];
const game = (seed = WORLD_SEED) => new Game(newGame('Tester', seed), seed);
const T0 = 1_700_000_000_000;

/** Tiles reachable from the town square by orthogonal steps. */
function flood(w: World): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = (y + dy) * MAP_W + x + dx;
      if (!w.walkable(x + dx, y + dy) || seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

/** A game with the player standing in the croft's yard, rich, the wall clock pinned. */
function atCroft(seed = WORLD_SEED, gold = 50_000) {
  const g = game(seed);
  let now = T0;
  g.wallClock = () => now;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  g.p.gold = gold;
  return { g, c, clock: (ms: number) => (now = ms), now: () => now };
}

/** Put the materials every level of a structure needs into the bags. */
function stock(g: Game, id: HomeStructId, levels = 3) {
  for (const l of STRUCT[id].levels.slice(0, levels)) for (const m of l.mats) addMat(g.p.inv, m.id, m.qty);
}

describe('Homestead 1: the croft in the world', () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: a fenced plot near town, its gate and yard reached, its walls whole, cutting no path`, () => {
      const w = new World(seed);
      const c = w.croft!;
      expect(c, 'a croft').toBeTruthy();
      expect([c.w, c.h]).toEqual([CROFT_W, CROFT_H]);
      const d = Math.hypot(c.bx + c.w / 2 - TOWN_X, c.by + c.h / 2 - TOWN_Y);
      expect(d).toBeLessThanOrEqual(45);
      const st = w.stations.find((s) => s.id === 'homestead')!;
      expect(st.name).toBe(CROFT_NAME);
      expect([st.bx, st.by, st.w, st.h]).toEqual([c.bx, c.by, c.w, c.h]);
      const reach = flood(w);
      const ly = c.by + c.h - 1;
      for (let y = c.by; y < c.by + c.h; y++)
        for (let x = c.bx; x < c.bx + c.w; x++) {
          expect(w.zoneAt(x, y)).toBe(1);
          expect(w.inCroft(x + 0.5, y + 0.5)).toBe(true);
          expect(w.safeAt(x + 0.5, y + 0.5)).toBe(true);
          const edge = x === c.bx || y === c.by || x === c.bx + c.w - 1 || y === ly;
          const gate = y === ly && Math.abs(x - c.gx) <= CROFT_GATE;
          const slot = STRUCTS.some((s) => x >= c.bx + s.slot.x && x < c.bx + s.slot.x + s.slot.w && y >= c.by + s.slot.y && y < c.by + s.slot.y + s.slot.h);
          if (gate) expect(reach[w.idx(x, y)], `gate ${x},${y}`).toBe(1);
          else if (edge || slot) expect(w.walkable(x, y), `wall ${x},${y}`).toBe(false);
          else expect(reach[w.idx(x, y)], `yard ${x},${y}`).toBe(1);
          expect(w.nodeAt.has(w.idx(x, y))).toBe(false);
          expect(w.warrenAt.has(w.idx(x, y))).toBe(false);
        }
      expect(reach[w.idx(st.x, st.y)]).toBe(1);
      expect(w.inCroft(c.bx - 0.5, c.by + 3)).toBe(false);
      // nothing crowds it: other stations, haunts, camps
      for (const s of w.stations) if (s !== st) expect(s.bx + s.w < c.bx - 1 || s.bx > c.bx + c.w || s.by + s.h < c.by - 1 || s.by > c.by + c.h, s.id).toBe(true);
      for (const sp of w.spawners) expect(sp.x < c.bx - 3 || sp.x >= c.bx + c.w + 3 || sp.y < c.by - 3 || sp.y >= c.by + c.h + 3, `haunt ${sp.x},${sp.y}`).toBe(true);
      for (const cp of w.camps) expect(Math.hypot(cp.x - c.bx - c.w / 2, cp.y - c.by - c.h / 2)).toBeGreaterThanOrEqual(12);
      // every node around it is still reached from town (nodes moved out of the way included)
      for (const n of w.nodes) {
        if (n.def.skill === 'fishing' || Math.hypot(n.x - c.bx - c.w / 2, n.y - c.by - c.h / 2) > 16) continue;
        let near = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) near ||= reach[w.idx(n.x + dx, n.y + dy)] === 1;
        expect(near, `node ${n.def.id} at ${n.x},${n.y}`).toBe(true);
      }
      // cutting no path: open its fence and slots and nothing more is reached than with them
      const bare = new World(seed);
      for (let y = c.by; y < c.by + c.h; y++) for (let x = c.bx; x < c.bx + c.w; x++) bare.solid[bare.idx(x, y)] = 0;
      const open = flood(bare);
      let cut = 0;
      for (let i = 0; i < reach.length; i++) {
        const x = i % MAP_W;
        const y = (i / MAP_W) | 0;
        if (open[i] && !reach[i] && !(x >= c.bx && x < c.bx + c.w && y >= c.by && y < c.by + c.h)) cut++;
      }
      expect(cut).toBe(0);
    });
  }

  it('the world is the same every time (and the template copy keeps the croft)', () => {
    const a = new World(WORLD_SEED);
    const b = new World(WORLD_SEED);
    expect(b.croft).toEqual(a.croft);
    expect(game().world.croft).toEqual(a.croft);
  });

  it('a click on the fence or a structure opens the croft; on the yard it walks', () => {
    const { g, c } = atCroft();
    expect(croftClickAt(g, c.bx, c.by)).toBe(true);
    expect(croftClickAt(g, c.bx + 1, c.by + 1)).toBe(true);
    expect(croftClickAt(g, c.bx + 4, c.by + 4)).toBe(false);
    for (const a of g.s.agents) a.online = false;
    const hov = pickHover(g, c.bx + 4.5, c.by + 4.5, newHoverHit());
    expect((hov.obj as any)?.id === 'homestead').toBe(false);
    const hov2 = pickHover(g, c.bx + 0.5, c.by + 0.5, newHoverHit());
    expect((hov2.obj as any)?.id).toBe('homestead');
    g.p.x = TOWN_X;
    g.p.y = TOWN_Y;
    g.clickWorld(c.bx + 1.5, c.by + 1.5);
    expect(g.action?.type).toBe('station');
  });

  it('the sprites are rectangular at every level', () => {
    const rect = (rows: string[]) => rows.every((r) => r.length === rows[0].length) && rows.length > 0;
    for (const lv of [1, 2, 3]) {
      expect(rect(storehouseRows(lv)), `storehouse ${lv}`).toBe(true);
      expect(rect(cottageRows(lv)), `cottage ${lv}`).toBe(true);
      expect(rect(smokehouseRows(lv, true)), `smokehouse ${lv}`).toBe(true);
      expect(rect(smokehouseRows(lv, false)), `smokehouse ${lv}`).toBe(true);
      expect(rect(trophyRows(lv, ['tusk', 'horn', 'skulls', 'relic', 'virtue', 'banner', 'pelts', 'keystone'])), `trophies ${lv}`).toBe(true);
      // a structure fits its slot's width
      expect(storehouseRows(lv)[0].length).toBe(STRUCT.storehouse.slot.w * 16);
      expect(cottageRows(lv)[0].length).toBeLessThanOrEqual(STRUCT.cottage.slot.w * 16 + 8);
    }
    for (const r of [railRows(-1), railRows(0), railRows(1), brambleRows(0), beamRows(true)]) expect(rect(r)).toBe(true);
  });
});

describe('Homestead 1: the claim and building', () => {
  it('the claim is bought once, at the croft, for gold (a sink)', () => {
    const { g } = atCroft(WORLD_SEED, CLAIM_COST - 1);
    expect(claimCroft(g)).toBe(false);
    expect(g.s.homestead).toBeUndefined();
    g.p.gold = CLAIM_COST + 10;
    g.p.x = TOWN_X;
    g.p.y = TOWN_Y;
    expect(nearCroft(g)).toBe(false);
    expect(claimCroft(g)).toBe(false);
    const c = g.world.croft!;
    g.p.x = c.gx + 0.5;
    g.p.y = c.by + c.h + 0.8;
    expect(nearCroft(g)).toBe(true);
    const out = g.s.ledger.goldOut.homestead ?? 0;
    expect(claimCroft(g)).toBe(true);
    expect(g.p.gold).toBe(10);
    expect(g.s.ledger.goldOut.homestead).toBe(out + CLAIM_COST);
    expect(g.s.homestead).toMatchObject({ lv: {}, store: {}, ready: {}, visits: 0 });
    expect(claimCroft(g)).toBe(false);
    expect(g.p.gold).toBe(10);
  });

  it('building takes gold and materials (bags first, then the storehouse), three stages each', () => {
    const { g } = atCroft();
    expect(build(g, 'storehouse')).toBe(false);
    claimCroft(g);
    expect(buildBlock(g, 'storehouse')).toMatch(/^Needs \d+ /);
    expect(build(g, 'storehouse')).toBe(false);
    stock(g, 'storehouse', 1);
    const gold = g.p.gold;
    const out = g.s.ledger.goldOut.homestead;
    expect(build(g, 'storehouse')).toBe(true);
    const l1 = STRUCT.storehouse.levels[0];
    expect(g.p.gold).toBe(gold - l1.gold);
    expect(g.s.ledger.goldOut.homestead).toBe(out + l1.gold);
    for (const m of l1.mats) expect(countMat(g.p.inv, m.id)).toBe(0);
    expect(homeLevel(g.s)).toBe(1);
    // the next stage's planks wait in the storehouse: building draws on them
    const l2 = STRUCT.storehouse.levels[1];
    for (const m of l2.mats) addMat(g.p.inv, m.id, m.qty);
    const plank = l2.mats[0];
    expect(storeMat(g, plank.id)).toBe(plank.qty);
    expect(countMat(g.p.inv, plank.id)).toBe(0);
    expect(buildBlock(g, 'storehouse')).toBe('');
    expect(build(g, 'storehouse')).toBe(true);
    expect(g.s.homestead!.store[plank.id]).toBeUndefined();
    stock(g, 'storehouse', 3);
    expect(build(g, 'storehouse')).toBe(true);
    expect(g.s.homestead!.lv.storehouse).toBe(3);
    expect(buildBlock(g, 'storehouse')).toBe('Fully built.');
    expect(build(g, 'storehouse')).toBe(false);
    // every structure, every stage, costs something real
    for (const s of STRUCTS) {
      // (the trophy wall alone has a fourth stage, the Keepsake Gallery: Quests Q5)
      expect(s.levels.length).toBe(s.id === 'trophywall' ? 4 : 3);
      for (const l of s.levels) {
        expect(l.gold).toBeGreaterThan(0);
        expect(l.mats.length).toBeGreaterThan(0);
      }
    }
    // the goal path: claim after Combat 10, then build
    const order = GOAL_ORDER.map((x) => x.id);
    expect(order.indexOf('claim')).toBe(order.indexOf('c10') + 1);
    expect(order.indexOf('raise')).toBe(order.indexOf('claim') + 1);
    expect(GOALS.find((x) => x.id === 'claim')!.check(g)).toBe(true);
    expect(GOALS.find((x) => x.id === 'raise')!.check(g)).toBe(true);
  });

  it('far from the croft nothing is built', () => {
    const { g } = atCroft();
    claimCroft(g);
    stock(g, 'cottage', 1);
    g.p.x = TOWN_X;
    g.p.y = TOWN_Y;
    expect(build(g, 'cottage')).toBe(false);
    expect(homeLevel(g.s)).toBe(0);
  });

  it('the goal marker points at the croft', () => {
    const { g } = atCroft();
    const t = findGoalTarget('claim', { px: TOWN_X, py: TOWN_Y, nodes: [], stations: g.world.stations, monsters: [] })!;
    expect(t).toBeTruthy();
    expect(g.world.inCroft(t.x, t.y)).toBe(true);
  });
});

describe('Homestead 1: the storehouse', () => {
  it('holds a few kinds by level, deep stacks, and gives them back', () => {
    const { g } = atCroft();
    claimCroft(g);
    expect(storeRoom(g, 'ore_copper')).toBe(0);
    stock(g, 'storehouse', 1);
    build(g, 'storehouse');
    const kinds = ['ore_copper', 'ore_iron', 'log_pine', 'log_oak', 'hide', 'essence', 'fish_minnow', 'fish_trout', 'herb_dawnpetal'];
    for (const id of kinds) addMat(g.p.inv, id, 30);
    let stored = 0;
    for (const id of kinds) if (storeMat(g, id) > 0) stored++;
    expect(stored).toBe(STORE_KINDS[1]);
    expect(Object.keys(g.s.homestead!.store).length).toBe(STORE_KINDS[1]);
    const left = kinds.find((id) => !g.s.homestead!.store[id])!;
    expect(storeRoom(g, left)).toBe(0);
    expect(countMat(g.p.inv, left)).toBe(30);
    expect(takeMat(g, kinds[0], 10)).toBe(10);
    expect(g.s.homestead!.store[kinds[0]]).toBe(20);
    expect(takeMat(g, kinds[0])).toBe(20);
    expect(g.s.homestead!.store[kinds[0]]).toBeUndefined();
    expect(storeRoom(g, left)).toBeGreaterThan(0);
  });
});

describe('Homestead 1: the smokehouse', () => {
  it('smokes what is hung over real time, capped by the rack, and teaches a little Cooking', () => {
    const { g, clock } = atCroft();
    claimCroft(g);
    expect(hangBlock(g, 'fish_minnow')).toMatch(/smokehouse/);
    stock(g, 'smokehouse', 1);
    build(g, 'smokehouse', T0);
    addMat(g.p.inv, 'fish_minnow', 50);
    addMat(g.p.inv, 'fish_pike', 10);
    expect(hangBlock(g, 'fish_pike')).toMatch(/^Needs a /);
    expect(hangRack(g, 'fish_minnow', Infinity, T0)).toBe(RACK_SIZE[1]);
    expect(countMat(g.p.inv, 'fish_minnow')).toBe(50 - RACK_SIZE[1]);
    expect(hangBlock(g, 'fish_minnow')).toMatch(/full/);
    // five minutes: two portions at two minutes each
    let v = rackView(g, T0 + 5 * 60_000)!;
    expect(v.ready).toEqual([{ id: 'food_minnow', qty: Math.floor(300 / RACK_SECS[1]) }]);
    expect(v.hanging).toBe(RACK_SIZE[1] - 2);
    // ten days away: never more than was hung
    clock(T0 + 10 * 86400_000);
    v = rackView(g)!;
    expect(v.hanging).toBe(0);
    expect(v.ready).toEqual([{ id: 'food_minnow', qty: RACK_SIZE[1] }]);
    const xp = g.p.xp.cooking ?? 0;
    const food = countMat(g.p.inv, 'food_minnow');
    expect(takeDown(g)).toBe(RACK_SIZE[1]);
    expect(countMat(g.p.inv, 'food_minnow')).toBe(food + RACK_SIZE[1]);
    expect(g.p.xp.cooking ?? 0).toBeGreaterThan(xp);
    expect(smokeXp('food_minnow')).toBeGreaterThan(0);
    expect(rackView(g)!.room).toBe(RACK_SIZE[1]);
  });

  it('one kind at a time; higher catches need the stage and the Cooking level; an upgrade keeps the old pace up to then', () => {
    const { g } = atCroft();
    claimCroft(g);
    stock(g, 'smokehouse', 2);
    build(g, 'smokehouse', T0);
    addMat(g.p.inv, 'fish_minnow', 5);
    addMat(g.p.inv, 'fish_trout', 5);
    expect(hangBlock(g, 'fish_trout', T0)).toMatch(/Cooking 15/);
    g.p.xp.cooking = xpForLevel(15);
    expect(hangRack(g, 'fish_minnow', 5, T0)).toBe(5);
    expect(hangBlock(g, 'fish_trout', T0)).toMatch(/busy/);
    // 3 minutes at the drying rack's pace (1 done), then the smoke shed's
    expect(build(g, 'smokehouse', T0 + 180_000)).toBe(true);
    const h = g.s.homestead!;
    expect(h.ready.food_minnow).toBe(1);
    expect(h.rack!.at).toBe(T0 + RACK_SECS[1] * 1000);
    settleRack(h, T0 + RACK_SECS[1] * 1000 + 4 * RACK_SECS[2] * 1000);
    expect(h.ready.food_minnow).toBe(5);
    expect(h.rack).toBeUndefined();
  });

  it('a carter takes it to the Trading Post: player sell orders on the book, no gold made from nothing', () => {
    const { g } = atCroft();
    claimCroft(g);
    stock(g, 'smokehouse', 1);
    build(g, 'smokehouse', T0);
    g.s.homestead!.ready = { food_minnow: 12 };
    const gold = g.p.gold;
    const r = sendToPost(g, T0);
    expect(r.sold + r.listed).toBe(12);
    expect(g.s.homestead!.ready).toEqual({});
    const mine = g.s.market.orders.filter((o) => o.owner === 'player' && o.side === 'sell' && o.mat === 'food_minnow');
    expect(mine.reduce((t, o) => t + o.qty, 0)).toBe(r.listed);
    expect(g.p.gold - gold).toBeCloseTo(r.gold, 5);
    expect(r.gold).toBeGreaterThanOrEqual(0);
  });
});

describe('Homestead 1: the cottage and the trophy wall', () => {
  it('rest inside the fence heals faster; Homefire once a realm day, warmer with the homestead', () => {
    const { g, c } = atCroft();
    claimCroft(g);
    expect(homeRestMul(g)).toBe(1);
    expect(homefire(g)).toBe(false);
    stock(g, 'cottage', 2);
    build(g, 'cottage');
    build(g, 'cottage');
    expect(homeRestMul(g)).toBe(REST_MULS[2]);
    g.p.x = c.bx - 3;
    expect(homeRestMul(g)).toBe(1);
    g.p.x = c.bx + 4.5;
    const xp0 = g.stats.xpGain;
    expect(homefireBoon(homeLevel(g.s))).toBe(HOMEFIRE[0].boon);
    expect(homefire(g)).toBe(true);
    expect(g.p.tonics!.filter((t) => t.id.startsWith('boon_home')).length).toBe(1);
    expect(g.stats.xpGain).toBeGreaterThan(xp0);
    expect(homefire(g)).toBe(false);
    g.s.time += 86400;
    expect(homefire(g)).toBe(true);
    expect(g.p.tonics!.filter((t) => t.id.startsWith('boon_home')).length).toBe(1);
    expect(homefireBoon(9)).toBe(HOMEFIRE[2].boon);
  });

  it('the wall hangs real deeds, as many as it has room for, each a little xp', () => {
    const { g } = atCroft();
    claimCroft(g);
    g.p.stats.kills = 2000;
    g.p.stats.rifts = 1;
    g.p.stats.worldBosses = 1;
    g.p.stats.eliteKills = 12;
    g.p.stats.camps = 3;
    expect(mountedTrophies(g.s)).toEqual([]);
    stock(g, 'trophywall', 1);
    const xp0 = g.stats.xpGain;
    build(g, 'trophywall');
    expect(mountedTrophies(g.s).map((t) => t.id)).toEqual(['riftshard', 'horn', 'banner']);
    expect(g.stats.xpGain).toBe(xp0 + TROPHY_SLOTS[1]);
    stock(g, 'trophywall', 2);
    build(g, 'trophywall');
    expect(mountedTrophies(g.s).length).toBe(5);
    const st = applyHomestead({ ...g.stats, xpGain: 0 }, g.s);
    expect(st.xpGain).toBe(5);
  });
});

describe('Homestead 1: visitors', () => {
  const ready = () => {
    const { g, c } = atCroft();
    claimCroft(g);
    stock(g, 'cottage', 1);
    build(g, 'cottage');
    return { g, c };
  };
  const townIdle = (g: Game): AgentState => {
    for (const x of g.s.agents) x.online = false;
    const a = g.s.agents.find((x) => x.hp > 0 && x.task.ref === undefined && x.id !== picked)!;
    picked = a.id;
    a.online = true;
    a.x = TOWN_X + 0.5;
    a.y = TOWN_Y + 0.5;
    a.task = { kind: 'idle', until: g.now + 999 };
    g.sim.walk(a, TOWN_X, TOWN_Y);
    g.sim.rt.get(a.id)!.path = [];
    return a;
  };
  let picked = '';

  it('nobody comes before the claim or while nothing is built', () => {
    const g = game();
    const a = townIdle(g);
    a.bonds = { player: 60 };
    for (let k = 0; k < 5; k++) {
      g.s.time += 400;
      homesteadSimTick(g);
    }
    expect(a.task.ref).toBeUndefined();
    homesteadCoarse(g, COARSE_VISIT_EVERY * 4);
    expect(g.s.homestead).toBeUndefined();
  });

  it('a friend in town walks out; the visit counts only on arrival, with a line about what is really there', () => {
    const { g, c } = ready();
    for (const x of g.s.agents) x.bonds = {};
    const a = townIdle(g);
    a.bonds = { player: 40 };
    const rt = homeRuntime(g);
    rt.nextAt = 0;
    homesteadSimTick(g);
    expect(a.task.ref).toBe(HOME_REF);
    expect(homeDoing(g, a)).toMatch(/Thistledown/);
    expect(activityText(g, a)).toMatch(/Thistledown/);
    expect(g.s.homestead!.visits).toBe(0);
    // still on the road: nothing counted
    homeVisitAct(g, a);
    expect(g.s.homestead!.visits).toBe(0);
    // arrived
    g.sim.rt.get(a.id)!.path = [];
    a.x = c.bx + 4.5;
    a.y = c.by + 4.5;
    const queue = (g.sim as any).replyQueue as { from: string; text: string }[];
    const q0 = queue.length;
    homeVisitAct(g, a);
    expect(g.s.homestead!.visits).toBe(1);
    expect(g.s.homestead!.last?.name).toBe(a.name);
    expect(rt.arrivals).toBe(1);
    // once per visit
    homeVisitAct(g, a);
    expect(g.s.homestead!.visits).toBe(1);
    // a line, about what is really there (a cottage: no storehouse, smokehouse or trophy talk)
    const said = queue.slice(q0).filter((m) => m.from === a.name);
    expect(said.length).toBe(1);
    expect(said[0].text).not.toMatch(/[{}]/);
    expect(said[0].text).not.toMatch(/storehouse|\brack\b|troph|smoke/i);
    // a quiet realm says nothing
    const b = townIdle(g);
    a.online = true;
    b.x = c.bx + 4.5;
    b.y = c.by + 4.5;
    b.task = { kind: 'idle', ref: HOME_REF, until: g.now + 99 };
    rt.nextChatAt = 0;
    (g.sim as any).quiet = true;
    const q1 = queue.length;
    homeVisitAct(g, b);
    expect(g.s.homestead!.visits).toBe(2);
    expect(queue.length).toBe(q1);
    (g.sim as any).quiet = false;
  });

  it('strangers do not come; the offline realm only counts visits', () => {
    const { g } = ready();
    for (const x of g.s.agents) x.bonds = {};
    const a = townIdle(g);
    const rt = homeRuntime(g);
    rt.nextAt = 0;
    homesteadSimTick(g);
    expect(a.task.ref).toBeUndefined();
    homesteadCoarse(g, COARSE_VISIT_EVERY * 3 + 10);
    expect(g.s.homestead!.visits).toBe(3);
  });
});

describe('Homestead 1: saves', () => {
  it('old saves load without it; damaged entries are repaired; a round trip keeps it', () => {
    const s = JSON.parse(JSON.stringify(newGame('Old', WORLD_SEED)));
    delete s.homestead;
    expect(migrate(JSON.parse(JSON.stringify(s))).homestead).toBeUndefined();
    s.homestead = {
      at: 'x',
      lv: { storehouse: 9, cottage: 1.7, nope: 2, smokehouse: -1 },
      store: { ore_copper: 12, fake: 3, hide: -2 },
      ready: { food_minnow: 4.5 },
      rack: { raw: 'fish_minnow', n: 999, at: Date.now() + 9e12 },
      visits: NaN,
      last: { name: 3 },
    };
    const m = migrate(s);
    const h = m.homestead as HomesteadSave;
    expect(h.lv).toEqual({ storehouse: 3, cottage: 1 });
    expect(h.store).toEqual({ ore_copper: 12 });
    expect(h.ready).toEqual({ food_minnow: 4 });
    expect(h.rack!.n).toBe(RACK_SIZE[3]);
    expect(h.rack!.at).toBeLessThanOrEqual(Date.now() + 1000);
    expect(h.visits).toBe(0);
    expect(h.last).toBeUndefined();
    expect(h.at).toBe(0);
    const bad = JSON.parse(JSON.stringify(newGame('Bad', WORLD_SEED)));
    bad.homestead = 'garbage';
    expect(migrate(bad).homestead).toBeUndefined();
    expect(ensureHomestead({ ...m, homestead: { at: 1, lv: {}, store: {}, ready: {}, visits: 2, rack: { raw: 'rock', n: 3, at: 0 } } as any })!.rack).toBeUndefined();

    const { g } = atCroft();
    claimCroft(g);
    stock(g, 'storehouse', 1);
    build(g, 'storehouse');
    addMat(g.p.inv, 'hide', 7);
    storeMat(g, 'hide');
    g.s.homestead!.visits = 5;
    g.s.homestead!.rack = { raw: 'fish_minnow', n: 3, at: T0 };
    const back = importSave(exportSave(g.s));
    expect(back.homestead).toEqual(g.s.homestead);
    const g2 = new Game(back, WORLD_SEED);
    expect(homeLevel(g2.s)).toBe(1);
    expect(g2.s.homestead!.store.hide).toBe(7);
  });
});
