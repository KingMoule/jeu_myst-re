/**
 * A planned town as the 3D view draws it: every body of kit/dress.ts, built a few milliseconds a frame while the town is
 * still far off, then handed to the graphics card as a few meshes (one for each part of the town, so that what is out of
 * view costs nothing). Nothing here turns see-through: who stands behind a house is seen through the porthole
 * (kit/material.ts). Other hubs, solo and the old houses keep their own way (buildings3d.ts, townmerge.ts).
 */
import * as THREE from 'three';
import type { TownPlan } from '../../data/towns/types';
import { shopLight } from '../towncraft';
import { glowMaterials } from './buildings3d';
import { behind, buildKit, edgeRun, type Kit } from './kit/kit';
import { dressTown, staged, type TownBody, type TownDress } from './kit/dress';
import type { MarkId } from '../../data/townsfolk';
import { NO_MARKS, type TownMarks } from '../townmarks';
import { LOOKS } from './kit/looks';
import { kitMaterial } from './kit/material';
import { KIT_DEFS } from './kit/types';

/** A part of the town drawn together: tiles a side. */
const PART = 40;
/** How far outside the plan's grid (tiles) the town is still kept. */
export const TOWN_REACH = 70;

interface Numbers { pos: number[]; nor: number[]; col: number[]; uv: number[] }
interface Glow { pane: number; panes: number; halo: number; halos: number; x: number; y: number; was: number }

/** Adds a kit's numbers to a list, moved to (x, z) and turned by `rot` about (cx, cz). */
function pour(k: Numbers, to: Numbers, x: number, z: number, rot: number, cx: number, cz: number) {
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < k.pos.length; i += 3) {
    const a = k.pos[i] - cx, b = k.pos[i + 2] - cz, n = k.nor[i], m = k.nor[i + 2];
    to.pos.push(x + cx + a * c + b * s, k.pos[i + 1], z + cz - a * s + b * c);
    to.nor.push(n * c + m * s, k.nor[i + 1], m * c - n * s);
  }
  for (const v of k.col) to.col.push(v);
  for (const v of k.uv) to.uv.push(v);
}
const place = (from: readonly number[], to: number[], x: number, z: number, rot: number, cx: number, cz: number) => {
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < from.length; i += 3) { const a = from[i] - cx, b = from[i + 2] - cz; to.push(x + cx + a * c + b * s, from[i + 1], z + cz - a * s + b * c); }
};

export class KitTown {
  /** Add it to the scene once; the town's parts come into it as they are ready. */
  readonly group = new THREE.Group();
  /** Where smoke rises, in world units. */
  readonly smoke: { x: number; y: number; z: number; t: number; dark: boolean }[] = [];
  /** Everything stands. */
  ready = false;
  /** Vertices drawn, lit windows apart. */
  vertices = 0;
  private readonly dress: TownDress;
  private next = 0;
  private readonly parts = new Map<string, Numbers>();
  private readonly tops = new Map<string, number>();
  private readonly hides: { x: number; y: number; w: number; h: number; d: number }[] = [];
  private readonly glows: Glow[] = [];
  private readonly panes: number[] = [];
  private readonly halos: number[] = [];
  private readonly haloUv: number[] = [];
  /** What the town mends together, a mesh apiece: it alone is built again when its stage changes. */
  private readonly mended = new Map<MarkId, THREE.Mesh>();
  private marks: TownMarks = NO_MARKS;
  private pane: THREE.Mesh | null = null;
  private halo: THREE.Mesh | null = null;

  constructor(readonly plan: TownPlan, readonly x: number, readonly y: number, private readonly mat: THREE.Material = kitMaterial()) {
    this.dress = dressTown(plan);
  }

  /** Whether (x, y) lies within `reach` tiles of a town's grid. */
  static near(t: { plan: TownPlan; x: number; y: number }, x: number, y: number, reach = TOWN_REACH): boolean {
    const [ox, oy] = t.plan.origin, w = t.plan.rows[0].length, h = t.plan.rows.length;
    return x > t.x + ox - reach && y > t.y + oy - reach && x < t.x + ox + w + reach && y < t.y + oy + h + reach;
  }

  /** Builds for at most `ms` (at least one thing), or all of it (`all`: the town is already in sight). True once it stands. */
  step(ms: number, all = false): boolean {
    if (this.ready) return true;
    const t0 = performance.now(), { bodies, edges } = this.dress;
    while (this.next < bodies.length + edges.length) {
      const i = this.next++;
      if (i < bodies.length) this.body(bodies[i]);
      else { const e = edges[i - bodies.length]; this.add(edgeRun(e.line, e.edge, LOOKS.wall, 5 + i), 0, 0, 0, 0, 0, e.line[e.line.length >> 1][0], e.line[e.line.length >> 1][1]); }
      if (!all && performance.now() - t0 > ms) return false;
    }
    for (const [key, p] of this.parts) {
      this.parts.delete(key);
      this.stand(p);
      if (!all && performance.now() - t0 > ms) return false;
    }
    for (const b of bodies) if (b.mark && !this.mended.has(b.mark)) this.mended.set(b.mark, this.stand(this.markOf(b.mark)));
    this.lights();
    return (this.ready = true);
  }

  /** How far the residents' marks are (townmarks.ts). Costs nothing while nothing changes; then one small mesh is built again, in the look it has. */
  setMarks(marks: TownMarks) {
    if (marks === this.marks) return;
    const was = this.marks;
    this.marks = marks;
    for (const [id, m] of this.mended) if (marks[id] !== was[id]) {
      const old = m.geometry;
      m.geometry = this.solid(this.markOf(id));
      this.vertices += m.geometry.getAttribute('position').count - old.getAttribute('position').count;
      old.dispose();
    }
  }
  private markOf(id: MarkId): Numbers {
    const p: Numbers = { pos: [], nor: [], col: [], uv: [] };
    for (const b of this.dress.bodies) if (b.mark === id) { const s = staged(b, this.marks); pour(buildKit(s.spec, b.w, b.h), p, b.x, b.y, b.rot ?? 0, b.w / 2, b.h / 2); }
    return p;
  }
  private solid(p: Numbers): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(p.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
  private stand(p: Numbers): THREE.Mesh {
    const m = new THREE.Mesh(this.solid(p), this.mat);
    m.castShadow = m.receiveShadow = true;
    this.show(m);
    this.vertices += p.pos.length / 3;
    return m;
  }

  private body(b: TownBody) {
    // a prop whose ticket is still open leaves its place empty (as a building it would stand in as a small house)
    if (!b.house && !KIT_DEFS[b.spec.type]?.build) return;
    const k = buildKit(b.spec, b.w, b.h), cx = b.w / 2, cz = b.h / 2, rot = b.rot ?? 0;
    if (!b.mark) this.add(k, b.x, b.y, rot, cx, cz, b.x + cx, b.y + cz);
    this.tops.set(b.id, k.top());
    if (b.house) this.hides.push({ x: this.x + b.x, y: this.y + b.y, w: b.w, h: b.h, d: k.hides() });
    // a great tree hides whoever stands behind it by its crown, wider than its foot
    else if (b.spec.type === 'oak') { const r = b.spec.opt?.great ? 1.8 : 1; this.hides.push({ x: this.x + b.x - r, y: this.y + b.y, w: b.w + 2 * r, h: b.h, d: k.hides(0) }); }
    if (k.smoke) this.smoke.push({ x: this.x + b.x + k.smoke[0], y: k.smoke[1], z: this.y + b.y + k.smoke[2], t: (b.spec.seed % 10) / 10, dark: b.spec.type === 'forge' });
    if (!k.halos.length && !k.panes.length) return;
    const g: Glow = { pane: this.panes.length / 3, panes: k.panes.length / 3, halo: this.halos.length / 3, halos: k.halos.length / 3, x: b.x, y: b.y, was: -1 };
    place(k.panes, this.panes, b.x, b.y, rot, cx, cz);
    place(k.halos, this.halos, b.x, b.y, rot, cx, cz);
    for (const v of k.haloUv) this.haloUv.push(v);
    this.glows.push(g);
  }
  /** Puts a body into the part of town that its middle (mx, my) lies in. */
  private add(k: Kit, x: number, z: number, rot: number, cx: number, cz: number, mx: number, my: number) {
    const key = `${Math.floor((mx - this.plan.origin[0]) / PART)},${Math.floor((my - this.plan.origin[1]) / PART)}`;
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { pos: [], nor: [], col: [], uv: [] }));
    pour(k, p, x, z, rot, cx, cz);
  }
  private show(m: THREE.Mesh) {
    m.position.set(this.x, 0, this.y);
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    this.group.add(m);
  }
  /** Every lit window in one mesh and every halo in another; a house's brightness is in its corners' alpha. */
  private lights() {
    const { pane, halo } = glowMaterials();
    const make = (pos: number[], uv: number[] | null, mat: THREE.MeshBasicMaterial, order: number) => {
      const g = new THREE.BufferGeometry(), n = pos.length / 3;
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(n * 3), 3, true));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv ?? new Float32Array(n * 2), 2));
      const c = new THREE.BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true);
      c.usage = THREE.DynamicDrawUsage;
      g.setAttribute('color', c);
      mat.vertexColors = true;
      mat.opacity = 1;
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = order;
      m.visible = false;
      m.frustumCulled = false; // what is not drawn is not sent either, and the changes would pile up
      this.show(m);
      return m;
    };
    if (this.panes.length) this.pane = make(this.panes, null, pane, 2);
    if (this.halos.length) this.halo = make(this.halos, this.haloUv, halo, 3);
  }

  /** Windows after dusk (`k`, 0 by day), each house lighting up in its own time and flickering a little. */
  light(k: number, seconds: number) {
    const on = k > 0.01;
    for (const m of [this.pane, this.halo]) if (m) m.visible = on;
    if (!on) return;
    for (const g of this.glows) {
      const v = Math.round(255 * shopLight(this.x + g.x, this.y + g.y, k, seconds));
      if (Math.abs(v - g.was) < 3) continue; // a step nobody sees
      g.was = v;
      this.dim(this.pane, g.pane, g.panes, v);
      this.dim(this.halo, g.halo, g.halos, v);
    }
  }
  private dim(m: THREE.Mesh | null, from: number, n: number, v: number) {
    if (!m || !n) return;
    const c = m.geometry.getAttribute('color') as THREE.BufferAttribute, a = c.array as Uint8Array;
    for (let i = from; i < from + n; i++) a[i * 4 + 3] = v;
    c.addUpdateRange(from * 4, n * 4);
    c.needsUpdate = true;
  }

  /** Whether somebody whose feet are at (x, y) is out of sight behind a house. */
  hidden(x: number, y: number): boolean {
    for (const b of this.hides) if (behind(b.d, b.x, b.y, b.w, b.h, x, y)) return true;
    return false;
  }
  /** How high (screen tiles) the building on a plot or a prop stands: names hang over it. */
  top(id: string): number | undefined {
    return this.tops.get(id);
  }

  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of [this.pane, this.halo]) (m?.material as THREE.Material | undefined)?.dispose();
    this.group.removeFromParent();
  }
}
