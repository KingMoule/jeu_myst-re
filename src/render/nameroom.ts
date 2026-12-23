/**
 * Who gives way when names meet a town (both views; pure rules, tests/nameroom.test.ts, the renderer applies them):
 * 1. The stations' names and their brass plates keep their place. One lying over the player or their target turns
 *    see-through, as a building in front of them does.
 * 2. The player's own name, the hovered, their target, their party and the residents come next.
 * 3. Ordinary adventurers' names, nearest first. They reach less far the more of them there are, stand a little apart,
 *    and leave for whoever is out of sight behind a house. The farther ones also keep off the house fronts.
 * A name on screen holds its place against a newcomer, and one that lost it rests a moment: a walking crowd never blinks.
 */
import { TAG_RADIUS } from './crowdlod';
import type { Rect } from './three/buildings3d';

/** With this many ordinary adventurers in view (or fewer) their names reach as far as ever, with that many the least. */
const REACH_FROM = 6;
const REACH_FULL = 30;
/** How far (tiles) their names reach at the least, and over how many tiles they fade out before it. */
export const REACH_LEAST = 9;
export const REACH_FADE = 3;

/** How far (tiles) ordinary adventurers' names reach with `n` of them in view. */
export function crowdReach(n: number): number {
  const k = Math.max(0, Math.min(1, (n - REACH_FROM) / (REACH_FULL - REACH_FROM)));
  const most = TAG_RADIUS + REACH_FADE;
  return most + (REACH_LEAST - most) * k;
}

/** What is left of an ordinary adventurer's name `d` tiles away when names reach `reach` tiles. */
export function crowdFar(d: number, reach: number): number {
  const k = Math.max(0, Math.min(1, (reach - d) / REACH_FADE));
  return k * k * (3 - 2 * k);
}

/** A name on screen is ranked this many tiles nearer than it is: two walkers side by side do not take turns. */
export const HELD_RANK = 1.5;
/** A name counts as on screen from this opacity. */
export const HELD_FROM = 0.15;

/** Within this many tiles an ordinary name comes up wherever it finds room. */
export const CLOSE = 4;
/** The free space (px) a farther one asks for around it, `d` tiles away; one on screen (`held`) keeps its place with less. */
export function nameGap(held: boolean, d: number): number {
  return d <= CLOSE ? 0 : (held ? 0 : 4) + Math.min(6, d - CLOSE);
}

/** From this many tiles on, an ordinary adventurer's name keeps off the house fronts: doors, windows, trade signs. */
export const FRONT_NEAR = 5;

/** Does the box touch one of the rectangles? */
export function onRects(x0: number, y0: number, x1: number, y1: number, rects: readonly Rect[], n = rects.length): boolean {
  for (let i = 0; i < n; i++) {
    const r = rects[i];
    if (x0 < r.x + r.w && x1 > r.x && y0 < r.y + r.h && y1 > r.y) return true;
  }
  return false;
}

/** The front of a house: from (x0, y) to (x1, y) on the ground, `up` tiles high. */
export interface Front {
  x0: number;
  x1: number;
  y: number;
  up: number;
}
interface Housed {
  stations: readonly { bx: number; by: number; w: number; h: number; plot?: string }[];
  towns?: readonly { x: number; y: number; plan: { plots: readonly { rect: readonly number[]; storeys?: number }[] } }[] | null;
}
const FRONT_UP = 1.1;
const fronts = new WeakMap<object, { n: number; list: Front[] }>();

/** The fronts of a world's houses, worked out again when a station comes. `house`: is this station one? */
export function houseFronts<W extends Housed>(world: W, house: (st: W['stations'][number]) => boolean): readonly Front[] {
  const n = world.stations.length * 100 + (world.towns?.length ?? 0);
  let f = fronts.get(world);
  if (f && f.n === n) return f.list;
  fronts.set(world, (f = { n, list: [] }));
  for (const st of world.stations) if (!st.plot && house(st)) f.list.push({ x0: st.bx, x1: st.bx + st.w, y: st.by + st.h, up: FRONT_UP });
  for (const t of world.towns ?? [])
    for (const p of t.plan.plots) {
      const [x, y, w, h] = p.rect;
      f.list.push({ x0: t.x + x, x1: t.x + x + w, y: t.y + y + h, up: FRONT_UP * Math.min(2, p.storeys ?? 1) });
    }
  return f.list;
}

/** What is left of a station's name lying over the player or their target. */
export const SIGN_SEE = 0.22;
/** One frame of it, in about 0.3 s; it ends exactly on its goal. */
export function easeSign(a: number, over: boolean, dt: number): number {
  const t = over ? SIGN_SEE : 1;
  const n = a + (t - a) * Math.min(1, dt * 8);
  return Math.abs(n - t) < 0.01 ? t : n;
}

/**
 * How far (px) the goal's arrow at (ex, ey) draws back towards (cx, cy) to stand `margin` clear of every rectangle: 0 when
 * it is, or when `most` would not be enough.
 */
export function drawBack(cx: number, cy: number, ex: number, ey: number, rects: readonly Rect[], margin: number, most: number): number {
  const len = Math.hypot(cx - ex, cy - ey);
  if (len < 1) return 0;
  const ux = (cx - ex) / len, uy = (cy - ey) / len;
  for (let d = 0; d <= Math.min(most, len / 2); d += 4) {
    const x = ex + ux * d, y = ey + uy * d;
    if (!onRects(x - margin, y - margin, x + margin, y + margin, rects)) return d;
  }
  return 0;
}

/** How far (px) a mark `w` wide and `h` high with its foot at (x, y) goes up to stand clear over a station's name. */
export function liftOver(x: number, y: number, w: number, h: number, rects: readonly Rect[]): number {
  let up = 0;
  // (over one name it may meet the next: twice is enough in any town)
  for (let k = 0; k < 2; k++)
    for (const r of rects) if (onRects(x - w / 2, y - up - h, x + w / 2, y - up, [r])) up = y - r.y + 4;
  return up;
}
