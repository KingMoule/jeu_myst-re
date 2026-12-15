import { describe, expect, it } from 'vitest';
import { T } from '../src/game/world';
import { MURK_BLUR, MURKY_ZONES, SHORE_RES, shoreField, waterField } from '../src/render/three/water';

describe('Water 2: the water field', () => {
  // a 24×8 map: water everywhere but a strip of grass at the top; the right half is a murky zone
  const w = 24;
  const h = 8;
  const tile = (x: number, y: number) => (y < 2 ? T.GRASS : y < 4 ? T.WATER : T.DEEP);
  const zone = (x: number) => (x < 12 ? 1 : MURKY_ZONES[0]);
  const f = waterField(tile, (x) => zone(x), w, h);
  const W = w * SHORE_RES;
  const at = (x: number, y: number, ch: number) => f[((y * SHORE_RES + 1) * W + x * SHORE_RES + 1) * 2 + ch];

  it('carries the shore field in its red channel', () => {
    const d = shoreField(tile, w, h);
    expect(f.length).toBe(d.length * 2);
    for (let i = 0; i < d.length; i += 97) expect(f[i * 2]).toBe(d[i]);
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
});
