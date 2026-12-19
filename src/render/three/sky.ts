/**
 * What falls and drifts over the 3D view (the rules are weather.ts's, unit-tested):
 *  - the Greyrun's drizzle: one sheet of thin streaks (two triangles each) whose places, fall and slant are all worked
 *    out in its vertex shader from a seed per streak, the clock and the wind: no per-frame work on the CPU beyond a
 *    few uniforms, one draw call. The streaks keep their place in the world (a box around the view, wrapped), fall
 *    downwind and vanish into the ground (depth-tested);
 *  - the cloud shadows: one plane over the view that darkens what lies under a soft two-octave noise drifting downwind,
 *    drawn without depth test right after the water (so standing things, the water and the ground all pass into
 *    shade, and the ground marks, ripples and rain stay crisp over it). Its noise is a small tileable texture made once.
 */
import * as THREE from 'three';
import { CLOUD, RAIN_AIR } from './weather';

/** Most streaks the sheet holds (a far zoom on a big screen: fewer per tile, never more draw work than this). */
export const RAIN_MAX = 2400;
/** The rain's box grows in steps of this many tiles (a smooth zoom does not shuffle the streaks every frame). */
const BOX_STEP = 4;

const RAIN_VS = /* glsl */ `
uniform vec2 uCam;
uniform vec2 uBox;
uniform vec2 uRes;
uniform float uTime;
uniform float uLean;
uniform float uPx;
attribute vec4 seed;
attribute vec2 corner;
varying float vA;
void main() {
  float sp = ${RAIN_AIR.speed.toFixed(3)} * (0.8 + 0.4 * seed.w);
  float cyc = seed.z + uTime * sp / ${RAIN_AIR.fall.toFixed(3)};
  float k = floor(cyc);
  float ph = cyc - k;
  // a new place every fall (no streak falls down the same column twice in a row), kept in the world: wrapped into the
  // box around the view, so the rain does not slide when the view moves
  vec2 s = fract(seed.xy + k * vec2(0.6180339, 0.7548776));
  vec2 lo = uCam - uBox * 0.5;
  vec2 p = lo + mod(s * uBox - lo, uBox);
  float fallen = ph * ${RAIN_AIR.fall.toFixed(3)};
  float y = ${(RAIN_AIR.fall - 0.25).toFixed(3)} - fallen;
  vec3 dir = normalize(vec3(uLean, -1.0, 0.0));
  vec3 head = vec3(p.x + uLean * fallen, y, p.y);
  vec3 tail = head - dir * ${RAIN_AIR.len.toFixed(3)} * (0.7 + 0.6 * seed.w);
  vec4 h = projectionMatrix * viewMatrix * vec4(head, 1.0);
  vec4 t = projectionMatrix * viewMatrix * vec4(tail, 1.0);
  vec4 c = corner.y > 0.5 ? t : h;
  // a thin quad across the streak's line on screen, uPx pixels wide whatever the zoom
  vec2 sd = (t.xy / t.w - h.xy / h.w) * uRes;
  vec2 n = normalize(vec2(-sd.y, sd.x) + vec2(1e-5, 0.0));
  c.xy += n * corner.x * uPx / uRes * c.w;
  gl_Position = c;
  // bright at the head, faint at the tail; eased in at the top of the fall
  vA = (1.0 - 0.8 * corner.y) * smoothstep(0.0, 0.12, ph) * (0.6 + 0.4 * seed.w);
}`;

const RAIN_FS = /* glsl */ `
uniform vec3 uTint;
uniform float uAlpha;
varying float vA;
void main() {
  gl_FragColor = vec4(uTint, uAlpha * vA);
}`;

/** The drizzle's sheet of streaks (one draw call). */
export class RainSheet {
  readonly mesh: THREE.Mesh;
  private u = {
    uCam: { value: new THREE.Vector2() },
    uBox: { value: new THREE.Vector2(48, 40) },
    uRes: { value: new THREE.Vector2(1280, 720) },
    uTime: { value: 0 },
    uLean: { value: RAIN_AIR.lean },
    uPx: { value: RAIN_AIR.px },
    uTint: { value: new THREE.Color(0.8, 0.85, 0.92) },
    uAlpha: { value: 0 },
  };

  constructor() {
    const seed = new Float32Array(RAIN_MAX * 16);
    const corner = new Float32Array(RAIN_MAX * 8);
    const index = new Uint16Array(RAIN_MAX * 6);
    // a fixed little generator (cosmetic): the same rain in every session, no Math.random
    let r = 0x2f6b1d;
    const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < RAIN_MAX; i++) {
      const a = rnd();
      const b = rnd();
      const c = rnd();
      const d = rnd();
      for (let v = 0; v < 4; v++) {
        const o = (i * 4 + v) * 4;
        seed[o] = a;
        seed[o + 1] = b;
        seed[o + 2] = c;
        seed[o + 3] = d;
        corner[(i * 4 + v) * 2] = v & 1 ? 1 : -1;
        corner[(i * 4 + v) * 2 + 1] = v >> 1;
      }
      const q = i * 4;
      index.set([q, q + 1, q + 2, q + 2, q + 1, q + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    // three.js needs a position attribute to draw; the shader places every vertex itself
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RAIN_MAX * 12), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    geo.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3; // over the ground marks
    this.mesh.matrixAutoUpdate = false;
  }

  /**
   * This frame's rain: `k` its strength (0..1, the season's fade), the view's centre and its ground span in tiles,
   * `share` of the streaks (rainShare), the wind's `lean`, `night` (0..1), the drawing buffer's size and a streak's
   * width in its pixels.
   */
  update(k: number, camX: number, camY: number, spanX: number, spanY: number, time: number, lean: number, share: number, night: number, resX: number, resY: number, px: number) {
    const on = k > 0.01;
    this.mesh.visible = on;
    if (!on) return;
    const u = this.u;
    // the box covers the view and, toward the camera, the ground under the streaks still high in the air
    const bx = Math.ceil((spanX + 2) / BOX_STEP) * BOX_STEP;
    const by = Math.ceil((spanY + RAIN_AIR.fall * 0.84 + 2) / BOX_STEP) * BOX_STEP;
    u.uBox.value.set(bx, by);
    u.uCam.value.set(camX, camY + RAIN_AIR.fall * 0.4);
    u.uRes.value.set(Math.max(1, resX), Math.max(1, resY));
    // the clock wrapped (every streak's cycle restarts unseen in the rain) so the shader's floats stay precise
    u.uTime.value = time % 900;
    u.uLean.value = lean;
    u.uPx.value = px;
    // pale grey-blue by day, a dim moonlit blue at night
    u.uTint.value.setRGB(0.84 - 0.38 * night, 0.88 - 0.34 * night, 0.95 - 0.25 * night);
    u.uAlpha.value = (0.5 - 0.12 * night) * k;
    const n = Math.min(RAIN_MAX, Math.round(bx * by * RAIN_AIR.density * share));
    this.mesh.geometry.setDrawRange(0, n * 6);
  }

  /** Streaks drawn this frame (stats). */
  get count(): number {
    return this.mesh.visible ? this.mesh.geometry.drawRange.count / 6 : 0;
  }
}

// ------------------------------------------------------------------ cloud shadows

/** Texels across the cloud noise (tileable, made once). */
const NOISE = 128;

/**
 * A soft tileable noise (0..255 in every channel): three octaves of smooth value noise on lattices that divide the
 * texture, so it wraps without a seam.
 */
export function cloudNoise(size = NOISE): Uint8Array {
  let r = 0x51ed27;
  const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296);
  const acc = new Float32Array(size * size);
  for (const [cells, w] of [[4, 0.6], [8, 0.28], [16, 0.12]] as const) {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    const at = (x: number, y: number) => g[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)];
    const ease = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const fy = (y / size) * cells;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = ease(fx - ix);
        const ty = ease(fy - iy);
        const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
        const bot = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
        acc[y * size + x] += (top + (bot - top) * ty) * w;
      }
  }
  // stretched to the full range, so the thresholds mean the same share of sky whatever the draw
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of acc) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < acc.length; i++) {
    const v = Math.round(((acc[i] - lo) / Math.max(1e-6, hi - lo)) * 255);
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  return out;
}

const CLOUD_VS = /* glsl */ `
varying vec2 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const CLOUD_FS = /* glsl */ `
uniform sampler2D uTex;
uniform vec2 uOff;
uniform vec2 uBand;
uniform float uK;
varying vec2 vP;
void main() {
  vec2 p = vP - uOff;
  float n = texture2D(uTex, p / ${CLOUD.scale.toFixed(1)}).r * 0.7
          + texture2D(uTex, (vP - uOff * 1.5).yx / ${(CLOUD.scale / 2).toFixed(1)} + vec2(0.37, 0.61)).r * 0.3;
  float a = smoothstep(uBand.x, uBand.y, n) * uK;
  // a cool shade, never black
  gl_FragColor = vec4(0.02, 0.035, 0.07, a);
}`;

/** The cloud shadows' plane (one draw call by day, none at night or below ground). */
export class CloudShade {
  readonly mesh: THREE.Mesh;
  private tex: THREE.DataTexture;
  private u: { uTex: { value: THREE.Texture }; uOff: { value: THREE.Vector2 }; uBand: { value: THREE.Vector2 }; uK: { value: number } };

  constructor() {
    this.tex = new THREE.DataTexture(cloudNoise(), NOISE, NOISE, THREE.RGBAFormat);
    this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.u = { uTex: { value: this.tex }, uOff: { value: new THREE.Vector2() }, uBand: { value: new THREE.Vector2(CLOUD.lo, CLOUD.hi) }, uK: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, transparent: true, depthWrite: false, depthTest: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // after the water (1) and its ripples (1.5), before the ground marks (2) and the rain (3)
    this.mesh.renderOrder = 1.7;
  }

  /**
   * This frame's shadows: `k` their strength (cloudShade), `ox`/`oy` the wrapped travel (cloudWrap), `wet` how far the
   * Greyrun's heavier sky has come in (0..1), the view's centre and a size that covers all of it (tiles).
   */
  update(k: number, ox: number, oy: number, wet: number, camX: number, camY: number, size: number) {
    const on = k > 0.003;
    this.mesh.visible = on;
    if (!on) return;
    this.u.uK.value = k;
    this.u.uOff.value.set(ox, oy);
    this.u.uBand.value.set(CLOUD.lo + (CLOUD.rainLo - CLOUD.lo) * wet, CLOUD.hi + (CLOUD.rainHi - CLOUD.hi) * wet);
    this.mesh.position.set(camX, 0, camY);
    this.mesh.scale.set(size, 1, size);
  }
}
