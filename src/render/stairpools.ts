/**
 * Still water on the Hollow Stair's floors (Water 3): shallow, dark pools that seeped into the quiet corners of some
 * rooms. Only a look, read from the floor's own layout by hash (no rng stream, nothing saved): every tile under one
 * stays plain, walkable floor, so the flagstones' seams show through and nothing rims it like a warning would.
 * They are painted flat into the ground art (both views); the 3D view lays one sheet with a sheen over them
 * (three/poolsheet.ts).
 */
import { hash2 } from '../core/rng';
import { DT_FLOOR, type DelveFloor } from '../game/dungeon';

export interface StairPool {
  /** Centre and half-axes, in tiles. */
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Turns the wobble of its outline. */
  phase: number;
}

/** How wet a biome is: the share of its floors that hold water, and of the rooms on those. */
const DAMP: Record<string, readonly [number, number]> = {
  upper: [0.65, 0.45],
  glimmerroot: [1, 0.6],
  saltbone: [1, 0.75],
  mirefang: [1, 0.65],
  frostlight: [0.6, 0.4],
  umbral: [0.6, 0.4],
  gloamwell: [1, 0.7],
  thornwake: [0.5, 0.35],
  gildsepulchre: [0.4, 0.3],
  // dry: fire and ash
  ashvault: [0, 0],
  emberwrit: [0, 0],
};
/** The pools' pixel blocks per tile (the ground art's 2-pixel grain). */
export const POOL_GRAIN = 8;
/** Tiles a pool's outline stays clear of what the room is for (the stairs, the chest, a hidden thing). */
const CLEAR = 1;
/** How far the outline wobbles, and the damp stone round it, in the units of `wetness`. */
const WOBBLE = 0.13;
const DAMP_RIM = 0.16;

const cache = new WeakMap<DelveFloor, readonly StairPool[]>();

/** The pools of a floor (the same for every visit to it; empty on a dry one). */
export function stairPools(f: DelveFloor): readonly StairPool[] {
  let p = cache.get(f);
  if (!p) cache.set(f, (p = placePools(f)));
  return p;
}

function placePools(f: DelveFloor): StairPool[] {
  const [floors, rooms] = DAMP[f.biome.def.id] ?? DAMP.upper;
  const seed = f.seed % 65521;
  const out: StairPool[] = [];
  if (hash2(f.depth, 1, seed) >= floors) return out;
  const keep: (readonly [number, number])[] = [f.start, f.stairs, f.chest, ...f.world.hidden.map((h) => [h.x, h.y] as const)];
  f.rooms.forEach((rm, i) => {
    if (hash2(i, 2, seed) >= rooms) return;
    const rx = Math.min(1.5 + hash2(i, 3, seed) * 0.9, rm.w * 0.27);
    const ry = Math.min(1.05 + hash2(i, 4, seed) * 0.5, rm.h * 0.25);
    const first = Math.floor(hash2(i, 5, seed) * 4);
    // the first clear corner, its water run up against both walls
    for (let k = 0; k < 4; k++) {
      const c = (first + k) & 3;
      const x = c & 1 ? rm.x + rm.w - rx * 0.8 : rm.x + rx * 0.8;
      const y = c & 2 ? rm.y + rm.h - ry * 0.95 : rm.y + ry * 0.8;
      if (keep.some(([kx, ky]) => Math.abs(kx + 0.5 - x) < rx * (1 + WOBBLE) + 0.5 + CLEAR && Math.abs(ky + 0.5 - y) < ry * (1 + WOBBLE) + 0.5 + CLEAR)) continue;
      out.push({ x, y, rx, ry, phase: hash2(i, 6, seed) * Math.PI * 2 });
      break;
    }
  });
  return out;
}

/** How far inside the pool's outline (x, y) lies: 1 at its middle, 0 on the outline, below 0 outside. */
export function wetness(p: StairPool, x: number, y: number): number {
  const dx = (x - p.x) / p.rx;
  const dy = (y - p.y) / p.ry;
  const a = Math.atan2(dy, dx);
  return 1 - Math.hypot(dx, dy) + WOBBLE * (Math.sin(a * 3 + p.phase) * 0.6 + Math.sin(a * 5 - p.phase * 2) * 0.4);
}

/** What a pixel block is: 0 dry, 1 damp stone, 2 the pool's edge, 3 its middle. Only ever on open floor. */
export type PoolBlock = 0 | 1 | 2 | 3;
const blockOf = (k: number): PoolBlock => (k > 0.3 ? 3 : k > 0 ? 2 : k > -DAMP_RIM ? 1 : 0);

/**
 * Every row of a pool's pixel blocks as runs of one kind: `run(x0, x1, y, kind)` in block units (POOL_GRAIN a tile),
 * inside the tiles [tx0, tx1) x [ty0, ty1).
 */
export function poolRuns(f: DelveFloor, p: StairPool, run: (x0: number, x1: number, y: number, kind: PoolBlock) => void, tx0 = -Infinity, ty0 = -Infinity, tx1 = Infinity, ty1 = Infinity) {
  const G = POOL_GRAIN;
  const m = 1 + WOBBLE + DAMP_RIM;
  const x0 = Math.max(Math.floor(p.x - p.rx * m), tx0) * G;
  const x1 = Math.min(Math.ceil(p.x + p.rx * m), tx1) * G;
  const y0 = Math.max(Math.floor(p.y - p.ry * m), ty0) * G;
  const y1 = Math.min(Math.ceil(p.y + p.ry * m), ty1) * G;
  const w = f.world;
  for (let y = y0; y < y1; y++) {
    let from = x0;
    let was: PoolBlock = 0;
    for (let x = x0; x <= x1; x++) {
      const open = x < x1 && (w.tile(Math.floor(x / G), Math.floor(y / G)) as number) === DT_FLOOR;
      const k = open ? blockOf(wetness(p, (x + 0.5) / G, (y + 0.5) / G)) : 0;
      if (k === was) continue;
      if (was) run(from, x, y, was);
      from = x;
      was = k;
    }
  }
}

/** The water's colour in a biome ("r,g,b"): near black, cool, with a breath of the biome's torchlight in it. */
export function poolColor(f: DelveFloor): string {
  const t = f.biome.def.torch.split(',').map(Number);
  return [9, 19, 25].map((c, i) => Math.round(c + t[i] * 0.035)).join(',');
}

/** The pools in the ground art of the chunk at tile (x0, y0), `size` tiles wide: painted once, with the terrain.
 * `lit`: for the 3D view, whose warm, low light takes the blue out: a clearer water, and the sheet has the glints. */
export function drawPools(f: DelveFloor, ctx: CanvasRenderingContext2D, x0: number, y0: number, size: number, lit = false) {
  const G = POOL_GRAIN;
  const px = 16 / G;
  const water = lit ? '16,50,68' : poolColor(f);
  const fills = ['', 'rgba(0,0,0,0.2)', `rgba(${water},${lit ? 0.34 : 0.56})`, `rgba(${water},${lit ? 0.48 : 0.74})`];
  const seed = f.seed % 65521;
  for (const p of stairPools(f)) {
    if (p.x + 5 < x0 || p.y + 5 < y0 || p.x - 5 > x0 + size || p.y - 5 > y0 + size) continue;
    poolRuns(f, p, (a, b, y, k) => {
      ctx.fillStyle = fills[k];
      ctx.fillRect((a - x0 * G) * px, (y - y0 * G) * px, (b - a) * px, px);
      if (k !== 3 || lit) return;
      // a few short, faint glints: water, not a stain
      ctx.fillStyle = 'rgba(150,190,205,0.13)';
      for (let x = a; x + 3 <= b; x += 3) if (hash2(x, y, seed) > 0.95) ctx.fillRect((x - x0 * G) * px, (y - y0 * G) * px, 3 * px, px / 2);
    }, x0, y0, x0 + size, y0 + size);
  }
}
