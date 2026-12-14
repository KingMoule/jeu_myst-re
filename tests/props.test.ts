import { describe, expect, it } from 'vitest';
import { LAMP, LAMP_LIGHT_H, bannerRows } from '../src/render/props';

describe('standing props', () => {
  it('banner frames keep the pole at the anchor and the cloth in bounds', () => {
    const frames = [0, 1, 2, 3].map(bannerRows);
    for (const rows of frames) {
      const w = rows[0].length;
      expect(w % 2).toBe(1); // symmetric canvas: the anchor (bottom centre) is the pole's foot
      const mid = (w - 1) / 2;
      expect(rows.every((r) => r.length === w)).toBe(true);
      for (let y = 1; y < rows.length; y++) expect(rows[y][mid]).toBe('q');
      // the cloth hangs on one side only (flipping mirrors it to the other)
      expect(rows.every((r) => r.slice(0, mid - 1).split('').every((c) => c === '.'))).toBe(true);
      expect(rows.join('').split('y').length - 1).toBeGreaterThanOrEqual(5); // finial + emblem
    }
    // the wave moves: consecutive frames differ
    for (let i = 0; i < 4; i++) expect(frames[i].join('')).not.toBe(frames[(i + 1) % 4].join(''));
  });

  it('the lamp light sits at the lantern', () => {
    const glass = LAMP.findIndex((r) => r.includes('W'));
    const lastGlass = LAMP.length - 1 - [...LAMP].reverse().findIndex((r) => r.includes('W'));
    const centre = (glass + lastGlass) / 2;
    const height = (LAMP.length - 1 - centre) / 16; // tiles above the feet
    expect(Math.abs(height - LAMP_LIGHT_H)).toBeLessThan(0.1);
  });
});
