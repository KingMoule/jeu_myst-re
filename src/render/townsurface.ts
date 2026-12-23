/**
 * What a planned town's ground looks like, painted once into a terrain chunk's picture in blocks of 2 x 2 art pixels:
 * nothing per frame. Streets are curves with a width of their own, so their edges run smooth at any angle; squares,
 * yards and greens come from the plan's tiles, their edges softened. No canvas in here: it works on a pixel buffer.
 */
import { hash2, valueNoise } from '../core/rng';
import { toEnd } from '../core/util';

/** Harder surfaces first: where two meet, the harder one keeps its edge. The gutter runs on through any street: one walks over its stones. */
export const SURFACES = ['gutter', 'sett', 'steps', 'cobble', 'plank', 'gravel', 'earth', 'yard', 'worn', 'bed', 'grass'] as const;
export type Surface = (typeof SURFACES)[number];
/** How a street ends: rounded (it runs into another of its kind, or is soft), cut straight (it meets other paving), worn away stone by stone into soft ground, or, a track nobody follows further, lost in the grass. */
export type StreetEnd = 'round' | 'cut' | 'fray' | 'fade';
export interface TownStreet { line: readonly (readonly [number, number])[]; width: number; surface: Surface; /** At its first and last point; round when left out. */ ends?: readonly [StreetEnd, StreetEnd]; /** Laid by the plan's own tiles (a flight of steps, a square): no stroke is drawn. */ tiled?: boolean; /** A path through grass: it grows between the ruts and along the edges. */ green?: boolean }
export interface TownGround {
  /** The surface of a tile (world tiles), null for the land's own ground. */
  tile(x: number, y: number): Surface | null;
  /** Whether a building or a wall stands on a tile: weeds grow at its foot. */
  built?(x: number, y: number): boolean;
  /** Centre lines in world tiles, already smooth (`smoothLine`). */
  streets: readonly TownStreet[];
}

type C = readonly [number, number, number];
const BASE: Record<Surface, C> = {
  sett: [148, 138, 126], steps: [148, 138, 126], cobble: [124, 112, 99], gutter: [112, 103, 94], plank: [143, 106, 67], gravel: [150, 134, 110],
  earth: [114, 86, 59], yard: [121, 97, 70], worn: [136, 116, 78], bed: [98, 73, 52], grass: [76, 116, 52],
};
const HARD = new Set<Surface>(['sett', 'steps', 'cobble', 'gutter', 'plank']);
/** The line between paving and soft ground: one thin dark block, never a pale rim. */
const KERB: C = [92, 83, 73];
const LOW: C = [94, 108, 58], BLADE: C = [116, 132, 70], TRACK: C = [146, 120, 88], PLANK: C = [146, 108, 70], STONE: C = [156, 147, 133], STRAW: C = [186, 156, 92], SHADE: C = [66, 50, 38], TALL: C = [48, 88, 40], SEED: C = [142, 150, 82], YOUNG: C = [94, 138, 60], FLOWER: C = [206, 178, 84];
const n1 = (X: number, Y: number, s: number) => hash2(X, Y, s);

/**
 * What makes a stretch of bare yard lived in: low grass where nobody treads, trodden tracks no wider than a door, a few
 * stones, and things left lying (a plank, spilt straw, a damp patch). `far`: how far from any street, 0 to 1. Mixed into
 * `c`. X, Y: art pixels in the world.
 */
function wear(X: number, Y: number, far: number, c: [number, number, number]) {
  const mix = (o: C, t: number) => { for (let b = 0; b < 3; b++) c[b] += (o[b] - c[b]) * t; };
  const track = Math.abs(valueNoise(X / 95, Y / 70, 41) - 0.5), n = n1(X, Y, 42);
  if (track < 0.03) mix(TRACK, 0.6 - n * 0.2);
  else {
    // a patch is thick in its middle and thins out block by block
    const g = valueNoise(X / 46, Y / 34, 43) * 0.75 + valueNoise(X / 13, Y / 11, 44) * 0.25 + Math.min(0.05, track - 0.03) - 0.7 + far * 0.2;
    if (g > 0 && n < 0.25 + g * 9) mix(n1(X, Y, 45) > 0.8 ? BLADE : LOW, 0.55 + Math.min(0.3, g * 2));
  }
  // one small thing in some squares of 3 tiles, well inside its square
  const qx = Math.floor(X / 48), qy = Math.floor(Y / 48), k = n1(qx, qy, 46), lx = X - qx * 48 - 12 - Math.floor(n1(qx, qy, 47) * 10) * 2, ly = Y - qy * 48 - 10 - Math.floor(n1(qx, qy, 48) * 12) * 2;
  if (k < 0.1) { // a plank or two, one end higher than the other
    const y = ly - (lx > 8 ? 2 : 0);
    if (lx >= 0 && lx < 18) { if (y === 0) mix(PLANK, 0.9); else if (y === 2) mix(SHADE, 0.45); else if (y === -4 && lx > 4 && k < 0.05) mix(PLANK, 0.75); }
  } else if (k < 0.3) { // stones: pale on top, a shadow under
    for (let i = 0; i < 3; i++) { const sx = lx - Math.floor(n1(qx + i, qy, 49) * 8) * 2, sy = ly - Math.floor(n1(qx, qy + i, 50) * 6) * 2, w = i ? 4 : 6; if (sx >= 0 && sx < w) { if (sy === 0) mix(STONE, 0.95); else if (sy === 2) mix(STONE, 0.5); else if (sy === 4) mix(SHADE, 0.35); } }
  } else if (k < 0.4) { const d = (lx - 8) ** 2 / 130 + (ly - 6) ** 2 / 60; if (d < 1 && n > d * 0.8) mix(STRAW, 0.5); }
  else if (k < 0.5) { const d = (lx - 10) ** 2 / 190 + (ly - 6) ** 2 / 60 + (n - 0.5) * 0.3; if (d < 1) mix(SHADE, d < 0.6 ? 0.3 : 0.16); }
}

/** A green left to itself: stands of tall dark grass, pale seed heads, here and there a flower. Mixed into `c`. */
function wild(X: number, Y: number, c: [number, number, number]) {
  const mix = (o: C, t: number) => { for (let b = 0; b < 3; b++) c[b] += (o[b] - c[b]) * t; };
  const g = valueNoise(X / 30, Y / 20, 58) * 0.7 + valueNoise(X / 9, Y / 7, 59) * 0.3, n = n1(X, Y, 60), up = n1(X, Y >> 2, 61);
  // (a stand thickens towards its middle, without an edge)
  if ((g - 0.46) * 5 > n1(X, Y, 64)) mix(up > 0.6 ? TALL : YOUNG, 0.42);
  else if (n > 0.965) mix(SEED, 0.4);
  else if (up > 0.86) mix(TALL, 0.35);
  if (n1(X >> 1, Y >> 1, 62) > 0.988) mix(n1(X >> 5, Y >> 5, 63) > 0.5 ? STONE : FLOWER, 0.75);
}

/**
 * Where carts cross open earth: here and there a pair of ruts a cart's width apart, one clean line each, bending
 * gently from east to west, with a lip of thrown-up earth on the lower side of each.
 */
function ruts(X: number, Y: number): number {
  const at = Math.floor(Y / 58);
  for (let i = at - 1; i <= at + 1; i++) {
    if (n1(i, 0, 53) < 0.25) continue;
    const a = X / 74 + n1(i, 1, 53) * 6, bend = 7 + n1(i, 2, 53) * 7, d = (Y - i * 58 - 29 - bend * Math.sin(a)) / Math.hypot(1, (bend / 74) * Math.cos(a));
    if (Math.abs(Math.abs(d) - 9) < 2) return -0.19 + (n1(X, Y, 55) - 0.5) * 0.05;
    if ((d >= 11 && d < 13) || (d >= -7 && d < -5)) return 0.06;
  }
  return 0;
}

/** Brightness of a block, 0 the base colour, negative darker. X, Y: art pixels in the world, even. */
function grain(s: Surface, X: number, Y: number): number {
  const n = n1(X, Y, 7);
  switch (s) {
    case 'sett': { const r = Math.floor(Y / 8), o = (r & 1) * 6, i = Math.floor((X + o) / 12), lx = X + o - i * 12; return Y - r * 8 >= 6 || lx >= 10 ? -0.15 : (n1(i, r, 22) - 0.5) * 0.12 + (n - 0.5) * 0.03; }
    // the same setts, a course of shadow under each tread (ruling A11)
    case 'steps': { const q = ((Y % 16) + 16) % 16; return q >= 14 ? -0.27 : grain('sett', X, Y) + (q < 2 ? 0.07 : 0); }
    // stones of one size and close in tone: a texture near by, a plain street from afar
    case 'cobble': { const r = Math.floor(Y / 6), o = Math.floor(n1(0, r, 23) * 4) * 2, i = Math.floor((X + o) / 6), joint = Y - r * 6 >= 4 || X + o - i * 6 >= 4; return joint ? -0.16 + n1(i, r, 27) * 0.06 : (n1(i, r, 24) - 0.5) * 0.14; }
    case 'gutter': { const r = Math.floor(X / 14); return X - r * 14 >= 12 ? -0.25 : (n1(r, Y >> 3, 20) - 0.5) * 0.1 - 0.1; }
    case 'plank': { const r = Math.floor(Y / 6), e = (((X + Math.floor(n1(0, r, 26) * 40)) % 40) + 40) % 40; return Y - r * 6 >= 4 ? -0.34 : e < 2 ? -0.28 : (n1(Math.floor(X / 40), r, 28) - 0.5) * 0.16; }
    case 'gravel': return n > 0.84 ? 0.15 : n < 0.18 ? -0.14 : (n - 0.5) * 0.08;
    case 'earth': return (n - 0.5) * 0.08 + (valueNoise(X / 22, Y / 14, 25) - 0.5) * 0.16 + (n > 0.975 ? 0.16 : 0);
    // swept ground with straw trodden in
    case 'yard': return (n - 0.5) * 0.06 + (valueNoise(X / 34, Y / 20, 32) - 0.5) * 0.18 + (n1(X >> 1, Y, 33) > 0.99 ? 0.1 : 0) + (n > 0.985 ? -0.14 : 0);
    case 'worn': return (n - 0.5) * 0.1;
    case 'bed': return Y % 8 < 2 ? -0.18 : (n - 0.5) * 0.12;
    default: return (n - 0.5) * 0.1 + (valueNoise(X / 16, Y / 12, 29) - 0.5) * 0.14;
  }
}

/** A line of points rounded into a smooth one that passes through all of them. */
export function smoothLine(p: readonly (readonly [number, number])[], steps = 6): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < steps; j++) {
      const t = j / steps, f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  const last = p[p.length - 1];
  out.push([last[0], last[1]]);
  return out;
}
/** Distance from a point to a line of points. */
export function lineDistance(line: readonly (readonly [number, number])[], x: number, y: number): number {
  let d = Infinity; // squared, until the end
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], vx = line[i + 1][0] - ax, vy = line[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
    const p = x - ax - vx * t, q = y - ay - vy * t;
    d = Math.min(d, p * p + q * q);
  }
  return Math.sqrt(d);
}

const RANK = Object.fromEntries(SURFACES.map((s, i) => [s, i])) as Record<Surface, number>;
const rank = (s: Surface) => RANK[s];
/** A street that comes near a chunk: the square of each block's distance to its middle line, Infinity beyond what matters. */
interface Near { surface: Surface; width: number; d2: Float64Array; green: boolean; /** 1 where its stones lie loose, near a worn end. */ loose: Uint8Array | null }
/** Over how many tiles a worn end thins out. */
const FRAY = 2.6;
/** Over how many a track is lost in the grass. */
export const FADE = 4.4;
/** The distances of a chunk's N x N blocks to a street, leg by leg, each leg asked only about the blocks around it. Null: none is near. */
function reach(s: TownStreet, N: number, ox: number, oy: number, ts: number): Near | null {
  const e = s.width / 2 + 2.2, b = 2 / ts, x0 = (ox - 1) / ts, y0 = (oy - 1) / ts;
  let d2: Float64Array | null = null;
  for (let i = 0; i + 1 < s.line.length; i++) {
    const [ax, ay] = s.line[i], [bx, by] = s.line[i + 1], vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy || 1;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - e - x0) / b)), i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx) + e - x0) / b));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - e - y0) / b)), j1 = Math.min(N - 1, Math.floor((Math.max(ay, by) + e - y0) / b));
    if (i0 > i1 || j0 > j1) continue;
    d2 ??= new Float64Array(N * N).fill(Infinity);
    for (let j = j0; j <= j1; j++) for (let k = i0, at = j * N + i0, y = y0 + j * b - ay; k <= i1; k++, at++) {
      const x = x0 + k * b - ax, q = (x * vx + y * vy) / l, t = q < 0 ? 0 : q > 1 ? 1 : q, p = x - vx * t, r = y - vy * t, d = p * p + r * r;
      if (d < d2[at]) d2[at] = d;
    }
  }
  if (!d2) return null;
  let loose: Uint8Array | null = null;
  for (const last of [0, 1]) {
    const end = s.ends?.[last] ?? 'round', n = s.line.length - 1;
    if (end === 'round') continue;
    // the way out of the street at this end, read over its last tile or so
    const [ex, ey] = s.line[last ? n : 0], back = last ? n : 0, step = last ? -1 : 1;
    let from = back;
    while (s.line[from + step] && Math.hypot(s.line[from][0] - ex, s.line[from][1] - ey) < 1) from += step;
    const ux = ex - s.line[from][0], uy = ey - s.line[from][1], l = Math.hypot(ux, uy) || 1, half = s.width / 2, r = half + 1 + (end === 'fade' ? FADE : FRAY);
    for (let j = Math.max(0, Math.ceil((ey - r - y0) / b)); j <= Math.min(N - 1, (ey + r - y0) / b); j++) for (let i = Math.max(0, Math.ceil((ex - r - x0) / b)); i <= Math.min(N - 1, (ex + r - x0) / b); i++) {
      const x = x0 + i * b - ex, y = y0 + j * b - ey, out = (x * ux + y * uy) / l, at = j * N + i;
      if (Math.abs((x * uy - y * ux) / l) > half + 1) continue;
      if (end === 'fade') {
        // it narrows and grows over, the ruts last
        const X = ox + (i - 1) * 2, Y = oy + (j - 1) * 2, q = Math.min(1, 1 + out / FADE), side = Math.abs((x * uy - y * ux) / l), rut = Math.abs(side - 0.55) < 0.3 ? 0.22 : 0;
        if (q > 0 && (out > 0 || n1(X >> 1, Y >> 1, 51) * 0.45 + n1(X >> 3, Y >> 3, 52) * 0.55 < q * 1.25 - rut + (side / half - 0.6) * q)) d2[at] = (half + 1) ** 2;
      } else if (out > 0) { if (out < half + 1) d2[at] = Math.max(d2[at], (half + out) ** 2); }
      else if (end === 'fray' && out > -FRAY && d2[at] <= half * half) {
        // whole stones are missing, more and more of them
        const X = ox + (i - 1) * 2, Y = oy + (j - 1) * 2, q = 1 + out / FRAY;
        if (n1(Math.floor(X / 6), Math.floor(Y / 6), 51) * 0.7 + n1(X >> 4, Y >> 4, 52) * 0.3 < q * 1.05) d2[at] = (half + 0.01) ** 2;
        (loose ??= new Uint8Array(N * N))[at] = 1;
      }
    }
  }
  return { surface: s.surface, width: s.width, d2, green: !!s.green, loose };
}
/** The surface at a point (tiles), with its edges moved by `soft` (tiles) where they are soft ones. `mark` is set to 1 in ruts, 2 where paving has come loose. */
function surfaceAt(tile: (x: number, y: number) => Surface | null, near: readonly Near[], at: number, x: number, y: number, soft: number, mark: { v: number; far: number }): Surface | null {
  mark.v = 0;
  mark.far = 1;
  let best: Surface | null = null;
  for (const s of near) {
    if (s.d2[at] === Infinity) continue;
    const d = Math.sqrt(s.d2[at]), hard = HARD.has(s.surface);
    mark.far = Math.min(mark.far, Math.max(0, d - s.width / 2) / 2);
    if (d > s.width / 2 + (hard ? 0 : soft)) continue;
    if (best && rank(best) <= rank(s.surface)) continue;
    best = s.surface;
    // carts leave two ruts in soft ground
    mark.v = hard ? (s.loose?.[at] ? 2 : 0) : Math.abs(d - 0.55) < 0.12 ? 1 : 0;
    if (s.green && !mark.v && n1(Math.round(x * 8), Math.round(y * 8), 57) < (d < 0.42 ? 0.85 - d : (d - 0.7) / (s.width / 2 - 0.6))) best = 'grass';
  }
  // a flight of steps keeps its square corners
  if (tile(Math.floor(x), Math.floor(y)) === 'steps') { mark.v = 0; return 'steps'; }
  // the four nearest tiles vote, weighed by how near they are; soft ground's votes waver
  const gx = x - 0.5, gy = y - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), u = gx - ix, v = gy - iy;
  const one = tile(ix, iy);
  if (one === tile(ix + 1, iy) && one === tile(ix, iy + 1) && one === tile(ix + 1, iy + 1)) {
    if (one && (!best || rank(one) < rank(best))) { mark.v = 0; return one; }
    return best;
  }
  const q = [tile(ix, iy), tile(ix + 1, iy), tile(ix, iy + 1), tile(ix + 1, iy + 1)], w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
  let own = q[0], top = -Infinity;
  for (let i = 0; i < 4; i++) { let k = q[i] === 'grass' ? soft * 1.8 + 0.12 : q[i] && !HARD.has(q[i]!) ? soft : 0; for (let j = 0; j < 4; j++) if (q[j] === q[i]) k += w[j]; if (k > top) (top = k), (own = q[i]); }
  if (own && (!best || rank(own) < rank(best))) { mark.v = 0; return own; }
  return best;
}

/** Paints the town's part of a chunk into its picture `d` (RGBA, `px` wide and high, its corner at tile (tx, ty)). True if any of it is town. */
export const paintTownGround = (d: Uint8ClampedArray, px: number, tx: number, ty: number, g: TownGround, ts = 16): boolean => toEnd(townGroundSteps(d, px, tx, ty, g, ts));
/** The same, a few rows at a time (behind a loading bar). */
export function* townGroundSteps(d: Uint8ClampedArray, px: number, tx: number, ty: number, g: TownGround, ts = 16): Generator<void, boolean> {
  const N = px / 2 + 2, m: (Surface | null)[] = new Array(N * N), marks = new Uint8Array(N * N), fars = new Float32Array(N * N), mark = { v: 0, far: 1 }, own: [number, number, number] = [0, 0, 0], ox = tx * ts, oy = ty * ts, tiles = px / ts;
  const near: Near[] = [];
  for (const s of g.streets) if (!s.tiled) { const n = reach(s, N, ox, oy, ts); if (n) near.push(n); }
  // each tile is asked once
  const row = tiles + 4, kinds: (Surface | null)[] = [], stands: boolean[] = [];
  for (let y = 0; y < row; y++) for (let x = 0; x < row; x++) { kinds.push(g.tile(tx + x - 2, ty + y - 2)); stands.push(!!g.built?.(tx + x - 2, ty + y - 2)); }
  const tile = (x: number, y: number) => kinds[(y - ty + 2) * row + x - tx + 2];
  // near a wall's foot, and not under it
  const stood = (x: number, y: number) => stands[(Math.floor(y) - ty + 2) * row + Math.floor(x) - tx + 2];
  const foot = (x: number, y: number, r: number) => !stood(x, y) && (stood(x - r, y) || stood(x + r, y) || stood(x, y - r) || stood(x, y + r));
  // carts turn where there is room: earth or paving two tiles off on every side, not in the strip along a lane
  const room = (x: number, y: number) => { const s = tile(x, y); return !!s && s !== 'yard' && s !== 'grass' && s !== 'bed'; };
  const open = (x: number, y: number) => room(x - 2, y) && room(x + 2, y) && room(x, y - 2) && room(x, y + 2);
  let any = false;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (!i && j % 16 === 0) yield;
    const X = ox + (i - 1) * 2, Y = oy + (j - 1) * 2, soft = (n1(X >> 3, Y >> 3, 30) - 0.5) * 0.5 + (n1(X >> 1, Y >> 1, 31) - 0.5) * 0.25;
    if ((m[j * N + i] = surfaceAt(tile, near, j * N + i, (X + 1) / ts, (Y + 1) / ts, soft, mark))) any = true;
    marks[j * N + i] = mark.v;
    fars[j * N + i] = mark.far;
  }
  if (!any) return false;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    if (i === 1 && j % 16 === 0) yield;
    const at = j * N + i, s = m[at];
    if (!s) continue;
    const X = ox + (i - 1) * 2, Y = oy + (j - 1) * 2, nb = [m[at - N], m[at + 1], m[at + N], m[at - 1]];
    let c: C = BASE[s], k = grain(s, X, Y);
    // loose stones have no kerb, only earth between them
    if (HARD.has(s)) { if (marks[at] === 2) k -= 0.06; else if (nb.some((q) => q && !HARD.has(q))) { c = KERB; k = (n1(X >> 3, Y >> 3, 34) - 0.5) * 0.12; } else if (nb.some((q) => q && q !== s && rank(q) > rank(s))) k = -0.2; }
    else if (marks[at]) k -= 0.14;
    else if (s === 'earth' && fars[at] > 0.1 && open(Math.floor((X + 1) / ts), Math.floor((Y + 1) / ts))) k += ruts(X, Y);
    // worn grass thins out, it does not end; its blades show through
    if (s === 'worn' && n1(X >> 1, Y >> 1, 35) > 0.78) c = BASE.grass;
    if (s === 'yard' || (g.built && !HARD.has(s) && s !== 'bed')) {
      own[0] = c[0]; own[1] = c[1]; own[2] = c[2];
      if (s === 'yard') wear(X, Y, fars[at], own);
      else if (s === 'grass') wild(X, Y, own);
      const thick = n1(X >> 2, 0, 36) * 0.3 + n1(0, Y >> 2, 37) * 0.3 + n1(X, Y, 38) * 0.15;
      if (g.built && thick > 0.16 && foot((X + 1) / ts, (Y + 1) / ts, thick)) { const o = n1(X, Y, 39) > 0.7 ? BLADE : LOW; own[0] = o[0]; own[1] = o[1]; own[2] = o[2]; }
      c = own;
    }
    for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) {
      const o = (((j - 1) * 2 + q) * px + (i - 1) * 2 + p) * 4;
      for (let b = 0; b < 3; b++) d[o + b] = k < 0 ? c[b] * (1 + k) : c[b] + (255 - c[b]) * k;
      d[o + 3] = 255;
    }
  }
  return true;
}
