/**
 * Shaders ahead of use. The browser compiles a material's shader the first time something wearing it is drawn, and the
 * frame waits for it: 5 to 25 ms each, 194 ms in one frame when a town's houses came into view. World3D builds one
 * stand-in of every look it can draw (`lookStandIns`), hands them to `ShaderWarm` with its first frame, and they compile
 * on the graphics driver's own threads; once ready each is drawn once, shrunk to nothing, so the shadow pass's shaders
 * and the last of the set-up are done as well. The stand-ins are kept (off the scene): three.js drops a shader with the
 * last material that uses it.
 *
 * A look that is new to the 3D view (another kind of material, or the same on another kind of mesh) needs its stand-in
 * here: `node scripts/realmprof.mjs --trace 14` names every shader compiled while playing.
 */
import * as THREE from 'three';
import { frontMaterial, glowMaterials, roofMaterial, solidMaterial } from './buildings3d';
import { kitMaterial } from './kit/material';

/** The materials World3D makes on demand, as it makes them. */
export interface LookSource {
  /** The rigid sprite material (instanced). */
  sprite: THREE.Material;
  /** The swaying one and its shadow material (instanced). */
  sway: { mat: THREE.Material; depth: THREE.Material };
  /** The batches of few-of-a-kind models (mixed.ts), rigid and swaying. */
  mixed: THREE.BatchedMesh;
  mixedSway: THREE.BatchedMesh;
  /** A see-through model's material, and the swaying one. */
  ghost: THREE.Material;
  ghostSway: THREE.Material;
  beam: THREE.Material;
  /** Terrain chunks: plain ground, and ground with lava. */
  ground: THREE.Material[];
}

const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

/** One triangle with every attribute the looks read (`alpha`: vertex colours with an alpha, like the town's glows). */
function speck(alpha = false): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const set = (k: string, size: number, v: number) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * size).fill(v), size));
  set('position', 3, 0);
  set('normal', 3, 1);
  set('uv', 2, 0);
  set('color', alpha ? 4 : 3, 1);
  set('frost', 1, 0);
  set('lava', 1, 0);
  return g;
}

/** One stand-in of every look drawn on demand: real materials on the same kinds of mesh, all of them invisible. */
export function lookStandIns(s: LookSource): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const plain = speck();
  const add = (m: THREE.Mesh, casts: boolean) => {
    m.castShadow = casts;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.matrix.copy(NOWHERE);
    m.visible = false;
    out.push(m);
    return m;
  };
  const instanced = (mat: THREE.Material, depth?: THREE.Material) => {
    const m = new THREE.InstancedMesh(plain, mat, 1);
    m.setMatrixAt(0, NOWHERE);
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    if (depth) m.customDepthMaterial = depth;
    add(m, true);
  };
  const batched = (b: THREE.BatchedMesh) => {
    const m = new THREE.BatchedMesh(1, 3, 0, b.material);
    const id = m.addInstance(m.addGeometry(plain));
    m.setMatrixAt(id, NOWHERE);
    m.setColorAt(id, new THREE.Color(1, 1, 1));
    if (b.customDepthMaterial) m.customDepthMaterial = b.customDepthMaterial;
    add(m, true);
  };
  instanced(s.sprite);
  instanced(s.sway.mat, s.sway.depth);
  batched(s.mixed);
  batched(s.mixedSway);
  add(new THREE.Mesh(plain, s.ghost), true);
  add(new THREE.Mesh(plain, s.ghostSway), true).customDepthMaterial = s.sway.depth;
  add(new THREE.Mesh(plain, s.beam), false);
  for (const g of s.ground) add(new THREE.Mesh(plain, g), false);
  // houses: solid, and see-through while the player stands behind them (a see-through solid is the ghost's look)
  const map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  map.needsUpdate = true;
  const seen = (m: THREE.Material) => ((m.transparent = true), m);
  for (const m of [frontMaterial(map), roofMaterial(map), solidMaterial(), seen(frontMaterial(map)), seen(roofMaterial(map))]) add(new THREE.Mesh(plain, m), true);
  // towns built from the kit: one look, with the porthole in it (it never turns see-through)
  add(new THREE.Mesh(plain, kitMaterial(map)), true);
  // their windows' glow, one house's own and the merged town's (townmerge.ts: brightness in the vertex colours' alpha)
  const lit = speck(true);
  for (const m of Object.values(glowMaterials())) {
    m.visible = true;
    add(new THREE.Mesh(plain, m), false);
    const merged = m.clone();
    merged.vertexColors = true;
    add(new THREE.Mesh(lit, merged), false);
  }
  // unlit plain colour: a rune, a well's water
  add(new THREE.Mesh(plain, new THREE.MeshBasicMaterial()), false);
  return out;
}

/** Stand-ins drawn per frame once their shaders are ready. */
export const WARM_PER_FRAME = 1;
/** Frames to wait for the driver before drawing them anyway (a browser that cannot tell when it is done). */
export const WARM_PATIENCE = 600;

/** Brings the stand-ins through: compiled together, waited for without a stall, drawn once each, then off the scene. */
export class ShaderWarm {
  private at = -1;
  private waited = 0;
  private shown: THREE.Mesh[] = [];
  done = false;

  constructor(readonly looks: THREE.Mesh[]) {}

  /** Whether its compiling was asked for. */
  get started(): boolean {
    return this.at >= 0;
  }

  /** Before each frame's draw. `compile` starts every shader of the scene; `ready` tells when the driver has them all. */
  step(scene: THREE.Object3D, compile: () => void, ready: () => boolean) {
    if (this.done) return;
    if (this.at < 0) {
      for (const m of this.looks) scene.add(m);
      compile();
      this.at = 0;
      return;
    }
    if (this.at === 0 && !ready() && ++this.waited < WARM_PATIENCE) return;
    for (const m of this.shown) scene.remove(m);
    this.shown = this.looks.slice(this.at, (this.at += WARM_PER_FRAME));
    for (const m of this.shown) m.visible = true;
    if (!this.shown.length) this.done = true;
  }
}
