import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RNG } from '../src/core/rng';
import { KEEP, MixedBatch } from '../src/render/three/mixed';
import { castModel, type VoxelModel } from '../src/render/three/voxel';
import { MergedTown, mergeKey } from '../src/render/three/townmerge';
import { SHINGLE_TOP, roofTint, shingleShade } from '../src/render/three/buildings3d';

/** A model of `n` vertices with the voxel models' attributes (position, normal, colour). */
function model(n: number, x = 0): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([x + (i % 3), i % 2, 0], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}

/** The same as a sprite's model: its corners in an index, the last three cast its shadow. */
function voxels(n: number, x = 0, sway = 0): VoxelModel {
  const g = model(n, x) as VoxelModel;
  g.setIndex(Array.from({ length: n }, (_, i) => i));
  g.setDrawRange(0, n - 3);
  g.userData = { shade: { start: n - 3, count: 3 }, sway };
  return g;
}

/** Instance arrays laid out like an InstancedMesh's: matrices (16 floats each), tints (3 each). */
function instances(list: { x: number; tint?: [number, number, number] }[]) {
  const mats = new Float32Array(list.length * 16);
  const cols = new Float32Array(list.length * 3);
  list.forEach((e, i) => {
    new THREE.Matrix4().makeTranslation(e.x, 0, 0).toArray(mats, i * 16);
    cols.set(e.tint ?? [1, 1, 1], i * 3);
  });
  return { mats, cols };
}

describe('mixed batch (few-of-a-kind models in one draw call)', () => {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  it('draws different models together, with their matrices and tints', () => {
    const b = new MixedBatch(mat);
    const geos = [voxels(6), voxels(9), voxels(12)];
    const { mats, cols } = instances([{ x: 1 }, { x: 2, tint: [2, 1, 1] }, { x: 3 }]);
    geos.forEach((g, i) => b.add(g, mats, cols, i));
    b.end();
    expect(b.mesh.visible).toBe(true);
    expect(b.drawn).toBe(3);
    expect(b.models).toBe(3);
    expect(b.mesh.instanceCount).toBe(3);
    const m = new THREE.Matrix4();
    expect(new THREE.Vector3().setFromMatrixPosition(b.mesh.getMatrixAt(1, m)).x).toBe(2);
    expect(b.mesh.getColorAt(1, new THREE.Color()).r).toBe(2);
  });

  it('draws the part that is seen of each, and its shadow from the other part', () => {
    const b = new MixedBatch(mat);
    const list = [voxels(6), voxels(9), voxels(12)];
    const { mats, cols } = instances(list.map((_, x) => ({ x })));
    list.forEach((g, i) => b.add(g, mats, cols, i));
    b.end();
    // as WebGLRenderer reads them (three.js keeps these to itself: a new version may name them otherwise)
    const lists = b.mesh as unknown as { _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number };
    const drawn = () => Array.from({ length: lists._multiDrawCount }, (_, i) => [lists._multiDrawStarts[i] / b.mesh.geometry.getIndex()!.array.BYTES_PER_ELEMENT, lists._multiDrawCounts[i]]);
    const cam = new THREE.PerspectiveCamera();
    const pass = (shade: boolean) => (shade ? b.mesh.onBeforeShadow({} as never, b.mesh as never, cam, cam, b.mesh.geometry, mat, null as never) : b.mesh.onBeforeRender({} as never, new THREE.Scene(), cam, b.mesh.geometry, mat, null as never), drawn());
    expect(pass(true)).toEqual([[3, 3], [12, 3], [24, 3]]);
    expect(pass(false)).toEqual([[0, 3], [6, 6], [15, 9]]);
    expect(pass(true)).toEqual([[3, 3], [12, 3], [24, 3]]);
    b.add(list[2], mats, cols, 0);
    b.end();
    expect([pass(true), pass(false)]).toEqual([[[24, 3]], [[15, 9]]]);
  });

  it('a mesh of one model does the same', () => {
    const g = voxels(12);
    const m = castModel(new THREE.Mesh(g, mat));
    const cam = new THREE.PerspectiveCamera();
    m.onBeforeShadow({} as never, m as never, cam, cam, g, mat, null as never);
    expect(g.drawRange).toEqual({ start: 9, count: 3 });
    m.onAfterShadow({} as never, m as never, cam, cam, g, mat, null as never);
    expect(g.drawRange).toEqual({ start: 0, count: 9 });
  });

  it('each model brings its own hold of the wind, in its matrix', () => {
    const b = new MixedBatch(mat);
    const { mats, cols } = instances([{ x: 1 }, { x: 2 }]);
    b.add(voxels(6, 0, 0.03), mats, cols, 0);
    b.add(voxels(6), mats, cols, 1);
    b.end();
    const m = new THREE.Matrix4();
    expect([0, 1].map((i) => +b.mesh.getMatrixAt(i, m).elements[3].toFixed(4))).toEqual([0.03, 0]);
  });

  it('reuses its slots, hides the spares and goes away when idle', () => {
    const b = new MixedBatch(mat);
    const geos = [voxels(6), voxels(9), voxels(12)];
    const { mats, cols } = instances([{ x: 1 }, { x: 2 }, { x: 3 }]);
    geos.forEach((g, i) => b.add(g, mats, cols, i));
    b.end();
    // next frame: one model only, in the first slot
    b.add(geos[2], mats, cols, 2);
    b.end();
    expect(b.drawn).toBe(1);
    expect(b.mesh.instanceCount).toBe(3); // no new instances
    expect(b.mesh.getVisibleAt(0)).toBe(true);
    expect(b.mesh.getVisibleAt(1)).toBe(false);
    expect(b.mesh.getVisibleAt(2)).toBe(false);
    b.end();
    expect(b.mesh.visible).toBe(false);
  });

  it('grows past its first capacity', () => {
    const b = new MixedBatch(mat, undefined, 64, 2);
    const geos = Array.from({ length: 10 }, (_, i) => voxels(12 + i));
    const { mats, cols } = instances(geos.map((_, i) => ({ x: i })));
    geos.forEach((g, i) => b.add(g, mats, cols, i));
    b.end();
    expect(b.drawn).toBe(10);
    expect(b.mesh.instanceCount).toBe(10);
    expect(b.mesh.maxInstanceCount).toBeGreaterThanOrEqual(10);
  });

  it('drops models unused for a while to make room, and keeps what is in use', () => {
    const b = new MixedBatch(mat, undefined, 64, 4);
    const { mats, cols } = instances([{ x: 0 }, { x: 1 }]);
    const old = voxels(30);
    b.add(old, mats, cols, 0);
    b.end();
    for (let f = 0; f <= KEEP; f++) b.end();
    const keep = voxels(30);
    b.add(keep, mats, cols, 0);
    b.end();
    for (let f = 0; f < 3; f++) {
      b.add(keep, mats, cols, 0);
      b.add(voxels(30), mats, cols, 1);
      b.end();
      expect(b.drawn).toBe(2);
    }
    // the first model went unused long enough and was dropped when room ran out; the one in use stayed
    expect(b.models).toBe(4);
    // empty models draw nothing and take no slot
    b.add(new THREE.BufferGeometry() as VoxelModel, mats, cols, 0);
    b.end();
    expect(b.drawn).toBe(0);
  });

  it('a model let go of gives its room back at the next packing, and never lends its place to a wrong one', () => {
    const b = new MixedBatch(mat, undefined, 256, 4);
    const r = new RNG(5);
    const { mats, cols } = instances([{ x: 0 }]);
    // each model's own number is in its vertices
    let made = 0;
    const live = Array.from({ length: 6 }, () => voxels(12 + r.int(0, 8), ++made * 10));
    const vertices = () => b.mesh.geometry.getAttribute('position').count;
    for (let f = 0; f < 400; f++) {
      const drawn = live.filter(() => r.next() < 0.7);
      for (const g of drawn) b.add(g, mats, cols, 0);
      b.end();
      drawn.forEach((g, slot) => {
        const at = b.mesh.getGeometryRangeAt(b.mesh.getGeometryIdAt(slot))!;
        const own = g.getAttribute('position');
        expect([at.vertexCount, b.mesh.geometry.getAttribute('position').getX(at.vertexStart)]).toEqual([own.count, own.getX(0)]);
        expect(b.mesh.getVisibleAt(slot)).toBe(true);
      });
      const k = r.int(0, live.length - 1);
      b.forget(live[k]);
      live[k] = voxels(12 + r.int(0, 8), ++made * 10);
    }
    // (400 of them came and went)
    expect(vertices()).toBeLessThanOrEqual(512);
    expect(b.models).toBeLessThanOrEqual(6);
  });
});

/** A fake built station: walls (vertex colours), a roof (shared texture), a front (its own texture), window panes. */
function building(x: number, roofTex: THREE.Texture) {
  const g = new THREE.Group();
  const solid = new THREE.Mesh(model(6, x), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const roofGeo = model(6, x);
  roofGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(12), 2));
  const roof = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ map: roofTex, vertexColors: true, side: THREE.DoubleSide }));
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ map: new THREE.Texture() }));
  front.position.set(x, 0, 1);
  const paneMat = new THREE.MeshBasicMaterial({ color: '#e0902e', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  paneMat.userData.glow = 1;
  paneMat.visible = false;
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2).translate(x, 0.5, 1.01), paneMat);
  for (const m of [solid, roof, front]) m.castShadow = m.receiveShadow = true;
  g.add(solid, roof, front, pane);
  return { g, solid, roof, front, pane };
}

describe('merged town', () => {
  it('merges what is drawn alike, keeps the one-of-a-kind apart', () => {
    const tex = new THREE.Texture();
    const bs = [building(0, tex), building(10, tex), building(20, tex)];
    const town = new MergedTown(bs.map((b) => b.g));
    // walls, roofs, panes
    expect(town.meshes.length).toBe(3);
    for (const b of bs) {
      expect(b.solid.visible).toBe(false);
      expect(b.roof.visible).toBe(false);
      expect(b.pane.visible).toBe(false);
      expect(b.front.visible).toBe(true); // its own texture: stays its own draw call
    }
    const walls = town.meshes.find((m) => !(m.material as THREE.MeshLambertMaterial).map && !(m.material as THREE.Material).userData.glow)!;
    expect(walls.geometry.getAttribute('position').count).toBe(18);
    expect(walls.castShadow).toBe(true);
    // baked in world space
    expect(walls.geometry.getAttribute('position').getX(6)).toBe(10);
  });

  it('gives a fading building its own meshes back, then takes them again', () => {
    const tex = new THREE.Texture();
    const bs = [building(0, tex), building(10, tex)];
    const town = new MergedTown(bs.map((b) => b.g));
    const walls = town.meshes.find((m) => !(m.material as THREE.MeshLambertMaterial).map && !(m.material as THREE.Material).userData.glow)!;
    const pos = walls.geometry.getAttribute('position');
    const before = Array.from(pos.array);
    town.setOwn(1, true);
    expect(bs[1].solid.visible).toBe(true);
    expect(bs[1].roof.visible).toBe(true);
    expect(bs[0].solid.visible).toBe(false);
    // its share collapsed, the other building's untouched
    expect(Array.from(pos.array.slice(18, 36)).every((v) => v === 0)).toBe(true);
    expect(Array.from(pos.array.slice(0, 18))).toEqual(before.slice(0, 18));
    town.setOwn(1, false);
    expect(bs[1].solid.visible).toBe(false);
    expect(Array.from(pos.array)).toEqual(before);
  });

  it('drives each building window glow through vertex alpha', () => {
    const tex = new THREE.Texture();
    const bs = [building(0, tex), building(10, tex)];
    const town = new MergedTown(bs.map((b) => b.g));
    const glow = town.meshes.find((m) => (m.material as THREE.Material).userData.glow)!;
    expect(glow.visible).toBe(false);
    town.showGlow(true);
    expect(glow.visible).toBe(true);
    expect((glow.material as THREE.Material).opacity).toBe(1);
    town.setGlow(1, 0.5);
    const col = glow.geometry.getAttribute('color');
    expect(col.itemSize).toBe(4);
    expect(col.getW(0)).toBe(1);
    expect(col.getW(col.count - 1)).toBe(0.5);
  });

  it('keys meshes by how they are drawn', () => {
    const a = new THREE.Mesh(model(3), new THREE.MeshLambertMaterial({ vertexColors: true }));
    const b = new THREE.Mesh(model(6), new THREE.MeshLambertMaterial({ vertexColors: true }));
    expect(mergeKey(a)).toBe(mergeKey(b));
    b.castShadow = true;
    expect(mergeKey(a)).not.toBe(mergeKey(b));
    const c = new THREE.Mesh(model(3), new THREE.MeshLambertMaterial({ vertexColors: true, map: new THREE.Texture() }));
    expect(mergeKey(a)).not.toBe(mergeKey(c));
    const d = new THREE.Mesh(model(3).deleteAttribute('color'), new THREE.MeshLambertMaterial({ vertexColors: true }));
    expect(mergeKey(a)).not.toBe(mergeKey(d));
  });
});

describe('shared roof pattern', () => {
  it('never needs a texel brighter than white, and gives back each roof colour', () => {
    for (let y = 0; y < 16; y++) expect(shingleShade(y)).toBeLessThanOrEqual(SHINGLE_TOP);
    expect(0.8).toBeLessThanOrEqual(SHINGLE_TOP); // the seams
    // texel (shade / top) times the roof tint = the roof colour times the shade, as each roof's own texture had it
    const base = new THREE.Color('#9b2d2d');
    const k = shingleShade(1);
    const got = roofTint('#9b2d2d').multiplyScalar(k / SHINGLE_TOP);
    expect(got.r).toBeCloseTo(base.r * k, 6);
    expect(got.g).toBeCloseTo(base.g * k, 6);
  });
});
