/**
 * Mountains (docs/design/look3.md, G2): the realm's rock is no longer a flat slab of bricks. It rises in terraces from its
 * edge inwards, its outer corners are cut so that stairs of tiles read as one slope, and it wears broken stone in its land's
 * own colour. Pure: the 3D ground's mesh (world3d.ts `buildChunk`) and the painters of both views (renderer.ts) read it.
 */
import { hash2, valueNoise } from '../core/rng';
import { slowNoise } from './groundblend';
import { VS } from './three/consts';

/** Depths told apart: 0 not rock, 1 its rim, 2, 3 (three tiles in, or more). */
export const DEEP = 3;
type Rock = (x: number, y: number) => boolean;

/** How far into the rock a tile lies (0..DEEP): tiles to the nearest that is not rock, corners counted. */
export function depthOf(rock: Rock, x: number, y: number): number {
  if (!rock(x, y)) return 0;
  for (let r = 1; r < DEEP; r++)
    for (let d = -r; d <= r; d++) if (!rock(x + d, y - r) || !rock(x + d, y + r) || !rock(x - r, y + d) || !rock(x + r, y + d)) return r;
  return DEEP;
}
/**
 * A tile's top (tiles as seen), by its depth: never steeper than the view looks down, so that it hides no more than the slab
 * did. Tiles side by side mostly share a height (a slow noise in steps): ledges and blocks several tiles wide, not a grid.
 */
const RISE = [0, 0.6, 1.12, 1.65], SEED = 7207;
export function cragTop(depth: number, x: number, y: number): number {
  if (!depth) return 0;
  const n = valueNoise(x / 2.7, y / 2.3, SEED);
  return RISE[depth] + (depth < DEEP ? (n > 0.5 ? 0.2 : 0) : n > 0.68 ? 0.7 : n > 0.45 ? 0.35 : 0);
}

/** The four corners in the order the sides are walked: north-west, south-west, south-east, north-east. */
const CORNERS: readonly (readonly [number, number])[] = [[0, 0], [0, 1], [1, 1], [1, 0]];
/** How much of each corner is cut away (tiles along both sides): an outer corner of the rim, whole when it is the tile's only one. */
export function cuts(rock: Rock, x: number, y: number, out: number[]): number[] {
  let n = 0;
  for (let i = 0; i < 4; i++) {
    const [cx, cy] = CORNERS[i], dx = cx ? 1 : -1, dy = cy ? 1 : -1;
    out[i] = !rock(x + dx, y) && !rock(x, y + dy) && !rock(x + dx, y + dy) ? 1 : 0;
    n += out[i];
  }
  if (n > 1) for (let i = 0; i < 4; i++) out[i] *= 0.5;
  return out;
}

/** A chunk's rock, read once: where it is, how deep, and which corners go. */
export interface CragPlan {
  /** Is there any rock in the chunk or right beside it? (Without, nothing below need be asked.) */
  any: boolean;
  /** True rock, within 3 tiles of the chunk. */
  rock: Rock;
  /** `depthOf`, within a tile of the chunk. */
  depth: Rock2;
  /** `cuts`, none where no soft ground lies beside the tile to be laid bare. Within the chunk; `out` is filled and given back. */
  cut(x: number, y: number, out: number[]): number[];
}
type Rock2 = (x: number, y: number) => number;
/** The plan of the `n` x `n` tiles from (x0, y0). `soft`: may this tile's ground run on under a cut corner? */
export function cragPlan(rock: Rock, soft: Rock, x0: number, y0: number, n: number): CragPlan {
  const R = 3, w = n + R * 2, is = new Uint8Array(w * w), deep = new Uint8Array((n + 2) ** 2);
  let any = false;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (rock(x0 + i - R, y0 + j - R)) (is[j * w + i] = 1), (any ||= i >= R - 1 && j >= R - 1 && i <= n + R && j <= n + R);
  const at: Rock = (x, y) => is[(y - y0 + R) * w + x - x0 + R] === 1;
  if (any) for (let j = 0; j < n + 2; j++) for (let i = 0; i < n + 2; i++) deep[j * (n + 2) + i] = depthOf(at, x0 + i - 1, y0 + j - 1);
  return {
    any, rock: at,
    depth: (x, y) => deep[(y - y0 + 1) * (n + 2) + x - x0 + 1],
    cut(x, y, out) {
      cuts(at, x, y, out);
      if (out[0] + out[1] + out[2] + out[3] > 0) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && soft(x + dx, y + dy)) return out;
        out.fill(0);
      }
      return out;
    },
  };
}

/**
 * What a mesh is made of: a triangle's corner at (u, v) of the tile (0..1 each way), `h` high in world units, `foot` where it
 * meets the ground, (tu, tv) where in the tile's picture it takes its paint.
 */
export type Corner = readonly [u: number, v: number, h: number, foot: boolean, tu: number, tv: number];
/**
 * A rock tile's own triangles (counter-clockwise seen from outside): its top, its sides down to lower neighbours, and the
 * ground laid bare by a cut corner (`bare`). `cut`: what `cuts` says of it; `topOf`: a tile's top in world units, 0 for open ground.
 */
export function cragMesh(cut: ArrayLike<number>, topOf: (x: number, y: number) => number, x: number, y: number, tri: (a: Corner, b: Corner, c: Corner, side: boolean, bare: boolean) => void): void {
  const h = topOf(x, y), ring: { u: number; v: number; side: number }[] = [];
  // (side: which neighbour the edge that starts here looks at: 0 west, 1 south, 2 east, 3 north, -1 the cut)
  for (let i = 0; i < 4; i++) {
    const [cu, cv] = CORNERS[i], [pu, pv] = CORNERS[(i + 3) % 4], [nu, nv] = CORNERS[(i + 1) % 4], k = cut[i];
    if (!k) { ring.push({ u: cu, v: cv, side: i }); continue; }
    ring.push({ u: cu + (pu - cu) * k, v: cv + (pv - cv) * k, side: -1 }, { u: cu + (nu - cu) * k, v: cv + (nv - cv) * k, side: i });
    const g = (u: number, v: number): Corner => [u, v, 0, true, u, v];
    tri(g(cu + (pu - cu) * k, cv + (pv - cv) * k), g(cu, cv), g(cu + (nu - cu) * k, cv + (nv - cv) * k), false, true);
  }
  const top = (p: { u: number; v: number }): Corner => [p.u, p.v, h, false, p.u, p.v];
  for (let i = 1; i + 1 < ring.length; i++) tri(top(ring[0]), top(ring[i]), top(ring[i + 1]), false, false);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    if (p.u === q.u && p.v === q.v) return;
    const lo = p.side < 0 ? 0 : topOf(x + [-1, 0, 1, 0][p.side], y + [0, 1, 0, -1][p.side]);
    if (lo >= h) return;
    // (a side wears the paint of its own top, folded down over the edge: stone on it too, where one row pulled down would be bars)
    const du = q.u - p.u, dv = q.v - p.v, k = Math.min(0.9, h - lo) / Math.hypot(du, dv), in01 = (n: number) => Math.min(1, Math.max(0, n));
    const down = (e: { u: number; v: number }): Corner => [e.u, e.v, lo, lo === 0, in01(e.u + dv * k), in01(e.v - du * k)];
    const a = down(p), b = down(q);
    tri(a, b, top(q), true, false);
    tri(a, top(q), top(p), true, false);
  });
}
/** World units of a height in tiles as seen. */
export const cragUnits = (tiles: number): number => tiles * VS;

/** Is the pixel (px, py) of the tile on ground a cut corner lays bare? */
export function bareAt(cut: ArrayLike<number>, px: number, py: number): boolean {
  const u = (px + 1) / 16, v = (py + 1) / 16;
  return u + v < cut[0] || u + (1 - v) < cut[1] || 1 - u + (1 - v) < cut[2] || 1 - u + v < cut[3];
}

/** Is it rock right beside such ground (the classic view draws the mountain's outline there)? */
export const rimAt = (cut: ArrayLike<number>, px: number, py: number): boolean =>
  !bareAt(cut, px, py) && (bareAt(cut, px - 2, py) || bareAt(cut, px + 2, py) || bareAt(cut, px, py - 2) || bareAt(cut, px, py + 2));

const faces = slowNoise(SEED + 2), blocks = slowNoise(SEED + 3);
/** Snow lies on the high ground of the cold lands (`cold`) where this says so. */
export const SNOWY = '#dfe7ee';
/**
 * The shade (sprites.ts `shade` amounts) of a rock's 2-pixel block: large broken faces, cracks between them, a pale lip along
 * a drop to the north or west, a dark one along a drop to the south (`drop`: bits 1 west, 2 south, 4 east, 8 north, where the
 * neighbour stands lower), `flat`: the classic view, whose southern drops show their face. 9: snow.
 */
export function cragAmt(depth: number, drop: number, cold: boolean, flat: boolean, x: number, y: number, px: number, py: number): number {
  const gx = x * 8 + (px >> 1), gy = y * 8 + (py >> 1), n = hash2(gx, gy, SEED + 1);
  if (flat && drop & 2 && py >= (depth > 1 ? 10 : 8)) return py < (depth > 1 ? 12 : 10) ? 0.2 : -0.42 + (n - 0.5) * 0.1 - (py > 13 ? 0.12 : 0);
  // (the classic view's line round the whole mountain, as round its figures)
  if (flat && depth === 1 && ((drop & 1 && px < 2) || (drop & 4 && px > 13) || (drop & 8 && py < 2))) return -0.45;
  if ((drop & 8 && py < 2) || (drop & 1 && px < 2)) return 0.2;
  if ((drop & 2 && py > 13) || (drop & 4 && px > 13)) return -0.18;
  // (two slow noises laid across each other: the ground between their lines is a face, the lines are cracks)
  const a = faces(gx / 7 + gy / 19, gy / 5), b = blocks(gx / 5, gy / 6 - gx / 17);
  if (cold && depth > 1 && a + (depth > 2 ? 0.22 : 0) > 0.58) return 9;
  // (the broad tops deep inside: one family of cracks, thin and faint, or they read as a spotted cloth)
  if (depth > 2) { if (Math.abs(a - 0.5) < 0.016) return -0.14; }
  else if (Math.abs(a - 0.5) < 0.022 || Math.abs(b - 0.46) < 0.016) return -0.24;
  return (a > 0.5 ? 0.05 : -0.03) + (b > 0.46 ? 0.02 : -0.04) + (depth - 1) * 0.05 + (n - 0.5) * 0.09;
}
