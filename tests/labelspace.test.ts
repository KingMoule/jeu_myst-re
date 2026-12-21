import { describe, expect, it } from 'vitest';
import { LabelSpace, labelOpacity } from '../src/render/labelspace';
import { RNG } from '../src/core/rng';

describe('screen label placement', () => {
  it('keeps the linear scan result for fractional boxes, multiple heights and hover priorities', () => {
    const rng = new RNG(91);
    const space = new LabelSpace();
    const boxes: number[][] = [];
    let mismatch = 0;
    for (let frame = 0; frame < 8; frame++) {
      space.clear();
      boxes.length = 0;
      expect(space.tests).toBe(0);
      for (let i = 0; i < 350; i++) {
        const l = rng.next() * 1280 - 50;
        const t = rng.next() * 720 - 40;
        const r = l + 1 + rng.next() * 160;
        const b = t + 1 + rng.next() * 90;
        const skip = i % 7 === 0;
        const reference = !boxes.some(([x, y, endX, endY, badge]) =>
          !(skip && badge) && l < endX && r > x && t < endY && b > y);
        if (space.fits(l, t, r, b, skip) !== reference) mismatch++;
        if (reference || i < 8) {
          boxes.push([l, t, r, b, Number(i < 8)]);
          space.reserve(l, t, r, b, i < 8);
        }
      }
    }
    expect(mismatch).toBe(0);
  });

  it('handles shared edges, cross-band overlap, badges and clearing', () => {
    const space = new LabelSpace();
    space.reserve(20, 31, 30, 97, true);
    expect(space.fits(21, 96, 25, 98)).toBe(false);
    expect(space.fits(21, 96, 25, 98, true)).toBe(true);
    expect(space.fits(21, 97, 25, 98)).toBe(true);
    expect(space.fits(30, 32, 35, 36)).toBe(true);
    space.clear();
    expect(space.fits(21, 96, 25, 98)).toBe(true);
  });

  it('reduces rectangle checks in a dense, non-overlapping layout', () => {
    const space = new LabelSpace();
    for (let i = 0; i < 160; i++) {
      const x = (i % 12) * 100, y = Math.floor(i / 12) * 47;
      expect(space.fits(x, y, x + 80, y + 30)).toBe(true);
      space.reserve(x, y, x + 80, y + 30);
    }
    expect(space.tests).toBeLessThan((160 * 159 / 2) / 4);
  });

  it('fades both lines as one, never leaving a clipped edge', () => {
    const alpha = (x: number, y: number) => labelOpacity(x, y, x + 40, y + 25, 200, 100);
    expect(alpha(20, 20)).toBe(1);
    expect(alpha(20, 7)).toBe(0.5);
    for (const [x, y] of [[-1, 15], [10, 0], [159, 15], [10, 75]]) expect(alpha(x, y)).toBe(0);
  });
});
