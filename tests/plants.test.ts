import { describe, expect, it } from 'vitest';
import { grow, plantPalette, VARIANTS, type PlantKind } from '../src/render/plants';

const KINDS: PlantKind[] = ['oak', 'pine', 'snowpine', 'dead', 'bush', 'rock', 'birch', 'willow', 'stump', 'rubble', 'reed', 'fern', 'flower', 'crystal', 'crag'];
const variants = Array.from({ length: VARIANTS }, (_, v) => v);

describe('grown plants', () => {
  const paints = plantPalette('#3a7a2e', '#5a3a22');
  it('has rows of one width, in paints it has', () => {
    for (const kind of KINDS) for (const v of variants) {
      const rows = grow(kind, v, true);
      for (const row of rows) {
        expect([kind, v, row, row.length]).toEqual([kind, v, row, rows[0].length]);
        for (const c of row) expect([kind, v, c, c === '.' || c in paints]).toEqual([kind, v, c, true]);
      }
    }
  });
  it('gives three different variants, the same every time', () => {
    for (const kind of KINDS) {
      const all = variants.map((v) => grow(kind, v).join('\n'));
      expect([kind, new Set(all).size]).toEqual([kind, VARIANTS]);
      expect(variants.map((v) => grow(kind, v).join('\n'))).toEqual(all);
    }
  });
  it('keeps the small things their size', () => {
    const sizes: [PlantKind, number, number][] = [['stump', 12, 6], ['rubble', 14, 6], ['reed', 10, 12], ['fern', 12, 7], ['flower', 8, 8], ['crystal', 11, 12], ['crag', 16, 13]];
    for (const [kind, w, h] of sizes) for (const v of variants) {
      const rows = grow(kind, v);
      expect([kind, v, rows[0].length, rows.length]).toEqual([kind, v, w, h]);
    }
  });
});
