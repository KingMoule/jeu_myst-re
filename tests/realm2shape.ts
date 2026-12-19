// Test helper (not a test file): shape measures for the Realm 2.0 map (R1.1 critic fixes), shared by
// tests/realm2geo.test.ts, tests/realm2lands.test.ts and the dev measure in scripts/realm2map.ts.
import type { RealmGeo } from '../src/game/realm/geo';

/** Directions tried by `longestStraightRun` (every 2 degrees over a half turn). */
const DIRS = 90;
const COS = Array.from({ length: DIRS }, (_, a) => Math.cos((a * Math.PI) / DIRS));
const SIN = Array.from({ length: DIRS }, (_, a) => Math.sin((a * Math.PI) / DIRS));

export interface StraightRun {
  len: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The longest run of points lying within `tol` tiles of one straight line with no gap over `gap` tiles along it
 * (a Hough-like sweep: bands 2 x tol wide, every 2 degrees, two band offsets). Points are (x, y) pairs in tiles.
 */
export function longestStraightRun(pts: ArrayLike<number>, tol: number, gap: number): StraightRun {
  const n = pts.length / 2;
  const best: StraightRun = { len: 0, x0: 0, y0: 0, x1: 0, y1: 0 };
  const us = new Float64Array(n);
  const bins = new Float64Array(n);
  const ord = new Int32Array(n);
  for (let a = 0; a < DIRS; a++) {
    const c = COS[a];
    const s = SIN[a];
    for (const off of [0, tol]) {
      for (let i = 0; i < n; i++) {
        const x = pts[2 * i];
        const y = pts[2 * i + 1];
        us[i] = x * c + y * s;
        bins[i] = Math.floor((-x * s + y * c + off) / (2 * tol));
        ord[i] = i;
      }
      ord.sort((p, q) => bins[p] - bins[q] || us[p] - us[q]);
      let start = 0;
      for (let k = 1; k <= n; k++) {
        const brk = k === n || bins[ord[k]] !== bins[ord[k - 1]] || us[ord[k]] - us[ord[k - 1]] > gap;
        if (!brk) continue;
        const len = us[ord[k - 1]] - us[ord[start]];
        if (len > best.len) {
          const p = ord[start];
          const q = ord[k - 1];
          Object.assign(best, { len, x0: pts[2 * p], y0: pts[2 * p + 1], x1: pts[2 * q], y1: pts[2 * q + 1] });
        }
        start = k;
      }
    }
  }
  return best;
}

/** A polyline as points every `step` tiles. */
export function densify(line: readonly (readonly [number, number])[], step = 1): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const d = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
    const m = Math.max(1, Math.ceil(d / step));
    for (let k = 0; k < m; k++) out.push(ax + ((bx - ax) * k) / m, ay + ((by - ay) * k) / m);
  }
  if (line.length) out.push(line[line.length - 1][0], line[line.length - 1][1]);
  return out;
}

/** The longest straight run of any river (each river on its own). */
export function riverStraightness(geo: RealmGeo, tol = 1, gap = 3): StraightRun & { river: number } {
  let best = { len: 0, x0: 0, y0: 0, x1: 0, y1: 0, river: -1 };
  for (const r of geo.rivers()) {
    const run = longestStraightRun(densify(r.points, 1), tol, gap);
    if (run.len > best.len) best = { ...run, river: r.index };
  }
  return best;
}

/**
 * Border points between two different labels, read every `K` tiles over the map (`label` < 0 = sea, not a border):
 * the midpoint of each pair of neighbouring samples that differ.
 */
export function borderPoints(label: (x: number, y: number) => number, K = 2, size = 2048): number[] {
  const W = Math.floor(size / K);
  const lab = new Int16Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) lab[j * W + i] = label(i * K, j * K);
  const out: number[] = [];
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const a = lab[j * W + i];
      if (a < 0) continue;
      if (i + 1 < W) {
        const b = lab[j * W + i + 1];
        if (b >= 0 && b !== a) out.push(i * K + K / 2, j * K);
      }
      if (j + 1 < W) {
        const b = lab[(j + 1) * W + i];
        if (b >= 0 && b !== a) out.push(i * K, j * K + K / 2);
      }
    }
  return out;
}

/** The sea margin on each side (north, east, south, west): the mean distance from that frame edge to the first land. */
export function seaMargins(geo: RealmGeo, step = 8): { n: number; e: number; s: number; w: number } {
  const S = geo.size;
  const side = (at: (k: number, d: number) => [number, number]) => {
    let sum = 0;
    let cnt = 0;
    for (let k = 0; k < S; k += step) {
      for (let d = 0; d < S / 2; d += 4) {
        const [x, y] = at(k, d);
        // the main body, not an islet: land for 48 tiles on
        const [x2, y2] = at(k, d + 24);
        const [x3, y3] = at(k, d + 48);
        if (geo.isLand(x, y) && geo.isLand(x2, y2) && geo.isLand(x3, y3)) {
          sum += d;
          cnt++;
          break;
        }
      }
    }
    return cnt ? sum / cnt : S / 2;
  };
  return {
    n: side((k, d) => [k, d]),
    e: side((k, d) => [S - 1 - d, k]),
    s: side((k, d) => [k, S - 1 - d]),
    w: side((k, d) => [d, k]),
  };
}
