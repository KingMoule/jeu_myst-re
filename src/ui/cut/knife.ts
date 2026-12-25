/** The knife of The Cut: everything a sheet is made of. Straight cuts only, a little uneven, the same every time for a seed. */
export type Pt = [number, number];
export type Rnd = () => number;
export function hand(seed: number): Rnd {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const r1 = (v: number) => Math.round(v * 10) / 10;
export const path = (pts: readonly Pt[]): string => `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`;
/** An outline as it is cut: long sides in several strokes, each a hair off the last: calm, slightly crooked. */
export function cut(pts: readonly Pt[], r: Rnd, step = 90, amp = 1.8): Pt[] {
  const out: Pt[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    out.push(a);
    for (let d = step * (0.5 + r()); d < l - step * 0.3; d += step * (0.55 + r() * 0.9)) {
      const k = (r() - 0.5) * 2 * amp;
      out.push([a[0] + (dx * d) / l - (dy / l) * k, a[1] + (dy * d) / l + (dx / l) * k]);
    }
  });
  return out;
}
/** One stroke of the gouge: goes in thin, widens, comes out thin. */
export function gouge(x1: number, y1: number, x2: number, y2: number, w: number, at = 0.35): string {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, mx = x1 + dx * at, my = y1 + dy * at;
  return path([[x1, y1], [mx + (nx * w) / 2, my + (ny * w) / 2], [x2, y2], [mx - (nx * w) / 2, my - (ny * w) / 2]]);
}
/** The mark of a plain edge, as on the walls of Brindlehollow: ONE group of broad slanted strokes somewhere along a to b, standing
 *  `high` px to the left of that way. Cut it out of the black (fill: the ink) or lay it on it. */
export function brindle(a: Pt, b: Pt, r: Rnd, high = 22): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, [ux, uy] = [dx / l, dy / l], [nx, ny] = [uy, -ux];
  let s = '';
  const d = Math.max(0, l - 90) * (0.2 + r() * 0.6), n = 3 + Math.floor(r() * 2), lean = 12 + r() * 4;
  for (let i = 0; i < n; i++) {
    const at = d + i * 19 + r() * 3, k = high * (0.62 + 0.38 * Math.sin(((i + 0.8) / (n + 0.6)) * Math.PI)), w = 8 + r() * 2;
    const q = (u: number, v: number): Pt => [a[0] + ux * u + nx * v, a[1] + uy * u + ny * v];
    s += path([q(at, -1), q(at + lean, k * 0.92), q(at + lean + 5, k), q(at + w, -1)]);
  }
  return s;
}
/** Strokes fanned from one line to another. */
export function fan(a: Pt, b: Pt, c: Pt, d: Pt, n: number, w: number, r: Rnd): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const t = (i + 0.2 + r() * 0.6) / n, k = 0.62 + r() * 0.38;
    const [x, y] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [u, v] = [c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t];
    s += gouge(x, y, x + (u - x) * k, y + (v - y) * k, w * (0.6 + r() * 0.7), 0.2);
  }
  return s;
}
/** A round thing, cut in flats. */
export const round = (x: number, y: number, rad: number, n: number, r: Rnd, amp = 0.04, from = 0): Pt[] =>
  Array.from({ length: n }, (_, i) => { const a = from + (i / n) * Math.PI * 2, k = rad * (1 + (r() - 0.5) * 2 * amp); return [x + Math.cos(a) * k, y + Math.sin(a) * k] as Pt; });
/** A ring of uneven width, as an even-odd path. */
export const ring = (x: number, y: number, rad: number, w: number, r: Rnd): string => {
  const n = 18, from = r(), o = round(x, y, rad, n, r, 0.025, from);
  const i = o.map(([u, v]) => { const d = Math.hypot(u - x, v - y), k = (d - w * (0.35 + r() * 1.1)) / d; return [x + (u - x) * k, y + (v - y) * k] as Pt; });
  return path(o) + path(i);
};
