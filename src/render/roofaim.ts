/**
 * A building is clicked where it is drawn: its roof stands over the ground behind it, and so do its sign and its name, so
 * a click there used to walk the player round the back. Here: which station's drawn body, or name, is the pointer on?
 * Pure; Renderer.aim asks, for the click, the tap and the hover alike. (A drawn town's roofs are townpick.ts's.)
 */
import type { Station } from '../game/world';
import type { HoverHit } from './hover';
import { boardZ, hidesPlayer, houseDims, isBoard, isFlat, isHouse, stationTop } from './three/buildings3d';

type ToScreen = (x: number, y: number, h?: number) => readonly [number, number];

/** Is (x, y) in the convex hull of the points (x, y, x, y, ...)? No line through it may have them all on one side. */
export function inHull(pts: readonly number[], x: number, y: number): boolean {
  // (the widest gap between the directions to the points: under half a turn when the point is inside)
  const dirs: number[] = [];
  for (let i = 0; i < pts.length; i += 2) dirs.push(Math.atan2(pts[i + 1] - y, pts[i] - x));
  dirs.sort((a, b) => a - b);
  let gap = dirs[0] + 2 * Math.PI - dirs[dirs.length - 1];
  for (let i = 1; i < dirs.length; i++) gap = Math.max(gap, dirs[i] - dirs[i - 1]);
  return gap < Math.PI;
}

/** The row (tiles) a station stands to: what is nearer the viewer than this is before it. */
export const frontOf = (st: Station) => (isBoard(st) ? boardZ(st) : st.by + st.h);

/** Tiles from the ground under the pointer (`at`) within which a building may stand over it. */
const NEAR = 14;
const pts: number[] = [];
/** Is the screen point on the station as drawn? */
export function onStation(st: Station, sx: number, sy: number, to: ToScreen, three: boolean): boolean {
  // (a drawn town's buildings are the kit's: townpick.ts knows their roofs)
  if (isFlat(st) || st.plot) return false;
  pts.length = 0;
  const x0 = st.bx, x1 = st.bx + st.w, y0 = st.by, y1 = frontOf(st);
  const add = (x: number, y: number, h: number) => {
    const p = to(x, y, h);
    pts.push(p[0], p[1]);
  };
  for (const x of [x0, x1])
    if (!three) add(x, y0, isHouse(st) ? 0 : 0.6), add(x, y1, 0);
    else if (isHouse(st)) {
      const { wall, rise } = houseDims(st);
      add(x, y1, 0), add(x, y0, 0), add(x, y1, wall), add(x, y0, wall), add(x, (y0 + y1) / 2, wall + rise);
    } else if (isBoard(st)) add(x, y1, 0), add(x, y1, stationTop(st));
    else add(x, y1, 0), add(x, (y0 + y1) / 2, stationTop(st));
  return inHull(pts, sx, sy);
}

/**
 * The station the pointer is on by its roof or its walls, or by its name or sign (`named`, the station whose box the
 * pointer is in). Null: the ground under the pointer is meant, as ever. What stands or lies before the station keeps the
 * click, and so does all behind one that is see-through now because the player is behind it; what a roof covers is hidden,
 * and does not. A person or a drop behind a name is in sight: it keeps the click there too.
 */
export function stationUnder(w: { stations: readonly Station[]; houses?: readonly Station[] }, named: Station | null, hit: Pick<HoverHit, 'kind' | 'obj'>, at: readonly [number, number], sx: number, sy: number, to: ToScreen, three: boolean, me: { x: number; y: number }): Station | null {
  let st: Station | null = null, home = false;
  // (a home of the townsfolk opens nothing, but it hides what is behind it)
  for (const list of [w.stations, w.houses ?? []])
    for (const s of list)
      if (Math.abs(s.bx - at[0]) < NEAR && Math.abs(s.by - at[1]) < NEAR && (!st || frontOf(s) > frontOf(st)) && onStation(s, sx, sy, to, three) && !(three && hidesPlayer(s, me.x, me.y))) (st = s), (home = list !== w.stations);
  const o = hit.obj as { y: number } | null, body = hit.kind === 'foe' || hit.kind === 'ally' || hit.kind === 'loot';
  if (body && o && !(st && o.y < frontOf(st))) return null;
  if (hit.kind === 'door') return null;
  // (a name is painted over whatever stands behind it)
  return named ?? (home ? null : st);
}

/**
 * The townsfolk's house (no station, no drawn town's: that is townpick.ts's) whose roof or walls the pointer is on, nearer the
 * viewer than the row `y`: what lies there is out of sight. Null while the house is see-through, the player behind it.
 */
export function homeOver(homes: readonly Station[] | undefined, y: number, at: readonly [number, number], sx: number, sy: number, to: ToScreen, three: boolean, me: { x: number; y: number }): Station | null {
  for (const s of homes ?? []) if (y < frontOf(s) && Math.abs(s.bx - at[0]) < NEAR && Math.abs(s.by - at[1]) < NEAR && onStation(s, sx, sy, to, three) && !(three && hidesPlayer(s, me.x, me.y))) return s;
  return null;
}

/** A point of the station's own ground that a click there takes for it, whoever stands close by; null when there is none. */
export function pointOn(st: Station, takes: (x: number, y: number) => boolean): [number, number] | null {
  for (let y = st.by + st.h - 0.5; y > st.by; y--)
    for (const x of [st.x + 0.5, st.bx + st.w / 2, st.bx + 0.5, st.bx + st.w - 0.5]) if (x > st.bx && x < st.bx + st.w && takes(x, y)) return [x, y];
  return null;
}
