// Monster lore, the adventurers' side (docs/design/monster-lore.md, ticket A3). beastlore.ts is mocked (vi.fn) as in beasthooks.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { BEAST_TUNING } from '../src/data/beastlore';
import { MAT } from '../src/data/items';
import { MONSTER, MONSTERS, type DropRow, type MonsterDef } from '../src/data/monsters';
import { UNIQUE } from '../src/data/uniques';
import { noteHearsay } from '../src/game/beastlore';
import { Game, type Monster } from '../src/game/game';
import { randomDrop } from '../src/game/loot';
import { mateOwnRolls, PARTY_SHARE } from '../src/game/partyshare';
import { newGame } from '../src/game/save';
import { makeUnique, rollSpecialDrop } from '../src/game/sets';
import type { AgentState } from '../src/game/state';

// (stand-ins for the whole module: loading the real one inside the factory closes an import cycle onto the unmocked file)
vi.mock('../src/game/beastlore', () => ({
  noteBeast: vi.fn(),
  noteDrop: vi.fn(),
  noteHearsay: vi.fn(),
  rollCarried: vi.fn(() => null),
  adoptBeasts: vi.fn(),
  sanitizeBeasts: vi.fn(),
}));
vi.mock('../src/game/loot', async (load) => {
  const real = await load<typeof import('../src/game/loot')>();
  return { ...real, randomDrop: vi.fn(real.randomDrop) };
});
vi.mock('../src/game/sets', async (load) => {
  const real = await load<typeof import('../src/game/sets')>();
  return { ...real, rollSpecialDrop: vi.fn(real.rollSpecialDrop) };
});

const SEED = 4242;

/** A new game from the same seeds every time, its first adventurer online beside the player with an empty bag. */
function fresh(): { g: Game; a: AgentState; sim: any } {
  const rr = new RNG(42);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  const g = new Game(newGame('Wren', SEED), SEED);
  const a = g.s.agents[0];
  a.online = true;
  a.bag = {};
  a.lastChat = -1e9;
  a.x = g.p.x;
  a.y = g.p.y;
  return { g, a, sim: g.sim as any };
}

const row = (id: string, chance: number, own?: true): DropRow => ({ id, chance, min: 1, max: 1, ...(own ? { own } : {}) });
const defOf = (drops: DropRow[]): MonsterDef => ({ ...MONSTER.wolf, drops });
const kills = (sim: any, a: AgentState, def: MonsterDef, n: number) => {
  for (let i = 0; i < n; i++) sim.rewardAgentKill(a, 8, 0, 0, def.drops, def.name, false, 1, def);
};
/** The find lines waiting to be said (sim.replyQueue) that name `mat`. */
const told = (sim: any, mat: string) => (sim.replyQueue as { from: string; text: string }[]).filter((q) => q.text.includes(MAT[mat].name));
const elite = (def: MonsterDef) => ({ def, name: 'Old Fang', level: 30, xp: 0, gold: 0, boss: false, half: false, elite: true }) as unknown as Monster;

const RARE: DropRow[] = [row('hide', 0.1), row('ore_iron', 0.1, true), row('trap_quill', 0.1), row('food_minnow', 0.5)];

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
const AWAKE = { ...BEAST_TUNING };
afterEach(() => {
  Object.assign(BEAST_TUNING, AWAKE);
  vi.restoreAllMocks();
  vi.mocked(noteHearsay).mockClear();
  vi.mocked(randomDrop).mockClear();
});

describe('monster lore: the adventurers (A3)', () => {
  it('5,000 rewardAgentKill of a def with an own row: they never hold that good, and the draws are those of the table without it', () => {
    const run = (drops: DropRow[]) => {
      const { g, a, sim } = fresh();
      const given = vi.spyOn(g, 'giveMat');
      kills(sim, a, defOf(drops), 5000);
      expect(given.mock.calls.some((c) => c[1] === 'ore_iron')).toBe(false);
      return { state: sim.r.state, bag: a.bag, gear: a.gear };
    };
    const own = run([row('hide', 0.6), row('ore_iron', 0.9, true), row('trap_quill', 0.2)]);
    const without = run([row('hide', 0.6), row('trap_quill', 0.2)]);
    expect(own.bag.ore_iron).toBeUndefined();
    expect(own.bag.hide).toBeGreaterThan(0);
    expect(own).toEqual(without);
  });

  it('with BEAST_TUNING.hearsay 0 nothing is told, whatever falls', () => {
    BEAST_TUNING.hearsay = 0;
    const { a, sim } = fresh();
    const say = vi.spyOn(sim.director, 'beastFind');
    kills(sim, a, defOf([...RARE, row('mote_bright', 0.001)]), 3000);
    expect(say).not.toHaveBeenCalled();
    expect(noteHearsay).not.toHaveBeenCalled();
  });

  it('at 0.1: a row of 10% or less that is not the first may be told by an adventurer online, with noteHearsay (not all) once the line is said; never in a catch-up; an own row and the first row never', () => {
    BEAST_TUNING.hearsay = 0.1;
    const def = defOf(RARE);
    {
      const { g, a, sim } = fresh();
      const say = vi.spyOn(sim.director, 'beastFind');
      kills(sim, a, def, 500);
      expect(new Set(say.mock.calls.map((c) => c[1]))).toEqual(new Set([MAT.trap_quill.name]));
      // one line in this area: the rest are over budget, and nothing is noted for a line that was not said
      expect(told(sim, 'trap_quill')).toHaveLength(1);
      expect(told(sim, 'trap_quill')[0].from).toBe(a.name);
      expect(noteHearsay).toHaveBeenCalledTimes(1);
      expect(noteHearsay).toHaveBeenCalledWith(g, def.id, 'trap_quill', a, false);
    }
    const silent = (set: (x: ReturnType<typeof fresh>) => void) => {
      vi.mocked(noteHearsay).mockClear();
      const x = fresh();
      set(x);
      kills(x.sim, x.a, def, 500);
      expect(told(x.sim, 'trap_quill')).toHaveLength(0);
      expect(noteHearsay).not.toHaveBeenCalled();
    };
    silent(({ sim }) => (sim.quiet = true)); // a catch-up
    silent(({ a }) => (a.online = false));
    silent(({ a }) => (a.x += 100)); // nobody there to hear of it
    // out of sight, but in the player's party
    const { g, a, sim } = fresh();
    a.x += 100;
    vi.spyOn(g.sim.parties, 'partyOf').mockImplementation((ref) => (ref === a.id ? ({ id: 1, members: ['player', a.id] } as any) : null));
    vi.spyOn(g.sim.parties, 'matRoll').mockImplementation((x) => x.id);
    kills(sim, a, def, 500);
    expect(noteHearsay).toHaveBeenCalledWith(g, def.id, 'trap_quill', a, false);
  });

  it("the line comes on the side rng: with and without it, the sim's rng and the bags are the same", () => {
    const run = (hearsay: number) => {
      BEAST_TUNING.hearsay = hearsay;
      const { a, sim } = fresh();
      kills(sim, a, defOf(RARE), 500);
      return { lines: told(sim, 'trap_quill').length, rest: { state: sim.r.state, bag: a.bag, gear: a.gear, lastChat: a.lastChat } };
    };
    const without = run(0);
    const withIt = run(0.1);
    expect(without.lines).toBe(0);
    expect(withIt.lines).toBe(1);
    expect(withIt.rest).toEqual(without.rest);
  });

  it('a unique announced to the realm that the beast carries names the beast and calls noteHearsay to all; any other unique reads as today', () => {
    const found = (def: MonsterDef, unique: string) => {
      vi.mocked(noteHearsay).mockClear();
      const { g, a, sim } = fresh();
      const it = makeUnique(new RNG(1), UNIQUE[unique], 30);
      vi.mocked(rollSpecialDrop).mockReturnValueOnce(it);
      const said = vi.spyOn(g, 'say');
      sim.onAgentKill(a.id, elite(def));
      return { g, a, lines: said.mock.calls.map((c) => c[1]).filter((t) => t.includes(`found Unique [${it.name}]`)), head: `${a.name} found Unique [${it.name}]` };
    };
    const siltcoil = { ...MONSTER.siltcoil, carry: 'u_bramblecoat' };
    let r = found(siltcoil, 'u_bramblecoat');
    expect(r.lines).toEqual([`${r.head} on a Siltcoil!`]);
    expect(noteHearsay).toHaveBeenCalledWith(r.g, 'siltcoil', 'u_bramblecoat', r.a, true);
    r = found({ ...MONSTER.raider, carry: 'u_whisperwillow' }, 'u_whisperwillow');
    expect(r.lines).toEqual([`${r.head} on an Ashen Raider!`]);
    // a named beast goes by its own name
    r = found({ ...MONSTER.gristlejaw, carry: 'u_old_wren' }, 'u_old_wren');
    expect(r.lines).toEqual([`${r.head} on Gristlejaw!`]);
    // another unique than the one carried, and a kind that carries none
    for (const def of [siltcoil, MONSTER.siltcoil]) {
      r = found(def, 'u_mournspike');
      expect(r.lines).toEqual([`${r.head}!`]);
      expect(noteHearsay).not.toHaveBeenCalled();
    }
  });

  it("lean reaches the adventurers' gear rolls, live, offline and in the party share", () => {
    const lean = ['bow'];
    const leans = () => vi.mocked(randomDrop).mock.calls.map((c) => c[4]);
    {
      // live: the kill's own gear roll and the elite's
      const { a, sim } = fresh();
      vi.spyOn(sim.r, 'chance').mockReturnValue(true);
      sim.onAgentKill(a.id, elite({ ...MONSTER.wolf, lean }));
      expect(leans()).toEqual([lean, lean]);
    }
    {
      // offline: the kills of a coarse step
      vi.mocked(randomDrop).mockClear();
      const { a, sim } = fresh();
      sim.quiet = true;
      for (const m of MONSTERS) m.lean = lean;
      try {
        sim.abstractAct(a, 3600, 'fight');
      } finally {
        for (const m of MONSTERS) delete m.lean;
      }
      expect(leans().length).toBeGreaterThan(0);
      expect(leans().every((l) => l === lean)).toBe(true);
    }
    {
      // a partymate's own roll off the player's kill
      vi.mocked(randomDrop).mockClear();
      const { g, a } = fresh();
      a.hp = 100;
      vi.spyOn(g.sim.parties, 'playerParty', 'get').mockReturnValue({ id: 1, members: ['player', a.id] } as any);
      vi.spyOn(g.r, 'chance').mockImplementation((p) => p === PARTY_SHARE.mateGear);
      mateOwnRolls(g, elite({ ...MONSTER.wolf, lean }));
      expect(leans()).toEqual([lean]);
    }
  });
});
