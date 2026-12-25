/**
 * Sprite canvas -> voxel mesh. Every pixel of a sprite becomes a column of voxels whose depth follows a rounded
 * "pillow" profile (thick in the middle, thin at the silhouette), so flat pixel art turns into chunky 3D figures
 * that keep their colours and shapes. Faces are emitted per column as strips (no hidden faces), so even big
 * sprites stay cheap. Contact and crease shading are baked into the vertex colours. Models are cached per canvas:
 * sprites are cached canvases, so this runs once per look.
 *
 * A model (`voxelModel`) has two parts: what the camera can see of it as it stands, cut wherever the colour changes, and
 * what casts its shadow, which has no colour and so far fewer faces, and only those the light needs.
 */
import * as THREE from 'three';
import { depthOf, spritePixels } from '../sprites';

export const PX = 1 / 16; // one sprite pixel in world tiles

export interface VoxelOpts {
  /** Max half-thickness in pixels (default: from the sprite size). */
  maxHalf?: number;
  /** Uniform thickness instead of the rounded profile (boards, facades). */
  flat?: boolean;
  /** Contact shading: the lowest rows darken toward the ground (default on; off for things held in a hand). */
  ao?: boolean;
  /** Crease shading in concave corners (default on; off for grass tufts: tiny, and drawn by the thousand). */
  crease?: boolean;
  /**
   * Foliage that bends in the wind (3D only): how far a point moves per (height above the base)², in tiles. 0/absent:
   * rigid. World3D draws such models with a swaying material.
   */
  sway?: number;
  /**
   * The share of the moon's and the low sun's lit edge it takes (3D, world3d.ts withTintGlow), 0..1: all of it by default,
   * none for what sways. It is what tells the things that matter after dark from the scenery (plants.ts EDGE_WILD).
   */
  edge?: number;
  /** The bare rows under the sprite's lowest pixel are air: the model hangs that high (a bowl on a table). By default it stands on its lowest row. */
  air?: boolean;
}

/** Contact shading: rows within AO_ROWS pixels of a model's base fade from AO_MIN up to full brightness. */
export const AO_ROWS = 5;
export const AO_MIN = 0.6;
/** The contact-shading factor at height `y` (world tiles, before the vertical stretch) above a model's base. */
export const aoAt = (y: number) => AO_MIN + (1 - AO_MIN) * Math.min(1, Math.max(0, y / (AO_ROWS * PX)));

/**
 * Crease shading (ambient occlusion of concave corners, baked in the vertex colours): each corner of a face darkens by
 * how many of the 4 voxels around it, in the layer just outside the face, are solid (0..3). It lands where a column
 * stands lower than the one beside it (the pillow profile's steps, the riser's foot) and in the silhouette's inner
 * corners (a shoulder's top under the neck, a pine's tiers).
 */
export const CREASE = [1, 0.91, 0.84, 0.79];

/** Which of a model's faces a mesh holds (its left and right sides always). */
export interface Cut {
  front?: boolean;
  back?: boolean;
  top?: boolean;
  bottom?: boolean;
  /** Merged by shape alone (what casts a shadow has no colour to cut at). */
  bare?: boolean;
}

/** How a model stands before the game's camera, which looks down from the south and never turns (consts.ts PITCH). */
export const UP = 0; // upright, whatever its scale, lean or place: its back and its underside are never seen
export const ROLL = 1; // turned in the plane of its picture (held in a hand, falling): its back is never seen
export const TURN = 2; // turned about the vertical: all of it may be seen
export type Stand = typeof UP | typeof ROLL | typeof TURN;

/** What the camera sees of a model, by `Stand`. */
export const SEEN: readonly Cut[] = [{ front: true, top: true }, { front: true, top: true, bottom: true }, { front: true, back: true, top: true, bottom: true }];
/**
 * What its shadow needs. The shadow pass draws the surfaces turned away from the light (three.js shadowSide), and the
 * sun and the moon stand south of the view and over it: never a front's away side, nor an upright model's top's.
 */
export const SHADES: readonly Cut[] = [{ back: true, bottom: true, bare: true }, { back: true, top: true, bottom: true, bare: true }, { front: true, back: true, top: true, bottom: true, bare: true }];

/**
 * A sprite's 3D model, one mesh with two parts in its index: what is seen of it (its `drawRange`), then what casts its
 * shadow. `castModel` has a mesh draw the second in the shadow passes.
 */
export interface VoxelModel extends THREE.BufferGeometry {
  userData: { shade: { start: number; count: number }; /** VoxelOpts.sway (0: rigid). */ sway: number; /** The batch it is gathered in (world3d.ts): found without a lookup. */ batch?: unknown };
}

const toShade: THREE.Object3D['onBeforeShadow'] = (_r, _o, _c, _s, geo) => {
  const { start, count } = (geo as VoxelModel).userData.shade;
  geo.setDrawRange(start, count);
};
const toView: THREE.Object3D['onAfterShadow'] = (_r, _o, _c, _s, geo) => geo.setDrawRange(0, (geo as VoxelModel).userData.shade.start);
/** Has a mesh of a VoxelModel cast its shadow from the model's own part for it. */
export function castModel<T extends THREE.Mesh>(m: T): T {
  m.castShadow = true;
  m.onBeforeShadow = toShade;
  m.onAfterShadow = toView;
  return m;
}

/** A rectangle of surface: strips side by side along `a`, merged while everything else matches. */
interface Face {
  /** 0 front/back rectangle, 1 +x side, 2 -x side, 3 top, 4 bottom */
  kind: number;
  plane: number;
  /** Its depths. A side of `za` > 0 stands for two: this one, and the same behind the middle (-zb to -za). */
  za: number;
  zb: number;
  a0: number;
  a1: number;
  x0: number;
  x1: number;
  rgb: number;
  /** The crease shading of its two edges (4 x one + the other), the same all along `a`; -1: it changes, the strip joins none. */
  cr: number;
  /** 1 in the contact shading's rows, 0 above them (a quad across the border would bend the gradient). */
  band: number;
}

const rgbAt = (d: Uint8ClampedArray, i: number) => (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
type HalfAt = (x: number, y: number) => number;
/**
 * Crease count at grid corner (cx, cy) of a front face at depth `d` (`hz`: a pixel's half-depth, 0 off the model):
 * how many of the 4 pixels around it stand taller than the face.
 */
export const creaseAt = (hz: HalfAt, cx: number, cy: number, d: number) =>
  +(hz(cx - 1, cy - 1) > d) + +(hz(cx, cy - 1) > d) + +(hz(cx - 1, cy) > d) + +(hz(cx, cy) > d);
/** Is the voxel of pixel (x, y) between depths z and z + 1 solid? (A column runs from -half to +half.) */
const cellAt = (hz: HalfAt, x: number, y: number, z: number) => {
  const d = hz(x, y);
  return d > 0 && z >= -d && z < d ? 1 : 0;
};
/**
 * Crease count at a corner of a side face (`kind` 1–4 on `plane`, as in Face): `c` the corner along the face's run
 * (a row boundary for ±x sides, a column boundary for tops and bottoms), `z` its depth. Counts the solid voxels of the
 * two pixels just outside the face that touch the corner, at the depth cells on both sides of `z`.
 */
export function sideCreaseAt(hz: HalfAt, kind: number, plane: number, c: number, z: number): number {
  let n = 0;
  for (let k = c - 1; k <= c; k++) {
    const x = kind === 1 ? plane : kind === 2 ? plane - 1 : k;
    const y = kind === 3 ? plane - 1 : kind === 4 ? plane : k;
    n += cellAt(hz, x, y, z - 1) + cellAt(hz, x, y, z);
  }
  return Math.min(3, n);
}
/** The two triangles of a quad a b c d: along the a–c diagonal, or along b–d. */
const TRIS = [0, 1, 2, 0, 2, 3];
const FLIP = [0, 1, 3, 1, 2, 3];

type Kept = { all?: THREE.BufferGeometry; models: (VoxelModel | undefined)[] };
const cache = new WeakMap<HTMLCanvasElement, Map<string, Kept>>();
/** Per sprite, what was last returned for an options object (identity), so the per-frame lookups skip the key. */
const byOpts = new WeakMap<HTMLCanvasElement, WeakMap<object, Kept>>();
/** The models of a picture by the very options they were asked for with. */
interface Asked { opts: VoxelOpts; at: number; model: VoxelModel; next?: Asked }
/** (on the picture itself: a map of all pictures is slow to look in by the thousand) */
const ASKED = Symbol('models');
type Pic = { [ASKED]?: Asked };
const NO_OPTS: VoxelOpts = {};

function kept(spr: HTMLCanvasElement, opts: VoxelOpts): Kept {
  // fast path: the same sprite with the same options object as last time (asked for every frame), no key string
  let seen = byOpts.get(spr);
  if (!seen) byOpts.set(spr, (seen = new WeakMap()));
  const quick = seen.get(opts);
  if (quick) return quick;
  const key = `${opts.maxHalf ?? ''}:${opts.flat ? 1 : 0}:${opts.ao === false ? 0 : 1}:${opts.crease === false ? 0 : 1}:${opts.sway ?? 0}:${opts.edge ?? ''}:${opts.air ? 1 : 0}`;
  let per = cache.get(spr);
  if (!per) cache.set(spr, (per = new Map()));
  let k = per.get(key);
  if (!k) per.set(key, (k = { models: [] }));
  seen.set(opts, k);
  return k;
}

/** Every face of a sprite's model in one plain mesh, triangle by triangle, for what is merged into something bigger. */
export function voxelGeometry(spr: HTMLCanvasElement, opts: VoxelOpts = NO_OPTS): THREE.BufferGeometry {
  return (kept(spr, opts).all ??= loose(shapeOf(spr, opts)));
}

/**
 * A sprite's model for the frame, without what cannot be seen as it stands. `lamplit`: the light that casts shadows is
 * among the models (the torch below ground), so any of their faces may be turned away from it.
 */
export function voxelModel(spr: HTMLCanvasElement, opts: VoxelOpts = NO_OPTS, stand: Stand = UP, lamplit = false): VoxelModel {
  const at = lamplit ? 3 + stand : stand;
  // asked for every thing of every frame: one lookup, then the few ways this picture was ever asked for
  const first = (spr as Pic)[ASKED];
  for (let a = first; a; a = a.next) if (a.opts === opts && a.at === at) return a.model;
  const { models } = kept(spr, opts);
  const model = (models[at] ??= mesh(shapeOf(spr, opts), SEEN[stand], SHADES[lamplit ? TURN : stand], opts.sway, opts.edge));
  let n = 0;
  for (let a = first; a; a = a.next) n++;
  // (options made anew at each call would never be found again: they are not let pile up)
  (spr as Pic)[ASKED] = { opts, at, model, next: n < 8 ? first : undefined };
  return model;
}

/** The models made of a picture nobody will draw again, no longer kept here. */
export function forgetVoxels(spr: HTMLCanvasElement): VoxelModel[] {
  const per = cache.get(spr);
  cache.delete(spr);
  byOpts.delete(spr);
  (spr as Pic)[ASKED] = undefined;
  return per ? [...per.values()].flatMap((k) => k.models.filter((m) => m !== undefined)) : [];
}

function shapeOf(spr: HTMLCanvasElement, opts: VoxelOpts): Shape {
  const w = spr.width;
  const h = spr.height;
  // matrix sprites keep the pixels they were painted from: reading the canvas back from the GPU stalls a frame
  const data = !w || !h ? new Uint8ClampedArray(0) : (spritePixels(spr)?.data ?? spr.getContext('2d')!.getImageData(0, 0, w, h).data);
  const deep = depthOf.get(spr);
  return shape(data, w, h, deep && opts.maxHalf === undefined ? { ...opts, maxHalf: deep } : opts);
}

/** Its model without options, as columns: `half` the half-depth of pixel (x, y), 0 where there is none; `base` the row boundary it stands on. */
export function columnsOf(spr: HTMLCanvasElement): { w: number; h: number; base: number; half: (x: number, y: number) => number } {
  const { w, h, half, base } = shapeOf(spr, NO_OPTS);
  return { w, h, base, half: (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : half[(y + 1) * (w + 2) + x + 1]) };
}

/** The voxel model of RGBA pixels (`w` × `h`), every face of it, triangle by triangle. */
export function voxelFromPixels(data: Uint8ClampedArray, w: number, h: number, opts: VoxelOpts = {}): THREE.BufferGeometry {
  return loose(shape(data, w, h, opts));
}
/** Its model as `voxelModel` makes it, or with these faces only. */
export function modelFromPixels(data: Uint8ClampedArray, w: number, h: number, opts: VoxelOpts = {}, seen: Cut = SEEN[UP], shade?: Cut): VoxelModel {
  return mesh(shape(data, w, h, opts), seen, shade, opts.sway, opts.edge);
}

/** A sprite as columns of voxels: each pixel's half-depth (0: none) and colour. */
interface Shape {
  w: number;
  h: number;
  /** Half-depths with a border of one empty pixel all round: pixel (x, y) is at (y + 1) * (w + 2) + x + 1. */
  half: Uint8Array;
  data: Uint8ClampedArray;
  /** The row boundary the model stands on. */
  base: number;
  ao: boolean;
  crease: boolean;
}

function shape(data: Uint8ClampedArray, w: number, h: number, opts: VoxelOpts): Shape {
  // Outlines are drawn translucent (alpha < 1): in 3D the lighting outlines the shape, so drop them.
  let thr = 250;
  let any = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] >= thr) ((any = true), (i = data.length));
  if (!any) thr = 100;
  // distance (chessboard, at most 8) to the nearest empty pixel, 1 on the silhouette: one sweep down, one back up
  const W = w + 2;
  const dist = new Uint8Array(W * (h + 2));
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0, i = (y + 1) * W + 1; x < w; x++, i++) {
      if (data[(y * w + x) * 4 + 3] < thr) continue;
      dist[i] = Math.min(7, dist[i - 1], dist[i - W - 1], dist[i - W], dist[i - W + 1]) + 1;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  for (let y = maxY; y >= minY; y--)
    for (let x = w - 1, i = (y + 1) * W + w; x >= 0; x--, i--) if (dist[i]) dist[i] = Math.min(dist[i], dist[i + 1] + 1, dist[i + W - 1] + 1, dist[i + W] + 1, dist[i + W + 1] + 1);
  const maxHalf = opts.maxHalf ?? Math.max(1, Math.min(6, Math.floor(Math.min(w, Math.max(1, maxY - minY + 1)) * 0.2)));
  // the half-depth at each distance
  const deep = Array.from({ length: 9 }, (_, d) => {
    if (!d) return 0;
    if (opts.flat) return maxHalf;
    const k = Math.min(d, maxHalf) / maxHalf;
    return Math.max(1, Math.round(maxHalf * Math.sqrt(1 - (1 - k) * (1 - k))));
  });
  const half = dist.map((d) => deep[d]);
  // feet on the ground: the lowest solid row (`air`: the sprite's last, above its outline's)
  return { w, h, half, data, base: opts.air ? h - 1 : maxY + 1, ao: opts.ao !== false, crease: opts.crease !== false };
}

/**
 * The visible faces of `cut`, as few rectangles as line up (same plane, depth range, colour and shading): greedy meshing.
 */
function facesOf(s: Shape, cut: Cut): Face[] {
  const { w, h, half, data, base } = s;
  const W = w + 2;
  const hz = (x: number, y: number) => half[(y + 1) * W + x + 1];
  const crease = s.crease && !cut.bare;
  const fc = (cx: number, cy: number, d: number) => (crease ? creaseAt(hz, cx, cy, d) : 0);
  const scr = (kind: number, plane: number, c: number, z: number) => (crease ? sideCreaseAt(hz, kind, plane, c, z) : 0);
  const rgb = new Int32Array(w * h);
  if (!cut.bare) for (let i = 0; i < rgb.length; i++) rgb[i] = rgbAt(data, i * 4);
  const out: Face[] = [];
  // the last face of each line, for the next strip along it to join: a front run by its first column, a side by its
  // column, the tops and the bottoms of a row
  const fronts: (Face | undefined)[] = [];
  const sides: (Face | undefined)[][] = [[], [], [], [], []];
  /** A strip at `a` joins `f` when they line up; else it starts a face of its own. */
  const put = (f: Face | undefined, kind: number, plane: number, za: number, zb: number, a: number, x0: number, x1: number, c: number, cr: number, band: number): Face => {
    // (where the contact shading fades up the rows, a face shaded across it too would bend: those keep a quad a row)
    if (f && f.a1 === a && cr >= 0 && f.cr === cr && !(band && cr % 5) && f.plane === plane && f.za === za && f.zb === zb && f.x1 === x1 && f.rgb === c && f.band === band) {
      f.a1++;
      return f;
    }
    const n: Face = { kind, plane, za, zb, a0: a, a1: a + 1, x0, x1, rgb: c, cr, band };
    out.push(n);
    return n;
  };
  for (let y = 0; y < h; y++) {
    const band = s.ao && !cut.bare && base - y <= AO_ROWS ? 1 : 0;
    // front and back: runs of equal colour, depth and crease shading along the row, joined down the rows
    if (cut.front || cut.back)
      for (let x = 0; x < w; ) {
        const hh = hz(x, y);
        if (!hh) {
          x++;
          continue;
        }
        const c = rgb[y * w + x];
        const tl = fc(x, y, hh);
        const bl = fc(x, y + 1, hh);
        const tr = fc(x + 1, y, hh);
        const br = fc(x + 1, y + 1, hh);
        let x1 = x + 1;
        // a run goes on only while the shading stays the same along both its edges (no corner in between differs)
        if (tl === tr && bl === br) while (x1 < w && hz(x1, y) === hh && rgb[y * w + x1] === c && fc(x1 + 1, y, hh) === tl && fc(x1 + 1, y + 1, hh) === bl) x1++;
        fronts[x] = put(fronts[x], 0, 0, hh, hh, y, x, x1, c, tl === bl && tr === br ? tl * 4 + tr : -1, band);
        x = x1;
      }
    // sides: the parts of a column that stick out past the neighbour's
    const strip = (nh: number, hh: number, kind: number, plane: number, a: number, line: number, c: number, band: number) => {
      if (nh >= hh) return;
      const za = nh || -hh;
      const lo = scr(kind, plane, a, za);
      const hi = scr(kind, plane, a, hh);
      const same = lo === scr(kind, plane, a + 1, za) && hi === scr(kind, plane, a + 1, hh);
      sides[kind][line] = put(sides[kind][line], kind, plane, za, hh, a, 0, 0, c, same ? lo * 4 + hi : -1, band);
    };
    for (let x = 0; x < w; x++) {
      const hh = hz(x, y);
      if (!hh) continue;
      const c = rgb[y * w + x];
      strip(hz(x + 1, y), hh, 1, x + 1, y, x, c, band); // +x, joined down the column
      strip(hz(x - 1, y), hh, 2, x, y, x, c, band); // -x
      if (cut.top) strip(hz(x, y - 1), hh, 3, y, x, 0, c, 0); // top (+y), joined along the row
      if (cut.bottom) strip(hz(x, y + 1), hh, 4, y + 1, x, 0, c, 0); // bottom (-y)
    }
  }
  return out;
}

/** sRGB 0..255 to the linear light the vertex colours are in. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);

/** Quads in the making: 4 corners each, counter-clockwise seen from the normal's side. */
interface Quads {
  pos: Float32Array;
  nrm: Int8Array;
  col: Float32Array;
  /** Per quad: split along b-d instead of a-c. */
  flip: Uint8Array;
  n: number;
}

function quadsOf(s: Shape, cut: Cut): Quads {
  const faces = facesOf(s, cut);
  const { w, half, base } = s;
  const W = w + 2;
  const hz = (x: number, y: number) => half[(y + 1) * W + x + 1];
  const crease = s.crease && !cut.bare;
  const both = +!!cut.front + +!!cut.back;
  let n = 0;
  for (const f of faces) n += f.kind === 0 ? both : f.za > 0 ? 2 : 1;
  const q: Quads = { pos: new Float32Array(n * 12), nrm: new Int8Array(cut.bare ? 0 : n * 16), col: new Float32Array(cut.bare ? 0 : n * 12), flip: new Uint8Array(n), n: 0 };
  const X = (x: number) => (x - w / 2) * PX;
  const Y = (y: number) => (base - y) * PX;
  const at = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const kc = [1, 1, 1, 1];
  // one quad from `at` and its corners' crease factors `kc`; split along the diagonal that keeps a lone dark corner in
  // its own triangle (no dark streak across the face)
  const quad = (rgb: number, nx: number, ny: number, nz: number, dim: number) => {
    const o = q.n * 12;
    q.pos.set(at, o);
    if (!cut.bare) {
      q.flip[q.n] = kc[0] + kc[2] < kc[1] + kc[3] ? 1 : 0;
      for (let i = 0; i < 4; i++) {
        const k = (s.ao ? dim * aoAt(at[i * 3 + 1]) : dim) * kc[i];
        q.col[o + i * 3] = LINEAR[(rgb >> 16) & 255] * k;
        q.col[o + i * 3 + 1] = LINEAR[(rgb >> 8) & 255] * k;
        q.col[o + i * 3 + 2] = LINEAR[rgb & 255] * k;
        const m = q.n * 16 + i * 4;
        q.nrm[m] = nx * 127;
        q.nrm[m + 1] = ny * 127;
        q.nrm[m + 2] = nz * 127;
      }
    }
    q.n++;
  };
  const corner = (i: number, x: number, y: number, z: number, k: number) => {
    at[i * 3] = x;
    at[i * 3 + 1] = y;
    at[i * 3 + 2] = z * PX;
    kc[i] = CREASE[k];
  };
  for (const f of faces) {
    const { kind, a0, a1, rgb, plane } = f;
    if (kind === 0) {
      // a rectangle of rows a0..a1: front (+z) at +depth, back (-z) at -depth, both shaded alike
      const d = f.zb;
      const fc = (cx: number, cy: number) => (crease ? creaseAt(hz, cx, cy, d) : 0);
      const x0 = X(f.x0);
      const x1 = X(f.x1);
      const y0 = Y(a1);
      const y1 = Y(a0);
      const k0 = fc(f.x0, a1);
      const k1 = fc(f.x1, a1);
      const k2 = fc(f.x1, a0);
      const k3 = fc(f.x0, a0);
      if (cut.front) {
        (corner(0, x0, y0, d, k0), corner(1, x1, y0, d, k1), corner(2, x1, y1, d, k2), corner(3, x0, y1, d, k3));
        quad(rgb, 0, 0, 1, 1);
      }
      if (cut.back) {
        (corner(0, x1, y0, -d, k1), corner(1, x0, y0, -d, k0), corner(2, x0, y1, -d, k3), corner(3, x1, y1, -d, k2));
        quad(rgb, 0, 0, -1, 1);
      }
      continue;
    }
    // a side's corners: crease shading at its run's ends (a0, a1) and depth edges (za, zb)
    const sc = (c: number, z: number) => (crease ? sideCreaseAt(hz, kind, plane, c, z) : 0);
    for (let m = f.za > 0 ? 1 : 0; m >= 0; m--) {
      const za = m ? -f.zb : f.za;
      const zb = m ? -f.za : f.zb;
      const z0 = sc(a0, za);
      const Z0 = sc(a0, zb);
      const z1 = sc(a1, za);
      const Z1 = sc(a1, zb);
      if (kind <= 2) {
        const x = X(plane);
        const y0 = Y(a1);
        const y1 = Y(a0);
        if (kind === 1) {
          (corner(0, x, y0, zb, Z1), corner(1, x, y0, za, z1), corner(2, x, y1, za, z0), corner(3, x, y1, zb, Z0));
          quad(rgb, 1, 0, 0, 0.96);
        } else {
          (corner(0, x, y0, za, z1), corner(1, x, y0, zb, Z1), corner(2, x, y1, zb, Z0), corner(3, x, y1, za, z0));
          quad(rgb, -1, 0, 0, 0.96);
        }
      } else {
        const y = Y(plane);
        const x0 = X(a0);
        const x1 = X(a1);
        if (kind === 3) {
          (corner(0, x0, y, zb, Z0), corner(1, x1, y, zb, Z1), corner(2, x1, y, za, z1), corner(3, x0, y, za, z0));
          quad(rgb, 0, 1, 0, 1.04);
        } else {
          (corner(0, x0, y, za, z0), corner(1, x1, y, za, z1), corner(2, x1, y, zb, Z1), corner(3, x0, y, zb, Z0));
          quad(rgb, 0, -1, 0, 0.85);
        }
      }
    }
  }
  return q;
}

/** A normal's length says how much of the lit edge the model takes: the light on it does not mind (three.js makes it 1 long again). */
export const edgeLength = (edge: number) => Math.max(1, Math.round(127 * Math.min(1, edge)));

/** The faces of `seen`, then those of `shade` (positions alone matter there), as an indexed mesh: 4 corners a quad. */
function mesh(s: Shape, seen: Cut, shade?: Cut, sway = 0, edge = sway ? 0 : 1): VoxelModel {
  const v = quadsOf(s, seen);
  const d = shade && quadsOf(s, shade);
  const n = v.n + (d?.n ?? 0);
  const pos = new Float32Array(n * 12);
  const nrm = new Int8Array(n * 16);
  const col = new Float32Array(n * 12);
  pos.set(v.pos);
  nrm.set(v.nrm);
  const long = edgeLength(edge);
  if (long < 127) for (let i = 0; i < v.n * 16; i++) nrm[i] = Math.sign(nrm[i]) * long;
  col.set(v.col);
  if (d) pos.set(d.pos, v.n * 12);
  const index = new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) {
    const o = i < v.n && v.flip[i] ? FLIP : TRIS;
    for (let k = 0; k < 6; k++) index[i * 6 + k] = i * 4 + o[k];
  }
  const g = new THREE.BufferGeometry() as VoxelModel;
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setDrawRange(0, v.n * 6);
  g.userData = { shade: { start: v.n * 6, count: (n - v.n) * 6 }, sway };
  g.computeBoundingSphere();
  return g;
}

/** Every face, three corners a triangle, all in plain floats. */
function loose(s: Shape): THREE.BufferGeometry {
  const q = quadsOf(s, SEEN[TURN]);
  const pos = new Float32Array(q.n * 18);
  const nrm = new Float32Array(q.n * 18);
  const col = new Float32Array(q.n * 18);
  for (let i = 0; i < q.n * 6; i++) {
    const v = ((i / 6) | 0) * 4 + (q.flip[(i / 6) | 0] ? FLIP : TRIS)[i % 6];
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = q.pos[v * 3 + k];
      nrm[i * 3 + k] = q.nrm[v * 4 + k] / 127;
      col[i * 3 + k] = q.col[v * 3 + k];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
