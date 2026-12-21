// S3.3b omens: each player's own (their lore line, helped or not, read or not), the realm answers each event once.
// docs/design/server-s3.md "Build plan S3.3b" §4 "Omens". Solo is pinned by tests/s33b-save.test.ts and simhash.
import { describe, expect, it } from 'vitest';
import { mine } from '../src/game/actor';
import { omenReady, placeOmen, placeStories, placesTick, usePlace } from '../src/game/places';
import { as, closeRift, fresh, openRift, second, standBy, witness } from './s33b-kit';

describe('S3.3b omens per player', () => {
  // the worked example of every two-player test of this plan: one event, each player's own half, the realm's half once
  it('a rift by the beacon: each player has their own omen, one adventurer remembers it once; one reads theirs, the other\'s waits', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const w = witness(g, 'ar_beacon');
    const deeds = (w.deeds ?? []).length;
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    const oa = as(g, a, () => placeOmen(g, 'ar_beacon'))!;
    const ob = as(g, b, () => placeOmen(g, 'ar_beacon'))!;
    expect(oa).toMatchObject({ kind: 'rift', endAt: 0, threat: 'The Hollow Mother' });
    expect(ob).toMatchObject({ kind: 'rift', endAt: 0, threat: 'The Hollow Mother' });
    expect(oa).not.toBe(ob);
    // the realm answered once: one deed, one line of the Chronicle; a second look changes nothing
    placesTick(g, true);
    expect(w.deeds!.length).toBe(deeds + 1);
    expect(placeStories(g, 0).join(' ').match(/flared for a rift/g)?.length).toBe(1);
    // it closes: both may read theirs, each once
    closeRift(g);
    g.s.time += 5;
    placesTick(g, true);
    standBy(g, a, 'ar_beacon');
    const s = standBy(g, b, 'ar_beacon');
    expect(as(g, a, () => usePlace(g, s))).toBe('omen');
    expect(as(g, a, () => omenReady(g, 'ar_beacon'))).toBe(false);
    expect(as(g, b, () => omenReady(g, 'ar_beacon'))).toBe(true);
    // saved apart: a's is read and gone from the GameState, b's still waits in their own world
    expect(g.s.places?.om).toBeUndefined();
    expect(as(g, b, () => mine(g).places?.om?.map((o) => o.site))).toEqual(['ar_beacon']);
  });

  it.todo('kept is each player\'s own: a rift by mf_shrine opens, a.ch-side stats.rifts++ as a only, it closes, tick: a\'s omen kept true, b\'s false; read, a gets OMEN_BOON_KEPT and b OMEN_BOON in their own tonics');
  it.todo('the lore line goes only to a player who has seen the place or stands within 40 tiles: a pinned ar_beacon (ensurePlaces(mine) seen), b far and new, a rift opens there: heard() has OMEN_LORE.ar_beacon.rift once, for a\'s ref');
  it.todo('the quiet of 20 s between two lore lines is per player: two sites\' omens start 5 s apart (ar_beacon by a rift, ww_harp by bossNear), a has seen both, b only ww_harp: a hears the first only, b hears the second');
  it.todo('a player who joins while the threat is abroad gets their own omen (at = now, mark = their own count) at the next tick; no second deed, placeStories unchanged');
  it.todo('a player below the Stair (b.rt.delve = {} as never) gets no omen and no line while a does; back up (null) with the rift still open theirs starts, with no second deed');
  it.todo('a threat that ends while b is below: b\'s omen stays endAt 0 until b is back, then passes with endAt = that tick\'s time; a\'s passed at once');
  it.todo('omens fade per player: OMEN_AFTER + 2 s after a\'s ended both are gone and neither GameState.places nor b.mine.places keeps `om`');
  it.todo('a player who joins with a saved unread omen (second(g, name, { places: { found: [], seen: [], d: {}, stones: 0, om: [passed omen, endAt = now - 10] } })): omenReady for them after a tick, never for a');
  it.todo('a solo reload with a live omen (new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED), the rift still open, a witness near): the tick starts nothing: no new deed, placeStories empty of omens, the omen still endAt 0');
  it.todo('a colossus (bossNear ww_harp, then dead with stats.worldBosses++ as b only): both omens pass, kept for b only; one deed "Saw The Windharp stir as <name> passed."');
});
