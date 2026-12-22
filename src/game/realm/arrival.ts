// Where somebody wakes whose tile no longer walks (docs/design/town/layout.md §5, ticket 7): a house of a hand-drawn town
// now stands where they were saved. Not all of them at one point: each to one of the town's `meet` spots, by their id, so
// every restart chooses the same and no rng is drawn. A new character does not come here (they start at `startAt`).
import { TOWN_X, TOWN_Y } from '../world';
import type { GameWorld } from '../worldlike';
import type { RealmGameWorld } from './harness';
import { townOf } from './town';

/** How far from its meet spot a free tile is sought (tiles either way). */
const REACH = 12;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * The spot for `id`: the nearest walkable tile to their meet spot that nobody in `taken` (tile keys, `world.idx`) stands
 * on; the tile given is added to it. A world whose start has no drawn town: its `startAt` (solo: the town's middle).
 */
export function arrivalSpot(world: GameWorld, id: string, taken?: Set<number>): { x: number; y: number } {
  const start = world.startAt ?? { x: TOWN_X + 0.5, y: TOWN_Y + 0.5 };
  const home = { x: start.x, y: start.y };
  const hub = (world as Partial<RealmGameWorld>).big?.plan.nearestHub(start.x, start.y, true);
  const town = hub && townOf(hub.id);
  if (!town) return home;
  const meet = Object.values(town.plan.meet);
  const [mx, my] = meet[hash(id) % meet.length];
  const cx = hub.x + mx;
  const cy = hub.y + my;
  // outwards on foot from the spot: whatever is found can be walked to from it
  const queue: [number, number][] = [[cx, cy]];
  const seen = new Set([world.idx(cx, cy)]);
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    const k = world.idx(x, y);
    if (!taken?.has(k) && world.walkable(x, y)) {
      taken?.add(k);
      return { x: x + 0.5, y: y + 0.5 };
    }
    for (const [dx, dy] of AROUND) {
      const nx = x + dx;
      const ny = y + dy;
      const n = world.idx(nx, ny);
      if (seen.has(n) || Math.abs(nx - cx) > REACH || Math.abs(ny - cy) > REACH || !world.walkable(nx, ny)) continue;
      seen.add(n);
      queue.push([nx, ny]);
    }
  }
  return home;
}
