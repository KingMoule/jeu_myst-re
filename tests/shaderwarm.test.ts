import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { lookStandIns, ShaderWarm, WARM_PATIENCE, WARM_PER_FRAME } from '../src/render/three/shaderwarm';

beforeAll(() => {
  // the window halo is painted on a canvas: nothing here looks at it
  const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: '' };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
});

const keyed = <M extends THREE.Material>(m: M, k: string) => ((m.customProgramCacheKey = () => k), m);
const batch = (k: string) => new THREE.BatchedMesh(1, 3, 0, keyed(new THREE.MeshLambertMaterial({ vertexColors: true }), k));
const source = () => ({
  mixed: batch('tint'),
  mixedSway: Object.assign(batch('sway'), { customDepthMaterial: new THREE.MeshDepthMaterial() }),
  sprite: keyed(new THREE.MeshLambertMaterial({ vertexColors: true }), 'tint'),
  sway: { mat: keyed(new THREE.MeshLambertMaterial({ vertexColors: true }), 'sway'), depth: new THREE.MeshDepthMaterial() },
  ghost: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true }),
  ghostSway: keyed(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true }), 'sway'),
  beam: new THREE.MeshBasicMaterial({ transparent: true, alphaMap: new THREE.Texture(), side: THREE.DoubleSide }),
  ground: ['ground', 'lava-ground'].map((k) => keyed(new THREE.MeshLambertMaterial({ map: new THREE.Texture(), vertexColors: true }), k)),
});

describe('shaders compiled ahead of use', () => {
  it('has one stand-in per look, none twice, none that shows', () => {
    const looks = lookStandIns(source());
    const sig = (m: THREE.Mesh) => {
      const t = m.material as THREE.MeshBasicMaterial;
      return [t.type, !!t.map, !!t.alphaMap, t.vertexColors && m.geometry.getAttribute('color').itemSize, t.transparent, t.side, t.fog, (m as THREE.InstancedMesh).isInstancedMesh ?? false, (m as unknown as THREE.BatchedMesh).isBatchedMesh ?? false, t.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : t.customProgramCacheKey()].join();
    };
    expect(new Set(looks.map(sig)).size).toBe(looks.length);
    for (const m of looks) {
      expect(m.visible).toBe(false);
      expect(m.matrix.determinant()).toBe(0); // shrunk to nothing when drawn
      expect(m.matrixAutoUpdate).toBe(false);
    }
    // the town's merged window glows carry their brightness in the vertex colours' alpha, on both kinds of glow
    expect(looks.filter((m) => (m.material as THREE.MeshBasicMaterial).vertexColors && m.geometry.getAttribute('color').itemSize === 4).length).toBe(2);
  });

  it('compiles once, waits for the driver, then draws each once and leaves the scene', () => {
    const looks = lookStandIns(source());
    const disposed = vi.fn();
    for (const m of looks) (m.material as THREE.Material).addEventListener('dispose', disposed);
    const scene = new THREE.Scene();
    const warm = new ShaderWarm(looks);
    let ready = false;
    let compiled = 0;
    const drawn = new Map<THREE.Object3D, number>();
    const frame = () => {
      warm.step(scene, () => (compiled++, expect(scene.children.length).toBe(looks.length)), () => ready);
      const seen = scene.children.filter((o) => o.visible);
      for (const o of seen) drawn.set(o, (drawn.get(o) ?? 0) + 1);
      return seen.length;
    };
    for (let i = 0; i < 20; i++) expect(frame()).toBe(0); // nothing drawn while the shaders compile
    ready = true;
    for (let i = 0; i < looks.length + 2; i++) expect(frame()).toBeLessThanOrEqual(WARM_PER_FRAME);
    expect(compiled).toBe(1);
    expect(looks.every((m) => drawn.get(m) === 1)).toBe(true);
    expect(warm.done).toBe(true);
    expect(scene.children.length).toBe(0);
    expect(disposed).not.toHaveBeenCalled(); // three.js drops a shader with its last material
  });

  it('gives up waiting on a browser that never says it is ready', () => {
    const warm = new ShaderWarm(lookStandIns(source()));
    const scene = new THREE.Scene();
    for (let i = 0; i < WARM_PATIENCE + warm.looks.length + 3; i++) warm.step(scene, () => {}, () => false);
    expect(warm.done).toBe(true);
  });

  it('says once it is started, so that a world made ahead (World3D.prepare) asks for its shaders one time', () => {
    const warm = new ShaderWarm([]);
    let asked = 0;
    expect(warm.started).toBe(false);
    warm.step(new THREE.Scene(), () => asked++, () => false);
    expect(warm.started).toBe(true);
    warm.step(new THREE.Scene(), () => asked++, () => false);
    expect(asked).toBe(1);
  });
});
