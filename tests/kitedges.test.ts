// The town kit's edges that are not a wall (ticket K10, docs/design/town/kit.md §4).
import { describe, expect, it } from 'vitest';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import { edgeRun, type Edge, type XY } from '../src/render/three/kit/kit';
import { LOOKS } from '../src/render/three/kit/looks';
import { VS } from '../src/render/three/consts';

const long = (line: readonly XY[]) => line.slice(1).reduce((s, [x, y], i) => s + Math.hypot(x - line[i][0], y - line[i][1]), 0);
const toLine = (x: number, z: number, line: readonly XY[]) => Math.min(...line.slice(1).map(([bx, bz], j) => {
  const [ax, az] = line[j], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
}));
/** Corners at many angles; a whole town's outline; short stretches between two openings, down to two tiles. */
const LINES: readonly (readonly XY[])[] = [
  [[0, 0], [10, 0], [18, 6], [18, 20]],
  [...BRINDLEHOLLOW.outline, BRINDLEHOLLOW.outline[0]],
  [[0, 0], [2, 0]],
  [[0, 0], [3.5, 0]],
  [[0, 0], [0, 7], [-6, 9]],
];
/** The edge, and how high it may stand (tiles). */
const EDGES: [Edge, number, number][] = [['hedge', 0.95, 1.4], ['stakes', 1.15, 1.45], ['bank', 0.6, 0.95], ['drystone', 0.65, 0.95]];

describe("the town kit's soft edges", () => {
  it.each(EDGES)('%s: cheap, of its own height, on its line', (edge, low, high) => {
    for (const line of LINES) for (let seed = 1; seed <= 6; seed++) {
      const k = edgeRun(line, edge, LOOKS.wall, seed);
      expect(k.vertices / long(line)).toBeLessThanOrEqual(24);
      expect(k.top()).toBeLessThan(high);
      if (long(line) > 20) expect(k.top()).toBeGreaterThan(low);
      for (const a of [k.pos, k.nor, k.col, k.uv]) expect(a.every(Number.isFinite)).toBe(true);
      expect([k.nor.length, k.col.length, (k.uv.length / 2) * 3]).toEqual([k.pos.length, k.pos.length, k.pos.length]);
      for (let i = 0; i < k.pos.length; i += 3) expect(toLine(k.pos[i], k.pos[i + 2], line)).toBeLessThan(0.95);
    }
  });

  it.each(EDGES)('%s: the same seed gives the same body, another seed another', (edge) => {
    const body = (seed: number) => { const k = edgeRun(LINES[0], edge, LOOKS.wall, seed); return JSON.stringify([k.pos, k.col, k.uv]); };
    expect(body(7)).toBe(body(7));
    expect(new Set([1, 2, 3, 4].map(body)).size).toBe(4);
  });

  it.each(EDGES)('%s: shows its face to the camera, whichever way the line runs', (edge) => {
    for (const line of [[[0, 0], [9, 0]], [[9, 0], [0, 0]]] as const) {
      const k = edgeRun(line, edge, LOOKS.wall, 3);
      let seen = 0;
      // the camera looks north: a triangle south of the line (not an end of the run) must not turn its back to it
      for (let i = 0; i < k.pos.length; i += 9) {
        const z = (k.pos[i + 2] + k.pos[i + 5] + k.pos[i + 8]) / 3, nz = k.nor[i + 2];
        if (z < 0.05) continue;
        expect(nz).toBeGreaterThan(-0.2);
        if (nz > 0.3 && Math.max(k.pos[i + 1], k.pos[i + 4], k.pos[i + 7]) / VS > 0.3) seen++;
      }
      expect(seen).toBeGreaterThanOrEqual(8); // two a length, at least
    }
  });

  it('builds four edges of their own, none of them the wall', () => {
    const bodies = (['wall', ...EDGES.map((e) => e[0])] as Edge[]).map((e) => JSON.stringify(edgeRun(LINES[0], e, LOOKS.wall, 2).pos));
    expect(new Set(bodies).size).toBe(5);
  });

  it('draws nothing along a single point', () => {
    for (const [edge] of EDGES) expect(edgeRun([[3, 3]], edge, LOOKS.wall).vertices).toBe(0);
  });
});
