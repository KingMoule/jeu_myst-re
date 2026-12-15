/**
 * Sprite canvas -> voxel mesh. Every pixel of a sprite becomes a column of voxels whose depth follows a rounded
 * "pillow" profile (thick in the middle, thin at the silhouette), so flat pixel art turns into chunky 3D figures
 * that keep their colours and shapes. Faces are emitted per column as strips (no hidden faces), so even big
 * sprites stay cheap. Geometries are cached per canvas: sprites are cached canvases, so this runs once per look.
 */
import * as THREE from 'three';
import { spritePixels } from '../sprites';

export const PX = 1 / 16; // one sprite pixel in world tiles

export interface VoxelOpts {
  /** Max half-thickness in pixels (default: from the sprite size). */
  maxHalf?: number;
  /** Uniform thickness instead of the rounded profile (boards, facades). */
  flat?: boolean;
  /** Contact shading: the lowest rows darken toward the ground (default on; off for things held in a hand). */
  ao?: boolean;
  /**
   * Foliage that bends in the wind (3D only): how far a point moves per (height above the base)², in tiles. 0/absent:
   * rigid. The model's geometry carries it as `userData.sway`; World3D draws such models with a swaying material.
   */
  sway?: number;
}

/** Contact shading: rows within AO_ROWS pixels of a model's base fade from AO_MIN up to full brightness. */
export const AO_ROWS = 5;
export const AO_MIN = 0.6;
/** The contact-shading factor at height `y` (world tiles, before the vertical stretch) above a model's base. */
export const aoAt = (y: number) => AO_MIN + (1 - AO_MIN) * Math.min(1, Math.max(0, y / (AO_ROWS * PX)));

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
  const key = `${opts.maxHalf ?? ''}:${opts.flat ? 1 : 0}:${opts.ao === false ? 0 : 1}:${opts.sway ?? 0}`;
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

function build(spr: HTMLCanvasElement, opts: VoxelOpts): THREE.BufferGeometry {
  const w = spr.width;
  const h = spr.height;
  // matrix sprites keep the pixels they were painted from: reading the canvas back from the GPU stalls a frame
  const data = !w || !h ? new Uint8ClampedArray(0) : (spritePixels(spr)?.data ?? spr.getContext('2d')!.getImageData(0, 0, w, h).data);
  return voxelFromPixels(data, w, h, opts);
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

  const base = maxY + 1; // feet on the ground: the lowest solid row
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
  const add = (kind: number, plane: number, za: number, zb: number, a: number, x0: number, x1: number, rgb: number) =>
    faces.push({ key: `${kind}:${plane}:${za}:${zb}:${x0}:${x1}:${rgb}:${band(kind, a)}`, kind, plane, za, zb, a0: a, a1: a + 1, x0, x1, rgb });
  for (let y = 0; y < h; y++) {
    // front and back: runs of equal colour and depth along the row
    for (let x = 0; x < w; ) {
      const hh = half[y * w + x];
      if (!hh) {
        x++;
        continue;
      }
      const rgb = rgbAt(data, (y * w + x) * 4);
      let x1 = x + 1;
      while (x1 < w && half[y * w + x1] === hh && rgbAt(data, (y * w + x1) * 4) === rgb) x1++;
      add(0, 0, hh, hh, y, x, x1, rgb);
      x = x1;
    }
    for (let x = 0; x < w; x++) {
      const hh = half[y * w + x];
      if (!hh) continue;
      const rgb = rgbAt(data, (y * w + x) * 4);
      // sides: the parts of this column that stick out past the neighbour's column
      const side = (nh: number, kind: number, plane: number, along: number) => {
        if (nh >= hh) return;
        if (nh === 0) add(kind, plane, -hh, hh, along, 0, 0, rgb);
        else {
          add(kind, plane, nh, hh, along, 0, 0, rgb);
          add(kind, plane, -hh, -nh, along, 0, 0, rgb);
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
  // one quad, counter-clockwise when seen from the normal's side
  const quad = (a: number[], b2: number[], c: number[], d: number[], n: number[], dim: number) => {
    for (const v of [a, b2, c, a, c, d]) {
      pos.push(v[0], v[1], v[2]);
      nrm.push(n[0], n[1], n[2]);
      const k = ao ? dim * aoAt(v[1]) : dim;
      col.push(r * k, gg * k, b * k);
    }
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
      quad([x0, y0, zb], [x1, y0, zb], [x1, y1, zb], [x0, y1, zb], [0, 0, 1], 1);
      quad([x1, y0, -zb], [x0, y0, -zb], [x0, y1, -zb], [x1, y1, -zb], [0, 0, -1], 1);
    } else if (f.kind === 1 || f.kind === 2) {
      const x = X(f.plane);
      const y0 = Y(a1);
      const y1 = Y(a0);
      if (f.kind === 1) quad([x, y0, zb], [x, y0, za], [x, y1, za], [x, y1, zb], [1, 0, 0], 0.96);
      else quad([x, y0, za], [x, y0, zb], [x, y1, zb], [x, y1, za], [-1, 0, 0], 0.96);
    } else {
      const y = Y(f.plane);
      const x0 = X(a0);
      const x1 = X(a1);
      if (f.kind === 3) quad([x0, y, zb], [x1, y, zb], [x1, y, za], [x0, y, za], [0, 1, 0], 1.04);
      else quad([x0, y, za], [x1, y, za], [x1, y, zb], [x0, y, zb], [0, -1, 0], 0.85);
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
