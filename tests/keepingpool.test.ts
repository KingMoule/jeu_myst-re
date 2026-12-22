// The Keeping Pool (docs/design/keeping-pool.md): found, used, worth it, back again, saved.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { PEATMAW_LEVEL, POOL_BUNDLES, POOL_KNOT, POOL_KNOT_GOLD, POOL_RIPE } from '../src/data/keepingpool';
import { PLACE } from '../src/data/places';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { peatmaw, poolState } from '../src/game/keepingpool';
import { placeSpent, placeStage, usePlace } from '../src/game/places';
import { campSites } from '../src/game/roadcamps';
import { WORLD_SEED, newGame } from '../src/game/save';
import { TOWN_X, TOWN_Y, World, type PlaceSite } from '../src/game/world';

const SEED = 3141;
const ID = 'mf_pool';
const DAY = 24 * 3600;
const game = (seed = SEED) => new Game(newGame('Tester', seed), seed);
const site = (g: Game) => g.world.places.find((p) => p.id === ID)!;
/** Stand the player on open ground by the pool, healthy. */
function standBy(g: Game, s: PlaceSite) {
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.p.hp = g.stats.maxHp;
  g.path = [];
}
/** A game whose player has found the pool, stands by it and carries `n` bundles of POOL_BUNDLES[k]. */
function ready(k = 0, n = 1, seed = SEED) {
  const g = game(seed);
  const s = site(g);
  standBy(g, s);
  expect(usePlace(g, s)).toBe('look');
  addMat(g.p.inv, POOL_BUNDLES[k].put.id, POOL_BUNDLES[k].put.qty * n);
  return { g, s };
}

describe('the Keeping Pool', () => {
  it('stands in the Mirefen by Mirewort, placed last, solid, and the pathfinder reaches it, on several seeds', () => {
    let hosted = 0;
    for (const seed of [WORLD_SEED, SEED, 4242, 7, 99]) {
      const w = new World(seed);
      const s = w.places.find((p) => p.id === ID);
      if (seed === WORLD_SEED || seed === SEED) expect(s, `seed ${seed}`).toBeTruthy();
      if (!s) continue;
      hosted++;
      expect(w.places.at(-1)).toBe(s);
      expect(w.decor.at(-1)!.kind).toBe('pool');
      expect(w.zoneAt(s.x, s.y)).toBe(2);
      const herb = w.nodes.filter((n) => n.def.id === 'herb_mirewort').map((n) => Math.hypot(n.x - s.x, n.y - s.y));
      expect(Math.min(...herb)).toBeLessThanOrEqual(PLACE[ID].grove!.r[1] * 2);
      expect(w.walkable(s.x, s.y)).toBe(false);
      const ap = w.approachTile(s.x, s.y, TOWN_X, TOWN_Y)!;
      expect(w.findPath(TOWN_X, TOWN_Y, ap[0], ap[1], 400000)?.length, `path on seed ${seed}`).toBeGreaterThan(0);
    }
    expect(hosted).toBeGreaterThanOrEqual(4);
  });

  it('moves nothing: the road campsites are as without it', () => {
    for (const seed of [WORLD_SEED, SEED]) {
      const w = new World(seed);
      const bare = new World(seed);
      const s = bare.places.find((p) => p.id === ID)!;
      bare.solid[bare.idx(s.x, s.y)] = 0;
      bare.reach[bare.idx(s.x, s.y)] = 1;
      bare.decor = bare.decor.filter((d) => d.kind !== 'pool');
      bare.places = bare.places.filter((p) => p.id !== ID);
      expect(campSites(w), `seed ${seed}`).toEqual(campSites(bare));
    }
  });

  it('looks, sinks, waits, hauls after a day with the old knot, and takes the next bundle on the same visit', () => {
    const { g, s } = ready(0, 2);
    const b = POOL_BUNDLES[0];
    expect(usePlace(g, s)).toBe('sink');
    expect(countMat(g.p.inv, b.put.id)).toBe(b.put.qty);
    expect(placeSpent(g, ID)).toBe(true);
    expect(usePlace(g, s)).toBe('done');
    g.s.time += DAY;
    expect(placeSpent(g, ID)).toBe(false);
    expect(poolState(g, ID)).toMatchObject({ sunk: b, days: 1, qty: b.out.qty[0], ripe: false });
    const gold = g.p.gold;
    const xp = g.p.xp[b.skill];
    expect(usePlace(g, s)).toBe('haul');
    expect(countMat(g.p.inv, b.out.id)).toBe(b.out.qty[0]);
    expect(g.p.xp[b.skill]).toBeGreaterThan(xp);
    expect(g.p.gold).toBe(gold + POOL_KNOT_GOLD);
    expect(placeStage(g, ID)).toBe(POOL_KNOT);
    expect(peatmaw(g)).toBeNull();
    // the rope is free at once, and the knot is a one-off
    expect(usePlace(g, s)).toBe('sink');
    g.s.time += DAY;
    expect(usePlace(g, s)).toBe('haul');
    expect(g.p.gold).toBe(gold + POOL_KNOT_GOLD);
  });

  it('left the full count, a bundle gives its most and the Peatmaw comes up; walk away and it sinks back', () => {
    const { g, s } = ready(1);
    const b = POOL_BUNDLES[1];
    expect(usePlace(g, s)).toBe('sink');
    g.s.time += DAY * (POOL_RIPE + 9); // never spoils
    expect(usePlace(g, s)).toBe('haul');
    expect(countMat(g.p.inv, b.out.id)).toBe(b.out.qty[2]);
    const m = peatmaw(g)!;
    expect(m).toMatchObject({ level: PEATMAW_LEVEL, dead: false });
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    g.s.time += 1;
    g.update(1 / 20);
    expect(peatmaw(g)).toBeNull();
  });

  it('data: every bundle and yield is a known material, grows by the day, and is worth more than it cost when ripe', () => {
    for (const b of POOL_BUNDLES) {
      const value = (id: string, n: number) => MAT[id].baseValue * n;
      expect(b.out.qty[0]).toBeLessThan(b.out.qty[1]);
      expect(b.out.qty[1]).toBeLessThan(b.out.qty[2]);
      expect(value(b.out.id, b.out.qty[0])).toBeGreaterThan(value(b.put.id, b.put.qty));
      // and no faucet: under 45 g of base value a day over the full count
      expect(value(b.out.id, b.out.qty[2]) - value(b.put.id, b.put.qty)).toBeLessThan(45 * POOL_RIPE);
    }
  });

  // Ticket W1.2 (spec "Test scenarios")
  it.todo('what goes down: the most full bundles, ties to the first listed, none in full = need and nothing taken');
  it.todo('a save round trip (migrate) keeps the sunk bundle, its day and the knot; a lost day reads as ripe; junk stages do not throw');
  it.todo('offline: catchUp over two days ripens the bundle');
  it.todo('a dead player and one out of reach cannot use it');
  it.todo('the Peatmaw: one at a time, a kill pays its drops and leaves the pool usable, death of the player settles it');
  it.todo('per player: a second character of the realm has a pool of their own (as tests/qa_s33b.test.ts does)');
  it.todo('the badge says the truth in all six states (unfound, wants, will sink, waiting, gaining, tugging)');
});
