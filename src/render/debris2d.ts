/**
 * The foot of a cliff (docs/design/look2.md L15): where open ground meets the rock standing north of it, a dark seam and
 * fallen rubble in the rock's own tones, thick at the wall and gone 5 pixels out, so the two never meet on a ruled line.
 * Painted into the ground's cached picture like the litter, so both views have it and the frame pays nothing. It is a
 * pure function of the place, stays inside its tile and off the corners a mountain has cut away (crag.ts), and never lies on a road, a floor or safe ground (a town's walls).
 */
import { hash2 } from '../core/rng';
import { T } from '../game/world';
import { cuts } from './crag';
import { KEEPS } from './litter';
import { BASE_TILE_COLORS } from './realmlooks';
import { shade } from './sprites';

/** The wall's colour, darker, plain and lighter. */
const TONES = [-0.18, 0, 0.22].map((a) => shade(BASE_TILE_COLORS[T.WALL], a));
const SEAM = '#00000058';
/** How much of each step out from the wall is covered: rows 0-1, 2-3 (blocks of 2), and 4 (single pixels). */
const DENSITY = [0.7, 0.4, 0.1];
const SEED = 8917;

/** Paints a chunk's rubble over its ground: `n` tiles a side from tile (x0, y0), 16 pixels a tile. */
export function paintDebris(ctx: Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>, x0: number, y0: number, n: number, tile: (x: number, y: number) => number, safe: (x: number, y: number) => boolean) {
  const rock = (x: number, y: number) => tile(x, y) === T.WALL && !safe(x, y), cut = [0, 0, 0, 0];
  for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) {
    if (tile(x, y - 1) !== T.WALL || !KEEPS.has(tile(x, y)) || safe(x, y)) continue;
    // (between the south-west and the south-east corner)
    if (rock(x, y - 1)) cuts(rock, x, y - 1, cut);
    else cut.fill(0);
    const from = cut[1] * 16, to = 16 - cut[2] * 16;
    if (from >= to) continue;
    const ox = (x - x0) * 16, oy = (y - y0) * 16;
    const dot = (px: number, py: number, size: number, r: number) => {
      ctx.fillStyle = TONES[Math.floor(r * TONES.length)];
      ctx.fillRect(ox + px, oy + py, size, size);
    };
    ctx.fillStyle = SEAM;
    ctx.fillRect(ox + from, oy, to - from, 2);
    for (let px = from; px < to; px += 2) {
      for (let k = 0; k < 2; k++) {
        const gx = x * 16 + px, gy = y * 16 + k * 2;
        if (hash2(gx, gy, SEED) >= DENSITY[k]) continue;
        const r = hash2(gx, gy, SEED + 1);
        // a stone of 2 x 2, or a chip of one pixel somewhere in its place
        if (hash2(gx, gy, SEED + 2) < 0.6) dot(px, k * 2, 2, r);
        else dot(px + (r < 0.5 ? 0 : 1), k * 2 + (hash2(gx, gy, SEED + 3) < 0.5 ? 0 : 1), 1, r);
      }
      for (let i = 0; i < 2; i++) {
        const gx = x * 16 + px + i;
        if (hash2(gx, y * 16 + 4, SEED) < DENSITY[2]) dot(px + i, 4, 1, hash2(gx, y * 16 + 4, SEED + 1));
      }
    }
  }
}
