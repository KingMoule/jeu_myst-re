// Items 2, wave 4 (docs/design/items2.md §5): the Circle's rows, unpicking, the finding tools, aims at standing nodes.
import { beforeEach, describe, expect, it } from 'vitest';
import { NODE_AIMS } from '../src/data/aims';
import { BOOK_AIMS, BOOK_RECIPES, FIND_TOOLS, findRows } from '../src/data/itembook';
import { MAT, NODE_DEF } from '../src/data/items';
import { ALL_LORES } from '../src/data/lore';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { agentAim, isChooser } from '../src/game/aims';
import { agentFinds, playerFinds } from '../src/game/bookdrops';
import { AIM_FED, bookMind, bookReady, shutHere } from '../src/game/bookfolk';
import { oddAsk } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { STACK_MAX, addMat, bagSize, countMat, isPouched } from '../src/game/inventory';
import { aimBids } from '../src/game/kilnfolk';
import { placeOrder } from '../src/game/market';
import { act } from '../src/game/ops';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { agentUnpick, spareCurios, unpickBlock, unpickCurio, unpickOf } from '../src/game/unpick';
import { circleHtml } from '../src/ui/circle';

const SEED = 5117;
let g: Game;
beforeEach(() => void (g = new Game(newGame('Wick', SEED), SEED)));
const curio = (tier: number) => ALL_LORES.map((l) => l.curio).find((id) => MAT[id].tier === tier)!;
const atCircle = () => {
  const st = g.world.station('runestone')!;
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 2.5;
};
const shelf = (...ids: string[]) => void (g.s.homestead = { at: 0, lv: { trophywall: 2 }, store: {}, ready: {}, visits: 0, shelf: ids });
const level = (skill: 'enchanting' | 'mining' | 'fishing', n: number) => void (g.p.xp[skill] = xpForLevel(n));
const maker = (n: number): AgentState => {
  const a = g.sim.agents[0];
  a.personality = 'crafter';
  a.gold = 9000;
  a.bag = {};
  a.xp.enchanting = xpForLevel(n);
  return a;
};

describe('unpicking a curio', () => {
  it('gives by the tier, at the level of it', () => {
    expect([1, 2, 3, 4].map((t) => unpickOf(curio(t)))).toEqual([
      { level: 8, gives: { mote_faint: 3 }, xp: 40 },
      { level: 18, gives: { mote_bright: 2 }, xp: 90 },
      { level: 28, gives: { mote_bright: 4 }, xp: 180 },
      { level: 45, gives: { mote_radiant: 1, mote_bright: 2 }, xp: 380 },
    ]);
    expect(unpickOf('hide')).toBeUndefined();
  });
  it('never takes one whose like is not on the shelf', () => {
    atCircle();
    level('enchanting', 50);
    const id = curio(1);
    addMat(g.p.inv, id, 2);
    expect(spareCurios(g)).toEqual([]);
    expect(unpickCurio(g, id)).toBe(false);
    shelf(curio(2));
    expect(unpickCurio(g, id)).toBe(false);
    expect(countMat(g.p.inv, id)).toBe(2);
    shelf(id);
    expect(spareCurios(g)).toEqual([id]);
    const xp = g.p.xp.enchanting;
    expect(act(g, 'unpickCurio', id)).toBeTruthy();
    expect([countMat(g.p.inv, id), countMat(g.p.inv, 'mote_faint')]).toEqual([1, 3]);
    expect(g.p.xp.enchanting).toBeGreaterThan(xp);
    expect(g.s.homestead!.shelf).toEqual([id]);
  });
  it('wants the Circle, the level and the curio', () => {
    const id = curio(3);
    shelf(id);
    expect(unpickBlock(g, id)).toMatch(/no .* to spare/);
    addMat(g.p.inv, id, 1);
    level('enchanting', 27);
    expect(unpickBlock(g, id)).toBe('Requires Enchanting 28');
    level('enchanting', 28);
    expect(unpickBlock(g, id)).toBe('');
    const m = g.world.station('market')!;
    g.p.x = m.x + 0.5;
    g.p.y = m.y + 60;
    expect(unpickCurio(g, id)).toBe(false);
    expect(countMat(g.p.inv, id)).toBe(1);
  });
  it('is an adventurer\'s business when one is on sale for less than its motes, one a visit', () => {
    const id = curio(2);
    const a = maker(20);
    const seller = g.sim.agents[1];
    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== id);
    seller.bag[id] = 0;
    placeOrder(g.s.market, g.settlement, g.now, seller.id, 'sell', id, 1, 2);
    agentUnpick(g, a);
    expect(a.bag.mote_bright).toBe(2);
    expect(a.bag[id] ?? 0).toBe(0);
    expect(a.xp.enchanting).toBeGreaterThan(xpForLevel(20));
    const b = maker(7);
    agentUnpick(g, b);
    expect(b.bag).toEqual({});
  });
  it('is not for them over 80% of what the motes fetch', () => {
    const id = curio(2);
    const a = maker(20);
    g.s.market.orders = g.s.market.orders.filter((o) => MAT[o.mat] && !ALL_LORES.some((l) => l.curio === o.mat));
    placeOrder(g.s.market, g.settlement, g.now, g.sim.agents[1].id, 'sell', id, 2000, 1);
    agentUnpick(g, a);
    expect(a.gold).toBe(9000);
    expect(a.bag).toEqual({});
  });
});

describe('the Circle as a bench', () => {
  it('presses motes in the queue every bench has, and shows both lists', () => {
    atCircle();
    level('enchanting', 20);
    addMat(g.p.inv, 'mote_faint', 6);
    const id = curio(1);
    shelf(id);
    addMat(g.p.inv, id, 1);
    const html = circleHtml(g, 20);
    expect(html).toContain('data-c="ench_condense_bright"');
    expect(html).toContain(`data-up="${id}"`);
    g.craftStart('ench_condense_bright', 2);
    for (let i = 0; i < 60; i++) g.update(0.1);
    expect(countMat(g.p.inv, 'mote_bright')).toBe(2);
    expect(countMat(g.p.inv, 'mote_faint')).toBe(0);
  });
  it('is no bench anywhere else', () => {
    level('enchanting', 20);
    addMat(g.p.inv, 'mote_faint', 3);
    const m = g.world.station('forge')!;
    g.p.x = m.x + 0.5;
    g.p.y = m.y + 2.5;
    g.craftStart('ench_condense_bright', 1);
    for (let i = 0; i < 40; i++) g.update(0.1);
    expect(countMat(g.p.inv, 'mote_bright')).toBe(0);
  });
  it('is one for an adventurer who holds the motes', () => {
    const a = maker(20);
    a.bag = { mote_faint: 3 };
    a.beliefs = { ...a.beliefs, mote_faint: 0.5 * MAT.mote_faint.baseValue, mote_bright: 1.1 * MAT.mote_bright.baseValue };
    expect(bookReady(a)?.id).not.toBe('ench_condense_bright');
    // (only while the pressed one is dear)
    a.beliefs.mote_bright = 1.3 * MAT.mote_bright.baseValue;
    expect(bookReady(a)?.id).toBe('ench_condense_bright');
    // (a radiant one never: the players' row)
    a.xp.enchanting = xpForLevel(40);
    a.bag = { mote_bright: 4 };
    a.beliefs.mote_radiant = 3 * MAT.mote_radiant.baseValue;
    expect(bookReady(a)).toBeUndefined();
    expect(g.world.station(RECIPE.ench_condense_bright.station)).toBeTruthy();
  });
});

describe('the makers\' choice', () => {
  // (the choice was once the greatest of weight times a die: whatever took a light one of thirty rows never sold)
  it('comes round to every row that pays, and most to those near their skill', () => {
    const a = maker(52);
    for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(52);
    const worth = (id: string) => MAT[id].baseValue;
    const n: Record<string, number> = {};
    for (let t = 0; t < 6000; t++) {
      const r = bookMind(a, t * 7200, false, true, worth);
      if (r) n[r.id] = (n[r.id] ?? 0) + 1;
    }
    const shut = shutHere(false);
    const pays = BOOK_RECIPES.filter((r) => r.level >= 40 && r.level <= 52 && !AIM_FED.includes(r) && !r.inputs.some((i) => shut.has(i.id)))
      .filter((r) => r.outGear || r.inputs.reduce((s, i) => s + worth(i.id) * i.qty, 0) <= 0.8 * worth(r.outMat!.id) * r.outMat!.qty);
    expect(pays.length).toBeGreaterThan(20);
    expect(pays.filter((r) => !(n[r.id] > 10)).map((r) => r.id)).toEqual([]);
    expect(n.pat_windbow ?? 0).toBeLessThan(n.pat_mawaxe / 5);
  });
});

describe('the finding tools', () => {
  const WATER = Object.keys(NODE_DEF).find((n) => NODE_DEF[n].skill === 'fishing' && findRows(n).some((r) => r.chance < 0.2))!;
  const ROCK = Object.keys(NODE_DEF).find((n) => NODE_DEF[n].skill === 'mining' && findRows(n).some((r) => r.chance < 0.2))!;
  /** Finds in `n` harvests, the misses not counted (so that the odds alone show), and tools worn out. */
  const run = (at: string, tool: string | undefined, n: number) => {
    let found = 0;
    let worn = 0;
    g.s.time = 1000;
    const row = findRows(at)[0];
    for (let i = 0; i < n; i++) {
      g.s.time += 1;
      if (g.p.dry) delete g.p.dry[row.id];
      g.p.inv.fill(null);
      if (tool) addMat(g.p.inv, tool, 1);
      playerFinds(g, at, 1, 5, 5);
      if (countMat(g.p.inv, row.id)) {
        found++;
        if (tool && !countMat(g.p.inv, tool)) worn++;
      }
    }
    return { found, worn };
  };
  it('double what turns up where they are for, wear out one find in twenty, and do nothing elsewhere', () => {
    level('mining', 60);
    level('fishing', 60);
    const [fly] = FIND_TOOLS.water;
    const [glass] = FIND_TOOLS.rock;
    const bare = run(WATER, undefined, 20000);
    const with1 = run(WATER, fly, 20000);
    expect(with1.found / bare.found).toBeGreaterThan(1.6);
    expect(with1.found / bare.found).toBeLessThan(2.4);
    expect(with1.worn / with1.found).toBeGreaterThan(0.01);
    expect(with1.worn / with1.found).toBeLessThan(0.1);
    const stone = run(ROCK, glass, 20000);
    expect(stone.found / run(ROCK, undefined, 20000).found).toBeGreaterThan(1.6);
    expect(run(ROCK, fly, 20000).found / run(ROCK, undefined, 20000).found).toBe(1);
  });
  it('do the same for an adventurer, and are used up', () => {
    const a = maker(10);
    const [row] = findRows(ROCK);
    for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(60);
    agentFinds(g, a, ROCK, 100 / row.agents, 1);
    const bare = a.bag[row.id];
    a.bag = { [FIND_TOOLS.rock[0]]: 1 };
    agentFinds(g, a, ROCK, 100 / row.agents, 1);
    expect(a.bag[row.id] / bare).toBeGreaterThan(1.95);
    expect(a.bag[FIND_TOOLS.rock[0]]).toBeUndefined();
  });
});

describe('steady goods at the nodes that stand', () => {
  const steady = BOOK_AIMS.filter((x) => MAT[x.id].tier <= 4 && NODE_DEF[x.node]);
  it('are twelve aims, each worth 5 to 12% more a minute and the same xp within 5%', () => {
    expect(steady.length).toBe(12);
    for (const x of steady) {
      expect(NODE_AIMS.some((n) => n.id === x.id)).toBe(true);
      const d = NODE_DEF[x.node];
      const worth = MAT[x.id].baseValue / x.time / (MAT[d.yields].baseValue / d.time);
      const xp = x.xp / x.time / (d.xp / d.time);
      expect([x.id, worth > 1.03 && worth < 1.14, xp > 0.93 && xp < 1.07]).toEqual([x.id, true, true]);
    }
  });
  it('are taken by an adventurer from two levels above, when they pay', () => {
    for (const x of steady) {
      const def = NODE_DEF[x.node];
      const a = g.sim.agents.find((b) => isChooser(b.id))!;
      a.bag = {};
      a.beliefs = { [x.id]: 60 * MAT[x.id].baseValue, [def.yields]: MAT[def.yields].baseValue };
      a.xp[def.skill] = xpForLevel(x.level + 1);
      expect([x.id, agentAim(a, def).yields === x.id]).toEqual([x.id, false]);
      a.xp[def.skill] = xpForLevel(x.level + 2);
      expect([x.id, agentAim(a, def).yields]).toEqual([x.id, x.id]);
      // (not with a load of it nobody bought)
      a.bag = { [x.id]: 700 };
      expect([x.id, agentAim(a, def).yields === x.id]).toEqual([x.id, false]);
    }
  });
  it('are bid for by who can work them', () => {
    const fed = new Set(AIM_FED.flatMap((r) => r.inputs.map((i) => i.id)));
    const unused = steady.filter((x) => !fed.has(x.id)).map((x) => x.id);
    expect(unused).toEqual([]);
    const a = maker(1);
    for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(60);
    const needs: Record<string, number> = {};
    aimBids(a, needs, {}, true, (id) => MAT[id].baseValue, () => 0);
    expect(steady.filter((x) => !(needs[x.id] > 0)).map((x) => x.id)).toEqual([]);
  });
  it('are asked for by the load', () => {
    const plain = new Set(steady.map((x) => x.id));
    let seen = 0;
    for (let id = 1; id < 4000; id++) {
      const c = oddAsk(g.s, id, 0);
      if (!c || !plain.has(c.mat!)) continue;
      seen++;
      expect(c.qty).toBeGreaterThanOrEqual(6);
      expect(c.qty).toBeLessThanOrEqual(12);
    }
    expect(seen).toBeGreaterThan(0);
  });
});

it('a curio goes in the pouch, and takes no room', () => {
  for (let i = 0; i < bagSize(g.p.inv); i++) g.p.inv[i] = { kind: 'mat', id: 'ore_copper', qty: STACK_MAX };
  const id = curio(1);
  expect(addMat(g.p.inv, id, 2)).toBe(0);
  expect(isPouched(g.p.inv[g.p.inv.length - 1])).toBe(true);
  shelf(id);
  atCircle();
  level('enchanting', 8);
  // (the motes are no curio: they want room)
  expect(unpickCurio(g, id)).toBe(false);
  g.p.inv[0] = null;
  expect(unpickCurio(g, id)).toBe(true);
  expect([countMat(g.p.inv, id), countMat(g.p.inv, 'mote_faint')]).toEqual([1, 3]);
});

it('goes through a save', () => {
  addMat(g.p.inv, 'charm_motelamp', 2);
  addMat(g.p.inv, 'ore_ochre', 5);
  const h = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
  expect([countMat(h.p.inv, 'charm_motelamp'), countMat(h.p.inv, 'ore_ochre')]).toEqual([2, 5]);
});
