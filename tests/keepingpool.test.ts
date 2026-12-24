// The Keeping Pool (docs/design/keeping-pool.md): found, used, worth it, back again, saved.
import { describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { PEATMAW_LEVEL, POOL_BUNDLES, POOL_KNOT, POOL_KNOT_GOLD, POOL_RIPE } from '../src/data/keepingpool';
import { PLACE } from '../src/data/places';
import { levelForXp } from '../src/data/skills';
import { poolBadge } from '../src/render/keepingpool';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { foeTile, peatmaw, poolState } from '../src/game/keepingpool';
import { placeSpent, placeStage, placesTick, rootgrubber, usePlace } from '../src/game/places';
import { campSites } from '../src/game/roadcamps';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { TOWN_X, TOWN_Y, World, type PlaceSite } from '../src/game/world';
import { as, second } from './s33b-kit';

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
      expect(w.decor.filter((d) => d.kind !== 'rag').at(-1)!.kind).toBe('pool'); // (but for the first walks' rags, step 31)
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
  it('what goes down: the most full bundles, ties to the first listed, none in full = need and nothing taken', () => {
    const [hide, oak] = POOL_BUNDLES;
    /** A player who has found the pool, then takes these goods: what the click does, and what went down. */
    const click = (goods: { id: string; qty: number }[]) => {
      const { g, s } = ready(0, 0);
      for (const it of goods) addMat(g.p.inv, it.id, it.qty);
      const bags = JSON.stringify(g.p.inv);
      const stage = placeStage(g, ID);
      const did = usePlace(g, s);
      return { g, did, bags, stage, sunk: poolState(g, ID).sunk };
    };
    expect(click([{ id: hide.put.id, qty: hide.put.qty }, { id: oak.put.id, qty: oak.put.qty * 2 }])).toMatchObject({ did: 'sink', sunk: oak });
    expect(click([{ id: hide.put.id, qty: hide.put.qty }, { id: oak.put.id, qty: oak.put.qty }])).toMatchObject({ did: 'sink', sunk: hide });
    const short = click([{ id: hide.put.id, qty: 3 }]);
    expect(short).toMatchObject({ did: 'need', sunk: null });
    expect(JSON.stringify(short.g.p.inv)).toBe(short.bags);
    expect(placeStage(short.g, ID)).toBe(short.stage);
  });

  it('a save round trip (migrate) keeps the sunk bundle, its day and the knot; a lost day reads as ripe; junk stages do not throw', () => {
    const load = (g: Game) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    const { g, s } = ready(0);
    const b = POOL_BUNDLES[0];
    expect(usePlace(g, s)).toBe('sink');
    expect(poolState(load(g), ID)).toEqual(poolState(g, ID));
    g.s.time += DAY;
    expect(usePlace(g, s)).toBe('haul');
    const hauled = load(g);
    expect(placeStage(hauled, ID)).toBe(POOL_KNOT);
    expect(hauled.s.places!.d).not.toHaveProperty(ID);

    addMat(g.p.inv, b.put.id, b.put.qty);
    expect(usePlace(g, s)).toBe('sink');
    delete g.s.places!.d[ID];
    expect(poolState(g, ID)).toMatchObject({ sunk: b, days: 3, ripe: true });

    for (const stage of [5, 99, 105, 250]) {
      g.s.places!.n![ID] = stage;
      delete g.s.places!.d[ID];
      expect(() => poolState(g, ID), `stage ${stage}`).not.toThrow();
      expect(poolState(g, ID).sunk, `stage ${stage}`).toBeNull();
      addMat(g.p.inv, b.put.id, b.put.qty);
      expect(usePlace(g, s), `stage ${stage}`).toBe('sink');
      expect(poolState(g, ID).sunk, `stage ${stage}`).toBe(b);
    }
  });

  it('offline: catchUp over two days ripens the bundle', () => {
    const { g, s } = ready(0);
    expect(usePlace(g, s)).toBe('sink');
    g.sim.catchUp(2 * DAY);
    expect(poolState(g, ID)).toMatchObject({ sunk: POOL_BUNDLES[0], days: 2, qty: POOL_BUNDLES[0].out.qty[1] });
  });

  it('a dead player and one out of reach cannot use it', () => {
    const { g, s } = ready(0);
    const bags = JSON.stringify(g.p.inv);
    g.p.hp = 0;
    expect(usePlace(g, s)).toBe('none');
    expect(JSON.stringify(g.p.inv)).toBe(bags);
    g.p.hp = g.stats.maxHp;
    g.p.x = s.x + 0.5;
    g.p.y = s.y + 5.5;
    expect(usePlace(g, s)).toBe('far');
    expect(JSON.stringify(g.p.inv)).toBe(bags);
    expect(poolState(g, ID).sunk).toBeNull();
  });

  it('the Peatmaw: one at a time, a kill pays its drops and leaves the pool usable, death of the player settles it', () => {
    const { g, s } = ready(0, 4);
    /** Sink, leave it the full count, haul. */
    const ripeHaul = () => {
      expect(usePlace(g, s)).toBe('sink');
      g.s.time += DAY * POOL_RIPE;
      expect(usePlace(g, s)).toBe('haul');
    };
    ripeHaul();
    const m = peatmaw(g)!;
    expect(m).toBeTruthy();
    ripeHaul();
    expect(peatmaw(g)).toBe(m);
    expect(g.monsters.filter((x) => x.def.id === m.def.id && !x.dead)).toEqual([m]);
    const xp = g.p.xp.combat;
    g.hitMonster(m, 1e6, 'player');
    expect(m.dead).toBe(true);
    expect(peatmaw(g)).toBeNull();
    expect(g.p.xp.combat).toBeGreaterThan(xp);
    expect(g.loot.some((l) => l.entry?.kind === 'mat' && l.entry.id === 'hide')).toBe(true);
    ripeHaul();
    expect(peatmaw(g)).toBeTruthy();
    g.p.hp = 0;
    placesTick(g, true);
    expect(peatmaw(g)).toBeNull();
  });

  it('foes come up beside the player, never under them: Rootgrubber too, from any side, and by a hemmed-in pool', () => {
    const g = game();
    const away = (x: number, y: number) => Math.hypot(x + 0.5 - g.p.x, y + 0.5 - g.p.y);
    for (const id of [ID, 'gw_den']) {
      const s = g.world.places.find((p) => p.id === id)!;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!g.world.walkable(s.x + dx, s.y + dy)) continue;
          Object.assign(g.p, { x: s.x + dx + 0.5, y: s.y + dy + 0.5 });
          const [x, y] = foeTile(g, s.x, s.y);
          expect(g.world.walkable(x, y)).toBe(true);
          expect(away(x, y), `${id} ${dx},${dy}`).toBeGreaterThanOrEqual(1);
          expect(away(x, y), `${id} ${dx},${dy}`).toBeLessThanOrEqual(2.3);
        }
    }
    const den = g.world.places.find((p) => p.id === 'gw_den')!;
    standBy(g, den);
    g.p.xp.combat = 9000;
    expect(usePlace(g, den)).toBe('wake');
    const boar = rootgrubber(g)!;
    expect(Math.hypot(boar.x - g.p.x, boar.y - g.p.y)).toBeGreaterThanOrEqual(1);
    // only the player's own tile and one behind them are open: it comes up behind them; with nothing else, on theirs
    const s = site(g);
    Object.assign(g.p, { x: s.x + 0.5, y: s.y + 1.5 });
    const open = [[s.x, s.y + 1], [s.x, s.y + 2]];
    vi.spyOn(g.world, 'walkable').mockImplementation((x, y) => open.some((o) => o[0] === x && o[1] === y));
    expect(foeTile(g, s.x, s.y)).toEqual(open[1]);
    open.pop();
    expect(foeTile(g, s.x, s.y)).toEqual(open[0]);
    vi.restoreAllMocks();
  });

  it('the Peatmaw is fair: its mark can be walked out of, and a level 15 with no gear can walk away from it', () => {
    const woken = () => {
      const { g, s } = ready(0);
      g.p.xp.combat = 0;
      while (levelForXp(g.p.xp.combat) < 15) g.p.xp.combat += 100;
      g.p.equip = {};
      g.recalc();
      expect(usePlace(g, s)).toBe('sink');
      g.s.time += DAY * POOL_RIPE;
      // (only the Peatmaw: nothing else of the fen joins in)
      for (const sp of g.world.spawners) if (Math.hypot(sp.x - s.x, sp.y - s.y) < 40) sp.max = 0;
      g.monsters = g.monsters.filter((m) => Math.hypot(m.x - s.x, m.y - s.y) > 40);
      g.p.hp = g.stats.maxHp;
      expect(usePlace(g, s)).toBe('haul');
      return { g, m: peatmaw(g)! };
    };
    /** Hesitate 3 s, then walk west for 8: on nine rolls of the dice (one alone goes from .13 to .70 of their health, one in five under .4). */
    const left: number[] = [];
    for (let k = 0; k < 9; k++) {
      const { g } = woken();
      g.r = new RNG(1000 + k * 77);
      for (let i = 0; i < 20 * 11; i++) {
        g.keys = { x: i < 60 ? 0 : -1, y: 0 };
        g.action = null;
        g.update(1 / 20);
      }
      expect(g.p.stats.deaths).toBe(0);
      left.push(g.p.hp / g.stats.maxHp);
    }
    expect(left.sort((a, b) => a - b)[4]).toBeGreaterThan(0.4);
    // the leap: from its mark there is a full crouch to leave, and it lands on nobody, winded
    const { g: h, m } = woken();
    for (let i = 0; i < 20 * 10 && m.leapX === undefined; i++) h.update(1 / 20);
    expect(m.leapX).toBeDefined();
    for (let i = 0; i < 20 * 3 && m.leapX !== undefined; i++) {
      h.keys = { x: i < 8 ? 0 : -1, y: 0 }; // 0.4 s to notice
      h.action = null;
      h.update(1 / 20);
    }
    expect(m.windedUntil ?? 0).toBeGreaterThan(h.now);
    // it lands on a player who stands still, and even then it does not stay hidden under them
    const { g: k, m: n } = woken();
    for (let i = 0; i < 20 * 5; i++) {
      k.action = null;
      k.p.hp = k.stats.maxHp;
      k.update(1 / 20);
      if (n.leapX === undefined) expect(Math.hypot(n.x - k.p.x, n.y - k.p.y), `tick ${i}`).toBeGreaterThanOrEqual(0.9);
    }
    expect(n.leapAt!).toBeGreaterThan(k.now); // (it did leap)
  });

  it('per player: a second character of the realm has a pool of their own (as tests/qa_s33b.test.ts does)', () => {
    const { g, s } = ready(0);
    const b = POOL_BUNDLES[0];
    const other = second(g);
    expect(usePlace(g, s)).toBe('sink');
    as(g, other, () => {
      expect(poolState(g, ID).sunk).toBeNull();
      expect(usePlace(g, s)).toBe('look');
      addMat(g.p.inv, b.put.id, b.put.qty);
      expect(usePlace(g, s)).toBe('sink');
      expect(poolState(g, ID).sunk).toBe(b);
    });
    expect(poolState(g, ID).sunk).toBe(b);
  });

  it('the badge says the truth in all six states (unfound, wants, will sink, waiting, gaining, tugging)', () => {
    const g = game();
    const s = site(g);
    standBy(g, s);
    const line = () => poolBadge(g, s, PLACE[ID])[1];
    const b = POOL_BUNDLES[0];
    expect(line()).toContain('Click to look closer');
    // the first click only looks, whatever the bags hold: the badge must not promise a sink
    addMat(g.p.inv, b.put.id, b.put.qty);
    expect(line()).toContain('Click to look closer');
    removeMat(g.p.inv, b.put.id, b.put.qty);
    expect(usePlace(g, s)).toBe('look');
    expect(line()).toContain('wants');
    addMat(g.p.inv, b.put.id, b.put.qty);
    expect(line()).toContain('Click to sink 4 Rough Hide');
    expect(usePlace(g, s)).toBe('sink');
    expect(line()).toContain('back in');
    g.s.time += DAY;
    expect(line()).toContain('Click to haul up 1 Miretan Leather');
    g.s.time += DAY * 2;
    expect(line()).toContain('tugging');
  });
});
