/**
 * Ground edges (polish-gfx1, docs/design/polish-gfx1.md): what the ground painters (renderer.ts `buildChunk` for the
 * solo map, `paintChunked` for a chunked realm; the 2D view's terrain and the 3D view's ground texture both come from
 * them) do where a tile meets a different one. Pure maths on the art's 2-pixel blocks (8 x 8 per 16-pixel tile), no
 * DOM: deterministic per world position, so chunk edges meet and both views agree.
 *  - Ragged borders: soft natural grounds (grass, marsh, sand, dirt road, ash, snow, ice) interleave over the two
 *    block rows nearest a border instead of meeting on a straight tile line.
 *  - Damp sand (3D ground only): the sand darkens in a ragged band where the shore's slope nears the waterline.
 *  - Lava crust: a dark cooled rim inside a lava pool's edge (the 3D lava glow follows the art, so it glows less).
 *  - Kerbstones: paving (FLOOR) along soft ground gets a row of light kerbstones with dark joints.
 *  - Snow drifts and glints, ice cracks: the grain of SNOW and ICE tiles (renderer.ts `tileAmt` calls these).
 * Everything here runs only while a chunk's art is painted (cached canvases): no per-frame cost.
 */
import { hash2, valueNoise } from '../core/rng';
import { T } from '../game/world';
import { cornerHeight, WATER_Y } from './three/water';

/** What a painter reads the tiles from (World, a chunked realm's world, a test grid). */
export interface TileSource {
  tile(x: number, y: number): number;
}

/** The soft natural grounds: their borders with each other interleave. Never water, paving, walls, bridges, lava. */
export const SOFT: ReadonlySet<number> = new Set<number>([T.GRASS, T.DARKGRASS, T.SAND, T.ROAD, T.SWAMP, T.ASH, T.SNOW, T.ICE]);
/** Chance that a block takes its neighbour's kind, by its depth from the border in blocks (index 0 touches it). */
export const RAGGED = [0.5, 0.2] as const;
/** hash2 seeds: the ragged pick, the corner tie-break, the crust pick, snow drifts, ice cracks. */
export const SEED_RAGGED = 13;
export const SEED_TIE = 14;
export const SEED_CRUST = 17;
export const SEED_DRIFT = 31;
export const SEED_CRACK = 23;
export const SEED_DAMP = 37;
/** Lava crust: [chance, shade amount] by depth in blocks from a non-lava neighbour (sprites.ts `shade` amounts). */
export const CRUST: readonly (readonly [number, number])[] = [
  [0.8, -0.55],
  [0.35, -0.4],
];
/** Kerbstones on paving along soft ground: the stone's lift, the joint's shade, a joint every `every` blocks. */
export const KERB = { stone: 0.12, joint: -0.3, every: 4 } as const;
/** Snow: fine grain span, glint (chance, amount), drift (noise threshold, amount, noise scale x / y in blocks). */
export const SNOW = { grain: 0.05, glint: 0.03, glintAmt: 0.6, drift: 0.64, driftAmt: -0.07, sx: 10, sy: 4 } as const;
/** Ice: fine grain span, glint (chance, amount), the share of tiles with a crack, its length in blocks, its lift. */
export const ICE = { grain: 0.06, glint: 0.06, glintAmt: 0.25, crack: 0.6, len: 4, crackAmt: 0.3 } as const;

/** Damp sand: ground this high (world units, 0 = flat land) starts to darken, and is damp all over from `full` down. */
export const DAMP = { from: -0.07, full: -0.11 } as const;
/** The damp's tint over the art: its colour and strength. */
export const DAMP_TINT = { r: 48, g: 40, b: 26, a: 0.2 } as const;

/** Fill `out` with a tile's neighbours' kinds: [north (y-1), east (x+1), south (y+1), west (x-1)]. No allocation. */
export function fillAround(w: TileSource, x: number, y: number, out: Int16Array): Int16Array {
  out[0] = w.tile(x, y - 1);
  out[1] = w.tile(x + 1, y);
  out[2] = w.tile(x, y + 1);
  out[3] = w.tile(x - 1, y);
  return out;
}

/** Does this tile have a ragged border at all (it is soft, and a neighbour is a different soft kind)? Once per tile. */
export function raggedTile(t: number, around: ArrayLike<number>): boolean {
  if (!SOFT.has(t)) return false;
  for (let i = 0; i < 4; i++) if (around[i] !== t && SOFT.has(around[i])) return true;
  return false;
}

/** Block distance from the tile's side `i` (the `around` order: 0 north, 1 east, 2 south, 3 west). */
function sideDist(i: number, bx: number, by: number): number {
  return i === 0 ? by : i === 1 ? 7 - bx : i === 2 ? 7 - by : bx;
}

/**
 * The kind a tile's block paints: its own, or near a ragged border its neighbour's. `px`, `py`: the block's top-left
 * pixel in the tile (even, 0..14). See the plan §1 for the exact rule.
 */
export function blockKind(t: number, around: ArrayLike<number>, x: number, y: number, px: number, py: number): number {
  if (!SOFT.has(t)) return t;
  const bx = px >> 1;
  const by = py >> 1;
  let best = -1;
  let bd: number = RAGGED.length;
  for (let i = 0; i < 4; i++) {
    const a = around[i];
    if (a === t || !SOFT.has(a)) continue;
    const d = sideDist(i, bx, by);
    if (d >= RAGGED.length) continue;
    if (d < bd) {
      best = i;
      bd = d;
    } else if (d === bd && hash2(x * 16 + px, y * 16 + py, SEED_TIE) < 0.5) {
      best = i;
    }
  }
  if (best < 0) return t;
  return hash2(x * 16 + px, y * 16 + py, SEED_RAGGED) < RAGGED[bd] ? around[best] : t;
}

/**
 * A shade amount that replaces the block's grain near an edge: lava crust on LAVA, kerbstones on FLOOR; 0 = none
 * (every real value is non-zero). See the plan §2 and §4.
 */
export function edgeAmt(t: number, around: ArrayLike<number>, x: number, y: number, px: number, py: number): number {
  const bx = px >> 1;
  const by = py >> 1;
  if (t === T.LAVA) {
    let bd = CRUST.length;
    for (let i = 0; i < 4; i++) {
      if (around[i] === T.LAVA) continue;
      const d = sideDist(i, bx, by);
      if (d < bd) bd = d;
    }
    if (bd >= CRUST.length) return 0;
    return hash2(x * 16 + px, y * 16 + py, SEED_CRUST) < CRUST[bd][0] ? CRUST[bd][1] : 0;
  }
  if (t === T.FLOOR) {
    for (let i = 0; i < 4; i++) {
      if (!SOFT.has(around[i]) || sideDist(i, bx, by) !== 0) continue;
      const along = i === 0 || i === 2 ? x * 8 + bx : y * 8 + by;
      return along % KERB.every === 0 ? KERB.joint : KERB.stone;
    }
  }
  return 0;
}

/** A SNOW block's shade amount: fine grain, wind drifts, glints. `n`: the block's grain hash (renderer's seed 7). Plan §3. */
export function snowAmt(x: number, y: number, px: number, py: number, n: number): number {
  if (n > 1 - SNOW.glint) return SNOW.glintAmt;
  const v = valueNoise((x * 8 + (px >> 1)) / SNOW.sx, (y * 8 + (py >> 1)) / SNOW.sy, SEED_DRIFT);
  if (v > SNOW.drift) return SNOW.driftAmt;
  return (n - 0.5) * SNOW.grain;
}

/** An ICE block's shade amount: fine grain, glints, a short diagonal crack on some tiles. Plan §3. */
export function iceAmt(x: number, y: number, px: number, py: number, n: number): number {
  const c = hash2(x, y, SEED_CRACK);
  if (c < ICE.crack) {
    const bx = px >> 1;
    const by = py >> 1;
    const s = Math.floor(hash2(x, y, SEED_CRACK + 1) * (8 - ICE.len + 1));
    if ((c < ICE.crack / 2 ? bx === by : bx === 7 - by) && bx >= s && bx < s + ICE.len) return ICE.crackAmt;
  }
  if (n > 1 - ICE.glint) return ICE.glintAmt;
  return (n - 0.5) * ICE.grain;
}

/** In `around`, water reads as the sand of its lakebed (the 3D ground, where the water is a sheet over it). */
export function bedAround(around: Int16Array): Int16Array {
  for (let i = 0; i < 4; i++) if (around[i] === T.WATER || around[i] === T.DEEP) around[i] = T.SAND;
  return around;
}

/** Fill `out` with a tile's corner heights in the 3D terrain: [north-west, north-east, south-east, south-west]. */
export function fillCorners(tile: (x: number, y: number) => number, x: number, y: number, out: Float32Array): Float32Array {
  out[0] = cornerHeight(tile, x, y);
  out[1] = cornerHeight(tile, x + 1, y);
  out[2] = cornerHeight(tile, x + 1, y + 1);
  out[3] = cornerHeight(tile, x, y + 1);
  return out;
}

/**
 * Is a tile's block damp? By its height on the shore's slope (`c`: `fillCorners`), ragged between `DAMP.from` and
 * `DAMP.full`, so the dark sand hugs the waterline instead of filling whole tiles. `bed`: a water tile; one too small
 * to dip under the water sheet keeps a damp hollow in its middle, so it still reads as wet ground.
 */
export function dampBlock(c: ArrayLike<number>, bed: boolean, x: number, y: number, px: number, py: number): boolean {
  const u = (px + 1) / 16;
  const v = (py + 1) / 16;
  // the terrain mesh's split of the tile into two triangles (water.ts `groundOn`)
  const h = v >= u ? c[0] + u * (c[2] - c[3]) + v * (c[3] - c[0]) : c[0] + u * (c[1] - c[0]) + v * (c[2] - c[1]);
  let k = (DAMP.from - h) / (DAMP.from - DAMP.full);
  if (bed && k < 1 && Math.min(c[0], c[1], c[2], c[3]) > WATER_Y) k = Math.max(k, (0.5 - Math.hypot(u - 0.5, v - 0.5)) / 0.16);
  return k >= 1 || (k > 0 && hash2(x * 16 + px, y * 16 + py, SEED_DAMP) < k);
}
