/**
 * Liquids of the 3D view, the pure parts (unit-tested): the terrain's height per tile (shared with the terrain mesh),
 * the shore field the water shader draws its foam from, lava pools (their glow lights) and a pooled set of ripples.
 */
import { T } from '../../game/world';
import { DT_ROCK, DT_WALL } from '../../game/dungeon';
import { VS } from './consts';

/** The water sheet. Corners with 3+ water tiles around them dip under it, so shores follow the tiles. */
export const WATER_Y = -0.13;
/** Shore field texels per tile. */
export const SHORE_RES = 4;
/** Water depth (world units) the shore field spans; anything deeper reads as open water. */
export const SHORE_DEPTH = 0.25;

/** Height of a flat tile's ground (water and lava sink in). */
export function groundHeight(t: number): number {
  if (t === T.WATER) return -0.24;
  if (t === T.DEEP) return -0.5;
  if (t === T.LAVA) return -0.06;
  return 0;
}
/** Tiles that stand up as blocks: their top height in world units (0 = flat ground). */
export function blockHeight(t: number): number {
  if (t === T.WALL) return 0.7 * VS;
  if (t === DT_WALL || t === DT_ROCK) return 0.55 * VS;
  if (t === T.BRIDGE) return 0.07;
  return 0;
}

type TileAt = (x: number, y: number) => number;

/** A tile's ground height at its foot (blocks count as flat ground). */
const footHeight = (t: number) => (blockHeight(t) ? 0 : groundHeight(t));

/** Lava's rim stands this far above the water sheet where a lava pool meets a lake: the water never covers lava. */
export const LAVA_RIM = 0.03;

/**
 * A ground corner's height: the mean of the 4 tiles around it (blocks count as flat ground at their foot). A corner
 * touching lava stays just above the water sheet, so a lake beside a lava pool ends at a rim instead of flooding it.
 */
export function cornerHeight(tile: TileAt, x: number, y: number): number {
  const th = footHeight;
  const a = tile(x - 1, y - 1);
  const b = tile(x, y - 1);
  const c = tile(x - 1, y);
  const d = tile(x, y);
  const mean = (th(a) + th(b) + th(c) + th(d)) / 4;
  if (a === T.LAVA || b === T.LAVA || c === T.LAVA || d === T.LAVA) return Math.max(mean, WATER_Y + LAVA_RIM);
  return mean;
}

/** The terrain's height at (px, py) on a flat tile: the terrain mesh's corner heights and its split of the tile into
 * two triangles, so what stands or spreads on a shore's slope follows it (grass tufts, wakes, puddle rings). */
export function groundOn(tile: TileAt, px: number, py: number): number {
  const x = Math.floor(px);
  const y = Math.floor(py);
  const u = px - x;
  const v = py - y;
  const ha = cornerHeight(tile, x, y);
  const hc = cornerHeight(tile, x + 1, y + 1);
  if (u >= v) {
    const hb = cornerHeight(tile, x + 1, y);
    return ha + (hb - ha) * u + (hc - hb) * v;
  }
  const hd = cornerHeight(tile, x, y + 1);
  return ha + (hd - ha) * v + (hc - hd) * u;
}

/**
 * How deep the water stands over the ground, sampled `res` times per tile: a byte per texel, 0 on dry ground or right
 * at the waterline, 255 at SHORE_DEPTH or deeper. It follows the terrain mesh exactly (the same corner heights and the
 * same split of each tile into two triangles), so the foam the shader draws from it hugs the visible shore.
 */
export function shoreField(tile: TileAt, w: number, h: number, res = SHORE_RES): Uint8Array {
  const W = w * res;
  const out = new Uint8Array(W * h * res);
  // corner heights, once
  const C = new Float32Array((w + 1) * (h + 1));
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) C[y * (w + 1) + x] = cornerHeight(tile, x, y);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (blockHeight(tile(x, y))) continue; // a block stands above the water
      const a = C[y * (w + 1) + x];
      const b = C[y * (w + 1) + x + 1];
      const c = C[(y + 1) * (w + 1) + x + 1];
      const d = C[(y + 1) * (w + 1) + x];
      if (Math.min(a, b, c, d) >= WATER_Y) continue; // dry all over
      for (let j = 0; j < res; j++)
        for (let i = 0; i < res; i++) {
          const u = (i + 0.5) / res;
          const v = (j + 0.5) / res;
          // the mesh splits a tile along a-c: triangle (a, d, c) below the diagonal, (a, c, b) above it
          const g = v >= u ? a + u * (c - d) + v * (d - a) : a + u * (b - a) + v * (c - b);
          const depth = WATER_Y - g;
          if (depth <= 0) continue;
          out[(y * res + j) * W + x * res + i] = Math.min(255, Math.round((depth / SHORE_DEPTH) * 255));
        }
    }
  return out;
}

/** Zones whose water is murky (the water shader tints it toward a dark, weedy green): the Mirefen. */
export const MURKY_ZONES: readonly number[] = [2];
/** Zones whose water is cold (a pale, icy shallow and a dark slate deep): the Whitewold. */
export const COLD_ZONES: readonly number[] = [4];
/** Zones whose water is ashen (a grey-brown shallow and a near-black deep): the burnt land. */
export const ASHEN_ZONES: readonly number[] = [3];
/** The water's climates, in the order of the field's G, B and A: by solo zone, or in a chunked realm by the tile's look. */
const CLIMATES: readonly { zones: readonly number[]; looks: readonly string[] }[] = [
  { zones: MURKY_ZONES, looks: ['marsh', 'bog', 'reeds'] },
  { zones: COLD_ZONES, looks: ['snow', 'frost', 'tundra'] },
  { zones: ASHEN_ZONES, looks: ['ash', 'cinder', 'slag'] },
];

/** Tiles each way a climate's tint fades over. */
export const MURK_BLUR = 3;

/** A box blur of a w×h field, `r` cells each way (the edge cells repeat): running sums, along x then down the rows. */
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const mid = new Float32Array(src.length), out = new Float32Array(src.length), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w, last = o + w - 1;
    let sum = src[o] * r;
    for (let i = 0; i <= r; i++) sum += src[o + Math.min(w - 1, i)];
    for (let x = 0; x < w; x++) {
      mid[o + x] = sum * k;
      sum += src[x + r + 1 < w ? o + x + r + 1 : last] - src[x > r ? o + x - r : o];
    }
  }
  // (a sum a column, walked row by row: a column at a time would jump through memory)
  const sum = new Float64Array(w);
  for (let x = 0; x < w; x++) sum[x] = mid[x] * r;
  for (let j = 0; j <= r; j++) for (let x = 0, o = Math.min(h - 1, j) * w; x < w; x++) sum[x] += mid[o + x];
  for (let y = 0; y < h; y++) {
    const o = y * w, come = Math.min(h - 1, y + r + 1) * w, go = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) {
      out[o + x] = sum[x] * k;
      sum[x] += mid[come + x] - mid[go + x];
    }
  }
  return out;
}

/** Depth (of 255) past which only the water's colour reads it (the foam's waves run shallower), and over what it takes hold. */
const SOFT_FROM = 90;
const SOFT_OVER = 22;
/** Texels each way, twice over, that the deep water is smoothed. */
const SOFT_R = 4;

/** A shore field with its deep water smoothed, so that a deep tile is a soft patch and not a square; the shallows as they are. */
export function softDepth(depth: Uint8Array, W: number, H: number): Uint8Array {
  return finish(softSteps(depth, W, H));
}

function* softSteps(depth: Uint8Array, W: number, H: number): Generator<void, Uint8Array> {
  const once = boxBlur(Float32Array.from(depth), W, H, SOFT_R);
  yield;
  const soft = boxBlur(once, W, H, SOFT_R);
  yield;
  const out = depth.slice();
  for (let i = 0; i < out.length; i++) {
    const d = out[i];
    if (d > SOFT_FROM) out[i] = Math.round(d + (soft[i] - d) * Math.min(1, (d - SOFT_FROM) / SOFT_OVER));
  }
  return out;
}

/**
 * The water shader's field (an RGBA texture, `res` texels per tile): R is the shore field (depth), G how murky the
 * water is there, B how cold, A how ashen (255 in such a place, 0 elsewhere, faded over MURK_BLUR tiles at its edge).
 * The climate is the zone's, or the tile's look where `lookAt` is given (a chunked realm).
 */
export function waterField(tile: TileAt, zoneAt: (x: number, y: number) => number, w: number, h: number, res = SHORE_RES, lookAt?: (x: number, y: number) => string): Uint8Array {
  return finish(fieldSteps(tile, zoneAt, w, h, res, lookAt));
}

/** Rows of tiles whose depth one part of the work measures. */
const BAND = 32;

/** `waterField` a part at a time: the depth a band of rows at a time, then each climate. */
function* fieldSteps(tile: TileAt, zoneAt: (x: number, y: number) => number, w: number, h: number, res: number, lookAt?: (x: number, y: number) => string): Generator<void, Uint8Array> {
  const W = w * res;
  const depth = new Uint8Array(W * h * res);
  for (let top = 0; top < h; top += BAND) {
    depth.set(shoreField((x, y) => tile(x, y + top), w, Math.min(BAND, h - top), res), top * res * W);
    yield;
  }
  const out = new Uint8Array(depth.length * 4);
  const soft = yield* softSteps(depth, W, h * res);
  for (let i = 0; i < soft.length; i++) out[i * 4] = soft[i];
  for (let k = 0; k < CLIMATES.length; k++) {
    yield;
    const c = CLIMATES[k];
    if (lookAt) tintChannel(out, (x, y) => c.looks.includes(lookAt(x, y)), k + 1, w, h, res, 2 * MURK_BLUR, SHORE_REACH);
    else tintChannel(out, (x, y) => c.zones.includes(zoneAt(x, y)), k + 1, w, h, res, MURK_BLUR, 1);
  }
  return out;
}

/**
 * A chunked realm's water tiles are 'sea', 'lake' or 'river' by look, so their climate is the land's round them: blurred
 * twice as wide and counted this many times over, full along a coast and gone some six tiles out.
 */
const SHORE_REACH = 2.5;

function finish<R>(it: Generator<void, R>): R {
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** Channel `ch` of a water field: 255 where `has` says so, faded over `r` tiles at the edges, `gain` times as strong (to 255). */
function tintChannel(out: Uint8Array, has: (x: number, y: number) => boolean, ch: number, w: number, h: number, res: number, r: number, gain: number) {
  // the climate per tile, blurred over `r` tiles each way so its edge fades instead of stepping
  const m = new Float32Array(w * h);
  let any = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) any += m[y * w + x] = has(x, y) ? 1 : 0;
  if (!any) return;
  const b = boxBlur(m, w, h, r);
  // between the tiles' middles, texel by texel: one value a tile would step along the grid where two climates meet
  const W = w * res;
  for (let Y = 0; Y < h * res; Y++) {
    const ty = Math.min(h - 1, Math.max(0, (Y + 0.5) / res - 0.5)), y0 = Math.floor(ty), fy = ty - y0, up = y0 * w, down = Math.min(h - 1, y0 + 1) * w;
    for (let X = 0; X < W; X++) {
      const tx = Math.min(w - 1, Math.max(0, (X + 0.5) / res - 0.5)), x0 = Math.floor(tx), fx = tx - x0, x1 = Math.min(w - 1, x0 + 1);
      const g = (b[up + x0] * (1 - fx) + b[up + x1] * fx) * (1 - fy) + (b[down + x0] * (1 - fx) + b[down + x1] * fx) * fy;
      if (g > 0.001) out[(Y * W + X) * 4 + ch] = Math.round(Math.min(1, g * gain) * 255);
    }
  }
}

/** What a chunked realm's window of water is read from. */
export interface RealmGround {
  readonly mapW: number;
  readonly mapH: number;
  /** Is the ground at (x, y) in memory? Only that is read: reading the rest would make it. */
  ready(x: number, y: number): boolean;
  tile(x: number, y: number): number;
  look(x: number, y: number): string;
}

export interface WindowField {
  data: Uint8Array;
  /** Some of its ground was not in memory yet. */
  holes: boolean;
}

/**
 * A chunked realm's water field over `cols` x `rows` tiles from (x0, y0): ground still missing counts as dry (`holes`
 * says there is some), off the map is open sea. Each tile is read once, all in the first part.
 */
export function windowField(g: RealmGround, x0: number, y0: number, cols: number, rows: number): WindowField {
  return finish(windowSteps(g, x0, y0, cols, rows));
}

/** `windowField` a part at a time (a few milliseconds each), so that no frame pays for all of it. */
export function* windowSteps(g: RealmGround, x0: number, y0: number, cols: number, rows: number): Generator<void, WindowField> {
  const n = cols + 2; // a tile round it, for the corners
  const tiles = new Uint8Array(n * (rows + 2));
  const looks: string[] = [];
  let holes = false;
  for (let j = -1; j <= rows; j++)
    for (let i = -1; i <= cols; i++) {
      const x = x0 + i, y = y0 + j, at = (j + 1) * n + i + 1;
      if (x < 0 || y < 0 || x >= g.mapW || y >= g.mapH) tiles[at] = T.DEEP;
      else if (g.ready(x, y)) (tiles[at] = g.tile(x, y)), (looks[at] = g.look(x, y));
      else (tiles[at] = T.GRASS), (holes = true);
    }
  yield;
  const at = (x: number, y: number) => (y + 1) * n + x + 1;
  return { data: yield* fieldSteps((x, y) => tiles[at(x, y)], () => 0, cols, rows, SHORE_RES, (x, y) => looks[at(x, y)] ?? ''), holes };
}

export interface LavaPool {
  /** Centre of the pool (world units). */
  x: number;
  y: number;
  /** Tile count. */
  n: number;
  /** Tile indices (y * w + x), for embers. */
  tiles: number[];
}

/** Connected lava pools (4-neighbour), biggest first. */
export function lavaPools(tile: TileAt, w: number, h: number): LavaPool[] {
  const seen = new Uint8Array(w * h);
  const pools: LavaPool[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || tile(i % w, Math.floor(i / w)) !== T.LAVA) continue;
    const tiles: number[] = [];
    let sx = 0;
    let sy = 0;
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % w;
      const y = (k - x) / w;
      tiles.push(k);
      sx += x + 0.5;
      sy += y + 0.5;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (seen[q] || tile(nx, ny) !== T.LAVA) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    pools.push({ x: sx / tiles.length, y: sy / tiles.length, n: tiles.length, tiles });
  }
  return pools.sort((a, b) => b.n - a.n);
}

export interface Ripple {
  x: number;
  /** World y (three.js z). */
  z: number;
  /** Height of the surface it spreads on (three.js y): the water sheet, or the ground for a puddle or the marsh. */
  y: number;
  /** Seconds lived / total. */
  t: number;
  life: number;
  /** Diameter at full spread, in tiles. */
  size: number;
  /** Strength (alpha), 0..1. */
  a: number;
  /** Glows (a shining fishing spot) instead of following the light. */
  glow: boolean;
  /** One crisp ring (a raindrop) instead of a ring with a smaller one trailing it. Set after `spawn`. */
  single: boolean;
}

/** A fixed pool of ripples: alive ones packed at the front, no allocation after construction. */
export class RipplePool {
  readonly items: Ripple[] = [];
  /** Alive ripples: items[0..n). */
  n = 0;

  constructor(readonly cap: number) {
    for (let i = 0; i < cap; i++) this.items.push({ x: 0, z: 0, y: WATER_Y, t: 0, life: 1, size: 1, a: 1, glow: false, single: false });
  }

  /** Start a ripple (on the water sheet unless `y` says otherwise); when the pool is full the one nearest its end
   * makes room. */
  spawn(x: number, z: number, size: number, a: number, life: number, glow = false, y = WATER_Y): Ripple {
    let r: Ripple;
    if (this.n < this.cap) r = this.items[this.n++];
    else {
      r = this.items[0];
      for (let i = 1; i < this.n; i++) if (this.items[i].t / this.items[i].life > r.t / r.life) r = this.items[i];
    }
    r.x = x;
    r.z = z;
    r.y = y;
    r.t = 0;
    r.life = life;
    r.size = size;
    r.a = a;
    r.glow = glow;
    r.single = false;
    return r;
  }

  /** Age every ripple by `dt`; the finished ones go back to the pool. */
  step(dt: number) {
    const it = this.items;
    for (let i = this.n - 1; i >= 0; i--) {
      const r = it[i];
      r.t += dt;
      if (r.t < r.life) continue;
      // swap the dead one past the alive ones
      const last = --this.n;
      it[i] = it[last];
      it[last] = r;
    }
  }

  clear() {
    this.n = 0;
  }
}

/**
 * Whether a steady emitter with `rate` events per second fires during the frame ending at `time` (`dt` long): the
 * phase crosses a whole number. `phase` offsets emitters so they do not fire together. Needs no state.
 */
export function ticks(time: number, dt: number, rate: number, phase: number): boolean {
  return Math.floor(time * rate + phase) !== Math.floor((time - dt) * rate + phase);
}
