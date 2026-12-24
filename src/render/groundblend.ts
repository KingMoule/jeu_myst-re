/**
 * Where two grounds meet (docs/design/look3.md, G1): a border runs in curves instead of along the tiles. Each 2-pixel block
 * asks the four tiles round it, the nearest the loudest, from a place pushed about by a slow noise; the ground with most of
 * the say is painted. Stairs become slopes, corners become round, and a road one tile wide stays whole.
 * Pure, and a function of the place alone: chunks meet and both views agree. Runs only while a chunk is painted.
 */
import { hash2 } from '../core/rng';

/** How far a border strays (tiles), over what length it swings (tiles), and the crumbs along it (tiles). */
export const BLEND = { stray: 0.45, swing: 2.7, crumb: 0.09 } as const;
const SEED = 6101;

/** core/rng.ts `valueNoise` of one seed, for places asked in order: the hashes of the lattice cell last asked in are kept. */
export function slowNoise(seed: number): (x: number, y: number) => number {
  let xi = NaN, yi = NaN, a = 0, ba = 0, ca = 0, k = 0;
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    if (i !== xi || j !== yi) {
      xi = i; yi = j;
      a = hash2(i, j, seed);
      const b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed);
      ba = b - a; ca = c - a; k = a - b - c + hash2(i + 1, j + 1, seed);
    }
    const fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return a + ba * u + ca * v + k * u * v;
  };
}

/** `ids`: the 3 x 3 tiles round the one painted, by rows, what sets grounds apart (negative: never spreads). True if any other ground touches it. */
export function mixedTile(ids: ArrayLike<number>): boolean {
  if (ids[4] < 0) return false;
  for (let i = 0; i < 9; i++) if (ids[i] >= 0 && ids[i] !== ids[4]) return true;
  return false;
}

/** How far the border is pushed at a place (tiles), along each axis: its slow swing, and the crumb of one block. */
const swingX = slowNoise(SEED), swingY = slowNoise(SEED + 1);
const crumb = (gx: number, gy: number, n: number): number => (hash2(gx, gy, SEED + 2 + n) - 0.5) * 2 * BLEND.crumb;
/** Have the four tiles from place `a` on one ground (`own` standing in for what never spreads)? */
const alike = (ids: ArrayLike<number>, a: number, own: number): boolean => {
  const id = ids[a] < 0 ? own : ids[a];
  return id === (ids[a + 1] < 0 ? own : ids[a + 1]) && id === (ids[a + 3] < 0 ? own : ids[a + 3]) && id === (ids[a + 4] < 0 ? own : ids[a + 4]);
};
/** The four tiles asked and the say of each, reused from block to block. */
const at = [0, 0, 0, 0], say = [0, 0, 0, 0];

/** The tile (its place 0..8 in `ids`) whose ground the block at pixel (px, py) of tile (x, y) wears. */
export function blendAt(ids: ArrayLike<number>, x: number, y: number, px: number, py: number): number {
  const u = (x + (px + 1) / 16) / BLEND.swing, v = (y + (py + 1) / 16) / BLEND.swing, gx = x * 16 + px, gy = y * 16 + py, own = ids[4];
  // where it asks from, in tiles from the middle of the north-west neighbour
  const sx = (swingX(u, v) - 0.5) * 2 * BLEND.stray, sy = (swingY(u, v) - 0.5) * 2 * BLEND.stray, bx = (px + 1) / 16 + 0.5, by = (py + 1) / 16 + 0.5;
  // (most blocks have one ground in all four, whatever their crumb)
  const cx = Math.floor(bx + sx - BLEND.crumb), cy = Math.floor(by + sy - BLEND.crumb), c = cy * 3 + cx;
  if (cx >= 0 && cy >= 0 && cx < 2 && cy < 2 && bx + sx + BLEND.crumb < cx + 1 && by + sy + BLEND.crumb < cy + 1 && alike(ids, c, own)) return ids[c] < 0 || ids[c] === own ? 4 : c;
  const qx = Math.min(1.999, Math.max(0, bx + (sx + crumb(gx, gy, 0)))), qy = Math.min(1.999, Math.max(0, by + (sy + crumb(gx, gy, 1))));
  const ix = Math.floor(qx), iy = Math.floor(qy), fx = qx - ix, fy = qy - iy, a = iy * 3 + ix;
  if (alike(ids, a, own)) return ids[a] < 0 || ids[a] === own ? 4 : a;
  at[0] = a; at[1] = a + 1; at[2] = a + 3; at[3] = a + 4;
  say[0] = (1 - fx) * (1 - fy); say[1] = fx * (1 - fy); say[2] = (1 - fx) * fy; say[3] = fx * fy;
  let best = 4, most = 0;
  for (let i = 0; i < 4; i++) {
    // (water, walls and the like leave their say to the tile itself)
    const lent = ids[at[i]] < 0, id = lent ? own : ids[at[i]];
    let s = 0;
    for (let j = 0; j < 4; j++) if ((ids[at[j]] < 0 ? own : ids[at[j]]) === id) s += say[j];
    if (s > most + 1e-9 || (s > most - 1e-9 && id === own)) (most = s), (best = lent ? 4 : at[i]);
  }
  return best;
}
