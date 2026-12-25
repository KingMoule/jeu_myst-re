import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { dist } from '../src/core/util';

// `dist` stands in for the engine's `Math.hypot`: a last bit of difference would move the dice of a whole realm.
describe('dist', () => {
  const same = (ax: number, ay: number, bx: number, by: number) => Object.is(dist(ax, ay, bx, by), Math.hypot(ax - bx, ay - by));

  it('is the engine\'s own distance to the last bit', () => {
    const r = new RNG(5);
    let bad = 0;
    for (let i = 0; i < 300_000; i++) {
      const x = r.range(0, 2500);
      const y = r.range(0, 2500);
      const far = 10 ** r.range(-6, 3);
      if (!same(x, y, x + r.range(-far, far), y + r.range(-far, far))) bad++;
    }
    expect(bad).toBe(0);
  });

  it('and so for nothing, the endless and what is no number', () => {
    const odd = [0, -0, 5e-324, 1e-200, 1, 3, 1e200, Infinity, -Infinity, NaN];
    const bad: number[][] = [];
    for (const a of odd) for (const b of odd) for (const c of odd) for (const d of odd) if (!same(a, b, c, d)) bad.push([a, b, c, d]);
    expect(bad).toEqual([]);
  });
});
