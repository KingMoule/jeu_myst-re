import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SEASONS } from '../src/data/seasons';
import { seasonDef } from '../src/game/seasons';
import { ambienceFor } from '../src/audio/ambience';
import { SNOW_MAX, SnowSheet } from '../src/render/three/sky';
import {
  FROST_FADE, frostTarget, gustOf, rainShare, SNOW_AIR, snowDrift, snowDriftStep, snowFalls, snowShare, STILLWHITE,
} from '../src/render/three/weather';
import { windAt, withSway } from '../src/render/three/world3d';

describe('the snow in the air', () => {
  it('falls in the Stillwhite only (any season index), never below ground', () => {
    for (let idx = -8; idx < 16; idx++) {
      const still = SEASONS[((idx % SEASONS.length) + SEASONS.length) % SEASONS.length].id === 'stillwhite';
      expect(snowFalls(idx, false)).toBe(still);
      expect(snowFalls(idx, true)).toBe(false);
    }
    expect(snowFalls(STILLWHITE, false)).toBe(true);
    expect(snowFalls(null, false)).toBe(false);
  });

  it('follows the season rule the Stillwhite is heard by (audio/ambience.ts) and the frost on the grass', () => {
    for (let idx = 0; idx < SEASONS.length * 2; idx++)
      for (const delve of [false, true]) {
        // the snow muffles the land: a lower, softer wind bed than the same place in no season
        const muffled = ambienceFor(1, 0, delve, false, idx % SEASONS.length).freq < ambienceFor(1, 0, delve, false, -1).freq;
        expect(snowFalls(idx, delve)).toBe(muffled);
        expect(snowFalls(idx, delve)).toBe(seasonDef(idx).id === 'stillwhite' && !delve);
        if (!delve) expect(snowFalls(idx, false)).toBe(frostTarget(idx, 3) > 0);
      }
    // it sets in and stops as slowly as the frost comes and goes
    expect(SNOW_AIR.fade).toBe(FROST_FADE);
  });

  it('drifts downwind with the same gusts the wind is heard in, never backwards', () => {
    expect(snowDrift(0.55)).toBeCloseTo(SNOW_AIR.drift);
    expect(snowDrift(1)).toBeCloseTo(SNOW_AIR.drift + SNOW_AIR.driftGust);
    expect(snowDrift(NaN)).toBeCloseTo(SNOW_AIR.drift);
    for (const w of [0.55, 0.7, 0.85, 1]) expect(snowDrift(w)).toBeCloseTo(SNOW_AIR.drift + SNOW_AIR.driftGust * gustOf(w));
    let last = -1;
    for (let w = 0.55; w <= 1.001; w += 0.05) {
      expect(snowDrift(w)).toBeGreaterThanOrEqual(last);
      last = snowDrift(w);
    }
    // gentle: slower than it falls even in the strongest gust, but always moving
    expect(snowDrift(1)).toBeLessThan(SNOW_AIR.speed * 1.25);
    expect(SNOW_AIR.drift).toBeGreaterThan(0);
    // the travel: a minute of gusts moves it the integral of the drift, folded into the box without losing a step
    let off = 0;
    let sum = 0;
    for (let t = 0; t < 60; t += 0.25) {
      off = snowDriftStep(off, windAt(t), 0.25, 0);
      sum += snowDrift(windAt(t)) * 0.25;
    }
    expect(off).toBeCloseTo(sum, 6);
    const folded = snowDriftStep(47.9, 1, 0.5, 48);
    expect(folded).toBeGreaterThanOrEqual(0);
    expect(folded).toBeLessThan(48);
    expect(folded).toBeCloseTo((47.9 + snowDrift(1) * 0.5) % 48, 6);
    expect(snowDriftStep(3, 1, -1, 48)).toBe(3);
    expect(snowDriftStep(NaN, 1, 0, 48)).toBe(0);
  });

  it('thins out with the adaptive quality like the rain, but never vanishes', () => {
    for (const q of [0, 1, 2, 3]) expect(snowShare(q)).toBe(rainShare(q));
    expect(snowShare(3)).toBe(1);
    expect(snowShare(1)).toBeLessThan(1);
    expect(snowShare(0)).toBeLessThan(snowShare(1));
    expect(snowShare(0)).toBeGreaterThan(0);
  });

  it('the sheet draws a share of its flakes for the view it covers, sized by the zoom, and nothing when it stops', () => {
    const s = new SnowSheet();
    s.update(1, 100, 100, 40, 28, 12.5, 0.016, 1, snowShare(3), 0, 1280, 720, 40, 1);
    const full = s.count;
    expect(s.mesh.visible).toBe(true);
    expect(full).toBeGreaterThan(200);
    expect(full).toBeLessThanOrEqual(SNOW_MAX);
    const u = (s.mesh.material as THREE.ShaderMaterial).uniforms;
    expect(u.uPx.value).toBeCloseTo(SNOW_AIR.size * 40);
    // a far zoom: never smaller than a couple of pixels
    s.update(1, 100, 100, 40, 28, 12.5, 0.016, 1, snowShare(3), 0, 1280, 720, 4, 2);
    expect(u.uPx.value).toBeCloseTo(SNOW_AIR.minPx * 2);
    s.update(1, 100, 100, 40, 28, 12.5, 0.016, 1, snowShare(0), 0, 1280, 720, 40, 1);
    expect(s.count).toBeLessThan(full);
    expect(s.count).toBeGreaterThan(0);
    // the snowfall travels downwind frame after frame, folded into its box
    const a = u.uDrift.value;
    s.update(1, 100, 100, 40, 28, 13.5, 1, 1, 1, 0, 1280, 720, 40, 1);
    expect(u.uDrift.value).toBeCloseTo((a + snowDrift(1)) % u.uBox.value.x, 6);
    // a far zoom on a huge screen: capped
    s.update(1, 100, 100, 400, 300, 12.5, 0.016, 1, 1, 0, 3840, 2160, 40, 1);
    expect(s.count).toBe(SNOW_MAX);
    s.update(0, 100, 100, 40, 28, 12.5, 0.016, 1, 1, 0, 1280, 720, 40, 1);
    expect(s.mesh.visible).toBe(false);
    expect(s.count).toBe(0);
  });
});

describe('see-through trees', () => {
  it('a lone (not instanced) swaying mesh takes its phase from its own place, like the instance it stands in for', () => {
    const u = { uSway: { value: 0.02 }, uWind: { value: new THREE.Vector2(0, 1) } };
    for (const mat of [withSway(new THREE.MeshLambertMaterial({ transparent: true }), u), withSway(new THREE.MeshDepthMaterial(), u)]) {
      const sh = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <color_vertex>\n', fragmentShader: '' };
      mat.onBeforeCompile(sh as never, {} as never);
      expect(sh.vertexShader).toContain('ip = instanceMatrix[3].xz');
      const vs = sh.vertexShader;
      expect(vs.indexOf('ip = modelMatrix[3].xz')).toBeGreaterThan(vs.indexOf('#else'));
      expect(vs.indexOf('#else')).toBeGreaterThan(vs.indexOf('ip = instanceMatrix[3].xz'));
      expect(sh.uniforms.uWind).toBe(u.uWind);
    }
  });
});
