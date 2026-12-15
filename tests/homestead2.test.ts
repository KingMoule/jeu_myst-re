import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, migrate, newGame } from '../src/game/save';
import { CROP, CROPS } from '../src/data/crops';
import { GARDEN_BEDS, STALL_COARSE_EVERY, STALL_MAX } from '../src/data/homestead';
import {
  claimCroft,
  clearStall,
  ensureHomestead,
  gardenView,
  harvestBed,
  harvestGarden,
  homeRuntime,
  homesteadCoarse,
  homesteadSimTick,
  setStallPrice,
  sowAll,
  sowBed,
  stallSale,
  stallWants,
  stockStall,
  visitLine,
  type HomesteadSave,
} from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { RNG } from '../src/core/rng';
import { stallRows } from '../src/render/homestead';

const T0 = 1_700_000_000_000;
const HR = CROPS[0];

function atCroft() {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  let now = T0;
  g.wallClock = () => now;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  g.p.gold = 5000;
  claimCroft(g);
  return { g, c, clock: (ms: number) => (now = ms) };
}

describe('Homestead 2: the kitchen garden', () => {
  it('beds lie on walkable yard tiles inside the fence, clear of the structures', () => {
    const { g, c } = atCroft();
    for (const b of GARDEN_BEDS) {
      expect(g.world.walkable(c.bx + b.x, c.by + b.y)).toBe(true);
      expect(g.world.inCroft(c.bx + b.x + 0.5, c.by + b.y + 0.5)).toBe(true);
    }
    expect(gardenView(g)!.length).toBe(GARDEN_BEDS.length);
  });

  it('nothing to sow before the claim, nor from afar', () => {
    const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
    addMat(g.p.inv, HR.seed, 3);
    expect(gardenView(g)).toBeNull();
    expect(sowBed(g, 0, HR.seed)).toBe(false);
    const { g: g2 } = atCroft();
    addMat(g2.p.inv, HR.seed, 1);
    g2.p.x -= 40;
    expect(sowBed(g2, 0, HR.seed)).toBe(false);
    expect(countMat(g2.p.inv, HR.seed)).toBe(1);
  });

  it('sows, grows over real time (offline too), and harvests for Cultivation xp', () => {
    const { g, clock } = atCroft();
    addMat(g.p.inv, HR.seed, 10);
    expect(sowAll(g, HR.seed)).toBe(GARDEN_BEDS.length);
    expect(countMat(g.p.inv, HR.seed)).toBe(10 - GARDEN_BEDS.length);
    expect(sowBed(g, 0, HR.seed)).toBe(false); // taken
    // a higher-level seed is refused
    addMat(g.p.inv, CROPS[3].seed, 1);
    g.s.homestead!.garden![1] = null;
    expect(sowBed(g, 1, CROPS[3].seed)).toBe(false);
    expect(sowBed(g, 1, HR.seed)).toBe(true);
    // not ripe yet
    clock(T0 + (HR.grow / 2) * 1000);
    expect(gardenView(g)![0].ripe).toBe(false);
    expect(harvestBed(g, 0)).toBe(0);
    // the game "closed" for a long while: growth comes from timestamps
    const back = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    back.wallClock = () => T0 + HR.grow * 1000 * 5;
    back.p.x = g.p.x;
    back.p.y = g.p.y;
    expect(gardenView(back)!.every((b) => b.ripe)).toBe(true);
    const xp0 = back.p.xp.cultivation ?? 0;
    const got = harvestGarden(back);
    expect(got).toBeGreaterThanOrEqual(GARDEN_BEDS.length * HR.yield[0]);
    expect(countMat(back.p.inv, HR.id)).toBe(got);
    expect((back.p.xp.cultivation ?? 0) - xp0).toBeGreaterThanOrEqual(HR.xp * GARDEN_BEDS.length);
    expect(back.s.homestead!.grown).toBe(GARDEN_BEDS.length);
    expect(gardenView(back)!.every((b) => !b.plot)).toBe(true);
    // the goal
    const goal = GOALS.find((x) => x.id === 'kitchen')!;
    expect(goal.check(back)).toBe(true);
    const order = GOAL_ORDER.map((x) => x.id);
    expect(order.indexOf('kitchen')).toBeGreaterThan(order.indexOf('raise'));
    // visitors notice what grows
    addMat(back.p.inv, HR.seed, 1);
    sowBed(back, 2, HR.seed);
    const lines = new Set<string>();
    const r = new RNG(5);
    for (let k = 0; k < 80; k++) lines.add(visitLine(back, r)!);
    expect([...lines].some((l) => l.includes(HR.name))).toBe(true);
  });
});

describe('Homestead 2: the gate stall', () => {
  const stocked = (price: number) => {
    const s = atCroft();
    addMat(s.g.p.inv, HR.id, 30);
    expect(stockStall(s.g, HR.id, 20, price)).toBe(20);
    return s;
  };

  it('stocks from the bags, one kind at a time, up to its size; takes back what is left', () => {
    const { g } = stocked(9);
    expect(g.s.homestead!.stall).toEqual({ id: HR.id, n: 20, price: 9 });
    expect(countMat(g.p.inv, HR.id)).toBe(10);
    addMat(g.p.inv, CROPS[1].id, 3);
    expect(stockStall(g, CROPS[1].id)).toBe(0);
    addMat(g.p.inv, HR.id, 100);
    expect(stockStall(g, HR.id)).toBe(STALL_MAX - 20);
    expect(setStallPrice(g, 0)).toBe(true);
    expect(g.s.homestead!.stall!.price).toBe(1);
    const inBags = countMat(g.p.inv, HR.id);
    expect(clearStall(g)).toBe(STALL_MAX);
    expect(countMat(g.p.inv, HR.id)).toBe(inBags + STALL_MAX);
    expect(g.s.homestead!.stall).toBeUndefined();
  });

  it('a passer-by buys only at or under their belief; the gold moves from their purse to the player (nothing made)', () => {
    const { g } = stocked(10);
    const a = g.s.agents.find((x) => x.hp > 0)!;
    a.beliefs[HR.id] = 8;
    a.gold = 500;
    expect(stallWants(a, g.s.homestead!.stall!)).toBe(false);
    expect(stallSale(g, a, new RNG(1), true)).toBe(0);
    a.beliefs[HR.id] = 12;
    const total0 = g.p.gold + g.s.agents.reduce((t, x) => t + x.gold, 0);
    const p0 = g.p.gold;
    const bag0 = a.bag[HR.id] ?? 0;
    const n = stallSale(g, a, new RNG(1), true);
    expect(n).toBeGreaterThan(0);
    expect(g.p.gold - p0).toBe(n * 10);
    expect(a.gold).toBe(500 - n * 10);
    expect(a.bag[HR.id]).toBe(bag0 + n);
    expect(g.p.gold + g.s.agents.reduce((t, x) => t + x.gold, 0)).toBeCloseTo(total0, 6);
    expect(g.s.homestead!.stall!.n).toBe(20 - n);
    expect(g.s.homestead!.sold).toEqual({ n, gold: n * 10 });
    // a log line from the real purchase
    expect(g.chat.some((m) => m.text.includes(a.name) && m.text.includes('gate stall'))).toBe(true);
    // can't pay: no sale
    a.gold = 5;
    expect(stallSale(g, a, new RNG(2), true)).toBe(0);
  });

  it('live: someone passing near the gate looks it over; offline the realm keeps buying', () => {
    const { g, c } = stocked(1);
    const sold0 = g.s.homestead!.stall!.n;
    for (const a of g.s.agents) {
      a.online = false;
      a.gold = 1000;
      a.beliefs[HR.id] = 50;
    }
    const a = g.s.agents.find((x) => x.hp > 0)!;
    a.online = true;
    a.task = { kind: 'idle', until: g.now + 999 };
    a.x = c.gx + 2.5;
    a.y = c.gy + 3;
    const rt = homeRuntime(g);
    for (let k = 0; k < 30 && g.s.homestead!.stall; k++) {
      rt.stallAt = 0;
      homesteadSimTick(g);
    }
    expect(g.s.homestead!.sold?.n ?? 0).toBeGreaterThan(0);
    expect((g.s.homestead!.stall?.n ?? 0)).toBeLessThan(sold0);
    // offline
    const { g: g2 } = stocked(1);
    for (const x of g2.s.agents) ((x.gold = 1000), (x.beliefs[HR.id] = 50));
    const gold0 = g2.p.gold;
    homesteadCoarse(g2, STALL_COARSE_EVERY * 40);
    expect(g2.s.homestead!.sold!.n).toBeGreaterThan(0);
    expect(g2.p.gold - gold0).toBe(g2.s.homestead!.sold!.gold);
  });

  it('the stall sprite draws, stocked and bare', () => {
    expect(stallRows(true).join('')).toMatch(/J/);
    expect(stallRows(false).join('')).not.toMatch(/J/);
  });
});

describe('Homestead 2: saves', () => {
  it('a round trip keeps the garden and the stall', () => {
    const { g } = atCroft();
    addMat(g.p.inv, HR.seed, 2);
    addMat(g.p.inv, HR.id, 5);
    sowBed(g, 1, HR.seed);
    stockStall(g, HR.id, 5, 7);
    const back = importSave(exportSave(g.s));
    expect(back.homestead).toEqual(g.s.homestead);
    expect(back.homestead!.garden![1]).toEqual({ crop: HR.id, at: T0 });
  });

  it('an old homestead without the new fields loads; damaged ones are repaired', () => {
    const s = JSON.parse(JSON.stringify(newGame('Old', WORLD_SEED)));
    s.homestead = { at: 5, lv: { cottage: 1 }, store: {}, ready: {}, visits: 3 };
    const m = migrate(s);
    const h = m.homestead as HomesteadSave;
    expect(h.garden).toBeUndefined();
    expect(h.stall).toBeUndefined();
    const g = new Game(m, WORLD_SEED);
    const c = g.world.croft!;
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
    expect(gardenView(g)!.every((b) => !b.plot)).toBe(true);
    addMat(g.p.inv, HR.seed, 1);
    expect(sowBed(g, 0, HR.seed)).toBe(true);

    const bad = JSON.parse(JSON.stringify(newGame('Bad', WORLD_SEED)));
    bad.homestead = {
      at: 5,
      lv: {},
      store: {},
      ready: {},
      visits: 0,
      garden: [{ crop: 'nope', at: 1 }, { crop: HR.id, at: 'x' }, { crop: HR.id, at: 7 }, null, { crop: HR.id, at: 1 }, { crop: HR.id, at: 1 }],
      stall: { id: HR.id, n: 999.4, price: 3.6 },
      sold: { n: -1, gold: 2 },
      grown: 'lots',
    };
    const hb = ensureHomestead(bad)!;
    expect(hb.garden).toEqual([null, null, { crop: HR.id, at: 7 }, null]);
    expect(hb.stall).toEqual({ id: HR.id, n: STALL_MAX, price: 4 });
    expect(hb.sold).toBeUndefined();
    expect(hb.grown).toBe(0);
    expect(ensureHomestead({ ...bad, homestead: { ...bad.homestead, stall: { id: 'rock', n: 3, price: 2 }, garden: 'x' } })!.stall).toBeUndefined();
    expect(CROP[HR.id]).toBeTruthy();
  });
});
