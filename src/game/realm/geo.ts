// Realm 2.0, Map 2.0 R1.1a (docs/design/map2.md, end note "Owner direction restated"): the geography of the server
// realm, built first and over the whole map, before any land, region or district exists (R1.1b finds the lands in
// it, R1.1c wires the plan to it). Nothing here knows about lands.
//  1. The continent: multi-scale domain-warped noise around a turned guide (a rounded body with one or two arms) with
//     a ragged frame falloff, then seeded features cut and added on its first coast (a large bay or inland sea through
//     a neck, gulfs, peninsulas), finer noise, and an exact quantile threshold for the land share; offshore islets
//     last. The coast never comes near the frame.
//  2. Relief: a rise from the coast, broad uplands and lowlands, plateaus, and mountain ranges raised along seeded,
//     curving, branching spines with ridged noise; a great valley bent through the low ground; valleys carved by the
//     water itself (an equilibrium river profile: the more water drains through a place, the gentler its fall).
//  3. Climate: a west wind that rains on the slopes it climbs and leaves a dry shadow behind ranges, a north-south
//     temperature gradient with a lapse rate, and a separate low-frequency heat field (for the ash lands, R1.1b).
//  4. Water: a priority flood, flow accumulation, lakes in basins (depth capped), rivers that meander, join and reach
//     the sea or a lake; marshes in wet, flat lowlands.
// Pure and deterministic: the same seed gives the same geography in Node and every browser. **Exact maths only**:
// integer hashing (Math.imul, shifts), + - * /, Math.floor, Math.sqrt, Math.abs, min/max and literal constants; no
// sin, cos, hypot, pow, exp or log (a test scans this file). Tile lookups are pure (grid fields read bilinearly plus
// seeded detail), so chunks can ask any tile in any order.
import { REALM2_SIZE } from '../../data/realm2';

/** Open water on a tile. */
export type GeoWater = '' | 'sea' | 'lake' | 'river';
/** The ground's look by climate and relief (no lands here: R1.1b gives lands their own families). */
export type GeoBiome =
  | 'sea'
  | 'lake'
  | 'river'
  | 'beach'
  | 'marsh'
  | 'meadow'
  | 'steppe'
  | 'scrub'
  | 'woods'
  | 'forest'
  | 'pinewood'
  | 'heath'
  | 'moor'
  | 'tundra'
  | 'rock'
  | 'snow';
export const GEO_LAND_BIOMES: readonly GeoBiome[] = ['beach', 'marsh', 'meadow', 'steppe', 'scrub', 'woods', 'forest', 'pinewood', 'heath', 'moor', 'tundra', 'rock', 'snow'];
/** Every biome, water first: the codes of `RealmGeo.chunkFields` (append only: chunk bytes and goldens read them). */
export const GEO_BIOMES: readonly GeoBiome[] = ['sea', 'lake', 'river', ...GEO_LAND_BIOMES];
const GEO_BIOME_INDEX = Object.fromEntries(GEO_BIOMES.map((b, i) => [b, i])) as Record<GeoBiome, number>;
/** Deep water: the sea this many tiles out (landness), a river this far inside its banks, a lake this far all round. */
const DEEP_SEA = 9;
const DEEP_RIVER = 2;
const DEEP_LAKE = 4;

/** A generation chunk's geography (RealmGeo.chunkFields), 64 x 64 tiles row by row. */
export interface GeoChunkFields {
  /** Index into GEO_BIOMES: the value biomeAt gives. */
  biome: Uint8Array;
  /** elevationAt on dry land, 0 on water. */
  elev: Float32Array;
  /** 1: deep water (open sea, a river's channel, a lake's middle). */
  deep: Uint8Array;
  /** The river over the tile (riverAt), -1 if none. */
  river: Int32Array;
}

/** A river, source to mouth (or to the river it joins). */
export interface GeoRiver {
  index: number;
  points: readonly (readonly [number, number])[];
  /** The water's level at each point: it never rises from source to mouth. */
  z: readonly number[];
  /** Half-width of the water at each point (tiles). */
  width: readonly number[];
  /** Where it ends: the sea, a lake, or another river (a confluence). */
  end: 'sea' | 'lake' | 'river';
  /** The river it joins (end 'river'), else -1, and how far along that river it joins (tiles). */
  into: number;
  join: number;
  /** The lake it ends in (end 'lake'), else -1; the lake it leaves (an outlet) in `from`. */
  lake: number;
  from: number;
  /** The river reaching the sea (or a closed lake) at the end of its chain: one per river system. */
  system: number;
  /** Tiles that drain through its last point. */
  catchment: number;
  /** Length along its points (tiles). */
  length: number;
}

/** A course from a spring to the sea through the river net (across confluences and lakes). */
export interface GeoCourse {
  points: readonly (readonly [number, number])[];
  /** The rivers it follows, spring first. */
  rivers: readonly number[];
  length: number;
}

export interface GeoLake {
  index: number;
  /** Water level. */
  surface: number;
  /** Area in tiles (grid estimate). */
  area: number;
  /** A tile in the lake (its deepest grid node). */
  x: number;
  y: number;
  /** The river leaving it, -1 if none (a closed basin or a small outflow). */
  outlet: number;
}

/** A mountain range's spine (crest line), with its branches as separate ranges. */
export interface GeoRange {
  index: number;
  points: readonly (readonly [number, number])[];
  /** The range it branches from, -1 for a main range. */
  parent: number;
  /** Peak strength (height units, about 0.2-0.75). */
  height: number;
}

/** The geography grids (a node every `step` tiles, `n` x `n` nodes), for passes that work on the whole map. Read only. */
export interface GeoGrid {
  step: number;
  n: number;
  /** Signed distance-like landness (tiles): > 0 land, <= 0 sea. */
  land: Float64Array;
  /** Height: 0 at sea level, about 1 on the highest peaks; negative at sea. */
  elevation: Float64Array;
  /** Distance to the coast (tiles), positive inland, negative at sea. */
  coast: Float64Array;
  /** 0 (driest) to 1 (wettest), rank-spread over the land. */
  moisture: Float64Array;
  /** About 0 (cold north, high) to 1 (warm south, low). */
  temperature: Float64Array;
  /** 0 to 1, rank-spread over the land: the deep heat under the ground (for the ash lands). */
  heat: Float64Array;
  /** Grid nodes draining through each node (x step² tiles). */
  flow: Float64Array;
  /** Downhill neighbour of each land node (-1 at sea). */
  down: Int32Array;
  /** Lake index of a node, -1 if none. */
  lake: Int32Array;
  /** River index of a node on a river, -1 if none. */
  river: Int32Array;
}

const S = REALM2_SIZE;
/** The geography grid: a node every G tiles. */
const G = 8;
const GN = S / G + 1;
const GNN = GN * GN;
/** The coast never comes closer to the frame than this (tiles). */
export const GEO_MARGIN = 80;
/** Share of the frame that is land (the exact quantile of the continent field). */
export const GEO_LAND_SHARE = 0.5;
/** A river starts where this many grid nodes drain through (x 64 tiles: ~7,000 tiles of catchment). */
const RIVER_ACC = 110;
/** Lakes: basins deeper than LAKE_DEPTH over at least LAKE_MIN nodes; no deeper than LAKE_CAP (floors silt up). */
const LAKE_DEPTH = 0.004;
const LAKE_MIN = 6;
const LAKE_CAP = 0.05;
/** Share of the land under snow, and of it above the bare-rock line. */
const SNOW_SHARE = 0.022;
const ROCK_SHARE = 0.05;
/** The equilibrium fall of a river per tile: SLOPE_K / sqrt(nodes drained) (+ a floor). */
const SLOPE_K = 0.0105;
const SLOPE_MIN = 0.00002;
/** Plains roll by ROLL x their own tilt (capped at ROLL_TILT per tile) over ~130 tiles, so flat ground drains in curves. */
const ROLL = 1.1;
const ROLL_TILT = 0.0012;
/** The great valley's bends: a sideways swing of up to about this many tiles. */
const VALLEY_BEND = 110;
/** Land this far (tiles) from every range gets a low ridge of its own. */
const LOW_RIDGE_GAP = 330;
/** The coast frays over up to about this many tiles at the tile level, however steep the land's edge. */
const COAST_FRAY = 14;
const SQRT2 = 1.4142135623730951;
const DI = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ = [0, 0, 1, -1, 1, -1, 1, -1];
const DL = [G, G, G, G, G * SQRT2, G * SQRT2, G * SQRT2, G * SQRT2];
const BUCKET = 64;
const BN = S / BUCKET;
const SUB = 16;
const SBN = S / SUB;
/** Numbers kept per river segment (Geography.segs). */
const SEG = 12;

// 16 unit gradients (literal cosines and sines of k x 22.5 degrees).
const GX = new Float64Array([
  1, 0.9238795325112867, 0.7071067811865476, 0.3826834323650898, 0, -0.3826834323650898, -0.7071067811865476, -0.9238795325112867, -1, -0.9238795325112867,
  -0.7071067811865476, -0.3826834323650898, 0, 0.3826834323650898, 0.7071067811865476, 0.9238795325112867,
]);
const GY = new Float64Array([
  0, 0.3826834323650898, 0.7071067811865476, 0.9238795325112867, 1, 0.9238795325112867, 0.7071067811865476, 0.3826834323650898, 0, -0.3826834323650898,
  -0.7071067811865476, -0.9238795325112867, -1, -0.9238795325112867, -0.7071067811865476, -0.3826834323650898,
]);

/** 32-bit integer mix (exact on every engine). */
export function geoMix(a: number, b: number): number {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ Math.imul((b + 0x6d2b79f5) | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

function hash3(x: number, y: number, s: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ s;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Gradient noise, about -1..1 (quintic fade, 16 gradients). */
function noise(x: number, y: number, s: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash3(xi, yi, s) & 15;
  const b = hash3(xi + 1, yi, s) & 15;
  const c = hash3(xi, yi + 1, s) & 15;
  const d = hash3(xi + 1, yi + 1, s) & 15;
  const na = GX[a] * fx + GY[a] * fy;
  const nb = GX[b] * (fx - 1) + GY[b] * fy;
  const nc = GX[c] * fx + GY[c] * (fy - 1);
  const nd = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  const p = na + (nb - na) * u;
  const q = nc + (nd - nc) * u;
  return (p + (q - p) * v) * SQRT2;
}

/** Fractal noise, about -1..1 (mostly within +-0.5); each octave turned and offset so no lattice lines up. */
function fbm(x: number, y: number, s: number, oct: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += noise(x, y, (s + Math.imul(i, 0x632be5ab)) | 0) * amp;
    norm += amp;
    amp *= 0.5;
    const nx = (x * 0.8 - y * 0.6) * 2.03 + 17.3;
    y = (x * 0.6 + y * 0.8) * 2.03 + 5.1;
    x = nx;
  }
  return sum / norm;
}

/** Ridged multifractal, 0..1: sharp crests where the noise crosses zero, finer crests riding on the bigger ones. */
function ridged(x: number, y: number, s: number, oct: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise(x, y, (s + Math.imul(i, 0x632be5ab)) | 0));
    n *= n;
    n *= w;
    w = n * 1.8;
    if (w > 1) w = 1;
    sum += n * amp;
    norm += amp;
    amp *= 0.5;
    const nx = (x * 0.8 - y * 0.6) * 2.03 + 11.9;
    y = (x * 0.6 + y * 0.8) * 2.03 + 7.7;
    x = nx;
  }
  return sum / norm;
}

const smooth01 = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** A seeded stream of numbers in [0, 1) (mulberry32). */
class Rand {
  constructor(private s: number) {}
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  /** A unit vector. */
  dir(): [number, number] {
    for (;;) {
      const x = this.next() * 2 - 1;
      const y = this.next() * 2 - 1;
      const l = x * x + y * y;
      if (l > 0.04 && l <= 1) {
        const r = Math.sqrt(l);
        return [x / r, y / r];
      }
    }
  }
}

/** A binary heap of (key, node), smallest key first, ties by node index (typed arrays, fixed capacity). */
class PQ {
  private readonly k: Float64Array;
  private readonly v: Int32Array;
  private n = 0;
  /** The key of the last popped entry. */
  key = 0;
  constructor(cap: number) {
    this.k = new Float64Array(cap);
    this.v = new Int32Array(cap);
  }
  get size(): number {
    return this.n;
  }
  push(key: number, val: number): void {
    const k = this.k;
    const v = this.v;
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] < key || (k[p] === key && v[p] < val)) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): number {
    const k = this.k;
    const v = this.v;
    const top = v[0];
    this.key = k[0];
    const n = --this.n;
    if (n > 0) {
      const lk = k[n];
      const lv = v[n];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        let m = l;
        if (l + 1 < n && (k[l + 1] < k[l] || (k[l + 1] === k[l] && v[l + 1] < v[l]))) m = l + 1;
        if (lk < k[m] || (lk === k[m] && lv < v[m])) break;
        k[i] = k[m];
        v[i] = v[m];
        i = m;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

/** The k-th smallest value (exact: quickselect on a copy, middle pivots, so the same on every engine). */
function select(vals: ArrayLike<number>, k: number): number {
  const a = Float64Array.from(vals as ArrayLike<number>);
  let lo = 0;
  let hi = a.length - 1;
  while (hi > lo) {
    const pivot = a[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < pivot) i++;
      while (a[j] > pivot) j--;
      if (i <= j) {
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return a[k];
  }
  return a[k];
}

/** The values below which each `share` of the values lie. */
function quantiles(vals: ArrayLike<number>, shares: readonly number[]): number[] {
  return shares.map((share) => select(vals, Math.min(vals.length - 1, Math.max(0, Math.floor(share * vals.length)))));
}

function quantile(vals: ArrayLike<number>, share: number): number {
  return select(vals, Math.min(vals.length - 1, Math.max(0, Math.floor(share * vals.length))));
}

/** Spread values over 0..1 by rank where `mask` is set (a fine histogram's cumulative share, linear in each bin). */
function rankSpread(f: Float64Array, mask: Uint8Array): void {
  let lo = Infinity;
  let hi = -Infinity;
  let m = 0;
  for (let n = 0; n < f.length; n++)
    if (mask[n]) {
      if (f[n] < lo) lo = f[n];
      if (f[n] > hi) hi = f[n];
      m++;
    }
  if (!m || hi <= lo) return;
  const B = 4096;
  const cnt = new Float64Array(B + 1);
  const w = (hi - lo) / B;
  const bin = (v: number) => Math.min(B - 1, Math.floor((v - lo) / w));
  for (let n = 0; n < f.length; n++) if (mask[n]) cnt[bin(f[n]) + 1]++;
  for (let b = 1; b <= B; b++) cnt[b] += cnt[b - 1];
  for (let n = 0; n < f.length; n++) {
    if (!mask[n]) continue;
    const b = bin(f[n]);
    const t = (f[n] - lo) / w - b;
    f[n] = (cnt[b] + (cnt[b + 1] - cnt[b]) * (t < 0 ? 0 : t > 1 ? 1 : t)) / m;
  }
}

const gx = (n: number) => (n % GN) * G;
const gy = (n: number) => ((n / GN) | 0) * G;

/**
 * Slow fields on a coarser lattice (a node every `step` tiles), read bilinearly onto the grid: `f` fills `out` with
 * `k` values at a tile; the result is `k` grid fields. For noise whose finest octave is several lattice steps wide.
 */
function lattice(step: number, k: number, f: (x: number, y: number, out: Float64Array) => void): Float64Array[] {
  const LN = S / step + 1;
  const v: Float64Array[] = [];
  for (let c = 0; c < k; c++) v.push(new Float64Array(LN * LN));
  const tmp = new Float64Array(k);
  for (let j = 0; j < LN; j++)
    for (let i = 0; i < LN; i++) {
      f(i * step, j * step, tmp);
      for (let c = 0; c < k; c++) v[c][j * LN + i] = tmp[c];
    }
  const out: Float64Array[] = [];
  for (let c = 0; c < k; c++) out.push(new Float64Array(GNN));
  const r = step / G;
  for (let n = 0; n < GNN; n++) {
    const fi = (n % GN) / r;
    const fj = ((n / GN) | 0) / r;
    const i = Math.min(LN - 2, Math.floor(fi));
    const j = Math.min(LN - 2, Math.floor(fj));
    const tx = fi - i;
    const ty = fj - j;
    const q = j * LN + i;
    for (let c = 0; c < k; c++) {
      const a = v[c][q] + (v[c][q + 1] - v[c][q]) * tx;
      const b = v[c][q + LN] + (v[c][q + LN + 1] - v[c][q + LN]) * tx;
      out[c][n] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Distance from (px, py) to segment ab, and where along it (0..1). */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): [number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t - px;
  const qy = ay + dy * t - py;
  return [Math.sqrt(qx * qx + qy * qy), t];
}

/** A shape made of a bent chain of tapered capsules: signed distance (negative inside), in tiles. */
interface Chain {
  xs: number[];
  ys: number[];
  rs: number[];
}

/** Bounds of a chain grown by its widest radius plus `pad`: [x0, y0, x1, y1]. */
function chainBox(c: Chain, pad: number): [number, number, number, number] {
  const r = Math.max(...c.rs) + pad;
  return [Math.min(...c.xs) - r, Math.min(...c.ys) - r, Math.max(...c.xs) + r, Math.max(...c.ys) + r];
}

function chainSdf(c: Chain, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < c.xs.length; i++) {
    const [d, t] = segDist(x, y, c.xs[i], c.ys[i], c.xs[i + 1], c.ys[i + 1]);
    const v = d - (c.rs[i] + (c.rs[i + 1] - c.rs[i]) * t);
    if (v < best) best = v;
  }
  return best;
}

/**
 * Nearest source on the grid for every node (8SSEDT-style two-pass sweep, exact Euclidean distances to each source's
 * own point): `near[n]` is the source id, `-1` where none was reached.
 */
function nearestSources(near: Int32Array, best: Float64Array, px: ArrayLike<number>, py: ArrayLike<number>): void {
  const tryAt = (n: number, m: number) => {
    const id = near[m];
    if (id < 0) return;
    const dx = gx(n) - px[id];
    const dy = gy(n) - py[id];
    const d = dx * dx + dy * dy;
    if (d < best[n] || (d === best[n] && id < near[n])) {
      best[n] = d;
      near[n] = id;
    }
  };
  for (let j = 0; j < GN; j++) {
    for (let i = 0; i < GN; i++) {
      const n = j * GN + i;
      if (i > 0) tryAt(n, n - 1);
      if (j > 0) {
        tryAt(n, n - GN);
        if (i > 0) tryAt(n, n - GN - 1);
        if (i + 1 < GN) tryAt(n, n - GN + 1);
      }
    }
    for (let i = GN - 2; i >= 0; i--) tryAt(j * GN + i, j * GN + i + 1);
  }
  for (let j = GN - 1; j >= 0; j--) {
    for (let i = GN - 1; i >= 0; i--) {
      const n = j * GN + i;
      if (i + 1 < GN) tryAt(n, n + 1);
      if (j + 1 < GN) {
        tryAt(n, n + GN);
        if (i + 1 < GN) tryAt(n, n + GN + 1);
        if (i > 0) tryAt(n, n + GN - 1);
      }
    }
    for (let i = 1; i < GN; i++) tryAt(j * GN + i, j * GN + i - 1);
  }
}

/** Build the realm 2.0 geography on this seed. */
export function realm2Geo(seed: number): RealmGeo {
  return new RealmGeo(seed);
}

export class RealmGeo {
  readonly seed: number;
  readonly size = S;
  /** Milliseconds the build took. */
  readonly buildMs: number;
  readonly grid: GeoGrid;

  private readonly landN = new Float64Array(GNN);
  private readonly el = new Float64Array(GNN);
  private readonly coastD = new Float64Array(GNN);
  private readonly moist = new Float64Array(GNN);
  private readonly temp = new Float64Array(GNN);
  private readonly heat = new Float64Array(GNN);
  private readonly fill = new Float64Array(GNN);
  private readonly down = new Int32Array(GNN).fill(-1);
  private readonly acc = new Float64Array(GNN);
  private readonly lakeId = new Int32Array(GNN).fill(-1);
  private readonly riverId = new Int32Array(GNN).fill(-1);
  private readonly slope = new Float64Array(GNN);
  /** 0 on smooth plains to 1 in rough hills and mountains: scales the tile-level detail. */
  private readonly rough = new Float64Array(GNN);
  /** How slowly water crosses a flat at a node (1..4, a slow field): flats drain in curves, not grid lines. */
  private readonly flatW = new Float64Array(GNN);
  /** Nodes in flood order (lowest water level first), land only. */
  private order: number[] = [];
  private readonly lakesList: GeoLake[] = [];
  private mainCourse: GeoCourse | null | undefined;
  private valleyPath: number[] = [];
  private readonly riversList: GeoRiver[] = [];
  private readonly rangesList: GeoRange[] = [];
  /** Per 64-tile bucket: river segments whose valley reaches it (river * 65536 + segment). */
  private readonly buckets: number[][] = [];
  /** The buckets cut to SUB-tile squares (segsAt): places in `segs`. */
  private readonly sub: number[][] = [];
  /**
   * The river segments as flat numbers, SEG each: start x and y, the way to the end x and y, its length squared, then
   * the start and the change along it of the valley's reach, the water's height and the width, and the river's index.
   * `sub` holds places in it.
   */
  private segs = new Float64Array(0);
  private readonly valley: number[][] = [];
  /** The last tile `landnessAt` read, and what it found. */
  private landX = NaN;
  private landY = NaN;
  private landL = 0;
  private snowLine = 0;
  private rockLine = 0;
  private lowLine = 0;
  private highLine = 0;
  private steepLine = 0;
  private readonly sDetail: number;
  private readonly sClimate: number;

  constructor(seed: number) {
    const t0 = performance.now();
    this.seed = seed >>> 0;
    this.sDetail = geoMix(this.seed, 901);
    this.sClimate = geoMix(this.seed, 902);
    this.continent();
    this.coastField();
    this.relief();
    this.erode();
    this.findLakes();
    this.climate();
    this.traceRivers();
    this.grid = {
      step: G,
      n: GN,
      land: this.landN,
      elevation: this.el,
      coast: this.coastD,
      moisture: this.moist,
      temperature: this.temp,
      heat: this.heat,
      flow: this.acc,
      down: this.down,
      lake: this.lakeId,
      river: this.riverId,
    };
    this.buildMs = performance.now() - t0;
  }

  // ------------------------------------------------------------------ 1. the continent
  private continent(): void {
    const rng = new Rand(geoMix(this.seed, 1));
    const s1 = geoMix(this.seed, 2);
    const s2 = geoMix(this.seed, 3);
    const s3 = geoMix(this.seed, 4);
    const s4 = geoMix(this.seed, 5);
    const H = S / 2;
    // off the frame's middle, with a sea margin of its own on each side (a wobbling line, not a ruled one): the
    // continent sits in its sea rather than cropped to a square
    const ro = new Rand(geoMix(this.seed, 7));
    const sideBase = [150, 185, 240, 310];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(ro.next() * (i + 1));
      [sideBase[i], sideBase[j]] = [sideBase[j], sideBase[i]];
    }
    // the centre leans toward the narrow sides (N, E, S, W bases)
    const CX = H + 0.45 * (sideBase[1] - sideBase[3]) * -1 + (ro.next() - 0.5) * 60;
    const CY = H + 0.45 * (sideBase[2] - sideBase[0]) * -1 + (ro.next() - 0.5) * 60;
    const sS = geoMix(this.seed, 8);
    // each side's margin swings along it (bights and swells several hundred tiles long; less toward the frame)
    const swing = (t: number, k: number) => {
      const v = fbm(t / 520, k, sS, 3);
      return 200 * (v < 0 ? 0.4 * v : v);
    };
    const sideStart = (x: number, y: number): number => {
      // the distance from the frame at which each side's sea begins to press, least over the four sides
      const n = y - (sideBase[0] + swing(x, 1.5));
      const e = S - x - (sideBase[1] + swing(y, 5.5));
      const so = S - y - (sideBase[2] + swing(x, 9.5));
      const w = x - (sideBase[3] + swing(y, 13.5));
      return Math.min(n, e, so, w);
    };
    // the masses. The continent's guide reaches toward the frame only at four capes (a shape between a circle and a
    // diamond, turned), so the corners stay open sea with diagonal coasts; one or two big islands lie across straits
    // in those corners. The warp and the noise below give them their outline; the guide is sized so the land share
    // needs little growth (growing it would press the coast against the frame).
    const R = H - 95;
    const [rox, roy] = rng.dir();
    // a turn of at most about 25 degrees off the frame's axes (so the capes face the sides, not the corners)
    const tl = Math.sqrt((0.9 + 0.1 * Math.abs(rox)) * (0.9 + 0.1 * Math.abs(rox)) + 0.42 * 0.42 * roy * roy);
    const ca = (0.9 + 0.1 * Math.abs(rox)) / tl;
    const sa = (0.42 * roy) / tl;
    const diamond = 0.26 + rng.next() * 0.12;
    const mainAt = (x: number, y: number) => {
      const u = ((x - CX) * ca + (y - CY) * sa) / R;
      const v = ((y - CY) * ca - (x - CX) * sa) / R;
      return (1 - (diamond * (Math.abs(u) + Math.abs(v)) + (1 - diamond) * Math.sqrt(u * u + v * v))) * R;
    };
    // the open corners: a long peninsula runs into one or two of them (bent, tapering, sometimes swelling), a big
    // island lies across a strait in another
    const isles: { x: number; y: number; ox: number; oy: number; a: number; b: number }[] = [];
    const arms: Chain[] = [];
    {
      const corners = [0, 1, 2, 3];
      for (let i = corners.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [corners[i], corners[j]] = [corners[j], corners[i]];
      }
      const wantArms = 1 + (rng.next() < 0.45 ? 1 : 0);
      const wantIsle = rng.next() < 0.6 ? 1 : 0;
      for (const c of corners) {
        const kx = c & 1 ? 1 : -1;
        const ky = c & 2 ? 1 : -1;
        if (arms.length < wantArms) {
          // from well inside, toward the corner (turned up to ~35 degrees), stopping 230 tiles from the frame
          let hx = kx * 0.7071067811865476 + (rng.next() - 0.5) * 0.7;
          let hy = ky * 0.7071067811865476 + (rng.next() - 0.5) * 0.7;
          let hl = Math.sqrt(hx * hx + hy * hy);
          hx /= hl;
          hy /= hl;
          let x = H + hx * 420;
          let y = H + hy * 420;
          const xs = [x];
          const ys = [y];
          for (let k = 0; k < 14; k++) {
            const t = (rng.next() - 0.5) * 0.5;
            const nx = hx - hy * t;
            const ny = hy + hx * t;
            hl = Math.sqrt(nx * nx + ny * ny);
            hx = nx / hl;
            hy = ny / hl;
            const qx = x + hx * 70;
            const qy = y + hy * 70;
            if (Math.min(qx, qy, S - qx, S - qy) < 240) break;
            x = qx;
            y = qy;
            xs.push(x);
            ys.push(y);
          }
          if (xs.length >= 5) {
            const w0 = 150 + rng.next() * 80;
            const w1 = 55 + rng.next() * 50;
            const bulge = rng.next() < 0.5 ? 0 : 0.2 + rng.next() * 0.4;
            arms.push({
              xs,
              ys,
              rs: xs.map((_, i) => {
                const t = i / (xs.length - 1);
                return (w0 + (w1 - w0) * t) * (1 + bulge * smooth01(1 - Math.abs(3 * t - 2)));
              }),
            });
            continue;
          }
        }
        if (isles.length < wantIsle) {
          const r = 130 + rng.next() * 70;
          const cx = c & 1 ? S - r - 170 : r + 170;
          const cy = c & 2 ? S - r - 170 : r + 170;
          const gap = -mainAt(cx, cy) - r;
          if (gap < 70) continue;
          const [iox, ioy] = rng.dir();
          const st = 1 + rng.next() * 0.7;
          isles.push({ x: cx, y: cy, ox: iox, oy: ioy, a: Math.min(r * st, r + gap * 0.4), b: r / st });
        }
      }
    }
    // the warp (big swirls, then smaller ones on top) and the coast's noise at the warped place, on a 16-tile lattice
    const [wxA, wyA, nzA, nzB] = lattice(16, 4, (x, y, o) => {
      let wx = x + 160 * fbm(x / 760, y / 760, s1, 3);
      let wy = y + 160 * fbm(x / 760 + 41.7, y / 760 - 13.1, s1, 3);
      wx += 60 * fbm(wx / 230, wy / 230, s2, 3);
      wy += 60 * fbm(wx / 230 + 7.3, wy / 230 + 19.9, s2, 3);
      o[0] = wx;
      o[1] = wy;
      o[2] = 150 * fbm(wx / 620, wy / 620, s3, 4) + 50 * fbm(wx / 210, wy / 210, s3 + 5, 3);
      o[3] = 64 * fbm(wx / 230, wy / 230, s4 + 7, 3);
    });
    const armBox = arms.map((c) => chainBox(c, 200));
    const p0 = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) {
      const x = gx(n);
      const y = gy(n);
      const wx = wxA[n];
      const wy = wyA[n];
      let p = mainAt(wx, wy);
      for (const m of isles) {
        const u = ((wx - m.x) * m.ox + (wy - m.y) * m.oy) / m.a;
        const v = ((wy - m.y) * m.ox - (wx - m.x) * m.oy) / m.b;
        const d = (1 - Math.sqrt(u * u + v * v)) * Math.min(m.a, m.b);
        if (d > p) p = d;
      }
      arms.forEach((c, i) => {
        const b = armBox[i];
        if (wx < b[0] || wy < b[1] || wx > b[2] || wy > b[3]) return;
        const d = -chainSdf(c, wx, wy);
        if (d > p) p = d;
      });
      // the frame keeps its distance along a ragged line: where the land reaches it, a rugged coast of coves and
      // headlands rather than a straight one
      let fall = 0;
      const e0 = sideStart(x, y);
      if (e0 < 130) {
        const edge = e0 + 34 * fbm(x / 420, y / 420, s2 + 3, 2) - 95 * ridged(x / 150, y / 150, s2 + 4, 3) - 110 * ridged(x / 360, y / 360, s2 + 5, 2) + 60;
        fall = edge < 0 ? (edge * edge) / 36 : 0;
      }
      p0[n] = p + nzA[n] - fall;
    }
    // the first coast, at the land share
    const t0 = quantile(p0, 1 - GEO_LAND_SHARE);
    for (let n = 0; n < GNN; n++) p0[n] -= t0;
    // features on the first coast: an inland sea, gulfs, peninsulas
    const land0 = new Uint8Array(GNN);
    for (let n = 0; n < GNN; n++) land0[n] = p0[n] > 0 ? 1 : 0;
    const dist0 = this.distanceToCoast(land0);
    const pos: Chain[] = [];
    const neg: Chain[] = [];
    this.inlandSea(rng, land0, dist0, neg);
    this.gulfsAndCapes(rng, p0, land0, dist0, pos, neg);
    this.bigBays(land0, dist0, neg, CX, CY);
    const [fwx, fwy] = lattice(16, 2, (x, y, o) => {
      o[0] = x + 34 * fbm(x / 170, y / 170, s4, 2);
      o[1] = y + 34 * fbm(x / 170 + 3.3, y / 170 + 8.1, s4, 2);
    });
    const posBox = pos.map((c) => chainBox(c, 200));
    const negBox = neg.map((c) => chainBox(c, 200));
    const p1 = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) {
      const x = gx(n);
      const y = gy(n);
      const wx = fwx[n];
      const wy = fwy[n];
      let p = p0[n];
      pos.forEach((c, i) => {
        const b = posBox[i];
        if (wx < b[0] || wy < b[1] || wx > b[2] || wy > b[3]) return;
        const d = chainSdf(c, wx, wy);
        if (-d > p) p = -d;
      });
      neg.forEach((c, i) => {
        const b = negBox[i];
        if (wx < b[0] || wy < b[1] || wx > b[2] || wy > b[3]) return;
        const d = chainSdf(c, wx, wy);
        if (d < p) p = d;
      });
      // the coast's finer swing (bays, capes, points)
      p += nzB[n] + 16 * fbm(x / 60, y / 60, s4 + 9, 2);
      p1[n] = p;
    }
    const t1 = quantile(p1, 1 - GEO_LAND_SHARE);
    for (let n = 0; n < GNN; n++) this.landN[n] = p1[n] - t1;
    this.islets(rng, dist0);
    for (let n = 0; n < GNN; n++) {
      const edge = Math.min(gx(n), gy(n), S - gx(n), S - gy(n));
      if (this.landN[n] > edge - (GEO_MARGIN + 16)) this.landN[n] = edge - (GEO_MARGIN + 16);
    }
  }

  /** Distance to the coast (tiles) over the grid: positive on land, negative at sea. */
  private distanceToCoast(land: Uint8Array): Float64Array {
    const near = new Int32Array(GNN).fill(-1);
    const best = new Float64Array(GNN).fill(Infinity);
    const px: number[] = [];
    const py: number[] = [];
    for (let n = 0; n < GNN; n++) {
      const i = n % GN;
      const j = (n / GN) | 0;
      let edge = false;
      for (let d = 0; d < 4 && !edge; d++) {
        const a = i + DI[d];
        const b = j + DJ[d];
        if (a >= 0 && b >= 0 && a < GN && b < GN && land[b * GN + a] !== land[n]) edge = true;
      }
      if (!edge) continue;
      near[n] = px.length;
      best[n] = 0;
      px.push(gx(n));
      py.push(gy(n));
    }
    nearestSources(near, best, px, py);
    const out = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) {
      const d = near[n] < 0 ? 4 * S : Math.sqrt(best[n]) + G / 2;
      out[n] = land[n] ? d : -d;
    }
    return out;
  }

  /** The direction inland at a node (the field's uphill), unit length. */
  private inward(p: Float64Array, n: number): [number, number] {
    const i = n % GN;
    const j = (n / GN) | 0;
    const ax = p[j * GN + Math.min(GN - 1, i + 1)] - p[j * GN + Math.max(0, i - 1)];
    const ay = p[Math.min(GN - 1, j + 1) * GN + i] - p[Math.max(0, j - 1) * GN + i];
    const l = Math.sqrt(ax * ax + ay * ay);
    return l > 0 ? [ax / l, ay / l] : [1, 0];
  }

  private nodeAt(x: number, y: number): number {
    const i = Math.min(GN - 1, Math.max(0, Math.floor(x / G + 0.5)));
    const j = Math.min(GN - 1, Math.max(0, Math.floor(y / G + 0.5)));
    return j * GN + i;
  }

  /**
   * A large bay or inland sea: a wide body of water well inside the land, reached from the open coast through a neck
   * (a broad mouth makes a bay, a narrow one a strait). Never in the middle of the land: it is found by walking in from
   * a coast until the land is deep enough, so it sits to one side.
   */
  private inlandSea(rng: Rand, land: Uint8Array, dist: Float64Array, neg: Chain[]): void {
    const coast: number[] = [];
    for (let n = 0; n < GNN; n++) {
      const e = Math.min(gx(n), gy(n), S - gx(n), S - gy(n));
      if (land[n] && dist[n] < G * 1.5 && e > 160) coast.push(n);
    }
    for (let tries = 0; tries < 40 && coast.length; tries++) {
      const c = coast[Math.floor(rng.next() * coast.length)];
      const rb = 120 + rng.next() * 80;
      let x = gx(c);
      let y = gy(c);
      const xs = [x];
      const ys = [y];
      let ok = false;
      for (let s = 0; s < 900; s += 24) {
        const n = this.nodeAt(x, y);
        if (!land[n] && s > 48) break;
        if (dist[n] >= rb + 120) {
          ok = s >= 150;
          break;
        }
        const [ix, iy] = this.inward(dist, n);
        x += ix * 24;
        y += iy * 24;
        if (s % 96 === 72) xs.push(x), ys.push(y);
      }
      if (!ok) continue;
      xs.push(x);
      ys.push(y);
      // the mouth starts out at sea; the neck is a bent chain of even width
      const [ix0, iy0] = this.inward(dist, c);
      xs.unshift(gx(c) - ix0 * 90);
      ys.unshift(gy(c) - iy0 * 90);
      const neck = rng.next() < 0.5 ? 26 + rng.next() * 22 : 60 + rng.next() * 70;
      neg.push({ xs, ys, rs: xs.map((_, i) => (i === 0 ? neck * 1.6 : neck * (0.85 + 0.3 * rng.next()))) });
      // the body: an elongated basin across the way in
      const [dx, dy] = rng.dir();
      const len = rb * (0.5 + rng.next() * 0.6);
      const bend = (rng.next() - 0.5) * 0.8;
      neg.push({
        xs: [x - dx * len - dy * bend * len * 0.5, x, x + dx * len - dy * bend * len * 0.5],
        ys: [y - dy * len + dx * bend * len * 0.5, y, y + dy * len + dx * bend * len * 0.5],
        rs: [rb * 0.6, rb, rb * 0.55],
      });
      return;
    }
  }

  /**
   * A large bay cut into the south coast and another into the east coast (a long side otherwise reads as a ruled
   * edge): from out at sea, inland while the land keeps deepening around it, wide at the mouth, narrowing inside.
   */
  private bigBays(land: Uint8Array, dist: Float64Array, neg: Chain[], cx: number, cy: number): void {
    const rng = new Rand(geoMix(this.seed, 9));
    for (const [ox, oy] of [
      [0, 1],
      [1, 0],
    ]) {
      // the outermost coast node across a band of the side, off its middle
      const along = (rng.next() - 0.5) * 520;
      const bx = cx + oy * along;
      const by = cy + ox * along;
      let best = -1;
      let far = -Infinity;
      for (let n = 0; n < GNN; n++) {
        if (!land[n] || dist[n] >= G * 1.5) continue;
        const x = gx(n);
        const y = gy(n);
        const off = ox ? y - by : x - bx;
        if (off < -40 || off > 40) continue;
        const out = ox ? x : y;
        if (out > far) (far = out), (best = n);
      }
      if (best < 0) continue;
      let h: [number, number] = [-ox, -oy];
      let x = gx(best);
      let y = gy(best);
      const xs = [x + ox * 130, x];
      const ys = [y + oy * 130, y];
      const len = 340 + rng.next() * 160;
      for (let st = 55; st <= len; st += 55) {
        const t = (rng.next() - 0.5) * 0.55;
        const c = Math.sqrt(1 - t * t);
        const nx = h[0] * c - h[1] * t;
        const ny = h[0] * t + h[1] * c;
        const l = Math.sqrt(nx * nx + ny * ny);
        h = [nx / l, ny / l];
        const qx = x + h[0] * 55;
        const qy = y + h[1] * 55;
        const m = this.nodeAt(qx, qy);
        if (!land[m] || dist[m] < Math.min(170, st * 0.5)) break;
        x = qx;
        y = qy;
        xs.push(x);
        ys.push(y);
      }
      if (xs.length < 5) continue;
      const w0 = 120 + rng.next() * 60;
      const bulge = 0.15 + rng.next() * 0.35;
      neg.push({
        xs,
        ys,
        rs: xs.map((_, i) => {
          const t = i / (xs.length - 1);
          return (w0 + (28 - w0) * t * t) * (1 + bulge * smooth01(1 - Math.abs(3 * t - 1.8)));
        }),
      });
    }
  }

  /** Gulfs cut into the first coast and peninsulas pushed out of it, well apart. */
  private gulfsAndCapes(rng: Rand, p: Float64Array, land: Uint8Array, dist: Float64Array, pos: Chain[], neg: Chain[]): void {
    const coast: number[] = [];
    for (let n = 0; n < GNN; n++) if (land[n] && dist[n] < G * 1.5) coast.push(n);
    for (let i = coast.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const t = coast[i];
      coast[i] = coast[j];
      coast[j] = t;
    }
    const used: [number, number][] = [];
    const far = (x: number, y: number, r: number) => used.every(([ux, uy]) => (ux - x) * (ux - x) + (uy - y) * (uy - y) >= r * r);
    for (const c of neg) for (let i = 0; i < c.xs.length; i++) used.push([c.xs[i], c.ys[i]]);
    const wantG = 2 + (rng.next() < 0.5 ? 1 : 0);
    const wantP = 2 + (rng.next() < 0.6 ? 1 : 0);
    let gulfs = 0;
    let caps = 0;
    const turn = (h: [number, number], t: number): [number, number] => {
      const c = Math.sqrt(1 - t * t);
      const x = h[0] * c - h[1] * t;
      const y = h[0] * t + h[1] * c;
      const l = Math.sqrt(x * x + y * y);
      return [x / l, y / l];
    };
    for (const n of coast) {
      if (gulfs >= wantG && caps >= wantP) break;
      const x0 = gx(n);
      const y0 = gy(n);
      const edge = Math.min(x0, y0, S - x0, S - y0);
      if (edge < 260 || !far(x0, y0, 420)) continue;
      const inw = this.inward(p, n);
      if (gulfs < wantG) {
        // a gulf: from 100 tiles out at sea, inland while the land keeps getting deeper
        const len = 300 + rng.next() * 260;
        const xs = [x0 - inw[0] * 100, x0];
        const ys = [y0 - inw[1] * 100, y0];
        let h: [number, number] = [inw[0], inw[1]];
        let x = x0;
        let y = y0;
        let ok = true;
        for (let s = 60; s <= len; s += 60) {
          h = turn(h, (rng.next() - 0.5) * 0.5);
          x += h[0] * 60;
          y += h[1] * 60;
          const m = this.nodeAt(x, y);
          if (!land[m] || dist[m] < Math.min(140, s * 0.45)) {
            ok = s > 200;
            break;
          }
          xs.push(x);
          ys.push(y);
        }
        if (ok && xs.length >= 5) {
          const w0 = 60 + rng.next() * 50;
          const rs = xs.map((_, i) => w0 + (16 - w0) * (i / (xs.length - 1)) * (i / (xs.length - 1)));
          neg.push({ xs, ys, rs });
          gulfs++;
          for (let i = 0; i < xs.length; i++) used.push([xs[i], ys[i]]);
          continue;
        }
      }
      if (caps < wantP) {
        // a peninsula: from 80 tiles inland, out to sea while the sea ahead stays open and the frame far
        const len = 240 + rng.next() * 260;
        const out: [number, number] = [-inw[0], -inw[1]];
        const xs = [x0 + inw[0] * 80, x0];
        const ys = [y0 + inw[1] * 80, y0];
        let h = out;
        let x = x0;
        let y = y0;
        for (let s = 50; s <= len; s += 50) {
          h = turn(h, (rng.next() - 0.5) * 0.6);
          const nx = x + h[0] * 50;
          const ny = y + h[1] * 50;
          const ahead = this.nodeAt(nx + h[0] * 140, ny + h[1] * 140);
          const e = Math.min(nx, ny, S - nx, S - ny);
          if (e < 300 || land[ahead]) break;
          x = nx;
          y = ny;
          xs.push(x);
          ys.push(y);
        }
        if (xs.length >= 6) {
          const w0 = 70 + rng.next() * 40;
          const bulge = 0.25 + rng.next() * 0.6;
          const rs = xs.map((_, i) => {
            const t = i / (xs.length - 1);
            return w0 * (1 - 0.72 * t) * (1 + bulge * smooth01(1 - Math.abs(2 * t - 1.2)));
          });
          pos.push({ xs, ys, rs });
          caps++;
          for (let i = 0; i < xs.length; i++) used.push([xs[i], ys[i]]);
        }
      }
    }
  }

  /** Offshore islets: small groups strewn on the shelf (by the first coast's distances), never near the frame. */
  private islets(rng: Rand, dist: Float64Array): void {
    const land = new Uint8Array(GNN);
    for (let n = 0; n < GNN; n++) land[n] = this.landN[n] > 0 ? 1 : 0;
    const cand: number[] = [];
    for (let n = 0; n < GNN; n++) {
      const e = Math.min(gx(n), gy(n), S - gx(n), S - gy(n));
      if (!land[n] && dist[n] < -36 && dist[n] > -200 && e > 200) cand.push(n);
    }
    if (!cand.length) return;
    const groups = 16 + rng.int(0, 10);
    for (let g = 0; g < groups; g++) {
      const c = cand[Math.floor(rng.next() * cand.length)];
      let x = gx(c);
      let y = gy(c);
      const [dx, dy] = rng.dir();
      const count = 1 + Math.floor(rng.next() * rng.next() * 6);
      for (let k = 0; k < count; k++) {
        const r = 10 + rng.next() * (k ? 18 : 30);
        const e = Math.min(x, y, S - x, S - y);
        if (e < 190) break;
        const i0 = Math.max(0, Math.floor((x - r - 160) / G));
        const i1 = Math.min(GN - 1, Math.ceil((x + r + 160) / G));
        const j0 = Math.max(0, Math.floor((y - r - 160) / G));
        const j1 = Math.min(GN - 1, Math.ceil((y + r + 160) / G));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const n = j * GN + i;
            const qx = i * G - x;
            const qy = j * G - y;
            const d = Math.sqrt(qx * qx + qy * qy);
            const v = r - d;
            // a shelf that fades into the sea floor around it (no rim)
            if (v > this.landN[n]) this.landN[n] += (v - this.landN[n]) * (1 - smooth01((d - r) / 130));
          }
        const step = 26 + rng.next() * 40;
        x += dx * step + (rng.next() - 0.5) * 30;
        y += dy * step + (rng.next() - 0.5) * 30;
      }
    }
  }

  private coastField(): void {
    const land = new Uint8Array(GNN);
    for (let n = 0; n < GNN; n++) land[n] = this.landN[n] > 0 ? 1 : 0;
    this.coastD.set(this.distanceToCoast(land));
  }

  // ------------------------------------------------------------------ 2. relief
  /** Mountain range spines: curving walks from deep inland, with branches. */
  private spines(rng: Rand): { px: number[]; py: number[]; ph: number[]; pw: number[] } {
    const px: number[] = [];
    const py: number[] = [];
    const ph: number[] = [];
    const pw: number[] = [];
    const sr = geoMix(this.seed, 20);
    const deep: number[] = [];
    let maxD = 0;
    for (let n = 0; n < GNN; n++) if (this.coastD[n] > maxD) maxD = this.coastD[n];
    for (let n = 0; n < GNN; n++) if (this.coastD[n] > Math.min(170, 0.45 * maxD)) deep.push(n);
    // clear of every spine point before `from`, but those of the range it branches from (in [skip0, skip1))
    const clear = (x: number, y: number, r: number, from: number, skip0 = 0, skip1 = 0) => {
      for (let k = 0; k < from; k++)
        if ((k < skip0 || k >= skip1) && (px[k] - x) * (px[k] - x) + (py[k] - y) * (py[k] - y) < r * r) return false;
      return true;
    };
    const walk = (x0: number, y0: number, h0: [number, number], len: number, height: number, width: number, parent: number, depth: number, key: number, ps = 0, pe = 0) => {
      const start = px.length;
      const pts: [number, number][] = [];
      for (const sgn of [1, -1]) {
        if (sgn < 0 && parent >= 0) break;
        let h: [number, number] = [h0[0] * sgn, h0[1] * sgn];
        let x = x0;
        let y = y0;
        const half = parent >= 0 ? len : len / 2;
        const side: [number, number][] = [];
        for (let s = 0; s < half; s += 12) {
          const t = noise(s / 560, key * 3.1 + sgn, sr) * 0.045 + noise(s / 190, key * 1.7 - sgn, sr + 3) * 0.05;
          const c = Math.sqrt(1 - t * t);
          const nx = h[0] * c - h[1] * t;
          const ny = h[0] * t + h[1] * c;
          const l = Math.sqrt(nx * nx + ny * ny);
          h = [nx / l, ny / l];
          x += h[0] * 12;
          y += h[1] * 12;
          const m = this.nodeAt(x, y);
          if (this.coastD[m] < 24) break;
          if (s > 60 && !clear(x, y, 150, start, ps, pe)) break;
          // a branch keeps off its own range once clear of the fork
          if (parent >= 0 && s > 150 && !clear(x, y, 110, pe, ps, ps)) break;
          side.push([x, y]);
        }
        if (sgn > 0) pts.push(...side);
        else pts.unshift(...side.reverse());
      }
      if (pts.length < 8) return;
      const total = pts.length * 12;
      const idx = this.rangesList.length;
      this.rangesList.push({ index: idx, points: pts.map(([a, b]) => [Math.floor(a + 0.5), Math.floor(b + 0.5)] as [number, number]), parent, height });
      pts.forEach(([x, y], i) => {
        const s = i * 12;
        const ends = smooth01(Math.min(s, total - s) / 260);
        px.push(x);
        py.push(y);
        ph.push(height * (0.35 + 0.65 * ends) * (0.75 + 0.5 * (0.5 + 0.5 * noise(s / 280, key * 5.7, sr + 1))));
        pw.push(width * (0.7 + 0.6 * (0.5 + 0.5 * noise(s / 330, key * 2.3, sr + 2))) * (0.6 + 0.4 * ends));
      });
      if (depth >= 2) return;
      const own0 = start;
      const own1 = px.length;
      // branches off the spine, angled away
      for (let i = 10; i + 10 < pts.length; i += 22 + Math.floor(rng.next() * 14)) {
        if (rng.next() > 0.55) continue;
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        const l = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) || 1;
        const t = (0.55 + rng.next() * 0.3) * (rng.next() < 0.5 ? -1 : 1);
        const c = Math.sqrt(1 - t * t);
        const hx = (bx - ax) / l;
        const hy = (by - ay) / l;
        walk(ax, ay, [hx * c - hy * t, hx * t + hy * c], len * (0.25 + rng.next() * 0.3), height * 0.72, width * 0.75, idx, depth + 1, key * 7 + i, own0, own1);
      }
    };
    const mains = 3 + rng.int(0, 1);
    let made = 0;
    for (let tries = 0; tries < 60 && made < mains + 3; tries++) {
      if (!deep.length) break;
      const n = deep[Math.floor(rng.next() * deep.length)];
      const x = gx(n);
      const y = gy(n);
      if (!clear(x, y, 330, px.length)) continue;
      const major = made < mains;
      walk(x, y, rng.dir(), major ? 900 + rng.next() * 700 : 360 + rng.next() * 300, major ? 0.5 + rng.next() * 0.22 : 0.26 + rng.next() * 0.12, major ? 95 + rng.next() * 40 : 70, -1, major ? 0 : 1, made + 1);
      made++;
    }
    // low ridges through the land farthest from every range (a long arm or a broad plain would else be one even
    // green): along the way the land runs on longest from there
    const rl = new Rand(geoMix(this.seed, 23));
    // places already looked at count as served (a spine point that raises nothing)
    const sx: number[] = [];
    const sy: number[] = [];
    for (let k = 0; k < 4; k++) {
      const qx = px.concat(sx);
      const qy = py.concat(sy);
      const near = new Int32Array(GNN).fill(-1);
      const best = new Float64Array(GNN).fill(Infinity);
      qx.forEach((x, q) => {
        const n = this.nodeAt(x, qy[q]);
        const dx = gx(n) - x;
        const dy = gy(n) - qy[q];
        if (dx * dx + dy * dy < best[n]) (best[n] = dx * dx + dy * dy), (near[n] = q);
      });
      if (qx.length) nearestSources(near, best, qx, qy);
      let far = -1;
      let fd = LOW_RIDGE_GAP * LOW_RIDGE_GAP;
      for (let n = 0; n < GNN; n++) if (this.coastD[n] >= 50 && best[n] > fd) (fd = best[n]), (far = n);
      if (far < 0) break;
      const x0 = gx(far);
      const y0 = gy(far);
      let bh: [number, number] = [1, 0];
      let bl = -1;
      for (let d = 0; d < 8; d++) {
        const h: [number, number] = [DI[d] / (d < 4 ? 1 : SQRT2), DJ[d] / (d < 4 ? 1 : SQRT2)];
        let run = 0;
        for (const sg of [1, -1]) {
          for (let st = 24; st <= 480; st += 24) {
            const m = this.nodeAt(x0 + h[0] * st * sg, y0 + h[1] * st * sg);
            if (this.coastD[m] < 30) break;
            run += 24;
          }
        }
        if (run > bl) (bl = run), (bh = h);
      }
      const before = px.length;
      // too short to carry a ridge: served all the same, look elsewhere
      if (bl >= 240) walk(x0, y0, bh, Math.min(760, bl + 60), 0.12 + rl.next() * 0.08, 48 + rl.next() * 18, -1, 2, 40 + k);
      if (px.length === before) sx.push(x0), sy.push(y0);
    }
    return { px, py, ph, pw };
  }

  private relief(): void {
    {
      const sF = geoMix(this.seed, 17);
      const [fA] = lattice(16, 1, (x, y, o) => {
        o[0] = fbm(x / 70, y / 70, sF, 2);
      });
      for (let n = 0; n < GNN; n++) this.flatW[n] = 1 + 3 * smooth01(0.5 + 1.6 * fA[n]);
    }
    const rng = new Rand(geoMix(this.seed, 10));
    const { px, py, ph, pw } = this.spines(rng);
    const near = new Int32Array(GNN).fill(-1);
    const best = new Float64Array(GNN).fill(Infinity);
    px.forEach((x, k) => {
      const n = this.nodeAt(x, py[k]);
      const dx = gx(n) - x;
      const dy = gy(n) - py[k];
      const d = dx * dx + dy * dy;
      if (d < best[n]) (best[n] = d), (near[n] = k);
    });
    nearestSources(near, best, px, py);
    const sU = geoMix(this.seed, 11);
    const sP = geoMix(this.seed, 12);
    const sH = geoMix(this.seed, 13);
    const sR = geoMix(this.seed, 14);
    const sW = geoMix(this.seed, 15);
    const [upA, platA, widA] = lattice(32, 3, (x, y, o) => {
      o[0] = 0.5 + 0.5 * fbm(x / 820, y / 820, sU, 3);
      o[1] = 0.5 + 0.5 * fbm(x / 560, y / 560, sP, 3);
      o[2] = 0.5 + 0.5 * fbm(x / 160, y / 160, sW, 2);
    });
    for (let n = 0; n < GNN; n++) {
      const x = gx(n);
      const y = gy(n);
      const D = this.coastD[n];
      if (this.landN[n] <= 0) {
        this.el[n] = -0.01 + (D < -400 ? -0.4 : D * 0.001);
        continue;
      }
      const coastF = smooth01(D / 260);
      // uplands and lowlands: broad plains (nearly flat), rolling country, rough hills
      const up = upA[n];
      const hilly = smooth01((up - 0.42) / 0.3);
      const plat = smooth01((platA[n] - 0.64) / 0.05);
      let e = 0.006 + coastF * (0.012 + 0.07 * up + 0.16 * hilly * hilly) + plat * coastF * 0.11;
      e += (0.003 + 0.075 * hilly * hilly) * coastF * fbm(x / 150, y / 150, sH, 4);
      // a faint undulation of the plains: water finds winding ways across them, not grid lines
      e += 0.006 * coastF * (1 - 0.6 * hilly) * fbm(x / 80, y / 80, sH + 7, 3);
      // mountains along the spines, foothills around them
      const k = near[n];
      if (k >= 0) {
        const d = Math.sqrt(best[n]) * (0.7 + 0.6 * widA[n]);
        const w = pw[k];
        const R = d < 2.8 * w ? ridged(x / 230, y / 230, sR, 5) : 0;
        if (d < w) {
          const t = d / w;
          e += ph[k] * (1 - t * t) * (1 - t * t) * (0.25 + 0.9 * R);
        }
        if (d < 2.8 * w) {
          const t = d / (2.8 * w);
          e += ph[k] * 0.3 * (1 - t * t) * (0.35 + 0.65 * R);
        }
      }
      // rocky hill country here and there
      if (hilly > 0) e += 0.07 * coastF * hilly * hilly * hilly * ridged(x / 120, y / 120, sR + 3, 3);
      this.el[n] = e < 0.004 ? 0.004 : e;
      let mt = 0;
      if (k >= 0) {
        const t = Math.sqrt(best[n]) / (2.2 * pw[k]);
        mt = t < 1 ? 1 - t : 0;
      }
      this.rough[n] = clamp01(0.15 + 0.85 * hilly * coastF + mt);
    }
    this.rollPlains();
    this.greatValley(rng);
  }

  /**
   * Gentle, even slopes (a coastal ramp, a plateau's tilt) drain in ruled lines on a grid: every node falls the same
   * way, so streams run straight and side by side like a comb. Roll the ground in proportion to its own tilt (more
   * on gentle ground, never enough to dam it): the fall line turns from place to place, so water winds across
   * plains and plateaus and gullies branch.
   */
  private rollPlains(): void {
    const sQ = geoMix(this.seed, 16);
    const [qA, qB] = lattice(16, 2, (x, y, o) => {
      o[0] = fbm(x / 130, y / 130, sQ, 3);
      o[1] = fbm(x / 47, y / 47, sQ + 1, 2);
    });
    const base = Float64Array.from(this.el);
    for (let n = 0; n < GNN; n++) {
      if (this.landN[n] <= 0) continue;
      const i = n % GN;
      const j = (n / GN) | 0;
      const at = (a: number, b: number) => {
        if (a < 0 || b < 0 || a >= GN || b >= GN) return base[n];
        const m = b * GN + a;
        return this.landN[m] > 0 ? base[m] : base[n];
      };
      const ax = (at(i + 1, j) - at(i - 1, j)) / (2 * G);
      const ay = (at(i, j + 1) - at(i, j - 1)) / (2 * G);
      let t = Math.sqrt(ax * ax + ay * ay);
      if (t > ROLL_TILT) t = ROLL_TILT;
      this.el[n] += ROLL * t * (130 * qA[n] + 30 * qB[n]);
      if (this.el[n] < 0.004) this.el[n] = 0.004;
    }
  }

  /**
   * The great river's valley: from the highlands to a far coast, the way a river would find through low ground (a
   * cheapest path that shuns heights), bent into a long S by two waypoints, then cut down as a broad valley whose
   * floor only falls toward the sea. The flood later gathers its river and tributaries on its own.
   */
  private greatValley(rng: Rand): void {
    const land = (n: number) => this.landN[n] > 0;
    // the source: high ground well inland
    const els: number[] = [];
    let maxD = 0;
    for (let n = 0; n < GNN; n++) if (this.landN[n] > 0 && this.coastD[n] > maxD) maxD = this.coastD[n];
    for (let n = 0; n < GNN; n++) if (this.landN[n] > 0 && this.coastD[n] > 0.35 * maxD) els.push(this.el[n]);
    if (!els.length) return;
    const high = quantile(els, 0.7);
    const src: number[] = [];
    for (let n = 0; n < GNN; n++) if (this.landN[n] > 0 && this.coastD[n] > 0.35 * maxD && this.el[n] >= high) src.push(n);
    const coast: number[] = [];
    for (let n = 0; n < GNN; n++) {
      const e = Math.min(gx(n), gy(n), S - gx(n), S - gy(n));
      if (this.landN[n] > 0 && this.coastD[n] < G * 1.5 && e > 220) coast.push(n);
    }
    let wcost: Float64Array | null = null;
    let bestWind = 0;
    let found = 0;
    for (let tries = 0; tries < 30 && src.length && coast.length; tries++) {
      const a = src[Math.floor(rng.next() * src.length)];
      const ax = gx(a);
      const ay = gy(a);
      // a mouth 800-1300 tiles away
      const far = coast.filter((c) => {
        const d2 = (gx(c) - ax) * (gx(c) - ax) + (gy(c) - ay) * (gy(c) - ay);
        return d2 > 800 * 800 && d2 < 1300 * 1300;
      });
      if (!far.length) continue;
      const b = far[Math.floor(rng.next() * far.length)];
      const bx = gx(b);
      const by = gy(b);
      const D = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      // two waypoints off the straight line, on either side
      const h = (0.17 + rng.next() * 0.1) * D * (rng.next() < 0.5 ? 1 : -1);
      const px = -(by - ay) / D;
      const py = (bx - ax) / D;
      const way = [a];
      let ok = true;
      for (const [f, sgn] of [
        [1 / 3, 1],
        [2 / 3, -1],
      ]) {
        const w = this.nodeAt(ax + (bx - ax) * f + px * h * sgn, ay + (by - ay) * f + py * h * sgn);
        if (!land(w) || this.coastD[w] < 110) {
          ok = false;
          break;
        }
        way.push(w);
      }
      if (!ok) continue;
      way.push(b);
      if (!wcost) {
        wcost = new Float64Array(GNN).fill(Infinity);
        const sw = geoMix(this.seed, 21);
        const [wn, wm] = lattice(16, 2, (x, y, o) => {
          o[0] = noise(x / 260, y / 260, sw);
          o[1] = fbm(x / 90, y / 90, sw + 1, 2);
        });
        for (let n = 0; n < GNN; n++) {
          if (this.landN[n] <= 0) continue;
          const e = this.el[n];
          // a mid-scale term too, so the cheapest way over even ground bends instead of running down a grid line
          wcost[n] = 1.8 + 30 * e + 12 * e * e + 0.8 * wn[n] + 1.4 * wm[n] + (this.coastD[n] < 60 ? 8 : 0);
        }
      }
      const path: number[] = [a];
      for (let i = 0; i + 1 < way.length && ok; i++) {
        const leg = this.cheapestPath(way[i], way[i + 1], wcost);
        if (!leg) ok = false;
        else path.push(...leg.slice(1));
      }
      if (!ok || path.length < 40) continue;
      // the most winding of a few ways (a long valley that bends, not a straight trench)
      let len = 0;
      for (let i = 1; i < path.length; i++) len += path[i] - path[i - 1] === 1 || path[i - 1] - path[i] === 1 || path[i] - path[i - 1] === GN || path[i - 1] - path[i] === GN ? G : G * SQRT2;
      const wind = len / D;
      if (wind > bestWind) (bestWind = wind), (this.valleyPath = path);
      if (wind >= 1.6 || ++found >= 6) break;
    }
    if (this.valleyPath.length) this.valleyPath = this.bendPath(this.valleyPath);
    if (this.valleyPath.length) this.cutValley(this.valleyPath);
  }

  /**
   * A grid path's straight reaches swung into long bends: the path is smoothed into a line, swung sideways by slow
   * noise along its length (none at its ends), and walked back onto the grid as a chain of touching nodes (loops cut
   * out; any node that would leave the land keeps the old path's place).
   */
  private bendPath(path: number[]): number[] {
    let pts: [number, number][] = path.map((n) => [gx(n), gy(n)]);
    for (let it = 0; it < 3; it++) {
      const np: [number, number][] = [pts[0]];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        if (i > 0) np.push([(3 * a[0] + b[0]) / 4, (3 * a[1] + b[1]) / 4]);
        if (i + 2 < pts.length) np.push([(a[0] + 3 * b[0]) / 4, (a[1] + 3 * b[1]) / 4]);
      }
      np.push(pts[pts.length - 1]);
      pts = np;
    }
    const m = pts.length;
    const cum = new Float64Array(m);
    for (let i = 1; i < m; i++) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dy = pts[i][1] - pts[i - 1][1];
      cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dy * dy);
    }
    const L = cum[m - 1];
    const sB = geoMix(this.seed, 22);
    const out: [number, number][] = pts.map((p) => [p[0], p[1]]);
    for (let i = 1; i + 1 < m; i++) {
      const tx = pts[i + 1][0] - pts[i - 1][0];
      const ty = pts[i + 1][1] - pts[i - 1][1];
      const tl = Math.sqrt(tx * tx + ty * ty) || 1;
      const taper = smooth01(cum[i] / 160) * smooth01((L - cum[i]) / 160);
      const o = VALLEY_BEND * taper * (noise(cum[i] / 330, 0.5, sB) + 0.45 * noise(cum[i] / 130, 7.5, sB + 1));
      const x = pts[i][0] + (-ty / tl) * o;
      const y = pts[i][1] + (tx / tl) * o;
      const k = this.nodeAt(x, y);
      if (this.landN[k] > 0 && this.coastD[k] >= 40) out[i] = [x, y];
    }
    const chain: number[] = [];
    const at = new Map<number, number>();
    const add = (k: number) => {
      if (chain.length && chain[chain.length - 1] === k) return;
      const seen = at.get(k);
      if (seen !== undefined) {
        for (let q = seen + 1; q < chain.length; q++) at.delete(chain[q]);
        chain.length = seen + 1;
        return;
      }
      at.set(k, chain.length);
      chain.push(k);
    };
    add(path[0]);
    for (let i = 0; i + 1 < m; i++) {
      const [ax, ay] = out[i];
      const [bx, by] = out[i + 1];
      const d = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      const steps = Math.max(1, Math.ceil(d / (G / 3)));
      for (let s = 1; s <= steps; s++) add(this.nodeAt(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps));
    }
    add(path[path.length - 1]);
    // the walk can step corner to corner only through a touching node: fill a diagonal gap with its side node
    for (let i = 0; i + 1 < chain.length; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      const di = Math.abs((a % GN) - (b % GN));
      const dj = Math.abs(((a / GN) | 0) - ((b / GN) | 0));
      if (di > 1 || dj > 1) return path;
    }
    for (const k of chain) if (this.landN[k] <= 0) return path;
    return chain;
  }

  /** The cheapest way over land between two nodes, shunning heights (A* on the grid, step costs from `w`). */
  private cheapestPath(from: number, to: number, w: Float64Array): number[] | null {
    const cost = new Float64Array(GNN).fill(Infinity);
    const prev = new Int32Array(GNN).fill(-1);
    const pq = new PQ(GNN * 8);
    const tx = gx(to);
    const ty = gy(to);
    const h = (n: number) => {
      const dx = gx(n) - tx;
      const dy = gy(n) - ty;
      return Math.sqrt(dx * dx + dy * dy) * 1.8;
    };
    cost[from] = 0;
    pq.push(h(from), from);
    while (pq.size) {
      const c = pq.pop();
      if (c === to) break;
      if (pq.key > cost[c] + h(c) + 1e-9) continue;
      const ci = c % GN;
      const cj = (c / GN) | 0;
      for (let d = 0; d < 8; d++) {
        const i = ci + DI[d];
        const j = cj + DJ[d];
        if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
        const n = j * GN + i;
        if (w[n] === Infinity && n !== to) continue;
        const k = cost[c] + DL[d] * (n === to ? 1.8 : w[n]);
        if (k < cost[n]) {
          cost[n] = k;
          prev[n] = c;
          pq.push(k + h(n), n);
        }
      }
    }
    if (prev[to] < 0) return null;
    const out: number[] = [];
    for (let n = to; n >= 0; n = prev[n]) out.push(n);
    return out.reverse();
  }

  /** Cut a valley along a path: a floor that only falls toward its end, and sides that open wider downstream. */
  private cutValley(path: number[]): void {
    const m = path.length;
    const cum = new Float64Array(m);
    for (let i = 1; i < m; i++) {
      const dx = gx(path[i]) - gx(path[i - 1]);
      const dy = gy(path[i]) - gy(path[i - 1]);
      cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dy * dy);
    }
    const L = cum[m - 1];
    const b0 = Math.min(0.3, this.el[path[0]]);
    const bed = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const t = cum[i] / L;
      const prof = b0 * (1 - t) * (0.3 + 0.7 * (1 - t));
      let b = Math.min(prof, this.el[path[i]]);
      if (i > 0 && b > bed[i - 1] - 1e-5) b = bed[i - 1] - 1e-5;
      bed[i] = b > 0.003 ? b : 0.003;
    }
    const near = new Int32Array(GNN).fill(-1);
    const best = new Float64Array(GNN).fill(Infinity);
    const px: number[] = [];
    const py: number[] = [];
    path.forEach((n, i) => {
      near[n] = i;
      best[n] = 0;
      px.push(gx(n));
      py.push(gy(n));
    });
    nearestSources(near, best, px, py);
    for (let n = 0; n < GNN; n++) {
      const i = near[n];
      if (i < 0 || this.landN[n] <= 0) continue;
      const W = 60 + 70 * (cum[i] / L);
      const d = Math.sqrt(best[n]);
      if (d >= W) continue;
      const v = smooth01(d / W);
      const e = bed[i] + (this.el[n] - bed[i]) * v;
      if (e < this.el[n]) this.el[n] = e;
    }
    for (let i = 0; i < m; i++) this.el[path[i]] = Math.min(this.el[path[i]], bed[i]);
  }

  // ------------------------------------------------------------------ 4. water (flood, carve, lakes)
  /** Priority flood from the coast: water levels (`fill`), downhill links and flood order, then flow. */
  private flood(): void {
    const pq = new PQ(GNN + 8);
    const done = new Uint8Array(GNN);
    this.down.fill(-1);
    this.order = [];
    for (let n = 0; n < GNN; n++) {
      if (this.landN[n] > 0) continue;
      this.fill[n] = 0;
      done[n] = 1;
      const i = n % GN;
      const j = (n / GN) | 0;
      for (let d = 0; d < 8; d++) {
        const a = i + DI[d];
        const b = j + DJ[d];
        if (a >= 0 && b >= 0 && a < GN && b < GN && this.landN[b * GN + a] > 0) {
          pq.push(0, n);
          break;
        }
      }
    }
    while (pq.size) {
      const c = pq.pop();
      if (this.landN[c] > 0) this.order.push(c);
      const ci = c % GN;
      const cj = (c / GN) | 0;
      for (let d = 0; d < 8; d++) {
        const i = ci + DI[d];
        const j = cj + DJ[d];
        if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
        const n = j * GN + i;
        if (done[n]) continue;
        done[n] = 1;
        // across a flat (a filled basin) the water takes a winding way: the step's rise varies slowly over the ground
        this.fill[n] = Math.max(this.el[n], this.fill[c] + 1e-6 * this.flatW[n]);
        this.down[n] = c;
        pq.push(this.fill[n], n);
      }
    }
    this.acc.fill(0);
    for (const n of this.order) this.acc[n] = 1;
    for (let k = this.order.length - 1; k >= 0; k--) {
      const n = this.order[k];
      const d = this.down[n];
      if (d >= 0 && this.landN[d] > 0) this.acc[d] += this.acc[n];
    }
  }

  /**
   * Valleys: every node may stand no higher above its downhill neighbour than the water draining through it allows
   * (big rivers fall gently, brooks steeply), so the land is cut by a branching net of valleys down to the sea. Basins
   * keep their floors (they become lakes). Then a second flood on the carved ground.
   */
  private erode(): void {
    this.flood();
    const carved = new Float64Array(this.el);
    for (const n of this.order) {
      const d = this.down[n];
      const base = this.landN[d] > 0 ? carved[d] : 0;
      let k = 0;
      for (; k < 8; k++) if ((n % GN) + DI[k] === d % GN && ((n / GN) | 0) + DJ[k] === ((d / GN) | 0)) break;
      const lim = base + DL[k < 8 ? k : 0] * (SLOPE_MIN + SLOPE_K / Math.sqrt(this.acc[n]));
      if (lim < carved[n]) carved[n] = lim;
    }
    // valley sides: the cut spreads a little to the neighbours (open valleys, not slots)
    const cut = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) cut[n] = this.landN[n] > 0 ? this.el[n] - carved[n] : 0;
    const wide = new Float64Array(GNN);
    for (let n = 0; n < GNN; n++) {
      if (this.landN[n] <= 0) continue;
      const i = n % GN;
      const j = (n / GN) | 0;
      let m = cut[n];
      for (let d = 0; d < 8; d++) {
        const a = i + DI[d];
        const b = j + DJ[d];
        if (a < 0 || b < 0 || a >= GN || b >= GN) continue;
        const v = cut[b * GN + a] * (d < 4 ? 0.55 : 0.4);
        if (v > m) m = v;
      }
      wide[n] = m;
    }
    for (let n = 0; n < GNN; n++) if (this.landN[n] > 0) this.el[n] = Math.max(0.003, this.el[n] - wide[n]);
    this.holdValley();
    this.flood();
  }

  /** Keep the great valley's floor a running channel: below its banks and falling all the way to its mouth. */
  private holdValley(): void {
    const path = this.valleyPath;
    if (!path.length) return;
    const on = new Uint8Array(GNN);
    for (const n of path) on[n] = 1;
    let prev = Infinity;
    for (const n of path) {
      let lo = prev - 1e-6;
      const ci = n % GN;
      const cj = (n / GN) | 0;
      for (let d = 0; d < 8; d++) {
        const i = ci + DI[d];
        const j = cj + DJ[d];
        if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
        const m = j * GN + i;
        if (!on[m] && this.landN[m] > 0 && this.el[m] - 1e-6 < lo) lo = this.el[m] - 1e-6;
      }
      if (this.el[n] > lo) this.el[n] = lo;
      prev = this.el[n];
    }
  }

  private findLakes(): void {
    // every basin the flood filled (water above the ground), whole: deep and wide enough, a lake; else silted up
    const seen = new Uint8Array(GNN);
    const wet = (n: number) => this.landN[n] > 0 && this.fill[n] - this.el[n] > 1e-7;
    for (const n0 of this.order) {
      if (seen[n0] || !wet(n0)) continue;
      const comp: number[] = [];
      const q = [n0];
      seen[n0] = 1;
      let depth = 0;
      while (q.length) {
        const c = q.pop()!;
        comp.push(c);
        if (this.fill[c] - this.el[c] > depth) depth = this.fill[c] - this.el[c];
        const ci = c % GN;
        const cj = (c / GN) | 0;
        for (let d = 0; d < 8; d++) {
          const i = ci + DI[d];
          const j = cj + DJ[d];
          if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
          const n = j * GN + i;
          if (!seen[n] && wet(n)) (seen[n] = 1), q.push(n);
        }
      }
      if (comp.length < LAKE_MIN || depth <= LAKE_DEPTH) {
        // a puddle: silted up to its brim
        for (const c of comp) this.el[c] = this.fill[c];
        continue;
      }
      comp.sort((a, b) => a - b);
      const id = this.lakesList.length;
      let surf = 0;
      let deep = comp[0];
      for (const c of comp) {
        if (this.fill[c] > surf) surf = this.fill[c];
        if (this.el[c] < this.el[deep]) deep = c;
      }
      for (const c of comp) {
        this.lakeId[c] = id;
        if (this.el[c] < surf - LAKE_CAP) this.el[c] = surf - LAKE_CAP;
        // smooth lake floors (the tile detail stays under the shallowest lake's depth)
        if (this.rough[c] > 0.1) this.rough[c] = 0.1;
      }
      this.lakesList.push({ index: id, surface: surf, area: comp.length * G * G, x: gx(deep), y: gy(deep), outlet: -1 });
    }
  }

  // ------------------------------------------------------------------ 3. climate
  private climate(): void {
    const land = new Uint8Array(GNN);
    for (let n = 0; n < GNN; n++) land[n] = this.landN[n] > 0 ? 1 : 0;
    // slope (for marshes and bare rock)
    for (let n = 0; n < GNN; n++) {
      const i = n % GN;
      const j = (n / GN) | 0;
      const ax = (this.el[j * GN + Math.min(GN - 1, i + 1)] - this.el[j * GN + Math.max(0, i - 1)]) / (2 * G);
      const ay = (this.el[Math.min(GN - 1, j + 1) * GN + i] - this.el[Math.max(0, j - 1) * GN + i]) / (2 * G);
      this.slope[n] = Math.sqrt(ax * ax + ay * ay);
    }
    // the west wind: humid air from the western sea, rain where it climbs, a rain shadow behind ranges
    const hum = new Float64Array(GN).fill(1);
    const tmp = new Float64Array(GN);
    const rain = new Float64Array(GNN);
    for (let i = 0; i < GN; i++) {
      for (let j = 0; j < GN; j++) {
        const n = j * GN + i;
        if (!land[n]) {
          hum[j] += (1 - hum[j]) * 0.05;
          rain[n] = hum[j] * 0.02;
          continue;
        }
        const prev = i > 0 && land[n - 1] ? this.el[n - 1] : 0;
        const rise = this.el[n] - prev;
        let p = hum[j] * (0.0075 + (rise > 0 ? rise * 4.5 : 0));
        if (p > hum[j] * 0.45) p = hum[j] * 0.45;
        hum[j] -= p;
        // lakes and forests give some back
        hum[j] += (1 - hum[j]) * (this.lakeId[n] >= 0 ? 0.04 : 0.0035);
        rain[n] = p;
      }
      for (let j = 0; j < GN; j++) tmp[j] = 0.5 * hum[j] + 0.25 * (hum[Math.max(0, j - 1)] + hum[Math.min(GN - 1, j + 1)]);
      hum.set(tmp);
    }
    // a 5x5 box blur over the land only (two separable passes of sums and counts)
    const blur = (f: Float64Array, passes: number) => {
      const sx = new Float64Array(GNN);
      const kx = new Float64Array(GNN);
      for (let it = 0; it < passes; it++) {
        for (let j = 0; j < GN; j++)
          for (let i = 0; i < GN; i++) {
            let s = 0;
            let k = 0;
            for (let a = Math.max(0, i - 2); a <= Math.min(GN - 1, i + 2); a++) {
              const m = j * GN + a;
              if (land[m]) (s += f[m]), k++;
            }
            sx[j * GN + i] = s;
            kx[j * GN + i] = k;
          }
        for (let j = 0; j < GN; j++)
          for (let i = 0; i < GN; i++) {
            let s = 0;
            let k = 0;
            for (let b = Math.max(0, j - 2); b <= Math.min(GN - 1, j + 2); b++) (s += sx[b * GN + i]), (k += kx[b * GN + i]);
            const n = j * GN + i;
            if (k) f[n] = s / k;
          }
      }
    };
    blur(rain, 2);
    const sM = geoMix(this.seed, 30);
    const sT = geoMix(this.seed, 31);
    const sH = geoMix(this.seed, 32);
    const [mzA, tzA, hzA] = lattice(32, 3, (x, y, o) => {
      o[0] = fbm(x / 300, y / 300, sM, 3);
      o[1] = fbm(x / 520, y / 520, sT, 3);
      o[2] = fbm(x / 760, y / 760, sH, 3);
    });
    for (let n = 0; n < GNN; n++) {
      if (!land[n]) continue;
      const wet = Math.min(1, Math.sqrt(this.acc[n]) / 40);
      this.moist[n] = rain[n] * (1 + 0.35 * mzA[n]) + 0.004 * wet + (this.lakeId[n] >= 0 ? 0.006 : 0);
    }
    blur(this.moist, 1);
    rankSpread(this.moist, land);
    // temperature: cold north, warm south, colder with height
    for (let n = 0; n < GNN; n++) {
      const e = this.el[n] > 0 ? this.el[n] : 0;
      this.temp[n] = 0.06 + 0.88 * (gy(n) / S) + 0.07 * tzA[n] - 0.75 * (e > 0.04 ? e - 0.04 : 0);
    }
    // deep heat: a slow field of its own, a few broad hot grounds
    this.heat.set(hzA);
    rankSpread(this.heat, land);
    // lines for biomes: snow and bare rock by cold height, lowlands and highlands
    const cold = new Float64Array(GNN);
    const els: number[] = [];
    let k = 0;
    for (let n = 0; n < GNN; n++) if (land[n]) (cold[k++] = this.coldness(this.el[n], gy(n))), els.push(this.el[n]);
    [this.snowLine, this.rockLine] = quantiles(cold.subarray(0, k), [1 - SNOW_SHARE, 1 - SNOW_SHARE - ROCK_SHARE]);
    [this.lowLine, this.highLine] = quantiles(Float64Array.from(els), [0.22, 0.8]);
    const sl: number[] = [];
    for (let n = 0; n < GNN; n++) if (land[n]) sl.push(this.slope[n]);
    this.steepLine = quantile(Float64Array.from(sl), 0.985);
  }

  /** How snowy a height is at this latitude (higher in the north). */
  private coldness(e: number, y: number): number {
    return e + 0.12 * (1 - y / S);
  }

  // ------------------------------------------------------------------ rivers
  private traceRivers(): void {
    const isRiver = (n: number) => n >= 0 && this.landN[n] > 0 && this.lakeId[n] < 0 && this.acc[n] >= RIVER_ACC;
    const mainUp = new Int32Array(GNN).fill(-1);
    for (const n of this.order) {
      if (!(isRiver(n) || (this.lakeId[n] >= 0 && this.acc[n] >= RIVER_ACC))) continue;
      const d = this.down[n];
      if (d < 0 || this.landN[d] <= 0) continue;
      const m = mainUp[d];
      if (m < 0 || this.acc[n] > this.acc[m] || (this.acc[n] === this.acc[m] && n < m)) mainUp[d] = n;
    }
    // chains: from each source (or lake outlet) down to the sea, a lake, or the chain it joins
    interface Raw {
      nodes: number[];
      end: 'sea' | 'lake' | 'river';
      from: number;
    }
    const raws: Raw[] = [];
    const chainOf = new Int32Array(GNN).fill(-1);
    for (const n0 of this.order) {
      if (!isRiver(n0)) continue;
      const up = mainUp[n0];
      if (up >= 0 && this.lakeId[up] < 0) continue;
      const nodes: number[] = up >= 0 ? [up, n0] : [n0];
      const from = up >= 0 ? this.lakeId[up] : -1;
      let n = n0;
      let end: Raw['end'] = 'sea';
      for (;;) {
        const d = this.down[n];
        nodes.push(d);
        if (this.landN[d] <= 0) break;
        if (this.lakeId[d] >= 0) {
          end = 'lake';
          break;
        }
        if (mainUp[d] !== n) {
          end = 'river';
          break;
        }
        n = d;
      }
      const id = raws.length;
      for (let i = from >= 0 ? 1 : 0; i < nodes.length - 1; i++) chainOf[nodes[i]] = id;
      raws.push({ nodes, end, from });
    }
    // polylines, parents first (a tributary ends on its parent's final line)
    const built: (GeoRiver | null)[] = raws.map(() => null);
    const sMe = geoMix(this.seed, 40);
    const build = (id: number): GeoRiver => {
      if (built[id]) return built[id]!;
      const r = raws[id];
      const last = r.nodes[r.nodes.length - 1];
      const parent = r.end === 'river' ? build(chainOf[last]) : null;
      let pts: [number, number][] = r.nodes.map((n) => [gx(n), gy(n)]);
      let z = r.nodes.map((n) => (this.landN[n] > 0 ? this.fill[n] : 0));
      let w = r.nodes.map((n, i) => {
        const a = this.landN[n] > 0 ? this.acc[n] : this.acc[r.nodes[Math.max(0, i - 1)]];
        return Math.min(11, 1.1 + 0.085 * Math.sqrt(a));
      });
      for (let it = 0; it < 2; it++) {
        const np: [number, number][] = [pts[0]];
        const nz = [z[0]];
        const nw = [w[0]];
        for (let i = 0; i + 1 < pts.length; i++) {
          const [a, b] = [pts[i], pts[i + 1]];
          if (i > 0) np.push([(3 * a[0] + b[0]) / 4, (3 * a[1] + b[1]) / 4]), nz.push((3 * z[i] + z[i + 1]) / 4), nw.push((3 * w[i] + w[i + 1]) / 4);
          if (i + 2 < pts.length) np.push([(a[0] + 3 * b[0]) / 4, (a[1] + 3 * b[1]) / 4]), nz.push((z[i] + 3 * z[i + 1]) / 4), nw.push((w[i] + 3 * w[i + 1]) / 4);
        }
        np.push(pts[pts.length - 1]);
        nz.push(z[z.length - 1]);
        nw.push(w[w.length - 1]);
        pts = np;
        z = nz;
        w = nw;
      }
      // meanders: a sideways swing that grows with the river and on flat ground, none at the ends
      const m = pts.length;
      const cum = new Float64Array(m);
      for (let i = 1; i < m; i++) {
        const dx = pts[i][0] - pts[i - 1][0];
        const dy = pts[i][1] - pts[i - 1][1];
        cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dy * dy);
      }
      const L = cum[m - 1];
      const out: [number, number][] = pts.map((p) => [p[0], p[1]]);
      for (let i = 1; i + 1 < m; i++) {
        const tx = pts[i + 1][0] - pts[i - 1][0];
        const ty = pts[i + 1][1] - pts[i - 1][1];
        const tl = Math.sqrt(tx * tx + ty * ty) || 1;
        const ds = cum[i + 1] - cum[i - 1] || 1;
        const fall = (z[i - 1] - z[i + 1]) / ds;
        const flat = 1 - smooth01(fall / 0.0012);
        const amp = Math.min(30, 5 + 2.2 * w[i]) * (0.6 + 0.4 * flat);
        const taper = smooth01(cum[i] / 60) * smooth01((L - cum[i]) / 60);
        const o = amp * taper * (noise(cum[i] / 140, id * 1.37, sMe) + 0.6 * noise(cum[i] / 55, id * 2.71, sMe + 1) + 0.3 * noise(cum[i] / 20, id * 0.73, sMe + 2));
        out[i][0] += (-ty / tl) * o;
        out[i][1] += (tx / tl) * o;
      }
      if (r.end !== 'river') {
        // run the mouth on until it meets open water at the tile level (the coast and shores are ragged there)
        const lake = r.end === 'lake' ? this.lakeId[last] : -1;
        const wet = (x: number, y: number) => (lake < 0 ? this.landnessAt(x, y) <= 0 : this.lakeAt(x, y) === lake);
        const [ex, ey] = out[m - 1];
        const [qx, qy] = out[m - 2];
        const dl = Math.sqrt((ex - qx) * (ex - qx) + (ey - qy) * (ey - qy)) || 1;
        let to: [number, number] | null = null;
        if (!wet(ex, ey)) {
          for (let k = 2; k <= 64 && !to; k += 2) {
            const x = ex + ((ex - qx) / dl) * k;
            const y = ey + ((ey - qy) / dl) * k;
            if (this.inBounds(x, y) && wet(x, y)) to = [x, y];
          }
          // else the nearest open water around
          let bd = to ? 0 : Infinity;
          for (let dy = -64; dy <= 64 && bd > 0; dy += 4)
            for (let dx = -64; dx <= 64; dx += 4) {
              const d = dx * dx + dy * dy;
              if (d < bd && this.inBounds(ex + dx, ey + dy) && wet(ex + dx, ey + dy)) (bd = d), (to = [ex + dx, ey + dy]);
            }
        }
        if (to) {
          out.push(to);
          z.push(z[m - 1]);
          w.push(w[m - 1]);
        }
      }
      let into = -1;
      let join = -1;
      if (parent) {
        // end on the parent's line, at its water level there
        const [ex, ey] = out[m - 1];
        let bd = Infinity;
        let bx = ex;
        let by = ey;
        let bz = z[m - 1];
        for (let i = 0; i + 1 < parent.points.length; i++) {
          const [ax, ay] = parent.points[i];
          const [cx, cy] = parent.points[i + 1];
          const [d, t] = segDist(ex, ey, ax, ay, cx, cy);
          if (d < bd) {
            bd = d;
            bx = ax + (cx - ax) * t;
            by = ay + (cy - ay) * t;
            bz = parent.z[i] + (parent.z[i + 1] - parent.z[i]) * t;
          }
        }
        let ja = 0;
        for (let i = 0; i + 1 < parent.points.length; i++) {
          const [ax, ay] = parent.points[i];
          const [cx, cy] = parent.points[i + 1];
          const sl = Math.sqrt((cx - ax) * (cx - ax) + (cy - ay) * (cy - ay));
          const [d, t] = segDist(ex, ey, ax, ay, cx, cy);
          if (d <= bd) {
            join = ja + sl * t;
            break;
          }
          ja += sl;
        }
        const ox = bx - ex;
        const oy = by - ey;
        for (let i = 0; i < m; i++) {
          const k = smooth01(1 - (L - cum[i]) / 40);
          out[i][0] += ox * k;
          out[i][1] += oy * k;
        }
        out[m - 1] = [bx, by];
        z[m - 1] = bz;
        for (let i = m - 2; i >= 0; i--) if (z[i] < z[i + 1]) z[i] = z[i + 1];
        into = parent.index;
      }
      const index = this.riversList.length;
      let length = 0;
      for (let i = 1; i < out.length; i++) {
        const dx = out[i][0] - out[i - 1][0];
        const dy = out[i][1] - out[i - 1][1];
        length += Math.sqrt(dx * dx + dy * dy);
      }
      const lastLand = this.landN[last] > 0 && this.lakeId[last] < 0 ? last : r.nodes[r.nodes.length - 2];
      const river: GeoRiver = {
        index,
        points: out,
        z,
        width: w,
        end: r.end,
        into,
        join,
        lake: r.end === 'lake' ? this.lakeId[last] : -1,
        from: r.from,
        system: parent ? parent.system : index,
        catchment: this.acc[lastLand] * G * G,
        length,
      };
      this.riversList.push(river);
      built[id] = river;
      for (let i = r.from >= 0 ? 1 : 0; i < r.nodes.length - 1; i++) this.riverId[r.nodes[i]] = index;
      if (r.from >= 0 && this.lakesList[r.from].outlet < 0) this.lakesList[r.from].outlet = index;
      return river;
    };
    // the largest first, so the main rivers get the low indices
    const ids = raws.map((_, i) => i).sort((a, b) => {
      const la = raws[a].nodes[raws[a].nodes.length - 2];
      const lb = raws[b].nodes[raws[b].nodes.length - 2];
      return this.acc[lb] - this.acc[la] || a - b;
    });
    for (const id of ids) build(id);
    // valleys of each segment, bucketed for tile lookups
    for (let b = 0; b < BN * BN; b++) this.buckets.push([]);
    this.riversList.forEach((r) => {
      const v: number[] = r.width.map((w) => 10 + 3.5 * w);
      this.valley.push(v);
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [x0, y0] = r.points[i];
        const [x1, y1] = r.points[i + 1];
        const reach = Math.max(v[i], v[i + 1]) + 1;
        const b0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach) / BUCKET));
        const b1 = Math.min(BN - 1, Math.floor((Math.max(x0, x1) + reach) / BUCKET));
        const c0 = Math.max(0, Math.floor((Math.min(y0, y1) - reach) / BUCKET));
        const c1 = Math.min(BN - 1, Math.floor((Math.max(y0, y1) + reach) / BUCKET));
        for (let cy = c0; cy <= c1; cy++) for (let cx = b0; cx <= b1; cx++) this.buckets[cy * BN + cx].push(r.index * 65536 + i);
      }
    });
    // (R1.2) each bucket's list cut to SUB-tile squares, in the bucket's order: a tile lookup walks only the segments
    // that can reach its square, with the same results (the others lie farther than their valley, and the first river
    // found is still the first of the bucket's list)
    for (let b = 0; b < SBN * SBN; b++) this.sub.push([]);
    const first: number[] = [];
    const flat: number[] = [];
    for (const r of this.riversList) {
      first.push(flat.length);
      const v = this.valley[r.index];
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [ax, ay] = r.points[i];
        const dx = r.points[i + 1][0] - ax;
        const dy = r.points[i + 1][1] - ay;
        flat.push(ax, ay, dx, dy, dx * dx + dy * dy, v[i], v[i + 1] - v[i], r.z[i], r.z[i + 1] - r.z[i], r.width[i], r.width[i + 1] - r.width[i], r.index);
      }
    }
    this.segs = Float64Array.from(flat);
    const per = BUCKET / SUB;
    for (let b = 0; b < BN * BN; b++) {
      const bx = b % BN;
      const by = Math.floor(b / BN);
      for (const code of this.buckets[b]) {
        const r = this.riversList[Math.floor(code / 65536)];
        const i = code % 65536;
        const [x0, y0] = r.points[i];
        const [x1, y1] = r.points[i + 1];
        const v = this.valley[r.index];
        const reach = Math.max(v[i], v[i + 1]) + 1;
        const s0 = Math.max(bx * per, Math.floor((Math.min(x0, x1) - reach) / SUB));
        const s1 = Math.min(bx * per + per - 1, Math.floor((Math.max(x0, x1) + reach) / SUB));
        const t0 = Math.max(by * per, Math.floor((Math.min(y0, y1) - reach) / SUB));
        const t1 = Math.min(by * per + per - 1, Math.floor((Math.max(y0, y1) + reach) / SUB));
        for (let ty = t0; ty <= t1; ty++) for (let tx = s0; tx <= s1; tx++) this.sub[ty * SBN + tx].push(first[r.index] + i * SEG);
      }
    }
  }

  /** The river segments that can reach a tile (its SUB square's share of its bucket, in the bucket's order). */
  private segsAt(x: number, y: number): number[] {
    const sx = Math.min(SBN - 1, Math.max(0, Math.floor(x / SUB)));
    const sy = Math.min(SBN - 1, Math.max(0, Math.floor(y / SUB)));
    return this.sub[sy * SBN + sx];
  }

  // ------------------------------------------------------------------ lookups
  /** Bilinear read of a grid field at a tile. */
  private bil(f: Float64Array, x: number, y: number): number {
    x = x < 0 ? 0 : x > S - 1 ? S - 1 : x;
    y = y < 0 ? 0 : y > S - 1 ? S - 1 : y;
    const fx = x / G;
    const fy = y / G;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const tx = fx - i;
    const ty = fy - j;
    const k = j * GN + i;
    const a = f[k] + (f[k + 1] - f[k]) * tx;
    const b = f[k + GN] + (f[k + GN + 1] - f[k + GN]) * tx;
    return a + (b - a) * ty;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < S && y < S;
  }

  /** How far inland a tile is (tiles, roughly): <= 0 is sea. Never land within GEO_MARGIN of the frame. */
  landnessAt(x: number, y: number): number {
    // (the same tile is asked several times over: is it land, whose land, how high)
    if (x === this.landX && y === this.landY) return this.landL;
    // read at a wandering point too: where the land falls off steeply (near the frame) the coast still frays
    const wx = x + COAST_FRAY * noise(x / 34, y / 34, this.sDetail + 8);
    const wy = y + COAST_FRAY * noise(x / 34, y / 34, this.sDetail + 9);
    const v = this.bil(this.landN, wx, wy) + 9 * noise(x / 26, y / 26, this.sDetail) + 3.5 * noise(x / 9, y / 9, this.sDetail + 1);
    const edge = Math.min(x, y, S - 1 - x, S - 1 - y) - GEO_MARGIN - 8;
    this.landX = x;
    this.landY = y;
    return (this.landL = v < edge ? v : edge);
  }

  isLand(x: number, y: number): boolean {
    return this.landnessAt(x, y) > 0;
  }

  /** Distance to the coast (tiles, grid estimate): positive inland, negative at sea. */
  coastDistanceAt(x: number, y: number): number {
    return this.bil(this.coastD, x, y);
  }

  /** The ground before the rivers' own beds (grid plus detail). */
  private terrainAt(x: number, y: number): number {
    const r = this.bil(this.rough, x, y);
    const e = this.bil(this.el, x, y) + r * (0.012 * noise(x / 21, y / 21, this.sDetail + 2) + 0.004 * noise(x / 7, y / 7, this.sDetail + 3));
    return e < 0.002 ? 0.002 : e;
  }

  /** Height of the ground: 0 at sea level, about 1 on the highest peaks, negative at sea. River beds lie at their water. */
  elevationAt(x: number, y: number): number {
    const L = this.landnessAt(x, y);
    return L <= 0 ? this.seabedAt(x, y, L) : this.dryAt(x, y, this.terrainAt(x, y));
  }

  /** elevationAt at sea, of landness `L`. */
  private seabedAt(x: number, y: number, L: number): number {
    const e = this.bil(this.el, x, y);
    return Math.min(-0.002, e < 0 ? e : -0.002 + L * 0.0005);
  }

  /** The river dryAt last found its tile in, -1 if none (the first of the square's list, as riverAt). */
  private dryRiver = -1;

  /** elevationAt on land, over the terrain `T`; `dryRiver` says the river on the way (one walk of the segments for both). */
  private dryAt(x: number, y: number, T: number): number {
    const S = this.segs;
    let river = -1;
    let e = Infinity;
    const list = this.segsAt(x, y);
    for (let n = 0; n < list.length; n++) {
      const k = list[n];
      // (segDist, on the numbers kept)
      const ax = S[k];
      const ay = S[k + 1];
      const dx = S[k + 2];
      const dy = S[k + 3];
      const l2 = S[k + 4];
      let t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - x;
      const qy = ay + dy * t - y;
      const d = Math.sqrt(qx * qx + qy * qy);
      const w = S[k + 9] + S[k + 10] * t;
      if (river < 0 && d < w) river = S[k + 11];
      const V = S[k + 5] + S[k + 6] * t;
      if (d >= V) continue;
      const bed = S[k + 7] + S[k + 8] * t;
      const f = d <= w ? 0 : smooth01((d - w) / (V - w));
      const val = bed + (T - bed) * f;
      if (val < e) e = val;
    }
    this.dryRiver = river;
    return e === Infinity ? T : e;
  }

  /** What `wayAt` found on its point: is there a river or a lake? */
  wayWet = false;

  /** elevationAt, with `wayWet` told along: riverAt or lakeAt there (the districts ask both along every border tile). */
  wayAt(x: number, y: number): number {
    const L = this.landnessAt(x, y);
    if (L <= 0) {
      this.wayWet = this.riverAt(x, y) >= 0 || this.lakeAt(x, y) >= 0;
      return this.seabedAt(x, y, L);
    }
    const T = this.terrainAt(x, y);
    const e = this.dryAt(x, y, T);
    if (this.dryRiver >= 0) this.wayWet = true;
    else {
      const id = this.lakeNear(x, y);
      this.wayWet = id >= 0 && T < this.lakesList[id].surface;
    }
    return e;
  }

  /** The river (index into `rivers()`) whose water covers a tile, at least `inside` tiles from its bank; -1 if none. */
  riverAt(x: number, y: number, inside = 0): number {
    const S = this.segs;
    const list = this.segsAt(x, y);
    for (let n = 0; n < list.length; n++) {
      const k = list[n];
      const ax = S[k];
      const ay = S[k + 1];
      const dx = S[k + 2];
      const dy = S[k + 3];
      const l2 = S[k + 4];
      let t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - x;
      const qy = ay + dy * t - y;
      if (Math.sqrt(qx * qx + qy * qy) < S[k + 9] + S[k + 10] * t - inside) return S[k + 11];
    }
    return -1;
  }

  /** The lake whose grid nodes a tile lies by, -1 if none. */
  private lakeNear(x: number, y: number): number {
    if (!this.inBounds(x, y)) return -1;
    const i = Math.min(GN - 2, Math.floor(x / G));
    const j = Math.min(GN - 2, Math.floor(y / G));
    const k = j * GN + i;
    let id = this.lakeId[k];
    if (id < 0) id = this.lakeId[k + 1];
    if (id < 0) id = this.lakeId[k + GN];
    if (id < 0) id = this.lakeId[k + GN + 1];
    return id < 0 ? -1 : id;
  }

  /** The lake (index into `lakes()`) over a tile, -1 if none. */
  lakeAt(x: number, y: number): number {
    const id = this.lakeNear(x, y);
    return id >= 0 && this.terrainAt(x, y) < this.lakesList[id].surface ? id : -1;
  }

  /** Open water on a tile: the sea, a lake or a river ('' on dry land). */
  waterAt(x: number, y: number): GeoWater {
    if (this.landnessAt(x, y) <= 0) return 'sea';
    if (this.riverAt(x, y) >= 0) return 'river';
    if (this.lakeAt(x, y) >= 0) return 'lake';
    return '';
  }

  /** 0 (driest) to 1 (wettest), rank-spread over the land; ragged at the tile level. */
  moistureAt(x: number, y: number): number {
    const jx = x + 22 * noise(x / 44, y / 44, this.sClimate);
    const jy = y + 22 * noise(x / 44, y / 44, this.sClimate + 1);
    return clamp01(this.bil(this.moist, jx, jy) + 0.035 * noise(x / 13, y / 13, this.sClimate + 2));
  }

  /** About 0 (cold) to 1 (warm): the latitude, the height, and a little drift. */
  temperatureAt(x: number, y: number): number {
    const jx = x + 22 * noise(x / 44, y / 44, this.sClimate + 3);
    const jy = y + 22 * noise(x / 44, y / 44, this.sClimate + 4);
    return this.bil(this.temp, jx, jy) + 0.02 * noise(x / 13, y / 13, this.sClimate + 5);
  }

  /** 0 to 1: the deep heat under the ground (low frequency; R1.1b places the ash lands where it runs high). */
  heatAt(x: number, y: number): number {
    return this.bil(this.heat, x, y);
  }

  /** Steepness of the ground (height per tile, grid estimate). */
  slopeAt(x: number, y: number): number {
    return this.bil(this.slope, x, y);
  }

  /** The ground's look: water, or a biome by height, cold, moisture and slope. */
  biomeAt(x: number, y: number): GeoBiome {
    const w = this.waterAt(x, y);
    if (w) return w;
    return this.dryBiome(x, y, this.elevationAt(x, y), this.landnessAt(x, y));
  }

  /** The biome of a dry land tile of height `e` and landness `L` (biomeAt and chunkFields share it). */
  private dryBiome(x: number, y: number, e: number, L: number): GeoBiome {
    const cold = this.coldness(e, y) + 0.012 * noise(x / 17, y / 17, this.sClimate + 6);
    if (cold >= this.snowLine) return 'snow';
    const sl = this.slopeAt(x, y);
    if (cold >= this.rockLine || sl > this.steepLine) return 'rock';
    if (L < 7 + 5 * noise(x / 30, y / 30, this.sClimate + 7) && e < 0.03) return 'beach';
    const m = this.moistureAt(x, y);
    const t = this.temperatureAt(x, y);
    if (e < this.lowLine && m > 0.7 && sl < 0.0006) return 'marsh';
    if (t < 0.16) return m > 0.5 ? 'pinewood' : 'tundra';
    if (e > this.highLine && t < 0.5) return m > 0.62 ? 'moor' : m > 0.3 ? 'heath' : 'tundra';
    if (t < 0.36) return m > 0.6 ? 'pinewood' : m > 0.38 ? 'woods' : m > 0.18 ? 'heath' : 'steppe';
    if (t < 0.66) return m > 0.66 ? 'forest' : m > 0.45 ? 'woods' : m > 0.2 ? 'meadow' : 'steppe';
    return m > 0.72 ? 'forest' : m > 0.5 ? 'woods' : m > 0.26 ? 'meadow' : m > 0.12 ? 'steppe' : 'scrub';
  }

  /** Deep water on a tile, tile by tile (chunkFields' `deep` hint: the open sea, a river's channel, a lake's middle). */
  deepAt(x: number, y: number): boolean {
    const L = this.landnessAt(x, y);
    if (L <= 0) return L < -DEEP_SEA;
    if (this.riverAt(x, y, DEEP_RIVER) >= 0) return true;
    if (this.riverAt(x, y) >= 0 || this.lakeAt(x, y) < 0) return false;
    const s = DEEP_LAKE;
    return this.lakeAt(x - s, y) >= 0 && this.lakeAt(x + s, y) >= 0 && this.lakeAt(x, y - s) >= 0 && this.lakeAt(x, y + s) >= 0;
  }

  /**
   * Realm 2.0 R1.2 (the chunk pass): every tile of the 64 x 64 generation chunk (cx, cy) at once, row by row: its
   * biome (an index into GEO_BIOMES, the very value biomeAt gives: a test checks every tile of several chunks), its
   * height (elevationAt on dry land, 0 on water) and a deep-water hint (1: the open sea past DEEP_SEA tiles out, a
   * river's channel more than DEEP_RIVER tiles inside its banks, a lake's middle). Several times faster than asking
   * tile by tile: the landness is read once, and each river segment of the chunk's bucket (the bucket is the chunk)
   * is walked once over the tiles it can reach instead of each tile walking the whole bucket.
   */
  chunkFields(cx: number, cy: number): GeoChunkFields {
    const n = BUCKET;
    const x0 = cx * n;
    const y0 = cy * n;
    const L = new Float64Array(n * n);
    const T = new Float64Array(n * n);
    const E = new Float64Array(n * n).fill(Infinity);
    const riv = new Int32Array(n * n).fill(-1);
    const deep = new Uint8Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const l = this.landnessAt(x0 + i, y0 + j);
        L[k] = l;
        if (l > 0) T[k] = this.terrainAt(x0 + i, y0 + j);
        else if (l < -DEEP_SEA) deep[k] = 1;
      }
    if (cx >= 0 && cy >= 0 && cx < BN && cy < BN)
      for (const code of this.buckets[cy * BN + cx]) {
        const r = this.riversList[Math.floor(code / 65536)];
        const s = code % 65536;
        const [ax, ay] = r.points[s];
        const [bx, by] = r.points[s + 1];
        const v = this.valley[r.index];
        const reach = Math.max(v[s], v[s + 1]) + 1;
        const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach) - x0);
        const i1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx) + reach) - x0);
        const j0 = Math.max(0, Math.floor(Math.min(ay, by) - reach) - y0);
        const j1 = Math.min(n - 1, Math.ceil(Math.max(ay, by) + reach) - y0);
        const dx = bx - ax;
        const dy = by - ay;
        const l2 = dx * dx + dy * dy;
        const w0 = r.width[s];
        const dw = r.width[s + 1] - w0;
        const v0 = v[s];
        const dv = v[s + 1] - v0;
        const z0 = r.z[s];
        const dz = r.z[s + 1] - z0;
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const k = j * n + i;
            if (L[k] <= 0) continue;
            // (segDist, unpacked: this runs for every tile of every reach)
            const px = x0 + i;
            const py = y0 + j;
            let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = ax + dx * t - px;
            const qy = ay + dy * t - py;
            const d = Math.sqrt(qx * qx + qy * qy);
            const w = w0 + dw * t;
            if (d < w) {
              if (riv[k] < 0) riv[k] = r.index;
              if (d < w - DEEP_RIVER) deep[k] = 1;
            }
            const V = v0 + dv * t;
            if (d >= V) continue;
            const bed = z0 + dz * t;
            const f = d <= w ? 0 : smooth01((d - w) / (V - w));
            const val = bed + (T[k] - bed) * f;
            if (val < E[k]) E[k] = val;
          }
      }
    const biome = new Uint8Array(n * n);
    const elev = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const x = x0 + i;
        const y = y0 + j;
        let b: GeoBiome;
        if (L[k] <= 0) b = 'sea';
        else if (riv[k] >= 0) b = 'river';
        else if (this.lakeAt(x, y) >= 0) {
          b = 'lake';
          const s = DEEP_LAKE;
          if (this.lakeAt(x - s, y) >= 0 && this.lakeAt(x + s, y) >= 0 && this.lakeAt(x, y - s) >= 0 && this.lakeAt(x, y + s) >= 0) deep[k] = 1;
        } else {
          const e = E[k] === Infinity ? T[k] : E[k];
          elev[k] = e;
          b = this.dryBiome(x, y, e, L[k]);
        }
        biome[k] = GEO_BIOME_INDEX[b];
      }
    return { biome, elev, deep, river: riv };
  }

  rivers(): readonly GeoRiver[] {
    return this.riversList;
  }

  /** The main river: the longest course from a spring to the sea, across confluences and through lakes. */
  mainRiver(): GeoCourse | null {
    if (this.mainCourse !== undefined) return this.mainCourse;
    const rs = this.riversList;
    // the way on from each river's end to the sea (Infinity for a closed basin)
    const down = new Float64Array(rs.length).fill(-1);
    const downOf = (i: number): number => {
      if (down[i] >= 0) return down[i];
      down[i] = Infinity;
      const r = rs[i];
      let v = Infinity;
      if (r.end === 'sea') v = 0;
      else if (r.end === 'river') v = rs[r.into].length - r.join + downOf(r.into);
      else {
        const o = this.lakesList[r.lake].outlet;
        if (o >= 0) {
          const [ax, ay] = r.points[r.points.length - 1];
          const [bx, by] = rs[o].points[0];
          v = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) + rs[o].length + downOf(o);
        }
      }
      down[i] = v;
      return v;
    };
    let best = -1;
    for (const r of rs) if (r.from < 0 && downOf(r.index) < Infinity && (best < 0 || r.length + down[r.index] > rs[best].length + down[best])) best = r.index;
    if (best < 0) return (this.mainCourse = null);
    const points: [number, number][] = [];
    const ids: number[] = [];
    let i = best;
    let from = 0;
    for (;;) {
      const r = rs[i];
      ids.push(i);
      // from `from` tiles along this river to its end
      let a = 0;
      for (let k = 0; k + 1 < r.points.length; k++) {
        const [x0, y0] = r.points[k];
        const [x1, y1] = r.points[k + 1];
        const sl = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
        if (a + sl > from) {
          if (!points.length || a >= from) points.push([x0, y0]);
          else {
            const t = sl > 0 ? (from - a) / sl : 0;
            points.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
          }
        }
        a += sl;
      }
      points.push([r.points[r.points.length - 1][0], r.points[r.points.length - 1][1]]);
      if (r.end === 'sea') break;
      if (r.end === 'river') {
        from = r.join;
        i = r.into;
      } else {
        from = 0;
        i = this.lakesList[r.lake].outlet;
      }
    }
    let length = 0;
    for (let k = 1; k < points.length; k++) {
      const dx = points[k][0] - points[k - 1][0];
      const dy = points[k][1] - points[k - 1][1];
      length += Math.sqrt(dx * dx + dy * dy);
    }
    return (this.mainCourse = { points, rivers: ids, length });
  }

  lakes(): readonly GeoLake[] {
    return this.lakesList;
  }

  /** Mountain range spines (main ranges and their branches), for passes and barriers. */
  ranges(): readonly GeoRange[] {
    return this.rangesList;
  }
}
