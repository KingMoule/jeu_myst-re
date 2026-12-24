/**
 * Where two grounds meet (docs/design/look3.md, G1): a border runs in curves instead of along the tiles. Each 2-pixel block
 * asks the four tiles round it, the nearest the loudest, from a place pushed about by a slow noise; the ground with most of
 * the say is painted. Stairs become slopes, corners become round, and a road one tile wide stays whole.
 * Pure, and a function of the place alone: chunks meet and both views agree. Runs only while a chunk is painted.
 */
import { hash2, valueNoise } from '../core/rng';

/** How far a border strays (tiles), over what length it swings (tiles), and the crumbs along it (tiles). */
export const BLEND = { stray: 0.45, swing: 2.7, crumb: 0.09 } as const;
const SEED = 6101;

/** `ids`: the 3 x 3 tiles round the one painted, by rows, what sets grounds apart (negative: never spreads). True if any other ground touches it. */
export function mixedTile(ids: ArrayLike<number>): boolean {
  if (ids[4] < 0) return false;
  for (let i = 0; i < 9; i++) if (ids[i] >= 0 && ids[i] !== ids[4]) return true;
  return false;
}

/** The tile (its place 0..8 in `ids`) whose ground the block at pixel (px, py) of tile (x, y) wears. */
export function blendAt(ids: ArrayLike<number>, x: number, y: number, px: number, py: number): number {
  const u = x + (px + 1) / 16, v = y + (py + 1) / 16, gx = x * 16 + px, gy = y * 16 + py;
  const far = (n: number, s: number) => (valueNoise(u / BLEND.swing, v / BLEND.swing, SEED + n) - 0.5) * 2 * BLEND.stray + (hash2(gx, gy, SEED + s) - 0.5) * 2 * BLEND.crumb;
  // where it asks from, in tiles from the middle of the north-west neighbour
  const qx = Math.min(1.999, Math.max(0, (px + 1) / 16 + 0.5 + far(0, 2))), qy = Math.min(1.999, Math.max(0, (py + 1) / 16 + 0.5 + far(1, 3)));
  const ix = Math.floor(qx), iy = Math.floor(qy), fx = qx - ix, fy = qy - iy, a = iy * 3 + ix;
  const at = [a, a + 1, a + 3, a + 4], w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
  let best = 4, say = 0;
  for (let i = 0; i < 4; i++) {
    // (water, walls and the like leave their say to the tile itself)
    const id = ids[at[i]] < 0 ? ids[4] : ids[at[i]];
    let s = 0;
    for (let j = 0; j < 4; j++) if ((ids[at[j]] < 0 ? ids[4] : ids[at[j]]) === id) s += w[j];
    if (s > say + 1e-9 || (s > say - 1e-9 && id === ids[4])) (say = s), (best = ids[at[i]] < 0 ? 4 : at[i]);
  }
  return best;
}
