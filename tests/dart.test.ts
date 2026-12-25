import { describe, expect, it } from 'vitest';
import { DART, dart } from '../src/render/dart';

describe('the arrow of the "that way" marks', () => {
  it('is well longer than it is wide, so that only its tip looks like a tip', () => {
    const xs = DART.map((p) => p[0]), ys = DART.map((p) => p[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.9 * (Math.max(...ys) - Math.min(...ys)));
  });
  it('points where it is turned, at eight headings: the corner farthest from its middle is the tip', () => {
    const pts: [number, number][] = [];
    dart({ beginPath: () => (pts.length = 0), moveTo: (x, y) => pts.push([x, y]), lineTo: (x, y) => pts.push([x, y]), closePath: () => {} }, 12);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, turned = pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
      const far = turned.map((p) => Math.hypot(...p)).sort((p, q) => q - p), tip = turned.find((p) => Math.hypot(...p) === far[0])!;
      expect(far[1]).toBeLessThan(far[0] * 0.85);
      expect(Math.cos(Math.atan2(tip[1], tip[0]) - a)).toBeCloseTo(1, 6);
    }
  });
});
