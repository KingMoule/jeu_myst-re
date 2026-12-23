// Where the waysiders are (docs/design/first-lands.md §3): as the residents' `whereIs`, a pure function of the ground and the
// wall clock. The server and every page ask it with the same clock: nothing is sent, nothing ticks. DOM-free.
import { WAYSIDERS, type WaysideId, type WaysidePose } from '../../data/waysiders';
import { dayPhase } from '../../render/daylight';
import { residentsTown } from '../townkit';
import type { Game } from '../game';
import { DAWN_AT, NIGHT_AT, TOWNSFOLK_PACE, type Whereabouts } from './townsfolk';

export interface WaysideAt extends Whereabouts {
  pose: WaysidePose;
  /** Seconds into the pose (what its drawing runs on). */
  t: number;
  /** Night: they hold a lantern. */
  lamp: boolean;
}

/** A spot too overgrown to stand on: the nearest open tile, this far at most. */
const SPOT_REACH = 5;
/** By world: each one's spots as map tiles; null, they have no ground here. */
const SPOTS = new WeakMap<object, Map<WaysideId, [number, number][] | null>>();

function spotsOf(g: Game, id: WaysideId): [number, number][] | null {
  const w = g.world;
  let kept = SPOTS.get(w);
  if (!kept) SPOTS.set(w, (kept = new Map()));
  const had = kept.get(id);
  if (had !== undefined) return had;
  const town = residentsTown(g);
  if (!town) return null;
  const def = WAYSIDERS[id];
  const about = def.by ? w.placeSpot?.(def.by) : town;
  // (a page asks again once it holds that ground)
  if (about && !(w.ready?.(about.x, about.y) ?? true)) return null;
  const at = def.by ? w.placeSpot?.(def.by, true) : town;
  let spots: [number, number][] | null = null;
  if (at) {
    spots = [];
    for (const [dx, dy] of def.spots) {
      const spot = openBy(g, at.x + dx, at.y + dy);
      if (spot) spots.push(spot);
    }
    if (spots.length < def.spots.length) spots = null;
  }
  kept.set(id, spots);
  return spots;
}

function openBy(g: Game, x: number, y: number): [number, number] | null {
  for (let r = 0; r <= SPOT_REACH; r++)
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b)) === r && g.world.walkable(x + a, y + b)) return [x + a, y + b];
  return null;
}

/** Where one stands and what they do, in map coordinates (the middle of a tile: + 0.5). Null: nobody here, or below ground. */
export function waysideAt(g: Game, id: WaysideId, out?: WaysideAt): WaysideAt | null {
  if (g.delve) return null;
  const spots = spotsOf(g, id);
  if (!spots) return null;
  const { round } = WAYSIDERS[id];
  const wall = g.wallClock();
  const total = round.reduce((n, p) => n + p.s, 0);
  let t = (wall / 1000) % total;
  let i = 0;
  while (t >= round[i].s) t -= round[i++].s;
  const step = round[i];
  const [x1, y1] = spots[step.spot];
  const [x0, y0] = spots[round[(i + round.length - 1) % round.length].spot];
  const way = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
  const gone = t * TOWNSFOLK_PACE;
  const moving = gone < way;
  const u = moving ? gone / way : 1;
  const w = out ?? ({ home: false } as WaysideAt);
  const len = Math.sqrt(step.face[0] ** 2 + step.face[1] ** 2);
  w.x = x0 + (x1 - x0) * u + 0.5;
  w.y = y0 + (y1 - y0) * u + 0.5;
  w.moving = moving;
  w.fx = moving ? (x1 - x0) / way : step.face[0] / len;
  w.fy = moving ? (y1 - y0) / way : step.face[1] / len;
  w.home = false;
  w.pose = moving ? 'stand' : step.pose;
  w.t = t - way / TOWNSFOLK_PACE;
  const phase = dayPhase(wall);
  w.lamp = phase >= NIGHT_AT && phase < DAWN_AT;
  return w;
}
