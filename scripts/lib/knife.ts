/** Letters cut with a knife, for the fonts of `src/ui/font/`: a stroke whose width comes from its direction, or a block with a few cuts taken out. */
import type { Contour, Pt } from './ttf';

type P = [number, number];
const area = (c: P[]) => c.reduce((a, [x, y], i) => a + x * c[(i + 1) % c.length][1] - c[(i + 1) % c.length][0] * y, 0) / 2;
const turned = (c: P[], solid: boolean): P[] => (area(c) < 0 === solid ? c : c.slice().reverse());
const pairs = (v: number[]): P[] => v.reduce<P[]>((a, x, i) => (i % 2 ? a : [...a, [x, v[i + 1]] as P]), []);
const scaled = (cs: P[][], k: number): Contour[] => cs.map((c) => c.map(([x, y]): Pt => ({ x: x * k, y: y * k, on: true })));

/** One cut along `pts`: `up` and `flat` are its widths going up and going across; its ends are cut on the slant. */
function blade(pts: P[], closed: boolean, up: number, flat: number): P[][] {
  const n = pts.length, segs = closed ? n : n - 1;
  const seg = Array.from({ length: segs }, (_, i) => {
    const [a, b] = [pts[i], pts[(i + 1) % n]], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, v = Math.abs(dy / l) ** 1.2, h = Math.abs(dx / l) ** 1.2;
    return { a, b, l, ux: dx / l, uy: dy / l, w: (up * v + flat * h) / 2 / Math.max(0.94, v + h) };
  });
  type Seg = (typeof seg)[0];
  const side = (s: 1 | -1) => {
    const out: P[] = [], at = (g: Seg, p: P, k = 0): P => [p[0] - g.uy * g.w * s + g.ux * k, p[1] + g.ux * g.w * s + g.uy * k], slant = (g: Seg) => g.w * 0.34 * s * (Math.abs(g.uy) > 0.5 ? Math.sign(g.uy) : 1);
    if (!closed) out.push(at(seg[0], seg[0].a, slant(seg[0])));
    for (let i = closed ? 0 : 1; i < segs; i++) {
      const g = seg[(i + segs - 1) % segs], h = seg[i], p = pts[i], q = at(g, p), r = at(h, p), cross = g.ux * h.uy - g.uy * h.ux;
      if (Math.abs(cross) < 0.05) { out.push(r); continue; }
      const t = ((r[0] - q[0]) * h.uy - (r[1] - q[1]) * h.ux) / cross, m = Math.sign(t) * 0.8;
      if (Math.abs(t) > (g.w + h.w) * 1.5 && !(t < 0 && -t < Math.min(g.l, h.l))) out.push([q[0] + g.ux * g.w * m, q[1] + g.uy * g.w * m], [r[0] - h.ux * h.w * m, r[1] - h.uy * h.w * m]); // a sharp corner is cut across, but not on its inside
      else out.push([q[0] + g.ux * t, q[1] + g.uy * t]);
    }
    if (!closed) out.push(at(seg[segs - 1], seg[segs - 1].b, slant(seg[segs - 1])));
    return out;
  };
  const [l, r] = [side(1), side(-1)];
  if (!closed) return [turned([...l, ...r.reverse()], true)];
  const [o, i] = Math.abs(area(l)) > Math.abs(area(r)) ? [l, r] : [r, l];
  return [turned(o, true), turned(i, false)];
}
/** `x y x y|x y…`: the way the knife goes, `|` between two cuts, a `z` at the end closes one. */
export const strokes = (d: string, up: number, flat: number, unit: number): Contour[] =>
  scaled(d.split('|').flatMap((s) => blade(pairs(s.replace('z', '').trim().split(/\s+/).map(Number)), s.endsWith('z'), up, flat)), unit);
/** Outlines as lists of numbers: the first is solid, the rest are its holes, or solid too (`apart`). */
export const solids = (cs: number[][], unit: number, apart = false): Contour[] => scaled(cs.map((v, i) => turned(pairs(v), !i || apart)), unit);

function hand(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** No two blocks stand quite alike: each leans its top and foot its own way, and the knife slips a little at every corner. Always the same for a letter. */
export function byHand(ch: string, cs: number[][]): number[][] {
  const r = hand(ch.codePointAt(0)! * 977), w = Math.max(...cs[0].filter((_, i) => i % 2 === 0)), lean = (a: number, b: number) => (r() < 0.5 ? -1 : 1) * (a + r() * b), top = lean(0.04, 0.045), foot = lean(0.015, 0.035);
  return cs.map((v) => v.map((q, i) => (i % 2 === 0 ? q + (r() - 0.5) * 0.7 : q + (v[i - 1] - w / 2) * (top * (q / 14) + foot * (1 - q / 14)) + (r() - 0.5) * 0.5)));
}
