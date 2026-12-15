import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { CROPS } from '../src/data/crops';
import { MAT } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { GARDEN_BEDS, HIVE_CAP, HIVE_COST, HIVE_LEVEL, HIVE_SECS, HIVE_SPOT, HIVE_XP, STALL_COARSE_EVERY } from '../src/data/homestead';
import {
  GUEST_SPOT,
  HOME_REF,
  STALL_GOODS,
  build,
  claimCroft,
  croftGuest,
  ensureHomestead,
  hiveBlock,
  hiveSecs,
  hiveView,
  homeDoing,
  homeRuntime,
  homeVisitAct,
  homesteadCoarse,
  homesteadSimTick,
  isNight,
  setupHive,
  sowAll,
  stallSale,
  stockStall,
  takeHoney,
  type HomesteadSave,
} from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { xpForLevel } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { bedrollRows, hiveRows } from '../src/render/homestead';

// a wall clock at sunrise (phase 0) and one deep in the night (phase 0.8)
const T0 = Math.ceil(1_700_000_000_000 / DAY_CYCLE_MS) * DAY_CYCLE_MS;
const NIGHT = T0 + DAY_CYCLE_MS * 0.8;

function atCroft(cultivation = 20) {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  let now = T0;
  g.wallClock = () => now;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  g.p.gold = 5000;
  g.p.xp.cultivation = xpForLevel(cultivation);
  claimCroft(g);
  return { g, c, clock: (ms: number) => (now = ms) };
}
const withHive = () => {
  const s = atCroft();
  for (const m of HIVE_COST.mats) addMat(s.g.p.inv, m.id, m.qty);
  expect(setupHive(s.g)).toBe(true);
  return s;
};

describe('Homestead 3: the beehive', () => {
  it('stands on a walkable yard tile beside the garden, off the beds', () => {
    const { g, c } = atCroft();
    const x = c.bx + HIVE_SPOT.x;
    const y = c.by + HIVE_SPOT.y;
    expect(g.world.walkable(x, y)).toBe(true);
    expect(g.world.inCroft(x + 0.5, y + 0.5)).toBe(true);
    expect(GARDEN_BEDS.some((b) => b.x === HIVE_SPOT.x && b.y === HIVE_SPOT.y)).toBe(false);
    expect(GUEST_SPOT.x === HIVE_SPOT.x && GUEST_SPOT.y === HIVE_SPOT.y).toBe(false);
    expect(g.world.walkable(c.bx + GUEST_SPOT.x, c.by + GUEST_SPOT.y)).toBe(true);
  });

  it('is set up once, at the croft, with Cultivation, gold and materials (all sinks)', () => {
    const { g } = atCroft(HIVE_LEVEL - 1);
    for (const m of HIVE_COST.mats) addMat(g.p.inv, m.id, m.qty);
    expect(hiveBlock(g)).toMatch(/Cultivation/);
    expect(setupHive(g)).toBe(false);
    g.p.xp.cultivation = xpForLevel(HIVE_LEVEL);
    g.p.x -= 40;
    expect(setupHive(g)).toBe(false);
    g.p.x += 40;
    const gold = g.p.gold;
    expect(setupHive(g)).toBe(true);
    expect(g.p.gold).toBe(gold - HIVE_COST.gold);
    for (const m of HIVE_COST.mats) expect(countMat(g.p.inv, m.id)).toBe(0);
    expect(g.s.homestead!.hive).toEqual({ at: T0, combs: 0 });
    expect(setupHive(g)).toBe(false);
  });

  it('fills combs over real time (offline too), faster with beds sown, and stops when full', () => {
    const { g, clock } = withHive();
    clock(T0 + HIVE_SECS * 1000 * 2.5);
    expect(hiveView(g)!.combs).toBe(2);
    // sow every bed: the comb in progress keeps its time, the next ones come faster
    addMat(g.p.inv, CROPS[0].seed, GARDEN_BEDS.length);
    expect(sowAll(g, CROPS[0].seed)).toBe(GARDEN_BEDS.length);
    expect(hiveSecs(GARDEN_BEDS.length)).toBeLessThan(HIVE_SECS);
    const v = hiveView(g)!;
    expect(v.beds).toBe(GARDEN_BEDS.length);
    expect(v.secs).toBeCloseTo(hiveSecs(GARDEN_BEDS.length));
    // the game "closed" for a day: the hive is full, no more
    const back = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    back.wallClock = () => T0 + 86400_000;
    back.p.x = g.p.x;
    back.p.y = g.p.y;
    expect(hiveView(back)!.combs).toBe(HIVE_CAP);
    expect(hiveView(back)!.nextIn).toBe(0);
  });

  it('takes the honey for Cultivation xp, sometimes with beeswax; the goal follows the garden', () => {
    const { g, clock } = withHive();
    expect(takeHoney(g)).toBe(0);
    clock(T0 + HIVE_SECS * 1000 * 40);
    const xp0 = g.p.xp.cultivation ?? 0;
    expect(takeHoney(g)).toBe(HIVE_CAP);
    expect(countMat(g.p.inv, 'honeycomb')).toBe(HIVE_CAP);
    expect((g.p.xp.cultivation ?? 0) - xp0).toBe(HIVE_CAP * HIVE_XP);
    expect(countMat(g.p.inv, 'beeswax')).toBeLessThanOrEqual(HIVE_CAP);
    expect(g.s.homestead!.hive!.combs).toBe(0);
    expect(g.s.homestead!.honey).toBe(HIVE_CAP);
    // a full hive's bees rested: the next comb starts from the harvest
    clock(T0 + HIVE_SECS * 1000 * 40 + HIVE_SECS * 500);
    expect(hiveView(g)!.combs).toBe(0);
    const goal = GOALS.find((x) => x.id === 'skep')!;
    expect(goal.check(g)).toBe(true);
    const order = GOAL_ORDER.map((x) => x.id);
    expect(order.indexOf('skep')).toBeGreaterThan(order.indexOf('kitchen'));
  });

  it('honey and wax are new goods used in recipes; honey goes on the gate stall', () => {
    for (const id of ['honeycomb', 'beeswax', 'food_honeycake']) expect(MAT[id]).toBeTruthy();
    expect(RECIPES.some((r) => r.inputs.some((i) => i.id === 'honeycomb') && r.outMat?.id === 'food_honeycake')).toBe(true);
    expect(RECIPES.some((r) => r.inputs.some((i) => i.id === 'beeswax'))).toBe(true);
    expect(STALL_GOODS).toContain('honeycomb');
    const { g } = atCroft();
    addMat(g.p.inv, 'honeycomb', 10);
    expect(stockStall(g, 'honeycomb', 10, 12)).toBe(10);
    const s = JSON.parse(JSON.stringify(g.s));
    ensureHomestead(s);
    expect(s.homestead.stall).toEqual({ id: 'honeycomb', n: 10, price: 12 });
  });

  it('repairs a damaged hive on load, and older saves simply have none', () => {
    const s = newGame('Old', WORLD_SEED);
    s.homestead = { at: 0, lv: {}, store: {}, ready: {}, visits: 0 } as HomesteadSave;
    ensureHomestead(s);
    expect(s.homestead!.hive).toBeUndefined();
    (s.homestead as HomesteadSave).hive = { at: 'x', combs: 3 } as never;
    ensureHomestead(s);
    expect(s.homestead!.hive).toBeUndefined();
    (s.homestead as HomesteadSave).hive = { at: 5, combs: 999.7 };
    (s.homestead as HomesteadSave).honey = -3;
    (s.homestead as HomesteadSave).guests = 2.6;
    ensureHomestead(s);
    expect(s.homestead!.hive).toEqual({ at: 5, combs: HIVE_CAP });
    expect(s.homestead!.honey).toBe(0);
    expect(s.homestead!.guests).toBe(2);
    const back = importSave(exportSave(s));
    expect(back.homestead!.hive).toEqual({ at: 5, combs: HIVE_CAP });
  });

  it('sprites are well-formed rows', () => {
    for (const rows of [hiveRows(true, 0), hiveRows(false, 1), bedrollRows()]) {
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    }
  });
});

describe('Homestead 3: stall sales told at the post', () => {
  const buyer = (g: Game) => {
    const a = g.s.agents.find((x) => x.hp > 0)!;
    a.online = true;
    a.gold = 10_000;
    a.beliefs[CROPS[0].id] = 1000;
    return a;
  };

  it('a sale that clears the basket is told at the Trading Post (the real sale: gold moves, nothing made)', () => {
    const { g } = atCroft();
    addMat(g.p.inv, CROPS[0].id, 3);
    stockStall(g, CROPS[0].id, 3, 5);
    const a = buyer(g);
    const gold0 = g.p.gold + a.gold;
    const n = stallSale(g, a, new RNG(3), true);
    expect(n).toBe(3);
    expect(g.s.homestead!.stall).toBeUndefined();
    expect(g.p.gold + a.gold).toBe(gold0);
    const post = g.chat.filter((m) => m.from === 'Trading Post');
    expect(post.length).toBe(1);
    expect(post[0].text).toContain(MAT[CROPS[0].id].name);
    expect(post[0].text).toContain(a.name);
    // a small sale that leaves produce on the stall is not news
    addMat(g.p.inv, CROPS[0].id, 40);
    stockStall(g, CROPS[0].id, 40, 5);
    homeRuntime(g).postAt = 0;
    a.beliefs[CROPS[0].id] = 5; // no bargain: buys 1-3
    stallSale(g, a, new RNG(4), true);
    expect(g.chat.filter((m) => m.from === 'Trading Post').length).toBe(1);
  });

  it('sales made while away are told once on return', () => {
    const { g } = atCroft();
    addMat(g.p.inv, CROPS[0].id, 40);
    stockStall(g, CROPS[0].id, 40, 1);
    for (const a of g.s.agents) ((a.gold = 1000), (a.beliefs[CROPS[0].id] = 50));
    homesteadCoarse(g, STALL_COARSE_EVERY * 6);
    const sold = 40 - (g.s.homestead!.stall?.n ?? 0);
    expect(sold).toBeGreaterThan(0);
    const c0 = g.chat.length;
    homesteadSimTick(g);
    const told = g.chat.slice(c0).filter((m) => /While you were away/.test(m.text));
    expect(told.length).toBe(1);
    expect(told[0].text).toContain(`${sold} `);
    homesteadSimTick(g);
    expect(g.chat.filter((m) => /While you were away/.test(m.text)).length).toBe(1);
  });
});

describe('Homestead 3: a guest who stays the night', () => {
  it('a friend arriving after dark sleeps by the hearth and thanks the player at dawn', () => {
    const { g, c, clock } = atCroft();
    expect(isNight(NIGHT)).toBe(true);
    expect(isNight(T0 + DAY_CYCLE_MS * 0.3)).toBe(false);
    clock(NIGHT);
    for (const m of [{ id: 'plank_pine', qty: 8 }, { id: 'bar_copper', qty: 2 }]) addMat(g.p.inv, m.id, m.qty);
    expect(build(g, 'cottage')).toBe(true);
    const rt = homeRuntime(g);
    const queue = (g.sim as any).replyQueue as { from: string; text: string }[];
    let a = g.s.agents[0];
    for (let k = 0; k < 20 && !croftGuest(g); k++) {
      a = g.s.agents[k];
      a.online = true;
      a.hp = 100;
      a.bonds = { player: 40 };
      a.x = c.bx + 4.5;
      a.y = c.by + 4.5;
      a.task = { kind: 'idle', ref: HOME_REF, until: g.now + 99 };
      g.sim.rt.get(a.id)!.path = [];
      rt.nextChatAt = 0;
      homeVisitAct(g, a);
    }
    const gu = croftGuest(g)!;
    expect(gu.id).toBe(a.id);
    expect(homeDoing(g, a)).toMatch(/night/);
    expect(a.task.until).toBeGreaterThan(gu.until);
    expect(queue.some((m) => m.from === a.name && /fire|hearth|blanket/i.test(m.text))).toBe(true);
    // through the night they stay put
    g.s.time += 10;
    homesteadSimTick(g);
    expect(croftGuest(g)).toBeTruthy();
    // dawn
    g.s.time = gu.until + 1;
    rt.nextAt = g.now + 9999;
    const q0 = queue.length;
    homesteadSimTick(g);
    expect(croftGuest(g)).toBeUndefined();
    expect(g.s.homestead!.guests).toBe(1);
    expect(queue.slice(q0).some((m) => m.from === a.name)).toBe(true);
    expect(a.task.until).toBeLessThan(g.now + 11);
  });

  it('no one stays by day, nor without a hearth', () => {
    const { g, c } = atCroft();
    addMat(g.p.inv, 'plank_pine', 12);
    addMat(g.p.inv, 'bar_copper', 4);
    build(g, 'storehouse');
    for (let k = 0; k < 10; k++) {
      const a = g.s.agents[k];
      a.online = true;
      a.bonds = { player: 60 };
      a.x = c.bx + 4.5;
      a.y = c.by + 4.5;
      a.task = { kind: 'idle', ref: HOME_REF, until: g.now + 99 };
      g.sim.rt.get(a.id)!.path = [];
      homeVisitAct(g, a);
    }
    expect(croftGuest(g)).toBeUndefined();
  });
});
