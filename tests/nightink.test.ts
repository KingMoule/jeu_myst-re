import { describe, expect, it } from 'vitest';
import { nightInk } from '../src/render/nightink';

const lum = (c: string) => c.split(',').reduce((n, v) => n + Number(v), 0);

describe('ground marks after dark (3D, unlit layer)', () => {
  it('keeps the day colour by day and sinks as night falls', () => {
    expect(nightInk(216, 205, 176, 0)).toBe('216,205,176');
    expect(nightInk(216, 205, 176, 0, 1)).toBe('216,205,176');
    const steps = [0, 0.5, 1].map((n) => lum(nightInk(216, 205, 176, n)));
    expect(steps[1]).toBeLessThan(steps[0]);
    expect(steps[2]).toBeLessThan(steps[1]);
    expect(steps[2]).toBeLessThan(steps[0] * 0.4);
  });

  it('holds more colour by firelight, and warmer', () => {
    const [dr, , db] = nightInk(200, 200, 200, 1).split(',').map(Number);
    const [fr, , fb] = nightInk(200, 200, 200, 1, 1).split(',').map(Number);
    expect(fr).toBeGreaterThan(dr);
    expect(dr).toBeLessThan(db);
    expect(fr).toBeGreaterThan(fb);
  });
});
