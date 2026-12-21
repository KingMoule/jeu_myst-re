// S3.3b finds, days, story stages, offerings: each player's own. docs/design/server-s3.md "Build plan S3.3b" §3-§4.
// Staging: tests/s33b-kit.ts; worked example: tests/s33b-omens.test.ts (first test).
import { describe, expect, it } from 'vitest';
import { BEACON_LIT, CACHE_GOLD, CACHE_GOODS, SEASON_GIFTS } from '../src/data/places';
import { SEASONS } from '../src/data/seasons';
import { charOf, mine, type Actor } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { countMat } from '../src/game/inventory';
import { beaconLit, cairnDoneToday, ensurePlaces, pagesFound, placeSeen, placeSpent, placeStage, placesTick, usePlace } from '../src/game/places';
import { tickQuests } from '../src/game/quests';
import { RUIN_DAY } from '../src/game/ruins';
import { SEASON_LEN, currentSeason } from '../src/game/seasons';
import { as, fresh, put, second, site, standBy } from './s33b-kit';

/** A world time inside the n-th turn of a season (a little past its start), as tests/firsthours4.test.ts. */
const inSeason = (id: string, turn = 0) => (SEASONS.findIndex((s) => s.id === id) + turn * SEASONS.length) * SEASON_LEN + 3600;

/** `a` stands by place `id` and clicks it. */
const use = (g: Game, a: Actor, id: string) => {
  const s = standBy(g, a, id);
  return as(g, a, () => usePlace(g, s));
};

describe('S3.3b places found, used and told per player', () => {
  it('the Old Lookout climbed by a: found and the four gw_ corners seen for a only (g.s.places); b has nothing (b.mine.places undefined); b climbs later: theirs too, in b.mine.places, g.s.places.found unchanged', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const corners = ['gw_cairn', 'gw_cache', 'gw_den', 'gw_beetree'];
    const pinned = ['gw_lookout', ...corners].sort();
    expect(use(g, a, 'gw_lookout')).toBe('climb');
    expect(g.s.places!.found).toEqual(['gw_lookout']);
    expect([...g.s.places!.seen].sort()).toEqual(pinned);
    expect(b.mine.places).toBeUndefined();
    const found = [...g.s.places!.found];
    expect(use(g, b, 'gw_lookout')).toBe('climb');
    expect(b.mine.places!.found).toEqual(['gw_lookout']);
    expect([...b.mine.places!.seen].sort()).toEqual(pinned);
    expect(g.s.places!.found).toEqual(found);
  });

  it('walking close pins a place for the walker only: b 3 tiles from gw_cache, placesTick(g, true): placeSeen for b, not a; "places" emitted once with b acting; a second tick emits nothing', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const s = site(g, 'gw_cache');
    put(g, b, s.x + 3.5, s.y + 0.5);
    const emitted: string[] = [];
    g.on('places', () => emitted.push(g.actor.ref));
    placesTick(g, true);
    expect(as(g, b, () => placeSeen(g, 'gw_cache'))).toBe(true);
    expect(as(g, a, () => placeSeen(g, 'gw_cache'))).toBe(false);
    expect(emitted).toEqual([b.ref]);
    placesTick(g, true);
    expect(emitted).toEqual([b.ref]);
  });

  it('the hollow stump gives each player their own sack: a "found" then "done", b "found"; each gains CACHE_GOLD (charOf gold) and CACHE_GOODS once', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const bags = (x: Actor) => ({ gold: charOf(g, x).gold, goods: CACHE_GOODS.map((it) => countMat(charOf(g, x).inv, it.id)) });
    const a0 = bags(a);
    const b0 = bags(b);
    const gained = (from: ReturnType<typeof bags>) => ({ gold: from.gold + CACHE_GOLD, goods: from.goods.map((n, i) => n + CACHE_GOODS[i].qty) });
    expect(use(g, a, 'gw_cache')).toBe('found');
    expect(bags(a)).toEqual(gained(a0));
    expect(bags(b)).toEqual(b0);
    expect(use(g, a, 'gw_cache')).toBe('done');
    expect(use(g, b, 'gw_cache')).toBe('found');
    expect(bags(a)).toEqual(gained(a0));
    expect(bags(b)).toEqual(gained(b0));
  });

  it('the shrine on one realm day: a "clear" then "done", b "clear" the same day; placeStage 1 for each; the next day a clears again: a 2, b still 1', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const stage = (x: Actor) => as(g, x, () => placeStage(g, 'mf_shrine'));
    expect(use(g, a, 'mf_shrine')).toBe('clear');
    expect(use(g, a, 'mf_shrine')).toBe('done');
    expect([a, b].map((x) => as(g, x, () => placeSpent(g, 'mf_shrine')))).toEqual([true, false]);
    expect(use(g, b, 'mf_shrine')).toBe('clear');
    expect(stage(a)).toBe(1);
    expect(stage(b)).toBe(1);
    g.s.time += RUIN_DAY;
    expect(use(g, a, 'mf_shrine')).toBe('clear');
    expect(stage(a)).toBe(2);
    expect(stage(b)).toBe(1);
  });

  it('the beacon lit by a (ensurePlaces(g.s).n = { ar_beacon: BEACON_LIT }): beaconLit for a, not b; b\'s first click is "rake" and a\'s stage does not move', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    ensurePlaces(g.s).n = { ar_beacon: BEACON_LIT };
    expect(as(g, a, () => beaconLit(g))).toBe(true);
    expect(as(g, b, () => beaconLit(g))).toBe(false);
    expect(use(g, b, 'ar_beacon')).toBe('rake');
    expect(as(g, a, () => placeStage(g, 'ar_beacon'))).toBe(BEACON_LIT);
    expect(as(g, b, () => placeStage(g, 'ar_beacon'))).toBe(1);
  });

  it('the sleeper\'s pages count per player: a reads ww_page_a and ww_page_b, b reads ww_page_a: pagesFound 2 and 1; b at ww_page_b still reads "page"', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const pages = (x: Actor) => as(g, x, () => pagesFound(g));
    expect(use(g, a, 'ww_page_a')).toBe('page');
    expect(use(g, a, 'ww_page_b')).toBe('page');
    expect(use(g, b, 'ww_page_a')).toBe('page');
    expect(pages(a)).toBe(2);
    expect(pages(b)).toBe(1);
    expect(use(g, b, 'ww_page_b')).toBe('page');
    expect(pages(b)).toBe(2);
    expect(pages(a)).toBe(2);
  });

  it('a seasonal offering is given to each player once a turn: in the Stillwhite (inSeason as in tests/firsthours4.test.ts) a and b lay a stone: one sn_frostcap each; the next day of the same turn none', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const gift = SEASON_GIFTS.gw_cairn;
    expect(gift.id).toBe('sn_frostcap');
    expect(gift.qty).toBe(1);
    g.s.time = inSeason(gift.season);
    const turn = currentSeason(g).idx;
    const has = (x: Actor) => countMat(charOf(g, x).inv, gift.id);
    const a0 = has(a);
    const b0 = has(b);
    expect(use(g, a, 'gw_cairn')).toBe('stone');
    expect(use(g, b, 'gw_cairn')).toBe('stone');
    expect(has(a)).toBe(a0 + gift.qty);
    expect(has(b)).toBe(b0 + gift.qty);
    g.s.time += RUIN_DAY;
    expect(currentSeason(g).idx).toBe(turn);
    expect(use(g, a, 'gw_cairn')).toBe('stone');
    expect(use(g, b, 'gw_cairn')).toBe('stone');
    expect(has(a)).toBe(a0 + gift.qty);
    expect(has(b)).toBe(b0 + gift.qty);
  });

  it('goals read the acting player\'s finds: after a climbs the lookout, GOALS "lookout" check is true as a and false as b', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const goal = GOALS.find((x) => x.id === 'lookout')!;
    expect(use(g, a, 'gw_lookout')).toBe('climb');
    expect(as(g, a, () => goal.check(g))).toBe(true);
    expect(as(g, b, () => goal.check(g))).toBe(false);
  });

  it('the quest journal keeps the player\'s own places: b with an empty Questbook ({ v: 1, a: {}, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0 }) and gw_cache found, a with gw_lookout found: tickQuests as b fills j with gw_cache only', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    charOf(g, b).quests = { v: 1, a: {}, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0 };
    ensurePlaces(b.mine).found.push('gw_cache');
    ensurePlaces(a.mine).found.push('gw_lookout');
    as(g, b, () => tickQuests(g));
    expect(charOf(g, b).quests!.j).toEqual(['gw_cache']);
    expect(charOf(g, a).quests?.j ?? []).toEqual([]);
  });

  it('a player who joins with a saved world (second(g, name, { places: { found: ["gw_cache"], seen: ["gw_cache"], d: {}, stones: 0 } })) keeps it: the stump is "done" for them, "found" for a', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn', { places: { found: ['gw_cache'], seen: ['gw_cache'], d: {}, stones: 0 } });
    expect(use(g, b, 'gw_cache')).toBe('done');
    expect(use(g, a, 'gw_cache')).toBe('found');
    expect(b.mine.places!.found).toEqual(['gw_cache']);
    expect(b.mine.places!.seen).toEqual(['gw_cache']);
  });

  it('solo storage: a.mine.places is g.s.places; after both use the cairn b.mine.places has its own arrays and stones 0', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    expect(use(g, a, 'gw_cairn')).toBe('stone');
    expect([a, b].map((x) => as(g, x, () => cairnDoneToday(g)))).toEqual([true, false]);
    expect(use(g, b, 'gw_cairn')).toBe('stone');
    expect(a.mine.places).toBe(g.s.places);
    expect(as(g, a, () => mine(g).places)).toBe(g.s.places);
    const theirs = b.mine.places!;
    expect(theirs).not.toBe(g.s.places);
    expect(theirs.found).not.toBe(g.s.places!.found);
    expect(theirs.seen).not.toBe(g.s.places!.seen);
    expect(theirs.d).not.toBe(g.s.places!.d);
    expect(theirs.found).toEqual(['gw_cairn']);
    expect(theirs.stones).toBe(0);
    expect(g.s.places!.stones).toBe(2);
  });
});
