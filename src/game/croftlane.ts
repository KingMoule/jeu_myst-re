import type { GameWorld } from './worldlike';
import type { Game } from './game';
import { roadRoute } from './outpost';
import type { AgentState } from './state';
// TODO(R1.3): the croft and its lane become part of the capital's stamp (solo World only)

/**
 * Adventurers × map 6: the croft lane (world gen step 23, World.croftLane), a trodden way from the road out of town up
 * to Thistledown Croft's gate. Visitors to the croft (homestead.ts) walk out along the roads and the lane and back
 * home the same way; at dusk one leaving may make camp at the croft camp instead (roadcamps.ts campAtCroft), a
 * campsite of its own by the lane. Runtime only: nothing saved.
 */

type Route = { from: [number, number]; path: [number, number][] };
const ROUTES = new WeakMap<GameWorld, Route | null>();

/** Off the road in the wilds a step of the croft route costs this many road steps: walkers keep to the roads. */
const WILD_COST = 12;

/** The way from the town square out to the tile before the croft's gate, keeping to the roads (cached per world). */
export function croftRoute(w: GameWorld): Route | null {
  if (ROUTES.has(w)) return ROUTES.get(w)!;
  const c = w.croft;
  const r = c && w.croftLane.length ? roadRoute(w, w.idx(c.gx, c.gy + 1), undefined, WILD_COST) : null;
  const out = r && r.path.length ? r : null;
  ROUTES.set(w, out);
  return out;
}

/** The route point nearest the adventurer. */
function nearestOn(pts: [number, number][], a: AgentState): number {
  let bi = 0;
  let bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i][0] + 0.5 - a.x) ** 2 + (pts[i][1] + 0.5 - a.y) ** 2;
    if (d < bd) (bd = d), (bi = i);
  }
  return bi;
}

/** Set a visitor walking to the croft along the road and the lane, then in through the gate to `yard`. */
export function laneWalk(g: Game, a: AgentState, yard: [number, number]): boolean {
  const route = croftRoute(g.world);
  const art = g.sim.rt.get(a.id);
  if (!route || !art) return false;
  const pts = route.path;
  const bi = nearestOn(pts, a);
  const lead = g.world.findPath(a.x, a.y, pts[bi][0], pts[bi][1], 3000);
  const end = pts[pts.length - 1];
  const tail = g.world.findPath(end[0], end[1], yard[0], yard[1], 600);
  if (!lead || !tail) return false;
  art.path = [...lead, ...pts.slice(bi + 1), ...tail];
  return true;
}

/** Set a visitor walking home from the croft: out of the gate, down the lane and along the road to the town square. */
export function laneHome(g: Game, a: AgentState): boolean {
  const route = croftRoute(g.world);
  const art = g.sim.rt.get(a.id);
  if (!route || !art) return false;
  const pts = route.path;
  const bi = nearestOn(pts, a);
  const lead = g.world.findPath(a.x, a.y, pts[bi][0], pts[bi][1], 3000);
  if (!lead) return false;
  art.path = [...lead, ...pts.slice(0, bi).reverse(), route.from];
  return true;
}
