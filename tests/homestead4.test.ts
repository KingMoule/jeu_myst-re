import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { CROPS } from '../src/data/crops';
import { MAT } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { COOP_CAP, COOP_COST, COOP_LEVEL, COOP_SECS, COOP_SPOT, COOP_XP, GARDEN_BEDS, HIVE_SPOT } from '../src/data/homestead';
import { GUEST_SPOT, STALL_GOODS, buildCoop, claimCroft, collectEggs, coopBlock, coopSecs, coopView, ensureHomestead, sowAll, type HomesteadSave } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { coopRows } from '../src/render/homestead';

const T0 = Math.ceil(1_700_000_000_000 / DAY_CYCLE_MS) * DAY_CYCLE_MS;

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
const withCoop = () => {
  const s = atCroft();
  for (const m of COOP_COST.mats) addMat(s.g.p.inv, m.id, m.qty);
  expect(buildCoop(s.g)).toBe(true);
  return s;
};

describe('Homestead 4: the hen coop', () => {
  it('stands on a free walkable yard tile, off the beds, the hive and the guest spot', () => {
    const { g, c } = atCroft();
    const x = c.bx + COOP_SPOT.x;
    const y = c.by + COOP_SPOT.y;
    expect(g.world.walkable(x, y)).toBe(true);
    expect(g.world.inCroft(x + 0.5, y + 0.5)).toBe(true);
    for (const s of [...GARDEN_BEDS, HIVE_SPOT, GUEST_SPOT]) expect(s.x === COOP_SPOT.x && s.y === COOP_SPOT.y).toBe(false);
  });

  it('is built once, at the croft, with Cultivation, gold and materials (all sinks)', () => {
    const { g } = atCroft(COOP_LEVEL - 1);
    for (const m of COOP_COST.mats) addMat(g.p.inv, m.id, m.qty);
    expect(coopBlock(g)).toMatch(/Cultivation/);
    expect(buildCoop(g)).toBe(false);
    g.p.xp.cultivation = xpForLevel(COOP_LEVEL);
    g.p.x -= 40;
    expect(buildCoop(g)).toBe(false);
    g.p.x += 40;
    const gold = g.p.gold;
    expect(buildCoop(g)).toBe(true);
    expect(g.p.gold).toBe(gold - COOP_COST.gold);
    for (const m of COOP_COST.mats) expect(countMat(g.p.inv, m.id)).toBe(0);
    expect(g.s.homestead!.coop).toEqual({ at: T0, eggs: 0 });
    expect(buildCoop(g)).toBe(false);
  });

  it('lays over real time (offline too), faster with beds sown, and stops when full', () => {
    const { g } = withCoop();
    (g as any).wallClock = () => T0 + COOP_SECS * 1000 * 3.5;
    expect(coopView(g)!.eggs).toBe(3);
    addMat(g.p.inv, CROPS[0].seed, GARDEN_BEDS.length);
    expect(sowAll(g, CROPS[0].seed)).toBe(GARDEN_BEDS.length);
    expect(coopSecs(GARDEN_BEDS.length)).toBeLessThan(COOP_SECS);
    expect(coopView(g)!.secs).toBeCloseTo(coopSecs(GARDEN_BEDS.length));
    const back = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    back.wallClock = () => T0 + 86400_000;
    expect(coopView(back)!.eggs).toBe(COOP_CAP);
    expect(coopView(back)!.nextIn).toBe(0);
  });

  it('collects eggs for Cultivation xp; the goal follows the skep', () => {
    const { g, clock } = withCoop();
    expect(collectEggs(g)).toBe(0);
    clock(T0 + COOP_SECS * 1000 * 40);
    const xp0 = g.p.xp.cultivation ?? 0;
    expect(collectEggs(g)).toBe(COOP_CAP);
    expect(countMat(g.p.inv, 'croft_egg')).toBe(COOP_CAP);
    expect((g.p.xp.cultivation ?? 0) - xp0).toBe(COOP_CAP * COOP_XP);
    expect(g.s.homestead!.coop!.eggs).toBe(0);
    expect(g.s.homestead!.eggs).toBe(COOP_CAP);
    clock(T0 + COOP_SECS * 1000 * 40.5);
    expect(coopView(g)!.eggs).toBe(0);
    const goal = GOALS.find((x) => x.id === 'coop')!;
    expect(goal.requires).toBe('skep');
    expect(goal.check(g)).toBe(true);
    const order = GOAL_ORDER.map((x) => x.id);
    expect(order.indexOf('coop')).toBeGreaterThan(order.indexOf('skep'));
  });

  it('eggs are a new good baked at the hearth and sold at the gate stall', () => {
    for (const id of ['croft_egg', 'food_hearthbake']) expect(MAT[id]).toBeTruthy();
    const r = RECIPES.find((x) => x.id === 'cook_hearthbake')!;
    expect(r.station).toBe('hearth');
    expect(r.inputs.some((i) => i.id === 'croft_egg')).toBe(true);
    expect(r.inputs.every((i) => MAT[i.id])).toBe(true);
    expect(r.outMat?.id).toBe('food_hearthbake');
    expect(STALL_GOODS).toContain('croft_egg');
  });

  it('repairs a damaged coop on load, and older saves simply have none', () => {
    const s = newGame('Old', WORLD_SEED);
    s.homestead = { at: 0, lv: {}, store: {}, ready: {}, visits: 0, hive: { at: 5, combs: 2 } } as HomesteadSave;
    ensureHomestead(s);
    expect(s.homestead!.coop).toBeUndefined();
    expect(s.homestead!.eggs).toBeUndefined();
    const old = importSave(exportSave(s));
    expect(old.homestead!.coop).toBeUndefined();
    expect(old.homestead!.hive).toEqual({ at: 5, combs: 2 });
    (s.homestead as HomesteadSave).coop = { at: 'x', eggs: 3 } as never;
    ensureHomestead(s);
    expect(s.homestead!.coop).toBeUndefined();
    (s.homestead as HomesteadSave).coop = { at: 5, eggs: 999.7 };
    (s.homestead as HomesteadSave).eggs = -3;
    ensureHomestead(s);
    expect(s.homestead!.coop).toEqual({ at: 5, eggs: COOP_CAP });
    expect(s.homestead!.eggs).toBe(0);
    const back = importSave(exportSave(s));
    expect(back.homestead!.coop).toEqual({ at: 5, eggs: COOP_CAP });
  });

  it('sprites are well-formed rows', () => {
    for (const rows of [coopRows(true, 0), coopRows(false, 1)]) {
      expect(rows.length).toBe(18);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    }
  });
});
