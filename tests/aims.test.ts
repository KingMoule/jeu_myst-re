import { describe, expect, it, vi } from 'vitest';
import { NODE_DEF } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { agentAim, aimOf, aimsAt, aimsMend, setAim } from '../src/game/aims';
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

  it(`agentAim: ids whose hash is 0 and 1; the best belief over time; never on an errand; no dice`, () => {
    const agent = (quarter: number, level: number, beliefs: Record<string, number>) =>
      ({ id: idOn(quarter), xp: { logging: xpForLevel(level) }, beliefs }) as unknown as AgentState;
    const rising = { log_pine: 10, resin_pine: 20, log_pitch: 40 };
    const dice = vi.spyOn(Math, 'random');
    expect(agentAim(agent(0, 11, rising), pine)).toEqual(PITCH);
    expect(agentAim(agent(0, 10, rising), pine)).toEqual(RESIN);
    expect(agentAim(agent(0, 5, rising), pine)).toEqual(PLAIN);
    expect(agentAim(agent(1, 11, rising), pine)).toEqual(PLAIN);
    expect(agentAim(agent(0, 11, rising), pine, true)).toEqual(PLAIN);
    // the time counts, not the price alone
    expect(agentAim(agent(0, 11, { log_pine: 10, resin_pine: 20, log_pitch: 22 }), pine)).toEqual(RESIN);
    // ties: the plain catch, then the lower level
    expect(agentAim(agent(0, 11, { log_pine: 26, resin_pine: 34, log_pitch: 40 }), pine)).toEqual(PLAIN);
    expect(agentAim(agent(0, 11, { log_pine: 1, resin_pine: 34, log_pitch: 40 }), pine)).toEqual(RESIN);
    expect(dice).not.toHaveBeenCalled();
    dice.mockRestore();
  });
});
