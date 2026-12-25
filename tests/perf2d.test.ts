import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ATLAS_PAD, cellUV, packAtlas } from '../src/render/three/atlas';
import { MergedTown } from '../src/render/three/townmerge';
import { groundHeight } from '../src/render/three/water';
import { daylight, edgeOfDay, overWild } from '../src/render/daylight';

describe('terrain shadow casters', () => {
  it('leave out the ground: it always faces the sun, so its back faces never reach the shadow map', () => {
    // steepest ground: corners average 4 tiles, so neighbours differ by at most half the deepest dip
    const dip = -Math.min(...Array.from({ length: 256 }, (_, t) => groundHeight(t)));
    const slope = Math.atan(Math.hypot(dip / 2, dip / 2));
    for (let i = 0; i <= 100; i++) {
      const d = daylight(i / 100);
      // world3d puts the sun at (sunX, sunY, +12) from the view centre
      const elevation = Math.atan2(d.sunY, Math.hypot(d.sunX, 12));
      expect(elevation - slope).toBeGreaterThan(0.15);
      // and the wild's own low sun
      overWild(d, 1, edgeOfDay(d));
      expect(Math.atan2(d.sunY, Math.hypot(d.sunX, 12)) - slope).toBeGreaterThan(0.15);
    }
  });
});

describe('house fronts in one atlas', () => {
  /** A house front as buildings3d makes it: its own material, wearing the shared atlas. */
  const front = (x: number, atlas: THREE.Texture) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.MeshLambertMaterial({ map: atlas }));
    m.position.set(x, 0.5, 3);
    m.receiveShadow = true;
    g.add(m);
    return { g, m };
  };

  it('merge into one mesh, and a fading house gets its own front back', () => {
    const atlas = new THREE.Texture();
    const hs = [front(0, atlas), front(10, atlas), front(20, atlas)];
    const town = new MergedTown(hs.map((h) => h.g));
    expect(town.meshes.length).toBe(1);
    expect((town.meshes[0].material as THREE.MeshLambertMaterial).map).toBe(atlas);
    for (const h of hs) expect(h.m.visible).toBe(false);
    town.setOwn(1, true);
    expect(hs[1].m.visible).toBe(true);
    expect(hs[0].m.visible).toBe(false);
    // its own material fades alone
    expect(hs[1].m.material).not.toBe(hs[0].m.material);
  });
});

/** The house fronts' sizes as buildings3d makes them: (w tiles × 16 × 4) by ((wall band px) × 4). */
const FRONTS = [
  { w: 256, h: 96 },
  { w: 384, h: 124 },
  { w: 320, h: 108 },
  { w: 256, h: 124 },
  { w: 192, h: 92 },
  { w: 448, h: 140 },
  { w: 256, h: 96 },
  { w: 320, h: 108 },
  { w: 384, h: 124 },
];

describe('facade atlas packing', () => {
  it('keeps every cell, with its frame, inside the atlas and clear of the others', () => {
    for (const sizes of [FRONTS, FRONTS.slice(0, 2), [{ w: 3000, h: 40 }, { w: 64, h: 64 }], [{ w: 1, h: 1 }]]) {
      const p = packAtlas(sizes);
      expect(p.cells.length).toBe(sizes.length);
      const P = ATLAS_PAD;
      const framed = p.cells.map((c) => ({ x0: c.x - P, y0: c.y - P, x1: c.x + c.w + P, y1: c.y + c.h + P }));
      p.cells.forEach((c, i) => {
        expect(c.w).toBe(sizes[i].w);
        expect(c.h).toBe(sizes[i].h);
        // cells start on the frame's grid (mip levels line up with their edges)
        expect(c.x % P).toBe(0);
        expect(c.y % P).toBe(0);
        const f = framed[i];
        expect(f.x0).toBeGreaterThanOrEqual(0);
        expect(f.y0).toBeGreaterThanOrEqual(0);
        expect(f.x1).toBeLessThanOrEqual(p.width);
        expect(f.y1).toBeLessThanOrEqual(p.height);
        for (let j = 0; j < i; j++) {
          const g = framed[j];
          const apart = f.x1 <= g.x0 || g.x1 <= f.x0 || f.y1 <= g.y0 || g.y1 <= f.y0;
          expect(apart).toBe(true);
        }
      });
    }
  });

  it('stays small: a power-of-two width, and well under a GPU texture limit for the town', () => {
    const p = packAtlas(FRONTS);
    expect(Math.log2(p.width) % 1).toBe(0);
    expect(p.width).toBeLessThanOrEqual(2048);
    expect(p.height).toBeLessThanOrEqual(2048);
    // not wasteful: the cells fill a fair share of it
    const used = FRONTS.reduce((a, s) => a + s.w * s.h, 0);
    expect(used / (p.width * p.height)).toBeGreaterThan(0.4);
    // a cell wider than the cap widens the atlas instead of overflowing
    expect(packAtlas([{ w: 3000, h: 40 }]).width).toBeGreaterThanOrEqual(3000 + 2 * ATLAS_PAD);
  });

  it('maps a cell texture coordinate onto its texels (v up, as three.js flips canvases)', () => {
    const p = packAtlas(FRONTS);
    const c = p.cells[3];
    const [u0, v1] = cellUV(c, p.width, p.height, 0, 1);
    const [u1, v0] = cellUV(c, p.width, p.height, 1, 0);
    // top-left of the image (u 0, v 1) is its first canvas texel, bottom-right (u 1, v 0) its last
    expect(u0 * p.width).toBeCloseTo(c.x, 9);
    expect((1 - v1) * p.height).toBeCloseTo(c.y, 9);
    expect(u1 * p.width).toBeCloseTo(c.x + c.w, 9);
    expect((1 - v0) * p.height).toBeCloseTo(c.y + c.h, 9);
    // a texel centre of the image lands on the same texel centre in the atlas
    const [u, v] = cellUV(c, p.width, p.height, 10.5 / c.w, 1 - 7.5 / c.h);
    expect(u * p.width).toBeCloseTo(c.x + 10.5, 9);
    expect((1 - v) * p.height).toBeCloseTo(c.y + 7.5, 9);
  });
});
