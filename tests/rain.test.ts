import { describe, expect, it } from 'vitest';
import { SEASONS } from '../src/data/seasons';
import { seasonDef } from '../src/game/seasons';
import { gust, rainGain } from '../src/audio/scene';
import { cloudNoise, CloudShade, RAIN_MAX, RainSheet } from '../src/render/three/sky';
import {
  CLOUD, cloudShade, cloudStep, cloudWrap, fadeStep, GREYRUN, gustOf, RAIN_AIR, rainFalls, rainLean, rainShare,
} from '../src/render/three/weather';
import { windAt } from '../src/render/three/world3d';

describe('the drizzle in the air', () => {
  it('falls in the Greyrun only (any season index), never below ground', () => {
    for (let idx = -8; idx < 16; idx++) {
      const grey = SEASONS[((idx % SEASONS.length) + SEASONS.length) % SEASONS.length].id === 'greyrun';
      expect(rainFalls(idx, false)).toBe(grey);
      expect(rainFalls(idx, true)).toBe(false);
    }
    expect(rainFalls(GREYRUN, false)).toBe(true);
    expect(rainFalls(null, false)).toBe(false);
  });

  it('shows exactly when its sound plays (audio/scene.ts rainGain), in town and in the wilds', () => {
    for (let idx = 0; idx < SEASONS.length * 2; idx++)
      for (const delve of [false, true])
        for (const roofs of [false, true]) {
          const heard = rainGain(seasonDef(idx).id === 'greyrun', delve, roofs) > 0;
          expect(rainFalls(idx, delve)).toBe(heard);
        }
  });

  it('leans with the same gusts the wind is heard in: a little in calm air, steeper in the strongest gust', () => {
    for (const w of [0.4, 0.55, 0.6, 0.7, 0.85, 1, 1.2]) expect(gustOf(w)).toBeCloseTo(gust(w), 10);
    expect(rainLean(0.55)).toBeCloseTo(RAIN_AIR.lean);
    expect(rainLean(1)).toBeCloseTo(RAIN_AIR.lean + RAIN_AIR.leanGust);
    expect(rainLean(NaN)).toBeCloseTo(RAIN_AIR.lean);
    let last = -1;
    for (let w = 0.55; w <= 1.001; w += 0.05) {
      expect(rainLean(w)).toBeGreaterThanOrEqual(last);
      last = rainLean(w);
    }
    // over a long stretch of windAt's gusts the slant stays in its bounds and does move
    let lo = Infinity;
    let hi = -Infinity;
    for (let t = 0; t < 600; t += 0.25) (lo = Math.min(lo, rainLean(windAt(t)))), (hi = Math.max(hi, rainLean(windAt(t))));
    expect(lo).toBeGreaterThanOrEqual(RAIN_AIR.lean - 1e-9);
    expect(hi).toBeLessThanOrEqual(RAIN_AIR.lean + RAIN_AIR.leanGust + 1e-9);
    expect(hi - lo).toBeGreaterThan(RAIN_AIR.leanGust * 0.5);
  });

  it('thins out with the adaptive quality but never vanishes', () => {
    expect(rainShare(3)).toBe(1);
    expect(rainShare(2)).toBe(1);
    expect(rainShare(1)).toBeLessThan(1);
    expect(rainShare(0)).toBeLessThan(rainShare(1));
    expect(rainShare(0)).toBeGreaterThan(0);
  });

  it('sets in and clears over RAIN_AIR.fade seconds; an unknown state starts at its target', () => {
    expect(fadeStep(-1, 1, 0.016, RAIN_AIR.fade)).toBe(1);
    let k = 0;
    for (let i = 0; i < 10; i++) k = fadeStep(k, 1, RAIN_AIR.fade / 20, RAIN_AIR.fade);
    expect(k).toBeCloseTo(0.5);
    for (let i = 0; i < 40; i++) k = fadeStep(k, 1, RAIN_AIR.fade / 20, RAIN_AIR.fade);
    expect(k).toBe(1);
    expect(fadeStep(1, 0, RAIN_AIR.fade * 2, RAIN_AIR.fade)).toBe(0);
    expect(fadeStep(0.5, 1, -1, RAIN_AIR.fade)).toBe(0.5);
  });

  it('the sheet draws a share of its streaks for the view it covers, and nothing when the rain is gone', () => {
    const r = new RainSheet();
    r.update(1, 100, 100, 40, 28, 12.5, rainLean(1), rainShare(3), 0, 1280, 720, 1.5);
    const full = r.count;
    expect(r.mesh.visible).toBe(true);
    expect(full).toBeGreaterThan(300);
    expect(full).toBeLessThanOrEqual(RAIN_MAX);
    r.update(1, 100, 100, 40, 28, 12.5, rainLean(1), rainShare(0), 0, 1280, 720, 1.5);
    expect(r.count).toBeLessThan(full);
    expect(r.count).toBeGreaterThan(0);
    // a far zoom on a huge screen: capped
    r.update(1, 100, 100, 400, 300, 12.5, rainLean(1), 1, 0, 3840, 2160, 1.5);
    expect(r.count).toBe(RAIN_MAX);
    r.update(0, 100, 100, 40, 28, 12.5, rainLean(1), 1, 0, 1280, 720, 1.5);
    expect(r.mesh.visible).toBe(false);
    expect(r.count).toBe(0);
  });
});

describe('cloud shadows', () => {
  it('drift downwind as fast as the wind blows, never backwards', () => {
    expect(Math.hypot(CLOUD.dirX, CLOUD.dirY)).toBeCloseTo(1, 3);
    expect(CLOUD.dirX).toBeGreaterThan(0); // the way the trees bend and the leaves fly (+x)
    expect(cloudStep(10, 1, 2)).toBeCloseTo(10 + CLOUD.speed * 2);
    expect(cloudStep(10, 0.55, 2) - 10).toBeLessThan(cloudStep(10, 1, 2) - 10);
    expect(cloudStep(10, 1, -1)).toBe(10);
    expect(cloudStep(10, NaN, 1)).toBeCloseTo(10 + CLOUD.speed * 0.55);
    // an hour of gusts: slow (a shadow takes minutes to cross a zone) but always moving
    let off = 0;
    let last = 0;
    for (let t = 0; t < 3600; t += 0.5) {
      off = cloudStep(off, windAt(t), 0.5);
      expect(off).toBeGreaterThan(last);
      last = off;
    }
    expect(off / 3600).toBeGreaterThan(CLOUD.speed * 0.55 - 1e-9);
    expect(off / 3600).toBeLessThan(CLOUD.speed);
  });

  it('their travel folds into one turn of the noise without a seam', () => {
    for (const v of [0, 3.5, CLOUD.scale - 0.01, 1e6 + 0.25, -7.5]) {
      const w = cloudWrap(v);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThan(CLOUD.scale);
      expect(cloudWrap(v + CLOUD.scale)).toBeCloseTo(w, 6);
      // the finer octave drifts 1.5 times as fast on a lattice twice as fine: a whole number of its turns too
      expect(((CLOUD.scale * 1.5) / (CLOUD.scale / 2)) % 1).toBe(0);
    }
    expect(cloudWrap(NaN)).toBe(0);
  });

  it('show by day only, fade through dusk, and never below ground or at the lowest quality', () => {
    expect(cloudShade(0, false, 3)).toBeCloseTo(CLOUD.shade);
    expect(cloudShade(0.3, false, 3)).toBeGreaterThan(0);
    expect(cloudShade(0.3, false, 3)).toBeLessThan(CLOUD.shade);
    expect(cloudShade(0.5, false, 3)).toBe(0);
    expect(cloudShade(1, false, 3)).toBe(0);
    expect(cloudShade(0, true, 3)).toBe(0);
    expect(cloudShade(0, false, 0)).toBe(0);
    expect(cloudShade(0, false, 1)).toBeCloseTo(CLOUD.shade);
  });

  it('the noise is smooth, uses its whole range and wraps without a seam', () => {
    const n = 64;
    const a = cloudNoise(n);
    expect(a.length).toBe(n * n * 4);
    let lo = 255;
    let hi = 0;
    let step = 0;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = a[(y * n + x) * 4];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
        // neighbours, across the edges too (x = n-1 next to x = 0)
        step = Math.max(step, Math.abs(v - a[(y * n + ((x + 1) % n)) * 4]), Math.abs(v - a[(((y + 1) % n) * n + x) * 4]));
      }
    expect(lo).toBe(0);
    expect(hi).toBe(255);
    expect(step).toBeLessThan(40);
    expect(Array.from(cloudNoise(n))).toEqual(Array.from(a)); // the same sky every session
  });

  it('the plane follows the view and hides when there is no shade', () => {
    const c = new CloudShade();
    c.update(0.2, 3, 4, 0, 50, 60, 120);
    expect(c.mesh.visible).toBe(true);
    expect(c.mesh.position.x).toBe(50);
    expect(c.mesh.position.z).toBe(60);
    expect(c.mesh.scale.x).toBe(120);
    c.update(0, 3, 4, 0, 50, 60, 120);
    expect(c.mesh.visible).toBe(false);
  });
});
