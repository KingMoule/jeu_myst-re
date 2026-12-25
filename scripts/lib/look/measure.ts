/**
 * What a machine can say about a picture (npm run look, docs/LOOKBENCH.md). Pure functions on RGBA pixels, so
 * tests/lookmeasure.test.ts holds them to cases anyone can judge. Distances are in OKLab times 100: about 2 is a
 * difference one can just see, 10 a clear one, 30 a strong one.
 */
export interface Pic {
  w: number;
  h: number;
  /** RGBA, a byte each. */
  data: Uint8ClampedArray | Uint8Array;
}
/** Which pixels belong to the figure: 1, else 0. */
export type Mask = Uint8Array;

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) LIN[i] = i <= 10 ? i / 255 / 12.92 : Math.pow((i / 255 + 0.055) / 1.055, 2.4);

/** Three numbers a pixel: lightness 0 to 100, then the two colour axes on the same scale. */
export function toLab(p: Pic): Float32Array {
  const out = new Float32Array(p.w * p.h * 3);
  for (let i = 0, j = 0; j < out.length; i += 4, j += 3) {
    const r = LIN[p.data[i]], g = LIN[p.data[i + 1]], b = LIN[p.data[i + 2]];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[j] = 100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s);
    out[j + 1] = 100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s);
    out[j + 2] = 100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
  }
  return out;
}

/** The pixels two pictures of the same place differ in: the figure that stands in one of them. Specks are dropped. */
export function maskOf(a: Pic, b: Pic, min = 9): Mask {
  const m = new Uint8Array(a.w * a.h);
  for (let i = 0; i < m.length; i++) {
    const k = i * 4;
    if (Math.max(Math.abs(a.data[k] - b.data[k]), Math.abs(a.data[k + 1] - b.data[k + 1]), Math.abs(a.data[k + 2] - b.data[k + 2])) > min) m[i] = 1;
  }
  return despeck(m, a.w, a.h, 24);
}

/** Drops islands of fewer than `least` pixels, fills holes of fewer than `least`. */
function despeck(m: Mask, w: number, h: number, least: number): Mask {
  const seen = new Uint8Array(m.length), stack: number[] = [], isle: number[] = [];
  for (let i = 0; i < m.length; i++) {
    if (seen[i]) continue;
    const v = m[i];
    stack.push(i);
    seen[i] = 1;
    isle.length = 0;
    while (stack.length) {
      const p = stack.pop()!, x = p % w;
      isle.push(p);
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < m.length && !seen[q] && m[q] === v) (seen[q] = 1), stack.push(q);
    }
    if (isle.length < least) for (const p of isle) m[p] = v ? 0 : 1;
  }
  return m;
}

export interface Reading {
  /** The middle difference across the outline, between the figure's rim and what lies just outside it. */
  edge: number;
  /** The share of the outline where that difference is under `FAINT`: where the figure melts into the ground. */
  lost: number;
  /** The figure's mean lightness less the ground's round it. */
  value: number;
  /** The share of the picture the figure fills. */
  fill: number;
}
export const FAINT = 9;

/** How well a figure stands out from what is behind it, all along its outline. */
export function readability(p: Pic, m: Mask, lab = toLab(p)): Reading {
  const { w, h } = p, diffs: number[] = [], IN = 3, OUT = 5;
  let area = 0, body = 0, round = 0, roundN = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) area++, (body += lab[i * 3]);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!m[i] || (m[i - 1] && m[i + 1] && m[i - w] && m[i + w])) continue;
      if ((x + y) % 2) continue;
      let a0 = 0, a1 = 0, a2 = 0, an = 0, b0 = 0, b1 = 0, b2 = 0, bn = 0;
      for (let dy = -OUT; dy <= OUT; dy++)
        for (let dx = -OUT; dx <= OUT; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const d = dx * dx + dy * dy, j = Y * w + X;
          if (m[j]) {
            if (d <= IN * IN) (a0 += lab[j * 3]), (a1 += lab[j * 3 + 1]), (a2 += lab[j * 3 + 2]), an++;
          } else if (d <= OUT * OUT && d >= 2) (b0 += lab[j * 3]), (b1 += lab[j * 3 + 1]), (b2 += lab[j * 3 + 2]), bn++;
        }
      if (!an || !bn) continue;
      round += b0 / bn;
      roundN++;
      diffs.push(Math.hypot(a0 / an - b0 / bn, a1 / an - b1 / bn, a2 / an - b2 / bn));
    }
  if (!diffs.length) return { edge: 0, lost: 1, value: 0, fill: 0 };
  diffs.sort((a, b) => a - b);
  return { edge: diffs[diffs.length >> 1], lost: diffs.filter((d) => d < FAINT).length / diffs.length, value: body / area - round / roundN, fill: area / m.length };
}

/** The share of the figure's blocks (`size` pixels a side) in which nothing happens: one colour, no line, no shade. */
export function flatShare(p: Pic, m: Mask | null, size = 12, lab = toLab(p)): number {
  let blocks = 0, flat = 0;
  for (let y = 0; y + size <= p.h; y += size)
    for (let x = 0; x + size <= p.w; x += size) {
      let lo = Infinity, hi = -Infinity, la = Infinity, ha = -Infinity, lb = Infinity, hb = -Infinity, whole = true;
      for (let dy = 0; dy < size && whole; dy++)
        for (let dx = 0; dx < size; dx++) {
          const i = (y + dy) * p.w + x + dx;
          if (m && !m[i]) {
            whole = false;
            break;
          }
          const L = lab[i * 3], A = lab[i * 3 + 1], B = lab[i * 3 + 2];
          (lo = Math.min(lo, L)), (hi = Math.max(hi, L)), (la = Math.min(la, A)), (ha = Math.max(ha, A)), (lb = Math.min(lb, B)), (hb = Math.max(hb, B));
        }
      if (!whole) continue;
      blocks++;
      if (hi - lo < 2.5 && ha - la < 2 && hb - lb < 2) flat++;
    }
  return blocks < 4 ? 0 : flat / blocks;
}

/**
 * A whole picture's light: `bright` its mean lightness, `warm` its mean on the blue to yellow axis, and `hues` how far its
 * colours stand from their own mean. Under one veil, whatever its colour, `hues` falls.
 */
export function moodOf(lab: Float32Array): { bright: number; warm: number; hues: number } {
  const n = lab.length / 3;
  let l = 0, a = 0, b = 0, off = 0;
  for (let i = 0; i < lab.length; i += 3) (l += lab[i]), (a += lab[i + 1]), (b += lab[i + 2]);
  (l /= n), (a /= n), (b /= n);
  for (let i = 0; i < lab.length; i += 3) off += Math.hypot(lab[i + 1] - a, lab[i + 2] - b);
  return { bright: l, warm: b, hues: off / n };
}

// ------------------------------------------------------------- likeness

const N = 24;
/** A figure brought to one size: its outline, and its colours, on a 24 by 24 grid. */
export interface Sign {
  shape: Float32Array;
  lab: Float32Array;
}
export function signOf(p: Pic, m: Mask, lab = toLab(p)): Sign | null {
  let x0 = p.w, x1 = -1, y0 = p.h, y1 = -1;
  for (let i = 0; i < m.length; i++) {
    if (!m[i]) continue;
    const x = i % p.w, y = (i / p.w) | 0;
    (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  }
  if (x1 < 0) return null;
  // (kept in proportion, middle and feet together: a tall one and a long one must not become the same square)
  const side = Math.max(x1 - x0 + 1, y1 - y0 + 1), ox = (x0 + x1 + 1 - side) / 2, oy = y1 + 1 - side;
  const shape = new Float32Array(N * N), out = new Float32Array(N * N * 3), K = 3;
  for (let gy = 0; gy < N; gy++)
    for (let gx = 0; gx < N; gx++) {
      const g = gy * N + gx;
      let n = 0;
      for (let sy = 0; sy < K; sy++)
        for (let sx = 0; sx < K; sx++) {
          const x = Math.floor(ox + ((gx + (sx + 0.5) / K) / N) * side), y = Math.floor(oy + ((gy + (sy + 0.5) / K) / N) * side);
          if (x < 0 || y < 0 || x >= p.w || y >= p.h || !m[y * p.w + x]) continue;
          n++;
          for (let c = 0; c < 3; c++) out[g * 3 + c] += lab[(y * p.w + x) * 3 + c];
        }
      shape[g] = n / (K * K);
      if (n) for (let c = 0; c < 3; c++) out[g * 3 + c] /= n;
    }
  return { shape, lab: out };
}

/** How alike two figures are: `shape` 1 for the same outline, `colour` the mean difference where both are. */
export function likeness(a: Sign, b: Sign): { shape: number; colour: number } {
  let both = 0, any = 0, d = 0, n = 0;
  for (let i = 0; i < N * N; i++) {
    both += Math.min(a.shape[i], b.shape[i]);
    any += Math.max(a.shape[i], b.shape[i]);
    if (a.shape[i] < 0.5 || b.shape[i] < 0.5) continue;
    n++;
    d += Math.hypot(a.lab[i * 3] - b.lab[i * 3], a.lab[i * 3 + 1] - b.lab[i * 3 + 1], a.lab[i * 3 + 2] - b.lab[i * 3 + 2]);
  }
  return { shape: any ? both / any : 0, colour: n ? d / n : 100 };
}

// ------------------------------------------------------------- colours

const BIN = 4;
const binOf = (l: number, a: number, b: number) => (Math.round(l / BIN) + 8) * 4096 + (Math.round(a / BIN) + 32) * 64 + Math.round(b / BIN) + 32;
/** The colours of a figure in coarse steps, and the share each has of it. */
export function coloursOf(lab: Float32Array, m: Mask | null): Map<number, number> {
  const out = new Map<number, number>();
  let n = 0;
  for (let i = 0; i * 3 < lab.length; i++) {
    if (m && !m[i]) continue;
    const k = binOf(lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]);
    out.set(k, (out.get(k) ?? 0) + 1);
    n++;
  }
  for (const [k, v] of out) out.set(k, v / n);
  return out;
}

/** The share of a figure in colours nothing else of its family wears (none within a step, lightness aside). */
export function strayShare(mine: Map<number, number>, others: readonly Map<number, number>[]): number {
  const known = new Set<number>();
  for (const o of others)
    for (const [k, v] of o) {
      if (v < 0.003) continue;
      const l = Math.floor(k / 4096), a = Math.floor(k / 64) % 64, b = k % 64;
      for (let dl = -3; dl <= 3; dl++) for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) known.add((l + dl) * 4096 + (a + da) * 64 + b + db);
    }
  let s = 0;
  for (const [k, v] of mine) if (v >= 0.003 && !known.has(k)) s += v;
  return s;
}

/** The share of pixels two runs' pictures of one thing differ in, by more than the eye forgives. */
export function changed(a: Pic, b: Pic): number {
  if (a.w !== b.w || a.h !== b.h) return 1;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 24) n++;
  return n / (a.w * a.h);
}

/** 1 less the share two outlines have in common: 0 the same, 1 nowhere together. */
export function apart(a: Mask, b: Mask): number {
  let both = 0, either = 0;
  for (let i = 0; i < a.length; i++) (both += a[i] & b[i]), (either += a[i] | b[i]);
  return either ? 1 - both / either : 0;
}

/**
 * A blow's clock at frame `i` of `frames` thirtieths of a second, for a picture taken at the last one, `at` seconds from
 * the landing: the seconds left before it, then, once it has landed, counted down from `every` again.
 */
export function clockAt(at: number, i: number, frames: number, every: number): number {
  const t = at - (frames - 1 - i) / 30;
  return t < 0 ? -t : every - t;
}
