// Ticket B1.3 (docs/design/realm-parties.md §4): src/game/realm/bandfoe.ts (§2.4).
import { describe, expect, it } from 'vitest';
import type { Monster } from '../src/game/game';
import { pickFoe, type Foe } from '../src/game/realm/bandfoe';

const me = { id: 'a3', cl: 20 };
const beast = (level = 20, over: object = {}) => ({ level, boss: false, def: { id: 'bandit' }, ...over }) as unknown as Monster;
/** A beast nobody has anything to do with, 5 tiles off. */
const foe = (over: Partial<Foe> = {}): Foe => ({ m: beast(), d: 5, at: null, byPlayer: false, byOther: false, kind: false, taken: false, ...over });
const player = (over: Partial<Parameters<typeof pickFoe>[1]> = {}) => ({ ref: 'player', hp: 1, fought: 60, foe: null, ...over });

describe('company: band-foe', () => {
  it('rule 1: nothing the player did not choose; what is after one of them, what the player struck, a tally\'s kind while the player fights or fought in the last 10 s, the named beast once struck', () => {
    const takes = (f: Foe, fought = 60, key: 'tally' | 'beast:hackthorn' = 'tally') => pickFoe(me, player({ fought }), [f], key) === f.m;
    expect(takes(foe(), 0)).toBe(false);
    expect(takes(foe({ at: 'a99' }), 0)).toBe(false);
    expect(takes(foe({ at: 'player' }))).toBe(true);
    expect(takes(foe({ at: me.id }))).toBe(true);
    expect(takes(foe({ byPlayer: true }))).toBe(true);
    expect(takes(foe({ kind: true }), 0)).toBe(true);
    expect(takes(foe({ kind: true }), 10)).toBe(true);
    expect(takes(foe({ kind: true }), 11)).toBe(false);

    const named = { m: beast(20, { def: { id: 'hackthorn', regional: { title: 'Hackthorn' } } }), kind: true };
    expect(takes(foe(named), 0, 'beast:hackthorn')).toBe(false);
    // (not even when it goes for one of them first)
    expect(takes(foe({ ...named, at: me.id }), 0, 'beast:hackthorn')).toBe(false);
    expect(takes(foe({ ...named, at: 'player' }), 0, 'beast:hackthorn')).toBe(false);
    expect(takes(foe({ ...named, byPlayer: true }), 0, 'beast:hackthorn')).toBe(true);
  });

  it('rule 1: what is after the other mate is after one of them', () => {
    const f = foe({ at: 'a4' });
    expect(pickFoe(me, player(), [f], 'tally')).toBeNull();
    expect(pickFoe({ ...me, other: 'a4' }, player(), [f], 'tally')).toBe(f.m);
    expect(pickFoe({ ...me, other: 'a5' }, player(), [f], 'tally')).toBeNull();
  });

  it('rule 2: one each while there is another, at most 4 levels over them; else the player\'s', () => {
    const yours = foe({ d: 1, byPlayer: true });
    const p = player({ foe: yours.m });
    const near = foe({ d: 3, at: 'player', m: beast(24) });
    const far = foe({ d: 7, at: 'player' });
    expect(pickFoe(me, p, [yours, far, near], 'tally')).toBe(near.m);
    // rule 5: hanging back they take none of these, only what comes for them
    const mine = foe({ at: me.id, d: 9 });
    expect(pickFoe({ ...me, low: true }, p, [yours, far, near], 'tally')).toBeNull();
    expect(pickFoe({ ...me, low: true }, { ...p, hp: 0.3 }, [yours, far, near, mine], 'tally')).toBe(mine.m);
    expect(pickFoe(me, p, [yours, { ...far, taken: true }], 'tally')).toBe(yours.m);
    expect(pickFoe(me, p, [yours, { ...near, m: beast(25) }], 'tally')).toBe(yours.m);
  });

  it('rule 3: the player under half health: what strikes them comes first', () => {
    const yours = foe({ byPlayer: true, d: 6 });
    const striking = foe({ at: 'player', d: 8, taken: true, m: beast(30) });
    const other = foe({ at: me.id, d: 2 });
    const list = [yours, striking, other];
    expect(pickFoe(me, player({ hp: 0.49, foe: yours.m }), list, 'tally')).toBe(striking.m);
    expect(pickFoe(me, player({ hp: 0.5, foe: yours.m }), list, 'tally')).toBe(other.m);
  });

  it('rule 4: never what a player outside struck, never another elite the player has not struck', () => {
    const p = (f: Foe) => player({ hp: 0.2, fought: 0, foe: f.m });
    const never = [
      foe({ byOther: true, byPlayer: true, at: 'player', kind: true }),
      foe({ m: beast(20, { elite: {} }), at: 'player', kind: true }),
      foe({ m: beast(20, { boss: true }), at: me.id }),
      foe({ m: beast(20, { def: { id: 'gristlejaw', regional: { title: 'Gristlejaw' } } }), at: 'player' }),
    ];
    for (const f of never) expect(pickFoe(me, p(f), [f], 'tally')).toBeNull();
    expect(pickFoe(me, p(never[3]), [never[3]], 'beast:hackthorn')).toBeNull();

    const struck = foe({ m: beast(20, { elite: {} }), byPlayer: true });
    expect(pickFoe(me, p(struck), [struck], 'tally')).toBe(struck.m);
  });

  it('three foes, two mates: one each', () => {
    const list = [foe({ at: 'player', d: 2 }), foe({ at: 'player', d: 4 }), foe({ at: 'player', d: 6 })];
    const p = player({ fought: 0, foe: list[0].m });
    const first = pickFoe(me, p, list, 'tally');
    expect(first).toBe(list[1].m);
    const second = pickFoe({ id: 'a4', cl: 20 }, p, list.map((f) => ({ ...f, taken: f.m === first })), 'tally');
    expect(second).toBe(list[2].m);
  });

  it('nobody\'s to take: null', () => {
    expect(pickFoe(me, player(), [], 'tally')).toBeNull();
    expect(pickFoe(me, player({ fought: 0 }), [foe(), foe({ byOther: true, kind: true })], 'tally')).toBeNull();
    // one another mate is on, and the player on nothing
    expect(pickFoe(me, player(), [foe({ at: 'player', taken: true })], 'tally')).toBeNull();
  });
});
