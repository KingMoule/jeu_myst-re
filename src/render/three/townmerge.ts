/**
 * The town's buildings merged into a few meshes: one per kind of surface (vertex-coloured walls, boards and stones;
 * the roofs; the house fronts, which share one facade atlas (atlas.ts); the window panes; their halos) instead of a
 * few per building, so the whole town is a handful of draw calls. What stays apart is what has no twin to share with.
 *
 * A building that turns see-through (the player behind it) gets its own meshes back for the while, and its share of
 * the merged meshes collapses to nothing. Window glows stay merged: each building's panes carry their brightness in
 * their vertex alpha.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One building's part of a merged mesh: its vertex range, and the positions to put back. */
interface Share {
  mesh: THREE.Mesh;
  m: number;
  start: number;
  count: number;
  src: Float32Array;
}
/** One building's window panes (or halos) in a merged glow mesh; `k` is the material's own glow strength. */
interface Glow {
  m: number;
  start: number;
  count: number;
  k: number;
  a: number;
}

/**
 * What a mesh can merge with: meshes drawn the same way (material and its settings, shadow flags, draw order) with
 * the same vertex layout. Null when it should stay on its own.
 */
export function mergeKey(m: THREE.Mesh): string | null {
  const mat = m.material;
  if (Array.isArray(mat) || m.morphTargetInfluences) return null;
  const mt = mat as THREE.MeshLambertMaterial;
  const attrs = Object.entries(m.geometry.attributes)
    .map(([k, a]) => `${k}:${a.itemSize}:${(a as THREE.BufferAttribute).array?.constructor.name}`)
    .sort()
    .join(',');
  return [
    mt.type, mt.map?.uuid ?? '-', mt.vertexColors ? 1 : 0, mt.side, mt.color?.getHexString() ?? '-', mt.blending,
    mt.transparent ? 1 : 0, mt.opacity, mt.depthWrite ? 1 : 0, mt.fog ? 1 : 0, mt.userData.glow ?? 0,
    m.castShadow ? 1 : 0, m.receiveShadow ? 1 : 0, m.renderOrder, attrs,
  ].join('|');
}

export class MergedTown {
  /** The merged meshes (add them to the scene). */
  readonly meshes: THREE.Mesh[] = [];
  private glowMeshes: THREE.Mesh[] = [];
  /** Per building: its shares of the merged meshes, its glows, and whether it has its own meshes back. */
  private shares: Share[][] = [];
  private glows: Glow[][] = [];
  private own: boolean[] = [];

  /** `buildings`: the built models, in the order later calls refer to them by. */
  constructor(buildings: THREE.Object3D[]) {
    const groups = new Map<string, { mesh: THREE.Mesh; b: number }[]>();
    buildings.forEach((o, b) => {
      this.shares.push([]);
      this.glows.push([]);
      this.own.push(false);
      o.updateMatrixWorld(true);
      o.traverse((x) => {
        const mesh = x as THREE.Mesh;
        if (!mesh.isMesh) return;
        const key = mergeKey(mesh);
        if (key === null) return;
        let g = groups.get(key);
        if (!g) groups.set(key, (g = []));
        g.push({ mesh, b });
      });
    });
    for (const list of groups.values()) {
      const first = list[0].mesh;
      const glow = !!(first.material as THREE.Material).userData.glow;
      // one of a kind: nothing to gain (window glows still merge, to be driven the same way)
      if (list.length < 2 && !glow) continue;
      // baked in world space, as plain triangles
      const geos = list.map(({ mesh }) => {
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        g.applyMatrix4(mesh.matrixWorld);
        // glows: white vertex colours whose alpha carries each building's brightness
        if (glow) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 4).fill(1), 4));
        return g;
      });
      const counts = geos.map((g) => g.getAttribute('position').count);
      const geo = mergeGeometries(geos);
      for (const g of geos) g.dispose();
      if (!geo) continue;
      geo.computeBoundingSphere();
      const mat = (first.material as THREE.Material).clone();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      mesh.renderOrder = first.renderOrder;
      const m = this.meshes.push(mesh) - 1;
      if (glow) {
        (mat as THREE.MeshBasicMaterial).vertexColors = true;
        mat.opacity = 1;
        mat.visible = true;
        mesh.visible = false;
        this.glowMeshes.push(mesh);
      }
      const pos = geo.getAttribute('position').array as Float32Array;
      let start = 0;
      list.forEach(({ mesh: own, b }, j) => {
        const count = counts[j];
        if (glow) this.glows[b].push({ m, start, count, k: (own.material as THREE.Material).userData.glow as number, a: 1 });
        else this.shares[b].push({ mesh: own, m, start, count, src: pos.slice(start * 3, (start + count) * 3) });
        // the merged mesh draws it from now on
        own.visible = false;
        start += count;
      });
    }
  }

  /** Give building `b` its own meshes back (while it fades: they have their own materials), or take them back. */
  setOwn(b: number, own: boolean) {
    if (this.own[b] === own) return;
    this.own[b] = own;
    for (const s of this.shares[b]) {
      s.mesh.visible = own;
      const pos = this.meshes[s.m].geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      // collapsed, its triangles draw nothing
      if (own) arr.fill(0, s.start * 3, (s.start + s.count) * 3);
      else arr.set(s.src, s.start * 3);
      pos.addUpdateRange(s.start * 3, s.count * 3);
      pos.needsUpdate = true;
    }
  }

  /** Whether the windows glow at all (they stay hidden by day). */
  showGlow(on: boolean) {
    for (const m of this.glowMeshes) m.visible = on;
  }

  /** Building `b`'s window brightness (its panes' opacity, times each material's own glow strength). */
  setGlow(b: number, a: number) {
    for (const g of this.glows[b]) {
      const v = a * g.k;
      if (v === g.a) continue;
      g.a = v;
      const col = this.meshes[g.m].geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = g.start; i < g.start + g.count; i++) col.setW(i, v);
      col.needsUpdate = true;
    }
  }
}
