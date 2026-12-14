import { describe, expect, it } from 'vitest';
import { DAY_CYCLE_MS, daylight, timeOfDay, windowGlow } from '../src/render/daylight';

describe('lit windows and the sun/moon hint', () => {
  it('windows are dark by day, glow at night, and ease in between', () => {
    expect(windowGlow(daylight(0.3).night)).toBe(0);
    expect(windowGlow(daylight(0.8).night)).toBe(1);
    const dusk = windowGlow(daylight(0.62).night);
    expect(dusk).toBeGreaterThan(0);
    expect(dusk).toBeLessThan(0.5);
    let prev = 0;
    for (let n = 0; n <= 1; n += 0.01) {
      const k = windowGlow(n);
      expect(k).toBeGreaterThanOrEqual(prev - 1e-9);
      expect(k - prev).toBeLessThan(0.05);
      prev = k;
    }
  });

  it('names the part of the day and counts down to the next', () => {
    expect(timeOfDay(0.3)).toMatchObject({ part: 'Day', next: 'Dusk', sun: true });
    expect(timeOfDay(0.3).msLeft).toBeCloseTo(0.25 * DAY_CYCLE_MS);
    expect(timeOfDay(0.6)).toMatchObject({ part: 'Dusk', next: 'Night', sun: true });
    expect(timeOfDay(0.8)).toMatchObject({ part: 'Night', next: 'Dawn', sun: false });
    // the late dawn wraps over the end of the cycle into the day
    const late = timeOfDay(0.95);
    expect(late).toMatchObject({ part: 'Dawn', next: 'Day', sun: false }); // the moon sets at sunrise
    expect(late.msLeft).toBeCloseTo(0.11 * DAY_CYCLE_MS);
    expect(timeOfDay(0.02)).toMatchObject({ part: 'Dawn', next: 'Day' });
  });

  it('moves the sun and moon across the sky', () => {
    for (let t = 0; t < 1; t += 0.01) {
      const d = timeOfDay(t);
      expect(d.arc).toBeGreaterThanOrEqual(0);
      expect(d.arc).toBeLessThanOrEqual(1);
      expect(d.msLeft).toBeGreaterThan(0);
    }
    expect(timeOfDay(0.31).arc).toBeCloseTo(0.5);
  });
});
