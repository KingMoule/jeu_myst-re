// Ticket B1.9 (docs/design/realm-parties.md §4): src/game/realm/bandmemory.ts, src/game/bonds.ts (§2.6).
import { describe, expect, it, vi } from 'vitest';
import { BAND_LINES, TONE, type BandMoment } from '../src/data/bandlines';
import { BOND, BOND_CAP, FRIEND, adjustBond, affinity } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { COMPANY_ROWS, greet, mendCompany, remember, type CompanyRow } from '../src/game/realm/bandmemory';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 2207;
const game = () => new Game(newGame('Tester', SEED));
/** `n` adventurers who think nothing of anybody yet. */
function folk(g: Game, n: number): AgentState[] {
  const out = g.s.agents.slice(0, n);
  for (const a of out) (a.bonds = {}), (a.deeds = []);
  return out;
}
const num = (a: AgentState) => Number(a.id.slice(1));

describe('company: band-memory', () => {
  it('remember: the bond once a realm day for a pair, the row each time; a named beast in their deeds', () => {
    const g = game();
    const [a, b] = folk(g, 2);
    const first = remember(g, a, 'tally', 'bandit', g.now, true);
    expect(affinity(a, 'player')).toBe(BOND.partyPlayer);
    expect(first).toEqual({ label: 'Warm', next: 'friend', more: 3 });
    expect(g.p.company).toEqual([[num(a), 1, 'tally', 'bandit', realmDay(g.now), 0]]);
    expect(a.deeds).toEqual([]);

    // the same day: no more bond, the row again, last in the list
    remember(g, b, 'tally', 'bandit', g.now, true);
    g.p.company![0][5] = 1;
    remember(g, a, 'beast:hackthorn', 'hackthorn', g.now, true);
    expect(affinity(a, 'player')).toBe(BOND.partyPlayer);
    expect(affinity(b, 'player')).toBe(BOND.partyPlayer);
    expect(g.p.company!.map((r) => r[0])).toEqual([num(b), num(a)]);
    expect(g.p.company![1]).toEqual([num(a), 2, 'beast', 'hackthorn', realmDay(g.now), 0]);
    expect(a.deeds!.map((d) => d.text)).toEqual(['Brought down Hackthorn with Tester.']);

    // the next day: the bond again
    g.s.time += RUIN_DAY;
    remember(g, a, 'tally', 'bandit', g.now, true);
    expect(affinity(a, 'player')).toBe(2 * BOND.partyPlayer);
    expect(g.p.company![1]).toEqual([num(a), 3, 'tally', 'bandit', realmDay(g.now), 0]);
  });

  it('an outing that did not reach its end: the bond and the row, already told; no deed, no greeting', () => {
    const g = game();
    const [a] = folk(g, 1);
    expect(remember(g, a, 'beast:hackthorn', 'hackthorn', g.now, false)).toEqual({ label: 'Warm', next: 'friend', more: 3 });
    expect(g.p.company).toEqual([[num(a), 1, 'beast', 'hackthorn', realmDay(g.now), 1]]);
    expect(a.deeds).toEqual([]);
    const said = vi.spyOn(g.sim, 'queueLine');
    g.s.time += RUIN_DAY;
    greet(g, [a], g.now);
    expect(said).not.toHaveBeenCalled();
  });

  it('the thirteenth row: the oldest goes', () => {
    const g = game();
    const all = folk(g, COMPANY_ROWS + 1);
    for (const a of all) remember(g, a, 'tally', 'bandit', g.now, true);
    expect(g.p.company).toHaveLength(COMPANY_ROWS);
    expect(g.p.company!.map((r) => r[0])).toEqual(all.slice(1).map(num));
  });

  it('mendCompany: a broken field, a row twice, no list at all; an old document has none and gets none', () => {
    const good: CompanyRow = [4, 2, 'tally', 'bandit', 3, 1];
    const broken: unknown[] = [
      null, 'row', [5, 1, 'tally', 'bandit', 3], [-1, 1, 'tally', 'bandit', 3, 0], [6, 'x', 'tally', 'bandit', 3, 0],
      [7, 1, 'boss', 'bandit', 3, 0], [8, 1, 'tally', '', 3, 0], [9, 1, 'tally', 'bandit', NaN, 0], [10, 1, 'tally', 'bandit', 3, 2],
    ];
    expect(mendCompany([...broken, good])).toEqual([good]);
    const later: CompanyRow = [4, 3, 'beast', 'hackthorn', 5, 0];
    const other: CompanyRow = [2, 1, 'tally', 'bandit', 4, 0];
    expect(mendCompany([good, other, later])).toEqual([other, later]);
    const many = Array.from({ length: COMPANY_ROWS + 3 }, (_, i): CompanyRow => [i, 1, 'tally', 'bandit', 1, 0]);
    expect(mendCompany(many)).toEqual(many.slice(3));
    for (const raw of [undefined, null, 7, 'rows', { 0: good }]) expect(mendCompany(raw)).toEqual([]);

    const old = JSON.parse(JSON.stringify(newGame('Tester', SEED)));
    expect(migrate(old)!.player.company).toBeUndefined();
    const bad = JSON.parse(JSON.stringify(newGame('Tester', SEED)));
    bad.player.company = [good, [1]];
    expect(migrate(bad)!.player.company).toEqual([good]);
  });

  it('a bond with a realm player that reached 25: 40 log-ins leave 25; 24 fades; a deed against them still lowers it; solo (`player`) and adventurers fade as ever', () => {
    const g = game();
    const [a, b] = folk(g, 2);
    a.bonds = { 'p:1': FRIEND, 'p:2': 24, 'p:3': 60, player: FRIEND, [b.id]: FRIEND };
    g.sim.bonds.onLogin(a);
    expect(a.bonds['p:1']).toBe(FRIEND);
    expect(a.bonds['p:2']).toBeLessThan(24);
    expect(a.bonds.player).toBeLessThan(FRIEND);
    expect(a.bonds[b.id]).toBeLessThan(FRIEND);
    for (let i = 1; i < 40; i++) g.sim.bonds.onLogin(a);
    expect(a.bonds['p:1']).toBe(FRIEND);
    expect(a.bonds['p:3']).toBe(FRIEND);
    expect(a.bonds['p:2']).toBeLessThan(FRIEND / 2);
    expect(a.bonds.player).toBeLessThan(FRIEND / 2);
    expect(a.bonds[b.id]).toBeLessThan(FRIEND / 2);

    adjustBond(a, 'p:1', BOND.kSteal);
    expect(a.bonds['p:1']).toBe(FRIEND + BOND.kSteal);
    g.sim.bonds.onLogin(a);
    expect(a.bonds['p:1']).toBeLessThan(FRIEND + BOND.kSteal);

    // the cap is left as it is (§6, doubts): BOND_CAP stronger bonds still push a friend of 25 out
    const [c] = folk(g, 3).slice(2);
    adjustBond(c, 'p:1', FRIEND);
    for (let i = 0; i < BOND_CAP; i++) adjustBond(c, `p:${i + 2}`, FRIEND + 1);
    expect(affinity(c, 'p:1')).toBe(0);
  });

  it('the greeting: on a later day, once, not at bond -1, the slots filled', () => {
    const g = game();
    const [a, b, stranger] = folk(g, 3);
    const said = vi.spyOn(g.sim, 'queueLine');
    const lines = (who: AgentState, moment: BandMoment, mobs: string, beast: string) =>
      BAND_LINES[moment][TONE[who.personality]].map((t) => t.split('{p}').join('Tester').split('{mobs}').join(mobs).split('{beast}').join(beast));
    remember(g, a, 'tally', 'bandit', g.now, true);
    remember(g, b, 'beast:hackthorn', 'hackthorn', g.now, true);
    greet(g, [stranger, a, b], g.now); // the same day: nothing
    expect(said).not.toHaveBeenCalled();

    g.s.time += RUIN_DAY;
    a.bonds = { player: -1 };
    greet(g, [a], g.now);
    expect(said).not.toHaveBeenCalled();
    expect(g.p.company![0][5]).toBe(0);

    a.bonds = {}; // no bond: 0, which greets
    greet(g, [stranger, a, b], g.now);
    expect(said).toHaveBeenCalledTimes(1); // one of them
    const [from, text, , kind] = said.mock.calls[0];
    expect([from, kind]).toEqual([a.name, 'whisper']);
    expect(lines(a, 'greetTally', 'Hedge Bandits', 'Hedge Bandit')).toContain(text);
    expect(text).not.toMatch(/[{}]/);
    expect(g.p.company!.map((r) => r[5])).toEqual([1, 0]);

    greet(g, [a], g.now); // once a row
    expect(said).toHaveBeenCalledTimes(1);
    greet(g, [b], g.now);
    expect(said).toHaveBeenCalledTimes(2);
    expect(lines(b, 'greetBeast', 'Briar Bears', 'Hackthorn')).toContain(said.mock.calls[1][1]);
    expect(said.mock.calls[1][1]).not.toMatch(/[{}]/);
  });
});
