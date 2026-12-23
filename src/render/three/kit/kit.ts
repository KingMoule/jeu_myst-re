/**
 * The town kit: buildings, yards and town edges put together from a handful of parts that all wear one picture
 * (sheet.ts), so a whole town is one draw call and a house costs vertices only. No WebGL and no canvas in here: a body
 * is plain numbers (`buildKit`, `hides`, `edgeRun`), and material.ts makes a mesh of it.
 *
 * A body is written in its own frame, W x D tiles: x to the right along the front, z towards the front (z = D is the
 * street side), y up in screen tiles. The camera looks north and 50 degrees down, so a point `y` high and `z` from the
 * back wall hides the ground up to `y - z` tiles behind the building: `hides` measures it, and the plan relies on it.
 */
import * as THREE from 'three';
import { RNG } from '../../../core/rng';
import { VS } from '../consts';
import { CELL, SH, SW, type Band, type CellName } from './sheet';
import { EDGES } from './edges';
import { KIT_DEFS } from './types';

export type Stuff = 'plaster' | 'plank' | 'log' | 'rubble' | 'brindle' | 'ashlar' | 'brick';
export type RoofStuff = 'shingle' | 'slate' | 'pantile' | 'thatch' | 'turf' | 'limewash' | 'plank';
export type Storeys = 1 | 1.5 | 2 | 3;
/** How a land or a trade dresses its houses: ground floor, upper floor, roof (each a stuff and a tint), timber, stone. */
export interface KitLook {
  low: Stuff; lowC: string; up: Stuff; upC: string; roof: RoofStuff; roofC: string; beam: string; stone: string;
  /** How steep the roofs are: 0.55 (dry, windy) to 1.3 (snow). */
  pitch: number;
  /** Stilts: how high the floor stands over the ground, in tiles. */
  lift?: number;
}
/** `awning`, `counter` and `sign` are for services: on a home they are left out (ruling A6). */
export type Add = 'awning' | 'counter' | 'sign' | 'lantern' | 'hoist' | 'glass' | 'hood' | 'bench' | 'planter' | 'ivy' | 'stores';
/** Buildings, then the things that stand between them. Append only: the plan names them. */
export type KitType =
  | 'cottage' | 'row' | 'house' | 'hall' | 'inn' | 'market' | 'forge' | 'shed' | 'barn' | 'loft' | 'gatehouse' | 'tower'
  | 'yard' | 'garden' | 'washing'
  // props, by the names the town plans use (`Prop.kind`)
  | 'well' | 'axle' | 'stone' | 'fingerpost' | 'seat' | 'board' | 'stall' | 'cart' | 'trough' | 'pen' | 'gateposts'
  | 'bell' | 'lumber' | 'stones' | 'vats' | 'oak';
export interface KitSpec {
  type: KitType;
  look: KitLook;
  seed: number;
  /** Quarter turns of the whole building: its front faces south (0), east, north or west. */
  turn?: 0 | 1 | 2 | 3;
  /** A place where the player does something. Only these get a counter, an awning and a hanging sign. */
  service?: boolean;
  /** The Kiln: a forge whose fire is the player's own (forge.ts). */
  kiln?: boolean;
  opt?: { storeys?: Storeys; door?: 'left' | 'right'; add?: readonly Add[]; /** The hanging sign's mark. */ mark?: string;
    /** An open gate's great leaves: how far each (at x = 0, at x = W) has swung out from across the way, in degrees. Left out: small ones, folded back along the wall. */
    leaves?: readonly [number, number];
    /** Which of the great leaves has lost its upper hinge and hangs, propped by a beam. Left out: both hang true. */
    sag?: 0 | 1;
    /** An oak old enough to be the town's tree: half as big again. */
    great?: boolean;
    /** How far the town has mended it (a mark, townmarks.ts): 0 broken, 1 worn, 2 sound. Left out: as a town without residents shows it. */
    stage?: 0 | 1 | 2 };
}
/** Draws from the building's own seed: a whole number from 0 to n - 1. */
export type Rnd = (n: number) => number;
export type KitBuilder = (k: Kit, W: number, D: number, rnd: Rnd, spec: KitSpec) => void;
/** A type, with what it promises: tests/kit.test.ts holds every built type to it. */
export interface KitDef {
  /** Left out until its ticket is done: the kit then builds a plain `house`. */
  build?: KitBuilder;
  /** The most vertices it may have, glow apart, at any of its `sizes`. */
  max: number;
  /** Footprints it is made for. */
  sizes: readonly (readonly [w: number, d: number])[];
  /** The most ground it may hide behind it, by storeys (tiles). A type without storeys has the one entry, 1. */
  hides: Partial<Record<Storeys, number>>;
}
type V3 = [number, number, number];
export type Side = 'S' | 'E' | 'N' | 'W';
export interface RoofOpts {
  /** How far the ridge stops short of that end (a hip); 0, a gable. */
  hipL?: number; hipR?: number;
  /** Where the ridge runs across the depth: 0 at the back, 1 at the front. */
  ridge?: number;
  /** Height of the back eave, when it comes down lower than the front one. */
  back?: number;
  over?: number;
  /** What the gables wear. */
  gable?: Stuff; gableC?: string;
  board?: string;
  /** Width of the boards along the gables. */
  boardW?: number;
  /** How much the ridge has sunk in the middle. Old roofs do. */
  sag?: number;
  /** Mended places on the front slope. */
  mend?: boolean;
}

const col = new THREE.Color();
const tints = new Map<string, V3>();
const rgb = (c: string): V3 => { let t = tints.get(c); if (!t) { col.set(c); tints.set(c, (t = [col.r, col.g, col.b])); } return t; };
/** A roof's tint, a third of the way to grey: the view's own grading makes large flat colours shout. */
const calm = (c: string): V3 => { const [r, g, b] = rgb(c), l = r * 0.3 + g * 0.59 + b * 0.11; return [r + (l - r) / 3, g + (l - g) / 3, b + (l - b) / 3]; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const scale = (c: V3, s: number): V3 => [c[0] * s, c[1] * s, c[2] * s];
const ONE: V3 = [1, 1, 1];
/** Shutters take a sixteenth of these cells on each side: the lit panes lie between them. */
const SHUT = new Set<CellName>(['winR', 'winG', 'winO']);

/** One body being built: the parts write into it. Positions are world units (y already stretched), corner at (0, 0). */
export class Kit {
  /** Triangles: position, normal and tint (3 numbers each), place on the sheet (2). */
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  /** Lit window panes, and the soft light round them and on doorsteps: drawn at night only. */
  readonly panes: number[] = [];
  readonly halos: number[] = [];
  readonly haloUv: number[] = [];
  /** Where the smoke rises from (world units), if anybody cooks here. */
  smoke: V3 | null = null;
  /** Height added to everything (stilts). */
  lift = 0;
  private frames: { ox: number; oz: number; t: number; W: number; D: number }[] = [];
  constructor(readonly spec: Pick<KitSpec, 'look' | 'seed' | 'service'>) {}

  // --- frames and faces ----------------------------------------------------------------------------------------------

  /** Work in a frame laid on the rectangle (x, z, w, d) of the current one, turned `t` quarter turns: 1 lays a roof's ridge along the depth. */
  at(x: number, z: number, w: number, d: number, t: number, f: (W: number, D: number) => void) {
    const fr = { ox: x, oz: z, t: ((t % 4) + 4) % 4, W: t & 1 ? d : w, D: t & 1 ? w : d };
    this.frames.push(fr);
    f(fr.W, fr.D);
    this.frames.pop();
  }
  /** A point of the current frame, in the body's own space. */
  p(x: number, y: number, z: number): V3 {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const { ox, oz, t, W, D } = this.frames[i], a = x, b = z;
      if (t === 1) (x = b), (z = W - a);
      else if (t === 2) (x = W - a), (z = D - b);
      else if (t === 3) (x = D - b), (z = a);
      x += ox;
      z += oz;
    }
    return [x, (y + this.lift) * VS, z];
  }
  /** A triangle, or a quad given bottom-left, bottom-right, top-right, top-left as seen from outside. */
  raw(v: V3[], uv: number[][], c: V3[]) {
    const [a, b, d] = v;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
    for (const i of v.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      this.pos.push(v[i][0], v[i][1], v[i][2]);
      this.nor.push(nx / l, ny / l, nz / l);
      this.col.push(c[i][0], c[i][1], c[i][2]);
      this.uv.push(uv[i][0], uv[i][1]);
    }
  }
  /** Place on the sheet of a band, `u` along it and `v` up from its foot, in tiles. */
  private band(m: Band, u: number, v: number): [number, number] {
    const c = CELL[m];
    return [(u * 16) / SW, 1 - (c.y + c.h - Math.max(0, Math.min(c.h, v * 16))) / SH];
  }
  /** A quad of wall or roof stuff: `u0`..`u1` along the band, `v0`..`v1` up it; tint brightness `lo` at the foot, `hi` at the top. */
  stuff(m: Band, v: V3[], u0: number, u1: number, v0: number, v1: number, tint: string, lo = 1, hi = 1) {
    const c = rgb(tint), a = scale(c, lo), b = scale(c, hi);
    this.raw(v, [this.band(m, u0, v0), this.band(m, u1, v0), this.band(m, u1, v1), this.band(m, u0, v1)], [a, a, b, b]);
  }
  tri(m: Band, v: V3[], at: [number, number][], tint: V3) {
    this.raw(v, at.map(([u, w]) => this.band(m, u, w)), [tint, tint, tint]);
  }
  /** A flat face of one colour. */
  solid(v: V3[], c: string | V3, s = 1) {
    const w = CELL.white, at = [(w.x + 2) / SW, 1 - (w.y + 2) / SH], t = scale(typeof c === 'string' ? rgb(c) : c, s);
    this.raw(v, v.map(() => at), v.map(() => t));
  }
  /** A whole cell on a quad. */
  face(cell: CellName, v: V3[], tint = ONE) {
    const c = CELL[cell], l = c.x / SW, r = (c.x + c.w) / SW, b = 1 - (c.y + c.h) / SH, t = 1 - c.y / SH;
    this.raw(v, [[l, b], [r, b], [r, t], [l, t]], [tint, tint, tint, tint]);
  }

  // --- solids --------------------------------------------------------------------------------------------------------

  /** A plain box, without its underside: 30 vertices. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string) {
    const P = (x: number, y: number, z: number) => this.p(x, y, z);
    this.solid([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], c);
    this.solid([P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1)], c);
    this.solid([P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0)], c);
    this.solid([P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)], c);
    this.solid([P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], c);
  }
  /** A box wearing a cell on its four sides, with a plain lid: barrels, crates, a stack of logs. 30 vertices. */
  skinBox(cell: CellName, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, lid: string) {
    const P = (x: number, y: number, z: number) => this.p(x, y, z), side = scale(ONE, 0.85);
    this.face(cell, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]);
    this.face(cell, [P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1)], side);
    this.face(cell, [P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0)], side);
    this.face(cell, [P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)], side);
    this.solid([P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], lid);
  }
  post(x: number, z: number, y: number, c: string, w = 0.08) {
    this.box(x - w, 0, z - w, x + w, y, z + w, c);
  }
  /** A flat board between two points of the front's plane: 6 vertices. */
  beam(a: V3, b: V3, t: number, c: string) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * t, ny = (dx / l) * t;
    this.solid([this.p(a[0] - nx, a[1] - ny, a[2]), this.p(b[0] - nx, b[1] - ny, b[2]), this.p(b[0] + nx, b[1] + ny, b[2]), this.p(a[0] + nx, a[1] + ny, a[2])], c);
  }

  // --- walls ---------------------------------------------------------------------------------------------------------

  /** Four walls of one storey (2 tiles high at most: a band's height), darker at the foot by `foot`. `skip`: sides left out. */
  walls(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, m: Stuff, c: string, foot = 1, skip = '') {
    const u = this.spec.seed % 4;
    const f = (s: Side, ax: number, az: number, bx: number, bz: number, l: number) => {
      if (!skip.includes(s)) this.stuff(m, [this.p(ax, y0, az), this.p(bx, y0, bz), this.p(bx, y1, bz), this.p(ax, y1, az)], u, u + l, 0, y1 - y0, c, foot, 1);
    };
    f('S', x0, z1, x1, z1, x1 - x0);
    f('E', x1, z1, x1, z0, z1 - z0);
    f('N', x1, z0, x0, z0, x1 - x0);
    f('W', x0, z0, x0, z1, z1 - z0);
  }
  /** Walls of any height, in lengths of 2 tiles. */
  pile(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, m: Stuff, c: string) {
    for (let y = y0; y < y1 - 0.01; y += 2) this.walls(x0, z0, x1, z1, y, Math.min(y1, y + 2), m, c);
  }
  /** The stone foot a house stands on. */
  plinth(x0: number, z0: number, x1: number, z1: number, h: number, c: string, out = 0.05) {
    this.walls(x0 - out, z0 - out, x1 + out, z1 + out, 0, h, 'rubble', c, 0.8);
    const P = (x: number, z: number) => this.p(x, h, z);
    this.solid([P(x0 - out, z1 + out), P(x1 + out, z1 + out), P(x1 + out, z0 - out), P(x0 - out, z0 - out)], c, 0.95);
  }
  /** Timber framing laid over a storey: sill, head, a post every 1.5 tiles, a brace at each end. */
  frame(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, c: string, sides: readonly Side[] = ['S', 'E', 'W']) {
    const e = 0.012, t = 0.055;
    for (const s of sides) {
      const l = s === 'S' || s === 'N' ? x1 - x0 : z1 - z0;
      const P = (u: number, y: number) => (s === 'S' ? this.p(x0 + u, y, z1 + e) : s === 'E' ? this.p(x1 + e, y, z1 - u) : s === 'W' ? this.p(x0 - e, y, z0 + u) : this.p(x1 - u, y, z0 - e));
      const bar = (u0: number, v0: number, u1: number, v1: number) => this.solid([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], c);
      const n = Math.max(2, Math.round(l / 1.5));
      bar(0, y0, l, y0 + 0.09);
      bar(0, y1 - 0.09, l, y1);
      for (let i = 0; i <= n; i++) { const u = Math.min(l - t, Math.max(t, (i * l) / n)); bar(u - t, y0, u + t, y1); }
      if (s !== 'S') continue;
      const a = l / n - t, lo = y0 + 0.09, hi = y1 - 0.09;
      this.solid([P(t, lo), P(t + 0.075, lo), P(a, hi), P(a - 0.075, hi)], c);
      this.solid([P(l - t - 0.075, lo), P(l - t, lo), P(l - a + 0.075, hi), P(l - a, hi)], c);
    }
  }
  /** A door or a window on a wall of the box (x0, z0, x1, z1): its middle `u` along the wall from its left end, its foot at `y`. `lit`: it glows at night. */
  open(cell: CellName, side: Side, x0: number, z0: number, x1: number, z1: number, u: number, y: number, lit = false, k = 1) {
    const c = CELL[cell], w = (c.w / 16) * k, h = (c.h / 16) * k, a = -w / 2, b = w / 2;
    const P = (d: number, yy: number, o = 0.026): V3 => (side === 'S' ? this.p(x0 + u + d, yy, z1 + o) : side === 'E' ? this.p(x1 + o, yy, z1 - u - d) : side === 'W' ? this.p(x0 - o, yy, z0 + u + d) : this.p(x1 - u - d, yy, z0 - o));
    this.face(cell, [P(a, y), P(b, y), P(b, y + h), P(a, y + h)]);
    if (!lit) return;
    const s = (SHUT.has(cell) ? 5 : 1) / 16, g0 = a + s * k, g1 = b - s * k, mid = (g0 + g1) / 2, y0 = y + 2 / 16, y1 = y + h - 1 / 16, ym = (y0 + y1) / 2;
    for (const [p, q] of [[g0, mid - 0.03], [mid + 0.03, g1]]) for (const [r, t] of [[y0, ym - 0.03], [ym + 0.03, y1]]) {
      const v = [P(p, r, 0.032), P(q, r, 0.032), P(q, t, 0.032), P(p, t, 0.032)];
      for (const i of [0, 1, 2, 0, 2, 3]) this.panes.push(...v[i]);
    }
    this.halo([P(-w * 0.9, y - h * 0.7, 0.046), P(w * 0.9, y - h * 0.7, 0.046), P(w * 0.9, y + h * 1.7, 0.046), P(-w * 0.9, y + h * 1.7, 0.046)]);
  }
  halo(q: V3[]) {
    const at = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.halos.push(...q[i]); this.haloUv.push(...at[i]); }
  }
  /** The pool of light on a doorstep. */
  pool(x: number, z: number, r = 1) {
    this.halo([this.p(x - r, 0.02, z + r * 1.2), this.p(x + r, 0.02, z + r * 1.2), this.p(x + r, 0.02, z - r * 1.2), this.p(x - r, 0.02, z - r * 1.2)]);
  }

  // --- roofs ---------------------------------------------------------------------------------------------------------

  /** A pitched roof over (x0..x1, z0..z1), its ridge along x. `rise`: from the front eave up to the ridge. */
  roof(x0: number, z0: number, x1: number, z1: number, eave: number, rise: number, m: RoofStuff, c: string, o: RoofOpts = {}) {
    const ov = o.over ?? 0.2, zm = lerp(z0, z1, o.ridge ?? 0.5), top = eave + rise, bk = o.back ?? eave, sag = o.sag ?? 0;
    const zf = z1 + ov, zb = z0 - ov, xl = x0 - ov, xr = x1 + ov, rl = o.hipL ? x0 + o.hipL : xl, rr = o.hipR ? x1 - o.hipR : xr;
    const ef = eave - (rise * ov) / Math.max(0.5, z1 - zm), eb = bk - ((top - bk) * ov) / Math.max(0.5, zm - z0);
    const tint = calm(c), n = sag && xr - xl > 3 ? 3 : 1, L = xr - xl;
    const sunk = (t: number) => { const i = Math.min(n - 1, Math.floor(t * n)), s = (j: number) => top - sag * 4 * (j / n) * (1 - j / n); return lerp(s(i), s(i + 1), t * n - i); };
    // a point of a slope: `t` along it, `v` from the eave (0) to the ridge (1)
    const S = (front: boolean, t: number, v: number, up = 0): V3 => this.p(lerp(lerp(xl, xr, t), lerp(rl, rr, t), v), lerp(front ? ef : eb, sunk(t), v) + up, lerp(front ? zf : zb, zm, v));
    const slope = (front: boolean, t0: number, t1: number, v0: number, v1: number, len: number, shade: (v: number) => number, up = 0) => {
      const U = (t: number, v: number) => lerp(L * t, lerp(rl, rr, t) - xl, v), q: [number, number][] = front ? [[t0, v0], [t1, v0], [t1, v1], [t0, v1]] : [[t1, v0], [t0, v0], [t0, v1], [t1, v1]];
      this.raw(q.map(([t, v]) => S(front, t, v, up)), q.map(([t, v]) => this.band(m, U(t, v), (v - v0) * len)), q.map(([, v]) => scale(tint, shade(v))));
    };
    for (const front of [true, false]) {
      const len = front ? Math.hypot((top - ef) * VS, zf - zm) : Math.hypot((top - eb) * VS, zm - zb), parts = Math.ceil(len / (m === 'plank' ? 4 : CELL[m].h / 16));
      for (let i = 0; i < n; i++) for (let j = 0; j < parts; j++) slope(front, i / n, (i + 1) / n, j / parts, (j + 1) / parts, len, (v) => 0.74 + 0.36 * v);
      if (front && o.mend && L > 2.5) for (let i = 0; i < 2; i++) {
        const s = this.spec.seed * 7 + i * 5, t = 0.22 + ((s * 37) % 50) / 100, v = 0.14 + ((s * 53) % 45) / 100, k = i ? 1.2 : 0.74;
        slope(true, t, t + (0.55 + (s % 3) * 0.25) / L, v, v + 0.5 / len, len, () => k, 0.045);
      }
    }
    const depth = zf - zb, wall = o.gable ?? 'plank', wc = rgb(o.gableC ?? c), board = o.board ?? '#4a2f22';
    const hip = scale(tint, 0.86), at: [number, number][] = [[0, 0], [depth, 0], [depth / 2, Math.min(4, CELL[m].h / 16)]];
    if (o.hipL) this.tri(m, [this.p(xl, eb, zb), this.p(xl, ef, zf), this.p(rl, top, zm)], at, hip);
    else {
      this.tri(wall, [this.p(x0, bk, z0), this.p(x0, eave, z1), this.p(x0, top - 0.02, zm)], [[0, 0], [z1 - z0, 0], [zm - z0, rise]], wc);
      this.barge(xl, ef, eb, top, zb, zf, zm, board, -1, o.boardW ?? 0.15);
    }
    if (o.hipR) this.tri(m, [this.p(xr, ef, zf), this.p(xr, eb, zb), this.p(rr, top, zm)], at, hip);
    else {
      this.tri(wall, [this.p(x1, eave, z1), this.p(x1, bk, z0), this.p(x1, top - 0.02, zm)], [[0, 0], [z1 - z0, 0], [z1 - zm, rise]], wc);
      this.barge(xr, ef, eb, top, zb, zf, zm, board, 1, o.boardW ?? 0.15);
    }
    this.solid([this.p(xl, ef - 0.09, zf), this.p(xr, ef - 0.09, zf), this.p(xr, ef, zf), this.p(xl, ef, zf)], board);
    // the ridge, a darker line of the roof's own colour
    for (let i = 0; i < n; i++) {
      const a = S(true, i / n, 1, 0.05), b = S(true, (i + 1) / n, 1, 0.05), w = 0.09, d = 0.12;
      const F = (q: V3, dy: number, dz: number): V3 => { const r = this.p(0, 0, 0), s = this.p(0, 0, 1); return [q[0] + (s[0] - r[0]) * dz, q[1] + dy, q[2] + (s[2] - r[2]) * dz]; };
      this.solid([F(a, -d, w * 1.6), F(b, -d, w * 1.6), F(b, 0, 0), F(a, 0, 0)], tint, 0.7);
      this.solid([F(b, -d, -w * 1.6), F(a, -d, -w * 1.6), F(a, 0, 0), F(b, 0, 0)], tint, 0.7);
    }
  }
  /** The boards along a gable's two slopes. */
  private barge(x: number, ef: number, eb: number, top: number, zb: number, zf: number, zm: number, c: string, s: number, w: number) {
    const P = (y: number, z: number, d = 0.02) => this.p(x + d * s, y, z);
    const q = (a: V3, b: V3, d: V3, e: V3) => this.solid(s > 0 ? [a, b, d, e] : [b, a, e, d], c);
    q(P(ef - w, zf), P(top - w, zm), P(top + 0.05, zm), P(ef + 0.05, zf));
    q(P(top - w, zm), P(eb - w, zb), P(eb + 0.05, zb), P(top + 0.05, zm));
    q(P(ef + 0.05, zf), P(top + 0.05, zm), P(top + 0.05, zm, -0.1), P(ef + 0.05, zf, -0.1));
    q(P(top + 0.05, zm), P(eb + 0.05, zb), P(eb + 0.05, zb, -0.1), P(top + 0.05, zm, -0.1));
  }
  /** A single slope, high at the back (z0) and low at the front (z1): lean-tos, porches, open sheds. */
  shed(x0: number, z0: number, x1: number, z1: number, hi: number, lo: number, m: RoofStuff, c: string, ov = 0.12, board = '#4a2f22') {
    const a = x0 - ov, b = x1 + ov, z = z1 + ov, P = (x: number, y: number, zz: number) => this.p(x, y, zz), len = Math.hypot((hi - lo) * VS, z - z0), t = calm(c);
    this.raw([P(a, lo, z), P(b, lo, z), P(b, hi, z0), P(a, hi, z0)], [this.band(m, 0, 0), this.band(m, b - a, 0), this.band(m, b - a, len), this.band(m, 0, len)], [scale(t, 0.78), scale(t, 0.78), scale(t, 1.02), scale(t, 1.02)]);
    this.solid([P(a, lo - 0.08, z), P(b, lo - 0.08, z), P(b, lo, z), P(a, lo, z)], board);
    this.solid([P(b, lo - 0.08, z), P(b, hi - 0.08, z0), P(b, hi, z0), P(b, lo, z)], board);
    this.solid([P(a, hi - 0.08, z0), P(a, lo - 0.08, z), P(a, lo, z), P(a, hi, z0)], board);
  }
  /** A roof to a point: turrets, towers, a lantern's cap. */
  spire(x0: number, z0: number, x1: number, z1: number, y: number, rise: number, m: RoofStuff, c: string, ov = 0.2) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = x1 - x0 + 2 * ov, t = this.p(cx, y + rise, cz), h = Math.min(4, Math.hypot(rise * VS, L / 2)), at: [number, number][] = [[0, 0], [L, 0], [L / 2, h]];
    const q = [this.p(x0 - ov, y, z1 + ov), this.p(x1 + ov, y, z1 + ov), this.p(x1 + ov, y, z0 - ov), this.p(x0 - ov, y, z0 - ov)];
    [1, 0.92, 0.9, 0.96].forEach((s, i) => this.tri(m, [q[i], q[(i + 1) % 4], t], at, scale(calm(c), s)));
  }
  /** A dormer on a front slope that starts at the eave (z1, eave) and climbs `s` a tile. Its window is lit. */
  dormer(x: number, z1: number, eave: number, s: number) {
    const L = this.spec.look, w = 0.46, z = z1 - 0.32, y = eave + s * 0.32 - 0.04, h = 0.72, rise = 0.4, deep = Math.min(2.2, (y + h + rise - eave) / s - 0.32);
    this.walls(x - w, z - deep, x + w, z, y, y + h, L.up, L.upC, 1, 'N');
    this.open('win', 'S', x - w, 0, x + w, z, w, y + 0.06, true, 0.95);
    this.at(x - w, z - deep, 2 * w, deep, 1, (a, b) => this.roof(0, 0, a, b, y + h, rise, L.roof, L.roofC, { over: 0.1, hipR: 0.01, gable: L.up, gableC: L.upC, board: L.beam, boardW: 0.06 }));
  }
  /** A stack of stone or brick from y0 to y1, with its pot. The last one built is where the smoke rises. */
  chimney(x: number, z: number, y0: number, y1: number, c: string, w = 0.2) {
    this.pile(x - w, z - w, x + w, z + w, y0, y1, 'rubble', c);
    this.box(x - w - 0.05, y1, z - w - 0.05, x + w + 0.05, y1 + 0.09, z + w + 0.05, c);
    this.box(x - w * 0.45, y1 + 0.09, z - w * 0.45, x + w * 0.45, y1 + 0.24, z + w * 0.45, '#6b4337');
    this.smoke = this.p(x, y1 + 0.3, z);
  }

  // --- fronts --------------------------------------------------------------------------------------------------------

  /** A stone step before a door, and its light. */
  step(x: number, z: number, w = 0.45) {
    this.box(x - w, 0, z, x + w, 0.1, z + 0.32, this.spec.look.stone);
    this.pool(x, z + 0.35);
  }
  /** A little roof on brackets over a door. */
  hood(x: number, z: number, y: number) {
    const L = this.spec.look;
    this.shed(x - 0.5, z - 0.02, x + 0.5, z + 0.42, y + 0.3, y, L.roof, L.roofC, 0.05, L.beam);
    for (const d of [-0.45, 0.45]) this.box(x + d - 0.035, y - 0.3, z, x + d + 0.035, y + 0.02, z + 0.3, L.beam);
  }
  /** Services only. Striped cloth on two poles over the front. */
  awning(cell: 'awnRed' | 'awnGrn', x0: number, x1: number, z: number, y: number, out: number) {
    if (!this.spec.service) return;
    const n = Math.max(1, Math.round((x1 - x0) / 2)), w = (x1 - x0) / n;
    for (let i = 0; i < n; i++) { const a = x0 + i * w; this.face(cell, [this.p(a, y - 0.42, z + out), this.p(a + w, y - 0.42, z + out), this.p(a + w, y, z), this.p(a, y, z)]); }
    for (const x of [x0 + 0.05, x1 - 0.05]) this.box(x - 0.035, 0, z + out - 0.1, x + 0.035, y - 0.42, z + out - 0.03, '#5e3a26');
  }
  /** Services only. A board to trade over, with things on it. */
  counter(x0: number, x1: number, z: number, goods: readonly string[]) {
    if (!this.spec.service) return;
    this.box(x0, 0, z, x1, 0.46, z + 0.42, '#7b5230');
    this.box(x0 - 0.05, 0.46, z - 0.02, x1 + 0.05, 0.52, z + 0.47, '#a37a4a');
    const n = Math.max(2, Math.floor((x1 - x0) / 0.42));
    for (let i = 0; i < n; i++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / n; this.box(x - 0.13, 0.52, z + 0.08, x + 0.13, 0.66 + (i % 2) * 0.06, z + 0.34, goods[i % goods.length]); }
  }
  /** Services only. A sign on a bracket over the street, its mark in the service's own colour. */
  sign(x: number, y: number, z: number, mark: string) {
    if (!this.spec.service) return;
    this.box(x - 0.03, y + 0.5, z, x + 0.03, y + 0.57, z + 0.62, '#2c2325');
    this.box(x - 0.29, y - 0.05, z + 0.3, x + 0.29, y + 0.46, z + 0.38, '#d59b51');
    this.solid([this.p(x - 0.23, y + 0.01, z + 0.386), this.p(x + 0.23, y + 0.01, z + 0.386), this.p(x + 0.23, y + 0.4, z + 0.386), this.p(x - 0.23, y + 0.4, z + 0.386)], '#282331');
    this.solid([this.p(x, y + 0.05, z + 0.392), this.p(x + 0.15, y + 0.205, z + 0.392), this.p(x, y + 0.36, z + 0.392), this.p(x - 0.15, y + 0.205, z + 0.392)], mark);
  }
  /** Steps climbing towards +x along a wall. */
  stairs(x0: number, x1: number, z0: number, z1: number, h: number, c: string) {
    const n = Math.max(2, Math.round(h / 0.25)), d = (x1 - x0) / n;
    for (let i = 0; i < n; i++) this.box(x0 + i * d, 0, z0, x0 + (i + 1) * d, ((i + 1) * h) / n, z1, c);
  }
  /** A cut-out band standing on the ground from (x0, z0) to (x1, z1), seen from both sides: a fence, a row of plants. 12 vertices. */
  strip(m: Band, x0: number, z0: number, x1: number, z1: number, h: number, c: string, y = 0) {
    const l = Math.hypot(x1 - x0, z1 - z0), a = this.p(x0, y, z0), b = this.p(x1, y, z1), t = this.p(x1, y + h, z1), s = this.p(x0, y + h, z0);
    this.stuff(m, [a, b, t, s], 0, l, 0, h, c, 0.8, 1);
    this.stuff(m, [b, a, s, t], l, 0, 0, h, c, 0.72, 0.9);
  }

  // --- measures ------------------------------------------------------------------------------------------------------

  get vertices() { return this.pos.length / 3; }
  get glowVertices() { return (this.panes.length + this.halos.length) / 3; }
  /**
   * How many tiles of ground lie hidden behind the back edge of the footprint (z = 0). Only faces at least `wide`
   * tiles across count: a chimney or a finial hides a strip that nobody misses.
   */
  hides(wide = 1.3): number {
    let m = 0;
    for (let i = 0; i < this.pos.length; i += 9) {
      const p = this.pos, x = [p[i], p[i + 3], p[i + 6]];
      if (Math.max(...x) - Math.min(...x) < wide) continue;
      for (const o of [0, 3, 6]) m = Math.max(m, p[i + o + 1] / VS - p[i + o + 2]);
    }
    return m;
  }
  /** The top of the building (screen tiles): where its name hangs. */
  top(): number {
    let m = 0;
    for (let i = 1; i < this.pos.length; i += 3) m = Math.max(m, this.pos[i]);
    return m / VS;
  }
}

/** The draws of a seed. */
export function draws(seed: number): Rnd {
  const r = new RNG(Math.imul(seed + 1, 2654435761));
  return (n) => Math.floor(r.next() * n);
}

/** The body of a building on a footprint of w x h tiles. The same spec always gives the same body. */
export function buildKit(spec: KitSpec, w: number, h: number): Kit {
  const k = new Kit(spec), build = KIT_DEFS[spec.type]?.build ?? KIT_DEFS.house.build!;
  k.at(0, 0, w, h, spec.turn ?? 0, (W, D) => {
    const up = spec.look.lift ?? 0;
    if (up) stilts(k, W, D, up);
    k.lift = up;
    build(k, W, D, draws(spec.seed), spec);
    k.lift = 0;
  });
  return k;
}
/** The deck and legs under a house that stands over water or marsh, and its steps down. */
function stilts(k: Kit, W: number, D: number, up: number) {
  const n = Math.max(1, Math.round(W / 1.7));
  for (let i = 0; i <= n; i++) for (const z of [0.25, D * 0.5, D + 0.55]) k.post(0.2 + (i * (W - 0.4)) / n, z, up, k.spec.look.beam, 0.09);
  k.box(-0.15, up - 0.1, 0, W + 0.15, up, D + 0.75, '#8f6a43');
  for (let i = 0; i < 3; i++) k.box(W / 2 - 0.45, 0, D + 0.75 + i * 0.22, W / 2 + 0.45, up * (0.75 - i * 0.25), D + 0.97 + i * 0.22, '#7b5230');
}

/** Tiles of ground hidden behind the back wall. The town plan's test calls this: no door, lamp or seat may stand there. */
export const hides = (spec: KitSpec, w: number, h: number): number => buildKit(spec, w, h).hides();
/** Whether somebody whose feet are at (x, y) is out of sight: behind a building on (bx, by, w x h) that hides `depth` tiles, or within its walls (a tile that was open ground before the town was built, a step cut short). */
export const behind = (depth: number, bx: number, by: number, w: number, h: number, x: number, y: number) => x > bx - 0.4 && x < bx + w + 0.4 && y < by + h && y > by - depth;

export type Edge = 'wall' | 'hedge' | 'stakes' | 'bank' | 'drystone';
/** Tiles, in the space the town is merged in. */
export type XY = readonly [x: number, y: number];
export type EdgeBuilder = (k: Kit, line: readonly XY[], rnd: Rnd) => void;
/** A town's edge along a line of points: one body for the whole stretch between two gates. */
export function edgeRun(line: readonly XY[], edge: Edge, look: KitLook, seed = 1): Kit {
  const k = new Kit({ look, seed });
  (EDGES[edge] ?? EDGES.wall!)(k, line, draws(seed));
  return k;
}
