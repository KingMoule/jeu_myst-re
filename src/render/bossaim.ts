/**
 * A boss is clicked where it is drawn. The circle a click has round a creature (Game.clickWorld, hover.ts pickHover) fits
 * one about as tall as it is wide; the great ones stand well over theirs, so the pointer on their upper body means the
 * ground behind them. Here: is the pointer on the drawn body, and does anything stand before it? Pure; Renderer.aim asks,
 * for the click, the tap and the hover alike.
 */
import type { Monster } from '../game/game';
import type { HoverHit } from './hover';
import { depthOf, spritePixels } from './sprites';

export type ToScreen = (x: number, y: number, h?: number) => readonly [number, number];
/** A creature as drawn last: its picture, its feet (tiles) and its size. */
export interface Drawn {
  spr: HTMLCanvasElement;
  x: number;
  y: number;
  scale: number;
}

/** Pixels round the drawing that still count: a gap between two reeds of a crown is the crown. */
const SLACK = 1.5;
interface Outline {
  /** Its convex outline (x from the picture's middle, y up from its feet; pixels), counterclockwise. */
  pts: number[];
  tall: number;
  /** Half how deep its model is (as voxel.ts has it; pixels). */
  half: number;
}
const outlines = new WeakMap<HTMLCanvasElement, Outline | null>();
function outlineOf(spr: HTMLCanvasElement): Outline | null {
  let o = outlines.get(spr);
  if (o !== undefined) return o;
  o = null;
  const px = spritePixels(spr);
  if (px) {
    const { width: w, height: h, data } = px, all: [number, number][] = [];
    let foot = 0;
    for (let y = 0; y < h; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= 250) ((a = a < 0 ? x : a), (b = x));
      if (a < 0) continue;
      foot = y + 1;
      all.push([a, y], [a, y + 1], [b + 1, y], [b + 1, y + 1]);
    }
    const pts = all.map(([x, y]): [number, number] => [x - w / 2, foot - y]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const side = (list: [number, number][]) => {
      const out: [number, number][] = [];
      for (const p of list) {
        for (let n = out.length; n > 1; n--) {
          const [ax, ay] = out[n - 2], [bx, by] = out[n - 1];
          if ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax) > 0) break;
          out.pop();
        }
        out.push(p);
      }
      return out.slice(0, -1);
    };
    const tall = Math.max(0, ...pts.map((p) => p[1]));
    if (tall) o = { pts: [...side(pts), ...side(pts.slice().reverse())].flat(), tall, half: depthOf.get(spr) ?? Math.max(1, Math.min(6, Math.floor(Math.min(w, tall) * 0.2))) };
  }
  outlines.set(spr, o);
  return o;
}

function inside(pts: number[], x: number, y: number): boolean {
  for (let i = 0; i < pts.length; i += 2) {
    const ax = pts[i], ay = pts[i + 1], bx = pts[(i + 2) % pts.length], by = pts[(i + 3) % pts.length];
    const ex = bx - ax, ey = by - ay;
    if (ex * (y - ay) - ey * (x - ax) < -SLACK * Math.hypot(ex, ey)) return false;
  }
  return true;
}

/** Is the screen point (sx, sy) on the drawn body? In 3D on its front, its middle or its back, which shows above. */
export function onBody(b: Drawn, sx: number, sy: number, toScreen: ToScreen, three: boolean): boolean {
  const o = outlineOf(b.spr);
  if (!o) return false;
  const k = b.scale / 16, h = o.tall * k, half = o.half * k;
  for (const z of three ? [half, 0, -half] : [0]) {
    const [fx, fy] = toScreen(b.x, b.y + z), [tx, ty] = toScreen(b.x, b.y + z, h);
    const up = (fy - sy) / (fy - ty);
    if (!(up > -0.2 && up < 1.2)) continue;
    // (a tile is wider on the screen the nearer it is: at the top of a tall body more than at its feet)
    const wide = (toScreen(b.x + 1, b.y + z)[0] - fx) * (1 - up) + (toScreen(b.x + 1, b.y + z, h)[0] - tx) * up;
    if (inside(o.pts, (sx - fx - (tx - fx) * up) / (wide * k), up * o.tall)) return true;
  }
  return false;
}

/** The point of a creature a click means for sure: the middle of its circle. */
export const middleOf = (m: Monster): [number, number] => [m.x, m.y - 0.3 * m.size];

/**
 * The boss whose drawn body the pointer is on, unless something before that body has the click: another creature drawn
 * there, or a person or loot `hit` (what the ground point under the pointer would pick) nearer the viewer than its feet.
 * One before the boss is answered with itself. Null: the click is the ground's, as ever.
 */
export function bodyUnder(drawn: ReadonlyMap<Monster, Drawn>, hit: HoverHit, sx: number, sy: number, toScreen: ToScreen, three: boolean): Monster | null {
  let boss: Monster | null = null;
  for (const [m, b] of drawn) if (m.boss && !m.dead && (!boss || m.y > boss.y) && onBody(b, sx, sy, toScreen, three)) boss = m;
  if (!boss) return null;
  // (what is picked on the ground there and stands or lies before the boss keeps the click; what is behind is hidden)
  const o = hit.obj as { y: number } | null;
  if (hit.kind === 'door' || ((hit.kind === 'foe' || hit.kind === 'ally' || hit.kind === 'loot') && o && (o === boss || o.y >= boss.y))) return null;
  let best: Monster = boss;
  for (const [m, b] of drawn) if (!m.boss && !m.dead && !m.lurk && m.y > best.y && onBody(b, sx, sy, toScreen, three)) best = m;
  return best;
}
