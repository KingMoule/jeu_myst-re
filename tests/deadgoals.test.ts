import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { BOOK_RECIPES } from '../src/data/itembook';
import { xpForLevel } from '../src/data/skills';
import { dropDeadGoal } from '../src/game/bonds';
import { rowListed, shutHere } from '../src/game/bookfolk';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

/** What an adventurer saves up for is to be had in the world they live in. */
const SHUT = shutHere(false);
const RIM = 'pt_shellrim';
const stock = (mat: string, set: number): AgentState['goal'] => ({ kind: 'mat', label: `a stockpile of 40 ${MAT[mat].name}`, set, mat, qty: 40 });

describe('goals of solo adventurers', () => {
  it('no goal is for a good only the realm has, over several worlds', () => {
    const shutRows = BOOK_RECIPES.filter((r) => !rowListed(r, false));
    expect(SHUT.has(RIM)).toBe(true);
    expect(shutRows.length).toBeGreaterThan(4);
    const dead: string[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const g = new Game(newGame('T', seed), seed);
      const see = (a: AgentState, why: string) => {
        const gl = a.goal ?? g.sim.bonds.pickGoal(a);
        if (gl?.mat && SHUT.has(gl.mat)) dead.push(`${seed} ${why} ${gl.mat}`);
        return gl?.kind === 'mat';
      };
      // as the first hours left them
      let mats = 0;
      for (const a of g.s.agents) if (see(a, 'standing')) mats++;
      expect(mats).toBeGreaterThan(10);
      // a maker for whom such a row is the best they can do
      const a = g.s.agents.find((x) => x.personality === 'crafter')!;
      for (const r of shutRows) {
        for (const k of Object.keys(a.xp) as (keyof typeof a.xp)[]) a.xp[k] = 0;
        a.xp[r.skill] = xpForLevel(r.level);
        a.bag = {};
        a.goal = undefined;
        for (let i = 0; i < 12; i++) see(a, r.id);
      }
    }
    expect(dead).toEqual([]);
  });

  it('an old save: a goal for such a good is dropped without a word, any other stays, and a new one is chosen', () => {
    const g = new Game(newGame('T', 3), 3);
    const [a, b, c] = g.s.agents.filter((x) => x.personality === 'crafter');
    a.goal = stock(RIM, g.now);
    b.goal = stock('ore_copper', g.now);
    c.goal = { kind: 'gear', label: 'a fine Sword', set: g.now, gold: 9e6, base: 'sword', tier: 0, ilvl: 3 };
    a.bag = {};
    const deeds = JSON.stringify(a.deeds ?? []);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))));
    const of = (x: AgentState) => g2.s.agents.find((y) => y.id === x.id)!;
    expect(of(a).goal).toBeUndefined();
    expect(JSON.stringify(of(a).deeds ?? [])).toBe(deeds);
    expect(g2.chat.some((l) => l.text.includes(MAT[RIM].name))).toBe(false);
    expect(of(b).goal).toEqual(b.goal);
    expect(of(c).goal).toEqual(c.goal);
    // the next one comes as anybody's does
    for (let i = 0; i < 400 && !of(a).goal; i++) g2.sim.bonds.coarse(of(a));
    expect(of(a).goal).toBeDefined();
    expect(SHUT.has(of(a).goal!.mat ?? '')).toBe(false);
  });

  it('nor does the catch-up of an old save bring one back', () => {
    const g = new Game(newGame('T', 5), 5);
    for (const a of g.s.agents) (a.goal = stock(RIM, g.now)), (a.xp.fishing = xpForLevel(50));
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))));
    g2.sim.catchUp(4 * 3600);
    const goals = g2.s.agents.flatMap((a) => (a.goal ? [a.goal] : []));
    expect(goals.length).toBeGreaterThan(10);
    expect(goals.filter((x) => x.mat && SHUT.has(x.mat))).toEqual([]);
  });

  it('the realm has those goods: a goal for one stands there', () => {
    const a = { goal: stock(RIM, 0) } as AgentState;
    dropDeadGoal({ chunked: true } as Game, a);
    expect(a.goal?.mat).toBe(RIM);
    dropDeadGoal({ chunked: false } as Game, a);
    expect(a.goal).toBeUndefined();
  });
});
