/** What the town kit looks like on the graphics card: its one material, the porthole in it, and the mesh of a body. */
import * as THREE from 'three';
import { glowMaterials } from '../buildings3d';
import type { Kit } from './kit';
import { kitSheet } from './sheet';

/** The porthole's radius, in tiles. */
export const PORT_R = 1.7;
/** Seconds it takes to open or close. */
const PORT_T = 0.15;
/** Shared by every kit material: how far open (0 to 1), and where (pixels from the left and the bottom, the depth of the player, the radius in pixels). */
const open = { value: 0 };
const port = { value: new THREE.Vector4(0, 0, 0, 1) };

/** Once a frame: opens the porthole while the player is hidden, closes it when not. (sx, sy) in device pixels from the top left. */
export function movePort(hidden: boolean, dt: number, sx: number, sy: number, depth: number, pxPerTile: number, height: number) {
  open.value = Math.max(0, Math.min(1, open.value + ((hidden ? 1 : -1) * dt) / PORT_T));
  if (hidden) port.value.set(sx, height - sy, depth, PORT_R * pxPerTile);
}
export const portOpen = () => open.value;

/** Houses are simply not drawn in a round opening about the hidden player: a dotted edge, no see-through pass, no draw call. */
function porthole(m: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  m.onBeforeCompile = (s) => {
    s.uniforms.uPortK = open;
    s.uniforms.uPort = port;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPortK;
uniform vec4 uPort;
float portDots(vec2 a) { a = mod(floor(a), 4.); vec2 b = floor(a * .5), c = a - 2. * b; return (4. * mod(2. * c.x + 3. * c.y, 4.) + mod(2. * b.x + 3. * b.y, 4.)) / 16.; }`)
      .replace('void main() {', `void main() {
  if (uPortK > 0. && gl_FragCoord.z < uPort.z) {
    float cut = uPortK * (1. - smoothstep(.62, 1., length(gl_FragCoord.xy - uPort.xy) / uPort.w));
    if (cut > .02 && portDots(gl_FragCoord.xy) < cut) discard;
  }`);
  };
  m.customProgramCacheKey = () => 'kit';
  // three.js leaves both hooks out of a clone, and the town's merge clones its materials
  m.clone = () => porthole(new THREE.MeshLambertMaterial().copy(m));
  return m;
}
/** The one material of every kit building, yard and wall. `map` is for the stand-in that compiles its shader ahead (shaderwarm.ts). */
export const kitMaterial = (map: THREE.Texture = kitSheet()) => porthole(new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.5 }));

const f32 = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
/** The meshes of a body with its corner at (x, z): the building, and its lit windows (hidden by day). */
export function kitMesh(k: Kit, x: number, z: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group(), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', f32(k.pos, 3));
  geo.setAttribute('normal', f32(k.nor, 3));
  geo.setAttribute('color', f32(k.col, 3));
  geo.setAttribute('uv', f32(k.uv, 2));
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  if (k.halos.length) {
    const { pane, halo } = glowMaterials();
    const add = (pos: number[], uv: number[], m: THREE.Material, order: number) => {
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', f32(pos, 3));
      q.setAttribute('uv', f32(uv, 2));
      q.computeVertexNormals();
      m.userData.glow = 1;
      m.visible = false;
      const o = new THREE.Mesh(q, m);
      o.renderOrder = order;
      g.add(o);
    };
    if (k.panes.length) add(k.panes, new Array((k.panes.length / 3) * 2).fill(0), pane, 2);
    add(k.halos, k.haloUv, halo, 3);
  }
  g.position.set(x, 0, z);
  return g;
}
