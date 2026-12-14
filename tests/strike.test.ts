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

describe('knockback', () => {
  it('pushes out fast, holds on a crit (hit-stop), then eases back to rest', async () => {
    const { knockCurve, HIT_STOP } = await import('../src/render/renderer');
    expect(knockCurve(-1, 1)).toEqual([0, false]);
    expect(knockCurve(0.02, 0.5)[0]).toBeGreaterThan(0);
    const [peak, frozen] = knockCurve(0.04 + HIT_STOP / 2, 1);
    expect(frozen).toBe(true);
    expect(peak).toBeCloseTo(0.2);
    expect(knockCurve(0.04 + HIT_STOP / 2, 0.5)[1]).toBe(false); // only crits freeze
    expect(knockCurve(0.2, 1)[0]).toBeLessThan(peak);
    expect(knockCurve(1, 1)).toEqual([0, false]);
    expect(knockCurve(1, 0.5)).toEqual([0, false]);
  });
});

describe('death topple', () => {
  it('tips over fast, lies still, then sinks and fades out by the end', async () => {
    const { toppleAt, TOPPLE_FALL, TOPPLE_TIME } = await import('../src/render/renderer');
    expect(toppleAt(0)).toEqual({ angle: 0, sink: 0, alpha: 1 });
    const mid = toppleAt(TOPPLE_FALL / 2);
    const down = toppleAt(TOPPLE_FALL + 0.2);
    expect(mid.angle).toBeGreaterThan(0);
    expect(mid.angle).toBeLessThan(down.angle); // still falling
    expect(down.alpha).toBe(1);
    const end = toppleAt(TOPPLE_TIME - 0.01);
    expect(end.alpha).toBeLessThan(0.1);
    expect(end.sink).toBeGreaterThan(0.2);
  });
});
