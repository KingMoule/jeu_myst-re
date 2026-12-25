/**
 * The 3D view (WebGL, Three.js). It sits under the 2D canvas, which keeps drawing the overlays (names, bars, text,
 * effects) at positions projected through this camera. What it draws:
 *  - terrain chunks: a height-shaped mesh (shores slope into water, walls stand up) wearing the 2D tile art;
 *  - a glossy water sheet (shore foam, ripples: water.ts), glowing lava, town buildings (buildings3d.ts, merged into
 *    a few meshes by townmerge.ts), and
 *  - every sprite the 2D code draws through Renderer.drawSprite, turned into a voxel model (voxel.ts) and instanced;
 *    models drawn only a few times in a frame (adventurers, held tools) share one batched draw call (mixed.ts).
 * So anything new drawn with drawSprite shows up in 3D with no extra work.
 */
import * as THREE from 'three';
// TODO(R1.7): the solo world's terrain and water fields span the whole map; a chunked realm's are made per chunk or window
import { delveEntrance, type DelveFloor } from '../../game/dungeon';
import { MAP_H, MAP_W, T, soloMap, type Station, type World } from '../../game/world';
import type { GameWorld } from '../../game/worldlike';
import type { Glint, Ink } from '../nightglint';
import { atlasFronts, buildStation, castsContactShade, chimneyOf, hidesPlayer, type Look } from './buildings3d';
import { CHUNK, PITCH, TS, VS } from './consts';
import { bend, type Down, type Pose } from '../bodylang';
import { PX, ROLL, TURN, UP, castModel, forgetVoxels, voxelModel, type Stand, type VoxelModel, type VoxelOpts } from './voxel';
import { Debris, type BurstOpts } from './debris';
import { qualityStep } from './quality';
import { FEW, MixedBatch } from './mixed';
import { SwingTrails } from './trails';
import { lookStandIns, ShaderWarm } from './shaderwarm';
import { GrassTufts, TUFT_DRY, TUFT_LEAN, TUFT_SWAY, tuftDensity, tuftKind, tuftZoomK, type TuftGround } from './grass';
import { GroundLayer } from './groundlayer';
import type { TownMarks } from '../townmarks';
import { MergedTown } from './townmerge';
import { KitTown, TOWN_REACH } from './kittown';
import { kitMaterial, movePort, portOpen } from './kit/material';
import { kitSheet } from './kit/sheet';
import { townGround } from '../townground';
import { onCutGround } from '../kiln';
import { windowGlow, type Daylight } from '../daylight';
import { shopLight } from '../towncraft';
import { PoolSheet } from './poolsheet';
import { LOOK_NAMES } from '../realmlooks';
import { cragMesh, cragPlan, cragTop, cragUnits, type Corner as CragCorner } from '../crag';
import { SOFT } from '../groundedge';
import { mountainAt, RIMES } from '../groundpaint';
import { blockHeight, cornerHeight, groundOn, lavaPools, RipplePool, SHORE_DEPTH, SHORE_RES, ticks, WATER_Y, waterField, windowSteps, type LavaPool, type WindowField } from './water';
import {
  CLOUD, cloudShade, cloudStep, cloudWrap, fadeStep, frostOn, frostStep, frostTarget, GROUND_LIFT, RAIN_AIR, rainFalls, rainLean, RAIN_LIFE, rainShare, SNOW_AIR, snowFalls, snowShare, RAIN_SPAN_X, RAIN_SPAN_Y, rainOn,
  rainRingRate, WADE_WATER, wadeKind, WAKES, wakeRate,
} from './weather';
import { CloudShade, RainSheet, SnowSheet } from './sky';

/** Lamps and braziers that get a real light (the nearest to the view centre); the rest only glow. */
const LAMP_LIGHTS = 4;
/** The carried torch's shadow light below ground: its height (world units) and the half-angle of its cone. */
const TORCH_H = 2.2;
const TORCH_CONE = 1.4;

/**
 * Whether the carried torch casts shadows: below ground, while the adaptive quality still allows shadows. It takes
 * over from the sun's shadow there (no sun below), so the frame keeps a single shadow pass.
 */
export const torchShadows = (delve: boolean, quality: number) => delve && quality >= 1;

/** Seconds between two embers rising from the `n` flames in view (about two a second each, a busy room capped). */
export const emberEvery = (n: number) => (n <= 0 ? Infinity : Math.max(0.06, 0.5 / n));

export interface Host3D {
  /** The game's map: solo's World, a Hollow Stair floor, or a chunked realm's (R1.5: drawn without the solo-only
   * whole-map passes; R1.7 brings back its grass tufts and contact shade from its chunks, and its water's shore field is
   * a window round the view. TODO(R1.7+): a chunked realm's lava pools, falling leaves). */
  readonly world: GameWorld;
  /** The Hollow Stair's floor while `world` is one: its pools take their sheen from it (poolsheet.ts). */
  floor?(): DelveFloor | null;
  /** Ground texture of a chunk (tiles + what lies flat under stations). */
  ground(cx: number, cy: number): HTMLCanvasElement;
  /** The same picture, painted a few rows at a time. */
  groundSteps(cx: number, cy: number): Generator<void, HTMLCanvasElement>;
  /** The whole map, one pixel per tile in its plain colour: stands in for chunks still loading (none on a chunked realm). */
  overview?(): HTMLCanvasElement | undefined;
  /**
   * A chunked realm (R1.7): is the ground terrain chunk (cx, cy) reads in memory? Those that are not stand in, flat, in
   * the colours of `standInWindow` (one pixel a tile over `w` x `h` tiles from (x0, y0); `key` changes with its pixels).
   */
  chunkReady?(cx: number, cy: number): boolean;
  standInWindow?(missing: readonly (readonly [number, number, number])[]): { c: HTMLCanvasElement; x0: number; y0: number; w: number; h: number; key: string } | undefined;
  /** A station's 2D art, padded (see buildings3d FACADE_PAD_*). */
  facade(st: Station): HTMLCanvasElement;
  look(st: Station): Look;
}

const FOV = 30;
const BOTTOM = -0.5;
/** Terrain chunks kept loaded beyond the ones in view (recently seen ones, for panning back). */
const MAX_CHUNKS = 64;
/** Milliseconds of terrain chunks built in a frame (after the first one), and how many at most. */
const CHUNK_MS = 3;
/** Milliseconds of a town's houses built in a frame while it comes into reach. */
const RAISE_MS = 2;
const CHUNKS_A_FRAME = 3;
/** One chunk just outside the view is built every this many frames, so a walk or a zoom finds them ready. */
const AHEAD_EVERY = 4;
const GROUND_RES = 2; // ground texture upscale: crisp tile art under linear filtering
/** Tiles a chunked realm's shore field reaches past the view each way. */
const SHORE_MARGIN = 16;
/** Ripples alive at once (one draw call): fishing spots, fish rising, wakes, rain rings and puddles. */
export const RIPPLES = 128;
/** Light pools (lanterns at night) drawn per frame as instanced quads; more than this in view are left out. */
export const LIGHT_POOLS = 160;
/** Contact shades there is room for at first (`World3D.shade`): the room doubles when a view holds more. */
const SHADES = 256;
/** One look of light pool on the ground (`World3D.lightPool`): its instanced quads and how many are drawn this frame. */
interface LightPools {
  mesh: THREE.InstancedMesh;
  alpha: THREE.InstancedBufferAttribute;
  n: number;
  /** Coloured per pool (a white disc times the colour). */
  tinted: boolean;
  /** How many it has room for. */
  cap: number;
}
/** The layer of what only the sun's shadow camera sees (the terrain's shadow casters). */
const CASTER_LAYER = 1;

/** Things held in a hand: thin, and no contact shading (their lowest pixel is not on the ground). */
const HELD: VoxelOpts = { maxHalf: 1, ao: false };
/** How far (tiles) a motion trail is pulled toward the camera, so the body it sweeps across never hides it. */
const TRAIL_PULL = 0.45;

/** Ground-corner shading by how many of the 4 tiles around a corner stand up (walls, rocks, houses). */
const CORNER_AO = [1, 0.74, 0.62, 0.58, 0.58];
/**
 * The wind's strength at time `t` (seconds): a calm base with slow gusts, never still and never a gale. Pure, so the
 * gusts are the same in every view and testable.
 */
export function windAt(t: number): number {
  const g = Math.sin(t * 0.21) * 0.5 + Math.sin(t * 0.537 + 1.3) * 0.3 + Math.sin(t * 1.31 + 0.4) * 0.2;
  return 0.55 + 0.45 * Math.max(0, g);
}

/** Leaves the gusts shake loose per second near the view: none in calm air, up to ~5 in the strongest gusts. */
export function leafRate(wind: number, quality: number): number {
  if (quality < 1) return 0;
  return Math.max(0, wind - 0.78) * 22 * (quality >= 2 ? 1 : 0.5);
}
/**
 * A material whose (untagged) map holds sRGB colours: decode them in the shader, as three.js does for video. For a
 * canvas texture uploaded every frame, an sRGB-tagged texture is far slower to upload.
 */
export function decodeSrgbMap(sh: { fragmentShader: string }) {
  sh.fragmentShader = sh.fragmentShader.replace(
    '#include <map_fragment>',
    '#ifdef USE_MAP\n  diffuseColor *= sRGBTransferEOTF( texture2D( map, vMapUv ) );\n#endif',
  );
}

/** The water's light dashes: a cool white by day that takes the sun's warmth at dusk and dawn (`out` is set). */
export function glintColor(out: THREE.Color, sun: THREE.Color): THREE.Color {
  const m = Math.max(sun.r, sun.g, sun.b, 1e-3);
  // the sun's hue at full brightness, then halfway toward the cool day glint
  return out.setRGB(0.75 + (sun.r / m - 0.75) * 0.6, 0.86 + (sun.g / m - 0.86) * 0.6, 1.0 + (sun.b / m - 1.0) * 0.6);
}

/**
 * Marks an object (and with `deep` all of its children) as never moving again: its matrix is composed once now instead
 * of by three.js every frame. Only for things whose position, rotation and scale are set before this call and kept.
 */
export function still<T extends THREE.Object3D>(o: T, deep = false): T {
  const f = (x: THREE.Object3D) => {
    x.updateMatrix();
    x.matrixAutoUpdate = false;
  };
  if (deep) o.traverse(f);
  else f(o);
  return o;
}

type Rgb = readonly [number, number, number];
/** Oak leaves: greens with the odd yellowed one (no season known). */
const LEAF_COLORS: readonly Rgb[] = [
  [0.24, 0.5, 0.18], [0.3, 0.58, 0.2], [0.2, 0.42, 0.15], [0.62, 0.6, 0.2], [0.5, 0.36, 0.14],
];
/**
 * Falling leaves by season (index into SEASONS): fresh greens with sap-gold in the Sapwake, embers in the Cinderwane,
 * dull rain-browns in the Greyrun, and a few dry, pale ones in the Stillwhite; `rate` scales how many fall.
 */
export const SEASON_LEAVES: readonly { colors: readonly Rgb[]; rate: number }[] = [
  { colors: [[0.3, 0.62, 0.2], [0.42, 0.7, 0.22], [0.24, 0.52, 0.17], [0.78, 0.66, 0.2], [0.36, 0.6, 0.18]], rate: 0.8 },
  { colors: [[0.86, 0.42, 0.12], [0.74, 0.26, 0.1], [0.92, 0.62, 0.18], [0.55, 0.3, 0.12], [0.8, 0.5, 0.15]], rate: 1.6 },
  { colors: [[0.46, 0.4, 0.2], [0.38, 0.34, 0.22], [0.52, 0.36, 0.18], [0.34, 0.42, 0.24], [0.6, 0.5, 0.28]], rate: 1.2 },
  { colors: [[0.62, 0.54, 0.4], [0.7, 0.66, 0.56], [0.5, 0.42, 0.3], [0.82, 0.84, 0.86]], rate: 0.35 },
];
/** Season air particles per second near the view (Sapwake motes, Cinderwane ash); the Greyrun's drizzle and the
 * Stillwhite's snow fall in their own sheets (sky.ts), not as particles. */
export const SEASON_AIR = [7, 7, 0, 0];
/** The leaves of season `idx` (any integer; null: none known). */
export function leavesFor(idx: number | null): { colors: readonly Rgb[]; rate: number } {
  if (idx === null) return { colors: LEAF_COLORS, rate: 1 };
  return SEASON_LEAVES[((idx % SEASON_LEAVES.length) + SEASON_LEAVES.length) % SEASON_LEAVES.length];
}

/** A pooled see-through model (World3D.ghost): its plain material, and a swaying one made the first time it stands in
 * for swaying foliage (with its own sway strength; the wind is shared). */
type Ghost = THREE.Mesh & { plain: THREE.MeshLambertMaterial; sway: THREE.MeshLambertMaterial | null; swayU: { value: number } };

/** No steady lean: trees and bushes only wave about their rest pose. */
const NO_LEAN = { value: 0 };
/** No one parts the blades (trees, bushes): strength 0. */
/** How many feet part the grass at once (the player first, then the nearest adventurers drawn). */
export const FEET = 4;
const NO_PUSH = { value: Array.from({ length: FEET }, () => new THREE.Vector4(0, 0, 1, 0)) };
/** No frost (trees, bushes): only the grass tufts wear the Stillwhite's rime. */
const NO_FROST = { value: 0 };
/** How far (tiles) from a walker's feet grass tufts part. */
export const PART_R = 0.6;

/** A thin rime over a colour `c` (linear RGB): cooled and lifted a little, keeping its hue (a frosty green, not grey). */
const rime = (c: string) => `(${c} * vec3(0.8, 0.92, 1.12) + vec3(0.05, 0.065, 0.09))`;
/** Frost on a swaying model's vertex colours (uFrost 0..1): the light tips of the blades the most, the roots barely. */
const FROST_VERTEX = `
#if defined( USE_COLOR ) && defined( USE_INSTANCING_COLOR )
  if (uFrost > 0.0) {
    float tipK = smoothstep(0.45, 1.0, color.g);
    vColor.rgb = mix(vColor.rgb, ${rime('vColor.rgb')} + vec3(0.06, 0.07, 0.08) * tipK, uFrost * (0.3 + 0.45 * tipK));
  }
#endif
`;

/**
 * Foliage bending in the wind: each vertex moves sideways by `uSway` × (its height above the model's base)², with a
 * phase from the instance's place (neighbouring trees don't move in lockstep) and the shared gusts of `uWind`.
 * `uLean` (optional, default 0) adds a steady lean downwind (+x), in units of the wave: grass tufts lean with the
 * gusts while trees only wave. The wind blows along the world's axes even through an instance turned about the
 * vertical (a mirrored tuft leans the same way as its neighbours). A lone (not instanced) mesh takes its phase and turn
 * from its own model matrix, so a see-through tree sways like the instanced one it replaces. `uFrost` (optional, default 0) pales the colours
 * toward a cool rime, the light tips the most (the grass tufts in the Stillwhite). Chains after any `onBeforeCompile`
 * the material already has (the tint glow), so both apply; every swaying material shares one shader program.
 */
export function withSway<M extends THREE.Material>(
  mat: M,
  u: { uSway: { value: number }; uWind: { value: THREE.Vector2 }; uLean?: { value: number }; uPush?: { value: THREE.Vector4[] }; uFrost?: { value: number } },
): M {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uSway = u.uSway;
    sh.uniforms.uWind = u.uWind;
    sh.uniforms.uLean = u.uLean ?? NO_LEAN;
    sh.uniforms.uPush = u.uPush ?? NO_PUSH;
    sh.uniforms.uFrost = u.uFrost ?? NO_FROST;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSway;\nuniform vec2 uWind;\nuniform float uLean;\nuniform vec4 uPush[' + FEET + '];\nuniform float uFrost;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + FROST_VERTEX)
      // of the many models of a shared batch each brings its own sway, in its matrix (mixed.ts)
      .replace('#include <batching_vertex>', '#include <batching_vertex>\n#ifdef USE_BATCHING\n  float ownSway = batchingMatrix[0][3];\n  batchingMatrix[0][3] = 0.0;\n#endif')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec2 ip = vec2(0.0);
          // the world's +x in the model's own frame (the first row of its turn): (1, 0) for an unturned model
          vec2 wd = vec2(1.0, 0.0);
          #ifdef USE_BATCHING
            ip = batchingMatrix[3].xz;
            wd = normalize(vec2(batchingMatrix[0][0], batchingMatrix[2][0]) + vec2(1e-6, 0.0));
          #elif defined( USE_INSTANCING )
            ip = instanceMatrix[3].xz;
            wd = normalize(vec2(instanceMatrix[0][0], instanceMatrix[2][0]) + vec2(1e-6, 0.0));
          #else
            // a lone mesh (a see-through tree, World3D.ghost) is placed by its own matrix: the same phase as the
            // instance it stands in for, so it sways in step instead of popping
            ip = modelMatrix[3].xz;
            wd = normalize(vec2(modelMatrix[0][0], modelMatrix[2][0]) + vec2(1e-6, 0.0));
          #endif
          float hy = max(position.y, 0.0);
          float bend = uSway * hy * hy * uWind.y;
          #ifdef USE_BATCHING
            bend = ownSway * hy * hy * uWind.y;
          #endif
          float ph = uWind.x * 1.7 + ip.x * 0.71 + ip.y * 0.43;
          float along = bend * (uLean + sin(ph) * 0.75 + sin(ph * 2.31 + 0.6) * 0.25);
          float across = bend * 0.35 * sin(ph * 0.83 + 1.1);
          transformed.xz += wd * along + vec2(-wd.y, wd.x) * across;
          // blades part around feet (uPush[i]: x, z of the feet, radius, strength): lean away and flatten a little
          #ifdef USE_INSTANCING
            vec2 push = vec2(0.0);
            float squash = 0.0;
            for (int i = 0; i < ${FEET}; i++) {
              vec4 f = uPush[i];
              vec2 away = ip - f.xy;
              float dd = length(away);
              float pk = f.w * clamp(1.0 - dd / f.z, 0.0, 1.0);
              push += away / max(dd, 1e-3) * pk;
              squash = max(squash, pk);
            }
            if (squash > 0.0) {
              // the world's +z in the model's frame (third row of its turn), with wd for +x: mirrored tufts part right
              vec2 wz = normalize(vec2(instanceMatrix[0][2], instanceMatrix[2][2]) + vec2(0.0, 1e-6));
              transformed.xz += (wd * push.x + wz * push.y) * hy * 1.2;
              transformed.y *= 1.0 - 0.35 * squash;
            }
          #endif
        }`,
      );
  };
  mat.customProgramCacheKey = () => prevKey + '|sway';
  return mat;
}

/**
 * Models tinted past white (an instance colour above 1: the hover brightening, a hit flash, a lantern's glass) also
 * glow by that excess times `uGlowK`, so the tint shows on dark models and at night instead of only multiplying the
 * lit colour. Works for instanced and batched meshes.
 *
 * With `uMoon` the moon catches the model's tops and left sides (by its own normals), so what stands in the dark has a
 * lit edge: all of it for who walks and what can be gathered, a little for the scenery one walks into, none for tufts
 * (VoxelOpts.edge, in the length of the model's normals), so that what matters stands before the dark. A low sun in the wild lights
 * the same edge in its own colour: `uRim.x` is the side it comes from, 1 the left (moon, dusk) to -1 the right (dawn),
 * `uRim.y` the share of it on tops: more at dusk, whose blue sky would have every back to itself. `uShy`, 0 the moon to 1 a low
 * sun, is how far a model with a part of the edge takes its share twice over: cream steps on a pine are paint, not light.
 */
export const MOON_RIM = 0.36;
export const SUN_RIM = 0.3;
const RIM_TOP = 0.55, DUSK_TOP = 2;
const NO_MOON = { value: new THREE.Vector3() };
const LEFT = { value: new THREE.Vector2(1, RIM_TOP) };
const BOLD = { value: 0 };
export function withTintGlow<M extends THREE.Material>(mat: M, u: { uGlowK: { value: number }; uMoon?: { value: THREE.Vector3 }; uRim?: { value: THREE.Vector2 }; uShy?: { value: number } }): M {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGlowK = u.uGlowK;
    sh.uniforms.uMoon = u.uMoon ?? NO_MOON;
    sh.uniforms.uRim = u.uRim ?? LEFT;
    sh.uniforms.uShy = u.uShy ?? BOLD;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTintGlow;\nvarying vec3 vMoon;\nuniform vec3 uMoon;\nuniform vec2 uRim;\nuniform float uShy;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vec3 tintBase = vec3(1.0);
        #ifdef USE_COLOR
          tintBase = color.rgb;
        #endif
        vec3 tintK = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          tintK = instanceColor.rgb;
        #endif
        #ifdef USE_BATCHING_COLOR
          tintK = getBatchingColor( getIndirectIndex( gl_DrawID ) ).rgb;
        #endif
        vTintGlow = tintBase * max(tintK - 1.0, vec3(0.0));
        vMoon = uMoon * (0.35 + 0.65 * tintBase) * (uRim.y * max(normal.y, 0.0) + max(-normal.x * uRim.x, 0.0));
        vMoon *= mix(1.0, length(normal), uShy);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTintGlow;\nvarying vec3 vMoon;\nuniform float uGlowK;')
      .replace('#include <opaque_fragment>', 'outgoingLight += vTintGlow * uGlowK + vMoon;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'tint-glow';
  return mat;
}

/**
 * The placement of a model turned `yaw` radians about the vertical (World3D.turned), into `out` (`tmp` is scratch):
 * stretched like every standing model, scaled (its depth by `thin` more), turned so its +x axis runs along world
 * (cos yaw, sin yaw), its base at three.js (x, y, z).
 */
export function turnMatrix(out: THREE.Matrix4, tmp: THREE.Matrix4, x: number, y: number, z: number, yaw: number, scale: number, thin: number): THREE.Matrix4 {
  out.makeScale(scale, scale * VS, scale * thin);
  out.premultiply(tmp.makeRotationY(-yaw));
  return out.premultiply(tmp.makeTranslation(x, y, z));
}

/** Decor that shades the ground under it, at half a wall's weight: trees, big rocks, crystals, a palisade's stakes. */
const SHADY_DECOR = new Set(['tree', 'pine', 'deadtree', 'snowpine', 'rock', 'crystal', 'menhir', 'pillar', 'stake', 'lamp']);
/**
 * A chunked realm's contact shaders round a terrain chunk: (CHUNK + 2)² tiles from (x0, y0), weighed as
 * `contactShaders` does (its whole-map pass is the solo map's), the decor read from the chunks (`decorAt`).
 */
function chunkShaders(w: GameWorld, x0: number, y0: number): Uint8Array {
  const n = CHUNK + 2;
  const g = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = x0 + i;
      const y = y0 + j;
      g[j * n + i] = blockHeight(w.tile(x, y)) >= 0.2 ? 2 : w.decorAt && SHADY_DECOR.has(w.decorAt(x, y)) ? 1 : 0;
    }
  for (const st of w.stations) {
    if (!castsContactShade(st) || st.bx > x0 + n || st.by > y0 + n || st.bx + st.w < x0 || st.by + st.h < y0) continue;
    for (let y = Math.max(st.by, y0); y < Math.min(st.by + st.h, y0 + n); y++) for (let x = Math.max(st.bx, x0); x < Math.min(st.bx + st.w, x0 + n); x++) g[(y - y0) * n + x - x0] = 2;
  }
  return g;
}

/** Corner shade from the summed weights of its 4 tiles (2 per wall/house tile, 1 per shady decor tile). */
export function cornerShade(sum: number): number {
  const n = Math.min(4, sum / 2);
  const i = Math.floor(n);
  return i >= 4 ? CORNER_AO[4] : CORNER_AO[i] + (CORNER_AO[i + 1] - CORNER_AO[i]) * (n - i);
}
/** The foot of a wall face. */
const WALL_FOOT_AO = 0.7;
/** Per world: how much a tile shades the ground around it: 2 for a wall or rock block or a house footprint, 1 under a
 * tree, a big rock or a crystal (decor), else 0. */
const shaders = new WeakMap<World, Uint8Array>();
export function contactShaders(w: World): Uint8Array {
  let g = shaders.get(w);
  if (g) return g;
  g = new Uint8Array(MAP_W * MAP_H);
  for (const d of w.decor ?? []) if (SHADY_DECOR.has(d.kind) && d.x >= 0 && d.y >= 0 && d.x < MAP_W && d.y < MAP_H) g[d.y * MAP_W + d.x] = 1;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (blockHeight(w.tile(x, y)) >= 0.2) g[y * MAP_W + x] = 2;
  for (const st of w.stations) {
    if (!castsContactShade(st)) continue;
    for (let y = st.by; y < st.by + st.h; y++)
      for (let x = st.bx; x < st.bx + st.w; x++) if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) g[y * MAP_W + x] = 2;
  }
  shaders.set(w, g);
  return g;
}

/** A vertical fade for loot beams (alpha map: bright at the foot, gone at the top). */
function beamFadeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 64, 0, 0);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#a0a0a0');
  g.addColorStop(1, '#000000');
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}

interface Batch {
  mesh: THREE.InstancedMesh;
  /** Its mesh's matrices and colours, and whose it is. */
  mats: Float32Array;
  cols: Float32Array;
  of: World3D;
  n: number;
  idle: number;
}

function waterNormals(): THREE.CanvasTexture {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d')!;
  const img = x.createImageData(N, N);
  const h = (i: number, j: number) => {
    const a = (i / N) * Math.PI * 2;
    const b = (j / N) * Math.PI * 2;
    return Math.sin(a * 3 + Math.sin(b * 2) * 1.5) + Math.sin(b * 4 + a) * 0.6 + Math.sin((a - b) * 5) * 0.35;
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const dx = h(i + 1, j) - h(i - 1, j);
      const dy = h(i, j + 1) - h(i, j - 1);
      const v = new THREE.Vector3(-dx * 2, -dy * 2, 1).normalize();
      const k = (j * N + i) * 4;
      img.data[k] = (v.x * 0.5 + 0.5) * 255;
      img.data[k + 1] = (v.y * 0.5 + 0.5) * 255;
      img.data[k + 2] = (v.z * 0.5 + 0.5) * 255;
      img.data[k + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(70, 70);
  return t;
}

/**
 * Shore foam, drawn by the water's own shader from the shore field (water.ts: water depth over the ground per texel):
 * a soft line where the water meets the land that laps in and out, and a thin wave washing in from further out.
 * Sampled on the art's pixel grid (16 per tile) so it reads as pixels like the rest of the world. No extra draw call.
 */
const FOAM_DECL = `
uniform sampler2D uShore;
uniform vec2 uShoreSize;
uniform vec2 uShoreAt; // the field's first tile (a chunked realm's field is a window)
uniform vec2 uMapSize;
uniform vec2 uFoam; // strength (0 = off), time
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uMurkShallow;
uniform vec3 uMurkDeep;
uniform vec3 uColdShallow;
uniform vec3 uColdDeep;
uniform vec3 uAshShallow;
uniform vec3 uAshDeep;
uniform vec2 uWaterOn; // 1 once the shore field is built, night (0..1)
uniform vec3 uGlint; // the light dashes' colour: the sun's (warm at dusk)
varying vec2 vShoreP;
`;
/**
 * The water's own colour (Water 2): from a light, clear teal over the shallows to a deep, nearly opaque sea blue (each climate its own), read from
 * the shore field, so the blocky ground under deep water no longer shows through. On the art's pixel grid: slow swell
 * bands in steps, and short light dashes that glint here and there (the 2D water's highlights).
 */
const WATER_FRAG = `
float wDeep = 1.0;
float wMurk = 0.0;
float wCold = 0.0;
float wAsh = 0.0;
vec2 wp = (floor(vShoreP * 16.0) + 0.5) / 16.0;
if (uWaterOn.x > 0.5) {
  vec4 wf = texture2D(uShore, (wp - uShoreAt) / uShoreSize);
  wDeep = smoothstep(0.0, 0.7, wf.r); // a shallow tile's middle already reads as water, not as a wash over sand
  wMurk = wf.g;
  wCold = wf.b;
  wAsh = wf.a;
}
{
  float wt = uFoam.y;
  // each climate by its share, clear water the rest: mixed one into the next, clear blue showed through where two met
  float wAll = max(1.0, wMurk + wCold + wAsh);
  wMurk /= wAll;
  wCold /= wAll;
  wAsh /= wAll;
  float wSea = max(0.0, 1.0 - wMurk - wCold - wAsh);
  vec3 wShallow = uShallow * wSea + uMurkShallow * wMurk + uColdShallow * wCold + uAshShallow * wAsh;
  vec3 wc = mix(wShallow, uDeep * wSea + uMurkDeep * wMurk + uColdDeep * wCold + uAshDeep * wAsh, wDeep);
  // caustics: light dancing on the lakebed under clear shallows by day, in steps on the pixel grid
  float wClear = (1.0 - smoothstep(0.15, 0.6, wDeep)) * (1.0 - wMurk) * (1.0 - uWaterOn.y);
  if (wClear > 0.01) {
    vec2 cp = wp * 1.6;
    float c1 = sin(cp.x * 3.1 + wt * 0.8 + sin(cp.y * 2.3 + wt * 0.55) * 1.3);
    float c2 = sin(cp.y * 3.7 - wt * 0.65 + sin(cp.x * 2.9 - wt * 0.45) * 1.3);
    float caust = floor(pow(1.0 - abs(c1 * c2), 8.0) * 3.0) / 3.0;
    wc += vec3(0.55, 0.62, 0.5) * caust * 0.22 * wClear;
  }
  float swell = sin(wp.y * 2.3 + sin(wp.x * 0.7 + wt * 0.35) * 1.4 + wt * 0.5);
  wc *= 1.0 + 0.07 * floor(swell * 1.5 + 0.5) / 1.5 * wDeep;
  vec2 dash = floor(vec2(wp.x * 16.0 / 3.0, wp.y * 16.0));
  float seed = fract(sin(dot(dash, vec2(12.9898, 78.233))) * 43758.5453);
  float ph = fract(wt * 0.15 + seed * 7.0);
  float glint = step(0.975, seed) * smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.22, 0.36, ph)) * smoothstep(0.3, 0.7, wDeep) * (1.0 - 0.7 * wMurk);
  diffuseColor.rgb = mix(wc, uGlint, glint * 0.5) * (1.0 - 0.5 * uWaterOn.y); // the moon's blue light would light it up
  diffuseColor.a = mix(0.68 + 0.12 * wMurk, 0.92, wDeep);
  // past the map's edge there is no lakebed under the sheet: open water there is opaque, and turns so over the last
  // tiles before it (no seam at the edge)
  vec2 inMap = min(vShoreP, uMapSize - vShoreP);
  diffuseColor.a = mix(1.0, diffuseColor.a, smoothstep(0.0, 5.0, min(inMap.x, inMap.y)));
}
`;
const FOAM_FRAG = `
float shoreFoam = 0.0;
if (uFoam.x > 0.0) {
  vec2 sp = (floor(vShoreP * 16.0) + 0.5) / 16.0;
  float depth = texture2D(uShore, (sp - uShoreAt) / uShoreSize).r * ${SHORE_DEPTH.toFixed(3)};
  float ft = uFoam.y;
  float n = (sin(sp.x * 1.7 + sp.y * 1.3 + ft * 0.7) + sin(sp.x * 4.3 - sp.y * 3.7 - ft * 1.1) * 0.5) / 1.5;
  float reach = 0.025 + 0.01 * sin(ft * 1.3 + n * 1.5);
  float edge = 1.0 - smoothstep(reach * 0.45, reach, depth);
  float ph = fract(ft * 0.2 + n * 0.08);
  float line = (1.0 - smoothstep(0.004, 0.012, abs(depth - (1.0 - ph) * 0.085))) * sin(ph * 3.14159) * 0.4;
  shoreFoam = clamp(max(edge, line) * (0.8 + 0.2 * n), 0.0, 1.0) * uFoam.x;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.94, 1.0), shoreFoam * 0.65);
  diffuseColor.a = mix(diffuseColor.a, 0.9, shoreFoam);
}
`;
function addFoam(mat: THREE.MeshStandardMaterial, u: Record<string, THREE.IUniform>) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vShoreP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShoreP = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FOAM_DECL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + WATER_FRAG + FOAM_FRAG)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.9, shoreFoam);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - shoreFoam;')
      // the sun's glare on the water, dimmed: at full strength it washed a pond under it out to a pale, icy sheet
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.35;');
  };
}

/**
 * The ground's shader (every terrain chunk): the Stillwhite's frost on the grass, and in a chunk with lava (`lava`) its
 * glow. `frost` (vertex attribute) is how much frost a tile takes (weather.ts frostOn), `uFrost` the season's (0..1):
 * a pale, cool film over the grass on the art's pixel grid (its 2-texel blocks, 8 per tile), thicker on some pixels
 * like rime; `rime` has which blocks of the tile take it, for a border runs through tiles (groundpaint.ts). Lava adds its own light (unlit-looking at night), with a slow pulse and hot veins drifting across it on the
 * ground art's pixel grid; `lava` (vertex attribute) is 1 on lava tiles.
 */
export function groundShader(u: Record<string, THREE.IUniform>, lava: boolean) {
  return (sh: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float frost;\nattribute vec4 rime;\nvarying float vFrost;\nflat varying vec4 vRime;\nvarying vec2 vGroundP;' + (lava ? '\nattribute float lava;\nvarying float vLava;' : ''),
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrost = frost;\nvRime = rime;\nvGroundP = position.xz;' + (lava ? '\nvLava = lava;' : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uFrost;\nvarying float vFrost;\nflat varying vec4 vRime;\nvarying vec2 vGroundP;' + (lava ? '\nuniform vec2 uLava; // time, glow\nvarying float vLava;' : ''),
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float frostK = uFrost * vFrost;
  if (frostK > 0.0) {
    vec2 fp = floor(vGroundP * 8.0);
    ivec2 fb = ivec2(mod(fp, 8.0));
    frostK *= float((int(vRime[fb.y >> 1] + 0.5) >> ((fb.y & 1) * 8 + fb.x)) & 1);
    vec3 p3 = fract(vec3(fp.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    float speck = step(0.72, fract((p3.x + p3.y) * p3.z));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${rime('diffuseColor.rgb')} + vec3(0.04, 0.045, 0.055) * speck, frostK * (0.6 + 0.3 * speck));
  }
}`,
      );
    if (!lava) return;
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
if (vLava > 0.0) {
  vec2 lp = (floor(vGroundP * 8.0) + 0.5) / 8.0;
  float lt = uLava.x;
  float f = sin(lp.x * 1.9 + lt * 0.5 + sin(lp.y * 1.3 + lt * 0.3) * 1.6) * sin(lp.y * 2.2 - lt * 0.4 + sin(lp.x * 1.1) * 1.3);
  float hot = smoothstep(0.4, 0.85, f);
  float pulse = 0.85 + 0.15 * sin(lt * 1.3 + lp.x * 0.35 + lp.y * 0.25);
  totalEmissiveRadiance += vLava * uLava.y * (diffuseColor.rgb * pulse + vec3(1.0, 0.55, 0.12) * hot * 0.6);
  diffuseColor.rgb *= 1.0 - 0.5 * vLava;
}`,
    );
  };
}

/**
 * Ripples: flat quads on the water drawing an expanding ring (and a smaller one trailing it), snapped to the art's pixel
 * grid. Per instance `aRip`: age 0..1, strength (negative: a single ring, a raindrop's), pixels across the radius.
 */
function rippleShader(sh: THREE.WebGLProgramParametersWithUniforms) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aRip;\nvarying vec3 vRip;\nvarying vec2 vRipP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRip = aRip;\nvRipP = position.xz * 2.0;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vRip;\nvarying vec2 vRipP;')
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{
  vec2 rp = (floor(vRipP * vRip.z) + 0.5) / vRip.z;
  float d = length(rp);
  float age = vRip.x;
  float r = 0.15 + 0.85 * (1.0 - (1.0 - age) * (1.0 - age));
  float px = 1.0 / vRip.z;
  float ring = 1.0 - smoothstep(px * 0.6, px * 1.6, abs(d - r));
  float r2 = r - 0.32;
  if (vRip.y > 0.0 && r2 > 0.05) ring = max(ring, (1.0 - smoothstep(px * 0.6, px * 1.6, abs(d - r2))) * 0.55);
  diffuseColor.a *= ring * (1.0 - age) * abs(vRip.y);
  if (diffuseColor.a < 0.02) discard;
}`,
    );
}

/** A fish's splash. */
const SPLASH = ['#d8ecff', '#ffffff', '#9cc8ec'];

/**
 * A soft sky for the water to mirror (only the water uses an environment). It is filtered with three shaders of its own,
 * a third of a second of the driver's compiling: they are asked for first (yields true while it works), then used.
 */
function* skyEnvironment(gl: THREE.WebGLRenderer, ready: () => boolean): Generator<true, THREE.Texture> {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#5f8fc8');
  gr.addColorStop(0.45, '#b9d4ee');
  gr.addColorStop(0.5, '#e8eef2');
  gr.addColorStop(1, '#3a4a3a');
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 64);
  x.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 14; i++) {
    x.beginPath();
    x.ellipse((i * 37) % 128, 8 + ((i * 13) % 20), 10 + (i % 4) * 4, 3 + (i % 3), 0, 0, Math.PI * 2);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  // the generator goes through all it does twice: the first time what it would draw is only compiled
  const pm = new THREE.PMREMGenerator(gl);
  const { render } = gl;
  let target: THREE.WebGLRenderTarget;
  try {
    gl.render = (s, c) => void gl.compile(s, c);
    target = pm.fromEquirectangular(t);
  } finally {
    gl.render = render;
  }
  while (!ready()) yield true;
  pm.fromEquirectangular(t, target as THREE.WebGLCubeRenderTarget); // (it is one: its declared type says less)
  pm.dispose();
  t.dispose();
  return target.texture;
}

/** Does a station that does not stand yet (`stands`: those that do) lie in the view's tile rectangle? */
export function newInSight(all: readonly Station[], stands: ReadonlySet<Station>, x0: number, y0: number, x1: number, y1: number): boolean {
  return all.some((s) => !stands.has(s) && s.bx < x1 && s.bx + s.w > x0 && s.by < y1 && s.by + s.h > y0);
}

const GL_ASKS = { antialias: true, powerPreference: 'high-performance' } as const;

/** How long the driver is waited for (ms), with the loading bar up, and with a picture held in play (another world on its way). */
const SHADER_WAIT = 2000;
const SHADER_HOLD = 300;

/** A see-through model's material, and a loot beam's. */
const ghostMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true });
const beamMaterial = (alphaMap: THREE.Texture) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, alphaMap, fog: false });

function speckCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  return c;
}

function upscaled(src: HTMLCanvasElement, k: number): HTMLCanvasElement {
  if (k === 1) return src;
  const c = document.createElement('canvas');
  c.width = src.width * k;
  c.height = src.height * k;
  const x = c.getContext('2d', { willReadFrequently: true })!; // in main memory: sent once to the 3D view, never shown itself
  x.imageSmoothingEnabled = false;
  x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export class World3D {
  readonly canvas: HTMLCanvasElement;
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
  /** Screen pixels per tile at the camera target (the 2D overlays' scale). */
  pxPerTile = 40;
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private sun = new THREE.DirectionalLight('#fff1dc', 2.3);
  private hemi = new THREE.HemisphereLight('#dcecff', '#4f4434', 1.15);
  /** The torch carried below ground (and a dim lantern on the road at night). Always in the scene: a changing light
   * count recompiles every shader, so an unused light only goes dark. */
  private torch = new THREE.PointLight('#ffb070', 9, 11, 1.2);
  /** Below ground the torch's light comes from this wide spot pointing down from it instead, so walls, props and
   * monsters cast shadows away from the player (torchShadows). Always in the scene for the same reason as the torch;
   * above ground it stays dark (no light reaches anything, so no shadow is sampled) and its map is never redrawn. */
  private torchSpot = new THREE.SpotLight('#ffb070', 0, 11, TORCH_CONE, 0.3, 1.2);
  /** Embers rising from the flames in view: the countdown to the next. */
  private flameT = 0;
  /** Voxel particles (death bursts, gathering chips, sparks): one draw call. */
  private debris = new Debris();
  /** Unlit particles: sparks, fireflies. */
  private sparks = new Debris(true);
  /** Motion trails behind swung blades: one draw call. */
  private trails = new SwingTrails();
  /** Chimney tops of the built houses (smoke), with their emit timers. */
  private smoke: { x: number; y: number; z: number; t: number; dark: boolean }[] = [];
  /** Smoke that is not a station's chimney (the croft's): kept while chimney() is called for it each frame. */
  private looseSmoke = new Map<string, { x: number; y: number; z: number; t: number; dark: boolean; seen: number }>();
  /** Oak crowns (decor 'tree') by 8×8-tile cell, for the leaves the gusts shake loose; built per world. */
  private oaks: Map<number, number[]> | null = null;
  /** Leaves owed to the gusts (fractional spawns carried over between frames). */
  private leafDebt = 0;
  private delve = false;
  private haze = new THREE.Fog('#a9bccc', 60, 160);
  /** The light of the day above ground (render/daylight.ts); set by the renderer before begin(). */
  day: Daylight | null = null;
  /** Warm lights lent to the lamps nearest the view (a fixed pool: a changing light count recompiles shaders). */
  private lampLights: THREE.PointLight[] = [];
  private lampQ: { x: number; y: number; h: number; c: THREE.Color; k: number; moths: boolean; fire: boolean }[] = [];
  private lampN = 0;
  /** Lamps queued last frame (nearest first after placeLamps): moths find them at night. */
  private lampWas = 0;
  private camX = 0;
  private camY = 0;
  private water: THREE.Mesh;
  private waterTex: THREE.CanvasTexture;
  /**
   * The shore field of the world the foam was built for (water.ts): solo's covers the map, a chunked realm's is a window
   * of `cols` x `rows` tiles from (x, y), with `holes` where ground was still missing at terrain `rev`, made `at` then.
   * Below it, the water shader's foam uniforms.
   */
  private shore: { w: GameWorld; tex: THREE.DataTexture; x: number; y: number; cols: number; rows: number; holes: boolean; rev: number; at: number } | null = null;
  /** A chunked realm's next shore field, a part a frame. */
  private shoreMaking: { w: GameWorld; it: Generator<void, WindowField>; x: number; y: number; cols: number; rows: number; rev: number } | null = null;
  private foamU = {
    uShore: { value: null as THREE.Texture | null },
    uShoreSize: { value: new THREE.Vector2(MAP_W, MAP_H) },
    uShoreAt: { value: new THREE.Vector2() },
    uMapSize: { value: new THREE.Vector2(MAP_W, MAP_H) },
    uFoam: { value: new THREE.Vector2() },
    uShallow: { value: new THREE.Color('#4f9aa0') },
    uDeep: { value: new THREE.Color('#24566f') },
    uMurkShallow: { value: new THREE.Color('#6d7a48') },
    uMurkDeep: { value: new THREE.Color('#34432f') },
    uColdShallow: { value: new THREE.Color('#9cc8d6') },
    uColdDeep: { value: new THREE.Color('#3f6f8c') },
    uAshShallow: { value: new THREE.Color('#8a7a68') },
    uAshDeep: { value: new THREE.Color('#3b3230') },
    uGlint: { value: new THREE.Color(0.75, 0.86, 1.0) },
    uWaterOn: { value: new THREE.Vector2() },
  };
  /** Lava: glowing ground (shared by every lava chunk's shader), warm lights over the pools near the view, embers. */
  private lavaU = { uLava: { value: new THREE.Vector2(0, 1) } };
  /** The Stillwhite's frost on the grass (0..1, fading with the season; -1 until a season is known), shared by the
   * ground's shader and the grass tufts'. */
  private frost = -1;
  private frostU = { value: 0 };
  private groundU = { uLava: this.lavaU.uLava, uFrost: this.frostU };
  private groundCompile = groundShader(this.groundU, false);
  private lavaCompile = groundShader(this.groundU, true);
  /** Still water on the Hollow Stair's floors (one call with a pool in view, none above ground). */
  private poolSheet = new PoolSheet();
  /** Reduced motion, set by the renderer every frame: the Stair's pools lie quite still. */
  calm = false;
  private pools: LavaPool[] = [];
  private lavaLight = new THREE.Color('#ff7a33');
  private emberT = 0;
  /** Ripples on the water: a fixed pool drawn as one instanced mesh. */
  private ripples = new RipplePool(RIPPLES);
  private ripMesh: THREE.InstancedMesh;
  private ripAttr: THREE.InstancedBufferAttribute;
  private ripTint = new THREE.Color();
  private ripGlow = new THREE.Color('#78ffe6');
  private plopT = 0;
  private dt = 0;
  private terrain = new Map<number, { mesh: THREE.Mesh; used: number; caster: Float32Array | null }>();
  /** The loaded terrain's shadow casters, merged (rebuildCasters): drawn in the sun's shadow pass only. */
  private casters = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  private castersDirty = false;
  private stations = new THREE.Group();
  /** Built stations, with their fade (buildings turn see-through while the player is behind them). */
  private built: { st: Station; mats: THREE.Material[]; k: number }[] = [];
  /** The built stations merged into a few meshes (same order as `built`). */
  private town: MergedTown | null = null;
  /** The house fronts' shared texture (buildings3d atlasFronts). */
  private facades: THREE.Texture | null = null;
  /** The solo map drawn (null on a chunked realm: its whole-map passes are left out), and the game's map it is. */
  private world: World | null = null;
  private cur: GameWorld | null = null;
  /** The stations the houses were built for (a chunked realm finds more as its awake ring moves). */
  private stationsSeen = 0;
  /** Sprite instances by voxel model, gathered through the frame; drawn instanced, or in `mixed` when few. */
  private batches = new Map<VoxelModel, Batch>();
  private ghosts: Ghost[] = [];
  private ghostN = 0;
  // loot beams: pooled additive light shafts, one material each (for its colour)
  private beams: THREE.Mesh[] = [];
  private beamN = 0;
  private beamGeo: THREE.BufferGeometry | null = null;
  private beamFade: THREE.Texture | null = null;
  /** How much of a model's tint above white glows on its own (hover, hit flash, lantern glass): more after dark. */
  private glowU = { uGlowK: { value: 0.3 } };
  /** The same with the moon's rim (MOON_RIM), for all that stands or walks; each model takes its share (VoxelOpts.edge). */
  private moonU = { uGlowK: this.glowU.uGlowK, uMoon: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector2(1, RIM_TOP) }, uShy: { value: 0 } };
  private spriteMat = withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), this.moonU);
  /** The wind's clock and strength (x: time, y: strength 0..1), shared by every swaying material. */
  private windU = { uWind: { value: new THREE.Vector2(0, 1) } };
  /** Swaying materials (and their shadow depth materials) by sway strength: one shader program for all of them. */
  private swayMats = new Map<number, { mat: THREE.Material; depth: THREE.Material }>();
  /** Where the player's feet part the grass this frame (set by `parting`, cleared in `begin`). */
  private pushU = { value: Array.from({ length: FEET }, () => new THREE.Vector4(0, 0, PART_R, 0)) };
  private feetN = 0;
  /** The realm's season (index into SEASONS) for the falling leaves; set by the renderer, null when unknown. */
  season: number | null = null;
  /** Pin the wind's strength (windAt's 0.55 … 1) for testing and screenshots; null follows the gusts. */
  windOverride: number | null = null;
  /** The wind's strength this frame (windAt, or the pinned one). */
  private wind = 0.55;
  /** The Greyrun's drizzle in the air and the cloud shadows (sky.ts): one draw call each, when shown. */
  private rainSheet = new RainSheet();
  private clouds = new CloudShade();
  /** The Stillwhite's snow in the air (sky.ts): one draw call, when shown. */
  private snowSheet = new SnowSheet();
  /** The snow's strength (0..1, fading as the season turns; -1 until a season is known). */
  private snowK = -1;
  /** The drizzle's strength (0..1, fading as the season turns; -1 until a season is known). */
  private rainK = -1;
  /** The Greyrun's heavier sky (0..1) over the cloud shadows, and their travel downwind (tiles). */
  private wetK = -1;
  private cloudOff = 0;
  /** The drawing buffer's size in pixels (the rain's streaks are a set number of pixels wide). */
  private res = new THREE.Vector2(1, 1);
  /** Grass tufts around the view (grass.ts): one instanced call, leaning with the gusts, lit like the ground. */
  private grass = new GrassTufts(
    withSway(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), this.glowU), {
      uSway: { value: TUFT_SWAY },
      uWind: this.windU.uWind,
      uLean: { value: TUFT_LEAN },
      uPush: this.pushU,
      uFrost: this.frostU,
    }),
  );
  /** The few-of-a-kind models of the frame, in one draw call (and one for their shadows). Its own copy of the sprite
   * material: a material shared by instanced and batched meshes would switch shader programs back and forth. */
  private mixed = new MixedBatch(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), this.moonU));
  /** The same of the foliage that sways: trees and bushes of many sorts, each with its own hold of the wind. */
  private mixedSway = this.swayBatch();
  /**
   * Models drawn at most this many times in a frame go in the mixed batch. Without WEBGL_multi_draw three.js draws a
   * batch one call per instance (a light call: no state changes between them), so there only models drawn once do:
   * one call each either way, while a model drawn several times costs one instanced call instead of as many.
   */
  private fewMax = FEW;
  private frameNo = 0;
  /** Every look's shader, compiled ahead of its first use (shaderwarm.ts). */
  private warm: ShaderWarm;
  /** Ground layer pixels per tile: 2D ground marks (rings, telegraphs, stair props) are painted at this scale. */
  readonly decalPpt = 22;
  /** The ground marks of the frame, each in its own small patch (groundlayer.ts). */
  private ground = new GroundLayer(this.decalPpt, Math.sin(PITCH), decodeSrgbMap);
  /** The view's tile rectangle this frame (viewRect). */
  private dx0 = 0;
  private dy0 = 0;
  private dx1 = 0;
  private dy1 = 0;
  /** Where the camera looked when it was taken. */
  private viewX = 0;
  private viewY = 0;
  /** Adaptive quality: steps down (sharpness, then shadow detail, then shadows) while frames stay slow, and back up
   * after a long run of fast ones (quality.ts). */
  quality = 3;
  slow = 0;
  /** Fast frames in a row, failed step-ups so far and time since the last one (quality.ts). */
  fast = 0;
  ups = 0;
  sinceUp = Infinity;
  spell = { t: 0, n: 0, slow: 0, fast: 0 };
  private time = 0;
  private cw = 0;
  private ch = 0;
  private shadowSpan = 0;
  private m4 = new THREE.Matrix4();
  private m4b = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  /** Light pools on the ground this frame (`lightPool`), by look: one instanced draw each instead of painting the ground layer. */
  private lightPools = new Map<HTMLCanvasElement, LightPools>();
  /** Contact shades under walkers and trees this frame (`shade`): one instanced draw beneath every ground mark. */
  private shades: LightPools | null = null;
  private poolCols = new Map<string, THREE.Color>();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private col = new THREE.Color();
  private ray = new THREE.Raycaster();
  private ground0 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private frustum = new THREE.Frustum();
  private frustumM = new THREE.Matrix4();
  private chunkBox = new THREE.Box3();
  /** Chunks the camera saw this frame: the cache keeps at least these (zoomed out on a big screen, more than 64). */
  private chunksInView = 0;
  /** Flat stand-ins, in the map's tile colours, for chunks in view that are still being built (zooming out asks for
   * dozens at once and builds a few per frame): the ground never shows bare while they load. */
  private standIn: { mesh: THREE.Mesh; tex: THREE.CanvasTexture; src: HTMLCanvasElement; key: string; pixels: string } | null = null;
  private ndc = new THREE.Vector2();

  /** Null when WebGL is unavailable (the game then stays in 2D). */
  /** The drawing's canvas, its context asked for ahead of the view that will draw on it. */
  private static early: HTMLCanvasElement | null = null;
  /**
   * Asks for that canvas now (main.ts, while a realm is raised): the browser starts its graphics up beside the page, half a
   * second that the first call to need an answer would otherwise stand still for (`prepare` waits it out). `false`: not wanted after all.
   */
  static ahead(wanted = true) {
    const { early } = World3D;
    if (wanted && !early) {
      // (what three.js asks for itself, so that it is given this very context; none to be had: `create` finds out)
      const c = document.createElement('canvas');
      if (c.getContext('webgl2', { alpha: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, failIfMajorPerformanceCaveat: false, ...GL_ASKS })) World3D.early = c;
    } else if (!wanted && early) {
      early.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
      World3D.early = null;
    }
  }

  static create(host: Host3D, overlay: HTMLCanvasElement): World3D | null {
    try {
      return new World3D(host, overlay);
    } catch (e) {
      console.warn('3D view unavailable, staying in 2D', e);
      document.getElementById('game3d')?.remove();
      return null;
    }
  }

  private constructor(
    private host: Host3D,
    private overlay: HTMLCanvasElement,
  ) {
    this.canvas = World3D.early ?? document.createElement('canvas');
    World3D.early = null;
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, ...GL_ASKS });
    this.canvas.id = 'game3d';
    overlay.parentElement!.insertBefore(this.canvas, overlay);
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap; // (three.js turns the old "soft" one into this at its first shadow pass: shaders made before it would be made twice)
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    if (!this.gl.extensions.has('WEBGL_multi_draw')) this.fewMax = 1;
    const bg = new THREE.Color('#0d1a2a');
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog('#9fb3c4', 60, 160);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.025;
    // the terrain's shadow casters: seen by the sun's shadow camera only
    this.sun.shadow.camera.layers.enable(CASTER_LAYER);
    this.casters.layers.set(CASTER_LAYER);
    this.casters.castShadow = true;
    this.casters.visible = false;
    // the scene and everything that never moves keep their matrices: three.js would recompose them every frame
    still(this.scene);
    this.scene.add(still(this.casters));
    this.scene.add(this.hemi, this.sun, this.sun.target, still(this.stations), this.torch);
    const ts = this.torchSpot;
    ts.castShadow = true;
    ts.shadow.autoUpdate = false;
    ts.shadow.mapSize.set(1024, 1024);
    ts.shadow.bias = -0.0005;
    ts.shadow.normalBias = 0.02;
    ts.shadow.camera.near = 0.3;
    this.scene.add(ts, ts.target);
    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const l = new THREE.PointLight('#ffc27a', 0, 6, 1.4);
      this.lampLights.push(l);
      this.scene.add(l);
    }
    this.waterTex = waterNormals();
    this.skyIt = skyEnvironment(this.gl, () => this.shadersReady());
    const wm = new THREE.MeshStandardMaterial({
      color: '#2a6aa2',
      transparent: true,
      opacity: 0.62,
      roughness: 0.25,
      metalness: 0.15,
      envMapIntensity: 0.9,
      normalMap: this.waterTex,
      normalScale: new THREE.Vector2(0.25, 0.25),
      depthWrite: false,
    });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W + 300, MAP_H + 300), wm);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(MAP_W / 2, WATER_Y, MAP_H / 2);
    this.water.receiveShadow = true;
    this.water.renderOrder = 1;
    this.scene.add(still(this.water));
    addFoam(wm, this.foamU);
    const rg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.ripAttr = new THREE.InstancedBufferAttribute(new Float32Array(RIPPLES * 3), 3);
    this.ripAttr.setUsage(THREE.DynamicDrawUsage);
    rg.setAttribute('aRip', this.ripAttr);
    const rm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    rm.onBeforeCompile = rippleShader;
    this.ripMesh = new THREE.InstancedMesh(rg, rm, RIPPLES);
    this.ripMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ripMesh.setColorAt(0, this.col.setRGB(1, 1, 1));
    this.ripMesh.frustumCulled = false;
    this.ripMesh.count = 0;
    this.ripMesh.visible = false;
    this.ripMesh.renderOrder = 1.5; // over the water, under the ground marks
    this.scene.add(still(this.ripMesh));
    this.scene.add(still(this.poolSheet.mesh), still(this.ground.mesh));
    this.scene.add(still(this.debris.mesh), still(this.sparks.mesh), still(this.mixed.mesh), still(this.mixedSway.mesh), still(this.trails.mesh), this.grass.mesh);
    this.scene.add(this.rainSheet.mesh, this.snowSheet.mesh, this.clouds.mesh);
    // asking the driver for a shader's messages waits for it: only while developing
    this.gl.debug.checkShaderErrors = import.meta.env.DEV;
    const white = new THREE.CanvasTexture(speckCanvas());
    white.colorSpace = THREE.SRGBColorSpace;
    this.warm = new ShaderWarm(
      lookStandIns({
        sprite: this.spriteMat, sway: this.swayMat(0.1), mixed: this.mixed.mesh, mixedSway: this.mixedSway.mesh, ghost: ghostMaterial(), beam: beamMaterial(white),
        ghostSway: withSway(ghostMaterial(), { uSway: { value: 0 }, uWind: this.windU.uWind }),
        ground: [this.groundMaterial(white, false), this.groundMaterial(white, true)],
      }),
    );
    this.warm.looks.push(this.poolSheet.standIn);
    for (const tinted of [false, true]) this.warm.looks.push(this.poolMesh(speckCanvas(), tinted, 1).mesh);
    // the terrain's shadow casters: positions only, so another shadow shader; a town without a raised block near it would
    // first need it at a bluff, in play
    const cast = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), this.casters.material);
    cast.layers.set(CASTER_LAYER);
    cast.castShadow = true;
    cast.frustumCulled = cast.visible = false;
    this.warm.looks.push(still(cast));
  }

  /** The camera over (camX, camY), the drawing sized to the overlay; returns the camera's distance. */
  private aim(camX: number, camY: number, zoom: number): number {
    const cw = this.overlay.width;
    const ch = this.overlay.height;
    if (cw !== this.cw || ch !== this.ch) {
      this.cw = cw;
      this.ch = ch;
      this.gl.setSize(cw, ch, false);
      this.gl.getDrawingBufferSize(this.res);
      this.camera.aspect = cw / Math.max(1, ch);
      this.camera.updateProjectionMatrix();
    }
    // distance so that one tile at the target spans TS * zoom pixels across, like the 2D view
    const ppt = TS * zoom;
    const d = ch / (2 * Math.tan((FOV * Math.PI) / 360) * ppt);
    this.camera.position.set(camX, Math.sin(PITCH) * d, camY + Math.cos(PITCH) * d);
    this.camera.lookAt(camX, 0, camY);
    this.camera.updateMatrixWorld();
    this.pxPerTile = ppt;
    return d;
  }

  /** The sky the water mirrors, being made; null once the water has it. */
  private skyIt: Generator<true, THREE.Texture> | null = null;
  /** A step of that sky, or (`now`) the rest of it: the water has it before anything is drawn. True once it is there. */
  private skyStep(now = false): boolean {
    for (let r; this.skyIt; ) {
      if ((r = this.skyIt.next()).done) ((this.water.material as THREE.MeshStandardMaterial).envMap = r.value), (this.skyIt = null);
      else if (!now) return false;
    }
    return true;
  }

  /** Whether another world than the one drawn last is to be drawn: `prepare` makes it. */
  get elsewhere(): boolean {
    return this.host.world !== this.cur;
  }

  /**
   * What the first frame would build at once (over half a second of it in a planned town), a piece at a time, before that
   * frame is asked for: the world's own things, the town, the ground in view, and the shaders, which the driver compiles
   * meanwhile. The frame finds them made; what is not (ground still on its way) it does as it always did.
   * Yields true when there is nothing to do but wait for the driver.
   */
  *prepare(camX: number, camY: number, zoom: number, bar: boolean): Generator<true | void> {
    // behind the loading bar the driver gets its time; in play the last picture stays up meanwhile, and that not for long
    const patience = bar ? SHADER_WAIT : SHADER_HOLD;
    this.camX = camX;
    this.camY = camY;
    // (the drawing's size once the graphics have started, and before any work is given to them: changing it waits for all of that)
    if (bar) yield* this.settle();
    this.aim(camX, camY, zoom);
    this.skyStep();
    yield;
    const { world } = this.host;
    if (world.towns?.length) {
      kitSheet();
      yield;
      for (const t of world.towns) (townGround(t.plan, [t.x, t.y]), yield);
    }
    this.resetWorld();
    yield;
    // (the shaders first of all that takes time: they are made beside the rest)
    this.scene.fog = this.haze;
    if (!this.warm.started) {
      for (const t0 = performance.now(); !this.skyStep(performance.now() - t0 > patience); ) yield true;
      yield;
      this.warmStep();
      yield;
      this.compileShadows(this.warm.looks);
      yield;
    }
    if (world.towns) while (!this.raiseTown(true)) yield;
    // (the tufts ask where the stair is, which makes its chunk of land)
    if (!this.world) (this.tuftGround(), yield);
    while (this.ensureTerrain(...this.viewBounds(), true)) {
      const [cx, cy] = this.nextGround;
      const painted = yield* this.host.groundSteps(cx, cy);
      yield;
      this.addChunk(cx, cy, painted);
      yield;
      const { map } = this.terrain.get(cy * 1000 + cx)!.mesh.material as THREE.MeshLambertMaterial;
      if (map) this.gl.initTexture(map);
      yield;
    }
    for (const t0 = performance.now(); performance.now() - t0 < patience && !this.shadersReady(); ) yield true;
  }

  /** The next `end` leaves the scene as it is to be drawn, and does not draw it: `firstDraws` does. */
  hold = false;

  /**
   * Each thing of the scene drawn once by itself, the looks still to come among them (shaderwarm.ts): what the graphics
   * card sets up at a first use (a shader's numbers read back, the shadow pass's own shaders, pictures and shapes sent)
   * held the first frame for a quarter of a second. Nothing shows: all of it is drawn into one corner pixel.
   */
  *firstDraws(): Generator<true | void> {
    const { scene, gl } = this;
    // (what is really there, now that it is: a look the stand-ins do not have is asked for here, and waited for as they were)
    gl.compile(scene, this.camera);
    yield;
    const there: THREE.Mesh[] = [];
    scene.traverse((o) => (o as THREE.Mesh).isMesh && there.push(o as THREE.Mesh));
    this.compileShadows(there);
    for (const t0 = performance.now(); performance.now() - t0 < SHADER_WAIT && !this.shadersReady(); ) yield true;
    if (!this.shadersReady()) return; // (a driver this slow: the first frame waits for no more than it draws)
    for (const p of [...gl.info.programs!]) ((p as unknown as { getUniforms(): unknown }).getUniforms(), yield);
    const all = scene.children.filter((o) => o.visible && !(o as THREE.Light).isLight && !this.warm.looks.includes(o as THREE.Mesh));
    const draw = () => (gl.setScissorTest(true), gl.setScissor(0, 0, 1, 1), gl.render(scene, this.camera), gl.setScissorTest(false));
    try {
      for (const o of all) o.visible = false;
      while (!this.warm.done) (this.warmStep(), draw(), yield);
      for (const o of all) ((o.visible = true), draw(), (o.visible = false), yield);
    } finally {
      for (const o of all) o.visible = true;
    }
  }

  /** Yields true until the graphics card has done all it was asked, SHADER_WAIT at most: a picture asked for is there. */
  *settle(): Generator<true> {
    const c = this.gl.getContext() as WebGL2RenderingContext;
    const mark = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!mark) return;
    c.flush();
    for (const t0 = performance.now(); performance.now() - t0 < SHADER_WAIT && c.getSyncParameter(mark, c.SYNC_STATUS) !== c.SIGNALED; ) yield true;
    c.deleteSync(mark);
  }

  /** Ground-layer canvas point for a world point, in the mark being painted (paintGround). */
  decalPoint(wx: number, wy: number): [number, number] {
    return this.ground.point(wx, wy);
  }
  /**
   * The frame's ground marks, in order: `paint` paints one with 2D canvas calls, its points placed with `decalPoint` and
   * its sizes in `decalPpt` pixels per tile. Call it once a frame, before end(); with no marks nothing is painted or sent.
   */
  paintGround<M>(marks: readonly M[], paint: (mark: M, ctx: CanvasRenderingContext2D) => void) {
    this.ground.draw(marks, paint, this.dx0, this.dy0, this.dx1, this.dy1);
  }
  private viewRect() {
    const [a, b, c, d] = this.viewBounds();
    this.dx0 = Math.floor(a) - 1;
    this.dy0 = Math.floor(b) - 1;
    this.dx1 = Math.ceil(c) + 1;
    this.dy1 = Math.ceil(d) + 1;
    this.viewX = this.camX;
    this.viewY = this.camY;
  }

  // ------------------------------------------------------------------ frame
  /** Feet at world (x, y) part the grass tufts around them this frame (the first FEET callers; the player goes first). */
  parting(x: number, y: number) {
    if (this.feetN >= FEET) return;
    const v = this.pushU.value[this.feetN++];
    v.x = x;
    v.y = y;
    v.w = 1;
  }

  begin(dt: number, camX: number, camY: number, zoom: number, delve: boolean) {
    for (const v of this.pushU.value) v.w = 0;
    this.feetN = 0;
    this.delve = delve;
    this.frameNo++;
    this.time += dt;
    this.dt = dt;
    this.wind = this.windOverride ?? windAt(this.time);
    this.ripples.step(dt);
    this.camX = camX;
    this.camY = camY;
    this.skyStep(true);
    this.lampN = 0;
    this.debris.update(dt);
    this.sparks.update(dt);
    if (!delve) this.ambience(dt);
    this.adapt(dt);
    if (this.host.world !== this.cur) this.resetWorld();
    else if (!this.world && this.cur) this.raiseStations();
    if (this.cur?.towns || this.kitTown) this.raiseTown();
    if (!delve && this.world && this.shore?.w !== this.world) this.buildShore();
    // a chunked realm's water sheet follows the camera (the solo map's covers the whole map)
    if (!this.world) (this.water.position.set(camX, WATER_Y, camY), this.water.updateMatrix());
    const d = this.aim(camX, camY, zoom);
    const { cw, ch, pxPerTile: ppt } = this;
    const day = delve ? null : this.day;
    if (!delve) {
      // one haze object, updated in place (a new Fog every frame was garbage for the collector)
      this.setColor(this.haze.color, day?.fog ?? '#a9bccc');
      this.haze.near = d * 1.25;
      this.haze.far = d * 3.2;
    }
    else ((this.haze.near = 1e6), (this.haze.far = 2e6)); // none below ground, without the other shaders a missing one asks for
    this.scene.fog = this.haze;
    // the sun follows the camera, shadows cover the view
    const span = Math.ceil(Math.max(cw, ch) / ppt / 2 + 6);
    if (span !== this.shadowSpan) {
      this.shadowSpan = span;
      const c = this.sun.shadow.camera;
      c.left = -span;
      c.right = span;
      c.top = span;
      c.bottom = -span;
      c.near = 1;
      c.far = 120;
      c.updateProjectionMatrix();
    }
    this.sun.position.set(camX + (day ? day.sunX : -14), day ? day.sunY : 30, camY + 12);
    this.sun.target.position.set(camX, 0, camY);
    this.sun.target.updateMatrixWorld();
    // below ground the carried torch casts the shadows (torchShadows): no sun there, its shadow pass is skipped
    const torchShade = torchShadows(delve, this.quality);
    this.sun.shadow.autoUpdate = !torchShade;
    this.sun.intensity = torchShade ? 0 : delve ? 0.25 : day ? day.sun : 2.3;
    this.setColor(this.sun.color, day?.sunColor ?? '#fff1dc');
    glintColor(this.foamU.uGlint.value, this.sun.color);
    this.hemi.intensity = delve ? (torchShade ? 0.4 : 0.6) : day ? day.hemi : 1.15;
    this.setColor(this.hemi.color, day?.sky ?? '#dcecff');
    this.setColor(this.hemi.groundColor, day?.ground ?? '#4f4434');
    this.torch.position.set(camX + 0.3, 1.8, camY + 0.6);
    const flame = 0.92 + Math.sin(this.time * 9) * 0.04 + Math.sin(this.time * 23) * 0.04;
    // below ground the torch lights the way; above ground a dim lantern fades in after dusk
    const lantern = day ? Math.max(0, (day.night - 0.35) / 0.65) : 0;
    // with torch shadows, a little of the torch stays a plain light (with the dimmer sky glow, the fill): shadows below
    // are deep but never black
    this.torch.intensity = delve ? (torchShade ? 2.5 : 9) * flame : 3.2 * lantern * flame;
    this.torch.distance = delve ? 11 : 7;
    const ts = this.torchSpot;
    ts.shadow.autoUpdate = torchShade;
    ts.intensity = torchShade ? 8 * flame : 0;
    // the flame sways a little in the hand: the shadows breathe with it
    const sway = Math.sin(this.time * 2.3) * 0.04 + Math.sin(this.time * 5.1) * 0.02;
    ts.position.set(camX + 0.3 + sway, TORCH_H, camY + 0.6);
    ts.target.position.set(camX + 0.3, 0, camY + 0.6);
    this.water.visible = !delve;
    this.fadeOccluders(camX, camY, dt);
    this.lookThrough(camX, camY, zoom, dt);
    this.lightWindows(day ? windowGlow(day.night) : 0);
    this.waterTex.offset.set(this.time * 0.012, this.time * 0.007);
    // shore foam (off at the lowest quality); the sky in the water dims after dark; lava glows brighter at night
    const night = day?.night ?? 0;
    this.foamU.uFoam.value.set(this.shore && this.quality >= 1 ? 1 - 0.45 * night : 0, this.time); // softer by moonlight
    this.foamU.uWaterOn.value.y = night;
    (this.water.material as THREE.MeshStandardMaterial).envMapIntensity = 0.5 * (1 - 0.7 * night);
    this.lavaU.uLava.value.set(this.time, 0.7 + 0.8 * night);
    this.glowU.uGlowK.value = this.delve ? 0.6 : 0.3 + 0.4 * night;
    const moon = delve ? 0 : MOON_RIM * night, low = SUN_RIM * (day?.rim ?? 0), c = this.sun.color;
    this.moonU.uMoon.value.set(0.55 * moon + c.r * low, 0.72 * moon + c.g * low, moon + c.b * low);
    const dawn = low > 0 && day!.sunX > 0;
    this.moonU.uRim.value.set(dawn ? (moon - low) / (moon + low) : 1, low && !dawn ? (RIM_TOP * moon + DUSK_TOP * low) / (moon + low) : RIM_TOP);
    this.moonU.uShy.value = low ? low / (moon + low) : 0;
    this.windU.uWind.value.set(this.time, this.wind);
    // the Stillwhite's frost on the grass comes and goes over a few seconds when the season turns
    if (this.season !== null) this.frost = frostStep(this.frost, frostTarget(this.season, this.quality), dt);
    this.frostU.value = Math.max(0, this.frost);
    for (const b of this.batches.values()) b.n = 0;
    this.ghostN = 0;
    this.beamN = 0;
    this.trails.begin();
    this.viewRect();
    if (!delve && !this.world) this.realmShore();
    this.poolSheet.update(dt, delve && this.quality >= 1, this.calm, this.dx0, this.dy0, this.dx1, this.dy1);
    this.sky(dt, d, night);
    // grass tufts over the view (placed again only when the view leaves their window); none below ground
    this.grass.update(delve ? null : (this.world ?? this.tuftGround()), this.dx0, this.dy0, this.dx1, this.dy1, tuftDensity(this.quality) * (this.tuftK = tuftZoomK((this.dx1 - this.dx0) * (this.dy1 - this.dy0), this.tuftK)));
  }

  /**
   * A lamp's light this frame: `h` its height in tiles (as on screen), `k` a strength multiplier. Only the lamps
   * nearest the view centre get one of the pooled lights. `fire`: an open flame (a brazier below ground): it
   * flickers harder and sheds embers.
   */
  lamp(x: number, y: number, h: number, color: string | THREE.Color = '#ffc27a', k = 1, fire = false, moths = !fire) {
    let e = this.lampQ[this.lampN];
    if (!e) this.lampQ.push((e = { x: 0, y: 0, h: 0, c: new THREE.Color(), k: 1, moths: true, fire: false }));
    this.lampN++;
    e.x = x;
    e.y = y;
    e.h = h;
    e.k = k;
    e.moths = moths;
    e.fire = fire;
    if (typeof color === 'string') e.c.set(color);
    else e.c.copy(color);
  }

  /** A plume of chimney smoke at (x, z), `h` tiles over the ground there: call it each frame while it smokes. */
  chimney(x: number, z: number, h: number) {
    const k = `${Math.round(x * 16)},${Math.round(z * 16)}`;
    let c = this.looseSmoke.get(k);
    if (!c) this.looseSmoke.set(k, (c = { x, y: 0, z, t: Math.random() * 0.4, dark: false, seen: 0 }));
    c.y = this.groundAt(x, z) + h;
    c.seen = this.time;
  }

  private colorKeys = new WeakMap<THREE.Color, string>();
  private setColor(c: THREE.Color, hex: string) {
    if (this.colorKeys.get(c) === hex) return;
    this.colorKeys.set(c, hex);
    c.set(hex);
  }

  private placeLamps() {
    const q = this.lampQ;
    const n = this.lampN;
    this.lampWas = n;
    const cx = this.camX;
    const cy = this.camY;
    // partial selection sort: n is small (a few lamps in view)
    for (let i = 0; i < Math.min(n, LAMP_LIGHTS); i++) {
      let best = i;
      let bd = Infinity;
      for (let j = i; j < n; j++) {
        const d = (q[j].x - cx) ** 2 + (q[j].y - cy) ** 2;
        if (d < bd) ((bd = d), (best = j));
      }
      if (best !== i) [q[i], q[best]] = [q[best], q[i]];
    }
    const delve = this.delve;
    // lamps glow faintly by day and come into their own after dusk
    const dusk = delve ? 1 : 0.45 + 0.75 * (this.day?.night ?? 0);
    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const l = this.lampLights[i];
      if (i >= n || this.quality <= 0) {
        l.intensity = 0;
        continue;
      }
      const e = q[i];
      // an open flame gutters more than a lantern behind glass
      const f = e.fire ? 1.6 : 1;
      const flick = 1 - 0.1 * f + Math.sin(this.time * 7.3 + e.x * 1.7) * 0.06 * f + Math.sin(this.time * 17.1 + e.y) * 0.04 * f;
      // a bright noon needs a stronger lamp to show at all; below ground the flames do the lighting
      l.intensity = (delve ? 7 : 5) * e.k * flick * dusk;
      l.distance = delve ? 7 : 5 + 1.5 * (this.day?.night ?? 0);
      l.color.copy(e.c);
      // a little in front of the lantern, so its own glass is lit too
      l.position.set(e.x, this.groundAt(e.x, e.y) + e.h * VS, e.y + 0.35);
    }
  }

  /** Embers rising from the open flames lit this frame (lamp(..., fire)), at a steady rate shared between them. */
  private flameEmbers() {
    if (this.quality < 2) return;
    const q = this.lampQ;
    let n = 0;
    for (let i = 0; i < this.lampN; i++) if (q[i].fire) n++;
    if ((this.flameT -= this.dt) > 0) return;
    this.flameT = Math.min(1, emberEvery(n));
    if (!n) return;
    let k = Math.floor(Math.random() * n);
    for (let i = 0; i < this.lampN; i++) {
      const e = q[i];
      if (!e.fire || k-- > 0) continue;
      const c = e.c;
      this.sparks.emit({
        x: e.x + (Math.random() - 0.5) * 0.14, y: this.groundAt(e.x, e.y) + (e.h + 0.08) * VS, z: e.y + 0.1,
        vx: (Math.random() - 0.5) * 0.12, vy: 0.45 + Math.random() * 0.35, vz: (Math.random() - 0.5) * 0.08,
        t: 0, life: 0.7 + Math.random() * 0.7, size: 0.03 + Math.random() * 0.02, grav: -0.08, floor: -9, wob: 0.25,
        blink: 8 + Math.random() * 6, spin: Math.random() * 6, r: 0.3 + c.r * 1.1, g: 0.15 + c.g * 1.1, b: 0.05 + c.b * 1.1,
      });
      return;
    }
  }

  /** Last frame's draw calls and triangles, for the perf overlay. */
  stats() {
    const r = this.gl.info.render;
    const t = this.grass.mesh;
    return { calls: r.calls, triangles: r.triangles, quality: this.quality, batches: this.batches.size, mixed: this.mixed.drawn, tufts: t.visible ? t.count : 0, tuftBuilds: this.grass.builds, ripples: this.ripples.n, marks: this.ground.patches, markPixels: this.ground.pixels, shades: this.shadeN, frost: this.frostU.value, rain: this.rainSheet.count, snow: this.snowSheet.count, clouds: this.clouds.mesh.visible, town: this.kitTown?.ready ? this.kitTown.vertices : 0 };
  }

  end() {
    if (!this.delve) this.lavaLamps();
    this.placeLamps();
    this.flameEmbers();
    this.drawRipples();
    this.drawPools();
    for (const [geo, b] of this.batches) {
      // a model drawn only a few times goes in a shared batch: one draw call for all of them, not one each
      const few = b.n > 0 && b.n <= this.fewMax;
      const mixed = geo.userData.sway ? this.mixedSway : this.mixed;
      if (few) mixed.add(geo, b.mats, b.cols, 0, b.n);
      b.mesh.count = few ? 0 : b.n;
      // an empty batch stays out of both passes (no draw call either way, but no per-object work)
      b.mesh.visible = b.mesh.count > 0;
      if (b.n) {
        b.idle = 0;
        if (few) continue;
        b.mesh.instanceMatrix.needsUpdate = true;
        if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
      } else if (++b.idle > 600) {
        this.scene.remove(b.mesh);
        b.mesh.dispose();
        geo.dispose();
        this.batches.delete(geo);
        geo.userData.batch = undefined;
      }
    }
    this.mixed.end();
    this.mixedSway.end();
    this.trails.end();
    for (let i = this.ghostN; i < this.ghosts.length; i++) this.ghosts[i].visible = false;
    for (let i = this.beamN; i < this.beams.length; i++) this.beams[i].visible = false;
    // drop the chunks seen longest ago, never one in view this frame: dropping those (when the view needed more chunks
    // than the cap) rebuilt and dropped some every frame, and they flashed as bare squares
    const keep = Math.max(MAX_CHUNKS, this.chunksInView + 16);
    if (this.terrain.size > keep) {
      const old = [...this.terrain.entries()]
        .filter(([, t]) => t.used !== this.frameNo)
        .sort((a, b) => a[1].used - b[1].used)
        .slice(0, this.terrain.size - keep);
      for (const [k, t] of old) this.dropChunk(k, t.mesh);
    }
    if (this.castersDirty) this.rebuildCasters();
    if (!this.warm.done) this.warmStep();
    if (!this.hold) this.gl.render(this.scene, this.camera);
  }

  private warmStep() {
    this.warm.step(this.scene, () => this.gl.compile(this.scene, this.camera), () => this.shadersReady());
  }
  /**
   * The shadow pass's shaders of these meshes, asked for with the others: `compile` knows nothing of them, and the first
   * shadow stood still for each. As WebGLShadowMap has them: the depth material, the other side of the surface, no fog.
   */
  private compileShadows(meshes: THREE.Mesh[]) {
    const { scene, gl } = this;
    const cast = meshes.filter((m) => m.castShadow);
    const [had, fog, target] = [cast.map((m) => m.material), scene.fog, new THREE.WebGLRenderTarget(1, 1)];
    const depthOf = (m: THREE.Mesh, of: THREE.Material) => {
      const { side, map, alphaMap, alphaTest } = of as THREE.MeshLambertMaterial;
      const depth = m.customDepthMaterial ?? new THREE.MeshDepthMaterial();
      return Object.assign(depth, { side: side === THREE.FrontSide ? THREE.BackSide : side === THREE.BackSide ? THREE.FrontSide : side, map, alphaMap, alphaTest });
    };
    for (const m of cast) m.material = Array.isArray(m.material) ? m.material.map((of) => depthOf(m, of)) : depthOf(m, m.material);
    scene.fog = null;
    gl.setRenderTarget(target);
    try {
      gl.compile(Object.assign(new THREE.Object3D(), { children: cast }), this.camera, scene);
    } finally {
      gl.setRenderTarget(null);
      target.dispose();
      scene.fog = fog;
      cast.forEach((m, i) => (m.material = had[i]));
    }
  }
  private shadersReady(): boolean {
    return this.gl.info.programs!.every((p) => (p as unknown as { isReady(): boolean }).isReady());
  }

  private adapt(dt: number) {
    if (document.visibilityState !== 'visible') return;
    const before = this.quality;
    if (!qualityStep(this, dt)) return;
    this.applyQuality(before);
  }

  /** Make the renderer match `quality` after a change from `before` (both ways). */
  private applyQuality(_before: number) {
    const q = this.quality;
    this.gl.setPixelRatio(q >= 3 ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
    const size = q >= 2 ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.castShadow = q >= 1;
    const ts = this.torchSpot;
    const tsize = q >= 2 ? 1024 : 512;
    if (ts.shadow.mapSize.x !== tsize) {
      ts.shadow.mapSize.set(tsize, tsize);
      ts.shadow.map?.dispose();
      ts.shadow.map = null;
    }
    ts.castShadow = q >= 1;
    // (shaders follow the shadow-casting light count on their own: three.js recompiles when the lights change)
    this.cw = 0; // re-apply the size
  }

  /** House windows glow after dusk (`k` from render/daylight windowGlow), dimmed with a faded house. */
  private lightWindows(k: number) {
    this.kitTown?.light(k, this.time);
    const town = this.town;
    if (!town) return;
    town.showGlow(k > 0.01);
    if (k <= 0.01) return;
    for (let i = 0; i < this.built.length; i++) {
      const b = this.built[i];
      town.setGlow(i, shopLight(b.st.bx, b.st.by, k, this.time) * b.k);
    }
  }

  /** A second pair of feet the houses must not hide (the player's target while they fight it), set by the renderer. */
  private also = { on: false, x: 0, y: 0 };
  alsoSee(on: boolean, x: number, y: number) {
    this.also.on = on;
    this.also.x = x;
    this.also.y = y;
  }

  /** In a planned town the player behind a house is seen through a round opening in it (kit/material.ts). */
  private lookThrough(px: number, py: number, zoom: number, dt: number) {
    const hid = !this.delve && !!this.kitTown?.hidden(px, py);
    if (!hid && !portOpen()) return;
    const [sx, sy] = this.project(px, py, 0.55), r = this.gl.getPixelRatio();
    movePort(hid, dt, sx * r, sy * r, this.v.z * 0.5 + 0.5, TS * zoom * r, this.ch * r);
  }

  private fadeOccluders(px: number, py: number, dt: number) {
    const o = this.also;
    for (let i = 0; i < this.built.length; i++) {
      const b = this.built[i];
      const target = hidesPlayer(b.st, px, py) || (o.on && hidesPlayer(b.st, o.x, o.y)) ? 0.3 : 1;
      if (Math.abs(b.k - target) < 0.001) continue;
      b.k += (target - b.k) * Math.min(1, dt * 8);
      if (Math.abs(b.k - target) < 0.01) b.k = target;
      // a fading building is drawn from its own meshes (its own materials fade), not from the merged town
      this.town?.setOwn(i, b.k < 0.999);
      for (const m of b.mats) {
        const see = b.k < 0.999;
        if (m.transparent !== see) {
          m.transparent = see;
          m.needsUpdate = true;
        }
        m.opacity = b.k;
      }
    }
  }

  // ------------------------------------------------------------------ projection
  project(wx: number, wy: number, h = 0): [number, number] {
    this.v.set(wx, h * VS, wy).project(this.camera);
    return [((this.v.x + 1) / 2) * this.cw, ((1 - this.v.y) / 2) * this.ch];
  }
  /** Screen -> the ground point under it. */
  unproject(sx: number, sy: number): [number, number] {
    this.ndc.set((sx / Math.max(1, this.cw)) * 2 - 1, -((sy / Math.max(1, this.ch)) * 2 - 1));
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(this.ground0, this.v);
    return hit ? [hit.x, hit.z] : [this.camera.position.x, this.camera.position.z];
  }
  /** World rectangle covering the whole (trapezoid) view, padded for tall things near the bottom edge. */
  viewBounds(): [number, number, number, number] {
    const pts = [this.unproject(0, 0), this.unproject(this.cw, 0), this.unproject(0, this.ch), this.unproject(this.cw, this.ch)];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys) + 1.5];
  }

  // ------------------------------------------------------------------ terrain
  /** `one`: builds the nearest missing chunk alone and hands its picture to the graphics card (`prepare`). Returns the chunks built. */
  ensureTerrain(wx0: number, wy0: number, wx1: number, wy1: number, one = false): number {
    const cx0 = Math.max(0, Math.floor(wx0 / CHUNK));
    const cy0 = Math.max(0, Math.floor(wy0 / CHUNK));
    const cx1 = Math.min(Math.ceil(this.host.world.mapW / CHUNK) - 1, Math.floor(wx1 / CHUNK));
    const cy1 = Math.min(Math.ceil(this.host.world.mapH / CHUNK) - 1, Math.floor(wy1 / CHUNK));
    let built = 0;
    const want: [number, number, number][] = [];
    const wait: [number, number, number][] = [];
    const mx = (wx0 + wx1) / 2 / CHUNK;
    const my = (wy0 + wy1) / 2 / CHUNK;
    // the view is a trapezoid: its bounding rectangle's far corners hold chunks the camera never sees
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.frustumM.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    this.chunksInView = 0;
    // the nearest chunk still to build of the ring just outside the view
    let ahead: [number, number] | null = null;
    let aheadD = Infinity;
    const mapX = Math.ceil(this.host.world.mapW / CHUNK) - 1;
    const mapY = Math.ceil(this.host.world.mapH / CHUNK) - 1;
    for (let cy = Math.max(0, cy0 - 1); cy <= Math.min(mapY, cy1 + 1); cy++)
      for (let cx = Math.max(0, cx0 - 1); cx <= Math.min(mapX, cx1 + 1); cx++) {
        const k = cy * 1000 + cx;
        const t = this.terrain.get(k);
        this.chunkBox.min.set(cx * CHUNK - 1, -2, cy * CHUNK - 1);
        this.chunkBox.max.set((cx + 1) * CHUNK + 1, 4, (cy + 1) * CHUNK + 1);
        if (cx < cx0 || cx > cx1 || cy < cy0 || cy > cy1 || !this.frustum.intersectsBox(this.chunkBox)) {
          this.chunkBox.min.addScalar(-CHUNK);
          this.chunkBox.max.addScalar(CHUNK);
          if (!this.frustum.intersectsBox(this.chunkBox)) continue;
          this.chunksInView++; // kept like those in view, or it would be built again and again
          if (t) t.used = this.frameNo;
          else if (this.host.chunkReady?.(cx, cy) ?? true) {
            const d = Math.hypot(cx + 0.5 - mx, cy + 0.5 - my);
            if (d < aheadD) ((aheadD = d), (ahead = [cx, cy]));
          }
          continue;
        }
        this.chunksInView++;
        if (t) t.used = this.frameNo;
        else if (this.host.chunkReady?.(cx, cy) ?? true) want.push([cx, cy, Math.hypot(cx + 0.5 - mx, cy + 0.5 - my)]);
        // a chunked realm's ground still on its way (R1.7): it stands in until its chunk is here
        else wait.push([cx, cy, 0]);
      }
    want.sort((a, b) => a[2] - b[2]);
    // a chunk takes milliseconds to build: past the first screen, build them nearest first within a small budget per
    // frame (at least one), so zooming out stays smooth; the rest stand in flat until their turn
    if (one) {
      if (!want.length) return 0;
      this.nextGround = [want[0][0], want[0][1]];
      return 1;
    }
    const first = this.terrain.size === 0;
    const t0 = performance.now();
    const missing: [number, number, number][] = [];
    if (!want.length && ahead && this.frameNo - this.lastBuilt >= AHEAD_EVERY) this.addChunk(ahead[0], ahead[1]);
    for (const [cx, cy] of want) {
      if (!first && built > 0 && (built >= CHUNKS_A_FRAME || performance.now() - t0 > CHUNK_MS)) break;
      built++;
      this.addChunk(cx, cy);
    }
    for (let i = built; i < want.length; i++) missing.push(want[i]);
    for (const w of wait) missing.push(w);
    this.standIns(missing);
    return built;
  }

  private lastBuilt = 0;
  /** The chunk `ensureTerrain(…, one)` found to be built next. */
  private nextGround: [number, number] = [0, 0];
  private addChunk(cx: number, cy: number, painted = this.host.ground(cx, cy)) {
    this.lastBuilt = this.frameNo;
    const { mesh, caster } = this.buildChunk(cx, cy, painted);
    this.scene.add(still(mesh));
    this.terrain.set(cy * 1000 + cx, { mesh, used: this.frameNo, caster });
    this.terrainRev++;
    if (caster) this.castersDirty = true;
  }

  private standIns(missing: [number, number, number][]) {
    // a chunked realm's colour tiles round the missing chunks, else the solo map's overview
    const win = missing.length ? this.host.standInWindow?.(missing) : undefined;
    const src = win ? win.c : this.host.overview?.();
    if (!src) {
      if (this.standIn) this.standIn.mesh.visible = false;
      return;
    }
    let si = this.standIn;
    if (!si || si.src !== src) {
      if (si) {
        this.scene.remove(si.mesh);
        si.mesh.geometry.dispose();
        (si.mesh.material as THREE.Material).dispose();
        si.tex.dispose();
      }
      const tex = new THREE.CanvasTexture(src);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ map: tex }));
      mesh.receiveShadow = true;
      mesh.visible = false;
      si = this.standIn = { mesh, tex, src, key: '', pixels: win?.key ?? '' };
      this.scene.add(still(mesh));
    } else if (win && si.pixels !== win.key) {
      // the same canvas, new colours in it (a chunk's tile came)
      si.pixels = win.key;
      si.tex.needsUpdate = true;
    }
    const ox = win ? win.x0 : 0;
    const oy = win ? win.y0 : 0;
    const ow = win ? win.w : MAP_W;
    const oh = win ? win.h : MAP_H;
    const key = `${ox},${oy},${ow},${oh}:` + missing.map((m) => m[1] * 1000 + m[0]).sort((a, b) => a - b).join(',');
    if (key === si.key) return;
    si.key = key;
    si.mesh.visible = missing.length > 0;
    if (!missing.length) return;
    const pos = new Float32Array(missing.length * 18);
    const uv = new Float32Array(missing.length * 12);
    let p = 0;
    let q = 0;
    for (const [cx, cy] of missing) {
      const x0 = cx * CHUNK;
      const y0 = cy * CHUNK;
      const x1 = win ? x0 + CHUNK : Math.min(MAP_W, x0 + CHUNK);
      const y1 = win ? y0 + CHUNK : Math.min(MAP_H, y0 + CHUNK);
      for (const [x, y] of [[x0, y0], [x0, y1], [x1, y1], [x0, y0], [x1, y1], [x1, y0]]) {
        pos[p++] = x;
        pos[p++] = 0;
        pos[p++] = y;
        uv[q++] = (x - ox) / ow;
        uv[q++] = 1 - (y - oy) / oh;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    si.mesh.geometry.dispose();
    si.mesh.geometry = geo;
  }

  /** Terrain chunks built so far (a chunked realm's grass is placed again as more of its ground comes). */
  private terrainRev = 0;
  /** The share of the grass tufts kept at this zoom (grass.ts tuftZoomK). */
  private tuftK = 0;
  private tufts: { g: TuftGround & { rev: number }; w: GameWorld; at: number; nx: number; ny: number; moves: number; near: [number, number, number, number][] } | null = null;

  /**
   * A chunked realm's grass (R1.7): `tuftMask`'s rules tile by tile, read from its chunks (ground in memory only): grass
   * and marsh, dry by the sand, never under decor, on a node or unwoven ground, nor on or by a house, a camp, a clay cut
   * or the Hollow Stair. Placed again as more ground comes, at most twice a second.
   */
  private tuftGround(): TuftGround | null {
    const w = this.cur;
    if (!w || !w.ready || !w.decorAt) return null;
    let t = this.tufts;
    if (!t || t.w !== w) {
      const ready = w.ready.bind(w);
      const decorAt = w.decorAt.bind(w);
      const sand = (x: number, y: number) => ready(x, y) && w.tile(x, y) === T.SAND;
      const near: [number, number, number, number][] = [];
      const towns = (w.towns ?? []).map((p) => townGround(p.plan, [p.x, p.y]));
      const g = {
        tuftGround: true as const,
        mapW: w.mapW,
        mapH: w.mapH,
        rev: 0,
        holes: false,
        tile: (x: number, y: number) => w.tile(x, y),
        kind: (x: number, y: number) => {
          if (!ready(x, y)) {
            g.holes = true;
            return 0;
          }
          const look = w.lookAt?.(x, y);
          const k = tuftKind(w.tile(x, y), look === undefined ? undefined : LOOK_NAMES[look]);
          if (!k || !w.walkable(x, y) || decorAt(x, y)) return 0;
          // the clay cuts stay bare
          if (onCutGround(w, x, y, ready)) return 0;
          // in a planned town they grow on its greens only: not on yards, not in the streets
          for (const p of towns) { const s = p.tile(x, y); if (s && s !== 'grass') return 0; }
          for (const r of near) if (x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3]) return 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (sand(x + dx, y + dy)) return TUFT_DRY;
          return k;
        },
      };
      t = this.tufts = { g, w, at: -1, nx: NaN, ny: NaN, moves: 0, near };
    }
    // the houses, camps and the Stair round the view (their ground keeps clear), listed again as the view travels
    if (!(Math.abs(this.camX - t.nx) < 48 && Math.abs(this.camY - t.ny) < 48)) {
      t.nx = this.camX;
      t.ny = this.camY;
      t.near.length = 0;
      const R = 160;
      for (const st of w.stations) if (Math.abs(st.bx - t.nx) < R && Math.abs(st.by - t.ny) < R) t.near.push([st.bx - 1, st.by - 1, st.bx + st.w, st.by + st.h]);
      for (const c of w.camps) if (Math.abs(c.x - t.nx) < R && Math.abs(c.y - t.ny) < R) t.near.push([c.x - 1, c.y - 1, c.x + 2, c.y + 2]);
      const [ex, ey] = delveEntrance(w);
      t.near.push([ex - 2, ey - 2, ex + 2, ey + 2]);
      t.moves++;
      t.at = -1;
    }
    const rev = t.moves * 1e6 + this.terrainRev;
    // (ground that comes where none was missing changes nothing: the ring built ahead of the view)
    if (t.g.rev !== rev && (t.at < 0 || t.g.holes) && this.time - t.at > 0.5) ((t.at = this.time), (t.g.rev = rev));
    return t.g;
  }

  private dropChunk(k: number, mesh: THREE.Mesh) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
    const mat = mesh.material as THREE.MeshLambertMaterial;
    mat.map?.dispose();
    mat.dispose();
    if (this.terrain.get(k)?.caster) this.castersDirty = true;
    this.terrain.delete(k);
  }

  /**
   * The sides of the loaded chunks' blocks (walls, rocks, bridges) as one shadow-casting mesh, rebuilt when chunks
   * come or go. It lives on its own layer, which only the sun's shadow camera sees: one shadow draw call for all the
   * terrain, instead of one per chunk with blocks, each with all its ground triangles (which drew nothing there).
   */
  private rebuildCasters() {
    this.castersDirty = false;
    let n = 0;
    for (const t of this.terrain.values()) n += t.caster?.length ?? 0;
    const pos = new Float32Array(n);
    n = 0;
    for (const t of this.terrain.values())
      if (t.caster) {
        pos.set(t.caster, n);
        n += t.caster.length;
      }
    this.casters.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeBoundingSphere();
    this.casters.geometry = geo;
    this.casters.visible = n > 0;
  }

  /** S2.3: the ground changed (a land woven in on the realm server): every terrain chunk is built again. */
  dropTerrain() {
    for (const [k, t] of [...this.terrain]) this.dropChunk(k, t.mesh);
  }

  private resetWorld() {
    for (const [k, t] of [...this.terrain]) this.dropChunk(k, t.mesh);
    this.cur = this.host.world;
    this.world = soloMap(this.cur);
    this.oaks = null;
    this.ripples.clear();
    this.poolSheet.set(this.host.floor?.() ?? null);
    const w = this.world;
    this.pools = w ? lavaPools((x, y) => w.tile(x, y), MAP_W, MAP_H) : [];
    if (!w) (this.shore?.tex.dispose(), (this.shore = null), (this.shoreMaking = null), (this.foamU.uWaterOn.value.x = 0));
    this.foamU.uMapSize.value.set(this.cur.mapW, this.cur.mapH);
    this.kitTown?.dispose();
    this.kitTown = null;
    // the kit's one picture goes to the graphics card with the world, not with the first town in sight
    if (this.cur.towns?.length) this.gl.initTexture(kitSheet());
    for (const t of this.cur.towns ?? []) townGround(t.plan, [t.x, t.y]);
    this.buildStations();
  }

  /** Every station and house of the map, in the order they are drawn. */
  private allStations(): Station[] {
    const w = this.cur!;
    return w.houses?.length ? [...w.houses, ...w.stations] : w.stations;
  }

  /** The houses of the map's stations, at once (another world). */
  private buildStations() {
    const all = this.allStations();
    this.stationsSeen = all.length;
    this.raising = null;
    this.placeStations(all, all.map((st) => this.raise(st)));
  }

  /** The planned town near the view (one at a time: hubs lie far apart), and the material every such town wears. */
  private kitTown: KitTown | null = null;
  private kitMat: THREE.Material | null = null;
  /** How far the planned town's marks are mended (townmarks.ts), set by the renderer every frame. */
  marks: TownMarks | null = null;

  /**
   * A planned town comes up a few milliseconds a frame before it is in sight, or at once when one arrives inside it (`spread`:
   * a few milliseconds a call all the same). True once it stands, or none is near.
   */
  private raiseTown(spread = false): boolean {
    let t = this.kitTown;
    if (t && !KitTown.near(t, this.camX, this.camY, TOWN_REACH + 20)) (t.dispose(), (t = this.kitTown = null));
    if (!t) for (const p of this.cur?.towns ?? []) if (KitTown.near(p, this.camX, this.camY)) {
      t = this.kitTown = new KitTown(p.plan, p.x, p.y, (this.kitMat ??= kitMaterial()));
      this.stations.add(t.group);
      break;
    }
    if (t && this.marks) t.setMarks(this.marks);
    return !t || t.ready || t.step(spread ? 8 : RAISE_MS, !spread && KitTown.near(t, this.camX, this.camY, 30));
  }
  /** How high the name of a planned town's building hangs, or undefined for any other station. */
  plotTop(st: Station): number | undefined {
    return st.plot ? this.kitTown?.top(st.plot) : undefined;
  }

  private raise(st: Station) {
    if (st.plot) return null; // drawn with its town
    return buildStation(st, this.host.look(st), this.host.facade(st));
  }

  /** The houses being built again a few a frame, before they replace the ones that stand. */
  private raising: { all: Station[]; objs: (THREE.Object3D | null)[] } | null = null;

  /**
   * A chunked realm's awake ring found a hub's stations (their count changed): the houses are built again, a few
   * milliseconds of them a frame (a town took 25 ms at once), then all replaced together. A town already in sight (an
   * arrival, not a walk) is built at once: on a slow device its names stood without houses for over a second.
   */
  private raiseStations() {
    const n = this.cur!.stations.length + (this.cur!.houses?.length ?? 0);
    if (n !== this.stationsSeen) {
      this.stationsSeen = n;
      this.raising = { all: this.allStations().slice(), objs: [] };
    }
    const q = this.raising;
    if (!q) return;
    // (the view's rectangle is the last frame's: moved along with the camera)
    const mx = this.camX - this.viewX;
    const my = this.camY - this.viewY;
    const stands = new Set(this.built.map((b) => b.st));
    const now = newInSight(q.all, stands, this.dx0 + mx, this.dy0 + my, this.dx1 + mx, this.dy1 + my);
    const t0 = performance.now();
    while (q.objs.length < q.all.length) {
      q.objs.push(this.raise(q.all[q.objs.length]));
      if (!now && performance.now() - t0 > RAISE_MS) return;
    }
    this.raising = null;
    this.placeStations(q.all, q.objs);
  }

  private placeStations(all: Station[], raised: (THREE.Object3D | null)[]) {
    for (const c of [...this.stations.children]) {
      if (c === this.kitTown?.group) continue;
      this.stations.remove(c);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
      });
    }
    this.built = [];
    this.smoke = [];
    const objs: THREE.Object3D[] = [];
    for (let i = 0; i < all.length; i++) {
      const st = all[i];
      const o = raised[i];
      if (!o) continue;
      this.stations.add(still(o, true));
      objs.push(o);
      const mats = new Set<THREE.Material>();
      o.traverse((x) => {
        const m = (x as THREE.Mesh).material;
        // window glows are not faded with the house's materials (lightWindows dims them by the fade)
        if (m) for (const mm of Array.isArray(m) ? m : [m]) if (!mm.userData.glow) mats.add(mm);
      });
      this.built.push({ st, mats: [...mats], k: 1 });
      const ch = chimneyOf(st);
      if (ch) this.smoke.push({ x: ch.x, y: ch.top, z: ch.z, t: Math.random(), dark: st.id === 'forge' });
    }
    // the house fronts share one texture (an atlas), so they merge too
    this.facades?.dispose();
    this.facades = atlasFronts(objs);
    this.town = new MergedTown(objs);
    for (const m of this.town.meshes) this.stations.add(still(m));
  }

  /** The shore field the foam is drawn from, for the current world (kept while below ground: the water is hidden). */
  private buildShore() {
    const w = this.world;
    if (!w) return;
    this.setShore(w, waterField((x, y) => w.tile(x, y), (x, y) => w.zoneAt(x, y), MAP_W, MAP_H), 0, 0, MAP_W, MAP_H, false);
  }

  /**
   * A chunked realm's shore field (R1.7): a window of it round the view, made again when the view leaves the window, or,
   * twice a second at most, when ground it was still missing has come. Only ground in memory is read, and a frame makes
   * one part of it.
   */
  private realmShore() {
    const w = this.cur, s = this.shore;
    if (!w?.ready || !w.lookAt) return;
    let m = this.shoreMaking;
    if (m?.w !== w) m = this.shoreMaking = this.nextShore(w, s);
    if (!m) return;
    const r = m.it.next();
    if (!r.done) return;
    this.shoreMaking = null;
    this.setShore(w, r.value.data, m.x, m.y, m.cols, m.rows, r.value.holes, m.rev);
  }

  /** The window a chunked realm's water wants now, its work not begun; null while the one it has will do. */
  private nextShore(w: GameWorld, s: World3D['shore']): World3D['shoreMaking'] {
    const covers = s?.w === w && this.dx0 >= s.x && this.dy0 >= s.y && this.dx1 <= s.x + s.cols && this.dy1 <= s.y + s.rows;
    if (covers && !(s.holes && s.rev !== this.terrainRev && this.time - s.at > 0.5)) return null;
    // (sides in steps of 32 tiles, so that the texture is mostly kept)
    const cols = Math.ceil((this.dx1 - this.dx0 + 2 * SHORE_MARGIN) / 32) * 32, rows = Math.ceil((this.dy1 - this.dy0 + 2 * SHORE_MARGIN) / 32) * 32;
    const x = Math.round((this.dx0 + this.dx1 - cols) / 2), y = Math.round((this.dy0 + this.dy1 - rows) / 2);
    const ready = w.ready!.bind(w), lookAt = w.lookAt!.bind(w);
    const it = windowSteps({ mapW: w.mapW, mapH: w.mapH, ready, tile: (a, b) => w.tile(a, b), look: (a, b) => LOOK_NAMES[lookAt(a, b)] }, x, y, cols, rows);
    return { w, it, x, y, cols, rows, rev: this.terrainRev };
  }

  /** Hands the water its field: the same texture while the window keeps its size. */
  private setShore(w: GameWorld, field: Uint8Array, x: number, y: number, cols: number, rows: number, holes: boolean, rev = this.terrainRev) {
    let tex = this.shore?.tex;
    if (tex && tex.image.width === cols * SHORE_RES && tex.image.height === rows * SHORE_RES) (tex.image.data as Uint8Array).set(field);
    else {
      tex?.dispose();
      tex = new THREE.DataTexture(field, cols * SHORE_RES, rows * SHORE_RES, THREE.RGBAFormat);
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.unpackAlignment = 1;
    }
    tex.needsUpdate = true;
    this.shore = { w, tex, x, y, cols, rows, holes, rev, at: this.time };
    this.foamU.uShore.value = tex;
    this.foamU.uShoreAt.value.set(x, y);
    this.foamU.uShoreSize.value.set(cols, rows);
    this.foamU.uWaterOn.value.x = 1;
  }

  private groundMaterial(map: THREE.Texture, lava: boolean) {
    const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true });
    mat.onBeforeCompile = lava ? this.lavaCompile : this.groundCompile;
    mat.customProgramCacheKey = () => (lava ? 'lava-ground' : 'ground');
    return mat;
  }

  /** The heights of a chunk's tiles and of those round it, and a rock's cut corners: reused by `buildChunk`. */
  private readonly tops = new Float64Array((CHUNK + 2) ** 2);
  private readonly cut = [0, 0, 0, 0];
  /** A terrain chunk's mesh, and its blocks' triangles (positions) for the shadow casters, if it has any. */
  private buildChunk(cx: number, cy: number, painted: HTMLCanvasElement): { mesh: THREE.Mesh; caster: Float32Array | null } {
    const w = this.host.world;
    const map = new THREE.CanvasTexture(upscaled(painted, GROUND_RES));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(8, this.gl.capabilities.getMaxAnisotropy());
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const solo = soloMap(w);
    const shade = solo ? contactShaders(solo) : null;
    // a chunked realm (R1.7): the chunk's own shaders, from its tiles, its decor (read from the chunk) and the houses
    const local = shade ? null : chunkShaders(w, cx * CHUNK - 1, cy * CHUNK - 1);
    const sh = (x: number, y: number) => (!shade ? local![(y - cy * CHUNK + 1) * (CHUNK + 2) + x - cx * CHUNK + 1] : x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? 0 : shade[y * MAP_W + x]);
    // contact shading of a ground corner: darker where walls, rocks and houses stand around it
    const cao = (x: number, y: number) => cornerShade(sh(x - 1, y - 1) + sh(x, y - 1) + sh(x - 1, y) + sh(x, y));
    const tileAt = (x: number, y: number) => w.tile(x, y);
    const corner = (x: number, y: number) => cornerHeight(tileAt, x, y);
    // 1 on lava tiles (their shader glows), only kept for chunks with lava
    const lava: number[] = [];
    let hot = 0;
    let anyLava = false;
    // how much of the Stillwhite's frost a tile takes (the grass), for every chunk's shader
    const frost: number[] = [];
    let rimeK = 0;
    // which blocks of a tile take it: all of them, but where a border runs through it
    const rimes = RIMES.get(painted), rime: number[] = [], every = [0, 0xffff, 0xffff, 0xffff, 0xffff];
    let film = every;
    const U = (x: number) => (x - cx * CHUNK) / CHUNK;
    const V = (y: number) => 1 - (y - cy * CHUNK) / CHUNK;
    const P = (x: number, h: number, y: number, u: number, v: number, k: number) => (pos.push(x, h, y), uv.push(u, v), col.push(k, k, k), lava.push(hot), frost.push(rimeK), rime.push(film[1], film[2], film[3], film[4]));
    // the blocks' sides again, as the chunk's shadow casters: the ground and the block tops face the sun, and the shadow
    // pass draws back faces only (three.js shadowSide), so they never reach the shadow map anyway
    const cast: number[] = [];
    const tri = (a: number[], b: number[], c: number[], caster = false) => {
      for (const p of [a, b, c]) {
        P(p[0], p[1], p[2], p[3], p[4], p[5] ?? 1);
        if (caster) cast.push(p[0], p[1], p[2]);
      }
    };
    // mountains rise in terraces, their corners cut where the painter lays the ground bare (crag.ts, groundpaint.ts)
    const x0 = cx * CHUNK, y0 = cy * CHUNK, tops = this.tops;
    const bedded = (t: number) => SOFT.has(t) || t === T.WATER || t === T.DEEP;
    const crags = cragPlan((x, y) => !this.delve && mountainAt(w, x, y), (x, y) => bedded(w.tile(x, y)), x0, y0, CHUNK);
    for (let j = 0, i = 0; j < CHUNK + 2; j++)
      for (let k = 0; k < CHUNK + 2; k++, i++) {
        const x = x0 + k - 1, y = y0 + j - 1;
        tops[i] = crags.rock(x, y) ? cragUnits(cragTop(crags.depth(x, y), x, y)) : blockHeight(w.tile(x, y));
      }
    const topOf = (x: number, y: number) => tops[(y - y0 + 1) * (CHUNK + 2) + x - x0 + 1];
    for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
      for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
        const t = w.tile(x, y);
        const bh = topOf(x, y);
        const [u0, u1, v0, v1] = [U(x), U(x + 1), V(y), V(y + 1)];
        hot = t === T.LAVA ? 1 : 0;
        if (hot) anyLava = true;
        film = rimes?.get((y - y0) * CHUNK + x - x0) ?? every;
        const rimed = film === every ? frostOn(t) : film[0];
        rimeK = bh ? 0 : rimed;
        if (!bh) {
          const a = [x, corner(x, y), y, u0, v0, cao(x, y)];
          const b = [x + 1, corner(x + 1, y), y, u1, v0, cao(x + 1, y)];
          const c = [x + 1, corner(x + 1, y + 1), y + 1, u1, v1, cao(x + 1, y + 1)];
          const d = [x, corner(x, y + 1), y + 1, u0, v1, cao(x, y + 1)];
          tri(a, d, c);
          tri(a, c, b);
          continue;
        }
        if (crags.rock(x, y)) {
          // (a point of its outline is a corner of the tile or the middle of a side: its foot stands on the ground there, a shore's slope too)
          const mid = (f: (x: number, y: number) => number, [u, v]: CragCorner) => (f(x + Math.floor(u), y + Math.floor(v)) + f(x + Math.ceil(u), y + Math.ceil(v))) / 2;
          const at = (p: CragCorner, bare: boolean) => [x + p[0], p[3] ? mid(corner, p) : p[2], y + p[1], u0 + (u1 - u0) * p[4], v0 + (v1 - v0) * p[5], bare ? mid(cao, p) : p[3] ? WALL_FOOT_AO : 1];
          cragMesh(crags.cut(x, y, this.cut), topOf, x, y, (a, b, c, side, bare) => ((rimeK = bare ? rimed : 0), tri(at(a, bare), at(b, bare), at(c, bare), side)));
          continue;
        }
        const a = [x, bh, y, u0, v0];
        const b = [x + 1, bh, y, u1, v0];
        const c = [x + 1, bh, y + 1, u1, v1];
        const d = [x, bh, y + 1, u0, v1];
        tri(a, d, c);
        tri(a, c, b);
        // a side, seen from outside left->right
        const side = (ax: number, az: number, bx: number, bz: number, lo: number) => {
          // the foot of a wall that meets the ground is in its contact shade
          const foot = lo > -0.05 && bh >= 0.2 ? WALL_FOOT_AO : 1;
          const p = [ax, lo, az, u0, v1, foot];
          const q = [bx, lo, bz, u1, v1, foot];
          const r = [bx, bh, bz, u1, v0];
          const s = [ax, bh, az, u0, v0];
          tri(p, q, r, true);
          tri(p, r, s, true);
        };
        const nb = topOf;
        if (nb(x, y + 1) < bh) side(x, y + 1, x + 1, y + 1, Math.max(BOTTOM, nb(x, y + 1)));
        if (nb(x + 1, y) < bh) side(x + 1, y + 1, x + 1, y, Math.max(BOTTOM, nb(x + 1, y)));
        if (nb(x - 1, y) < bh) side(x, y, x, y + 1, Math.max(BOTTOM, nb(x - 1, y)));
        if (nb(x, y - 1) < bh) side(x + 1, y, x, y, Math.max(BOTTOM, nb(x, y - 1)));
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.setAttribute('frost', new THREE.Float32BufferAttribute(frost, 1));
    geo.setAttribute('rime', new THREE.Uint16BufferAttribute(rime, 4));
    if (anyLava) geo.setAttribute('lava', new THREE.Float32BufferAttribute(lava, 1));
    const mesh = new THREE.Mesh(geo, this.groundMaterial(map, anyLava));
    mesh.receiveShadow = true;
    // its blocks cast through the shared caster mesh (one shadow draw call for all the loaded terrain)
    mesh.castShadow = false;
    return { mesh, caster: cast.length ? new Float32Array(cast) : null };
  }

  // ------------------------------------------------------------------ sprites
  private groundAt(x: number, y: number): number {
    const w = this.host.world;
    return w.tile(Math.floor(x), Math.floor(y - 0.05)) === T.BRIDGE ? 0.07 : 0;
  }

  /**
   * A sprite standing at (x, y) (its feet), as a voxel model. `tint` multiplies its colours (values > 1 brighten:
   * hit flashes, elite glows). `h`: floating that high over the ground (tiles as seen on screen). `pose`: how it is bent
   * (bodylang.ts).
   */
  sprite(spr: HTMLCanvasElement, x: number, y: number, scale = 1, alpha = 1, tint?: THREE.Color, opts?: VoxelOpts, h = 0, pose?: Pose) {
    if (!spr.width || !spr.height) return;
    const geo = this.model(spr, opts, UP);
    this.v.set(x, this.groundAt(x, y) + h * VS, y);
    this.sc.set(scale, scale * VS, scale);
    this.m4.compose(this.v, this.q, this.sc);
    if (pose) bend(this.m4.elements, pose, scale);
    // see-through (a tree over the player's feet, a blink) but still standing there: it keeps its shadow
    if (alpha < 0.98) return this.ghost(geo, alpha, tint, true);
    this.instance(geo, tint);
  }

  /**
   * The glints (render/nightglint.ts) of the model just stood by `sprite`, at strength `k`: small unlit cubes set in its own
   * eyes and crown, in the sparks' one draw call. They grow in, for a dim unlit cube would be a dark spot.
   */
  glint(g: Glint, k: number, ink: { eyes: Ink; rim: Ink }) {
    const z = (g.z - 0.4) * PX;
    const at = (list: number[], ink: Ink, s: number) => {
      const c = this.col.setRGB(ink[0], ink[1], ink[2], THREE.SRGBColorSpace);
      for (let i = 0; i < list.length; i += 2) this.sparks.still(this.m4, (list[i] + 0.5 - g.w / 2) * PX, (g.base - list[i + 1] - 0.5) * PX, z, s * PX, c);
    };
    at(g.eyes, ink.eyes, 1.06 * k);
    at(g.rim, ink.rim, 1.04 * k);
  }

  /** Is somebody with their feet at (x, y) out of sight behind a house? Not behind one that is seen through just now. */
  outOfSight(x: number, y: number): boolean {
    if (this.delve) return false;
    // (the head too: up to 0.7 tiles nearer the wall it still shows over the roof)
    const kit = this.kitTown;
    if (kit && kit.hidden(x, y) && kit.hidden(x, y - 0.7)) return Math.hypot(x - this.camX, y - this.camY) > 2.5;
    for (const b of this.built) if (b.k > 0.6 && hidesPlayer(b.st, x, y) && hidesPlayer(b.st, x, y - 0.4)) return true;
    return false;
  }

  /** A body going down (bodylang.ts `falling`): turned about its middle, sunk `sink` tiles into the ground and faded to `alpha`. */
  topple(spr: HTMLCanvasElement, x: number, y: number, scale: number, d: Down, sink: number, alpha: number, tint?: THREE.Color) {
    if (!spr.width || !spr.height || alpha <= 0.01) return;
    const geo = this.model(spr, undefined, ROLL);
    this.m4.makeTranslation(0, -(spr.height * PX) / 2, 0);
    this.m4.premultiply(this.m4b.makeScale(d.sx, d.sy, 1));
    this.m4.premultiply(this.m4b.makeRotationZ(-d.roll));
    this.m4.premultiply(this.m4b.makeTranslation(0, d.mid, 0));
    this.m4.premultiply(this.m4b.makeScale(scale, scale * VS, scale));
    this.m4.premultiply(this.m4b.makeTranslation(x, this.groundAt(x, y) - sink, y));
    if (alpha < 0.98) return this.ghost(geo, alpha, tint);
    this.instance(geo, tint);
  }

  /**
   * A model turned `yaw` radians about the vertical, this frame: its sprite's +x axis points along the ground
   * direction (cos yaw, sin yaw) instead of across the view like a standing model (yaw 0), so its face looks along
   * (-sin yaw, cos yaw). Its base `h` tiles (as on screen) over (x, y), negative to sink it; `thin` scales its depth.
   * Arrows in flight, a guard's shield-plates.
   */
  turned(spr: HTMLCanvasElement, x: number, y: number, h: number, yaw: number, scale = 1, thin = 1, tint?: THREE.Color, opts?: VoxelOpts) {
    if (!spr.width || !spr.height) return;
    const geo = this.model(spr, opts, yaw ? TURN : UP);
    turnMatrix(this.m4, this.m4b, x, this.groundAt(x, y) + h * VS, y, yaw, scale, thin);
    this.instance(geo, tint);
  }

  /**
   * One glowing mote (unlit spark) from world (x, y), `h` tiles over the ground, flying at (vx, vy, vz) units/s
   * (three.js axes: vz along world y) under gravity `grav` (negative floats up). For effects that aim their sparks:
   * a mender's motes, a howl's rings.
   */
  mote(x: number, y: number, h: number, vx: number, vy: number, vz: number, c: THREE.Color, life: number, size: number, grav = 0, glow = 1.4) {
    const floor = this.groundAt(x, y);
    this.sparks.emit({
      x, y: floor + h * VS, z: y, vx, vy, vz, t: 0, life, size, grav, floor: floor - 9,
      spin: (Math.random() - 0.5) * 10, r: c.r * glow, g: c.g * glow, b: c.b * glow,
    });
  }

  /**
   * A see-through model at this.m4 this frame (pooled meshes: transparency cannot share an instanced batch). `shadow`:
   * it still casts its shadow (a model fading away, like a fallen foe sinking, does not).
   */
  private ghost(geo: VoxelModel, alpha: number, tint?: THREE.Color, shadow = false) {
    let g = this.ghosts[this.ghostN];
    if (!g) {
      const plain = ghostMaterial();
      g = Object.assign(new THREE.Mesh(geo, plain), { plain, sway: null, swayU: { value: 0 } }) as Ghost;
      g.receiveShadow = true;
      castModel(g);
      this.ghosts.push(g);
      this.scene.add(g);
    }
    this.ghostN++;
    g.geometry = geo;
    // swaying foliage (a tree over the player's feet) keeps swaying in step with the instanced trees it left: the
    // same bend and gusts (its own sway strength, the shared wind), and a swaying shadow
    const k = geo.userData.sway;
    if (k && !g.sway) g.sway = withSway(ghostMaterial(), { uSway: g.swayU, uWind: this.windU.uWind });
    g.swayU.value = k;
    const mat = k ? g.sway! : g.plain;
    g.material = mat;
    g.customDepthMaterial = k ? this.swayMat(k).depth : undefined;
    g.castShadow = shadow;
    g.visible = true;
    mat.opacity = Math.max(0, alpha);
    mat.color.copy(tint ?? this.col.setRGB(1, 1, 1));
    g.matrixAutoUpdate = false;
    g.matrix.copy(this.m4);
    g.matrixWorldNeedsUpdate = true;
  }

  /** A burst of voxel particles from world (x, y), `h` tiles above the ground (`unlit`: sparks that glow). */
  /**
   * A shaft of light rising from the ground at (x, y), this frame (rare loot). `k` its strength (0..1), `tall` its
   * height in tiles. Additive and unlit: it glows the same by day and night, and never writes depth.
   */
  beam(x: number, y: number, color: string, k: number, tall: number) {
    if (!this.beamGeo) {
      // an open tapered tube standing on its base; the fade texture runs bright at the foot to nothing at the top
      this.beamGeo = new THREE.CylinderGeometry(0.07, 0.15, 1, 10, 1, true).translate(0, 0.5, 0);
      this.beamFade = beamFadeTexture();
    }
    let m = this.beams[this.beamN];
    if (!m) {
      m = new THREE.Mesh(this.beamGeo, beamMaterial(this.beamFade!));
      m.renderOrder = 3;
      this.beams.push(m);
      this.scene.add(m);
    }
    this.beamN++;
    m.visible = true;
    m.position.set(x, this.groundAt(x, y), y);
    m.scale.set(1, tall * VS, 1);
    const mat = m.material as THREE.MeshBasicMaterial;
    this.setColor(mat.color, color);
    mat.opacity = Math.max(0, Math.min(1, k));
  }

  burst(x: number, y: number, h: number, colors: string[], o: BurstOpts, unlit = false, splash = true) {
    // over the water (a fish caught) the burst starts at the surface, with a ripple (not for things flying over it)
    const wet = this.wet(x, y);
    const floor = wet ? WATER_Y : this.groundAt(x, y);
    const d = unlit ? this.sparks : this.debris;
    d.burst(x, floor + h * VS, y, colors, o);
    d.floorLast(o.n, floor);
    if (wet && splash) this.ripple(x, y, 1, 0.8, 1.3);
  }

  // ------------------------------------------------------------------ water and lava
  /** Open water under world (x, y) (beyond the map edge too). */
  private wet(x: number, y: number): boolean {
    const t = this.host.world.tile(Math.floor(x), Math.floor(y));
    return t === T.WATER || t === T.DEEP;
  }

  /**
   * A ripple spreading on the water at world (x, y): `size` its diameter in tiles, `a` its strength, `life` seconds.
   * Ignored off the water, far from the view, below ground and at the lowest quality.
   */
  ripple(x: number, y: number, size = 1, a = 0.7, life = 1.5, glow = false): boolean {
    if (this.delve || this.quality < 1 || !this.wet(x, y)) return false;
    if (Math.abs(x - this.camX) > 22 || Math.abs(y - this.camY) > 16) return false;
    this.ripples.spawn(x, y, size, a, life, glow);
    return true;
  }

  /**
   * A fishing spot at world (x, y): rings spread from it steadily (`glow`: a shining spot). False when the 3D view
   * cannot show them (a hole in the ice, the lowest quality): the caller then draws its 2D rings.
   */
  fishSpot(x: number, y: number, glow: boolean): boolean {
    if (this.delve || this.quality < 1 || !this.wet(x, y)) return false;
    if (ticks(this.time, this.dt, 1.1, (x * 0.37 + y * 0.61) % 1)) this.ripples.spawn(x, y, 1.25, glow ? 1 : 0.8, 1.8, glow);
    return true;
  }

  /** Fish rising here and there on the water near the view: a ring, sometimes a little splash. */
  private plops(dt: number) {
    if (this.quality < 2 || (this.plopT -= dt) > 0) return;
    this.plopT = 0.35 + Math.random() * 0.6;
    for (let tries = 0; tries < 4; tries++) {
      const x = this.camX + (Math.random() - 0.5) * 24;
      const y = this.camY + (Math.random() - 0.5) * 16;
      if (!this.wet(x, y)) continue;
      const big = Math.random() < 0.2;
      this.ripples.spawn(x, y, big ? 1.3 : 0.6 + Math.random() * 0.4, big ? 0.65 : 0.45, big ? 2 : 1.4);
      if (big) {
        this.debris.burst(x, WATER_Y + 0.02, y, SPLASH, { n: 4, speed: 0.45, up: 1.5, life: 0.55, size: 0.05 });
        this.debris.floorLast(4, WATER_Y);
      }
      return;
    }
  }

  /** The world's tile at (x, y), for the terrain-height helpers (one function for the view's life: no garbage). */
  private tileAt = (x: number, y: number) => this.host.world.tile(x, y);

  /**
   * A walker's feet at world (x, y) this frame (the player, adventurers, monsters). In the shallows by a shore they
   * leave a trail of small rings on the water that spread behind them into a V (a few slow, wide ones while they stand
   * there); through the marsh fainter ones on the sodden ground (high quality only). `phase` (0..1, steady per walker)
   * keeps walkers from ringing in step; `scale` widens a big monster's rings. Pooled: nothing is allocated.
   */
  wade(x: number, y: number, moving: boolean, phase: number, scale = 1) {
    if (this.delve || this.quality < 1 || !this.world || !this.nearView(x, y, 22, 16)) return;
    const kind = wadeKind(this.tileAt, x, y);
    const rate = wakeRate(kind, moving, this.quality);
    if (!rate || !ticks(this.time, this.dt, rate, phase)) return;
    const k = WAKES[kind];
    const h = kind === WADE_WATER ? WATER_Y : groundOn(this.tileAt, x, y) + GROUND_LIFT;
    if (moving) this.ripples.spawn(x, y, k.size * scale, k.a, k.life, false, h);
    else this.ripples.spawn(x, y, k.size * scale * 1.3, k.a * 0.6, k.life * 1.8, false, h);
  }

  private rainDebt = 0;
  /**
   * The Greyrun drizzle on the ground: small rings popping up at random on the water over the view, and fewer on the
   * roads and the town's paving (puddles). Half as many below high quality, none at the lowest.
   */
  private rain(dt: number) {
    const w = this.world;
    const k = rainRingRate(this.season, this.quality);
    if (!k || !w || this.dx1 <= this.dx0) return void (this.rainDebt = 0);
    // the view's tile rectangle (viewRect, last frame's), bounded so a far zoom stays cheap
    const rx = Math.min(RAIN_SPAN_X, this.dx1 - this.dx0);
    const ry = Math.min(RAIN_SPAN_Y, this.dy1 - this.dy0);
    const cx = (this.dx0 + this.dx1) / 2;
    const cy = (this.dy0 + this.dy1) / 2;
    this.rainDebt = Math.min(6, this.rainDebt + k * rx * ry * dt);
    for (let tries = 0; this.rainDebt >= 1 && tries < 12; tries++) {
      this.rainDebt -= 1;
      const x = cx + (Math.random() - 0.5) * rx;
      const z = cy + (Math.random() - 0.5) * ry;
      const on = rainOn(w.tile(Math.floor(x), Math.floor(z)));
      if (!on || Math.random() >= on) continue;
      // one crisp ring per drop (a fish's has a second one trailing it); a puddle's a little smaller and fainter
      if (on >= 1) this.ripples.spawn(x, z, 0.55 + Math.random() * 0.25, 0.5, RAIN_LIFE).single = true;
      else this.ripples.spawn(x, z, 0.5 + Math.random() * 0.2, 0.4, RAIN_LIFE * 0.9, false, groundOn(this.tileAt, x, z) + GROUND_LIFT).single = true;
    }
  }

  /**
   * The Greyrun's drizzle, the Stillwhite's snow and the cloud shadows (sky.ts), this frame: the rain and the snow set
   * in and stop over a few seconds as the season turns (at once below ground), leaning or drifting with the gusts; the shadows drift downwind by day
   * (fading out through dusk), heavier under the Greyrun's sky. `d` is the camera's distance (it sizes the shadows'
   * plane to cover the whole view).
   */
  private sky(dt: number, d: number, night: number) {
    const known = this.season !== null;
    const falls = rainFalls(this.season, this.delve);
    this.rainK = !known ? -1 : this.delve ? 0 : fadeStep(this.rainK, falls ? 1 : 0, dt, RAIN_AIR.fade);
    this.wetK = !known ? -1 : fadeStep(this.wetK, falls ? 1 : 0, dt, RAIN_AIR.fade * 2);
    const spanX = this.dx1 - this.dx0;
    const spanY = this.dy1 - this.dy0;
    this.rainSheet.update(Math.max(0, this.rainK), this.camX, this.camY, spanX, spanY, this.time, rainLean(this.wind), rainShare(this.quality), night, this.res.x, this.res.y, RAIN_AIR.px * this.gl.getPixelRatio());
    this.snowK = !known ? -1 : this.delve ? 0 : fadeStep(this.snowK, snowFalls(this.season, this.delve) ? 1 : 0, dt, SNOW_AIR.fade);
    const ratio = this.gl.getPixelRatio();
    this.snowSheet.update(Math.max(0, this.snowK), this.camX, this.camY, spanX, spanY, this.time, dt, this.wind, snowShare(this.quality), night, this.res.x, this.res.y, this.pxPerTile * ratio, ratio);
    this.cloudOff = cloudStep(this.cloudOff, this.wind, dt);
    this.clouds.update(
      cloudShade(night, this.delve, this.quality), cloudWrap(this.cloudOff * CLOUD.dirX), cloudWrap(this.cloudOff * CLOUD.dirY), Math.max(0, this.wetK),
      this.camX, this.camY, d * 4,
    );
  }

  private nearView(x: number, y: number, rx: number, ry: number): boolean {
    return Math.abs(x - this.camX) < rx && Math.abs(y - this.camY) < ry;
  }

  /** Embers rising from the lava near the view. */
  private embers(dt: number) {
    if (this.quality < 2 || !this.pools.length || (this.emberT -= dt) > 0) return;
    this.emberT = 0.06 + Math.random() * 0.12;
    // a lava tile near the view, bigger pools more often (two passes: no allocation)
    let tot = 0;
    for (const p of this.pools) if (this.nearView(p.x, p.y, 16, 12)) tot += p.n;
    if (!tot) return;
    let k = Math.random() * tot;
    for (const p of this.pools) {
      if (!this.nearView(p.x, p.y, 16, 12) || (k -= p.n) > 0) continue;
      const i = p.tiles[Math.floor(Math.random() * p.n)];
      const x = (i % MAP_W) + Math.random();
      const z = Math.floor(i / MAP_W) + Math.random();
      this.sparks.emit({
        x, y: -0.02, z, vx: (Math.random() - 0.5) * 0.15, vy: 0.35 + Math.random() * 0.35, vz: (Math.random() - 0.5) * 0.15,
        t: 0, life: 1 + Math.random() * 1.2, size: 0.04 + Math.random() * 0.03, grav: -0.1, floor: -9, wob: 0.35,
        blink: 7 + Math.random() * 5, spin: Math.random() * 6, r: 1.3, g: 0.45 + Math.random() * 0.3, b: 0.1,
      });
      return;
    }
  }

  private airDebt = 0;
  /**
   * The season in the air near the view (3D): sap-gold motes over the grass in the Sapwake, ash flakes drifting down in
   * the Cinderwane (the Greyrun's drizzle and the Stillwhite's snow are their own sheets, `sky`).
   */
  private seasonAir(dt: number) {
    const w = this.world;
    if (this.season === null || !w) return;
    const k = ((this.season % SEASON_AIR.length) + SEASON_AIR.length) % SEASON_AIR.length;
    this.airDebt = Math.min(4, this.airDebt + SEASON_AIR[k] * (this.quality >= 2 ? 1 : 0.5) * dt);
    const wind = this.wind;
    for (let tries = 0; this.airDebt >= 1 && tries < 8; tries++) {
      this.airDebt -= 1;
      const x = this.camX + (Math.random() - 0.5) * 26;
      const z = this.camY + (Math.random() - 0.5) * 18;
      const tx = Math.floor(x);
      const tz = Math.floor(z);
      if (tx < 1 || tz < 1 || tx >= MAP_W - 1 || tz >= MAP_H - 1) continue;
      const t = w.tiles[w.idx(tx, tz)];
      const floor = this.groundAt(x, z);
      if (k === 0) {
        if (t !== T.GRASS && t !== T.DARKGRASS) continue;
        this.sparks.emit({
          x, y: floor + 0.3 + Math.random() * 0.8, z, vx: 0.06 + 0.14 * wind, vy: 0.03, vz: 0,
          t: 0, life: 3 + Math.random() * 2, size: 0.04, grav: 0, floor, wob: 0.5, spin: 0, r: 1, g: 0.82, b: 0.32,
        });
      } else if (k === 1) {
        this.debris.emit({
          x, y: floor + 2 + Math.random(), z, vx: 0.12 + 0.25 * wind, vy: -0.22, vz: (Math.random() - 0.5) * 0.1,
          t: 0, life: 9, size: 0.04, grav: 0, floor, wob: 0.8, spin: (Math.random() - 0.5) * 4, r: 0.3, g: 0.28, b: 0.27,
        });
      }
    }
  }

  /** Warm light over the lava pools near the view (they join the lamps' light pool). */
  private lavaLamps() {
    for (const p of this.pools) if (this.nearView(p.x, p.y, 16, 12)) this.lamp(p.x, p.y, 0.7, this.lavaLight, Math.min(1, 0.45 + p.n * 0.05), false, false);
  }

  /**
   * A soft pool of light on the ground at (x, y) this frame, `w` tiles across and `h` deep as the ground layer draws its
   * ellipses (rows squeezed like the view), `a` its opacity; `disc` (the same canvas every call) is its look. Drawn
   * like a mark on the ground layer, but as one instanced quad: a busy night had a hundred lanterns painting the layer.
   */
  lightPool(x: number, y: number, w: number, h: number, a: number, disc: HTMLCanvasElement, tint?: string) {
    let p = this.lightPools.get(disc);
    if (!p) this.lightPools.set(disc, (p = this.makePools(disc, tint !== undefined, LIGHT_POOLS)));
    if (p.n >= p.cap || a <= 0.005) return;
    const i = p.n++;
    this.v.set(x, 0.03, y);
    this.sc.set(w, 1, h / Math.sin(PITCH));
    this.m4.compose(this.v, this.q, this.sc);
    p.mesh.setMatrixAt(i, this.m4);
    (p.alpha.array as Float32Array)[i] = a;
    if (p.tinted) {
      // a white disc times the colour is the disc of that colour (`tint` is a hex colour, parsed once)
      const t = tint ?? '#ffffff';
      let c = this.poolCols.get(t);
      if (!c) this.poolCols.set(t, (c = new THREE.Color(t)));
      p.mesh.setColorAt(i, c);
    }
  }

  private shadeN = 0;
  /**
   * A soft contact shade on the ground around (x, y) this frame, `rx` x `ry` tiles, `a` its strength (`disc`: the same
   * canvas every call), beneath every ground mark. Instanced: painted on a canvas over the view, the shades of a busy
   * town made that canvas repaint and upload every frame.
   */
  shade(x: number, y: number, rx: number, ry: number, a: number, disc: HTMLCanvasElement) {
    let p = this.shades;
    if (!p || p.n >= p.cap) p = this.growShades(disc);
    const i = p.n++;
    this.v.set(x, 0.03, y);
    this.sc.set(rx * 2, 1, ry * 2);
    p.mesh.setMatrixAt(i, this.m4.compose(this.v, this.q, this.sc));
    (p.alpha.array as Float32Array)[i] = a;
  }
  private growShades(disc: HTMLCanvasElement): LightPools {
    const old = this.shades;
    const p = this.makePools(disc, false, old ? old.cap * 2 : SHADES);
    p.mesh.renderOrder = 1.9; // under the ground marks (2): rings keep their colour
    if (old) {
      p.n = old.n;
      p.mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array);
      p.alpha.array.set(old.alpha.array);
      this.scene.remove(old.mesh);
      const mat = old.mesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
      old.mesh.geometry.dispose();
      old.mesh.dispose();
    }
    return (this.shades = p);
  }

  private makePools(disc: HTMLCanvasElement, tinted: boolean, cap: number): LightPools {
    const p = this.poolMesh(disc, tinted, cap);
    this.scene.add(p.mesh);
    return p;
  }

  private poolMesh(disc: HTMLCanvasElement, tinted: boolean, cap: number): LightPools {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const alpha = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPool', alpha);
    const tex = new THREE.CanvasTexture(disc);
    tex.colorSpace = THREE.SRGBColorSpace;
    // like the ground layer: no fog, no tone mapping, under nothing but what stands on it
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPool;\nvarying float vPool;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = aPool;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPool;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vPool;');
    };
    mat.customProgramCacheKey = () => (tinted ? 'light-pool-tint' : 'light-pool');
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.renderOrder = 2.1; // over the ground layer's marks, like the pools painted on it last
    // tinted: the per-pool colour exists before the first draw, so the shader is built with it
    if (tinted) {
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    }
    still(m);
    return { mesh: m, alpha, n: 0, tinted, cap };
  }

  private drawPools() {
    this.shadeN = this.shades?.n ?? 0;
    for (const p of this.shades ? [this.shades, ...this.lightPools.values()] : this.lightPools.values()) {
      const m = p.mesh;
      m.visible = p.n > 0;
      m.count = p.n;
      if (p.n) {
        m.instanceMatrix.needsUpdate = true;
        p.alpha.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      p.n = 0;
    }
  }

  private drawRipples() {
    const R = this.ripples;
    const show = R.n > 0 && !this.delve && this.quality >= 1;
    this.ripMesh.visible = show;
    if (!show) return;
    // they catch the light of the day (dim blue at night); a shining fishing spot keeps its glow
    const night = this.day?.night ?? 0;
    this.ripTint.setRGB(0.95 - 0.55 * night, 0.98 - 0.5 * night, 1 - 0.35 * night);
    const a = this.ripAttr.array as Float32Array;
    for (let i = 0; i < R.n; i++) {
      const r = R.items[i];
      this.v.set(r.x, r.y + 0.004, r.z);
      this.sc.set(r.size, 1, r.size);
      this.m4.compose(this.v, this.q, this.sc);
      this.ripMesh.setMatrixAt(i, this.m4);
      this.ripMesh.setColorAt(i, r.glow ? this.ripGlow : this.ripTint);
      a[i * 3] = r.t / r.life;
      a[i * 3 + 1] = r.single ? -r.a : r.a;
      a[i * 3 + 2] = r.size * 8; // art pixels (16 per tile) across the radius
    }
    this.ripMesh.count = R.n;
    this.ripMesh.instanceMatrix.needsUpdate = true;
    if (this.ripMesh.instanceColor) this.ripMesh.instanceColor.needsUpdate = true;
    this.ripAttr.needsUpdate = true;
  }

  /** After dusk, a few pale moths flutter around the lamps nearest the view (3 each, up to 6 lamps). */
  private moths(night: number) {
    if (night < 0.4 || this.quality < 2) return;
    const lamps = Math.min(this.lampWas, 6);
    if (!lamps || this.sparks.homed() >= lamps * 3) return;
    const e = this.lampQ[Math.floor(Math.random() * lamps)];
    if (!e.moths) return;
    const hy = this.groundAt(e.x, e.y) + e.h * VS;
    const a = Math.random() * Math.PI * 2;
    const pale = 0.82 + Math.random() * 0.15;
    this.sparks.emit({
      x: e.x + Math.cos(a) * 0.35, y: hy + (Math.random() - 0.3) * 0.3, z: e.y + 0.1 + Math.sin(a) * 0.35,
      vx: -Math.sin(a) * 0.8, vy: 0, vz: Math.cos(a) * 0.8,
      t: 0, life: 3 + Math.random() * 3, size: 0.065, grav: 0, floor: -9, wob: 2.4, spin: Math.random() * 6,
      pull: 6, hx: e.x, hy, hz: e.y + 0.1,
      r: pale, g: pale * 0.95, b: pale * 0.78,
    });
  }

  /** Living touches: smoke from chimneys, fish rising, embers over the lava, fireflies over the grass near water at night. */
  /** In a gust, oaks near the view shed a leaf now and then; it flutters down with the wind and settles. */
  private leaves(dt: number) {
    const w = this.world;
    if (!w) return;
    const kind = leavesFor(this.season);
    const rate = leafRate(this.wind, this.quality) * kind.rate;
    if (rate <= 0) return void (this.leafDebt = 0);
    if (!this.oaks) {
      this.oaks = new Map();
      for (const d of w.decor ?? []) {
        if (d.kind !== 'tree') continue;
        const k = (d.x >> 3) * 1024 + (d.y >> 3);
        let l = this.oaks.get(k);
        if (!l) this.oaks.set(k, (l = []));
        l.push(d.x + 0.5, d.y + 1);
      }
    }
    this.leafDebt = Math.min(3, this.leafDebt + rate * dt);
    const wind = this.wind;
    for (let tries = 0; this.leafDebt >= 1 && tries < 6; tries++) {
      const cx = Math.floor((this.camX + (Math.random() - 0.5) * 30) / 8);
      const cy = Math.floor((this.camY + (Math.random() - 0.5) * 20) / 8);
      const l = this.oaks.get(cx * 1024 + cy);
      if (!l) continue;
      const i = Math.floor(Math.random() * (l.length / 2)) * 2;
      const x = l[i] + (Math.random() - 0.5) * 0.9;
      const z = l[i + 1] - 0.1 + (Math.random() - 0.5) * 0.4;
      const floor = this.groundAt(x, z);
      const c = kind.colors[Math.floor(Math.random() * kind.colors.length)];
      this.debris.emit({
        x, y: floor + 1.1 + Math.random() * 0.6, z,
        vx: 0.35 + 0.5 * wind, vy: -0.1, vz: (Math.random() - 0.5) * 0.2,
        t: 0, life: 3.5 + Math.random() * 1.5, size: 0.07, grav: 0.4, floor, wob: 1.4,
        spin: (Math.random() - 0.5) * 8, r: c[0], g: c[1], b: c[2],
      });
      this.leafDebt -= 1;
    }
  }

  /** A chimney's next puff of smoke, when its time comes (only near the view). */
  private puff(c: { x: number; y: number; z: number; t: number; dark: boolean }, dt: number) {
    c.t -= dt;
    if (c.t > 0 || Math.abs(c.x - this.camX) > 22 || Math.abs(c.z - this.camY) > 18) return;
    c.t = 0.3 + Math.random() * 0.25;
    const g = c.dark ? 0.2 + Math.random() * 0.08 : 0.42 + Math.random() * 0.12;
    this.debris.emit({
      x: c.x + (Math.random() - 0.5) * 0.1, y: c.y, z: c.z + (Math.random() - 0.5) * 0.1,
      vx: 0.12 + Math.random() * 0.08, vy: 0.45 + Math.random() * 0.2, vz: -0.04,
      t: 0, life: 2.4 + Math.random() * 0.8, size: 0.11, grow: 1.6, grav: -0.05, floor: -9,
      spin: (Math.random() - 0.5) * 1.5, r: g, g: g, b: g * 1.04,
    });
  }

  private ambience(dt: number) {
    if (this.quality <= 0) return;
    this.plops(dt);
    this.embers(dt);
    this.leaves(dt);
    this.seasonAir(dt);
    this.rain(dt);
    for (const [k, c] of this.looseSmoke) if (this.time - c.seen > 0.5) this.looseSmoke.delete(k);
    for (const c of this.smoke) this.puff(c, dt);
    for (const c of this.looseSmoke.values()) this.puff(c, dt);
    if (this.kitTown) for (const c of this.kitTown.smoke) this.puff(c, dt);
    const night = this.day?.night ?? 0;
    this.moths(night);
    const want = night > 0.35 ? Math.round(36 * Math.min(1, (night - 0.35) / 0.4)) : 0;
    const w = this.world;
    if (!w || this.sparks.flies() >= want) return;
    for (let tries = 0; tries < 6; tries++) {
      const tx = Math.floor(this.camX + (Math.random() - 0.5) * 26);
      const ty = Math.floor(this.camY + (Math.random() - 0.5) * 18);
      if (tx < 2 || ty < 2 || tx >= MAP_W - 2 || ty >= MAP_H - 2) continue;
      const t = w.tiles[w.idx(tx, ty)];
      if (t !== T.GRASS && t !== T.DARKGRASS && t !== T.SWAMP) continue;
      let wet = false;
      for (let dy = -2; dy <= 2 && !wet; dy++) for (let dx = -2; dx <= 2 && !wet; dx++) wet = w.tiles[w.idx(tx + dx, ty + dy)] === T.WATER;
      if (!wet && Math.random() > 0.15) continue; // mostly by the water, a few anywhere in the grass
      const x = tx + Math.random();
      const z = ty + Math.random();
      const floor = this.groundAt(x, z);
      const warm = Math.random() < 0.25;
      this.sparks.emit({
        x, y: floor + 0.25 + Math.random() * 0.6, z, vx: 0, vy: 0, vz: 0,
        t: 0, life: 4 + Math.random() * 4, size: 0.065, grav: 0, floor, wob: 0.9, blink: 3 + Math.random() * 3, fly: true,
        spin: Math.random() * 6, r: warm ? 1 : 0.55, g: warm ? 0.72 : 1, b: warm ? 0.18 : 0.12,
      });
      return;
    }
  }

  /**
   * A held item (weapon, tool) as a thin voxel model rotated by `angle` (counter-clockwise, in the sprite plane)
   * around its grip (`pivX`, `pivY` in model units), with the grip at height `h` tiles over (x, y), `dz` in front.
   */
  held(spr: HTMLCanvasElement, x: number, y: number, h: number, angle: number, pivX: number, pivY: number, dz: number, tint?: THREE.Color) {
    if (!spr.width || !spr.height) return;
    const geo = this.model(spr, HELD, ROLL);
    // rotate around the grip in sprite space, then stretch like every standing model, then place
    this.m4.makeTranslation(-pivX, -pivY, 0);
    this.m4.premultiply(this.m4b.makeRotationZ(angle));
    this.m4.premultiply(this.m4b.makeScale(1, VS, 1));
    this.m4.premultiply(this.m4b.makeTranslation(x, this.groundAt(x, y) + h * VS, y + dz));
    this.instance(geo, tint);
  }

  /**
   * A motion trail this frame, placed like held(): the arc of radius `r` (tiles, in the item's plane) around the grip
   * at height `h` over (x, y), `dz` in front, from polar angle `a0` (tail) to `a1` (head); `k` its strength.
   */
  trail(x: number, y: number, h: number, dz: number, r: number, a0: number, a1: number, k: number, color: THREE.Color) {
    const cy = this.groundAt(x, y) + h * VS;
    const cz = y + dz;
    // pulled toward the camera along its line of sight: the same place on screen, but in front of the head and body
    // the blade sweeps across (things standing truly in front still cover it)
    const c = this.camera.position;
    const k2 = TRAIL_PULL / Math.max(1e-3, Math.hypot(c.x - x, c.y - cy, c.z - cz));
    this.trails.add(x + (c.x - x) * k2, cy + (c.y - cy) * k2, cz + (c.z - cz) * k2, r, a0, a1, VS, k, color);
  }

  /** The swaying sprite material (and its shadow pass) for a sway strength, made once. */
  private swayMat(k: number) {
    let m = this.swayMats.get(k);
    if (!m) this.swayMats.set(k, (m = this.swaying(k)));
    return m;
  }
  private swaying(k: number) {
    const u = { uSway: { value: k }, uWind: this.windU.uWind };
    return {
      mat: withSway(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), this.moonU), u),
      depth: withSway(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), u),
    };
  }
  private swayBatch() {
    const { mat, depth } = this.swaying(0); // (each model brings its own: mixed.ts)
    return new MixedBatch(mat, depth, 1 << 16, 256);
  }

  /** After a frame: a picture that is let go of (figures.ts). Its models leave the batches and the graphics card. */
  forget(spr: HTMLCanvasElement) {
    for (const geo of forgetVoxels(spr)) {
      (geo.userData.sway ? this.mixedSway : this.mixed).forget(geo);
      const b = this.batches.get(geo);
      if (b) (this.scene.remove(b.mesh), b.mesh.dispose(), this.batches.delete(geo), (geo.userData.batch = undefined));
      geo.dispose();
    }
  }

  /** The model of a sprite that stands so. Below ground the torch among them casts the shadows, not the sun. */
  private model(spr: HTMLCanvasElement, opts: VoxelOpts | undefined, stand: Stand): VoxelModel {
    return voxelModel(spr, opts, stand, this.delve);
  }

  private instance(geo: VoxelModel, tint?: THREE.Color) {
    // (a thousand times a frame: written straight into the arrays)
    let b = geo.userData.batch as Batch | undefined;
    if (b?.of !== this) b = this.batches.get(geo);
    if (!b || (b.n + 1) * 16 > b.mats.length) b = this.grow(geo, b);
    const { mats, cols } = b;
    const e = this.m4.elements;
    for (let i = 0, o = b.n * 16; i < 16; i++) mats[o + i] = e[i];
    const o = b.n * 3;
    cols[o] = tint ? tint.r : 1;
    cols[o + 1] = tint ? tint.g : 1;
    cols[o + 2] = tint ? tint.b : 1;
    b.n++;
  }

  private grow(geo: VoxelModel, old?: Batch): Batch {
    const cap = old ? old.mesh.instanceMatrix.count * 2 : 4;
    const { sway } = geo.userData;
    const sm = sway ? this.swayMat(sway) : null;
    const mesh = new THREE.InstancedMesh(geo, sm ? sm.mat : this.spriteMat, cap);
    if (sm) mesh.customDepthMaterial = sm.depth;
    castModel(mesh);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.setColorAt(0, this.col.setRGB(1, 1, 1));
    if (old) {
      mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array);
      if (old.mesh.instanceColor) mesh.instanceColor!.array.set(old.mesh.instanceColor.array);
      this.scene.remove(old.mesh);
      old.mesh.dispose();
    }
    this.scene.add(still(mesh));
    const b: Batch = { mesh, mats: mesh.instanceMatrix.array as Float32Array, cols: mesh.instanceColor!.array as Float32Array, of: this, n: old?.n ?? 0, idle: 0 };
    this.batches.set(geo, b);
    geo.userData.batch = b;
    return b;
  }
}
