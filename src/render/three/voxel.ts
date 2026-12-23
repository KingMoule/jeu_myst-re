/**
 * Sprite canvas -> voxel mesh. Every pixel of a sprite becomes a column of voxels whose depth follows a rounded
 * "pillow" profile (thick in the middle, thin at the silhouette), so flat pixel art turns into chunky 3D figures
 * that keep their colours and shapes. Faces are emitted per column as strips (no hidden faces), so even big
 * sprites stay cheap. Contact and crease shading are baked into the vertex colours. Geometries are cached per canvas:
 * sprites are cached canvases, so this runs once per look.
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
   * rigid. The model's geometry carries it as `userData.sway`; World3D draws such models with a swaying material.
   */
  sway?: number;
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

/** A unit strip of surface, merged with its neighbours along `a` when everything else matches. */
interface Face {
  key: string;
  /** 0 front/back rectangle, 1 +x side, 2 -x side, 3 top, 4 bottom */
  kind: number;
  plane: number;
  za: number;
  zb: number;
  a0: number;
  a1: number;
  x0: number;
  x1: number;
  rgb: number;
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

const cache = new WeakMap<HTMLCanvasElement, Map<string, THREE.BufferGeometry>>();
/** Per sprite, the geometry last returned for an options object (identity), so the per-frame lookups skip the key. */
const byOpts = new WeakMap<HTMLCanvasElement, WeakMap<object, THREE.BufferGeometry>>();
const NO_OPTS: VoxelOpts = {};
const tmp = new THREE.Color();

export function voxelGeometry(spr: HTMLCanvasElement, opts: VoxelOpts = NO_OPTS): THREE.BufferGeometry {
  // fast path: the same sprite with the same options object as last time (asked for every frame), no key string
  let seen = byOpts.get(spr);
  if (!seen) byOpts.set(spr, (seen = new WeakMap()));
  const quick = seen.get(opts);
  if (quick) return quick;
  const key = `${opts.maxHalf ?? ''}:${opts.flat ? 1 : 0}:${opts.ao === false ? 0 : 1}:${opts.crease === false ? 0 : 1}:${opts.sway ?? 0}:${opts.air ? 1 : 0}`;
  let per = cache.get(spr);
  if (!per) cache.set(spr, (per = new Map()));
  let g = per.get(key);
  if (!g) {
    g = build(spr, opts);
    if (opts.sway) g.userData.sway = opts.sway;
    per.set(key, g);
  }
  seen.set(opts, g);
  return g;
}

/** The models made of a picture nobody will draw again, no longer kept here. */
export function forgetVoxels(spr: HTMLCanvasElement): Iterable<THREE.BufferGeometry> {
  const per = cache.get(spr);
  cache.delete(spr);
  byOpts.delete(spr);
  return per ? per.values() : [];
}

function build(spr: HTMLCanvasElement, opts: VoxelOpts): THREE.BufferGeometry {
  const w = spr.width;
  const h = spr.height;
  // matrix sprites keep the pixels they were painted from: reading the canvas back from the GPU stalls a frame
  const data = !w || !h ? new Uint8ClampedArray(0) : (spritePixels(spr)?.data ?? spr.getContext('2d')!.getImageData(0, 0, w, h).data);
  const deep = depthOf.get(spr);
  return voxelFromPixels(data, w, h, deep && opts.maxHalf === undefined ? { ...opts, maxHalf: deep } : opts);
}

/** The voxel model of RGBA pixels (`w` × `h`); exported for tests. */
export function voxelFromPixels(data: Uint8ClampedArray, w: number, h: number, opts: VoxelOpts = {}): THREE.BufferGeometry {
  // Outlines are drawn translucent (alpha < 1): in 3D the lighting outlines the shape, so drop them.
  let thr = 250;
  let any = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] >= thr) ((any = true), (i = data.length));
  if (!any) thr = 100;
  const solid = new Uint8Array(w * h);
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] >= thr) {
        solid[y * w + x] = 1;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  // distance (chessboard) to the nearest empty pixel: 1 on the silhouette
  const dist = new Float32Array(w * h);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : solid[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!solid[y * w + x]) continue;
      let d = 1;
      search: for (let r = 1; r < 8; r++) {
        for (let k = -r; k <= r; k++)
          if (!at(x + k, y - r) || !at(x + k, y + r) || !at(x - r, y + k) || !at(x + r, y + k)) break search;
        d = r + 1;
      }
      dist[y * w + x] = d;
    }
  const maxHalf = opts.maxHalf ?? Math.max(1, Math.min(6, Math.floor(Math.min(w, Math.max(1, maxY - minY + 1)) * 0.2)));
  const half = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!solid[i]) continue;
    if (opts.flat) half[i] = maxHalf;
    else {
      const k = Math.min(dist[i], maxHalf) / maxHalf;
      half[i] = Math.max(1, Math.round(maxHalf * Math.sqrt(1 - (1 - k) * (1 - k))));
    }
  }
  const hz = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : half[y * w + x]);
  // crease counts (all 0 without crease shading: the faces then merge exactly as plain greedy meshing)
  const crease = opts.crease !== false;
  const fc = (cx: number, cy: number, d: number) => (crease ? creaseAt(hz, cx, cy, d) : 0);
  const scr = (kind: number, plane: number, c: number, z: number) => (crease ? sideCreaseAt(hz, kind, plane, c, z) : 0);

  const base = opts.air ? h - 1 : maxY + 1; // feet on the ground: the lowest solid row (`air`: the sprite's last, above its outline's)
  const X = (x: number) => (x - w / 2) * PX;
  const Y = (y: number) => (base - y) * PX;
  const Z = (z: number) => z * PX;
  // Collect every visible face as a unit strip, then merge strips that line up (same plane, depth range and colour)
  // into longer quads: the same surfaces with far fewer triangles (greedy meshing).
  const faces: Face[] = [];
  // with contact shading, rows near the base keep their own quads (no merging up the column), so the shading
  // gradient lands on the right rows; higher up everything is fully lit and merges as before
  const ao = opts.ao !== false;
  const band = (kind: number, a: number) => (ao && kind <= 2 ? Math.min(AO_ROWS + 1, base - a) : 0);
  // `cr`: the crease shading along a strip's merge direction; strips only merge when it matches and stays the same
  // along each edge, so a merged quad's corners carry the right shading
  const add = (kind: number, plane: number, za: number, zb: number, a: number, x0: number, x1: number, rgb: number, cr = '') =>
    faces.push({ key: `${kind}:${plane}:${za}:${zb}:${x0}:${x1}:${rgb}:${band(kind, a)}:${cr}`, kind, plane, za, zb, a0: a, a1: a + 1, x0, x1, rgb });
  for (let y = 0; y < h; y++) {
    // front and back: runs of equal colour, depth and crease shading along the row
    for (let x = 0; x < w; ) {
      const hh = half[y * w + x];
      if (!hh) {
        x++;
        continue;
      }
      const rgb = rgbAt(data, (y * w + x) * 4);
      const tl = fc(x, y, hh);
      const bl = fc(x, y + 1, hh);
      const tr = fc(x + 1, y, hh);
      const br = fc(x + 1, y + 1, hh);
      let x1 = x + 1;
      // a run goes on only while the shading stays the same along both its edges (no corner in between differs)
      if (tl === tr && bl === br)
        while (x1 < w && half[y * w + x1] === hh && rgbAt(data, (y * w + x1) * 4) === rgb && fc(x1 + 1, y, hh) === tl && fc(x1 + 1, y + 1, hh) === bl) x1++;
      add(0, 0, hh, hh, y, x, x1, rgb, tl === bl && tr === br ? `${tl}${tr}` : `r${y}`);
      x = x1;
    }
    for (let x = 0; x < w; x++) {
      const hh = half[y * w + x];
      if (!hh) continue;
      const rgb = rgbAt(data, (y * w + x) * 4);
      // sides: the parts of this column that stick out past the neighbour's column (merging along the run only
      // while the crease shading at both depth edges stays the same)
      const strip = (kind: number, plane: number, za: number, zb: number, along: number) => {
        const a0 = scr(kind, plane, along, za);
        const b0 = scr(kind, plane, along, zb);
        const same = a0 === scr(kind, plane, along + 1, za) && b0 === scr(kind, plane, along + 1, zb);
        add(kind, plane, za, zb, along, 0, 0, rgb, same ? `${a0}${b0}` : `u${along}`);
      };
      const side = (nh: number, kind: number, plane: number, along: number) => {
        if (nh >= hh) return;
        if (nh === 0) strip(kind, plane, -hh, hh, along);
        else {
          strip(kind, plane, nh, hh, along);
          strip(kind, plane, -hh, -nh, along);
        }
      };
      side(hz(x + 1, y), 1, x + 1, y); // +x, merges down the column
      side(hz(x - 1, y), 2, x, y); // -x
      side(hz(x, y - 1), 3, y, x); // top (+y), merges along the row
      side(hz(x, y + 1), 4, y + 1, x); // bottom (-y)
    }
  }
  faces.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.a0 - b.a0));

  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  let r = 0;
  let gg = 0;
  let b = 0;
  // per-corner crease factors of the quad being emitted (1: none)
  const kc = [1, 1, 1, 1];
  // one quad, counter-clockwise when seen from the normal's side; split along the diagonal that keeps a lone dark
  // corner in its own triangle (no dark streak across the face)
  const quad = (a: number[], b2: number[], c: number[], d: number[], n: number[], dim: number) => {
    const vs = [a, b2, c, d];
    const order = kc[0] + kc[2] < kc[1] + kc[3] ? FLIP : TRIS;
    for (const i of order) {
      const v = vs[i];
      pos.push(v[0], v[1], v[2]);
      nrm.push(n[0], n[1], n[2]);
      const k = (ao ? dim * aoAt(v[1]) : dim) * kc[i];
      col.push(r * k, gg * k, b * k);
    }
  };
  // a front/back face's corners: crease shading at grid corners (x, row) for a face at depth `d`
  const corners = (d: number, x0: number, x1: number, r0: number, r1: number, back: boolean) => {
    kc[0] = CREASE[fc(back ? x1 : x0, r1, d)];
    kc[1] = CREASE[fc(back ? x0 : x1, r1, d)];
    kc[2] = CREASE[fc(back ? x0 : x1, r0, d)];
    kc[3] = CREASE[fc(back ? x1 : x0, r0, d)];
  };
  const emit = (f: Face, a0: number, a1: number) => {
    tmp.setRGB(((f.rgb >> 16) & 255) / 255, ((f.rgb >> 8) & 255) / 255, (f.rgb & 255) / 255, THREE.SRGBColorSpace);
    r = tmp.r;
    gg = tmp.g;
    b = tmp.b;
    const za = Z(f.za);
    const zb = Z(f.zb);
    if (f.kind === 0) {
      // a rectangle of rows a0..a1: front (+z) at +depth, back (-z) at -depth
      const x0 = X(f.x0);
      const x1 = X(f.x1);
      const y0 = Y(a1);
      const y1 = Y(a0);
      corners(f.zb, f.x0, f.x1, a0, a1, false);
      quad([x0, y0, zb], [x1, y0, zb], [x1, y1, zb], [x0, y1, zb], [0, 0, 1], 1);
      corners(f.zb, f.x0, f.x1, a0, a1, true);
      quad([x1, y0, -zb], [x0, y0, -zb], [x0, y1, -zb], [x1, y1, -zb], [0, 0, -1], 1);
      return;
    }
    // a side's corners: crease shading at its run's ends (a0, a1) and depth edges (za, zb)
    const sc = (c: number, z: number) => CREASE[scr(f.kind, f.plane, c, z)];
    const a0z = sc(a0, f.za);
    const a0Z = sc(a0, f.zb);
    const a1z = sc(a1, f.za);
    const a1Z = sc(a1, f.zb);
    if (f.kind === 1 || f.kind === 2) {
      const x = X(f.plane);
      const y0 = Y(a1);
      const y1 = Y(a0);
      if (f.kind === 1) {
        ((kc[0] = a1Z), (kc[1] = a1z), (kc[2] = a0z), (kc[3] = a0Z));
        quad([x, y0, zb], [x, y0, za], [x, y1, za], [x, y1, zb], [1, 0, 0], 0.96);
      } else {
        ((kc[0] = a1z), (kc[1] = a1Z), (kc[2] = a0Z), (kc[3] = a0z));
        quad([x, y0, za], [x, y0, zb], [x, y1, zb], [x, y1, za], [-1, 0, 0], 0.96);
      }
    } else {
      const y = Y(f.plane);
      const x0 = X(a0);
      const x1 = X(a1);
      if (f.kind === 3) {
        ((kc[0] = a0Z), (kc[1] = a1Z), (kc[2] = a1z), (kc[3] = a0z));
        quad([x0, y, zb], [x1, y, zb], [x1, y, za], [x0, y, za], [0, 1, 0], 1.04);
      } else {
        ((kc[0] = a0z), (kc[1] = a1z), (kc[2] = a1Z), (kc[3] = a0Z));
        quad([x0, y, za], [x1, y, za], [x1, y, zb], [x0, y, zb], [0, -1, 0], 0.85);
      }
    }
  };
  for (let i = 0; i < faces.length; ) {
    const f = faces[i];
    let a1 = f.a1;
    let j = i + 1;
    while (j < faces.length && faces[j].key === f.key && faces[j].a0 === a1) a1 = faces[j++].a1;
    emit(f, f.a0, a1);
    i = j;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
