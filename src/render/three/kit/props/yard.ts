/** What fills the ground between houses, so that no lawn is left there (ruling A1): back yards, gardens, washing. */
import type { Kit, KitDef, Rnd } from '../kit';
import { barrel, bed, bench, crate, logs, weeds } from '../things';

/** Fences by kind: palings, a woven hurdle, or a low wall of loose stone. 12 vertices a side, the wall 30. */
function side(k: Kit, kind: number, x0: number, z0: number, x1: number, z1: number, stone: string) {
  if (x1 - x0 + z1 - z0 < 0.3) return;
  if (kind === 2) { const t = 0.12, h = 0.42, ew = x1 - x0 > z1 - z0; k.walls(ew ? x0 : x0 - t, ew ? z0 - t : z0, ew ? x1 : x0 + t, ew ? z0 + t : z1, 0, h, 'rubble', stone, 0.75); k.solid([k.p(ew ? x0 : x0 - t, h, ew ? z0 + t : z1), k.p(ew ? x1 : x0 + t, h, ew ? z0 + t : z1), k.p(ew ? x1 : x0 + t, h, ew ? z0 - t : z0), k.p(ew ? x0 : x0 - t, h, ew ? z0 - t : z0)], stone, 0.62); return; }
  k.strip(kind ? 'wattle' : 'picket', x0, z0, x1, z1, 0.62, kind ? '#8f7048' : '#9a7650');
}
/** A fence round a plot, open towards the house (z = D) unless `shut`, with a gap to walk through at the back. */
function round(k: Kit, W: number, D: number, kind: number, gap: number, stone: string, shut = false) {
  side(k, kind, 0.05, 0.12, gap, 0.12, stone);
  side(k, kind, gap + 0.8, 0.12, W - 0.05, 0.12, stone);
  side(k, kind, 0.08, 0.12, 0.08, D - 0.05, stone);
  side(k, kind, W - 0.08, 0.12, W - 0.08, D - 0.05, stone);
  if (shut) side(k, kind, 0.05, D - 0.1, W - 0.05, D - 0.1, stone);
}
const CLOTH = ['#e8e2d2', '#a8584a', '#d9ad6a', '#cfc4a8', '#7f8a62', '#e8e2d2'];
/** A line of washing along x at depth z, its posts at both ends. */
function line(k: Kit, x0: number, x1: number, z: number, rnd: Rnd) {
  for (const x of [x0, x1]) k.post(x, z, 1.3, '#6e4a30', 0.045);
  k.beam([x0, 1.2, z], [x1, 1.2, z], 0.012, '#e8dcb8');
  for (let x = x0 + 0.15 + rnd(3) * 0.1; x < x1 - 0.5; x += 0.56) { const h = 0.42 + rnd(3) * 0.12; k.solid([k.p(x, 1.2 - h, z + 0.05), k.p(x + 0.44, 1.2 - h, z + 0.05), k.p(x + 0.44, 1.21, z), k.p(x, 1.21, z)], CLOTH[rnd(6)], 1); }
}

/** What a household keeps out at the back, `x0`..`x1` wide against the back fence. Every yard has two of these, never the same two as a rule. */
const KEEPS: ((k: Kit, x0: number, x1: number, D: number, rnd: Rnd) => void)[] = [
  (k, x0, x1) => logs(k, x0, 0.3, Math.min(1.5, x1 - x0)),
  (k, x0, x1, D, rnd) => bed(k, x0, 0.35, x1, Math.min(D - 0.2, 1.55), rnd),
  // a coop on short legs, its little door, its run
  (k, x0, x1) => { const w = Math.min(1.05, x1 - x0), z = 0.3; k.walls(x0, z, x0 + w, z + 0.55, 0.12, 0.6, 'plank', '#8a6644', 0.8, 'N'); k.shed(x0, z, x0 + w, z + 0.55, 0.92, 0.6, 'shingle', '#7a5a42', 0.07); k.face('white', [k.p(x0 + 0.12, 0.12, z + 0.56), k.p(x0 + 0.34, 0.12, z + 0.56), k.p(x0 + 0.34, 0.42, z + 0.56), k.p(x0 + 0.12, 0.42, z + 0.56)], [0.03, 0.02, 0.02]); k.strip('wattle', x0, z + 1.1, x0 + w, z + 1.1, 0.34, '#8f7048'); },
  // the privy, or a shed for tools
  (k, x0, x1, _D, rnd) => { const w = Math.min(0.85, x1 - x0), x = rnd(2) ? x0 : x1 - w, z = 0.25; k.walls(x, z, x + w, z + 0.8, 0, 1.15, 'plank', '#7f6147', 0.75, 'N'); k.shed(x, z, x + w, z + 0.8, 1.5, 1.15, 'shingle', '#6d5a4a', 0.08); k.face('door', [k.p(x + w / 2 - 0.24, 0, z + 0.82), k.p(x + w / 2 + 0.24, 0, z + 0.82), k.p(x + w / 2 + 0.24, 0.95, z + 0.82), k.p(x + w / 2 - 0.24, 0.95, z + 0.82)]); weeds(k, x, z + 0.82, w, 0.24); },
  // straw hives on a board
  (k, x0, x1) => { const n = x1 - x0 > 1.1 ? 3 : 2, d = Math.min(0.5, (x1 - x0) / n); k.box(x0, 0.2, 0.35, x0 + n * d, 0.26, 0.8, '#7b5230'); for (let i = 0; i < n; i++) { const c = x0 + (i + 0.5) * d; k.walls(c - 0.17, 0.42, c + 0.17, 0.74, 0.26, 0.46, 'log', '#c39a55', 0.8, 'N'); k.spire(c - 0.17, 0.42, c + 0.17, 0.74, 0.46, 0.2, 'thatch', '#c39a55', 0.01); } },
  (k, x0, x1, D, rnd) => { barrel(k, x0 + 0.25, 0.55); crate(k, x0 + 0.5, 0.35, 0.44); if (x1 - x0 > 1.2) crate(k, x0 + 0.98, 0.42, 0.34); if (rnd(2) && D > 2) bench(k, x0 + 0.1, 1.35, Math.min(1, x1 - x0 - 0.1)); },
  // nothing but weeds, and a bench to sit among them
  (k, x0, x1, _D, rnd) => { for (let i = 0; i < 3; i++) weeds(k, x0 + rnd(3) * 0.1, 0.3 + i * 0.42, Math.max(0.4, (x1 - x0) * (0.5 + rnd(3) * 0.15)), 0.36); },
];
/** The ground behind a house. Its front (z = D) is the house's back wall. One in four is not fenced but for the back. */
export const yard: KitDef = {
  max: 420,
  sizes: [[6, 3], [5, 2], [4, 3], [4, 2], [3, 2]],
  hides: { 1: 1.6 },
  build(k, W, D, rnd, spec) {
    const kind = rnd(3), gap = W * (0.34 + rnd(3) * 0.09), m = gap + 0.4, stone = spec.look.stone;
    if (rnd(4)) round(k, W, D, kind, gap, stone);
    else side(k, kind, rnd(2) ? 0.05 : gap + 0.8, 0.12, W - 0.05, 0.12, stone);
    const a = rnd(KEEPS.length), b = (a + 1 + rnd(KEEPS.length - 1)) % KEEPS.length;
    if (m - 0.75 > 0.7) KEEPS[a](k, 0.35, m - 0.4, D, rnd);
    if (W - 0.35 - m - 0.45 > 0.7) KEEPS[b](k, m + 0.45, W - 0.35, D, rnd);
    if (W > 4.5 && D > 2 && rnd(2)) line(k, m + 0.3, W - 0.45, Math.min(D - 0.4, 2), rnd);
  },
};
/** Beds in rows inside a fence: leaves and flowers are strips of the sheet, not boxes. */
export const garden: KitDef = {
  max: 400,
  sizes: [[6, 4], [11, 2], [12, 2], [6, 2], [4, 3]],
  hides: { 1: 0.8 },
  build(k, W, D, rnd, spec) {
    round(k, W, D, rnd(3), W * 0.42, spec.look.stone, true);
    const rows = Math.max(1, Math.floor((D - 0.5) / 1.1)), d = (D - 0.5) / rows, cut = W > 5 ? W * 0.42 + 0.4 : 0;
    for (let i = 0; i < rows; i++) {
      const z0 = 0.35 + i * d, z1 = z0 + d - 0.4;
      if (cut) { bed(k, 0.35, z0, cut - 0.35, z1, rnd); bed(k, cut + 0.35, z0, W - 0.35, z1, rnd); } else bed(k, 0.35, z0, W - 0.35, z1, rnd);
    }
  },
};
export const washing: KitDef = {
  max: 160,
  sizes: [[5, 1], [4, 1], [3, 1]],
  hides: { 1: 1 },
  build: (k, W, D, rnd) => line(k, 0.1, W - 0.1, D / 2, rnd),
};
