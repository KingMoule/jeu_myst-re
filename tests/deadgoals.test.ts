import { beforeAll, describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { BOOK_RECIPES } from '../src/data/itembook';
import { RECIPES } from '../src/data/recipes';
import { SEASONS } from '../src/data/seasons';
import { xpForLevel } from '../src/data/skills';
import { rowListed, shutHere } from '../src/game/bookfolk';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { SEASON_LEN } from '../src/game/seasons';
import { notToBeHad } from '../src/game/sim';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';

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
});

describe('goals of the realm\'s adventurers', () => {
  type Goals = { goalTick(a: AgentState, chance: number): void };
  /** The realm's clock at the start of a season's turn: `turn` 0 to 3 are the four seasons, 4 the first again. */
  const at = (g: Game, turn: number) => (g.s.time = turn * SEASON_LEN + 60);
  const goods = (turn: number) => SEASONS.flatMap((d, i) => (i === turn % SEASONS.length ? [] : [d.mat]));
  let g: Game;
  // (the plan of the realm is made once a file, some ten seconds: not on the first test's time)
  beforeAll(() => void (g = peopled(40)), 120_000);

  it('what cannot be had: what is closed there and the goods of the other seasons; the parts of its own beasts can', () => {
    for (let turn = 0; turn < 4; turn++) {
      at(g, turn);
      const shut = notToBeHad(g);
      expect(shut).toBe(notToBeHad(g));
      for (const id of ['wb_heartstone', 'warden_shard', 'rift_ember', ...goods(turn)]) expect(shut.has(id), `${turn} ${id}`).toBe(true);
      for (const id of shutHere(true)) expect(shut.has(id), id).toBe(true);
      expect(shut.has(SEASONS[turn].mat)).toBe(false);
      expect(shut.has(RIM)).toBe(false);
    }
  });

  it('nobody saves up for one, whatever their trade and level, in any season', () => {
    const a = g.s.agents.find((x) => x.personality === 'crafter')!;
    const dead: string[] = [];
    const inSeason = new Set<string>();
    let n = 0;
    for (let turn = 0; turn < 4; turn++) {
      at(g, turn);
      const shut = notToBeHad(g);
      // (the levels at which the best they know takes such a good)
      for (const r of RECIPES.filter((x) => x.inputs.some((i) => shut.has(i.id) || i.id === SEASONS[turn].mat))) {
        for (const k of Object.keys(a.xp) as (keyof typeof a.xp)[]) a.xp[k] = 0;
        a.xp[r.skill] = xpForLevel(r.level);
        a.bag = {};
        for (let i = 0; i < 12; i++) {
          const gl = g.sim.bonds.pickGoal(a);
          if (!gl?.mat) continue;
          n++;
          if (shut.has(gl.mat)) dead.push(`${turn} ${r.id} ${gl.mat}`);
          if (gl.mat === SEASONS[turn].mat) inSeason.add(gl.mat);
        }
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(dead).toEqual([]);
    // the season's own good is wished for while it can be had
    expect(inSeason.size).toBeGreaterThan(0);
  });

  it('a wish for the season\'s good stands all season, and goes without a word as it turns; any other stays', () => {
    at(g, 1);
    const [a, b, c] = g.s.agents;
    const tick = (x: AgentState) => (g.sim.bonds as unknown as Goals).goalTick(x, 0);
    for (const x of [a, b, c]) x.bag = {};
    a.goal = stock(SEASONS[1].mat, g.now);
    b.goal = stock('ore_copper', g.now);
    c.goal = stock('warden_shard', g.now); // as a realm of before this rule holds them
    const deeds = JSON.stringify([a, b, c].map((x) => x.deeds ?? []));
    const said = g.chat.length;
    g.s.time = 2 * SEASON_LEN - 60;
    for (const x of [a, b, c]) tick(x);
    expect(a.goal?.mat).toBe(SEASONS[1].mat);
    expect(c.goal).toBeUndefined();
    at(g, 2);
    for (const x of [a, b]) tick(x);
    expect(a.goal).toBeUndefined();
    expect(b.goal?.mat).toBe('ore_copper');
    expect(JSON.stringify([a, b, c].map((x) => x.deeds ?? []))).toBe(deeds);
    expect(g.chat.length).toBe(said);
  });

  it('one that is met as the season turns is still met', () => {
    at(g, 1);
    const a = g.s.agents[3];
    a.goal = stock(SEASONS[1].mat, g.now);
    a.bag = { [SEASONS[1].mat]: 40 };
    a.deeds = []; // (a full list keeps its length)
    at(g, 2);
    (g.sim.bonds as unknown as Goals).goalTick(a, 0);
    expect(a.goal).toBeUndefined();
    expect(a.deeds).toHaveLength(1);
  });

  it('the season a good belongs to comes round later than a wish lasts', () => {
    at(g, 1);
    const a = g.s.agents[4];
    a.bag = {};
    a.goal = stock('ore_copper', g.now);
    g.s.time += (SEASONS.length - 1) * SEASON_LEN;
    (g.sim.bonds as unknown as Goals).goalTick(a, 0);
    expect(a.goal).toBeUndefined();
  });
});
