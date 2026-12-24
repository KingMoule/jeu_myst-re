import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { glintColor } from '../src/render/three/world3d';
import { T } from '../src/game/world';
import { ASHEN_ZONES, COLD_ZONES, MURK_BLUR, MURKY_ZONES, SHORE_RES, shoreField, softDepth, waterField, windowField } from '../src/render/three/water';

describe('Water 2: the water field', () => {
  // a 24×8 map: water everywhere but a strip of grass at the top; the right half is a murky zone
  const w = 24;
  const h = 8;
  const tile = (x: number, y: number) => (y < 2 ? T.GRASS : y < 4 ? T.WATER : T.DEEP);
  const zone = (x: number) => (x < 12 ? 1 : MURKY_ZONES[0]);
  const f = waterField(tile, (x) => zone(x), w, h);
  const W = w * SHORE_RES;
  const at = (x: number, y: number, ch: number) => f[((y * SHORE_RES + 1) * W + x * SHORE_RES + 1) * 4 + ch];

  it('carries the shore field in its red channel, the shallows as they are', () => {
    const d = shoreField(tile, w, h);
    expect(f.length).toBe(d.length * 4);
    for (let i = 0; i < d.length; i += 7) {
      if (d[i] <= 90) expect(f[i * 4]).toBe(d[i]);
      else expect(f[i * 4]).toBeGreaterThan(90);
    }
    expect(at(5, 0, 0)).toBe(0); // dry
    expect(at(5, 7, 0)).toBe(255); // deep
  });

  it('measures a tall map a band at a time and gets the same depth', () => {
    const lake = (x: number, y: number) => ((x * 5 + y * 3) % 17 < 6 ? T.GRASS : y % 9 < 4 ? T.WATER : T.DEEP);
    const whole = softDepth(shoreField(lake, 6, 70), 6 * SHORE_RES, 70 * SHORE_RES), banded = waterField(lake, () => 1, 6, 70);
    expect(banded.filter((_, i) => i % 4 === 0)).toEqual(whole);
  });

  it('makes a deep tile in shallow water a soft patch, with no square edge', () => {
    const pit = (x: number, y: number) => (x >= 6 && x < 9 && y >= 6 && y < 9 ? T.DEEP : T.WATER);
    const g = waterField(pit, () => 1, 15, 15), W2 = 15 * SHORE_RES;
    const row = Array.from({ length: W2 }, (_, X) => g[((7 * SHORE_RES + 2) * W2 + X) * 4]);
    expect(Math.max(...row)).toBeGreaterThan(row[2] + 40);
    for (let X = 1; X < W2; X++) expect(Math.abs(row[X] - row[X - 1]), `texel ${X}`).toBeLessThan(20);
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

  // [name, the solo zone, the field's channel, the looks of a chunked realm]
  const climates: [string, number, number, string[]][] = [
    ['murky', MURKY_ZONES[0], 1, ['marsh', 'bog', 'reeds']],
    ['cold', COLD_ZONES[0], 2, ['snow', 'frost', 'tundra']],
    ['ashen', ASHEN_ZONES[0], 3, ['ash', 'cinder', 'slag']],
  ];
  for (const [name, z, ch, looks] of climates) {
    const channels = (g: Uint8Array, x: number) => [1, 2, 3].map((c) => g[((5 * SHORE_RES + 1) * W + x * SHORE_RES + 1) * 4 + c]);
    const only = (v: number) => [1, 2, 3].map((c) => (c === ch ? v : 0));

    it(`has a ${name} water in its zone, fading over the edge, and no other climate`, () => {
      const g = waterField(tile, (x) => (x < 12 ? 1 : z), w, h);
      expect(channels(g, 0)).toEqual(only(0));
      expect(channels(g, 23)).toEqual(only(255));
      const fade = [9, 10, 11, 12, 13, 14].map((x) => channels(g, x)[ch - 1]);
      expect(fade).toEqual([...fade].sort((a, b) => a - b));
      expect(new Set(fade).size).toBe(fade.length);
      expect(fade[0]).toBeGreaterThan(0);
      expect(fade[5]).toBeLessThan(255);
    });

    it(`blends ${name} water with no step along the grid`, () => {
      const g = waterField(tile, (x) => (x < 12 ? 1 : z), w, h);
      const row = Array.from({ length: W }, (_, X) => g[((5 * SHORE_RES + 1) * W + X) * 4 + ch]);
      for (let X = 1; X < W; X++) expect(Math.abs(row[X] - row[X - 1]), `texel ${X}`).toBeLessThanOrEqual(Math.ceil(255 / ((2 * MURK_BLUR + 1) * SHORE_RES)));
    });

    it(`takes a ${name} water from the tile's look where looks are given`, () => {
      for (const look of looks) expect(channels(waterField(tile, () => 1, w, h, SHORE_RES, () => look), 5), look).toEqual(only(255));
      // the zone says nothing then
      expect(channels(waterField(tile, () => z, w, h, SHORE_RES, () => 'meadow'), 5)).toEqual([0, 0, 0]);
    });
  }
});

describe('Water 2: a chunked realm, a window of it', () => {
  // a 40×40 realm: a lake east of x = 20 in a fen south of y = 20; nothing west of x = 8 is in memory yet
  const ground = {
    mapW: 40,
    mapH: 40,
    ready: (x: number) => x >= 8,
    tile: (x: number) => {
      expect(x).toBeGreaterThanOrEqual(8); // reading what is not in memory would make it
      return x < 20 ? T.GRASS : T.DEEP;
    },
    look: (x: number, y: number) => (y >= 20 ? 'marsh' : 'meadow'),
  };
  const texel = (d: Uint8Array, cols: number, x: number, y: number, ch: number) => d[((y * SHORE_RES + 1) * cols * SHORE_RES + x * SHORE_RES + 1) * 4 + ch];

  it('reads depth and climate from where the window stands, and says when ground is missing', () => {
    const { data, holes } = windowField(ground, 4, 10, 24, 24);
    expect(data.length).toBe(24 * 24 * SHORE_RES * SHORE_RES * 4);
    expect(holes).toBe(true);
    expect(texel(data, 24, 0, 5, 0)).toBe(0); // missing: dry
    expect(texel(data, 24, 20, 2, 0)).toBe(255); // x 24: deep
    expect(texel(data, 24, 20, 2, 1)).toBe(0); // y 12: meadow
    expect(texel(data, 24, 20, 20, 1)).toBe(255); // y 30: marsh
  });

  it('tints water by the land round it: its own tiles say only sea, lake or river', () => {
    const coast = { mapW: 40, mapH: 40, ready: () => true, tile: (x: number) => (x < 20 ? T.GRASS : T.DEEP), look: (x: number) => (x < 20 ? 'snow' : 'lake') };
    const { data } = windowField(coast, 4, 4, 32, 8);
    const cold = (x: number) => texel(data, 32, x - 4, 4, 2);
    expect(cold(20)).toBe(255); // along the coast
    expect(cold(23)).toBeGreaterThan(0);
    expect(cold(23)).toBeLessThan(255);
    expect(cold(28)).toBe(0); // well out
  });

  it('has no holes where all is in memory, and open sea off the map', () => {
    const { data, holes } = windowField(ground, 30, 10, 16, 8);
    expect(holes).toBe(false);
    expect(texel(data, 16, 14, 4, 0)).toBe(255); // x 44: off the map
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
