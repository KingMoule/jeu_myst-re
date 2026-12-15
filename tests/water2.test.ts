import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { glintColor } from '../src/render/three/world3d';
import { T } from '../src/game/world';
import { COLD_ZONES, MURK_BLUR, MURKY_ZONES, SHORE_RES, shoreField, waterField } from '../src/render/three/water';

describe('Water 2: the water field', () => {
  // a 24×8 map: water everywhere but a strip of grass at the top; the right half is a murky zone
  const w = 24;
  const h = 8;
  const tile = (x: number, y: number) => (y < 2 ? T.GRASS : y < 4 ? T.WATER : T.DEEP);
  const zone = (x: number) => (x < 12 ? 1 : MURKY_ZONES[0]);
  const f = waterField(tile, (x) => zone(x), w, h);
  const W = w * SHORE_RES;
  const at = (x: number, y: number, ch: number) => f[((y * SHORE_RES + 1) * W + x * SHORE_RES + 1) * 4 + ch];

  it('carries the shore field in its red channel', () => {
    const d = shoreField(tile, w, h);
    expect(f.length).toBe(d.length * 4);
    for (let i = 0; i < d.length; i += 97) expect(f[i * 4]).toBe(d[i]);
    expect(at(5, 0, 0)).toBe(0); // dry
    expect(at(5, 7, 0)).toBe(255); // deep
  });

  it('is murky in the murky zone, clear far from it, and fades across the edge', () => {
    expect(at(23, 5, 1)).toBe(255);
    expect(at(0, 5, 1)).toBe(0);
    expect(at(12 - MURK_BLUR - 1, 5, 1)).toBe(0);
    const a = at(10, 5, 1);
    const b = at(13, 5, 1);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThan(255);
  });

  it('is cold in a cold zone only', () => {
    expect(at(23, 5, 2)).toBe(0);
    const g = waterField(tile, () => COLD_ZONES[0], w, h);
    expect(g[((5 * SHORE_RES + 1) * W + 3 * SHORE_RES + 1) * 4 + 2]).toBe(255);
    expect(g[((5 * SHORE_RES + 1) * W + 3 * SHORE_RES + 1) * 4 + 1]).toBe(0);
  });
});

describe('Water 2c: glints', () => {
  it('are cool white under a white sun and warm under a dusk sun', () => {
    const c = new THREE.Color();
    glintColor(c, new THREE.Color(1, 1, 1));
    expect(c.b).toBeGreaterThanOrEqual(c.r);
    glintColor(c, new THREE.Color(1, 0.5, 0.25));
    expect(c.r).toBeGreaterThan(c.b);
    expect(c.r).toBeLessThanOrEqual(1);
  });
});
