import { describe, expect, it } from 'vitest';
import { classifyGesture, LONG_PRESS_MS, pinchZoom, stickDir, TAP_SLOP } from '../src/ui/touch';

describe('touch gestures', () => {
  it('classifies tap, long-press and drag', () => {
    expect(classifyGesture(0, 0, 100)).toBe('tap');
    expect(classifyGesture(TAP_SLOP - 1, 0, 200)).toBe('tap');
    expect(classifyGesture(3, 4, LONG_PRESS_MS + 10)).toBe('long');
    expect(classifyGesture(TAP_SLOP + 1, 0, 50)).toBe('drag');
    expect(classifyGesture(20, 20, LONG_PRESS_MS * 3)).toBe('drag'); // moving wins over holding
  });
  it('pinch zoom scales with finger distance and clamps', () => {
    expect(pinchZoom(2, 100, 150)).toBeCloseTo(3);
    expect(pinchZoom(2, 100, 50)).toBeCloseTo(1.25); // clamped at min
    expect(pinchZoom(3, 100, 400)).toBe(4); // clamped at max
    expect(pinchZoom(2.5, 0, 100)).toBe(2.5); // degenerate start
  });
  it('virtual stick gives a unit vector outside the dead zone', () => {
    expect(stickDir(2, 2)).toEqual({ x: 0, y: 0 });
    const d = stickDir(30, -40);
    expect(d.x).toBeCloseTo(0.6);
    expect(d.y).toBeCloseTo(-0.8);
  });
});
