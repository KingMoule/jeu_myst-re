import { describe, expect, it } from 'vitest';
import { strike } from '../src/render/renderer';

describe('strike curve', () => {
  it('snaps out right after a blow and eases back, never negative', () => {
    expect(strike(-1)).toBe(0);
    expect(strike(Number.NaN)).toBe(0);
    expect(strike(0)).toBe(0);
    expect(strike(0.08)).toBeCloseTo(1);
    expect(strike(0.04)).toBeCloseTo(0.5);
    expect(strike(0.2)).toBeGreaterThan(0);
    expect(strike(0.2)).toBeLessThan(1);
    expect(strike(0.4)).toBe(0);
    expect(strike(5)).toBe(0);
    for (let t = 0.08; t < 0.4; t += 0.01) expect(strike(t + 0.01)).toBeLessThanOrEqual(strike(t));
  });
});
