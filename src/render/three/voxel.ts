/**
 * Sprite canvas -> voxel mesh. Every pixel of a sprite becomes a column of voxels whose depth follows a rounded
 * "pillow" profile (thick in the middle, thin at the silhouette), so flat pixel art turns into chunky 3D figures
 * that keep their colours and shapes. Faces are emitted per column as strips (no hidden faces), so even big
 * sprites stay cheap. Geometries are cached per canvas: sprites are cached canvases, so this runs once per look.
 */
import * as THREE from 'three';

export const PX = 1 / 16; // one sprite pixel in world tiles

export interface VoxelOpts {
  /** Max half-thickness in pixels (default: from the sprite size). */
  maxHalf?: number;
  /** Uniform thickness instead of the rounded profile (boards, facades). */
  flat?: boolean;
}

const cache = new WeakMap<HTMLCanvasElement, Map<string, THREE.BufferGeometry>>();
const tmp = new THREE.Color();

export function voxelGeometry(spr: HTMLCanvasElement, opts: VoxelOpts = {}): THREE.BufferGeometry {
  const key = `${opts.maxHalf ?? ''}:${opts.flat ? 1 : 0}`;
  let per = cache.get(spr);
  if (!per) cache.set(spr, (per = new Map()));
  const hit = per.get(key);
  if (hit) return hit;
  const g = build(spr, opts);
  per.set(key, g);
  return g;
}

function build(spr: HTMLCanvasElement, opts: VoxelOpts): THREE.BufferGeometry {
  const w = spr.width;
  const h = spr.height;
  const data = w && h ? spr.getContext('2d')!.getImageData(0, 0, w, h).data : new Uint8ClampedArray(0);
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

  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const base = maxY + 1; // feet on the ground: the lowest solid row
  const X = (x: number) => (x - w / 2) * PX;
  const Y = (y: number) => (base - y) * PX;
  const Z = (z: number) => z * PX;
  let r = 0;
  let gg = 0;
  let b = 0;
  // one quad, counter-clockwise when seen from the normal's side
  const quad = (a: number[], b2: number[], c: number[], d: number[], n: number[], dim: number) => {
    for (const v of [a, b2, c, a, c, d]) {
      pos.push(v[0], v[1], v[2]);
      nrm.push(n[0], n[1], n[2]);
      col.push(r * dim, gg * dim, b * dim);
    }
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const hh = half[y * w + x];
      if (!hh) continue;
      const i = (y * w + x) * 4;
      tmp.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
      r = tmp.r;
      gg = tmp.g;
      b = tmp.b;
      const x0 = X(x);
      const x1 = X(x + 1);
      const y0 = Y(y + 1); // bottom of the pixel
      const y1 = Y(y); // top
      const zf = Z(hh);
      const zb = Z(-hh);
      // front (+z) and back (-z)
      quad([x0, y0, zf], [x1, y0, zf], [x1, y1, zf], [x0, y1, zf], [0, 0, 1], 1);
      quad([x1, y0, zb], [x0, y0, zb], [x0, y1, zb], [x1, y1, zb], [0, 0, -1], 1);
      // sides: the parts of this column that stick out past the neighbour's column
      const side = (nh: number, emit: (za: number, zb2: number) => void) => {
        if (nh >= hh) return;
        if (nh === 0) emit(-hh, hh);
        else {
          emit(nh, hh);
          emit(-hh, -nh);
        }
      };
      side(hz(x + 1, y), (a, c) => quad([x1, y0, Z(c)], [x1, y0, Z(a)], [x1, y1, Z(a)], [x1, y1, Z(c)], [1, 0, 0], 0.96));
      side(hz(x - 1, y), (a, c) => quad([x0, y0, Z(a)], [x0, y0, Z(c)], [x0, y1, Z(c)], [x0, y1, Z(a)], [-1, 0, 0], 0.96));
      side(hz(x, y - 1), (a, c) => quad([x0, y1, Z(c)], [x1, y1, Z(c)], [x1, y1, Z(a)], [x0, y1, Z(a)], [0, 1, 0], 1.04));
      side(hz(x, y + 1), (a, c) => quad([x0, y0, Z(a)], [x1, y0, Z(a)], [x1, y0, Z(c)], [x0, y0, Z(c)], [0, -1, 0], 0.85));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
