import { describe, expect, it } from 'vitest';
import { GLINT_FAR, GLINT_NEAR, glintInk, glintLevel, glintsFrom } from '../src/render/nightglint';

/** RGBA pixels of a drawing: `e` an eye, `o` the see-through outline, any other mark the hide. */
function pixels(rows: string[]) {
  const w = rows[0].length;
  const d = new Uint8ClampedArray(w * rows.length * 4);
  rows.forEach((r, y) => [...r].forEach((c, x) => c !== '.' && d.set(c === 'e' ? [17, 17, 17, 255] : [90, 190, 70, c === 'o' ? 242 : 255], (y * w + x) * 4)));
  return [d, w, rows.length] as const;
}
const BLOB = ['..oooo..', '.occcco.', 'occcccco', 'oceceecc', 'occcccco', 'oooooooo'];

describe('small foes after dark', () => {
  it("finds the eyes, and a wet one's crown: one pixel a column, near its top", () => {
    const g = glintsFrom(...pixels(BLOB), true);
    expect(g.eyes).toEqual([2, 3, 4, 3, 5, 3]);
    expect(g.rim).toEqual([1, 2, 2, 1, 3, 1, 4, 1, 5, 1, 6, 2, 7, 3]);
    expect(g).toMatchObject({ w: 8, base: 5, z: 1 });
    expect(glintsFrom(...pixels(BLOB), false).rim).toEqual([]);
  });

  it('a dark hide is not a face full of eyes', () => {
    expect(glintsFrom(...pixels(['.eee.', 'eeeee']), false).eyes).toEqual([]);
  });

  it('shows after dark and near only, but for the one pointed at or fought', () => {
    expect(glintLevel(0, 1, true)).toBe(0);
    expect(glintLevel(0.35, 1, true)).toBe(0);
    expect(glintLevel(1, GLINT_NEAR, false)).toBe(1);
    expect(glintLevel(1, GLINT_FAR, false)).toBe(0);
    expect(glintLevel(1, 40, true)).toBe(1);
    for (let d = 0; d < 15; d += 0.1) expect(glintLevel(1, d, false) - glintLevel(1, d + 0.1, false)).toBeLessThan(0.03);
  });

  it("keeps the foe's own hue, paler in the eyes", () => {
    const { eyes, rim } = glintInk('#6fbf4a');
    expect(rim[1]).toBeGreaterThan(rim[0]);
    expect(rim[1]).toBeGreaterThan(rim[2]);
    for (let i = 0; i < 3; i++) expect(eyes[i]).toBeGreaterThan(rim[i]);
  });
});
