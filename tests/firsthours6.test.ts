import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { MAP_H, MAP_W, TOWN_X, TOWN_Y, World, type PlaceSite } from '../src/game/world';
import { BEE_FIRST_GOLD, BEE_SMOKE, BEE_STING, PLACE, PLACES, PLACE_LINES } from '../src/data/places';
import { countMat } from '../src/game/inventory';
import { PLACE_REF, placeSpent, placeStage, placesRuntime, placesSimTick, usePlace } from '../src/game/places';
import { beeTreeRows, placeBadge, placeHeight } from '../src/render/places';
import { RECIPES } from '../src/data/recipes';
import { NODE_DEFS } from '../src/data/items';
import { campSites } from '../src/game/roadcamps';
import { placeAt } from '../src/game/places';
import { newHoverHit, pickHover } from '../src/render/hover';

const SEED = 3141;
const ID = 'gw_beetree';
const game = (seed = SEED) => new Game(newGame('Tester', seed), seed);
const DAY = 24 * 3600;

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
const site = (g: Game) => g.world.places.find((p) => p.id === ID)!;
const reload = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);

describe('First hours 6: the Bee Tree', () => {
  it('stands in the Greenwood by a pine stand, reachable by the pathfinder, on several seeds', () => {
    const def = PLACE[ID];
    expect(def.grove?.node).toBe('tree_pine');
    expect(NODE_DEFS.some((n) => n.id === def.grove!.node)).toBe(true);
    // (finding no room is fine on a crowded seed, as for the late places: it is simply absent there)
    let hosted = 0;
    for (const seed of [WORLD_SEED, SEED, 4242, 7, 99]) {
      const w = new World(seed);
      const s = w.places.find((p) => p.id === ID);
      if (seed === WORLD_SEED) expect(s).toBeTruthy();
      if (!s) continue;
      hosted++;
      expect(w.zoneAt(s!.x, s!.y)).toBe(1);
      const pine = w.nodes.filter((n) => n.def.id === 'tree_pine').map((n) => Math.hypot(n.x - s!.x, n.y - s!.y));
      expect(Math.min(...pine)).toBeLessThanOrEqual(def.grove!.r[1] + 0.5);
      const ap = w.approachTile(s!.x, s!.y, TOWN_X, TOWN_Y)!;
      expect(ap).toBeTruthy();
      expect(w.findPath(TOWN_X, TOWN_Y, ap[0], ap[1], 400000)?.length, `path on seed ${seed}`).toBeGreaterThan(0);
      // it is solid and cuts no path: everything reachable from town stays reachable
      expect(flood(w)[ap[1] * MAP_W + ap[0]]).toBe(1);
      expect(w.walkable(s!.x, s!.y)).toBe(false);
    }
    expect(hosted).toBeGreaterThanOrEqual(3);
  });

  it('is placed last: the other places and the decor before it are where they were', () => {
    const w = new World(WORLD_SEED);
    // (but for the later steps: 30, the Keeping Pool, and 31, the first walks' rags)
    expect(w.places.filter((p) => PLACE[p.id].grove?.step !== 30).at(-1)!.id).toBe(ID);
    expect(w.decor.filter((d) => d.kind !== 'pool' && d.kind !== 'rag').at(-1)!.kind).toBe('hive');
    // the Greenwood's first four keep their own step (14)
    expect(w.places.slice(0, 4).map((p) => p.id)).toEqual(['gw_lookout', 'gw_cairn', 'gw_cache', 'gw_den']);
    expect(PLACES.filter((p) => p.id === ID)).toHaveLength(1);
    // the live realm's road campsites are the same with or without it
    const bare = new World(WORLD_SEED);
    const s = bare.places.find((p) => p.id === ID)!;
    bare.solid[bare.idx(s.x, s.y)] = 0;
    bare.reach[bare.idx(s.x, s.y)] = 1;
    bare.decor = bare.decor.filter((d) => d.kind !== 'hive');
    bare.places = bare.places.filter((q) => q.id !== ID);
    expect(campSites(bare)).toEqual(campSites(w));
  });

  it('a click and the hover find it', () => {
    const g = game();
    const s = site(g);
    expect(placeAt(g, s.x, s.y)).toBe(s);
    expect(placeAt(g, s.x, s.y - 1)).toBe(s);
    expect(pickHover(g, s.x + 0.5, s.y + 0.5, newHoverHit())).toMatchObject({ kind: 'gather', obj: s });
  });

  it('bare-handed: a comb and stings (never below 1 health), then spent for the day', () => {
    const g = game();
    const s = site(g);
    standBy(g, s);
    g.p.hp = g.stats.maxHp;
    expect(placeBadge(g, s)[1]).toContain('get stung');
    expect(usePlace(g, s)).toBe('stung');
    expect(countMat(g.p.inv, 'honeycomb')).toBe(1);
    expect(countMat(g.p.inv, 'beeswax')).toBe(0);
    expect(g.p.hp).toBe(g.stats.maxHp - Math.round(g.stats.maxHp * BEE_STING));
    expect(placeSpent(g, ID)).toBe(true);
    expect(usePlace(g, s)).toBe('done');
    // the next day, at 1 health: the stings never kill
    g.s.time += DAY;
    g.p.hp = 1;
    expect(usePlace(g, s)).toBe('stung');
    expect(g.p.hp).toBe(1);
    expect(g.p.hp > 0).toBe(true);
  });

  it('smoked with green pine: comb and wax, the honey-hunter pouch once, and the wax makes an early salve', () => {
    const g = game();
    const s = site(g);
    standBy(g, s);
    g.giveMat('player', BEE_SMOKE.id, BEE_SMOKE.qty * 2);
    const gold = g.p.gold;
    const hp = (g.p.hp = g.stats.maxHp);
    expect(usePlace(g, s)).toBe('smoke');
    expect(g.p.hp).toBe(hp);
    expect(countMat(g.p.inv, BEE_SMOKE.id)).toBe(BEE_SMOKE.qty);
    expect(countMat(g.p.inv, 'honeycomb')).toBe(1);
    expect(countMat(g.p.inv, 'beeswax')).toBe(2);
    expect(g.p.gold).toBe(gold + BEE_FIRST_GOLD);
    expect(placeStage(g, ID)).toBe(1);
    // a reload keeps the day's use and the pouch taken
    const g2 = reload(g);
    expect(placeSpent(g2, ID)).toBe(true);
    g2.s.time += DAY;
    const s2 = site(g2);
    standBy(g2, s2);
    const gold2 = g2.p.gold;
    expect(usePlace(g2, s2)).toBe('smoke');
    expect(g2.p.gold).toBe(gold2); // the pouch is a one-off
    expect(countMat(g2.p.inv, 'beeswax')).toBe(4);
    // the wax feeds an early alchemy recipe that uses what the pouch held
    const salve = RECIPES.find((r) => r.id === 'brew_waxsalve')!;
    expect(salve.level).toBeLessThanOrEqual(10);
    expect(salve.inputs.map((i) => i.id)).toContain('beeswax');
  });

  it('adventurers walk out for honey: a comb in their bags, lines only from the visit', () => {
    const g = game();
    g.sim.catchUp(1800);
    const on = g.s.agents.filter((a) => a.online);
    for (const a of on) {
      a.task = { kind: 'idle', until: g.now + 9999 };
      g.sim.rt.get(a.id)!.path = [];
      a.x = TOWN_X + 0.5;
      a.y = TOWN_Y + 0.5;
    }
    const rt = placesRuntime(g);
    const s = site(g);
    let v;
    for (let k = 0; k < 60 && !v; k++) {
      rt.nextVisitAt = 0;
      placesSimTick(g);
      v = g.s.agents.find((a) => a.task.ref === PLACE_REF && a.task.tx === s.x && a.task.ty === s.y);
      if (!v) for (const a of g.s.agents.filter((a) => a.task.ref === PLACE_REF)) a.task = { kind: 'idle', until: g.now + 9999 };
    }
    expect(v).toBeTruthy();
    const before = v!.bag.honeycomb ?? 0;
    for (let i = 0; i < 20 * 120 && v!.task.ref === PLACE_REF && v!.online; i++) {
      rt.nextVisitAt = g.now + 999;
      g.update(1 / 20);
      if (rt.done.get(v!.id)) break;
    }
    expect(rt.done.get(v!.id)).toBe(ID);
    expect(v!.bag.honeycomb ?? 0).toBe(before + 1);
    expect(rt.combs).toBe(1);
    const lines = g.chat.filter((m) => PLACE_LINES[ID].includes(m.text));
    expect(lines.length).toBeLessThanOrEqual(1);
  });

  it('draws as a standing sprite (bees busier once crossed)', () => {
    const calm = beeTreeRows(0, false).join('');
    const cross = beeTreeRows(0, true).join('');
    expect((cross.match(/y/g) ?? []).length).toBeGreaterThan((calm.match(/y/g) ?? []).length);
    for (const r of beeTreeRows(1, true)) expect(r.length).toBe(beeTreeRows(1, true)[0].length);
    expect(placeHeight(ID)).toBeGreaterThan(1);
  });
});
