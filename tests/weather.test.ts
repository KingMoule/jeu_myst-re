import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SEASONS } from '../src/data/seasons';
import { WORLD_SEED } from '../src/game/save';
import { MAP_H, MAP_W, T, World } from '../src/game/world';
import { groundOn, RipplePool, WATER_Y } from '../src/render/three/water';
import {
  FROST_FADE, frostOn, frostStep, frostTarget, GREYRUN, PUDDLE_SHARE, RAIN_LIFE, RAIN_SPAN_X, RAIN_SPAN_Y, rainOn, rainRingRate, RAIN_RINGS, seasonOf, STILLWHITE,
  WADE_EDGE, WADE_MARSH, WADE_NONE, WADE_WATER, wadeKind, WAKES, wakeRate,
} from '../src/render/three/weather';
import { groundShader, RIPPLES, withSway, withTintGlow } from '../src/render/three/world3d';

/** A small map from rows of characters: '.' grass, '~' water, '#' deep, '=' bridge, 'm' marsh, 'i' ice, 'r' road. */
function grid(rows: string[]) {
  const key: Record<string, number> = { '.': T.GRASS, '~': T.WATER, '#': T.DEEP, '=': T.BRIDGE, m: T.SWAMP, i: T.ICE, r: T.ROAD };
  const h = rows.length;
  const w = rows[0].length;
  const tile = (x: number, y: number) => key[rows[Math.max(0, Math.min(h - 1, y))][Math.max(0, Math.min(w - 1, x))]];
  return { w, h, tile };
}

describe('wakes: what the feet wade through', () => {
  it('a beach by shallow water stays dry; only the very waterline wets the feet', () => {
    const g = grid(['...~~', '...~~', '...~~']);
    expect(wadeKind(g.tile, 1.5, 1.5)).toBe(WADE_NONE);
    expect(wadeKind(g.tile, 2.5, 1.5)).toBe(WADE_NONE); // the shore tile's middle: on the sand
    expect(wadeKind(g.tile, 2.995, 1.5)).toBe(WADE_WATER); // right at the water's edge
    expect(groundOn(g.tile, 2.995, 1.5)).toBeLessThan(WATER_Y + WADE_EDGE);
    expect(wadeKind(g.tile, 3.5, 1.5)).toBe(WADE_WATER);
  });

  it('the shore by deep water and a spit of land into the lake are shallows', () => {
    const deep = grid(['..##', '..##', '..##']);
    expect(wadeKind(deep.tile, 1.5, 1.5)).toBe(WADE_WATER);
    expect(wadeKind(deep.tile, 0.5, 1.5)).toBe(WADE_NONE);
    // a lone land tile with water on three sides: its tip dips under the water
    const spit = grid(['~~~~~', '~~.~~', '~~.~~', '.....']);
    expect(wadeKind(spit.tile, 2.5, 1.2)).toBe(WADE_WATER);
  });

  it('the marsh rings, the water wins over it; planks and ice never ring', () => {
    const g = grid(['mmmmm', 'mmmmm', 'mmmmm']);
    expect(wadeKind(g.tile, 2.5, 1.5)).toBe(WADE_MARSH);
    const shore = grid(['mm##', 'mm##', 'mm##']);
    expect(wadeKind(shore.tile, 1.5, 1.5)).toBe(WADE_WATER);
    const bridge = grid(['~~~~~', '==.==', '~~~~~']);
    expect(wadeKind(bridge.tile, 0.5, 1.5)).toBe(WADE_NONE);
    const ice = grid(['iii', 'i~i', 'iii']);
    expect(wadeKind(ice.tile, 0.5, 0.5)).toBe(WADE_NONE);
    expect(wadeKind(grid(['rrr']).tile, 1.5, 0.5)).toBe(WADE_NONE);
  });

  it('ring rates follow the quality: none at 0, the marsh only at high quality, a few slow rings standing still', () => {
    for (const k of [WADE_NONE, WADE_WATER, WADE_MARSH]) {
      expect(wakeRate(k, true, 0)).toBe(0);
      expect(wakeRate(k, false, 0)).toBe(0);
    }
    expect(wakeRate(WADE_NONE, true, 3)).toBe(0);
    expect(wakeRate(WADE_WATER, true, 1)).toBeGreaterThan(0);
    expect(wakeRate(WADE_WATER, false, 1)).toBeGreaterThan(0);
    expect(wakeRate(WADE_WATER, false, 3)).toBeLessThan(wakeRate(WADE_WATER, true, 3));
    expect(wakeRate(WADE_MARSH, true, 1)).toBe(0);
    expect(wakeRate(WADE_MARSH, true, 2)).toBeGreaterThan(0);
    expect(wakeRate(WADE_MARSH, false, 3)).toBe(0);
    expect(wakeRate(9, true, 3)).toBe(0);
    // the marsh's rings are fainter and smaller than the water's; nothing is wider than a tile
    expect(WAKES[WADE_MARSH].a).toBeLessThan(WAKES[WADE_WATER].a);
    expect(WAKES[WADE_MARSH].size).toBeLessThan(WAKES[WADE_WATER].size);
    for (const w of WAKES) expect(w.size).toBeLessThanOrEqual(1);
  });

  it('the realm has shallows and marsh to wade through', () => {
    const w = new World(WORLD_SEED);
    const tile = (x: number, y: number) => w.tile(x, y);
    let wet = 0;
    let marsh = 0;
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++) {
        if (!w.walkable(x, y)) continue;
        const k = wadeKind(tile, x + 0.5, y + 0.5);
        if (k === WADE_WATER) wet++;
        else if (k === WADE_MARSH) marsh++;
      }
    expect(wet).toBeGreaterThan(10);
    expect(marsh).toBeGreaterThan(500);
  });
});

describe('the Greyrun drizzle on the ground', () => {
  it('rings only in the Greyrun, half below high quality, none at the lowest', () => {
    expect(SEASONS[GREYRUN].id).toBe('greyrun');
    for (let s = 0; s < SEASONS.length; s++) if (s !== GREYRUN) expect(rainRingRate(s, 3)).toBe(0);
    expect(rainRingRate(null, 3)).toBe(0);
    expect(rainRingRate(GREYRUN, 3)).toBe(RAIN_RINGS);
    expect(rainRingRate(GREYRUN, 2)).toBe(RAIN_RINGS);
    expect(rainRingRate(GREYRUN, 1)).toBeCloseTo(RAIN_RINGS / 2);
    expect(rainRingRate(GREYRUN, 0)).toBe(0);
    // any integer season index folds back
    expect(rainRingRate(GREYRUN + SEASONS.length * 3, 3)).toBe(RAIN_RINGS);
    expect(rainRingRate(GREYRUN - SEASONS.length, 3)).toBe(RAIN_RINGS);
  });

  it('rings the water, fewer on the roads and the paving, nothing else', () => {
    expect(rainOn(T.WATER)).toBe(1);
    expect(rainOn(T.DEEP)).toBe(1);
    expect(rainOn(T.ROAD)).toBe(PUDDLE_SHARE);
    expect(rainOn(T.FLOOR)).toBe(PUDDLE_SHARE);
    expect(PUDDLE_SHARE).toBeGreaterThan(0);
    expect(PUDDLE_SHARE).toBeLessThan(1);
    for (const t of [T.GRASS, T.DARKGRASS, T.SAND, T.SWAMP, T.SNOW, T.ICE, T.BRIDGE, T.WALL, T.LAVA, T.ASH]) expect(rainOn(t)).toBe(0);
  });

  it('a view all of water leaves room in the ripple pool for wakes and fish', () => {
    // rings alive at once over the widest raining window, at high quality
    expect(RAIN_RINGS * RAIN_SPAN_X * RAIN_SPAN_Y * RAIN_LIFE).toBeLessThan(RIPPLES * 0.7);
    // the default view (about 30 x 20 tiles) is covered
    expect(RAIN_SPAN_X).toBeGreaterThanOrEqual(30);
    expect(RAIN_SPAN_Y).toBeGreaterThanOrEqual(20);
  });
});

describe('the Stillwhite frost', () => {
  it('is worn only in the Stillwhite, and not at the lowest quality', () => {
    expect(SEASONS[STILLWHITE].id).toBe('stillwhite');
    for (let s = 0; s < SEASONS.length; s++) expect(frostTarget(s, 3)).toBe(s === STILLWHITE ? 1 : 0);
    expect(frostTarget(STILLWHITE, 1)).toBe(1);
    expect(frostTarget(STILLWHITE, 0)).toBe(0);
    expect(frostTarget(null, 3)).toBe(0);
    expect(frostTarget(STILLWHITE + SEASONS.length, 3)).toBe(1);
    expect(seasonOf(null)).toBe(-1);
  });

  it('fades in and out over FROST_FADE seconds, whatever the frame times, never past its target', () => {
    let f = 0;
    let t = 0;
    let n = 0;
    while (f < 1) {
      const dt = n++ % 3 ? 1 / 60 : 1 / 25;
      f = frostStep(f, 1, dt);
      t += dt;
      expect(f).toBeLessThanOrEqual(1);
      if (t < FROST_FADE - 0.05) expect(f).toBeLessThan(1);
    }
    expect(t).toBeCloseTo(FROST_FADE, 1);
    expect(frostStep(0, 1, FROST_FADE / 2)).toBeCloseTo(0.5);
    // and back
    expect(frostStep(1, 0, FROST_FADE / 4)).toBeCloseTo(0.75);
    expect(frostStep(0.1, 0, 10)).toBe(0);
    expect(frostStep(0.4, 0.4, 1)).toBe(0.4);
    expect(frostStep(0.4, 1, -1)).toBe(0.4); // time never runs back
  });

  it('starts right at its target when the season was not known (a game loaded in the Stillwhite)', () => {
    expect(frostStep(-1, 1, 1 / 60)).toBe(1);
    expect(frostStep(-1, 0, 1 / 60)).toBe(0);
  });

  it('settles on the grass, a little less on the marsh, nowhere else', () => {
    expect(frostOn(T.GRASS)).toBe(1);
    expect(frostOn(T.DARKGRASS)).toBe(1);
    expect(frostOn(T.SWAMP)).toBeGreaterThan(0);
    expect(frostOn(T.SWAMP)).toBeLessThan(1);
    for (const t of [T.ROAD, T.SAND, T.SNOW, T.ICE, T.WATER, T.DEEP, T.ASH, T.FLOOR, T.WALL, T.BRIDGE, T.LAVA]) expect(frostOn(t)).toBe(0);
  });
});

describe('rings on any surface', () => {
  it('spread on the water sheet unless told otherwise; a reused ripple forgets it was a raindrop', () => {
    const p = new RipplePool(1);
    const a = p.spawn(1, 1, 1, 1, 1);
    expect(a.y).toBe(WATER_Y);
    expect(a.single).toBe(false);
    a.single = true;
    p.step(2);
    const b = p.spawn(2, 2, 1, 1, 1, false, 0.02);
    expect(b).toBe(a);
    expect(b.y).toBe(0.02);
    expect(b.single).toBe(false);
  });
});

const fakeShader = () => ({
  uniforms: {} as Record<string, { value: unknown }>,
  vertexShader: '#include <common>\n#include <begin_vertex>\n#include <color_vertex>\n',
  fragmentShader: '#include <common>\n#include <map_fragment>\n#include <emissivemap_fragment>\n#include <opaque_fragment>\n',
});
const RESERVED = /\b(float|vec2|vec3|vec4|int) (flat|smooth|out|in|centroid|sample|patch|input|output|active|filter|common)\b/;

describe('frost in the shaders', () => {
  it('tufts take the season frost, trees a frost of 0, in one shared program; tips frost before the tint glow', () => {
    const u = { uSway: { value: 0.2 }, uWind: { value: new THREE.Vector2(0, 1) } };
    const frost = { value: 0.7 };
    const glow = { uGlowK: { value: 0.3 } };
    const tuft = withSway(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), glow), { ...u, uFrost: frost });
    const tree = withSway(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), glow), u);
    const a = fakeShader();
    const b = fakeShader();
    tuft.onBeforeCompile(a as never, {} as never);
    tree.onBeforeCompile(b as never, {} as never);
    expect(a.uniforms.uFrost).toBe(frost);
    expect(b.uniforms.uFrost.value).toBe(0);
    expect(a.vertexShader).toBe(b.vertexShader);
    expect(tuft.customProgramCacheKey()).toBe(tree.customProgramCacheKey());
    const vs = a.vertexShader;
    expect(vs).toContain('uniform float uFrost;');
    expect(vs.indexOf('uFrost > 0.0')).toBeGreaterThan(vs.indexOf('#include <color_vertex>'));
    expect(vs.indexOf('uFrost > 0.0')).toBeLessThan(vs.indexOf('vTintGlow = '));
    expect(vs).not.toMatch(RESERVED);
  });

  it('every ground chunk wears the frost by its tiles; a lava chunk also glows', () => {
    const u = { uLava: { value: new THREE.Vector2() }, uFrost: { value: 1 } };
    const plain = fakeShader();
    const hot = fakeShader();
    groundShader(u, false)(plain as never);
    groundShader(u, true)(hot as never);
    for (const sh of [plain, hot]) {
      expect(sh.uniforms.uFrost).toBe(u.uFrost);
      expect(sh.vertexShader).toContain('attribute float frost;');
      expect(sh.fragmentShader).toContain('uFrost * vFrost');
      expect(sh.vertexShader + sh.fragmentShader).not.toMatch(RESERVED);
    }
    expect(plain.vertexShader).not.toContain('lava');
    expect(plain.fragmentShader).not.toContain('vLava');
    expect(hot.vertexShader).toContain('attribute float lava;');
    expect(hot.fragmentShader).toContain('totalEmissiveRadiance += vLava');
    // the frost goes on the ground art before the corner shading multiplies it
    expect(hot.fragmentShader.indexOf('uFrost * vFrost')).toBeGreaterThan(hot.fragmentShader.indexOf('#include <map_fragment>'));
  });
});
