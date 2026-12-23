import { describe, expect, it, vi } from 'vitest';
import { NODE_AIMS } from '../src/data/aims';
import { MAT, NODE_DEF } from '../src/data/items';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { SKILLS, xpForLevel } from '../src/data/skills';
import { agentAim, agentGood, aimNode, aimOf, aimsAt, aimsMend, setAim } from '../src/game/aims';
import { AIM_ROWS, aimBids, aimRow } from '../src/game/kilnfolk';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import type { AgentState, PlayerState } from '../src/game/state';

const pine = NODE_DEF.tree_pine;
const minnow = NODE_DEF.fish_minnow;
const PLAIN = { yields: 'log_pine', level: 1, xp: 12, time: 2.6 };
const RESIN = { yields: 'resin_pine', level: 6, xp: 17, time: 3.4 };
const PITCH = { yields: 'log_pitch', level: 11, xp: 24, time: 4.0 };

/** The first test id whose hash (sim.ts `isMason`) falls on `quarter`. */
function idOn(quarter: number): string {
  for (let n = 0; ; n++) {
    const id = `bot${n}`;
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    if ((h >>> 0) % 4 === quarter) return id;
  }
}

describe('aims', () => {
  it(`aimOf: the plain catch without a choice, under the level, and for an unknown aim`, () => {
    const p = new Game(newGame('Aim')).p;
    p.xp.logging = xpForLevel(11);
    expect(aimsAt('tree_pine').map((a) => a.id)).toEqual(['resin_pine', 'log_pitch']);
    expect(aimsAt('rock_copper')).toEqual([]);
    expect(aimOf(p, pine)).toEqual(PLAIN);
    p.aims = { tree_pine: 'log_pitch' };
    expect(aimOf(p, pine)).toEqual(PITCH);
    p.xp.logging = xpForLevel(11) - 1;
    expect(aimOf(p, pine)).toEqual(PLAIN);
    p.aims = { tree_pine: 'no_such_good' };
    expect(aimOf(p, pine)).toEqual(PLAIN);
    // another node's aim is unknown here
    p.aims = { tree_pine: 'fish_perch' };
    expect(aimOf(p, pine)).toEqual(PLAIN);
  });

  it(`setAim keeps one aim a node kind, in a save too; the plain good forgets it`, () => {
    const g = new Game(newGame('Aim'));
    let told = 0;
    g.on('inv', () => told++);
    expect(setAim(g, 'no_such_node', 'resin_pine')).toBe('bad');
    expect(setAim(g, 'tree_pine', 'fish_perch')).toBe('bad');
    expect(setAim(g, 'tree_pine', 'resin_pine')).toBe('locked');
    expect(g.p.aims).toBeUndefined();
    expect(told).toBe(0);
    g.p.xp.logging = xpForLevel(11);
    g.p.xp.fishing = xpForLevel(6);
    expect(setAim(g, 'tree_pine', 'resin_pine')).toBe('ok');
    expect(setAim(g, 'tree_pine', 'log_pitch')).toBe('ok');
    expect(setAim(g, 'fish_minnow', 'fish_perch')).toBe('ok');
    expect(told).toBe(3);
    expect(g.p.aims).toEqual({ tree_pine: 'log_pitch', fish_minnow: 'fish_perch' });
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.player.aims).toEqual({ tree_pine: 'log_pitch', fish_minnow: 'fish_perch' });
    expect(setAim(g, 'tree_pine', 'log_pine')).toBe('ok');
    expect(g.p.aims).toEqual({ fish_minnow: 'fish_perch' });
    expect(aimOf(g.p, pine)).toEqual(PLAIN);
    expect(setAim(g, 'fish_minnow', minnow.yields)).toBe('ok');
    expect(g.p.aims).toBeUndefined();
    expect(told).toBe(5);
  });

  it(`aimsMend drops what this build does not know`, () => {
    const mend = (aims: unknown) => {
      const p = { aims } as unknown as PlayerState;
      aimsMend(p);
      return p;
    };
    const p = mend({ tree_pine: 'resin_pine', tree_oak: 'no_such_good', no_such_node: 'fish_perch', fish_trout: 'fish_perch' });
    expect(p.aims).toEqual({ tree_pine: 'resin_pine' });
    for (const gone of [{}, { tree_oak: 'no_such_good' }, null, 7, 'resin_pine']) expect('aims' in mend(gone), JSON.stringify(gone)).toBe(false);
  });

  it(`agentAim: ids whose hash is 0 look for what is wanted; never while the plain good is dear, nor on an errand; no dice`, () => {
    const agent = (quarter: number, level: number, beliefs: Record<string, number>) =>
      ({ id: idOn(quarter), xp: { logging: xpForLevel(level) }, beliefs }) as unknown as AgentState;
    const at = (n: number, id: string) => MAT[id].baseValue * n;
    const cheap = { log_pine: at(0.4, 'log_pine'), resin_pine: at(0.8, 'resin_pine'), log_pitch: at(1.2, 'log_pitch') };
    const dice = vi.spyOn(Math, 'random');
    expect(agentAim(agent(0, 11, cheap), pine)).toEqual(PITCH);
    expect(agentAim(agent(0, 10, cheap), pine)).toEqual(RESIN);
    expect(agentAim(agent(0, 5, cheap), pine)).toEqual(PLAIN);
    expect(agentAim(agent(1, 11, cheap), pine)).toEqual(PLAIN);
    expect(agentAim(agent(0, 11, cheap), pine, true)).toEqual(PLAIN);
    // the plain good is dear: nobody leaves it, whatever an aim would bring
    expect(agentAim(agent(0, 11, { ...cheap, log_pine: at(1.01, 'log_pine'), log_pitch: at(3, 'log_pitch') }), pine)).toEqual(PLAIN);
    // all at their worth (a young realm), and a small lead only: the plain catch
    expect(agentAim(agent(0, 11, {}), pine)).toEqual(PLAIN);
    expect(agentAim(agent(0, 11, { log_pine: at(0.5, 'log_pine'), resin_pine: at(0.55, 'resin_pine'), log_pitch: at(0.2, 'log_pitch') }), pine)).toEqual(PLAIN);
    expect(dice).not.toHaveBeenCalled();
    dice.mockRestore();
    // the good their talk names is the one they take
    expect(agentGood(agent(0, 11, cheap), 'log_pine')).toBe('log_pitch');
    expect(agentGood(agent(0, 11, cheap), 'log_pine', true)).toBe('log_pine');
    expect(agentGood(agent(0, 11, cheap), 'ore_copper')).toBe('ore_copper');
    expect(agentGood(agent(0, 11, cheap), 'crop_hearthroot')).toBe('crop_hearthroot');
    expect([aimNode('log_pitch')?.id, aimNode('log_pine')]).toEqual(['tree_pine', undefined]);
  });
});

describe('what is made of the aims\' goods', () => {
  const perch = RECIPE.cook_perch;
  const plank = RECIPE.plank_1;
  const cook = (beliefs: Record<string, number>, bag: Record<string, number> = { fish_perch: 9 }, level = 40) =>
    ({ id: 'c', xp: { cooking: xpForLevel(level), woodcraft: xpForLevel(level) }, beliefs, bag }) as unknown as AgentState;
  const paying = { fish_perch: 1, food_perch: 40, plank_pine: 1, log_pine: 1 };

  it('aimRow: in the place of a pick that pays less; never of a dear good, of gear, below the level, or without the goods', () => {
    expect([...AIM_ROWS]).toContain(perch);
    expect(aimRow(cook(paying), plank)).toBe(perch);
    expect(aimRow(cook(paying), null)).toBe(perch);
    expect(aimRow(cook(paying, {}), plank)).toBe(plank);
    expect(aimRow(cook(paying, undefined, perch.level - 1), plank)).toBe(plank);
    expect(aimRow(cook({ ...paying, plank_pine: MAT.plank_pine.baseValue * 1.01 }), plank)).toBe(plank);
    // at a loss: left alone, even with nothing else to make
    expect(aimRow(cook({ ...paying, food_perch: 0.1 }), null)).toBe(null);
    const sword = RECIPES.find((r) => r.outGear)!;
    expect(aimRow(cook(paying), sword)).toBe(sword);
    const block = RECIPES.find((r) => r.skill === 'stonewright' && r.outMat)!;
    expect(aimRow(cook({ ...paying, [block.outMat!.id]: 0.1 }), block)).toBe(block);
  });

  it('aimBids: only for the aims\' goods, at a share of what they leave; nothing at a loss, nothing for others\' stone', () => {
    const bids = (price: (m: string) => number, mason = true) => {
      const needs: Record<string, number> = {};
      const cap: Record<string, number> = {};
      aimBids({ ...cook({}), xp: Object.fromEntries(SKILLS.map((k) => [k.id, xpForLevel(60)])) } as AgentState, needs, cap, mason, price, () => 0);
      expect(Object.keys(cap).sort()).toEqual(Object.keys(needs).sort());
      return cap;
    };
    const worth = bids((m) => MAT[m].baseValue);
    expect(Object.keys(worth).every((m) => NODE_AIMS.some((x) => x.id === m))).toBe(true);
    expect(worth.fish_perch).toBeGreaterThan(0);
    expect(worth.fish_perch * perch.inputs[0].qty).toBeLessThan(MAT.food_perch.baseValue * perch.outMat!.qty);
    expect(worth.burl_oak).toBeGreaterThan(0);
    expect(bids((m) => MAT[m].baseValue, false).burl_oak).toBeUndefined();
    // at a loss, and for next to nothing (a bid under the book's tenth of a coin would make gold out of thin air)
    for (const p of [0, 0.01, 0.12, 1.5]) expect(bids((m) => (m === 'food_perch' ? p : MAT[m].baseValue)).fish_perch, String(p)).toBeUndefined();
    for (const share of [0.05, 0.2, 0.35, 1, 3]) for (const [m, cap] of Object.entries(bids((x) => MAT[x].baseValue * share))) expect(cap, m).toBeGreaterThan(0.25 * MAT[m].baseValue - 1e-9);
  });
});
