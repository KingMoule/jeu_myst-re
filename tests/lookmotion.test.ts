// The look bench's sheet of blows (scripts/lib/look/motion.ts): the clock it sets and the reading it takes.
import { describe, expect, it } from 'vitest';
import { apart, clockAt } from '../scripts/lib/look/measure';

const FRAMES = 14, LAST = FRAMES - 1;

describe('the bench sees blows', () => {
  it('sets the timer of the last frame to the moment asked for, before the landing and after', () => {
    for (const at of [-0.6, -0.16, -0.03]) expect(clockAt(at, LAST, FRAMES, 1.6)).toBeCloseTo(-at);
    for (const at of [0.04, 0.1, 0.2, 0.36]) expect(clockAt(at, LAST, FRAMES, 1.6)).toBeCloseTo(1.6 - at);
  });
  it('counts down to the landing and jumps up once, early enough to be seen', () => {
    for (const at of [0.04, 0.1, 0.2, 0.36]) {
      const run = Array.from({ length: FRAMES }, (_, i) => clockAt(at, i, FRAMES, 1.6));
      expect(run.filter((v, i) => i && v > run[i - 1] + 0.05)).toHaveLength(1);
    }
    const before = Array.from({ length: FRAMES }, (_, i) => clockAt(-0.03, i, FRAMES, 1.6));
    expect(before.every((v, i) => !i || v < before[i - 1])).toBe(true);
  });
  it('reads how far two outlines are apart: the same, nowhere together, half', () => {
    const m = (...a: number[]) => Uint8Array.from(a);
    expect(apart(m(1, 1, 0, 0), m(1, 1, 0, 0))).toBe(0);
    expect(apart(m(1, 1, 0, 0), m(0, 0, 1, 1))).toBe(1);
    expect(apart(m(1, 1, 0), m(1, 0, 0))).toBe(0.5);
    expect(apart(m(0, 0), m(0, 0))).toBe(0);
  });
});
