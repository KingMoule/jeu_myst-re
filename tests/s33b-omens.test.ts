// S3.3b omens: each player's own (their lore line, helped or not, read or not), the realm answers each event once.
// docs/design/server-s3.md "Build plan S3.3b" §4 "Omens". Solo is pinned by tests/s33b-save.test.ts and simhash.
import { describe, expect, it } from 'vitest';
import { OMEN_AFTER, OMEN_BOON, OMEN_BOON_KEPT, OMEN_LORE, PLACE } from '../src/data/places';
import { charOf, mine } from '../src/game/actor';
import { Game } from '../src/game/game';
import { ensurePlaces, omenReady, placeOmen, placeSeen, placeStories, placesTick, usePlace } from '../src/game/places';
import { migrate } from '../src/game/save';
import { as, bossNear, closeRift, fresh, heard, openRift, put, SEED, second, site, standBy, witness } from './s33b-kit';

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

  it('kept is each player\'s own: a rift by mf_shrine opens, a.ch-side stats.rifts++ as a only, it closes, tick: a\'s omen kept true, b\'s false; read, a gets OMEN_BOON_KEPT and b OMEN_BOON in their own tonics', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    openRift(g, 'mf_shrine');
    placesTick(g, true);
    as(g, a, () => g.p.stats.rifts++);
    closeRift(g);
    g.s.time += 5;
    placesTick(g, true);
    expect(as(g, a, () => placeOmen(g, 'mf_shrine'))).toMatchObject({ kind: 'rift', endAt: g.now, kept: true });
    expect(as(g, b, () => placeOmen(g, 'mf_shrine'))).toMatchObject({ kind: 'rift', endAt: g.now, kept: false });
    standBy(g, a, 'mf_shrine');
    const s = standBy(g, b, 'mf_shrine');
    expect(as(g, a, () => usePlace(g, s))).toBe('omen');
    expect(as(g, b, () => usePlace(g, s))).toBe('omen');
    // reading pins the place for its reader
    for (const x of [a, b]) expect(x.mine.places?.seen).toEqual(['mf_shrine']);
    const boons = (x: typeof a) => (charOf(g, x).tonics ?? []).map((t) => t.id);
    expect(boons(a)).toContain(OMEN_BOON_KEPT);
    expect(boons(a)).not.toContain(OMEN_BOON);
    expect(boons(b)).toContain(OMEN_BOON);
    expect(boons(b)).not.toContain(OMEN_BOON_KEPT);
  });

  it('the lore line goes only to a player who has seen the place or stands within 40 tiles: a pinned ar_beacon (ensurePlaces(mine) seen), b far and new, a rift opens there: heard() has OMEN_LORE.ar_beacon.rift once, for a\'s ref', () => {
    const line = OMEN_LORE.ar_beacon.rift;
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const s = site(g, 'ar_beacon');
    // both far from it: only the pin can bring the line
    for (const x of [a, b]) expect(Math.hypot(charOf(g, x).x - s.x - 0.5, charOf(g, x).y - s.y - 0.5)).toBeGreaterThan(40);
    as(g, a, () => ensurePlaces(mine(g)).seen.push('ar_beacon'));
    expect(as(g, b, () => placeSeen(g, 'ar_beacon'))).toBe(false);
    const said = heard(g);
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    expect(said.filter((m) => m.text === line)).toEqual([{ ref: a.ref, text: line }]);
    // b has the omen all the same, without the words
    expect(as(g, b, () => placeOmen(g, 'ar_beacon'))).toMatchObject({ kind: 'rift', endAt: 0 });

    // the other way in: never seen it, but out near it
    const g2 = fresh();
    const b2 = second(g2);
    const s2 = site(g2, 'ar_beacon');
    put(g2, b2, s2.x + 30.5, s2.y + 0.5);
    const said2 = heard(g2);
    openRift(g2, 'ar_beacon');
    placesTick(g2, true);
    expect(as(g2, b2, () => placeSeen(g2, 'ar_beacon'))).toBe(false);
    expect(said2.filter((m) => m.text === line)).toEqual([{ ref: b2.ref, text: line }]);
  });

  it('the quiet of 20 s between two lore lines is per player: two sites\' omens start 5 s apart (ar_beacon by a rift, ww_harp by bossNear), a has seen both, b only ww_harp: a hears the first only, b hears the second', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    as(g, a, () => ensurePlaces(mine(g)).seen.push('ar_beacon', 'ww_harp'));
    as(g, b, () => ensurePlaces(mine(g)).seen.push('ww_harp'));
    for (const id of ['ar_beacon', 'ww_harp']) {
      const s = site(g, id);
      expect(Math.hypot(g.p.x - s.x - 0.5, g.p.y - s.y - 0.5)).toBeGreaterThan(40);
    }
    const said = heard(g);
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    g.s.time += 5;
    const m = bossNear(g, 'ww_harp');
    placesTick(g, true);
    for (const x of [a, b]) {
      expect(as(g, x, () => placeOmen(g, 'ar_beacon'))).toMatchObject({ kind: 'rift', at: g.now - 5 });
      expect(as(g, x, () => placeOmen(g, 'ww_harp'))).toMatchObject({ kind: 'boss', at: g.now });
    }
    const first = OMEN_LORE.ar_beacon.rift;
    const next = OMEN_LORE.ww_harp.boss.replace('{boss}', m.name);
    expect(said.filter((x) => x.text === first || x.text === next)).toEqual([
      { ref: a.ref, text: first },
      { ref: b.ref, text: next },
    ]);
  });

  it('a player who joins while the threat is abroad gets their own omen (at = now, mark = their own count) at the next tick; no second deed, placeStories unchanged', () => {
    const g = fresh();
    const a = g.actor;
    const w = witness(g, 'ar_beacon');
    const deeds = (w.deeds ?? []).length;
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    const t0 = g.now;
    expect(w.deeds!.length).toBe(deeds + 1);
    const stories = placeStories(g, 0);
    g.s.time += 5;
    const b = second(g);
    charOf(g, b).stats.rifts = 3;
    placesTick(g, true);
    const oa = as(g, a, () => placeOmen(g, 'ar_beacon'))!;
    const ob = as(g, b, () => placeOmen(g, 'ar_beacon'))!;
    expect(ob).toMatchObject({ kind: 'rift', endAt: 0, at: g.now, mark: 3 });
    expect(oa).toMatchObject({ kind: 'rift', endAt: 0, at: t0, mark: charOf(g, a).stats.rifts });
    expect(ob).not.toBe(oa);
    expect(w.deeds!.length).toBe(deeds + 1);
    expect(placeStories(g, 0)).toEqual(stories);
  });

  it('a player below the Stair (b.rt.delve = {} as never) gets no omen and no line while a does; back up (null) with the rift still open theirs starts, with no second deed', () => {
    const line = OMEN_LORE.ar_beacon.rift;
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    for (const x of [a, b]) as(g, x, () => ensurePlaces(mine(g)).seen.push('ar_beacon'));
    const w = witness(g, 'ar_beacon');
    const deeds = (w.deeds ?? []).length;
    b.rt.delve = {} as never;
    const said = heard(g);
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    expect(as(g, a, () => placeOmen(g, 'ar_beacon'))).toMatchObject({ kind: 'rift', endAt: 0 });
    expect(as(g, b, () => placeOmen(g, 'ar_beacon'))).toBeUndefined();
    expect(b.mine.places?.om).toBeUndefined();
    expect(said.filter((m) => m.text === line)).toEqual([{ ref: a.ref, text: line }]);
    expect(w.deeds!.length).toBe(deeds + 1);
    const stories = placeStories(g, 0);
    b.rt.delve = null;
    g.s.time += 5;
    placesTick(g, true);
    expect(as(g, b, () => placeOmen(g, 'ar_beacon'))).toMatchObject({ kind: 'rift', endAt: 0, at: g.now });
    expect(said.filter((m) => m.text === line)).toEqual([{ ref: a.ref, text: line }, { ref: b.ref, text: line }]);
    expect(w.deeds!.length).toBe(deeds + 1);
    expect(placeStories(g, 0)).toEqual(stories);
  });

  it('a threat that ends while b is below: b\'s omen stays endAt 0 until b is back, then passes with endAt = that tick\'s time; a\'s passed at once', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    const endAt = (x: typeof a) => as(g, x, () => placeOmen(g, 'ar_beacon'))!.endAt;
    expect(endAt(a)).toBe(0);
    expect(endAt(b)).toBe(0);
    b.rt.delve = {} as never;
    closeRift(g);
    g.s.time += 5;
    placesTick(g, true);
    const passed = g.now;
    expect(endAt(a)).toBe(passed);
    expect(endAt(b)).toBe(0);
    g.s.time += 100;
    placesTick(g, true);
    expect(endAt(b)).toBe(0);
    b.rt.delve = null;
    g.s.time += 5;
    placesTick(g, true);
    expect(endAt(b)).toBe(g.now);
    expect(endAt(a)).toBe(passed);
  });

  it('omens fade per player: OMEN_AFTER + 2 s after a\'s ended both are gone and neither GameState.places nor b.mine.places keeps `om`', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    closeRift(g);
    g.s.time += 5;
    placesTick(g, true);
    expect(g.s.places?.om?.map((o) => o.site)).toEqual(['ar_beacon']);
    expect(b.mine.places?.om?.map((o) => o.site)).toEqual(['ar_beacon']);
    g.s.time += OMEN_AFTER + 2;
    placesTick(g, true);
    for (const x of [a, b]) expect(as(g, x, () => placeOmen(g, 'ar_beacon'))).toBeUndefined();
    expect(g.s.places?.om).toBeUndefined();
    expect(b.mine.places?.om).toBeUndefined();
  });

  it('a player who joins with a saved unread omen (second(g, name, { places: { found: [], seen: [], d: {}, stones: 0, om: [passed omen, endAt = now - 10] } })): omenReady for them after a tick, never for a', () => {
    const g = fresh();
    const a = g.actor;
    g.s.time += 100;
    const om = { site: 'ar_beacon', kind: 'rift' as const, key: 'rift:1', threat: 'The Hollow Mother', at: g.now - 60, endAt: g.now - 10, mark: 0, kept: false };
    const b = second(g, 'Bryn', { places: { found: [], seen: [], d: {}, stones: 0, om: [om] } });
    expect(as(g, a, () => omenReady(g, 'ar_beacon'))).toBe(false);
    placesTick(g, true);
    expect(as(g, b, () => omenReady(g, 'ar_beacon'))).toBe(true);
    expect(as(g, a, () => omenReady(g, 'ar_beacon'))).toBe(false);
    expect(as(g, a, () => placeOmen(g, 'ar_beacon'))).toBeUndefined();
    expect(g.s.places?.om).toBeUndefined();
  });

  it('a solo reload with a live omen (new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED), the rift still open, a witness near): the tick starts nothing: no new deed, placeStories empty of omens, the omen still endAt 0', () => {
    const g = fresh();
    ensurePlaces(mine(g)).seen.push('ar_beacon');
    witness(g, 'ar_beacon');
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    const at = placeOmen(g, 'ar_beacon')!.at;
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    const w = witness(g2, 'ar_beacon');
    expect(g2.s.rift.active).toBe(true);
    const deeds = (w.deeds ?? []).length;
    const said = heard(g2);
    g2.s.time += 5;
    placesTick(g2, true);
    expect((w.deeds ?? []).length).toBe(deeds);
    expect(placeStories(g2, 0)).toEqual([]);
    expect(placeOmen(g2, 'ar_beacon')).toMatchObject({ kind: 'rift', endAt: 0, at });
    expect(said.filter((m) => m.text === OMEN_LORE.ar_beacon.rift)).toEqual([]);
  });

  it('a colossus (bossNear ww_harp, then dead with stats.worldBosses++ as b only): both omens pass, kept for b only; one deed "Saw The Windharp stir as <name> passed."', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const w = witness(g, 'ww_harp');
    const m = bossNear(g, 'ww_harp');
    placesTick(g, true);
    for (const x of [a, b]) expect(as(g, x, () => placeOmen(g, 'ww_harp'))).toMatchObject({ kind: 'boss', endAt: 0, threat: m.name });
    m.dead = true;
    as(g, b, () => (g.p.stats.worldBosses = (g.p.stats.worldBosses ?? 0) + 1));
    g.s.time += 5;
    placesTick(g, true);
    expect(as(g, a, () => placeOmen(g, 'ww_harp'))).toMatchObject({ endAt: g.now, kept: false });
    expect(as(g, b, () => placeOmen(g, 'ww_harp'))).toMatchObject({ endAt: g.now, kept: true });
    const deed = `Saw ${PLACE.ww_harp.name} stir as ${m.name} passed.`;
    expect((w.deeds ?? []).filter((d) => d.text === deed).length).toBe(1);
  });
});
