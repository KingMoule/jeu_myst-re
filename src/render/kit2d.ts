/**
 * A kit body laid flat, the way the classic view sees the world: a height of h tiles is h tiles up the picture, 16
 * pixels a tile. The same body and the same sheet as in 3D, so both views show the same house. A planned town is drawn
 * here as a set of such pictures, each with the line it is sorted at. No canvas in here: the classic view keeps each
 * picture on one (FlatTowns, once per town), and scripts/kitpreview.ts writes them to a file.
 */
import type { TownPlan } from '../data/towns/types';
import { VS } from './three/consts';
import { dressTown, staged, type TownBody } from './three/kit/dress';
import { NO_MARKS, type TownMarks } from './townmarks';
import { buildKit, edgeRun, type Kit } from './three/kit/kit';
import { LOOKS } from './three/kit/looks';
import { SH, sheetPixels, SW } from './three/kit/sheet';
import { KIT_DEFS } from './three/kit/types';

export interface Flat {
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** Picture pixel of the body's back left corner on the ground. */
  ox: number;
  oy: number;
}
/** What of a body is drawn. */
type Mesh = Pick<Kit, 'pos' | 'nor' | 'col' | 'uv'>;
const TS = 16;
const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/**
 * The pixels of the triangle `t` of a list of corners that faces the viewer, in the picture `f`: each with its depth and
 * its share of the three corners.
 */
function raster(pos: readonly number[], t: number, f: Flat, hit: (o: number, z: number, r: number, s: number, w: number) => void) {
  const o0 = t * 9;
  const ax = f.ox + pos[o0] * TS, ay = f.oy + (pos[o0 + 2] - pos[o0 + 1] / VS) * TS, az = f.oy / TS + pos[o0 + 2] + pos[o0 + 1] / VS;
  const bx = f.ox + pos[o0 + 3] * TS, by = f.oy + (pos[o0 + 5] - pos[o0 + 4] / VS) * TS, bz = f.oy / TS + pos[o0 + 5] + pos[o0 + 4] / VS;
  const cx = f.ox + pos[o0 + 6] * TS, cy = f.oy + (pos[o0 + 8] - pos[o0 + 7] / VS) * TS, cz = f.oy / TS + pos[o0 + 8] + pos[o0 + 7] / VS;
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (area >= -1e-6) return; // turned away, or seen edge on
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(f.w - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(f.h - 1, Math.ceil(Math.max(ay, by, cy)));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const X = x + 0.5, Y = y + 0.5, r = ((bx - X) * (cy - Y) - (cx - X) * (by - Y)) / area, s = ((cx - X) * (ay - Y) - (ax - X) * (cy - Y)) / area, w = 1 - r - s;
    if (r >= -1e-4 && s >= -1e-4 && w >= -1e-4) hit(y * f.w + x, r * az + s * bz + w * cz, r, s, w);
  }
}

/**
 * Draws a body into a picture `f`, its corner at (f.ox, f.oy). `depth`: one number a pixel, shared by bodies drawn into
 * the same picture. `from`, `to`: these of its triangles only.
 */
export function drawFlat(k: Mesh, f: Flat, depth: Float32Array, from = 0, to = k.pos.length / 9) {
  const px = sheetPixels(), { pos, nor, col, uv } = k;
  for (let t = from; t < Math.min(to, pos.length / 9); t++) {
    const n = t * 9, q = t * 6, light = 0.7 + 0.3 * Math.max(0, nor[n + 1]) + 0.16 * Math.max(0, nor[n + 2]) - 0.12 * nor[n];
    raster(pos, t, f, (o, z, r, s, w) => {
      if (z <= depth[o]) return;
      const tu = r * uv[q] + s * uv[q + 2] + w * uv[q + 4], tv = r * uv[q + 1] + s * uv[q + 3] + w * uv[q + 5];
      const sx = ((Math.floor(tu * SW + 1e-3) % SW) + SW) % SW, sy = Math.min(SH - 1, Math.floor((1 - tv) * SH + 1e-3)), m = (sy * SW + sx) * 4;
      if (px[m + 3] < 128) return;
      depth[o] = z;
      for (let i = 0; i < 3; i++) f.data[o * 4 + i] = px[m + i] * srgb(r * col[n + i] + s * col[n + 3 + i] + w * col[n + 6 + i]) * light;
      f.data[o * 4 + 3] = 255;
    });
  }
}
/** A picture and the depth of each of its pixels. */
type Drawn = [f: Flat, depth: Float32Array];
const blank = (w: number, h: number, ox: number, oy: number): Drawn => [{ data: new Uint8ClampedArray(w * h * 4), w, h, ox, oy }, new Float32Array(w * h).fill(-Infinity)];
const boxed = (k: Kit, w: number, h: number): Drawn => {
  const up = Math.ceil(k.top()) + 1, [x0, , x1] = cover2d(k.pos), side = Math.max(1, Math.ceil(-x0), Math.ceil(x1 - w)); // (a great crown reaches over more than a tile)
  return blank((w + 2 * side) * TS, (h + 2 + up) * TS, side * TS, (1 + up) * TS);
};
/** One building on a picture of its own, with room for its roof and what stands out over the street. */
export function flatKit(k: Kit, w: number, h: number): Flat {
  const [f, depth] = boxed(k, w, h);
  drawFlat(k, f, depth);
  return f;
}
/** The room that corners cover, in tiles: across, and up and down the picture. */
function cover2d(pos: readonly number[]): [x0: number, y0: number, x1: number, y1: number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 2] - pos[i + 1] / VS;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}
/** A picture cut to what the corners cover: for a turned body, a part of one and a length of wall, which keep to no footprint. */
function fitted(k: Mesh): Drawn {
  const [x0, y0, x1, y1] = cover2d(k.pos), ox = -Math.floor(x0 * TS), oy = -Math.floor(y0 * TS);
  return blank(Math.ceil(x1 * TS) + ox, Math.ceil(y1 * TS) + oy, ox, oy);
}
/** Triangles painted between two looks at the clock. */
const SLICE = 24;
/** Paints a body into its picture, a few triangles at a time. */
function* slowly(k: Mesh, d: Drawn): Generator<void, Drawn> {
  for (let t = 0; t < k.pos.length / 9; t += SLICE) { drawFlat(k, d[0], d[1], t, t + SLICE); yield; }
  return d;
}
/** Corners (or, about (0, 0), normals) turned by `rot` about (cx, cz), from south towards east, as kittown.ts turns them. */
function turned(v: readonly number[], rot: number, cx: number, cz: number): number[] {
  const c = Math.cos(rot), s = Math.sin(rot), out: number[] = [];
  for (let i = 0; i < v.length; i += 3) { const a = v[i] - cx, b = v[i + 2] - cz; out.push(cx + a * c + b * s, v[i + 1], cz - a * s + b * c); }
  return out;
}

/** One picture of a planned town. Places are tiles from the hub's middle, as the plan's. */
export interface TownPiece {
  /** The body of kit/dress.ts it shows (of an open gate, `:post0`, `:leaf0` and so on); 'wall' for a length of the edge. */
  id: string;
  /** Its own number in the town: the same however the town was drawn up, and the order among equal bases. */
  key: number;
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** The picture's top left corner. */
  x: number;
  y: number;
  /** The y of its base: what it is sorted by among the things that stand. */
  base: number;
  /** Its lit windows, on a picture of the same size; null when none shows. */
  glass: Uint8ClampedArray | null;
  /** The soft lights of the evening, where they show on screen: round a window, or (`pool`) on a doorstep. */
  glows: { x: number; y: number; pool: boolean }[];
  /** The tile whose share of the evening it follows (towncraft.ts shopLight). */
  at: readonly [number, number];
}

const piece = (id: string, key: number, f: Flat, x: number, y: number, base: number): TownPiece => ({ id, key, data: f.data, w: f.w, h: f.h, x: x - f.ox / TS, y: y - f.oy / TS, base, glass: null, glows: [], at: [x, y] });

/** The lit panes of a body that nothing of its own stands before: warm, a paler heart in each. */
function glaze(panes: readonly number[], [f, depth]: Drawn): Uint8ClampedArray | null {
  const lit = new Uint8Array(f.w * f.h);
  for (let t = 0; t < panes.length / 9; t++) raster(panes, t, f, (o, z) => { if (z >= depth[o] - 0.002) lit[o] = 1; });
  if (!lit.includes(1)) return null;
  const out = new Uint8ClampedArray(f.w * f.h * 4);
  for (let o = 0; o < lit.length; o++) {
    if (!lit[o]) continue;
    const heart = lit[o - 1] && lit[o + 1] && lit[o - f.w] && lit[o + f.w];
    out.set(heart ? [255, 240, 184, 255] : [255, 196, 99, 255], o * 4);
  }
  return out;
}

/** A window wholly out of sight casts no light either, and a picture with none left has no glass. */
function dim(p: TownPiece) {
  const px = Math.round(p.x * TS), py = Math.round(p.y * TS);
  p.glows = p.glows.filter((l) => {
    if (l.pool) return true;
    const cx = Math.floor(l.x * TS) - px, cy = Math.floor(l.y * TS) - py;
    for (let y = Math.max(0, cy - 6); y <= Math.min(p.h - 1, cy + 6); y++) for (let x = Math.max(0, cx - 6); x <= Math.min(p.w - 1, cx + 6); x++) if (p.glass && p.glass[(y * p.w + x) * 4 + 3]) return true;
    return false;
  });
  if (p.glass && !p.glass.some((v, o) => o % 4 === 3 && v > 0)) p.glass = null;
}

/** Gives a picture its evening: the panes over its own depth, and the halos round them. */
function light(p: TownPiece, d: Drawn, panes: readonly number[], halos: readonly number[], x: number, y: number) {
  p.glass = glaze(panes, d);
  // a halo is a quad of two triangles: its first and third corners are opposite; lying flat, it is a doorstep's
  for (let i = 0; i < halos.length; i += 18) {
    const y0 = halos[i + 1], y1 = halos[i + 7];
    p.glows.push({ x: x + (halos[i] + halos[i + 6]) / 2, y: y + (halos[i + 2] + halos[i + 8]) / 2 - (y0 + y1) / 2 / VS, pool: y0 === y1 });
  }
  dim(p);
}

/**
 * A length of wall, cut into the rows of tiles it stands on: one picture for the whole of it would hide whoever walks
 * north of its southern end. It is drawn whole first, so that nothing of it shows through itself.
 */
function* rows(id: string, key: number, k: Mesh, x: number, y: number): Generator<void, TownPiece[]> {
  if (!k.pos.length) return [];
  const [f, depth] = yield* slowly(k, fitted(k)), found = new Map<number, { x0: number; y0: number; x1: number; y1: number; base: number; at: number[] }>();
  for (let py = 0; py < f.h; py++) for (let px = 0; px < f.w; px++) {
    const o = py * f.w + px;
    if (!f.data[o * 4 + 3]) continue;
    // where on the ground the pixel stands: its depth is the ground's y plus its height, its place the y less it
    const ground = (depth[o] + (py + 0.5) / TS) / 2 - f.oy / TS, row = Math.floor(ground);
    let r = found.get(row);
    if (!r) found.set(row, (r = { x0: px, y0: py, x1: px, y1: py, base: ground, at: [] }));
    r.x0 = Math.min(r.x0, px); r.x1 = Math.max(r.x1, px); r.y1 = py; r.base = Math.max(r.base, ground); r.at.push(o);
  }
  return [...found.values()].map((r, i) => {
    const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1, data = new Uint8ClampedArray(w * h * 4);
    for (const o of r.at) data.set(f.data.subarray(o * 4, o * 4 + 4), ((Math.floor(o / f.w) - r.y0) * w + (o % f.w) - r.x0) * 4);
    return piece(id, key + i, { data, w, h, ox: f.ox - r.x0, oy: f.oy - r.y0 }, x, y, y + r.base);
  });
}

/**
 * An open gate's triangles by what they belong to: each post (with its lamp or board) and each folded leaf, one picture
 * apiece, so that whoever walks between them is sorted between them. A leaf is what stands behind the posts (props/
 * gate.ts opens it inwards past the wall's side of them); a small one is no higher than itself.
 */
function gateParts(b: TownBody, k: Mesh): [name: string, part: Mesh][] {
  const great = !!b.spec.opt?.leaves, turn = b.spec.turn ?? 0, long = turn % 2 ? b.h : b.w, deep = turn % 2 ? b.w : b.h;
  const parts = ['post0', 'leaf0', 'post1', 'leaf1'].map((name): [string, { pos: number[]; nor: number[]; col: number[]; uv: number[] }] => [name, { pos: [], nor: [], col: [], uv: [] }]);
  for (let t = 0; t < k.pos.length / 9; t++) {
    let along = 0, leaf = true;
    for (let i = t * 9; i < t * 9 + 9; i += 3) {
      // the body's corner back in the gate's own frame (kit.ts `Kit.p`): u along the wall, v across it
      const x = k.pos[i], z = k.pos[i + 2], u = turn === 1 ? long - z : turn === 2 ? long - x : turn === 3 ? z : x, v = turn === 1 ? x : turn === 2 ? deep - z : turn === 3 ? deep - x : z;
      along += u / 3;
      if (v > deep / 2 - 0.338 || (!great && k.pos[i + 1] / VS > 1.17)) leaf = false;
    }
    const to = parts[(along < long / 2 ? 0 : 2) + (leaf ? 1 : 0)][1];
    for (let i = t * 9; i < t * 9 + 9; i++) { to.pos.push(k.pos[i]); to.nor.push(k.nor[i]); to.col.push(k.col[i]); }
    for (let i = t * 6; i < t * 6 + 6; i++) to.uv.push(k.uv[i]);
  }
  return parts;
}

/** A body's pictures: one, but for a gate. */
function* bodyWork(b: TownBody, key: number): Generator<void, TownPiece[]> {
  const k = buildKit(b.spec, b.w, b.h), rot = b.rot ?? 0, cx = b.w / 2, cz = b.h / 2, gate = b.spec.type === 'gateposts';
  const turn = (m: Mesh): Mesh => (rot ? { pos: turned(m.pos, rot, cx, cz), nor: turned(m.nor, rot, 0, 0), col: m.col, uv: m.uv } : m);
  const panes = rot ? turned(k.panes, rot, cx, cz) : k.panes, halos = rot ? turned(k.halos, rot, cx, cz) : k.halos;
  yield;
  // a walled-up gate is a length of wall like any other
  if (gate && b.spec.opt?.mark === 'shut') return yield* rows(b.id, key, turn(k), b.x, b.y);
  if (!gate) {
    const m = turn(k), d = yield* slowly(m, rot ? fitted(m) : boxed(k, b.w, b.h)), p = piece(b.id, key, d[0], b.x, b.y, b.y + b.h);
    light(p, d, panes, halos, b.x, b.y);
    return [p];
  }
  const out: TownPiece[] = [], parts = gateParts(b, k);
  // each light goes to the post on its side of the way
  const side = (v: readonly number[], size: number, post: Mesh, other: Mesh) => {
    const near = (m: Mesh, x: number, z: number) => { const [x0, , x1] = cover2d(m.pos), zs = m.pos.filter((_, i) => i % 3 === 2); return Math.hypot(x - (x0 + x1) / 2, z - (Math.min(...zs) + Math.max(...zs)) / 2); };
    const mine: number[] = [];
    for (let i = 0; i < v.length; i += size) if (near(post, v[i], v[i + 2]) < near(other, v[i], v[i + 2])) for (let j = i; j < i + size; j++) mine.push(v[j]);
    return mine;
  };
  const posts = [turn(parts[0][1]), turn(parts[2][1])];
  for (const [i, [name, part]] of parts.entries()) {
    if (!part.pos.length) continue;
    const m = turn(part), d = yield* slowly(m, fitted(m));
    // its base: the nearest ground any of it stands on
    let front = -Infinity;
    for (let j = 2; j < m.pos.length; j += 3) front = Math.max(front, m.pos[j]);
    const p = piece(`${b.id}:${name}`, key + i, d[0], b.x, b.y, b.y + front);
    if (i % 2 === 0) light(p, d, side(panes, 18, posts[i / 2], posts[1 - i / 2]), side(halos, 18, posts[i / 2], posts[1 - i / 2]), b.x, b.y);
    out.push(p);
  }
  return out;
}

/** Takes from a picture's lights what one drawn after it covers: they are painted over everything. True if its glass changed. */
function cover(p: TownPiece, q: TownPiece): boolean {
  if (!p.glass && !p.glows.length) return false;
  const left = Math.round(q.x * TS), top = Math.round(q.y * TS), dx = left - Math.round(p.x * TS), dy = top - Math.round(p.y * TS);
  if (dx >= p.w || dy >= p.h || dx + q.w <= 0 || dy + q.h <= 0) return false;
  const solid = (X: number, Y: number) => X >= 0 && Y >= 0 && X < q.w && Y < q.h && q.data[(Y * q.w + X) * 4 + 3] > 0;
  let hit = false;
  if (p.glass) for (let y = Math.max(0, dy); y < Math.min(p.h, dy + q.h); y++) for (let x = Math.max(0, dx); x < Math.min(p.w, dx + q.w); x++) {
    const a = (y * p.w + x) * 4 + 3;
    if (p.glass[a] && solid(x - dx, y - dy)) (p.glass[a] = 0), (hit = true);
  }
  const before = p.glows.length;
  p.glows = p.glows.filter((l) => !solid(Math.floor(l.x * TS) - left, Math.floor(l.y * TS) - top));
  if (hit || p.glows.length !== before) dim(p);
  return hit;
}

/** A town's picture on the view's own surfaces: `pic` the thing itself, `lit` its windows after dusk (FlatTowns.lit). */
export interface TownPicture<C> extends TownPiece {
  pic: C;
  lit: C | null;
}
/** What of a town is still to be drawn up: its pictures cover (x0, y0)-(x1, y1) at the most. */
interface Job {
  /** Its pictures' keys start here (`TownPiece.key`), and the body of a mark it draws. */
  key: number;
  body?: TownBody;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  work: Generator<void, TownPiece[]>;
  started: boolean;
}
/** Tiles a building may reach up the picture, and tiles a side of the squares the wall is drawn up by. */
const TALL = 7, CELL = 12;

/** A town's jobs: its bodies, and its wall cut into squares so that no one of them is long. */
function* survey(plan: TownPlan, marks: TownMarks): Generator<void, Job[]> {
  const { bodies, edges } = dressTown(plan), jobs: Job[] = [];
  yield;
  sheetPixels();
  yield;
  const job = (x0: number, y0: number, x1: number, y1: number, work: Job['work'], body?: TownBody) => jobs.push({ x0, y0, x1, y1, work, started: false, key: jobs.length * 1000, body });
  for (const b of bodies) {
    // (as in kittown.ts: a prop whose ticket is still open leaves its place empty)
    if (!b.house && !KIT_DEFS[b.spec.type]?.build) continue;
    // (a gate is turned, and its leaves reach past its ends)
    const out = b.spec.type === 'gateposts' ? Math.max(b.w, b.h) / 2 + 2 : 1;
    job(b.x - out, b.y - out - TALL, b.x + b.w + out, b.y + b.h + out, bodyWork(staged(b, marks), jobs.length * 1000), b.mark ? b : undefined);
  }
  for (const [i, e] of edges.entries()) {
    const k = edgeRun(e.line, e.edge, LOOKS.wall, 5 + i), cells = new Map<string, { pos: number[]; nor: number[]; col: number[]; uv: number[] }>();
    for (let t = 0; t < k.pos.length / 9; t++) {
      const n = t * 9, key = `${Math.floor((k.pos[n] + k.pos[n + 3] + k.pos[n + 6]) / 3 / CELL)},${Math.floor((k.pos[n + 2] + k.pos[n + 5] + k.pos[n + 8]) / 3 / CELL)}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { pos: [], nor: [], col: [], uv: [] }));
      for (let j = n; j < n + 9; j++) { c.pos.push(k.pos[j]); c.nor.push(k.nor[j]); c.col.push(k.col[j]); }
      for (let j = t * 6; j < t * 6 + 6; j++) c.uv.push(k.uv[j]);
    }
    for (const c of cells.values()) job(...cover2d(c.pos), rows('wall', jobs.length * 1000, c, 0, 0));
  }
  return jobs;
}

interface Raising<C> {
  /** What is drawn up, from the farthest base to the nearest. */
  list: TownPicture<C>[];
  survey: Generator<void, Job[]>;
  /** Null until the survey is done. */
  jobs: Job[] | null;
  /** The stages it is drawn at, and the jobs that show one, to be done again when it changes. */
  marks: TownMarks;
  marked: Job[];
}

/**
 * The pictures of each town, drawn up a few milliseconds a frame while it is still far off and kept. What is in view and
 * not yet there (arriving in the middle of a town) is drawn up at once.
 */
export class FlatTowns<C> {
  private readonly made = new Map<TownPlan, Raising<C>>();
  private readonly none: TownPicture<C>[] = [];
  constructor(private readonly surface: (rgba: Uint8ClampedArray, w: number, h: number) => C) {}

  /** What of a town is drawn up so far, in the order to draw it. */
  of(plan: TownPlan): readonly TownPicture<C>[] {
    return this.made.get(plan)?.list ?? this.none;
  }
  /** A picture's lit windows on their surface, made the first evening they are asked for. */
  lit(p: TownPicture<C>): C | null {
    return p.glass && (p.lit ??= this.surface(p.glass, p.w, p.h));
  }

  /**
   * All that the view (x0, y0)-(x1, y1), in the plan's tiles, needs; then what is nearest to its middle, for as long as
   * `ms` allows (at least one slice of work). True once the whole town is there.
   */
  step(plan: TownPlan, x0: number, y0: number, x1: number, y1: number, ms: number, marks: TownMarks = NO_MARKS): boolean {
    let r = this.made.get(plan);
    if (!r) this.made.set(plan, (r = { list: [], survey: survey(plan, marks), jobs: null, marks, marked: [] }));
    if (r.marks !== marks && r.jobs) this.again(r, marks);
    if (r.jobs && !r.jobs.length) return true;
    const t0 = performance.now(), [ox, oy] = plan.origin, here = x1 > ox && x0 < ox + plan.rows[0].length && y1 > oy && y0 < oy + plan.rows.length;
    let worked = false;
    while (!r.jobs) {
      if (worked && !here && performance.now() - t0 >= ms) return false;
      const n = r.survey.next();
      if (n.done) (r.jobs = n.value), (r.marked = n.value.filter((j) => j.body));
      worked = true;
    }
    const jobs = r.jobs;
    for (let i = jobs.length - 1; i >= 0; i--) {
      const j = jobs[i];
      if (j.x1 <= x0 || j.x0 >= x1 || j.y1 <= y0 || j.y0 >= y1) continue;
      while (!this.slice(r, i));
      worked = true;
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    while (jobs.length && (!worked || performance.now() - t0 < ms)) {
      // the one under way, else the nearest
      let next = 0, near = Infinity;
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i], d = j.started ? -1 : Math.hypot(Math.max(j.x0 - cx, 0, cx - j.x1), Math.max(j.y0 - cy, 0, cy - j.y1));
        if (d < near) (near = d), (next = i);
      }
      this.slice(r, next);
      worked = true;
    }
    return !jobs.length;
  }

  /** A mark's stage changed: the pictures that show it go, and are drawn up again before the next frame needs them. */
  private again(r: Raising<C>, marks: TownMarks) {
    const was = r.marks;
    r.marks = marks;
    for (const m of r.marked) {
      const id = m.body!.mark!;
      if (marks[id] === was[id]) continue;
      r.list = r.list.filter((p) => Math.floor(p.key / 1000) !== m.key / 1000);
      r.jobs = r.jobs!.filter((j) => j.key !== m.key);
      r.jobs.push({ ...m, work: bodyWork(staged(m.body!, marks), m.key), started: false });
    }
  }

  /** One slice of a job; true when that was its last, its pictures then in their places. */
  private slice(r: Raising<C>, i: number): boolean {
    const j = r.jobs![i];
    j.started = true;
    const n = j.work.next();
    if (!n.done) return false;
    r.jobs!.splice(i, 1);
    for (const made of n.value) {
      const p: TownPicture<C> = Object.assign(made, { pic: this.surface(made.data, made.w, made.h), lit: null });
      let at = 0;
      for (const q of r.list) {
        if (q.base < p.base || (q.base === p.base && q.key < p.key)) { at++; if (cover(q, p)) q.lit = null; }
        else cover(p, q);
      }
      r.list.splice(at, 0, p);
    }
    return true;
  }
}

/** Every picture of a planned town at once, from the farthest base to the nearest: the same bodies and wall as the 3D view's. */
export function flatTown(plan: TownPlan): readonly TownPiece[] {
  const towns = new FlatTowns(() => null);
  towns.step(plan, -Infinity, -Infinity, Infinity, Infinity, 0);
  return towns.of(plan);
}
