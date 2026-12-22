import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { MAP_H, MAP_W, T, TOWN_X, TOWN_Y, World, type PlaceSite } from '../src/game/world';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { GOAL_TARGETS } from '../src/game/goalmarker';
import { BOONS, MAT } from '../src/data/items';
import { LANTERN_BOON, LANTERN_GOLD, LANTERN_OIL, LANTERN_STAGES, OMEN_SITES, OMEN_LORE, PLACE, PLACES, PLACE_DEEDS } from '../src/data/places';
import { countMat } from '../src/game/inventory';
import { RUIN_DAY } from '../src/game/ruins';
import {
  WILD_VISITS,
  ensurePlaces,
  lanternLit,
  lanternView,
  omenReady,
  placeAt,
  placeOmen,
  placeSeen,
  placeSite,
  placeStage,
  placesTick,
  usePlace,
} from '../src/game/places';
import { LANTERNS, lanternRows, placeBadge, placeHeight } from '../src/render/places';

const SEED = 3141;
const game = (seed = SEED) => new Game(newGame('Tester', seed), seed);
const ID = 'mf_lantern';

function flood(w: World): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = (y + dy) * MAP_W + x + dx;
      if (!w.walkable(x + dx, y + dy) || seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

function standBy(g: Game, s: PlaceSite) {
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}

function openRift(g: Game, x: number, y: number, name = 'The Hollow Mother') {
  const R = g.s.rift;
  R.active = true;
  R.x = x;
  R.y = y;
  R.zone = g.world.zoneAt(x, y);
  R.bossName = name;
  R.closesAt = g.now + 480;
  R.contrib = {};
}

/** A save round trip: the state through JSON and migrate, into a fresh Game. */
const reload = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);

describe('First hours 5: omens survive a reload', () => {
  it('a passed, unread omen is saved, comes back readable after a reload, and is gone from the save once read', () => {
    const g = game();
    const s = placeSite(g, 'ar_beacon')!;
    openRift(g, s.x + 5, s.y + 3);
    placesTick(g, true);
    expect(placeOmen(g, 'ar_beacon')?.endAt).toBe(0);
    expect(g.s.places?.om?.map((o) => o.site)).toEqual(['ar_beacon']);
    // a live omen survives too (the rift is still open after the reload)
    const live = reload(g);
    expect(placeOmen(live, 'ar_beacon')).toMatchObject({ kind: 'rift', endAt: 0, threat: 'The Hollow Mother' });
    g.s.rift.active = false;
    g.s.time += 5;
    placesTick(g, true);
    expect(omenReady(g, 'ar_beacon')).toBe(true);
    const g2 = reload(g);
    expect(omenReady(g2, 'ar_beacon')).toBe(true);
    expect(placeBadge(g2, placeSite(g2, 'ar_beacon')!)[1]).toContain('omen has passed');
    standBy(g2, placeSite(g2, 'ar_beacon')!);
    expect(usePlace(g2, placeSite(g2, 'ar_beacon')!)).toBe('omen');
    expect(omenReady(g2, 'ar_beacon')).toBe(false);
    expect(g2.s.places?.om).toBeUndefined();
    // and read, it stays read across another reload
    expect(omenReady(reload(g2), 'ar_beacon')).toBe(false);
  });

  it('an old save without the field loads clean; junk in it is dropped', () => {
    const g = game();
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.places;
    const m = migrate(raw);
    expect(m.places?.om).toBeUndefined();
    const g2 = new Game(m, SEED);
    expect(placeOmen(g2, 'ar_beacon')).toBeUndefined();
    const p = ensurePlaces(g2.s) as unknown as { om: unknown };
    p.om = [{ site: 'nowhere', kind: 'rift' }, 7, { site: 'mf_shrine', kind: 'boss', key: 'boss:9', threat: 'X', at: 1, endAt: 2, mark: 0 }, { site: 'mf_shrine', kind: 'rift', key: 'k', threat: 'Y', at: 1, endAt: 2, mark: 0 }];
    const fixed = ensurePlaces(g2.s);
    expect(fixed.om).toEqual([{ site: 'mf_shrine', kind: 'boss', key: 'boss:9', threat: 'X', at: 1, endAt: 2, mark: 0, kept: false }]);
    p.om = 'bad';
    expect(ensurePlaces(g2.s).om).toBeUndefined();
  });

  it('an omen that lapsed while away is dropped from the save', () => {
    const g = game();
    const s = placeSite(g, 'mf_shrine')!;
    openRift(g, s.x + 4, s.y);
    placesTick(g, true);
    g.s.rift.active = false;
    g.s.time += 2;
    placesTick(g, true);
    const g2 = reload(g);
    g2.s.time += 5000;
    placesTick(g2, true);
    expect(placeOmen(g2, 'mf_shrine')).toBeUndefined();
    expect(g2.s.places?.om).toBeUndefined();
  });
});

describe('First hours 5: the Stilt Lantern', () => {
  for (const seed of [WORLD_SEED, 4242, 7, SEED, 99991]) {
    it(`seed ${seed}: it stands in the Mirefen's far reaches, reachable, clear of roads and other places`, () => {
      const w = new World(seed);
      const def = PLACE[ID];
      const p = w.places.find((s) => s.id === ID)!;
      expect(p).toBeTruthy();
      expect(w.zoneAt(p.x, p.y)).toBe(2);
      const d = Math.hypot(p.x - TOWN_X, p.y - TOWN_Y);
      expect(d).toBeGreaterThanOrEqual(def.ring[0] - 1);
      expect(d).toBeLessThanOrEqual(def.ring[1] + 1);
      expect(w.walkable(p.x, p.y)).toBe(false);
      expect(w.decor.filter((x) => x.x === p.x && x.y === p.y).map((x) => x.kind)).toEqual(['lantern']);
      const ap = w.approachTile(p.x, p.y, TOWN_X, TOWN_Y)!;
      expect(w.walkable(ap[0], ap[1])).toBe(true);
      expect(flood(w)[w.idx(ap[0], ap[1])]).toBe(1);
      for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) expect([T.ROAD, T.BRIDGE]).not.toContain(w.tile(p.x + dx, p.y + dy));
      for (const o of w.places) if (o !== p && !PLACE[o.id].grove) expect(Math.hypot(o.x - p.x, o.y - p.y)).toBeGreaterThanOrEqual(20);
      // placed last: everything before it is where it was
      // (First hours 6's grove places come after it: step 28)
      expect(w.places.filter((p) => !PLACE[p.id].grove).at(-1)!.id).toBe(ID);
    });
  }

  it('a click and the hover find it; its sprite rows are even and it stands tall', () => {
    const g = game();
    const s = placeSite(g, ID)!;
    expect(placeAt(g, s.x, s.y)).toBe(s);
    expect(placeAt(g, s.x, s.y - 2)).toBe(s);
    expect(placeHeight(ID)).toBeGreaterThan(1.2);
    for (const rows of LANTERNS) expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    expect(LANTERNS[0].join('')).toContain('m');
    expect(LANTERNS[2].join('')).toContain('o');
    expect(lanternRows(LANTERN_STAGES, 1).join('')).toContain('Y');
  });

  it('scraped, filled, lit on three different realm days; then trimmed once a day for its boon', () => {
    const g = game();
    const s = placeSite(g, ID)!;
    standBy(g, s);
    expect(usePlace(g, s)).toBe('clear');
    expect(placeFound(g)).toBe(true);
    expect(placeStage(g, ID)).toBe(1);
    // the same day: nothing more
    expect(usePlace(g, s)).toBe('done');
    g.s.time += RUIN_DAY;
    // the next day it wants Mirewort
    expect(usePlace(g, s)).toBe('need');
    g.giveMat('player', LANTERN_OIL.id, LANTERN_OIL.qty + 1);
    expect(placeBadge(g, s)[1]).toContain(MAT[LANTERN_OIL.id].name);
    expect(usePlace(g, s)).toBe('fuel');
    expect(countMat(g.p.inv, LANTERN_OIL.id)).toBe(1);
    expect(usePlace(g, s)).toBe('done');
    g.s.time += RUIN_DAY;
    const gold = g.p.gold;
    const goal = GOALS.find((x) => x.id === 'lantern')!;
    expect(goal.check(g)).toBe(false);
    expect(usePlace(g, s)).toBe('light');
    expect(lanternLit(g)).toBe(true);
    expect(goal.check(g)).toBe(true);
    expect(g.p.gold).toBeGreaterThanOrEqual(gold + LANTERN_GOLD);
    expect(placeSeen(g, 'mf_shrine')).toBe(true);
    expect((g.p.tonics ?? []).some((t) => t.id === LANTERN_BOON)).toBe(true);
    expect(usePlace(g, s)).toBe('done');
    g.s.time += RUIN_DAY;
    // Q11 H12: lit, it names what it burns, on the hover in both states and (a phone has no hover) in a second click's toast
    expect(placeBadge(g, s)[1]).toBe("It burns Mirewort. Click to trim the wick for Lampwright's Path");
    expect(usePlace(g, s)).toBe('tend');
    expect(placeBadge(g, s)[1]).toMatch(/^It burns Mirewort, low and steady\. Trim it again tomorrow · back in \d+h$/);
    const told: string[] = [];
    g.on('toast', (t: string) => told.push(t));
    expect(usePlace(g, s)).toBe('done');
    expect(told[0]).toMatch(/^The lantern burns its Mirewort low and steady\. Trim it again in \d+h\.$/);
    expect(lanternView(g, s).length).toBeGreaterThan(0);
    expect(BOONS[LANTERN_BOON]).toBeTruthy();
  });

  it('an omen site, visited by adventurers, with a deed; a guided goal after the ferryman', () => {
    expect(OMEN_SITES).toContain(ID);
    expect(OMEN_LORE[ID].rift).toBeTruthy();
    expect(WILD_VISITS).toContain(ID);
    expect(PLACE_DEEDS[ID]).toBeTruthy();
    expect(PLACES.filter((p) => p.id === ID)).toHaveLength(1);
    const ord = GOAL_ORDER.map((x) => x.id);
    expect(ord.indexOf('lantern')).toBe(ord.indexOf('ferryman') + 1);
    expect(GOAL_TARGETS.lantern).toEqual({ spot: ID });
  });
});

const placeFound = (g: Game) => !!g.s.places?.found.includes(ID);
