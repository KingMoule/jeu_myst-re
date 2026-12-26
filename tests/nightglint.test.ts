import { describe, expect, it } from 'vitest';
import { coatOf } from '../src/render/coats';
import { foeMost, FOUND, FOUND_DARK, FOUND_FAR, FOUND_FOE, FOUND_NEAR, foundLight, foundMost, foundSpark, GLINT_FAR, GLINT_NEAR, glintInk, glintLevel, glintsFrom } from '../src/render/nightglint';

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

describe('found in the dark', () => {
  it('lights what is near after dark, nothing by day and nothing from afar', () => {
    expect(foundLight(0, 1)).toBe(1);
    expect(foundLight(1, 1)).toBeCloseTo(1.35);
    expect(foundLight(0.5, 1)).toBeCloseTo(1.175);
    // (a dark thing takes more of it, none by day)
    expect(foundLight(1, 1, FOUND_DARK)).toBeGreaterThan(foundLight(1, 1));
    expect(foundLight(0, 1, FOUND_DARK)).toBe(1);
    // (whole up to FOUND_NEAR, a little beyond it less and less, gone at FOUND_FAR)
    expect(foundLight(1, FOUND_NEAR, FOUND_DARK)).toBeCloseTo(1 + FOUND_DARK);
    expect(foundLight(1, (FOUND_NEAR + FOUND_FAR) / 2)).toBeCloseTo(1 + FOUND / 2);
    expect(foundLight(1, FOUND_FAR, FOUND_DARK)).toBe(1);
    expect(foundLight(1, FOUND_FAR)).toBe(1);
    expect(foundLight(1, 30)).toBe(1);
  });

  it('gives the darker colour the more of it', () => {
    expect(foundMost('#8a8a90')).toBe(FOUND);
    expect(foundMost('#101418')).toBe(FOUND_DARK);
    const some = foundMost('#575757');
    expect(some).toBeGreaterThan(FOUND);
    expect(some).toBeLessThan(FOUND_DARK);
  });

  it('gives a foe that melts into its ground more than its colour asks, any other its share', () => {
    expect(foeMost('wolf', '#8a8a90')).toBe(FOUND * FOUND_FOE);
    for (const id of ['mossweaver', 'whinhare', 'wraith', 'stalker']) expect(foeMost(id, '#101418')).toBeGreaterThan(FOUND_DARK * FOUND_FOE);
  });

  it('gives a cairnback its pale edge once it is up, and none while it passes for stones', () => {
    for (const f of [0, 1, 3]) expect(coatOf('cairn', '', f)?.pale).toBeGreaterThan(0);
    expect(coatOf('cairn', '', 2)).toEqual({ ...coatOf('cairn', '', 0), pale: undefined });
  });

  it('glints once every three seconds, each tile in its own moment', () => {
    const lit = (x: number, y: number) => Array.from({ length: 300 }, (_, i) => foundSpark(i / 100, x, y) > 0);
    const a = lit(10, 10), starts = a.filter((on, i) => on && !a[(i + 299) % 300]).length;
    expect(starts).toBe(1);
    expect(a.filter(Boolean).length).toBeLessThan(45);
    expect(lit(11, 10)).not.toEqual(a);
    for (let t = 0; t < 9; t += 0.07) expect(foundSpark(t, 3, 4)).toBeGreaterThanOrEqual(0);
    expect(foundSpark(1.7, 3, 4)).toBeCloseTo(foundSpark(4.7, 3, 4));
  });
});
