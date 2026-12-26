// The wild between the towns (docs/design/wild2.md): its tests' shared staging. No assertions here.
import { REALM2_REGIONS } from '../src/data/realm2';
import { xpForLevel } from '../src/data/skills';
import { Game, type Monster } from '../src/game/game';
import { BigWorld } from '../src/game/realm/bigworld';
import { realm2Chunk } from '../src/game/realm/chunk';
import { realm2Anchors } from '../src/game/realm/content';
import { realm2Plan, type RealmPlan } from '../src/game/realm/plan';
import { spawnRealm2 } from '../src/game/regionals';
import { newGame } from '../src/game/save';
import { T, World } from '../src/game/world';
import { peopled } from './r2live-kit';

const SEED = 5151;

/** Open ground in the Greenwood, its trees and rocks cleared (each game has its own copy of the world). */
function wildSpot(g: Game, hw = 12, hh = 6): [number, number] {
  const w = g.world as World;
  const ground = (x: number, y: number) => ![T.WATER, T.DEEP, T.WALL, T.LAVA].includes(w.tile(x, y)) && !w.safeAt(x, y) && w.zoneAt(x, y) === 1;
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== 1) continue;
    let ok = true;
    for (let dy = -hh; dy <= hh && ok; dy++) for (let dx = -hw; dx <= hw && ok; dx++) ok = ground(sp.x + dx, sp.y + dy);
    if (!ok) continue;
    for (let dy = -hh; dy <= hh; dy++) for (let dx = -hw; dx <= hw; dx++) w.solid[w.idx(sp.x + dx, sp.y + dy)] = 0;
    return [sp.x + 0.5, sp.y + 0.5];
  }
  throw new Error('no open spot');
}

/** `n` of a kind on open ground, untroubled, and the player `dx` tiles east of the first. */
export function setup(id: string, dx: number, n = 1) {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  const [x, y] = wildSpot(g);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(60);
  g.quietGround = () => false;
  const herd: Monster[] = [];
  for (let k = 0; k < n; k++) {
    const m = spawnRealm2(g, id, x - k, y);
    m.spawner = 3; // (of one haunt: one round for all of them)
    m.hp = m.maxHp = 1e7;
    herd.push(m);
  }
  return { g, m: herd[0], herd, x, y };
}
export function tick(g: Game, secs: number, each?: () => void, dt = 0.02) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
  }
}

/** One player by a place of the live realm, no beasts about, and what the page is told. */
export function by(id: string) {
  const g = peopled(0);
  g.monsters.length = 0;
  const heard: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  const at = g.world.placeSpot!(id, true)!;
  g.p.x = at.x + 0.5;
  g.p.y = at.y + 1.5;
  g.world.follow?.(g.p.x, g.p.y, 99);
  g.p.inv.fill(null);
  return { g, heard, site: g.world.places.find((p) => p.id === id)! };
}

const plans = new Map<number, { plan: RealmPlan; big: BigWorld }>();
/** How a place of the wild stands on a seed: its spot, what is round it, and the walk to it from its hub's gate. */
export function standing(seed: number, id: string, hub: string) {
  let p = plans.get(seed);
  if (!p) {
    const plan = realm2Plan(seed);
    plans.set(seed, (p = { plan, big: new BigWorld(plan) }));
  }
  const { plan, big } = p;
  const anchor = realm2Anchors(plan).find((a) => a.id === id)!;
  const h = plan.hub(hub as never)!;
  const at = realm2Chunk(plan, anchor.x >> 6, anchor.y >> 6).sites.find((s) => s.id === id)!;
  const foot = [[0, 1], [0, 2], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1]].map(([dx, dy]) => [at.x + dx, at.y + dy]).find(([x, y]) => big.walkable(x, y))!;
  const street = [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((r) => [[r, 0], [-r, 0], [0, r], [0, -r]]).map(([dx, dy]) => [h.x + dx, h.y + dy]).find(([x, y]) => big.walkable(x, y))!;
  let road = false;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) road ||= [T.ROAD, T.BRIDGE].includes(big.tile(at.x + dx, at.y + dy));
  return {
    x: at.x,
    y: at.y,
    land: REALM2_REGIONS[plan.regionAt(at.x, at.y)].id,
    band: big.bandAt(at.x, at.y),
    far: Math.hypot(at.x - h.x, at.y - h.y),
    road,
    walk: big.findPath(street[0], street[1], foot[0], foot[1], 2_000_000),
  };
}
