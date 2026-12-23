// Where the off-screen goal marker writes its label (renderer.ts goalPointer). Pure, so it is easy to test.
import type { Rect } from '../game/goalmarker';

/**
 * The centre of an edge arrow's label: on the inner side of the arrow, clear of its disc whatever the label's width.
 * (ex, ey) is the arrow, `ang` its direction, `hw`/`hh` the label's half size, `r` the disc's radius with its gap,
 * `w`/`h` the screen. A spot that the screen's edge pushes back over the disc, or that lies under a HUD panel, gives
 * way to one straight above or below the arrow. `soft`: the stations' names, which it keeps off too where it can.
 */
export function labelSpot(ex: number, ey: number, ang: number, hw: number, hh: number, r: number, w: number, h: number, rects: readonly Rect[] = [], soft: readonly Rect[] = []): [number, number] {
  const c = Math.cos(ang), s = Math.sin(ang);
  const d = Math.min((hw + r) / Math.max(1e-6, Math.abs(c)), (hh + r) / Math.max(1e-6, Math.abs(s)));
  const side = ey > h / 2 ? -1 : 1;
  const at = (x: number, y: number): [number, number] => [Math.min(w - hw - 4, Math.max(hw + 4, x)), Math.min(h - hh - 4, Math.max(hh + 4, y))];
  const spots = [at(ex - c * d, ey - s * d), at(ex, ey + side * (hh + r)), at(ex, ey - side * (hh + r))];
  const clear = spots.filter(([x, y]) => Math.abs(x - ex) >= hw + r - 0.01 || Math.abs(y - ey) >= hh + r - 0.01);
  const off = ([x, y]: [number, number], list: readonly Rect[]) => !list.some((q) => x + hw > q.x && x - hw < q.x + q.w && y + hh > q.y && y - hh < q.y + q.h);
  return clear.find((p) => off(p, rects) && off(p, soft)) ?? clear.find((p) => off(p, rects)) ?? clear[0] ?? spots[0];
}
