import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Parts } from '../src/render/three/buildings3d';

describe('building parts merge', () => {
  it('bakes solid pieces into one colored mesh', () => {
    const p = new Parts();
    p.box(1, 1, 1, '#ff0000', 0, 0, 0);
    p.box(1, 2, 1, '#0000ff', 5, 1, 0);
    const m = p.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }))!;
    const pos = m.geometry.getAttribute('position');
    const col = m.geometry.getAttribute('color');
    expect(pos.count).toBe(72); // 2 boxes x 12 triangles x 3
    expect(col.count).toBe(72);
    m.geometry.computeBoundingBox();
    expect(m.geometry.boundingBox!.max.x).toBeCloseTo(5.5);
    expect(m.geometry.boundingBox!.max.y).toBeCloseTo(2);
    expect(col.getX(0)).toBeCloseTo(1);
    expect(col.getZ(71)).toBeCloseTo(1);
  });

  it('two-sided pieces get their back faces', () => {
    const p = new Parts();
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    p.add(tri, '#ffffff', 0, 0, 0, true);
    const m = p.mesh(new THREE.MeshBasicMaterial())!;
    const n = m.geometry.getAttribute('normal');
    expect(m.geometry.getAttribute('position').count).toBe(6);
    expect(n.getZ(0)).toBeCloseTo(1);
    expect(n.getZ(3)).toBeCloseTo(-1);
  });

  it('is empty without pieces', () => {
    expect(new Parts().mesh(new THREE.MeshBasicMaterial())).toBeNull();
  });
});
