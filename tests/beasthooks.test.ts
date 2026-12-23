// Monster lore, where the game calls it (docs/design/monster-lore.md, ticket A2). The module is written by A1 at the same time:
// vi.mock('../src/game/beastlore') with counting stand-ins (vi.fn), and look at who is called, with what, and when.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BEAST_TUNING } from '../src/data/beastlore';
import { ELITE_LOOT } from '../src/data/elites';
import type { Item } from '../src/data/items';
import type { DropRow } from '../src/data/monsters';
import { UNIQUES } from '../src/data/uniques';
import { SOLO_REF, charOf, mine } from '../src/game/actor';
import { adoptBeasts, noteBeast, noteDrop, rollCarried } from '../src/game/beastlore';
import { applyElite, onEliteDeath } from '../src/game/elites';
import { Game, type GroundLoot, type Monster } from '../src/game/game';
import { randomDrop } from '../src/game/loot';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import { makeUnique, rollSpecialDrop } from '../src/game/sets';
import { RNG } from '../src/core/rng';

// (no `importOriginal`: the module sits in a cycle with game.ts, and the game would be given the real one)
vi.mock('../src/game/beastlore', () => ({
  noteBeast: vi.fn(),
  noteDrop: vi.fn(),
  noteHearsay: vi.fn(),
  rollCarried: vi.fn(() => null),
  adoptBeasts: vi.fn(),
  sanitizeBeasts: vi.fn(),
}));
// (the real rolls, watched)
vi.mock('../src/game/loot', async (original) => {
  const real = await original<typeof import('../src/game/loot')>();
  return { ...real, randomDrop: vi.fn(real.randomDrop) };
});
vi.mock('../src/game/sets', async (original) => {
  const real = await original<typeof import('../src/game/sets')>();
  return { ...real, rollSpecialDrop: vi.fn(real.rollSpecialDrop) };
});

const SEED = 4102;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const second = (g: Game) => {
  const ch = newGame('Bryn', SEED).player;
  ch.x = g.p.x;
  ch.y = g.p.y;
  return g.addActor('bryn', 'p:Bryn', ch);
};
/** A moss slime beside the player: plain, or an elite that does not burst. */
const beast = (g: Game, elite = false): Monster => {
  const m = g.monsters.find((o) => !o.dead && o.def.id === 'moss_slime' && !o.boss && !o.elite && !o.lurk)!;
  if (elite) applyElite(m, ['hardened'], 'X the Stubborn');
  m.x = g.p.x;
  m.y = g.p.y;
  return m;
};
const ROWS: DropRow[] = [
  { id: 'hide', chance: 0.1, min: 1, max: 2 },
  { id: 'essence', chance: 1 / 3, min: 3, max: 4 },
  { id: 'trap_quill', chance: 0, min: 1, max: 1 },
];
const rows = (m: Monster, drops: DropRow[], more: Partial<Monster['def']> = {}) => (m.def = { ...m.def, ...more, drops });
const idOf = (l: GroundLoot) => (l.entry!.kind === 'mat' ? l.entry!.id : (l.entry as { item: Item }).item.uniqueId ?? (l.entry as { item: Item }).item.base);
const fallen = (g: Game, from: number) => g.loot.slice(from).filter((l) => l.entry).map(idOf).sort();
const noted = () => vi.mocked(noteDrop).mock.calls.map((c) => c[2]).sort();

const AWAKE = { ...BEAST_TUNING };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(rollCarried).mockReturnValue(null);
});
afterEach(() => {
  Object.assign(BEAST_TUNING, AWAKE);
});

describe('monster lore: the hooks (A2)', () => {
  it('a paid kill calls noteBeast once for each payee, as the acting player, after teleKill and before any noteDrop; an unpaid one never', () => {
    const g = fresh();
    const b = second(g);
    const log: string[] = [];
    vi.mocked(noteBeast).mockImplementation((game, m) => void log.push(`beast ${game.actor.id} ${mine(game).tele?.p?.kills?.[m.def.id]}`));
    vi.mocked(noteDrop).mockImplementation((game) => void log.push(`drop ${game.actor.id}`));
    const m = beast(g);
    rows(m, [{ id: 'hide', chance: 1, min: 1, max: 1 }]);
    m.contrib.set(SOLO_REF, 50);
    m.contrib.set(b.ref, 50);
    g.killMonster(m, SOLO_REF);
    for (const id of [SOLO_REF, b.id]) {
      const own = log.filter((l) => l.split(' ')[1] === id);
      expect(own[0]).toBe(`beast ${id} 1`);
      expect(own.filter((l) => l.startsWith('beast'))).toHaveLength(1);
      expect(own).toContain(`drop ${id}`);
    }
    expect(noteBeast).toHaveBeenCalledTimes(2);

    vi.mocked(noteBeast).mockClear();
    vi.mocked(noteDrop).mockClear();
    const solo = fresh();
    const other = beast(solo);
    other.contrib.set(solo.sim.agents[0].id, other.maxHp);
    solo.killMonster(other, solo.sim.agents[0].id);
    expect(noteBeast).not.toHaveBeenCalled();
    expect(noteDrop).not.toHaveBeenCalled();
  });

  it('every good, gear piece (by its base) and unique that falls for the player calls noteDrop, elites\' spoils too, with full bags too', () => {
    const g = fresh();
    g.p.inv = Array.from({ length: 200 }, () => ({ kind: 'mat' as const, id: 'hide', qty: 1 }));
    // a plain kill, until gear has fallen
    const m = beast(g);
    rows(m, [{ id: 'hide', chance: 1, min: 1, max: 1 }]);
    let gear = false;
    for (let i = 0; i < 60 && !gear; i++) {
      vi.mocked(noteDrop).mockClear();
      const from = g.loot.length;
      g.rewardPlayerKill(m);
      expect(noted()).toEqual(fallen(g, from));
      gear = g.loot.slice(from).some((l) => l.entry?.kind === 'item');
    }
    expect(gear).toBe(true);
    // an elite's spoils, with today's unique among them
    const unique = UNIQUES[0];
    vi.mocked(rollSpecialDrop).mockReturnValueOnce(makeUnique(new RNG(1), unique, unique.minIlvl));
    vi.mocked(noteDrop).mockClear();
    const e = beast(g, true);
    rows(e, ROWS);
    const from = g.loot.length;
    g.killMonster(e, SOLO_REF);
    expect(noted()).toEqual(fallen(g, from));
    expect(noted()).toContain(unique.id);
    expect(noted()).toContain('essence');
    expect(vi.mocked(noteDrop).mock.calls.every((c) => c[1] === e)).toBe(true);
  });

  it('rollCarried is asked once a payee of an elite, after today\'s roll; what it gives falls and is noted', () => {
    const g = fresh();
    g.killMonster(beast(g), SOLO_REF);
    expect(rollCarried).not.toHaveBeenCalled();

    const b = second(g);
    const unique = UNIQUES[0];
    const item = makeUnique(new RNG(2), unique, unique.minIlvl);
    const log: string[] = [];
    vi.mocked(rollSpecialDrop).mockImplementationOnce(() => (log.push('today'), item));
    vi.mocked(rollSpecialDrop).mockImplementationOnce(() => (log.push('today'), null));
    vi.mocked(rollCarried).mockImplementation((game) => (log.push(`carried ${game.actor.id}`), game.actor.id === SOLO_REF ? item : null));
    vi.mocked(noteDrop).mockImplementation((game, _m, id) => void (id === unique.id && log.push(`noted ${game.actor.id}`)));
    const e = beast(g, true);
    e.contrib.set(SOLO_REF, 50);
    e.contrib.set(b.ref, 50);
    const from = g.loot.length;
    g.killMonster(e, SOLO_REF);
    // (noted after both rolls, so a count the carried roll added does not outlive today's unique)
    expect(log).toEqual(['today', `carried ${SOLO_REF}`, `noted ${SOLO_REF}`, `noted ${SOLO_REF}`, 'today', `carried ${b.id}`]);
    expect(rollCarried).toHaveBeenCalledTimes(2);
    const got = g.loot.slice(from).filter((l) => l.entry?.kind === 'item' && l.entry.item === item);
    expect(got.map((l) => l.owner)).toEqual([SOLO_REF, SOLO_REF]);
    expect(charOf(g, b).stats.eliteKills).toBe(1);
  });

  it('with BEAST_TUNING.eliteRow 0 an elite leaves every row at twice its most (as before); with 3 (today), the first row so, the others at 3 times their chance and their usual quantity; a named beast keeps the old rule', () => {
    const spoils = (more: Partial<Monster['def']> = {}) => {
      const g = fresh();
      const m = beast(g, true);
      rows(m, ROWS, more);
      const chance = vi.spyOn(g.r, 'chance');
      const from = g.loot.length;
      onEliteDeath(g, m, SOLO_REF, [{ a: g.actor, w: 1 }]);
      const qty: Record<string, number> = {};
      for (const l of g.loot.slice(from)) if (l.entry?.kind === 'mat') qty[l.entry.id] = l.entry.qty;
      delete qty.champion_fang;
      return { qty, asked: chance.mock.calls.map((c) => c[0]) };
    };
    const today = { hide: 2 * ELITE_LOOT.matMul, essence: 4 * ELITE_LOOT.matMul, trap_quill: 1 * ELITE_LOOT.matMul };
    BEAST_TUNING.eliteRow = 0;
    expect(spoils().qty).toEqual(today);

    BEAST_TUNING.eliteRow = 3;
    const b = spoils();
    expect(b.qty.hide).toBe(today.hide);
    // (1 in 3, three times: sure)
    expect(b.qty.essence).toBeGreaterThanOrEqual(3);
    expect(b.qty.essence).toBeLessThanOrEqual(4);
    expect(b.qty.trap_quill).toBeUndefined();
    expect(b.asked).toContain((1 / 3) * 3);
    expect(b.asked).not.toContain(0.1 * 3);

    expect(spoils({ regional: { title: 'the Named' } }).qty).toEqual(today);
  });

  it('a def with lean passes it to every gear roll of the kill; without, the same drops as before from the same seed', () => {
    const lean = ['sword'];
    const run = (more: Partial<Monster['def']>) => {
      const g = fresh();
      const m = beast(g, true);
      rows(m, ROWS, more);
      vi.mocked(randomDrop).mockClear();
      for (let i = 0; i < 20; i++) g.rewardPlayerKill(m);
      const plain = vi.mocked(randomDrop).mock.calls.length;
      onEliteDeath(g, m, SOLO_REF, [{ a: g.actor, w: 1 }]);
      return { plain, asked: vi.mocked(randomDrop).mock.calls.map((c) => c[4]), next: g.r.next() };
    };
    const without = run({ lean: undefined });
    const with_ = run({ lean });
    expect(with_.plain).toBeGreaterThan(0);
    expect(with_.asked).toHaveLength(with_.plain + ELITE_LOOT.items);
    expect(with_.asked.every((l) => l === lean)).toBe(true);
    expect(without.asked.every((l) => l === undefined)).toBe(true);
    // the same draws with it or without
    expect(without.asked).toHaveLength(with_.asked.length);
    expect(without.next).toBe(with_.next);
  });

  it('adoptBeasts runs at a solo start and for a player who joins, never on a realm page', () => {
    const acting: string[] = [];
    vi.mocked(adoptBeasts).mockImplementation((game) => void acting.push(game.actor.id));
    const g = fresh();
    expect(acting).toEqual([SOLO_REF]);
    second(g);
    expect(acting).toEqual([SOLO_REF, 'bryn']);

    // a realm page makes its Game as main.ts does, on a chunked realm: no credit there (the server gave it, in addActor)
    acting.length = 0;
    const cfg = harnessRealm();
    const page = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
    expect(page.chunked).toBe(true);
    expect(acting).toEqual([]);
  });
});
