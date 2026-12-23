/**
 * The 3D view's sheen over the Hollow Stair's pools (render/stairpools.ts): one mesh for all of a floor's pools, one
 * draw call, none above ground or with no pool in view. The pools' dark water is in the ground art; this sheet mirrors
 * the lights there are (the carried torch, the braziers) as broken streaks on the art's pixel grid.
 */
import * as THREE from 'three';
import type { DelveFloor } from '../../game/dungeon';
import { POOL_GRAIN, poolRuns, stairPools, type StairPool } from '../stairpools';

/** The sheet's height: over the floor, under the ground marks (which are drawn after it). */
const SHEET_Y = 0.015;
const NONE: readonly StairPool[] = [];

/** The water under the lights ("r,g,b"): the painted pools' cool dark, lifted, as the warm light takes most of the blue. */
export function sheetColor(f: DelveFloor): string {
  const t = f.biome.def.torch.split(',').map(Number);
  return [20, 84, 128].map((c, i) => Math.round(c + t[i] * 0.06)).join(',');
}

/** The sheet's shape: each run of water blocks as a quad (`wet`: how much of the sheet's opacity it takes). */
export function sheetGeometry(f: DelveFloor): THREE.BufferGeometry {
  const pos: number[] = [];
  const wet: number[] = [];
  const idx: number[] = [];
  for (const p of stairPools(f))
    poolRuns(f, p, (a, b, y, k) => {
      if (k < 2) return;
      const n = wet.length;
      const [x0, x1, z0, z1] = [a / POOL_GRAIN, b / POOL_GRAIN, y / POOL_GRAIN, (y + 1) / POOL_GRAIN];
      pos.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x1, 0, z0);
      const v = k === 3 ? 1 : 0.6;
      wet.push(v, v, v, v);
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('wet', new THREE.Float32BufferAttribute(wet, 1));
  g.setIndex(idx);
  return g;
}

function sheetMaterial(uTime: { value: number }) {
  const mat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.34, roughness: 0.34, metalness: 0, depthWrite: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPoolT = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float wet;\nvarying float vWet;\nvarying vec2 vPoolP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wet;\nvPoolP = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat poolLean = 0.0;\nuniform float uPoolT;\nvarying float vWet;\nvarying vec2 vPoolP;')
      // lit once per art pixel: the light is met at the pixel's middle
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
vec2 pp = (floor(vPoolP * 16.0) + 0.5) / 16.0;
vec3 poolView = -(viewMatrix * vec4(pp.x, ${SHEET_Y.toFixed(3)}, pp.y, 1.0)).xyz;
#define vViewPosition poolView`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vWet;')
      // all but still: each short dash of pixels leans a little its own way, slowly, so a light breaks into a streak
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec2 dash = floor(vec2(pp.x * 16.0 / 3.0, pp.y * 16.0));
  float seed = fract(sin(dot(mod(dash, 512.0), vec2(12.9898, 78.233))) * 43758.5453);
  poolLean = sin(uPoolT * 0.6 + seed * 6.2832);
  float lean = poolLean;
  float swell = sin(pp.y * 5.0 + sin(pp.x * 1.7) + uPoolT * 0.35);
  normal = normalize(normal + (viewMatrix * vec4(lean * 0.05, 0.0, lean * 0.13 + swell * 0.07, 0.0)).xyz);
}`,
      )
      // in steps, and never a glare
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{
  vec3 sp = reflectedLight.directSpecular;
  float l = max(sp.r, max(sp.g, sp.b));
  float q = min(floor(l * 14.0 + 0.5) / 14.0, 0.6);
  // the dashes that lean to the eye give back a little of whatever light falls there, wherever its source is
  float glint = smoothstep(0.86, 0.98, poolLean) * step(0.9, vWet);
  vec3 lit = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.002));
  reflectedLight.directSpecular = (l > 0.0 ? sp / l * q : sp) + min(lit * vec3(0.17, 0.25, 0.33), vec3(0.26)) * glint;
}`,
      )
      // a glint hides the stone under it
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = min(1.0, gl_FragColor.a + dot(reflectedLight.directSpecular, vec3(0.8)));');
  };
  mat.customProgramCacheKey = () => 'stair-pool';
  return mat;
}

export class PoolSheet {
  private readonly time = { value: 0 };
  private readonly mat = sheetMaterial(this.time);
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
  /** Draws the look once ahead of use (shaderwarm.ts). */
  readonly standIn: THREE.Mesh;
  private pools = NONE;

  constructor() {
    this.mesh.position.y = SHEET_Y;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    this.mesh.receiveShadow = true;
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['wet', 1]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * n), n));
    this.standIn = new THREE.Mesh(g, this.mat);
    this.standIn.receiveShadow = true;
    this.standIn.frustumCulled = false;
    this.standIn.visible = false;
  }

  /** Another map: the pools of `f`, or none (above ground). */
  set(f: DelveFloor | null) {
    this.mesh.geometry.dispose();
    this.pools = f ? stairPools(f) : NONE;
    if (!f || !this.pools.length) return;
    this.mesh.geometry = sheetGeometry(f);
    this.mat.color.set(`rgb(${sheetColor(f)})`);
  }

  /** Each frame, over the view (x0, y0)-(x1, y1). `on`: false leaves the painted pools bare (the lowest quality);
   * `calm`: the water lies quite still (reduced motion). */
  update(dt: number, on: boolean, calm: boolean, x0: number, y0: number, x1: number, y1: number) {
    let seen = false;
    if (on) for (const p of this.pools) if (p.x + p.rx * 1.2 > x0 && p.x - p.rx * 1.2 < x1 && p.y + p.ry * 1.2 > y0 && p.y - p.ry * 1.2 < y1) seen = true;
    this.mesh.visible = seen;
    if (seen && !calm) this.time.value = (this.time.value + dt) % 1256.637; // whole turns of both waves
  }
}
