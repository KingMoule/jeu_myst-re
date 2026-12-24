import { describe, expect, it } from 'vitest';
import '../scripts/lib/nocanvas';
import { RIFT_BOSSES } from '../src/data/monsters';
import { WORLD_BOSSES } from '../src/data/worldbosses';
import { BLOW_SHOWN, HURT_SHOWN, blowShown, moveOf } from '../src/render/bodylang';
import { BOSS_LOOKS } from '../src/render/bossrows';
import { hasPicture, lookOfMonster, monsterSprite } from '../src/render/sprites';
import { HURT, STRIKE } from '../src/render/strides';

const looks = [...WORLD_BOSSES.map((b) => ({ ...b, look: lookOfMonster(b.id, b.shape, b.color) })), ...RIFT_BOSSES.map((b) => ({ ...b, look: lookOfMonster('rift_boss', 'boss', b.color) }))];

describe('the great ones', () => {
  it('gives every world boss and rift guardian a body and a walk of its own', () => {
    expect(new Set(looks.map((b) => b.look)).size).toBe(9);
    for (const b of looks) {
      expect(BOSS_LOOKS[b.look], b.name).toBeDefined();
      expect(moveOf(b.look), b.name).not.toBe(moveOf('a look with no walk of its own'));
    }
    // (a boss of a colour nobody drew keeps the old picture)
    expect(lookOfMonster('rift_boss', 'boss', '#123456')).toBe('boss');
  });
  it('has even rows, a paint for every letter, and pictures that differ', () => {
    for (const b of looks) {
      const { frames, paints } = BOSS_LOOKS[b.look], pal = paints(b.color, b.accent);
      for (const f of frames) for (const r of f) {
        expect(r.length, `${b.look} ${r}`).toBe(f[0].length);
        for (const c of r) if (c !== '.') expect(pal[c], `${b.look} ${c}`).toMatch(/^#[0-9a-f]{6}$/);
      }
      expect(new Set([0, 1, STRIKE, HURT].map((i) => frames[i].join())).size, b.look).toBe(4);
      expect(hasPicture(b.look, HURT)).toBe(true);
      expect(monsterSprite(b.look, b.color, b.accent, STRIKE, true).width).toBe(frames[STRIKE][0].length + 2);
    }
    expect([hasPicture('wolf', STRIKE), hasPicture('wolf', HURT)]).toEqual([true, false]);
  });
  it('shows a blow over a hurt, and shakes a boss only with a crit', () => {
    expect(blowShown(0, 0, 1, false)).toBe(1);
    expect(blowShown(BLOW_SHOWN + 0.01, 0, 0.5, false)).toBe(2);
    expect(blowShown(BLOW_SHOWN + 0.01, 0, 0.5, true)).toBe(1);
    expect(blowShown(Infinity, 0, 0.5, true)).toBe(0);
    expect(blowShown(Infinity, 0, 1, true)).toBe(2);
    expect(blowShown(Infinity, HURT_SHOWN * 2, 1, true)).toBe(0);
    expect(blowShown(Infinity, -1, 1, false)).toBe(0);
  });
});
