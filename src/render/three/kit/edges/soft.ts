/**
 * Edges that are not a wall, for the towns that have none: a clipped hedge, sharpened stakes, a grassed bank, a wall
 * of loose stone. Each is told from the others by its outline as much as by its colour: the camera looks down, and a
 * stretch running north to south shows little but its top. Same way as wall.ts: cut the line, give each point its
 * sideways direction, build both faces. What stands on top (clumps, points, loose stones) faces south, whichever way the
 * line runs: the camera never turns.
 */
import type { Edge, EdgeBuilder, XY } from '../kit';
import { VS } from '../../consts';

type V3 = [number, number, number];
/** A point of a cut line: its place, the edge's height there, and how swollen it is (1: its true width). */
interface Point { x: number; z: number; h: number; w: number }

/** The line cut into lengths of about `step` tiles, each corner kept. `shape` draws a point's height and width. */
function cut(line: readonly XY[], step: number, shape: () => [h: number, w: number]) {
  const pts: Point[] = [];
  const add = (x: number, z: number) => { const [h, w] = shape(); pts.push({ x, z, h, w }); };
  line.forEach(([x, z], i) => {
    if (i) {
      const [ax, az] = line[i - 1], n = Math.max(1, Math.round(Math.hypot(x - ax, z - az) / step));
      for (let j = 1; j < n; j++) add(ax + ((x - ax) * j) / n, az + ((z - az) * j) / n);
    }
    add(x, z);
  });
  if (pts.length < 2) pts.length = 0;
  // each point's own sideways direction: halfway between its two lengths, so that corners close
  const side = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)];
    const u = Math.hypot(b.x - a.x, b.z - a.z) || 1, v = Math.hypot(c.x - b.x, c.z - b.z) || 1;
    let nx = -((b.z - a.z) / u + (c.z - b.z) / v), nz = (b.x - a.x) / u + (c.x - b.x) / v;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    const dir = i ? [-(b.z - a.z) / u, (b.x - a.x) / u] : [-(c.z - b.z) / v, (c.x - b.x) / v], m = Math.min(1.6, 1 / Math.max(0.5, nx * dir[0] + nz * dir[1]));
    return [nx * m, nz * m];
  });
  /** The point `i`, `y` tiles high and `o` tiles to the side of the line. */
  const P = (i: number, y: number, o: number): V3 => [pts[i].x + side[i][0] * o * pts[i].w, y * VS, pts[i].z + side[i][1] * o * pts[i].w];
  /** One face of the length from `i`, on the side `s` (1 or -1): from `o0` out at `f0` of the height to `o1` out at `f1`. */
  const face = (i: number, s: number, f0: number, o0: number, f1: number, o1: number): V3[] => {
    const a = s > 0 ? i : i + 1, b = s > 0 ? i + 1 : i;
    return [P(a, pts[a].h * f0, s * o0), P(b, pts[b].h * f0, s * o0), P(b, pts[b].h * f1, s * o1), P(a, pts[a].h * f1, s * o1)];
  };
  /** The flat top of the length from `i`, `o` to either side, at the height of each end. */
  const lid = (i: number, o: number): V3[] => [P(i, pts[i].h, o), P(i + 1, pts[i + 1].h, o), P(i + 1, pts[i + 1].h, -o), P(i, pts[i].h, -o)];
  /** The two ends of the whole run, each a face from `foot` wide on the ground to `top` wide at the height. */
  const ends = (foot: number, top: number, f: (quad: V3[], h: number) => void) => {
    if (!pts.length) return;
    for (const [i, s] of [[0, 1], [pts.length - 1, -1]] as const) { const e = [P(i, 0, foot), P(i, 0, -foot), P(i, pts[i].h, -top), P(i, pts[i].h, top)]; f(s > 0 ? [e[1], e[0], e[3], e[2]] : e, pts[i].h); }
  };
  return { pts, face, lid, ends };
}

/** Where `f` of the way along a length lies (on the line itself), and the height there. */
const along = (a: Point, b: Point, f: number) => ({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, h: a.h + (b.h - a.h) * f });
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);
/** A shape that faces south: its corners as (x from the middle, height), given bottom-left, bottom-right, then the top. */
const south = (x: number, z: number, at: readonly (readonly [number, number])[]): V3[] => at.map(([dx, y]) => [x + dx, y * VS, z]);

/** Clipped, chest-high, thick and lumpy: dark at the foot, with rounded clumps standing up along its crown. */
const hedge: EdgeBuilder = (k, line, rnd) => {
  const { pts, face, lid, ends } = cut(line, 2.2, () => [0.74 + rnd(5) * 0.05, 0.82 + rnd(7) * 0.06]);
  let u = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = length(a, b), n = Math.max(1, Math.round(l / 1.4));
    for (const s of [1, -1]) {
      k.stuff('turf', face(i, s, 0, 0.36, 0.66, 0.5), u, u + l, 0, 0.6, '#3f6131', 0.66, 1);
      k.stuff('turf', face(i, s, 0.66, 0.5, 1, 0.28), u, u + l, 0.6, 1, '#55803c', 0.95, 1.05);
    }
    k.stuff('turf', lid(i, 0.28), u, u + l, 1, 1.56, '#668f45');
    for (let j = 0; j < n; j++) {
      const m = along(a, b, (j + 0.3 + rnd(5) * 0.1) / n), y = m.h * 0.82, t = 0.28 + rnd(5) * 0.04;
      k.stuff('turf', south(m.x, m.z + 0.14, [[-0.46, y], [0.46, y], [0.22, m.h + t], [-0.24, m.h + t * 0.8]]), j, j + 0.9, 0, 0.5, '#6e9c4b', 0.62, 1.25);
    }
    u += l;
  }
  ends(0.42, 0.28, (q, h) => k.stuff('turf', q, 0, 0.9, 0, h, '#3f6131', 0.75, 1));
};

/** Trunks set side by side, each cut to a long point of pale fresh wood, none the same height. */
const stakes: EdgeBuilder = (k, line, rnd) => {
  const { pts, face, lid, ends } = cut(line, 2.4, () => [0.7 + rnd(5) * 0.02, 1]), half = 0.14;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = length(a, b), n = Math.max(1, Math.round(l * 3));
    // a board of the sheet (a quarter of a tile) to each stake, so that the dark seams fall between the points
    for (const s of [1, -1]) k.stuff('plank', face(i, s, 0, half + 0.03, 1, half), 0, n / 4, 0, Math.max(a.h, b.h), '#94683f', 0.66, 1);
    k.solid(lid(i, half), '#3a281d');
    for (let j = 0; j < n; j++) {
      const m = along(a, b, (j + 0.5) / n), w = Math.min(0.16, l / n / 2), tip = m.h + 0.4 + rnd(6) * 0.048;
      k.solid(south(m.x, m.z + half, [[-w, m.h], [w, m.h], [0, tip]]), '#cf9f68', 0.78 + rnd(4) * 0.09);
    }
  }
  ends(half + 0.03, half, (q, h) => k.stuff('plank', q, 0, 0.25, 0, h, '#94683f', 0.7, 1));
};

/** A wide, low rise of earth grown over: a broad skirt of bare soil, straw-pale grass above, dark tussocks on its crest. */
const bank: EdgeBuilder = (k, line, rnd) => {
  const { pts, face, lid, ends } = cut(line, 2.2, () => [0.42 + rnd(5) * 0.035, 0.88 + rnd(7) * 0.04]);
  let u = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = length(a, b);
    for (const s of [1, -1]) {
      k.stuff('turf', face(i, s, 0, 0.66, 0.4, 0.45), u, u + l, 0, 0.45, '#7a5434', 0.78, 1);
      k.stuff('turf', face(i, s, 0.4, 0.45, 1, 0.2), u, u + l, 0.45, 1, '#a3a75a', 0.85, 1);
    }
    k.stuff('turf', lid(i, 0.2), u, u + l, 1, 1.4, '#bcba6a');
    const m = along(a, b, 0.3 + rnd(5) * 0.1);
    k.stuff('crop', south(m.x, m.z, [[-0.4, m.h - 0.06], [0.4, m.h - 0.06], [0.4, m.h + 0.34], [-0.4, m.h + 0.34]]), u, u + 0.8, 0, 0.5, '#5f7d36', 0.9, 1.15);
    u += l;
  }
  ends(0.66, 0.2, (q, h) => k.stuff('turf', q, 0, 1.5, 0, h, '#7a5434', 0.85, 1));
};

/** Field stones laid dry: low and narrow, capped with loose ones stood on edge with gaps between, no two alike. */
const drystone: EdgeBuilder = (k, line, rnd) => {
  const { pts, face, lid, ends } = cut(line, 2.4, () => [0.42 + rnd(5) * 0.035, 0.85 + rnd(7) * 0.05]), { stone } = k.spec.look;
  let u = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = length(a, b), n = Math.max(1, Math.round(l / 0.6));
    for (const s of [1, -1]) k.stuff('rubble', face(i, s, 0, 0.32, 1, 0.2), u, u + l, 0, Math.max(a.h, b.h), stone, 0.62, 0.9);
    k.solid(lid(i, 0.2), stone, 0.36);
    for (let j = 0; j < n; j++) {
      const m = along(a, b, (j + 0.5) / n), w = (l / n) * (0.36 + rnd(4) * 0.035), y = m.h - 0.03, t = 0.16 + rnd(5) * 0.045;
      k.solid(south(m.x, m.z + 0.08, [[-w, y], [w, y], [w * (0.2 + rnd(4) * 0.2), y + t], [-w * (0.3 + rnd(4) * 0.2), y + 0.16 + rnd(5) * 0.04]]), stone, 0.66 + rnd(6) * 0.09);
    }
    u += l;
  }
  ends(0.32, 0.2, (q, h) => k.stuff('rubble', q, 0, 0.6, 0, h, stone, 0.7, 0.9));
};

export const SOFT: Partial<Record<Exclude<Edge, 'wall'>, EdgeBuilder>> = { hedge, stakes, bank, drystone };
