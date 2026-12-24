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

/** A box blur of a w×h field along x (`horiz`) or y, `r` cells each way (the edge cells repeat). */
function boxBlur(src: Float32Array, w: number, h: number, r: number, horiz: boolean): Float32Array {
  const out = new Float32Array(src.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const xx = horiz ? Math.min(w - 1, Math.max(0, x + k)) : x;
        const yy = horiz ? y : Math.min(h - 1, Math.max(0, y + k));
        sum += src[yy * w + xx];
      }
      out[y * w + x] = sum / n;
    }
  return out;
}

/**
 * The water shader's field (an RGBA texture, `res` texels per tile): R is the shore field (depth), G how murky the
 * water is there, B how cold, A how ashen (255 in such a place, 0 elsewhere, faded over MURK_BLUR tiles at its edge).
 * The climate is the zone's, or the tile's look where `lookAt` is given (a chunked realm).
 */
export function waterField(tile: TileAt, zoneAt: (x: number, y: number) => number, w: number, h: number, res = SHORE_RES, lookAt?: (x: number, y: number) => string): Uint8Array {
  const depth = shoreField(tile, w, h, res);
  const out = new Uint8Array(depth.length * 4);
  for (let i = 0; i < depth.length; i++) out[i * 4] = depth[i];
  CLIMATES.forEach((c, k) => tintChannel(out, lookAt ? (x, y) => c.looks.includes(lookAt(x, y)) : (x, y) => c.zones.includes(zoneAt(x, y)), k + 1, w, h, res));
  return out;
}

/** Channel `ch` of a water field: 255 where `has` says so, faded over MURK_BLUR tiles at the edges. */
function tintChannel(out: Uint8Array, has: (x: number, y: number) => boolean, ch: number, w: number, h: number, res: number) {
  // the climate per tile, blurred over MURK_BLUR tiles each way so its edge fades instead of stepping
  const m = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = has(x, y) ? 1 : 0;
  const blurred = boxBlur(boxBlur(m, w, h, MURK_BLUR, true), w, h, MURK_BLUR, false);
  const W = w * res;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const g = Math.round(blurred[y * w + x] * 255);
      if (!g) continue;
      for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) out[((y * res + j) * W + x * res + i) * 4 + ch] = g;
    }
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
