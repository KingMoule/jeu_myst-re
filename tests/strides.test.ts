import { describe, expect, it } from 'vitest';
import '../scripts/lib/nocanvas';
import { MONSTERS } from '../src/data/monsters';
import { WOLF_ROWS, STRIDES, lookOfMonster, monsterSprite, spritePixels } from '../src/render/sprites';
import { TROLL_ROWS } from '../src/render/foes';
import { GATHER, STEPPERS, STRIKE, gather, lunge, step } from '../src/render/strides';

const count = (rows: readonly string[]) => rows.join('').replace(/\./g, '').length;
const alpha = (look: string, color: string, accent: string, f: number) => {
  const px = spritePixels(monsterSprite(look, color, accent, f, false))!;
  return `${px.width}:${Array.from({ length: px.data.length / 4 }, (_, i) => +(px.data[i * 4 + 3] === 255)).join('')}`;
};

describe('steps and strikes made from one picture', () => {
  it('lifts one foot, then the other, and keeps the body', () => {
    const rows = TROLL_ROWS[0], a = step(rows, 0), b = step(rows, 1);
    expect(a).not.toEqual(b);
    for (const s of [a, b]) {
      expect(s).toHaveLength(rows.length);
      for (const r of s) expect(r).toHaveLength(rows[0].length);
      // only the lowest three rows change, and only the lifted foot is gone
      const same = s.filter((r, y) => r === rows[y]).length;
      expect(same).toBeGreaterThanOrEqual(rows.length - 3);
      expect(count(rows) - count(s)).toBeGreaterThan(0);
      expect(count(rows) - count(s)).toBeLessThanOrEqual(4);
    }
  });
  it('gathers a pixel lower, and leans into a blow with the feet planted', () => {
    const rows = WOLF_ROWS[0], g = gather(rows), l = lunge(rows);
    expect(g).toHaveLength(rows.length);
    expect(g.slice(-2)).toEqual(rows.slice(-2));
    expect(g[1]).toBe(rows[0]);
    expect(count(l)).toBe(count(rows));
    for (const r of l) expect(r).toHaveLength(rows[0].length + 4);
    expect(l.at(-1)).toBe(`..${rows.at(-1)}..`);
    expect(l[0]).toBe(`....${rows[0]}`);
  });
  it('gives every creature a gathered and a striking picture of its own', () => {
    for (const m of MONSTERS) {
      const look = lookOfMonster(m.id, m.shape), at = (f: number) => alpha(look, m.color, m.accent, f);
      expect(new Set([at(0), at(GATHER), at(STRIKE)]).size, look).toBe(3);
      if (STEPPERS.has(look)) {
        expect(STRIDES.has(look), look).toBe(true);
        expect(new Set([at(0), at(1), at(2)]).size, look).toBe(3);
      }
    }
  });
});
