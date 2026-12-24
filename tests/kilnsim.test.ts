import { describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { AIM_IDS, LATE_IDS } from '../src/data/aims';
import { WARE_ROWS } from '../src/data/kiln';
import { MAT, NODE_DEF } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { refOf } from '../src/game/actor';
import { agentAim } from '../src/game/aims';
import { Game } from '../src/game/game';
import { aimWants, wareFirst, wareReady, wareRow, wareWants } from '../src/game/kilnfolk';
import { avgPrice, bookDepth, placeOrder } from '../src/game/market';
import { makeItem } from '../src/game/loot';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import { absentGoods } from '../src/game/sim';
import type { AgentState } from '../src/game/state';

// Ticket 3.1: docs/design/skills-next.md §3.7, §4, §5.

/** What the market and the kiln's buyers really did, seen through their own doors (behaviour untouched). */
const seen = vi.hoisted(() => ({
  caps: new Map<string, number>(),
  bids: 0,
  overCap: [] as string[],
  maxStanding: 0,
  vendored: {} as Record<string, number>,
}));
vi.mock('../src/game/kilnfolk', async (original) => {
  const real = await original<typeof import('../src/game/kilnfolk')>();
  return {
    ...real,
    wareWants: (...args: Parameters<typeof real.wareWants>) => {
      real.wareWants(...args);
      const [a, , priceCap] = args;
      for (const id in priceCap) if (id.startsWith('ware_')) seen.caps.set(`${a.id} ${id}`, priceCap[id]);
    },
    moreWants: (...args: Parameters<typeof real.moreWants>) => {
      real.moreWants(...args);
      const [a, , , , , priceCap] = args;
      for (const id in priceCap) if (id.startsWith('ware_')) seen.caps.set(`${a.id} ${id}`, priceCap[id]);
    },
  };
});
vi.mock('../src/game/market', async (original) => {
  const real = await original<typeof import('../src/game/market')>();
  return {
    ...real,
    placeOrder: (...args: Parameters<typeof real.placeOrder>) => {
      const [m, , , owner, side, mat, price] = args;
      const filled = real.placeOrder(...args);
      if (side === 'buy' && mat.startsWith('ware_')) {
        seen.bids++;
        const cap = seen.caps.get(`${owner} ${mat}`);
        if (cap === undefined || price > cap + 1e-9) seen.overCap.push(`${owner} ${mat} ${price} over ${cap}`);
        seen.maxStanding = Math.max(seen.maxStanding, real.bookDepth(m, mat, 'buy'));
      }
      return filled;
    },
  };
});
vi.mock('../src/game/vendorglut', async (original) => {
  const real = await original<typeof import('../src/game/vendorglut')>();
  return {
    ...real,
    vendorTake: (...args: Parameters<typeof real.vendorTake>) => {
      const [, mat, , qty] = args;
      seen.vendored[mat] = (seen.vendored[mat] ?? 0) + qty;
      return real.vendorTake(...args);
    },
  };
});

const WARE_IDS = [...new Set(WARE_ROWS.map((w) => w.ware))];
const LISTED = 20;
const HOUR = 3600;

/** An adventurer with every ware row's skill at `lvl`, and nothing in the bag. */
function someone(g: Game, personality: AgentState['personality'], lvl = 30): AgentState {
  const a = g.s.agents[0];
  Object.assign(a, { personality, bag: {} });
  for (const s of ['alchemy', 'cooking', 'smithing'] as const) a.xp[s] = xpForLevel(lvl);
  return a;
}

/** A realm a day old, `LISTED` of each ware put up at its worth, then run on, with what happened to every piece. */
function market(seed: number, hours: number) {
  const g = new Game(newGame('Potter', seed), seed);
  g.sim.catchUp(24 * HOUR);
  const sim = g.sim as unknown as {
    craftOnce(a: AgentState, r: { id: string }): void;
    craftMany(a: AgentState, r: { id: string }, k: number): void;
    removeAgent(a: AgentState): void;
  };
  const rows: Record<string, number> = {};
  const gone: Record<string, number> = {};
  const once = sim.craftOnce.bind(sim);
  const many = sim.craftMany.bind(sim);
  const remove = sim.removeAgent.bind(sim);
  vi.spyOn(sim, 'craftOnce').mockImplementation((a, r) => {
    rows[r.id] = (rows[r.id] ?? 0) + 1;
    once(a, r);
  });
  vi.spyOn(sim, 'craftMany').mockImplementation((a, r, k) => {
    rows[r.id] = (rows[r.id] ?? 0) + k;
    many(a, r, k);
  });
  const me = refOf(g);
  const m = g.s.market;
  vi.spyOn(sim, 'removeAgent').mockImplementation((a) => {
    for (const id of WARE_IDS) {
      const held = (a.bag[id] ?? 0) + g.s.market.orders.filter((o) => o.owner === a.id && o.side === 'sell' && o.mat === id).reduce((s, o) => s + o.qty, 0);
      if (held) gone[id] = (gone[id] ?? 0) + held;
    }
    remove(a);
  });
  Object.assign(seen, { bids: 0, maxStanding: 0, vendored: {} });
  seen.overCap.length = 0;
  for (const id of WARE_IDS) placeOrder(m, g.settlement, g.now, me, 'sell', id, MAT[id].baseValue, LISTED);
  const onBook = (id: string, mine: boolean) => g.s.market.orders.filter((o) => o.mat === id && o.side === 'sell' && (o.owner === me) === mine).reduce((s, o) => s + o.qty, 0);
  const sold: Record<string, number> = {};
  g.sim.catchUp(24 * HOUR, { maxSeconds: 24 * HOUR });
  for (const id of WARE_IDS) sold[id] = LISTED - onBook(id, true);
  if (hours > 24) g.sim.catchUp((hours - 24) * HOUR, { maxSeconds: hours * HOUR });
  /** Every piece listed, wherever it is now. */
  const count = (id: string) => ({
    bags: g.s.agents.reduce((s, a) => s + (a.bag[id] ?? 0), 0),
    used: WARE_ROWS.filter((w) => w.ware === id).reduce((n, w) => n + (rows[w.row] ?? 0), 0),
    book: onBook(id, true) + onBook(id, false),
    vendor: seen.vendored[id] ?? 0,
    gone: gone[id] ?? 0,
  });
  return { g, rows, sold, count };
}

describe('kilnsim', () => {
  it('the ware row is taken for the plain one only with its level and all it takes in the bag, without a die', () => {
    const g = new Game(newGame('Rows'));
    const a = someone(g, 'crafter', 1);
    const plain = RECIPE.brew_heal_1;
    const state = g.sim.r.state;
    a.bag = { herb_dawnpetal: 8 };
    expect(wareRow(a, plain)).toBe(plain);
    a.bag.ware_flask = 1;
    expect(wareRow(a, plain)).toBe(RECIPE.brew_flask_1);
    a.bag.herb_dawnpetal = 7;
    expect(wareRow(a, plain)).toBe(plain);
    a.bag = { ore_copper: 8, ware_crucible: 1 };
    expect(wareRow(a, RECIPE.smelt_1)).toBe(RECIPE.smelt_1);
    a.xp.smithing = xpForLevel(7);
    expect(wareRow(a, RECIPE.smelt_1)).toBe(RECIPE.smelt_cru_1);
    expect(wareRow(a, RECIPE.cook_perch)).toBe(RECIPE.cook_perch);
    // a ware in the bag with all its row takes is made first, whatever was picked
    a.bag = { herb_dawnpetal: 8, ware_flask: 1 };
    expect(wareFirst(a, RECIPE.cook_perch)).toBe(plain);
    expect(wareReady(a)).toBe(RECIPE.brew_flask_1);
    a.bag.herb_dawnpetal = 7;
    expect(wareFirst(a, RECIPE.cook_perch)).toBe(RECIPE.cook_perch);
    expect(wareReady(a)).toBeUndefined();
    expect(g.sim.r.state).toBe(state);
  });

  it('keep 4 or 2, with something to put in it; nine tenths of what a ware wins today, 1.15 of its worth at most; no bid once 24 stand, own bids counted', () => {
    const g = new Game(newGame('Wants'));
    const goods: Record<string, number> = {};
    for (const w of WARE_ROWS) for (const i of RECIPE[w.row].inputs) if (i.id !== w.ware) goods[i.id] = Math.max(goods[i.id] ?? 0, i.qty);
    const want = (a: AgentState, bids = 0, own = 0, share = 1) => {
      const needs: Record<string, number> = {};
      const cap: Record<string, number> = {};
      for (const id in goods) a.bag[id] ??= goods[id];
      wareWants(a, needs, cap, (mat) => MAT[mat].baseValue * share, () => bids, () => own);
      return { needs, cap };
    };
    const c = want(someone(g, 'crafter'));
    expect(c.needs).toEqual({ ware_flask: 4, ware_crock: 4, ware_crucible: 4, ware_flask_glazed: 4, ware_crucible_blue: 4, ware_crock_stone: 4, ...goods });
    for (const id of WARE_IDS) expect(c.cap[id], id).toBeCloseTo(1.15 * MAT[id].baseValue, 9);
    // what it makes sells for a fifth of its worth: they pay nine tenths of the two more it wins
    expect(want(someone(g, 'crafter'), 0, 0, 0.2).cap.ware_flask).toBeCloseTo(0.9 * 2 * 0.2 * MAT.pot_heal_1.baseValue, 9);
    expect(want(someone(g, 'hunter')).needs.ware_flask).toBe(2);
    expect(want(someone(g, 'grinder')).needs).toEqual({});
    expect(want(someone(g, 'merchant', 4)).needs).toEqual({});
    expect(want(someone(g, 'crafter', 1)).needs).toEqual({ ware_flask: 4, herb_dawnpetal: 8 });
    expect(want(someone(g, 'crafter'), 24).needs).toEqual({});
    expect(want(someone(g, 'crafter'), 23).needs.ware_flask).toBe(4);
    expect(want(someone(g, 'crafter'), 0, 4).needs).toEqual({});
    // nothing to put in it: no bid
    const bare = someone(g, 'crafter');
    bare.bag.herb_dawnpetal = 7;
    expect(want(bare).needs.ware_flask).toBeUndefined();
    // what is in the bag is kept, not sold, whatever stands on the book and whatever else they carry
    const a = someone(g, 'crafter');
    Object.assign(a.bag, { ware_flask: 3, herb_dawnpetal: 0 });
    expect(want(a, 24).needs).toEqual({ ware_flask: 3, herb_dawnpetal: 8 });
    expect(want(a, 0, 4).needs).toEqual({ ware_flask: 3, herb_dawnpetal: 8 });
  });

  it('fighters buy the fish of their level and, young and worn, the wrap', () => {
    const g = new Game(newGame('Fighters'));
    const a = g.s.agents[0];
    const want = (cl: number, gold = 1000) => {
      const needs: Record<string, number> = {};
      a.gold = gold;
      aimWants(a, cl, needs);
      return needs;
    };
    a.gear = {};
    expect(want(7)).toEqual({});
    expect(want(8)).toEqual({ food_perch: 3 });
    expect(want(18)).toEqual({ food_perch: 3, food_bream: 3 });
    expect(want(33)).toEqual({ food_bream: 3 });
    expect(want(34)).toEqual({});
    expect(want(18, 120)).toEqual({});
    a.gear = { weapon: { ...makeItem(new RNG(1), 'sword', 1, 5, 0), dur: 1 } };
    expect(want(8).kit_mend_0).toBe(1);
    expect(want(15).kit_mend_0).toBeUndefined();
    expect(want(8, 150).kit_mend_0).toBeUndefined();
  });

  it('20 of each ware at worth on a warm realm: most sold in a day and used; nobody over the cap; none lost', () => {
    const { g, rows, sold, count } = market(3101, 24);
    const table = WARE_IDS.map((id) => ({ id, sold24: sold[id], ...count(id), price: +avgPrice(g.s.market, id, g.now, 24 * HOUR).toFixed(1) }));
    console.log('wares', JSON.stringify(table), 'bids', seen.bids, 'maxStanding', seen.maxStanding);
    console.log('rows', JSON.stringify(Object.fromEntries(Object.entries(rows).filter(([id]) => /flask|_cru|crock|perch|bream|wood_kit_wrap|pitchtaper|cure_bark|hone_burl|brew_heal_[12]$|^smelt_1$|cook_rootmash/.test(id)))));
    expect(seen.bids).toBeGreaterThan(0);
    expect(seen.overCap).toEqual([]);
    expect(seen.maxStanding).toBeLessThanOrEqual(28);
    for (const t of table) {
      expect(t.bags + t.used + t.book + t.vendor + t.gone, `${t.id} conserved over a day`).toBe(LISTED);
      expect(bookDepth(g.s.market, t.id, 'buy'), t.id).toBeLessThanOrEqual(28);
    }
    for (const id of WARE_IDS) {
      expect(sold[id], `${id} sold in 24 h`).toBeGreaterThanOrEqual(0.6 * LISTED);
      expect(count(id).used, `${id} used`).toBeGreaterThanOrEqual(sold[id] / 2);
    }
    expect(seen.overCap).toEqual([]);
  });

  it('the same seed, the same realm', () => {
    const run = () => {
      const g = new Game(newGame('Twin', 77), 77);
      g.sim.catchUp(6 * HOUR);
      placeOrder(g.s.market, g.settlement, g.now, refOf(g), 'sell', 'ware_flask', 7, 20);
      g.sim.catchUp(6 * HOUR);
      return JSON.stringify([g.s.agents.map((a) => [a.id, a.gold, a.bag, a.xp]), g.s.market.orders.map((o) => [o.owner, o.side, o.mat, o.price, o.qty])]);
    };
    expect(run()).toBe(run());
  });

  it('a quarter take aims; minnow and pine still trade', () => {
    const g = new Game(newGame('Anglers', 5), 5);
    g.sim.catchUp(54 * HOUR, { maxSeconds: 54 * HOUR });
    const agents = g.s.agents;
    const takers = agents.filter((a) => Object.values(NODE_DEF).some((def) => agentAim(a, def).yields !== def.yields));
    const trades = (id: string) => (g.s.market.history[id] ?? []).filter((t) => g.now - t.t < 24 * HOUR).reduce((s, t) => s + t.q, 0);
    const held = (id: string) => agents.reduce((s, a) => s + (a.bag[id] ?? 0), 0);
    const price = (id: string) => +avgPrice(g.s.market, id, g.now, 24 * HOUR).toFixed(1);
    console.log('takers', takers.length, 'of', agents.length);
    console.log('goods [id,worth,price,traded24h,held,asked]', JSON.stringify(['log_pine', 'fish_minnow', ...AIM_IDS, 'pot_heal_1', 'pot_heal_2', 'bait_rootmash', 'bar_copper'].map((id) => [id, MAT[id].baseValue, price(id), trades(id), held(id), bookDepth(g.s.market, id, 'sell')])));
    expect(takers.length).toBeGreaterThan(0);
    expect(takers.length).toBeLessThanOrEqual(agents.length * 0.33);
    expect(trades('log_pine')).toBeGreaterThan(0);
    expect(trades('fish_minnow')).toBeGreaterThan(0);
  });

  it('nothing of Kilncraft or the aims is among what a larger realm does not have', () => {
    const cfg = harnessRealm();
    const g = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
    startFolk(g, 60);
    const absent = absentGoods(g)!;
    expect(absent.size).toBeGreaterThan(0);
    expect(LATE_IDS.filter((id) => absent.has(id))).toEqual([]);
  });
});
