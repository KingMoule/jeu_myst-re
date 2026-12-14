/**
 * Motion trails behind swung blades (3D): thin additive ribbons along the arc the tip sweeps, brightest at the tip's
 * edge and at the head, gone at the tail. A fixed pool in one dynamic mesh (one draw call), refilled every frame:
 * nothing is allocated while drawing. The arcs and their timing come from render/weapons.ts.
 */
import * as THREE from 'three';
import { trailGlow, trailInner } from '../weapons';

/** Segments along one trail. */
export const TRAIL_SEGS = 8;
/** Trails drawn at once (more in a frame are skipped). */
export const MAX_TRAILS = 24;
/** The inner edge's share of the brightness. */
const INNER_GLOW = 0.2;

export class SwingTrails {
  readonly mesh: THREE.Mesh;
  /** Trails filled this frame. */
  n = 0;
  readonly pos: Float32Array;
  private col: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;

  constructor() {
    const verts = MAX_TRAILS * (TRAIL_SEGS + 1) * 2;
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 3);
    // two vertices per step along the arc (outer, inner), two triangles per segment
    const idx = new Uint16Array(MAX_TRAILS * TRAIL_SEGS * 6);
    let k = 0;
    for (let t = 0; t < MAX_TRAILS; t++)
      for (let i = 0; i < TRAIL_SEGS; i++) {
        const o = (t * (TRAIL_SEGS + 1) + i) * 2;
        idx[k++] = o;
        idx[k++] = o + 1;
        idx[k++] = o + 2;
        idx[k++] = o + 1;
        idx[k++] = o + 3;
        idx[k++] = o + 2;
      }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    // additive and unlit: a pale streak by day, a gleam at night; it never hides what is behind it
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  begin() {
    this.n = 0;
  }

  /**
   * One trail: the arc of radius `r` around (cx, cy, cz) in its x-y plane (y stretched by `vs`, like the held model),
   * from polar angle `a0` (tail) to `a1` (head); `k` its strength, `color` its colour at full strength.
   */
  add(cx: number, cy: number, cz: number, r: number, a0: number, a1: number, vs: number, k: number, color: THREE.Color): boolean {
    if (this.n >= MAX_TRAILS || !(k > 0)) return false;
    const p = this.pos;
    const c = this.col;
    let v = this.n * (TRAIL_SEGS + 1) * 6;
    for (let i = 0; i <= TRAIL_SEGS; i++, v += 6) {
      const u = i / TRAIL_SEGS;
      const a = a0 + (a1 - a0) * u;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ri = r * trailInner(u);
      const g = trailGlow(u) * k;
      p[v] = cx + ca * r;
      p[v + 1] = cy + sa * r * vs;
      p[v + 2] = cz;
      p[v + 3] = cx + ca * ri;
      p[v + 4] = cy + sa * ri * vs;
      p[v + 5] = cz;
      c[v] = color.r * g;
      c[v + 1] = color.g * g;
      c[v + 2] = color.b * g;
      c[v + 3] = color.r * g * INNER_GLOW;
      c[v + 4] = color.g * g * INNER_GLOW;
      c[v + 5] = color.b * g * INNER_GLOW;
    }
    this.n++;
    return true;
  }

  end() {
    this.mesh.visible = this.n > 0;
    this.mesh.geometry.setDrawRange(0, this.n * TRAIL_SEGS * 6);
    if (!this.n) return;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}
