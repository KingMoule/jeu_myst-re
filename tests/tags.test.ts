import { describe, expect, it } from 'vitest';
import { NearestTag, TAG_NEAR, plainTagged } from '../src/render/renderer';
import { isRestless } from '../src/game/seasons';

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

describe('a restless herd', () => {
  const see = (t: NearestTag<{ x: number; y: number }>, ms: { x: number; y: number }[]) => {
    t.begin();
    for (const m of ms) t.see(m, 0, 0);
    t.end();
    return t.one;
  };
  it('is named once, on the nearest, and the name does not hop between two', () => {
    const t = new NearestTag<{ x: number; y: number }>();
    const a = { x: 3, y: 0 };
    const b = { x: 4, y: 0 };
    expect(see(t, [b, a])).toBe(a);
    b.x = 2.8;
    expect(see(t, [a, b])).toBe(a);
    b.x = 1;
    expect(see(t, [a, b])).toBe(b);
  });
  it('is not named from afar', () => {
    expect(see(new NearestTag(), [{ x: TAG_NEAR + 1, y: 0 }])).toBe(null);
  });
  it('is known by its word, but a champion by its own name', () => {
    expect(isRestless({ name: 'Restless Thornback Boar' })).toBe(true);
    expect(isRestless({ name: 'Thornback Boar' })).toBe(false);
    expect(isRestless({ name: 'Restless Grim', elite: {} })).toBe(false);
  });
});
