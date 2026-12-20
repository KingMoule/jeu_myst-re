// S2.4 (docs/design/s24-ops.md "Build plan" §1, §5): Thistledown Croft's actions as ops, part 2 (garden, gate stall,
// hive, coop, decorations). Same pattern as tests/s24-homestead-ops.test.ts 'homeClaim' (the worked example).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { CROPS } from '../src/data/crops';
import { COOP_COST, COOP_LEVEL, COOP_SECS, DECORS, GARDEN_BEDS, HIVE_COST, HIVE_LEVEL, HIVE_SECS } from '../src/data/homestead';
import { xpForLevel } from '../src/data/skills';
import {
  buildCoop,
  claimCroft,
  clearStall,
  collectEggs,
  harvestBed,
  harvestGarden,
  moveDecor,
  placeDecor,
  setStallPrice,
  setupHive,
  sowAll,
  sowBed,
  stockStall,
  takeHoney,
} from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { act } from '../src/game/ops';
import { parity, serverCheck, verdict } from './s24-opcheck';

const T0 = 1_700_000_000_000;
const HR = CROPS[0];
const DEC = DECORS[0];

/** A fresh game, the player at the croft's yard (or left in town), 5000 gold; claimed when asked. */
function croftGame(o: { at?: boolean; claimed?: boolean; cultivation?: number } = {}): Game {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.wallClock = () => T0;
  const c = g.world.croft!;
  if (o.at !== false) {
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
  }
  g.path = [];
  g.p.gold = 5000;
  if (o.cultivation) g.p.xp.cultivation = xpForLevel(o.cultivation);
  if (o.claimed) expect(claimCroft(g)).toBe(true);
  return g;
}

const give = (g: Game, mats: { id: string; qty: number }[]) => {
  for (const m of mats) addMat(g.p.inv, m.id, m.qty);
};
/** The real clock, `secs` after the start. */
const later = (g: Game, secs: number) => {
  g.wallClock = () => T0 + secs * 1000;
};
const toastsOf = (g: Game): string[] => {
  const out: string[] = [];
  g.on('toast', (t: string) => out.push(t));
  return out;
};
/** A claimed croft with seeds in the bags. */
const seeded = () => {
  const g = croftGame({ claimed: true });
  addMat(g.p.inv, HR.seed, 10);
  return g;
};
/** Every bed sown and ripe. */
const ripe = () => {
  const g = seeded();
  expect(sowAll(g, HR.seed)).toBe(GARDEN_BEDS.length);
  later(g, HR.grow * 2);
  return g;
};
/** A stall with 30 of the first crop set out at 9 gold. */
const stalled = () => {
  const g = croftGame({ claimed: true });
  addMat(g.p.inv, HR.id, 30);
  expect(stockStall(g, HR.id, 30, 9)).toBe(30);
  return g;
};
const withHive = () => {
  const g = croftGame({ claimed: true, cultivation: HIVE_LEVEL });
  give(g, HIVE_COST.mats);
  expect(setupHive(g)).toBe(true);
  return g;
};
const withCoop = () => {
  const g = croftGame({ claimed: true, cultivation: COOP_LEVEL });
  give(g, COOP_COST.mats);
  expect(buildCoop(g)).toBe(true);
  return g;
};
const decorated = () => {
  const g = croftGame({ claimed: true });
  give(g, DEC.mats);
  expect(placeDecor(g, DEC.id, 0)).toBe(true);
  return g;
};

describe('S2.4 homestead ops: the yard', () => {
  it('homeSow: (idx, mat); a seed that is not a material is bad; sows a bed at the croft, range from town; parity with sowBed', () => {
    const g = seeded();
    expect(serverCheck(g, 'homeSow', [0, HR.seed])).toEqual([0, HR.seed]);
    for (const bad of [[0, 'constructor'], [0, 'no_such_seed'], ['0', HR.seed], [0], [], [-1, HR.seed], [1.5, HR.seed], [0, HR.seed, 1]]) {
      expect(serverCheck(g, 'homeSow', bad)).toBe('bad');
    }
    expect(serverCheck(croftGame({ at: false }), 'homeSow', [0, HR.seed])).toBe('range');
    expect(act(g, 'homeSow', 0, HR.seed)).toBe(true);
    expect(g.s.homestead!.garden![0]!.crop).toBe(HR.id);
    expect(countMat(g.p.inv, HR.seed)).toBe(9);
    expect(verdict('homeSow', true)).toEqual({ err: null });
    // the bed is taken: refused, and the game said nothing (the server answers `refused`)
    const toasts = toastsOf(g);
    expect(act(g, 'homeSow', 0, HR.seed)).toBe(false);
    expect(toasts).toEqual([]);
    expect(verdict('homeSow', false)).toEqual({ err: 'said' });
    // no seed in the bags: the game says so
    const bare = croftGame({ claimed: true });
    const said = toastsOf(bare);
    expect(act(bare, 'homeSow', 1, HR.seed)).toBe(false);
    expect(said.some((t) => t.startsWith('You have no'))).toBe(true);
    parity(seeded, 'homeSow', [2, HR.seed], (x) => sowBed(x, 2, HR.seed));
  });

  it('homeSowAll: (mat); sows every empty bed it can; 0 is said; parity with sowAll', () => {
    const g = seeded();
    expect(serverCheck(g, 'homeSowAll', [HR.seed])).toEqual([HR.seed]);
    for (const bad of [[], ['constructor'], ['no_such_seed'], [3], [HR.seed, 1]]) expect(serverCheck(g, 'homeSowAll', bad)).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeSowAll', [HR.seed])).toBe('range');
    expect(act(g, 'homeSowAll', HR.seed)).toBe(GARDEN_BEDS.length);
    expect(g.s.homestead!.garden!.filter(Boolean).length).toBe(GARDEN_BEDS.length);
    expect(countMat(g.p.inv, HR.seed)).toBe(10 - GARDEN_BEDS.length);
    expect(verdict('homeSowAll', GARDEN_BEDS.length)).toEqual({ err: null });
    // every bed is sown now: nothing more to sow
    expect(act(g, 'homeSowAll', HR.seed)).toBe(0);
    expect(verdict('homeSowAll', 0)).toEqual({ err: 'said' });
    parity(seeded, 'homeSowAll', [HR.seed], (x) => sowAll(x, HR.seed));
  });

  it('homeHarvest and homeHarvestAll: (idx) and (); a ripe bed comes in; nothing ripe is said; parity with harvestBed and harvestGarden', () => {
    const g = ripe();
    expect(serverCheck(g, 'homeHarvest', [0])).toEqual([0]);
    for (const bad of [[], ['0'], [-1], [0.5], [0, 1]]) expect(serverCheck(g, 'homeHarvest', bad)).toBe('bad');
    expect(serverCheck(g, 'homeHarvestAll', [])).toEqual([]);
    expect(serverCheck(g, 'homeHarvestAll', [0])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeHarvest', [0])).toBe('range');
    expect(serverCheck(croftGame({ at: false }), 'homeHarvestAll', [])).toBe('range');
    // one bed
    const one = act(g, 'homeHarvest', 0) as number;
    expect(one).toBeGreaterThanOrEqual(HR.yield[0]);
    expect(g.s.homestead!.garden![0]).toBeNull();
    expect(countMat(g.p.inv, HR.id)).toBe(one);
    expect(verdict('homeHarvest', one)).toEqual({ err: null });
    // the rest
    const rest = act(g, 'homeHarvestAll') as number;
    expect(rest).toBeGreaterThanOrEqual((GARDEN_BEDS.length - 1) * HR.yield[0]);
    expect(g.s.homestead!.garden!.every((b) => !b)).toBe(true);
    expect(verdict('homeHarvestAll', rest)).toEqual({ err: null });
    // nothing ripe (an empty bed, then a bed still growing)
    expect(act(g, 'homeHarvest', 0)).toBe(0);
    expect(act(g, 'homeHarvestAll')).toBe(0);
    expect(verdict('homeHarvest', 0)).toEqual({ err: 'said' });
    expect(verdict('homeHarvestAll', 0)).toEqual({ err: 'said' });
    const young = seeded();
    expect(sowBed(young, 0, HR.seed)).toBe(true);
    expect(act(young, 'homeHarvest', 0)).toBe(0);
    expect(young.s.homestead!.garden![0]).toBeTruthy();
    parity(ripe, 'homeHarvest', [1], (x) => harvestBed(x, 1));
    parity(ripe, 'homeHarvestAll', [], (x) => harvestGarden(x));
  });

  it('homeStock: (mat); sets produce out; homePrice: (price), 0 and -1 and NaN are bad; parity with stockStall and setStallPrice', () => {
    const g = croftGame({ claimed: true });
    addMat(g.p.inv, HR.id, 30);
    expect(serverCheck(g, 'homeStock', [HR.id])).toEqual([HR.id]);
    for (const bad of [[], ['constructor'], ['no_such_good'], [4], [HR.id, 5]]) expect(serverCheck(g, 'homeStock', bad)).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeStock', [HR.id])).toBe('range');
    expect(act(g, 'homeStock', HR.id)).toBe(30);
    expect(g.s.homestead!.stall).toMatchObject({ id: HR.id, n: 30 });
    expect(countMat(g.p.inv, HR.id)).toBe(0);
    expect(verdict('homeStock', 30)).toEqual({ err: null });
    // another good while the stall is laid out with the first: the game says so
    addMat(g.p.inv, 'honeycomb', 2);
    const toasts = toastsOf(g);
    expect(act(g, 'homeStock', 'honeycomb')).toBe(0);
    expect(toasts.some((t) => t.startsWith('The stall is laid out with'))).toBe(true);
    expect(verdict('homeStock', 0)).toEqual({ err: 'said' });
    parity(
      () => {
        const x = croftGame({ claimed: true });
        addMat(x.p.inv, HR.id, 12);
        return x;
      },
      'homeStock',
      [HR.id],
      (x) => stockStall(x, HR.id),
    );

    // the price
    expect(serverCheck(g, 'homePrice', [7])).toEqual([7]);
    expect(serverCheck(g, 'homePrice', [7.5])).toEqual([7.5]);
    for (const bad of [[], [0], [-1], [NaN], [Infinity], ['7'], [7, 1]]) expect(serverCheck(g, 'homePrice', bad)).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homePrice', [7])).toBe('range');
    expect(act(g, 'homePrice', 7)).toBe(true);
    expect(g.s.homestead!.stall!.price).toBe(7);
    expect(verdict('homePrice', true)).toEqual({ err: null });
    // no stall, no price
    const bare = croftGame({ claimed: true });
    expect(act(bare, 'homePrice', 7)).toBe(false);
    expect(verdict('homePrice', false)).toEqual({ err: 'said' });
    parity(stalled, 'homePrice', [4], (x) => setStallPrice(x, 4));
  });

  it('homeUnstall: (); takes the stall back into the bags; nothing on the stall is said; parity with clearStall', () => {
    const g = stalled();
    expect(serverCheck(g, 'homeUnstall', [])).toEqual([]);
    expect(serverCheck(g, 'homeUnstall', [1])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeUnstall', [])).toBe('range');
    expect(act(g, 'homeUnstall')).toBe(30);
    expect(g.s.homestead!.stall).toBeUndefined();
    expect(countMat(g.p.inv, HR.id)).toBe(30);
    expect(verdict('homeUnstall', 30)).toEqual({ err: null });
    expect(act(g, 'homeUnstall')).toBe(0);
    expect(verdict('homeUnstall', 0)).toEqual({ err: 'said' });
    parity(stalled, 'homeUnstall', [], (x) => clearStall(x));
  });

  it('homeHive and homeHoney: (); hive refused without what it needs (said); honey with no combs is said; parity with setupHive and takeHoney', () => {
    for (const op of ['homeHive', 'homeHoney'] as const) {
      expect(serverCheck(croftGame(), op, [])).toEqual([]);
      expect(serverCheck(croftGame(), op, [1])).toBe('bad');
      expect(serverCheck(croftGame({ at: false }), op, [])).toBe('range');
    }
    // refused without the materials: the game says what is short
    const g = croftGame({ claimed: true, cultivation: HIVE_LEVEL });
    const toasts = toastsOf(g);
    expect(act(g, 'homeHive')).toBe(false);
    expect(g.s.homestead!.hive).toBeUndefined();
    expect(toasts.some((t) => t.startsWith('Needs'))).toBe(true);
    expect(verdict('homeHive', false)).toEqual({ err: 'said' });
    // done
    give(g, HIVE_COST.mats);
    const gold = g.p.gold;
    expect(act(g, 'homeHive')).toBe(true);
    expect(g.s.homestead!.hive).toEqual({ at: T0, combs: 0 });
    expect(g.p.gold).toBe(gold - HIVE_COST.gold);
    expect(verdict('homeHive', true)).toEqual({ err: null });
    // honey: none yet (said), then some combs
    expect(act(g, 'homeHoney')).toBe(0);
    expect(verdict('homeHoney', 0)).toEqual({ err: 'said' });
    later(g, HIVE_SECS * 3.5);
    expect(act(g, 'homeHoney')).toBe(3);
    expect(countMat(g.p.inv, 'honeycomb')).toBe(3);
    expect(g.s.homestead!.hive!.combs).toBe(0);
    expect(verdict('homeHoney', 3)).toEqual({ err: null });
    parity(
      () => {
        const x = croftGame({ claimed: true, cultivation: HIVE_LEVEL });
        give(x, HIVE_COST.mats);
        return x;
      },
      'homeHive',
      [],
      (x) => setupHive(x),
    );
    parity(
      () => {
        const x = withHive();
        later(x, HIVE_SECS * 5.5);
        return x;
      },
      'homeHoney',
      [],
      (x) => takeHoney(x),
    );
  });

  it('homeCoop and homeEggs: (); same pattern; parity with buildCoop and collectEggs', () => {
    for (const op of ['homeCoop', 'homeEggs'] as const) {
      expect(serverCheck(croftGame(), op, [])).toEqual([]);
      expect(serverCheck(croftGame(), op, ['x'])).toBe('bad');
      expect(serverCheck(croftGame({ at: false }), op, [])).toBe('range');
    }
    const g = croftGame({ claimed: true, cultivation: COOP_LEVEL });
    const toasts = toastsOf(g);
    expect(act(g, 'homeCoop')).toBe(false);
    expect(g.s.homestead!.coop).toBeUndefined();
    expect(toasts.some((t) => t.startsWith('Needs'))).toBe(true);
    expect(verdict('homeCoop', false)).toEqual({ err: 'said' });
    give(g, COOP_COST.mats);
    const gold = g.p.gold;
    expect(act(g, 'homeCoop')).toBe(true);
    expect(g.s.homestead!.coop).toEqual({ at: T0, eggs: 0 });
    expect(g.p.gold).toBe(gold - COOP_COST.gold);
    expect(verdict('homeCoop', true)).toEqual({ err: null });
    // eggs: none yet (said), then three
    expect(act(g, 'homeEggs')).toBe(0);
    expect(verdict('homeEggs', 0)).toEqual({ err: 'said' });
    later(g, COOP_SECS * 3.5);
    expect(act(g, 'homeEggs')).toBe(3);
    expect(countMat(g.p.inv, 'croft_egg')).toBe(3);
    expect(g.s.homestead!.coop!.eggs).toBe(0);
    expect(verdict('homeEggs', 3)).toEqual({ err: null });
    parity(
      () => {
        const x = croftGame({ claimed: true, cultivation: COOP_LEVEL });
        give(x, COOP_COST.mats);
        return x;
      },
      'homeCoop',
      [],
      (x) => buildCoop(x),
    );
    parity(
      () => {
        const x = withCoop();
        later(x, COOP_SECS * 5.5);
        return x;
      },
      'homeEggs',
      [],
      (x) => collectEggs(x),
    );
  });

  it('homeDecor: (decor id, idx), an unknown decoration id is bad; homeDecorMove: (idx, idx); parity with placeDecor and moveDecor', () => {
    const g = croftGame({ claimed: true });
    give(g, DEC.mats);
    expect(serverCheck(g, 'homeDecor', [DEC.id, 0])).toEqual([DEC.id, 0]);
    for (const bad of [['no_such_decor', 0], ['constructor', 0], [0, 0], [DEC.id], [DEC.id, -1], [DEC.id, '0'], [DEC.id, 0, 1]]) {
      expect(serverCheck(g, 'homeDecor', bad)).toBe('bad');
    }
    expect(serverCheck(croftGame({ at: false }), 'homeDecor', [DEC.id, 0])).toBe('range');
    const gold = g.p.gold;
    expect(act(g, 'homeDecor', DEC.id, 0)).toBe(true);
    expect(g.s.homestead!.decor![0]).toBe(DEC.id);
    expect(g.p.gold).toBe(gold - DEC.gold);
    expect(verdict('homeDecor', true)).toEqual({ err: null });
    // the same one on the same spot, and a spot that does not exist: refused with the game's words
    const toasts = toastsOf(g);
    expect(act(g, 'homeDecor', DEC.id, 0)).toBe(false);
    expect(toasts).toContain('It stands there already.');
    expect(act(g, 'homeDecor', DEC.id, 99)).toBe(false);
    expect(toasts).toContain('Unknown.');
    expect(verdict('homeDecor', false)).toEqual({ err: 'said' });
    parity(
      () => {
        const x = croftGame({ claimed: true });
        give(x, DEC.mats);
        return x;
      },
      'homeDecor',
      [DEC.id, 1],
      (x) => placeDecor(x, DEC.id, 1),
    );

    // the move
    expect(serverCheck(g, 'homeDecorMove', [0, 2])).toEqual([0, 2]);
    for (const bad of [[0], [], ['0', 2], [-1, 2], [0, 2.5], [0, 2, 1]]) expect(serverCheck(g, 'homeDecorMove', bad)).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeDecorMove', [0, 2])).toBe('range');
    expect(act(g, 'homeDecorMove', 0, 2)).toBe(true);
    expect(g.s.homestead!.decor![2]).toBe(DEC.id);
    expect(g.s.homestead!.decor![0]).toBeNull();
    expect(verdict('homeDecorMove', true)).toEqual({ err: null });
    // nothing stands on spot 0 now, and a spot is not moved onto itself
    expect(act(g, 'homeDecorMove', 0, 1)).toBe(false);
    expect(act(g, 'homeDecorMove', 2, 2)).toBe(false);
    expect(verdict('homeDecorMove', false)).toEqual({ err: 'said' });
    parity(decorated, 'homeDecorMove', [0, 3], (x) => moveDecor(x, 0, 3));
  });
});
