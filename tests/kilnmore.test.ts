import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MORE_IDS, NODE_AIMS } from '../src/data/aims';
import { CROP } from '../src/data/crops';
import { MAT, NODE_DEF } from '../src/data/items';
import { HEAD_START_MOST, SEEDPOT_CROPS, SEEDPOT_HEAD, WARE } from '../src/data/kiln';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { refOf } from '../src/game/actor';
import { agentAim, aimOf, aimsAt, blueWater, gearAim, setAim } from '../src/game/aims';
import { growth, plant, plantAll, potHead, sownAt } from '../src/game/farming';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { clayCut } from '../src/game/kiln';
import { aimBids, moreWants, wareFirst, wareReady } from '../src/game/kilnfolk';
import { placeOrder } from '../src/game/market';
import { act } from '../src/game/ops';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import type { GatherNode } from '../src/game/world';
import { fieldHtml } from '../src/ui/field';
import { aimChipsHtml } from '../src/ui/ui';

// Kilncraft's second helping (docs/design/skills-next.md §6): the sinker and its two fish, the seedpot, the two crocks.

const SEED = 1122;
const game = () => {
  const g = new Game(newGame('Angler', SEED), SEED);
  g.p.inv.fill(null);
  return g;
};
const shoal = (g: Game, blue: boolean): GatherNode => g.world.nodes.find((n) => n.def.id === 'fish_minnow' && blueWater(g.world, n) === blue)!;
const agent = (over: Partial<Record<keyof AgentState, unknown>>) => ({ id: 'a1', xp: {}, beliefs: {}, bag: {}, gold: 1000, personality: 'gatherer', gear: {}, ...over }) as unknown as AgentState;

describe('the sinker', () => {
  it('eel and barbel want one in the bags; without it the plain catch', () => {
    const g = game();
    g.p.xp.fishing = xpForLevel(24);
    expect(setAim(g, 'fish_minnow', 'fish_eel')).toBe('ok');
    expect(aimOf(g.p, NODE_DEF.fish_minnow).yields).toBe('fish_minnow');
    addMat(g.p.inv, 'ware_sinker', 1);
    expect(aimOf(g.p, NODE_DEF.fish_minnow)).toEqual({ yields: 'fish_eel', level: 11, xp: 21, time: 3.5, gear: 'ware_sinker' });
    g.p.xp.fishing = xpForLevel(11) - 1;
    expect(aimOf(g.p, NODE_DEF.fish_minnow).yields).toBe('fish_minnow');
  });

  it('where the bank is blue, a shoal has the slow fish of the Trout Run too; at home there is one', () => {
    const g = game();
    for (const n of g.world.nodes) {
      const cut = clayCut(g.world, n);
      if (cut) expect(cut.clay === 'clay_blue', `${n.x},${n.y}`).toBe(blueWater(g.world, n));
    }
    expect(shoal(g, true)).toBeTruthy();
    expect(aimsAt('fish_minnow').map((a) => a.id)).toEqual(['fish_perch', 'fish_eel']);
    expect(aimsAt('fish_minnow', true).map((a) => a.id)).toEqual(['fish_perch', 'fish_eel', 'fish_bream', 'fish_barbel']);
    expect(aimsAt('fish_trout').map((a) => a.id)).toEqual(['fish_bream', 'fish_barbel']);
    expect(aimsAt('tree_pine', true)).toEqual(aimsAt('tree_pine'));
    g.p.xp.fishing = xpForLevel(24);
    addMat(g.p.inv, 'ware_sinker', 1);
    expect(setAim(g, 'fish_minnow', 'fish_barbel')).toBe('ok');
    expect(aimOf(g.p, NODE_DEF.fish_minnow, true).yields).toBe('fish_barbel');
    expect(aimOf(g.p, NODE_DEF.fish_minnow, false).yields).toBe('fish_minnow');
    // kept in a save, and only where it can be taken
    g.p.aims!.tree_pine = 'fish_barbel';
    expect(migrate(JSON.parse(JSON.stringify(g.s))).player.aims).toEqual({ fish_minnow: 'fish_barbel' });
  });

  it('at the water: about one catch in ten keeps a sinker, and the last one gone the line comes up with minnows', () => {
    const g = game();
    g.p.xp.fishing = xpForLevel(11);
    const node = shoal(g, false);
    const [x, y] = g.world.approachTile(node.x, node.y, node.x, node.y + 1)!;
    addMat(g.p.inv, 'ware_sinker', 6);
    setAim(g, 'fish_minnow', 'fish_eel');
    let said = '';
    g.on('toast', (t: unknown) => (said += JSON.stringify(t)));
    const eels = () => countMat(g.p.inv, 'fish_eel');
    let minnow = 0;
    for (let i = 0; i < 30_000 && !minnow; i++) {
      [g.p.x, g.p.y, g.p.hp] = [x + 0.5, y + 0.5, g.stats.maxHp];
      node.charges = 9;
      if (g.action?.type !== 'gather') g.action = { type: 'gather', node, timer: 0 };
      g.update(0.1);
      minnow = countMat(g.p.inv, 'fish_minnow');
    }
    expect(countMat(g.p.inv, 'ware_sinker')).toBe(0);
    expect(minnow).toBeGreaterThan(0);
    expect(eels()).toBeGreaterThan(15);
    expect(eels()).toBeLessThan(200);
    expect(said).toContain('That was your last Clay Sinker');
  }, 60_000);

  it('the chips: what wants a sinker says so, or how many are left; what is far off is not shown yet', () => {
    const g = game();
    const at = (n: GatherNode) => ((g.action = { type: 'gather', node: n, timer: 0 }), aimChipsHtml(g));
    expect(at(shoal(g, false))).toContain('Raw Bank Eel <span class="fs-xs">Lv 11</span>');
    expect(at(shoal(g, true))).not.toContain('Barbel');
    g.p.xp.fishing = xpForLevel(24);
    expect(at(shoal(g, true))).toMatch(/data-aim="fish_barbel" disabled>Raw Whiskered Barbel <span class="fs-xs">wants a Clay Sinker</);
    addMat(g.p.inv, 'ware_sinker', 3);
    expect(at(shoal(g, true))).toMatch(/data-aim="fish_barbel">Raw Whiskered Barbel <span class="fs-xs">.* 3</);
    expect(at(shoal(g, false))).not.toContain('Barbel');
  });

  it('adventurers: who holds one goes after what pays best with it; who would gain by one bids for a few', () => {
    const minnow = NODE_DEF.fish_minnow;
    const trout = NODE_DEF.fish_trout;
    const a = agent({ xp: { fishing: xpForLevel(14) }, bag: { ware_sinker: 2 } });
    expect(agentAim(a, minnow).yields).toBe('fish_eel');
    expect(agentAim(a, minnow, true).yields).toBe('fish_minnow');
    expect(gearAim(a, minnow, true)?.id).toBe('fish_eel');
    expect(gearAim(a, NODE_DEF.tree_pine, true)).toBeUndefined();
    // eels nobody pays for: back to minnows, and no bid
    a.beliefs.fish_eel = 1;
    expect(agentAim(a, minnow).yields).toBe('fish_minnow');
    expect(gearAim(a, minnow, false)).toBeUndefined();
    const old = agent({ xp: { fishing: xpForLevel(24) } });
    expect(gearAim(old, trout, false)?.id).toBe('fish_barbel');
    expect(gearAim(old, trout, true)).toBeUndefined();

    const wants = (who: AgentState, bids = 0, own = 0, crop?: string, cl = 0) => {
      const needs: Record<string, number> = {};
      const cap: Record<string, number> = {};
      moreWants(who, cl, trout, crop, needs, cap, (m) => MAT[m].baseValue, () => bids, () => own);
      return { needs, cap };
    };
    expect(wants(old).needs).toEqual({ ware_sinker: 3 });
    expect(wants(old).cap.ware_sinker).toBeCloseTo(1.15 * MAT.ware_sinker.baseValue, 9);
    expect(wants(old, 24).needs).toEqual({});
    expect(wants(old, 0, 3).needs).toEqual({});
    expect(wants(old, 0, 0, 'crop_moonbarley').needs).toEqual({ ware_sinker: 3, ware_seedpot: 2 });
    // what they hold is kept, whatever stands on the book
    old.bag.ware_seedpot = 1;
    expect(wants(old, 24, 0, 'crop_moonbarley').needs).toEqual({ ware_seedpot: 1 });
    // the dishes, by level and purse
    const f = agent({ xp: {}, gold: 1000 });
    expect(Object.keys(wants(f, 0, 0, undefined, 11).needs)).toEqual([]);
    expect(Object.keys(wants(f, 0, 0, undefined, 12).needs)).toEqual(['food_eelcrock']);
    expect(Object.keys(wants(f, 0, 0, undefined, 25).needs)).toEqual(['food_eelcrock', 'food_barbel', 'food_breamcrock']);
    expect(wants(f, 0, 0, undefined, 25).cap.food_barbel).toBeCloseTo(1.15 * MAT.food_barbel.baseValue, 9);
  });

  it('cooks bid for a few of the fish that want one, and stop while forty are bid for', () => {
    const a = agent({ xp: { cooking: xpForLevel(30) } });
    const bids = (n: number) => {
      const needs: Record<string, number> = {};
      aimBids(a, needs, {}, false, (m) => MAT[m].baseValue, () => n);
      return needs;
    };
    expect(bids(0)).toMatchObject({ fish_eel: 8, fish_barbel: 8 });
    expect(bids(40).fish_eel).toBeUndefined();
    expect(bids(40).fish_bream).toBeGreaterThan(0);
  });
});

describe('the seedpot', () => {
  const T0 = 1_800_000_000_000;
  const field = () => {
    const g = game();
    const f = g.world.station('field');
    [g.p.x, g.p.y] = [f.x + 0.5, f.y + 0.5];
    addMat(g.p.inv, 'seed_hearthroot', 9);
    return g;
  };
  it('a seed sown in one is a quarter grown; asked for, one a seed, and only while there are some', () => {
    const g = field();
    addMat(g.p.inv, 'ware_seedpot', 2);
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(true);
    expect(countMat(g.p.inv, 'ware_seedpot')).toBe(2);
    expect(growth(g.p.plots![0]!, T0)).toBe(0);
    g.p.plots![0] = null;
    expect(plantAll(g, 'seed_hearthroot', T0, true)).toBe(3);
    expect(countMat(g.p.inv, 'ware_seedpot')).toBe(0);
    expect(g.p.plots!.map((p) => p && growth(p, T0))).toEqual([SEEDPOT_HEAD, SEEDPOT_HEAD, 0]);
  });

  it('through the panel: the button while there are pots, and the op that takes one', () => {
    const g = field();
    expect(fieldHtml(g)).not.toContain('seedpots');
    addMat(g.p.inv, 'ware_seedpot', 3);
    expect(fieldHtml(g)).toContain('Sow in seedpots (3)');
    expect(act(g, 'plant', 0, 'seed_hearthroot', true)).toBe(true);
    expect(countMat(g.p.inv, 'ware_seedpot')).toBe(2);
    expect(act(g, 'plant', 1, 'seed_hearthroot')).toBe(true);
    expect(countMat(g.p.inv, 'ware_seedpot')).toBe(2);
  });

  it('all head starts together never pass three quarters: a pot that would gain nothing is not taken', () => {
    const g = field();
    const c = CROP.crop_hearthroot;
    expect(potHead(c, sownAt(g, c, T0), T0)).toBe(SEEDPOT_HEAD * c.grow * 1000);
    expect(potHead(c, T0 - 0.6 * c.grow * 1000, T0)).toBeCloseTo((HEAD_START_MOST - 0.6) * c.grow * 1000, 3);
    expect(potHead(c, T0 - 0.75 * c.grow * 1000, T0)).toBe(0);
  });

  it('adventurers set theirs in the commons rows: more in the harvest, pots used up', () => {
    const farm = (pots: number) => {
      const g = new Game(newGame('Rows', 9), 9);
      const a = g.s.agents[0];
      Object.assign(a, { personality: 'gatherer', bag: pots ? { ware_seedpot: pots } : {} });
      a.xp.cultivation = xpForLevel(8);
      a.task = { kind: 'farm', until: Infinity, tx: Math.floor(a.x) };
      const rt = { path: [], timer: 0 } as unknown;
      const sim = g.sim as unknown as { r: RNG; doFarm(a: AgentState, rt: unknown, dt: number): void; cropFor(a: AgentState): unknown };
      sim.r = new RNG(5);
      for (let i = 0; i < 200; i++) {
        (rt as { path: unknown[] }).path = [];
        a.task.until = Infinity;
        sim.doFarm(a, rt, 20);
      }
      return { left: a.bag.ware_seedpot ?? 0, crops: a.bag.crop_hearthroot };
    };
    const without = farm(0);
    const withPots = farm(3);
    expect(withPots.left).toBe(0);
    expect(withPots.crops).toBeGreaterThan(without.crops);
    expect(SEEDPOT_CROPS).toBe(3);
  });
});

describe('the crocks', () => {
  it('of the two rows of a hearth crock, they make the one it wins them more in; the stone crock buries bream', () => {
    const a = agent({ xp: { cooking: xpForLevel(23), alchemy: 0, smithing: 0 }, bag: { ware_crock: 1, crop_hearthroot: 9, fish_eel: 4 } });
    expect(wareReady(a)).toBe(RECIPE.cook_eelcrock);
    expect(wareFirst(a, RECIPE.cook_1)).toBe(RECIPE.cook_eel);
    a.beliefs.bait_rootmash = 21;
    expect(wareReady(a)).toBe(RECIPE.cook_crock_mash);
    a.bag = { ware_crock_stone: 1, fish_bream: 5, crop_moonbarley: 1 };
    expect(wareReady(a)).toBeUndefined();
    a.bag.crop_moonbarley = 2;
    expect(wareReady(a)).toBe(RECIPE.cook_breamcrock);
  });
});

describe('a save from the first helping', () => {
  it('keeps its fire, its shelf and its aims, and knows the new goods at their worth', () => {
    const g = game();
    g.sim.catchUp(3600);
    g.p.xp.fishing = xpForLevel(20);
    g.p.xp.kilncraft = xpForLevel(12);
    g.p.aims = { fish_minnow: 'fish_perch', tree_pine: 'log_pitch' };
    g.p.kiln = { w: 'ware_crock', at: Math.floor(g.now) - 5, h: 70, q: 3, b: [['ware_flask', Math.floor(g.now) + 100]], t: { ware_flask: 4 }, n: 6 };
    // what v0.234 wrote: not a word of the new goods
    const doc = JSON.parse(JSON.stringify(g.s, (k, v) => (MORE_IDS.includes(k) ? undefined : v)));
    for (const a of doc.agents) for (const id of MORE_IDS) expect(id in a.beliefs).toBe(false);
    doc.market.orders = doc.market.orders.filter((o: { mat: string }) => !MORE_IDS.includes(o.mat));
    const s = migrate(JSON.parse(JSON.stringify(doc)));
    expect(s.player.kiln).toEqual(doc.player.kiln);
    expect(s.player.aims).toEqual(doc.player.aims);
    expect(s.player.xp).toEqual(doc.player.xp);
    expect(s.agents.map((a) => [a.id, a.gold])).toEqual(doc.agents.map((a: AgentState) => [a.id, a.gold]));
    for (const a of s.agents) for (const id of MORE_IDS) expect(a.beliefs[id], id).toBe(MAT[id].baseValue);
    const h = new Game(s);
    h.sim.catchUp(24 * 3600);
    for (const a of h.s.agents) expect(a.gold >= 0 && [...Object.values(a.beliefs), ...Object.values(a.bag)].every((v) => Number.isFinite(v)), a.name).toBe(true);
    // and the new ware goes in the fire
    const yard = h.world.station('yard');
    [h.p.x, h.p.y] = [yard.x + 0.5, yard.y + 0.5];
    expect(act(h, 'kilnClear')).toBe('ok');
    addMat(h.p.inv, 'clay_red', WARE.ware_sinker.clay[0].qty);
    addMat(h.p.inv, 'log_pine', 12);
    expect(act(h, 'kilnSet', 'ware_sinker')).toBe('ok');
    expect(migrate(JSON.parse(JSON.stringify(h.s))).player.kiln!.w).toBe('ware_sinker');
  }, 120_000);
});

describe('the book', () => {
  it('a bid under the smallest coin is given back whole: no gold comes of it', () => {
    const g = game();
    const m = g.s.market;
    const me = refOf(g);
    const seller = g.s.agents[0];
    const all = () => g.p.gold + seller.gold + m.orders.reduce((s, o) => s + (o.side === 'buy' ? o.price * o.qty : 0), 0) + m.taxCollected;
    g.p.gold = 100;
    for (const [price, qty] of [[0.04, 100], [0.099, 50], [0.0001, 7]]) {
      const before = all();
      g.p.gold -= price * qty;
      expect(placeOrder(m, g.settlement, g.now, me, 'buy', 'log_pine', price, qty)).toBe(0);
      expect(m.orders.some((o) => o.owner === me)).toBe(false);
      expect(all()).toBeCloseTo(before, 6);
    }
    // the smallest coin itself still bids, and is filled for what was put in
    const before = all();
    g.p.gold -= 0.1 * 10;
    placeOrder(m, g.settlement, g.now, me, 'buy', 'log_pine', 0.1, 10);
    expect(m.orders.find((o) => o.owner === me)?.price).toBe(0.1);
    expect(all()).toBeCloseTo(before, 6);
    placeOrder(m, g.settlement, g.now, seller.id, 'sell', 'log_pine', 0.1, 10);
    expect(all()).toBeCloseTo(before, 6);
  });
});

it('every aim that wants gear is of a node whose plain catch wants none', () => {
  for (const a of NODE_AIMS) if (a.gear) expect(NODE_DEF[a.node].yields).not.toBe(a.id);
});
