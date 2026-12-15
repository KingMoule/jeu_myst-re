import { describe, expect, it } from 'vitest';
import { memoArgs, treePalette } from '../src/render/sprites';

describe('sprite memo', () => {
  it('builds once per argument list, undefined included, and tells lists apart', () => {
    let built = 0;
    const f = memoArgs((a: string, b: number, c: boolean, d: string | undefined) => ({ id: ++built, a, b, c, d }));
    const x = f('red', 1, false, undefined);
    expect(f('red', 1, false, undefined)).toBe(x);
    expect(built).toBe(1);
    expect(f('red', 1, false, 'helm')).not.toBe(x);
    expect(f('red', 0, false, undefined)).not.toBe(x);
    expect(f('red', 1, true, undefined)).not.toBe(x);
    expect(f('blue', 1, false, undefined).a).toBe('blue');
    expect(built).toBe(5);
  });
});

describe('tree colours', () => {
  it('a snow pine keeps its snowy tips; other trees take a lighter leaf', () => {
    expect(treePalette('snowpine', '#3a6a5a', '#4a3020').G).toBe('#f4f8ff');
    expect(treePalette('pine', '#2a5e30', '#4a3020').G).not.toBe('#f4f8ff');
    expect(treePalette('oak', '#3a7a2e', '#5a3a22').g).toBe('#3a7a2e');
  });
});
