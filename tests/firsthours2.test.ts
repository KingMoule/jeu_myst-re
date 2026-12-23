import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { MAP_H, MAP_W, TOWN_X, TOWN_Y, World, type PlaceSite } from '../src/game/world';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { GOAL_TARGETS, currentGoal, findGoalTarget } from '../src/game/goalmarker';
import { delveEntrance } from '../src/game/dungeon';
import { BASE, BOONS, MAT } from '../src/data/items';
import { CACHE_GOLD, CACHE_GOODS, CAIRN_BOON, PLACE, PLACES, PLACE_LINES, ROOTGRUBBER, placeZone } from '../src/data/places';
import { countMat } from '../src/game/inventory';
import { RUIN_DAY } from '../src/game/ruins';
import {
  PLACE_REF,
  ROOTGRUBBER_ADVISED,
  SLEEP_RANGE,
  cairnStones,
  compass,
  ensurePlaces,
  lookoutView,
  markerSpots,
  placeAt,
  placeFound,
  placeSeen,
  placeSite,
  placesCoarse,
  placesRuntime,
  placesSimTick,
  placesTick,
  rootgrubber,
  usePlace,
} from '../src/game/places';
import { CAIRNS, DEN, LOOKOUT, STUMPS, cairnTier } from '../src/render/places';
import { newHoverHit, pickHover } from '../src/render/hover';

const SEED = 3141;
/** The Greenwood's places (First hours 3 added more in the outer zones: tests/firsthours3.test.ts; First hours 6's
 * grove places, placed by what grows around them, have their own tests: tests/firsthours6.test.ts). */
const GREENWOOD = PLACES.filter((p) => placeZone(p) === 1 && !p.grove);
const greenwood = (w: World) => w.places.filter((p) => placeZone(PLACE[p.id]) === 1 && !PLACE[p.id].grove);
const OLD_GOALS = ['chop', 'slime', 'post', 'fish', 'cook', 'herbs', 'brew', 'quaff', 'mine', 'smelt', 'gear', 'disenchant', 'repair', 'c10', 'mire', 'rift', 'colossus', 'heartbrew', 'rich', 'total100'];

/** Tiles reachable from the town square by orthogonal steps; `open` tiles count as walkable. */
function flood(w: World, open?: Set<number>): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = (y + dy) * MAP_W + x + dx;
      if ((!w.walkable(x + dx, y + dy) && !open?.has(ni)) || seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

/** Stand on the open tile next to a place (as a click would walk there). */
function standBy(g: Game, site: PlaceSite) {
  const [x, y] = g.world.approachTile(site.x, site.y, site.x, site.y + 3)!;
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}

const game = (seed = SEED) => new Game(newGame('Tester', seed), seed);

describe('First hours 2: Greenwood places', () => {
  for (const seed of [WORLD_SEED, 4242, 7]) {
    it(`seed ${seed}: every place stands near town in the Greenwood, cutting no path`, () => {
      const w = new World(seed);
      expect(greenwood(w).map((p) => p.id)).toEqual(GREENWOOD.map((p) => p.id));
      const reach = flood(w);
      for (const p of greenwood(w)) {
        const def = PLACE[p.id];
        const d = Math.hypot(p.x - TOWN_X, p.y - TOWN_Y);
        expect(d).toBeGreaterThanOrEqual(def.ring[0] - 1);
        expect(d).toBeLessThanOrEqual(def.ring[1] + 1);
        expect(w.zoneAt(p.x, p.y)).toBe(1);
        expect(w.walkable(p.x, p.y)).toBe(false);
        expect(w.decor.filter((x) => x.x === p.x && x.y === p.y).map((x) => x.kind)).toEqual([def.kind]);
        expect(w.nodeAt.has(w.idx(p.x, p.y))).toBe(false);
        // reachable from town: some neighbour is open ground the town reaches
        const ap = w.approachTile(p.x, p.y, TOWN_X, TOWN_Y)!;
        expect(ap).not.toBeNull();
        expect(reach[w.idx(ap[0], ap[1])]).toBe(1);
      }
      // the solid pieces wall nothing off
      const without = flood(w, new Set(w.places.map((p) => w.idx(p.x, p.y))));
      let cut = 0;
      for (let i = 0; i < reach.length; i++) if (without[i] && !reach[i] && w.walkable(i % MAP_W, (i / MAP_W) | 0)) cut++;
      expect(cut).toBe(0);
      // well apart from each other
      for (const a of greenwood(w)) for (const b of greenwood(w)) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(14);
      // the cairn keeps to the roadside
      const c = w.places.find((p) => p.id === 'gw_cairn')!;
      let road = false;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) road ||= w.tile(c.x + dx, c.y + dy) === 1;
      expect(road).toBe(true);
    });
  }

  it('is deterministic, and each world owns its copy', () => {
    const a = new World(4242);
    const b = new World(4242);
    expect(a.places).toEqual(b.places);
    a.places[0].x = -1;
    expect(new World(4242).places[0].x).not.toBe(-1);
  });

  it('sprites have even rows (no sheared pixels)', () => {
    for (const rows of [LOOKOUT, DEN, ...CAIRNS, ...STUMPS]) expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    expect(cairnTier(0)).toBe(0);
    expect(cairnTier(60)).toBe(1);
    expect(cairnTier(10_000)).toBe(2);
  });

  it('a click (and the hover) finds the place; walking there uses it', () => {
    const g = game();
    const site = placeSite(g, 'gw_cache')!;
    expect(placeAt(g, site.x, site.y)).toBe(site);
    expect(pickHover(g, site.x + 0.5, site.y + 0.5, newHoverHit())).toMatchObject({ kind: 'gather', obj: site });
    const look = placeSite(g, 'gw_lookout')!;
    expect(placeAt(g, look.x, look.y - 2)).toBe(look); // the tall lookout picks above its own tile too
    // walk from a few tiles off
    const [ax, ay] = g.world.approachTile(site.x, site.y, site.x, site.y + 3)!;
    g.p.x = ax + 0.5;
    g.p.y = ay + 3.5;
    if (!g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))) standBy(g, site);
    g.clickWorld(site.x + 0.5, site.y + 0.5);
    expect(g.action?.type).toBe('place');
    for (let i = 0; i < 200 && !placeFound(g, 'gw_cache'); i++) g.update(1 / 20);
    expect(placeFound(g, 'gw_cache')).toBe(true);
  });

  it('the lookout: the first climb pins every place on the map; each climb reports real things', () => {
    const g = game();
    const site = placeSite(g, 'gw_lookout')!;
    standBy(g, site);
    const far = { ...site };
    g.p.x += 10; // too far
    expect(usePlace(g, far)).toBe('far');
    standBy(g, site);
    const msgs = g.chat.length;
    expect(usePlace(g, site)).toBe('climb');
    expect(placeFound(g, 'gw_lookout')).toBe(true);
    for (const p of GREENWOOD) expect(placeSeen(g, p.id)).toBe(true);
    for (const p of PLACES) if (placeZone(p) !== 1) expect(placeSeen(g, p.id)).toBe(false); // the Greenwood's corners only
    expect(placeFound(g, 'gw_cache')).toBe(false);
    const lines = g.chat.slice(msgs).map((m) => m.text);
    expect(lines.some((t) => t.includes('Old Lookout'))).toBe(true);
    // the unfound places are pointed out by direction
    const view = lookoutView(g, site);
    const cache = placeSite(g, 'gw_cache')!;
    expect(view.some((t) => t.includes('hollow stump') && t.includes(compass(site.x + 0.5, site.y + 0.5, cache.x + 0.5, cache.y + 0.5)))).toBe(true);
    // a rift seen from the top
    g.s.rift.active = true;
    g.s.rift.x = site.x + 40;
    g.s.rift.y = site.y;
    expect(lookoutView(g, site)[0]).toBe('Rift light flickers far to the east.');
    expect(usePlace(g, site)).toBe('climb');
    expect(ensurePlaces(g.s).found.filter((x) => x === 'gw_lookout').length).toBe(1);
  });

  it('compass words follow the map (y grows southward)', () => {
    expect(compass(0, 0, 5, 0)).toBe('east');
    expect(compass(0, 0, 0, 5)).toBe('south');
    expect(compass(0, 0, -5, -5)).toBe('north-west');
    expect(compass(0, 0, 3, -3)).toBe('north-east');
  });

  it("the hollow stump: the poacher's sack once per character", () => {
    const g = game();
    const site = placeSite(g, 'gw_cache')!;
    standBy(g, site);
    const gold = g.p.gold;
    expect(usePlace(g, site)).toBe('found');
    expect(g.p.gold).toBe(gold + CACHE_GOLD);
    for (const it of CACHE_GOODS) expect(countMat(g.p.inv, it.id)).toBe(it.qty);
    expect(g.s.ledger.goldIn.places).toBe(CACHE_GOLD);
    expect(usePlace(g, site)).toBe('done');
    expect(g.p.gold).toBe(gold + CACHE_GOLD);
    expect(countMat(g.p.inv, 'snare_braided')).toBe(1);
  });

  it("the cairn: a stone each realm day for the Safe Road boon, and the realm's count grows", () => {
    const g = game();
    g.s.time = RUIN_DAY * 3 + 50;
    const site = placeSite(g, 'gw_cairn')!;
    standBy(g, site);
    const armor = g.stats.armor;
    expect(usePlace(g, site)).toBe('stone');
    expect(cairnStones(g)).toBe(1);
    expect(g.p.tonics!.some((t) => t.id === CAIRN_BOON && t.until > g.now)).toBe(true);
    expect(g.stats.armor).toBeGreaterThan(armor);
    expect(BOONS[CAIRN_BOON].buff.stat).toBe('armorPct');
    expect(usePlace(g, site)).toBe('done');
    expect(cairnStones(g)).toBe(1);
    g.s.time += RUIN_DAY;
    expect(usePlace(g, site)).toBe('stone');
    expect(cairnStones(g)).toBe(2);
    expect(g.p.tonics!.filter((t) => t.id === CAIRN_BOON).length).toBe(1);
  });

  it('Old Rootgrubber sleeps until a click on his wallow wakes him; he settles when left, and pays out once', () => {
    const g = game();
    const den = placeSite(g, 'gw_den')!;
    g.monsters = [];
    g.p.xp.combat = 4000; // Combat 6
    standBy(g, den);
    for (let i = 0; i < 20; i++) g.update(1 / 20);
    expect(rootgrubber(g)).toBeNull(); // walking (or gathering) by never wakes him
    expect(placeSeen(g, 'gw_den')).toBe(true);
    expect(usePlace(g, den)).toBe('wake');
    const boar = rootgrubber(g)!;
    expect(boar).toBeTruthy();
    expect(boar.name).toBe(ROOTGRUBBER.name);
    expect(boar.place).toBe('gw_den');
    expect(boar.target).toBe('player');
    expect(usePlace(g, den)).toBe('none'); // already awake
    // walk away: it settles back into the wallow
    g.p.x = den.x + SLEEP_RANGE + 2;
    placesTick(g, true);
    expect(rootgrubber(g)).toBeNull();
    expect(boar.dead).toBe(true);
    expect(placeFound(g, 'gw_den')).toBe(false);
    // back again: wake and beat it
    standBy(g, den);
    expect(usePlace(g, den)).toBe('wake');
    const b2 = rootgrubber(g)!;
    expect(b2).not.toBe(boar);
    const had = new Set(g.p.inv);
    g.hitMonster(b2, b2.maxHp * 10, 'player');
    expect(b2.dead).toBe(true);
    expect(placeFound(g, 'gw_den')).toBe(true);
    const got = g.p.inv.filter((e) => e && !had.has(e));
    // (a weapon of the kind in hand, in the bags at once: a reload before a pickup lost it for good)
    const kind = BASE[g.p.equip.weapon?.base ?? '']?.weapon ?? 'sword';
    expect(got.some((e) => e!.kind === 'item' && e!.item.rarity >= 1 && BASE[e!.item.base].weapon === kind)).toBe(true);
    // never again for this character
    expect(usePlace(g, den)).toBe('done');
    expect(rootgrubber(g)).toBeNull();
  });

  it('an under-levelled character is warned first; a second click wakes him anyway', () => {
    const g = game();
    const den = placeSite(g, 'gw_den')!;
    expect(g.level('combat')).toBeLessThan(ROOTGRUBBER_ADVISED);
    standBy(g, den);
    expect(usePlace(g, den)).toBe('warn');
    expect(rootgrubber(g)).toBeNull();
    expect(usePlace(g, den)).toBe('wake');
    expect(rootgrubber(g)).toBeTruthy();
  });

  it('Old Rootgrubber taken by someone else pays the player nothing and can be woken again', () => {
    const g = game();
    g.p.xp.combat = 4000;
    const den = placeSite(g, 'gw_den')!;
    standBy(g, den);
    usePlace(g, den);
    const b = rootgrubber(g)!;
    const agent = g.s.agents[0];
    g.hitMonster(b, b.maxHp * 10, agent.id);
    expect(placeFound(g, 'gw_den')).toBe(false);
    expect(rootgrubber(g)).toBeNull();
    expect(usePlace(g, den)).toBe('wake');
  });

  it('a Combat 6 character in starter kit, eating their fish, can beat Old Rootgrubber', () => {
    let wins = 0;
    for (const seed of [11, 12, 13, 14, 15]) {
      const g = game(seed);
      g.p.xp.combat = 4000; // Combat 6
      g.recalc();
      g.p.hp = g.stats.maxHp;
      const den = placeSite(g, 'gw_den')!;
      g.monsters = [];
      standBy(g, den);
      usePlace(g, den);
      const b = rootgrubber(g)!;
      g.action = { type: 'attack', monster: b };
      let t = 0;
      for (; t < 240 && !b.dead && g.p.stats.deaths === 0; t += 1 / 20) {
        g.update(1 / 20);
        if ((Math.floor(t * 20) % 40) === 0) g.useAbility(0);
        if (g.p.hp < g.stats.maxHp * 0.35) g.quickEat();
        if (!g.action && !b.dead) g.action = { type: 'attack', monster: b };
      }
      if (b.dead && placeFound(g, 'gw_den')) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(4);
  });

  it('old saves load without places; damaged entries are repaired', () => {
    const s = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    expect(migrate(JSON.parse(JSON.stringify(s))).places).toBeUndefined();
    s.places = { found: ['gw_cache', 'nope', 'gw_cache', 3], seen: 'x', d: { gw_cairn: NaN, bogus: 2, gw_lookout: 4 }, stones: -5 };
    const m = migrate(s);
    expect(m.places).toEqual({ found: ['gw_cache'], seen: [], d: { gw_lookout: 4 }, stones: 0 });
    const g = new Game(m, SEED);
    expect(placeFound(g, 'gw_cache')).toBe(true);
  });
});

describe('First hours 2: goals', () => {
  it('keeps every released goal id and links new ones to real goals', () => {
    const ids = GOALS.map((g) => g.id);
    expect(ids.slice(0, OLD_GOALS.length)).toEqual(OLD_GOALS);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GOALS) {
      if (g.requires) expect(ids).toContain(g.requires);
      if (g.after) expect(ids).toContain(g.after);
      expect(g.reward).toBeGreaterThan(0);
    }
    // the guided path holds every goal once, and the old goals keep their old order along it
    expect(GOAL_ORDER.length).toBe(GOALS.length);
    expect(new Set(GOAL_ORDER).size).toBe(GOALS.length);
    expect(GOAL_ORDER.map((g) => g.id).filter((id) => OLD_GOALS.includes(id))).toEqual(OLD_GOALS);
    // new early goals reward modestly
    for (const id of ['sell', 'plank', 'lookout', 'cache', 'seeds', 'snare', 'cairn', 'rootgrubber']) expect(GOALS.find((g) => g.id === id)!.reward).toBeLessThanOrEqual(40);
  });

  it('leads a new character through more of the game', () => {
    const path: string[] = [];
    const done: string[] = [];
    for (let i = 0; i < GOALS.length; i++) {
      const g = currentGoal(done)!;
      path.push(g.id);
      done.push(g.id);
    }
    expect(currentGoal(done)).toBeUndefined();
    // (Gathering 2's lore goal follows the planks: thirty harvests of one kind)
    expect(path.slice(0, 15)).toEqual(['chop', 'slime', 'post', 'sell', 'plank', 'lore', 'fish', 'cook', 'lookout', 'cache', 'seeds', 'snare', 'herbs', 'brew', 'quaff']);
    expect(path.indexOf('cairn')).toBe(path.indexOf('quaff') + 1);
    expect(path.indexOf('rootgrubber')).toBe(path.indexOf('smelt') + 1);
    expect(path.indexOf('stair')).toBe(path.indexOf('repair') + 1);
  });

  it('every new goal with a place in the world has a marker target there', () => {
    const g = game();
    const spots = markerSpots(g.world);
    expect(spots.map((s) => s.kind)).toEqual(expect.arrayContaining(['gw_lookout', 'gw_cache', 'gw_cairn', 'gw_den', 'warren', 'stair']));
    expect(markerSpots(g.world)).toBe(spots); // built once per world
    const [ex, ey] = delveEntrance(g.world);
    expect(spots.find((s) => s.kind === 'stair')).toMatchObject({ x: ex + 0.5, y: ey + 0.5 });
    for (const id of ['sell', 'plank', 'lookout', 'cache', 'seeds', 'snare', 'cairn', 'rootgrubber', 'stair']) {
      expect(GOAL_TARGETS[id], id).toBeTruthy();
      const t = findGoalTarget(id, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots });
      expect(t, id).not.toBeNull();
    }
    const t = findGoalTarget('lookout', { px: 0, py: 0, nodes: [], stations: [], monsters: [], spots })!;
    expect(t).toMatchObject({ kind: 'spot', ref: 'gw_lookout', label: 'The Old Lookout' });
    // the nearest warren wins
    const w = findGoalTarget('snare', { px: g.p.x, py: g.p.y, nodes: [], stations: [], monsters: [], spots })!;
    const near = Math.min(...spots.filter((s) => s.kind === 'warren').map((s) => Math.hypot(s.x - g.p.x, s.y - g.p.y)));
    expect(w.dist).toBeCloseTo(near);
  });

  it('an old save with every old goal done gets the new ones fresh, finishing what it already did in one toast', () => {
    const g = game();
    g.p.goalsDone = [...OLD_GOALS];
    g.p.xp.woodcraft = 5000;
    g.p.xp.cultivation = 5000;
    g.p.stats.goldEarned = 80_000;
    g.p.deepest = 6;
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    const gold = g.p.gold;
    g.checkGoals();
    expect(g.p.goalsDone.slice(0, OLD_GOALS.length)).toEqual(OLD_GOALS);
    for (const id of ['sell', 'plank', 'seeds', 'stair']) expect(g.p.goalsDone).toContain(id);
    for (const id of ['lookout', 'cache', 'snare', 'cairn', 'rootgrubber']) expect(g.p.goalsDone).not.toContain(id);
    expect(toasts).toEqual(['4 goals complete (+115g)']);
    expect(g.p.gold).toBe(gold + 115);
    // the panel now points the veteran at the new places (after Gathering 2's lore goal, slotted after the planks:
    // lore is not counted back from old harvests)
    expect(currentGoal(g.p.goalsDone)?.id).toBe('lore');
    expect(currentGoal([...g.p.goalsDone, 'lore'])?.id).toBe('lookout');
  });

  it('a sale (vendor or market) counts for the sell goal', () => {
    const g = game();
    g.p.goalsDone = ['chop', 'slime', 'post'];
    expect(currentGoal(g.p.goalsDone)?.id).toBe('sell');
    const slot = g.p.inv.findIndex((e) => e?.kind === 'mat');
    g.sellToVendor(slot);
    expect(g.p.stats.sales).toBe(1);
    expect(g.p.goalsDone).toContain('sell');
    g.credit('player', 10, 'market sale');
    g.credit('player', 10, 'refund');
    expect(g.p.stats.sales).toBe(2);
  });

  it('goals that finish away from any action are picked up within a few seconds', () => {
    const g = game();
    g.p.goalsDone = ['chop', 'slime', 'post', 'fish', 'cook'];
    g.p.snares = [{ w: 0, at: Date.now() }];
    for (let i = 0; i < 70; i++) g.update(1 / 20);
    expect(g.p.goalsDone).toContain('snare');
  });

  it('the place goals follow the places', () => {
    const g = game();
    g.p.goalsDone = ['chop', 'slime', 'post', 'fish', 'cook'];
    for (const id of ['gw_lookout', 'gw_cache', 'gw_cairn']) {
      const site = placeSite(g, id)!;
      standBy(g, site);
      usePlace(g, site);
    }
    expect(g.p.goalsDone).toEqual(expect.arrayContaining(['lookout', 'cache', 'cairn']));
  });
});

describe('First hours 2: adventurers at the places', () => {
  it('an idle adventurer walks out to the cairn or the lookout and does the thing once', () => {
    const g = game();
    g.sim.catchUp(1800);
    // everyone online idles in town
    const on = g.s.agents.filter((a) => a.online);
    expect(on.length).toBeGreaterThan(0);
    for (const a of on) {
      a.task = { kind: 'idle', until: g.now + 9999 };
      g.sim.rt.get(a.id)!.path = [];
      a.x = TOWN_X + 0.5;
      a.y = TOWN_Y + 0.5;
    }
    const rt = placesRuntime(g);
    rt.nextVisitAt = 0;
    placesSimTick(g);
    const v = g.s.agents.find((a) => a.task.ref === PLACE_REF)!;
    expect(v).toBeTruthy();
    expect(rt.visits).toBe(1);
    const site = g.world.places.find((p) => p.x === v.task.tx && p.y === v.task.ty)!;
    expect(['gw_cairn', 'gw_lookout', 'gw_beetree']).toContain(site.id);
    const stones = cairnStones(g);
    for (let i = 0; i < 20 * 60 && v.task.ref === PLACE_REF && v.online; i++) {
      rt.nextVisitAt = g.now + 999; // only this one visit
      g.update(1 / 20);
      if (rt.done.get(v.id)) break;
    }
    expect(rt.done.get(v.id)).toBe(site.id);
    expect(Math.hypot(v.x - site.x - 0.5, v.y - site.y - 0.5)).toBeLessThan(3);
    if (site.id === 'gw_cairn') expect(cairnStones(g)).toBe(stones + 1);
    // lines about the places only come from such visits
    const lines = g.chat.filter((m) => [...PLACE_LINES.gw_cairn, ...PLACE_LINES.gw_lookout].some((l) => m.text === l.replace('{n}', String(cairnStones(g)))));
    expect(lines.length).toBeLessThanOrEqual(1);
  });

  it('nobody visits while the realm is quiet; the offline catch-up keeps laying stones', () => {
    const g = game();
    const before = cairnStones(g);
    placesCoarse(g, 3600);
    expect(cairnStones(g)).toBe(before + 6);
    placesCoarse(g, 300);
    placesCoarse(g, 300);
    expect(cairnStones(g)).toBe(before + 7);
    // a fresh realm already has stones from the hours before the player arrived
    const h = game(77);
    h.sim.catchUp(2 * 3600);
    expect(cairnStones(h)).toBeGreaterThanOrEqual(10);
  });

  it('material ids in the cache exist', () => {
    for (const it of CACHE_GOODS) expect(MAT[it.id], it.id).toBeTruthy();
  });
});
