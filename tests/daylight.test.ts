import { describe, expect, it } from 'vitest';
import { DAY_CYCLE_MS, DAY_KEYS, dayPhase, daylight, overSnow } from '../src/render/daylight';

const close = (a: ReturnType<typeof daylight>, b: ReturnType<typeof daylight>) => {
  for (const k of ['sun', 'sunX', 'sunY', 'hemi', 'night'] as const) expect(Math.abs(a[k] - b[k]), k).toBeLessThan(0.05);
  for (const k of ['sunColor', 'sky', 'ground', 'fog'] as const) expect(a[k], k).toBe(b[k]);
};

describe('day/night cycle', () => {
  it('lifts shaded vertical faces in daylight while preserving the moonlit ground', () => {
    // HemisphereLight mixes the two linear colours equally on a vertical face.
    const linear = (hex: string) => {
      const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
      const [r, g, b] = rgb.map(c => ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const phase of [0.06, 0.3, 0.55]) {
      const day = daylight(phase);
      const side = (linear(day.sky) + linear(day.ground)) / 2;
      expect(side / linear(day.sky)).toBeGreaterThan(0.64);
      expect(side / linear(day.sky)).toBeLessThan(0.75);
    }
    expect(daylight(0.8).ground).toBe('#3a3a52');
  });

  it('runs on the wall clock and wraps', () => {
    expect(dayPhase(0)).toBe(0);
    expect(dayPhase(DAY_CYCLE_MS / 2)).toBeCloseTo(0.5);
    expect(dayPhase(DAY_CYCLE_MS * 7 + 1000)).toBeCloseTo(dayPhase(1000));
    expect(dayPhase(-1000)).toBeGreaterThanOrEqual(0);
  });

  it('is continuous: across keyframes and from the last night back to sunrise', () => {
    close(daylight(1 - 1e-7), daylight(0));
    for (const [t] of DAY_KEYS) if (t > 0) close(daylight(t - 1e-7), daylight(t + 1e-7));
    for (let t = 0; t < 1; t += 0.001) {
      const a = daylight(t);
      const b = daylight(t + 0.001);
      expect(Math.abs(a.sun - b.sun)).toBeLessThan(0.1);
      expect(Math.abs(a.night - b.night)).toBeLessThan(0.05);
    }
  });

  it('has a bright noon and a moonlit, still readable night', () => {
    const noon = daylight(0.3);
    const night = daylight(0.8);
    expect(noon.night).toBe(0);
    expect(night.night).toBe(1);
    expect(noon.sun).toBeGreaterThan(2);
    expect(night.sun + night.hemi).toBeGreaterThan(1.5);
    // night lasts a fair share of the day, but the day is longer
    let dark = 0;
    for (let t = 0; t < 1; t += 0.01) if (daylight(t).night > 0.9) dark++;
    expect(dark).toBeGreaterThan(15);
    expect(dark).toBeLessThan(40);
  });

  it('softens a low sun over snow, and leaves noon, night and other ground alone', () => {
    const warmth = (hex: string) => parseInt(hex.slice(1, 3), 16) - parseInt(hex.slice(5, 7), 16);
    const dusk = daylight(0.62);
    expect(warmth(overSnow(daylight(0.62), 1).sunColor)).toBeLessThan(warmth(dusk.sunColor) * 0.65);
    // (still a warm light: it is dusk)
    expect(warmth(overSnow(daylight(0.62), 1).sunColor)).toBeGreaterThan(30);
    expect(overSnow(daylight(0.62), 0)).toEqual(dusk);
    for (const t of [0.1, 0.3, 0.5, 0.8]) expect(overSnow(daylight(t), 1)).toEqual(daylight(t));
    // no step anywhere in the day
    for (let t = 0; t < 1; t += 0.001) {
      const [a, b] = [overSnow(daylight(t), 1), overSnow(daylight(t + 0.001), 1)];
      expect(Math.abs(warmth(a.sunColor) - warmth(b.sunColor))).toBeLessThan(12);
    }
  });
});
