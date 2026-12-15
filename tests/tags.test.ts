import { describe, expect, it } from 'vitest';
import { TAG_NEAR, plainTagged } from '../src/render/renderer';

describe('plain monster name tags', () => {
  const m = (x: number, y: number, hp = 10, target?: string) => ({ x, y, hp, maxHp: 10, target });
  it('names a monster close to the player', () => {
    expect(plainTagged(m(10 + TAG_NEAR - 0.5, 10), 10, 10, 2.2)).toBe(true);
  });
  it('leaves a calm, unhurt, distant one untagged at the default zoom', () => {
    expect(plainTagged(m(10 + TAG_NEAR + 2, 10), 10, 10, 2.2)).toBe(false);
  });
  it('names a distant one that is hurt, after the player, or when zoomed right in', () => {
    expect(plainTagged(m(40, 40, 6), 10, 10, 2.2)).toBe(true);
    expect(plainTagged(m(40, 40, 10, 'player'), 10, 10, 2.2)).toBe(true);
    expect(plainTagged(m(40, 40), 10, 10, 3)).toBe(true);
  });
});
