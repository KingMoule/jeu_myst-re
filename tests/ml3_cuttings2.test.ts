import { describe, expect, it } from 'vitest';
import { LATE_IDS } from '../src/data/aims';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame, saveJson } from '../src/game/save';
import { MAT, MATERIALS, UNDERCROFT_MATS } from '../src/data/items';
import { CUTTING_DEPTH } from '../src/data/crops';
import { UNDERCROFT_CAP, agentCuttings, agentRunSeed, cuttingWants, raiseCutting, tonicGlut } from '../src/game/cuttings';
import { agentDelve } from '../src/game/dungeon';
import { marketBuy } from '../src/game/playerops';
import { UNDERCROFT_RECIPES } from '../src/data/recipes';
import { countMat } from '../src/game/inventory';
import { bestAsk, placeOrder } from '../src/game/market';
import { vendorFloor } from '../src/game/sim';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';
import { RNG } from '../src/core/rng';

/** ML3 slice 2: adventurers find, raise, brew and trade the Undercroft goods (docs/design/ml3-cuttings2.md). */
const SEED = 2212;
const IDS = UNDERCROFT_MATS.map((m) => m.id);

/** A realm with one strong online hunter, whose bag is empty. */
function realm() {
  const g = new Game(newGame('Tester', SEED), SEED);
  const a = g.s.agents[0];
  Object.assign(a, { online: true, personality: 'hunter', bag: {}, gold: 5000, deepest: 10 });
  a.xp.combat = xpForLevel(60);
  a.hp = g.sim.stats(a).maxHp;
  return { g, a };
}
/** Delve until a run brings a cutting back (the clock moves on between runs: it seeds the roll). */
function delveForCutting(g: Game, a: Game['s']['agents'][number]) {
  for (let i = 0; i < 300; i++) {
    g.s.time += 60;
    const seed = agentRunSeed(g, a);
    const res = agentDelve(g, a, new RNG(i + 1));
    expect(res.cuttings).toEqual(agentCuttings(seed, res.start, res.died ? res.depth - 1 : res.depth));
    if (res.cuttings!.length && !res.died) return res;
  }
  throw new Error('no cutting in 300 runs');
}

describe('ML3 slice 2: from the Stair to the player', () => {
  it('a delver finds a cutting, says so, lists it on the post, and the player buys it there', () => {
    const { g, a } = realm();
    const res = delveForCutting(g, a);
    const id = res.cuttings![0];
    expect(res.depth).toBeGreaterThanOrEqual(CUTTING_DEPTH);
    expect(a.bag[id]).toBeGreaterThan(0);
    expect(g.chat.some((c) => c.from === a.name && c.text.includes(MAT[id].name))).toBe(true);
    // a hunter raises nothing: the cutting is surplus, and goes up at about what they think it is worth
    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== id);
    (g.sim as unknown as { tradeAtPost(x: typeof a): void }).tradeAtPost(a);
    const ask = bestAsk(g.s.market, id)!;
    expect(ask.owner).toBe(a.id);
    expect(a.bag[id] ?? 0).toBe(0);
    expect(ask.price).toBeGreaterThan(MAT[id].baseValue * 0.5);
    expect(ask.price).toBeLessThan(MAT[id].baseValue * 2);
    g.p.gold = 5000;
    const gold = a.gold;
    marketBuy(g, id, ask.price, 1);
    expect(countMat(g.p.inv, id) + (g.s.market.mailbox.mats[id] ?? 0)).toBe(1);
    expect(a.gold).toBeGreaterThan(gold);
  });
});

describe('ML3 slice 2: older saves', () => {
  it('a save whose belief rows were written before these goods existed keeps every belief and gains the new ones', () => {
    const g = new Game(newGame('Elder', SEED), SEED);
    g.sim.catchUp(3600);
    // as v0.210.0 wrote it: the shorter material list, and rows no longer than it
    const raw = JSON.parse(saveJson(g.s));
    // (Kilncraft's goods came after them: that build knew neither)
    const late = [...IDS, ...LATE_IDS];
    const n = MATERIALS.length - late.length;
    expect(raw.matKeys.slice(n)).toEqual(late);
    raw.matKeys.length = n;
    for (const a of raw.agents) a.beliefs.length = n;
    for (const s of raw.history.snaps) if (s.prices.length > n) s.prices.length = n;
    const rows = raw.agents.map((a: { beliefs: number[] }) => a.beliefs.slice());
    const keys: string[] = raw.matKeys.slice();
    const s = migrate(raw);
    s.agents.forEach((a, i) => {
      keys.forEach((k, j) => expect(a.beliefs[k]).toBe(rows[i][j]));
      for (const id of late) expect(a.beliefs[id]).toBe(MAT[id].baseValue);
    });
    // it plays on, and saves and loads with the longer list
    const back = new Game(s, SEED);
    back.sim.catchUp(3600);
    const again = importSave(exportSave(back.s));
    for (const a of again.agents) for (const m of MATERIALS) expect(a.beliefs[m.id]).toBeGreaterThan(0);
  });
});

describe('ML3 slice 2: the rest of the loop', () => {
  it('a party deals the cuttings found round its members, leader first', () => {
    const { g, a } = realm();
    const b = g.s.agents[1];
    Object.assign(b, { online: true, bag: {}, deepest: 10 });
    b.xp.combat = xpForLevel(60);
    const party = [a, b];
    // three cuttings between two: round the table once, and the odd one back to the leader
    let found: string[] = [];
    for (let i = 0; i < 300 && found.length !== 3; i++) {
      g.s.time += 60;
      for (const m of party) m.bag = {};
      const res = agentDelve(g, a, new RNG(i + 1), [b]);
      expect(res.party).toEqual([a.id, b.id]);
      found = res.cuttings!;
    }
    expect(found).toHaveLength(3);
    const held = (m: typeof a) => IDS.flatMap((id) => Array<string>(m.bag[id] ?? 0).fill(id)).sort();
    expect(held(a)).toEqual([found[0], found[2]].sort());
    expect(held(b)).toEqual([found[1]]);
  });

  it('a seasoned grower raises a held cutting into its crop; a hunter, or a grower under its level, does not', () => {
    const { g, a } = realm();
    a.xp.cultivation = xpForLevel(25);
    a.bag = { seed_undercap: 1 };
    // a hunter raises nothing, however long they are at it
    expect(raiseCutting(g, a, 1e6)).toBeNull();
    expect(a.bag).toEqual({ seed_undercap: 1 });
    a.personality = 'gatherer';
    a.xp.cultivation = xpForLevel(24);
    expect(raiseCutting(g, a, 1e6)).toBeNull();
    expect(a.bag).toEqual({ seed_undercap: 1 });
    // at its level the undercap comes up; the gloomroot (Cultivation 40) waits
    a.xp.cultivation = xpForLevel(25);
    a.bag.seed_gloomroot = 1;
    const xp = a.xp.cultivation;
    expect(raiseCutting(g, a, 1e6)).toBe('crop_undercap');
    expect(a.bag.seed_undercap ?? 0).toBe(0);
    expect(a.bag.crop_undercap).toBeGreaterThanOrEqual(2);
    expect(a.bag.crop_undercap).toBeLessThanOrEqual(4);
    expect(a.bag.seed_gloomroot).toBe(1);
    expect(a.xp.cultivation).toBeGreaterThan(xp);
  });

  it('a deep run uses up one packed tonic and stew; a shallow run leaves them in the bag', () => {
    const { g, a } = realm();
    a.bag = { pot_undercap: 2, food_lanternstew: 2 };
    agentDelve(g, a, new RNG(1));
    expect(a.bag.pot_undercap).toBe(1);
    expect(a.bag.food_lanternstew).toBe(1);
    a.deepest = 0;
    a.xp.combat = xpForLevel(10);
    agentDelve(g, a, new RNG(2));
    expect(a.bag.pot_undercap).toBe(1);
    expect(a.bag.food_lanternstew).toBe(1);
  });

  it('a grower with several cuttings under the cloth raises them all', () => {
    const { g, a } = realm();
    a.personality = 'gatherer';
    a.xp.cultivation = xpForLevel(40);
    a.bag = { seed_undercap: 3 };
    expect(raiseCutting(g, a, 1e6)).toBe('crop_undercap');
    expect(a.bag.seed_undercap ?? 0).toBe(0);
    expect(a.bag.crop_undercap).toBeGreaterThanOrEqual(6);
    expect(a.bag.crop_undercap).toBeLessThanOrEqual(12);
  });

  it('a deep delver keeps the tonic and the stew for the Stair; anyone else uses them on a hunt', () => {
    const { g, a } = realm();
    const sim = g.sim as unknown as { agentDrinkTonic(x: typeof a, use: 'fight', chance: number): boolean; agentEat(x: typeof a): boolean };
    a.bag = { pot_undercap: 1, food_lanternstew: 1, food_glow: 1 };
    expect(sim.agentDrinkTonic(a, 'fight', 1)).toBe(false);
    expect(a.bag.pot_undercap).toBe(1);
    // the other food goes first; the stew is still there for when nothing else is
    expect(sim.agentEat(a)).toBe(true);
    expect(a.bag).toEqual({ pot_undercap: 1, food_lanternstew: 1 });
    expect(sim.agentEat(a)).toBe(true);
    expect(a.bag).toEqual({ pot_undercap: 1 });
    // one who has not been that deep drinks it like any other
    a.deepest = CUTTING_DEPTH - 1;
    expect(sim.agentDrinkTonic(a, 'fight', 1)).toBe(true);
    expect(a.bag).toEqual({});
  });

  it('brewers leave the tonic alone while it sells and is bid for well under its worth', () => {
    const { g, a } = realm();
    const pick = () => (g.sim as unknown as { pickRecipe(x: typeof a): { id: string } | null }).pickRecipe(a)?.id;
    const recipe = UNDERCROFT_RECIPES.find((r) => r.outMat?.id === 'pot_undercap')!;
    Object.assign(a, { personality: 'crafter', bag: Object.fromEntries(recipe.inputs.map((i) => [i.id, i.qty])) });
    a.xp.alchemy = xpForLevel(recipe.level);
    const m = g.s.market;
    m.orders = m.orders.filter((o) => o.mat !== 'pot_undercap');
    const worth = MAT.pot_undercap.baseValue;
    const sold = (price: number) => {
      const [x, y] = g.s.agents.slice(-2);
      placeOrder(m, g.settlement, g.now, x.id, 'sell', 'pot_undercap', price, 1);
      placeOrder(m, g.settlement, g.now, y.id, 'buy', 'pot_undercap', price, 1);
    };
    sold(worth);
    expect(tonicGlut(g)).toBe(false);
    expect(pick()).toBe(recipe.id);
    g.s.time += 3 * 3600;
    sold(worth * 0.5);
    expect(tonicGlut(g)).toBe(true);
    expect(pick()).not.toBe(recipe.id);
    // a delver who bids properly for one starts the brewing again
    placeOrder(m, g.settlement, g.now, g.s.agents[5].id, 'buy', 'pot_undercap', worth, 1);
    expect(tonicGlut(g)).toBe(false);
    expect(pick()).toBe(recipe.id);
  });

  it('wants: bids on Undercroft goods never pass UNDERCROFT_CAP', () => {
    const { g } = realm();
    const [packer, grower, brewer, seller] = [
      // one in three of the deep delvers packs the tonic and the stew: take one who does
      g.s.agents.find((x) => {
        const needs: Record<string, number> = {};
        cuttingWants(g, { ...x, personality: 'hunter', gold: 5000, deepest: 12 }, needs, {});
        return needs.pot_undercap > 0;
      })!,
      ...g.s.agents.slice(-3),
    ];
    Object.assign(packer, { personality: 'hunter', deepest: 12 });
    Object.assign(grower, { personality: 'gatherer', deepest: 0 });
    grower.xp.cultivation = xpForLevel(40);
    Object.assign(brewer, { personality: 'crafter', deepest: 0 });
    brewer.xp.alchemy = xpForLevel(35);
    brewer.xp.cooking = xpForLevel(40);
    const bidOn = new Set<string>();
    for (const a of [packer, grower, brewer]) {
      Object.assign(a, { online: true, bag: {}, gold: 1e6 });
      // they think these are worth the ceiling, and the only asks on the post are dear ones
      g.s.market.orders = g.s.market.orders.filter((o) => !IDS.includes(o.mat));
      for (const id of IDS) {
        a.beliefs[id] = MAT[id].baseValue * 3;
        placeOrder(g.s.market, g.settlement, g.now, seller.id, 'sell', id, MAT[id].baseValue * 2.5, 1);
      }
      (g.sim as unknown as { tradeAtPost(x: typeof a): void }).tradeAtPost(a);
      for (const o of g.s.market.orders) {
        if (o.owner !== a.id || o.side !== 'buy' || !IDS.includes(o.mat)) continue;
        expect(o.price).toBeLessThanOrEqual(MAT[o.mat].baseValue * UNDERCROFT_CAP);
        bidOn.add(o.mat);
      }
      // nothing was bought off the dear asks
      for (const id of IDS) expect(a.bag[id] ?? 0).toBe(0);
    }
    expect([...bidOn].sort()).toEqual([...IDS].sort());
  });

  it('one offline absence of a day: the goods trade, beliefs stay finite and in bounds, no chat is said', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const before = g.chat.length;
    g.sim.catchUp(86400);
    // (on one realm in ten a good finds no buyer that day: two realms)
    const other = new Game(newGame('Tester', 1), 1);
    other.sim.catchUp(86400);
    for (const id of IDS) expect((g.s.market.history[id]?.length ?? 0) + (other.s.market.history[id]?.length ?? 0), id).toBeGreaterThan(0);
    for (const a of g.s.agents)
      for (const id of IDS) {
        expect(a.beliefs[id]).toBeGreaterThanOrEqual(vendorFloor(id) * 0.95);
        expect(a.beliefs[id]).toBeLessThanOrEqual(MAT[id].baseValue * 3);
      }
    // only the realm's own notices (kind 'system') are posted on the return: nobody talks
    expect(g.chat.slice(before).filter((c) => c.kind !== 'system' || c.from !== '')).toEqual([]);
  });
});

it('the shared realm, where nobody delves yet, wants none of the goods', () => {
  const g = { chunked: true } as unknown as Game;
  const needs: Record<string, number> = { crop_undercap: 4, plank: 2 };
  cuttingWants(g, { personality: 'hunter', gold: 5000, deepest: 12 } as AgentState, needs, {});
  expect(needs).toEqual({ plank: 2 });
});
