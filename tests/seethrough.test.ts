import { describe, expect, it } from 'vitest';
import { barFade, easeSee, hidesFeet, LABEL_NEAR, LABEL_SPAN, labelFade, SEE_ALPHA, ZOOM_DIM, ZOOM_OUT, zoomOut } from '../src/render/seethrough';

/** RGBA pixels of a sprite from rows of '.' (clear) and anything else (solid). */
function pixels(rows: string[]): { px: Uint8ClampedArray; w: number; h: number } {
  const h = rows.length;
  const w = rows[0].length;
  const px = new Uint8ClampedArray(w * h * 4);
  rows.forEach((r, y) => [...r].forEach((c, x) => (px[(y * w + x) * 4 + 3] = c === '.' ? 0 : 255)));
  return { px, w, h };
}

// a 16 x 16 tree: a wide crown down to row 9, then a 2-pixel trunk
const TREE = pixels([
  ...Array.from({ length: 10 }, () => '.gggggggggggggg.'),
  ...Array.from({ length: 5 }, () => '.......tt.......'),
  '......tttt......',
]);

describe('far labels', () => {
  it('only the zoomed-out view fades far labels away; the usual zoom keeps its old dimming', () => {
    expect(zoomOut(2.5)).toBe(0);
    expect(zoomOut(ZOOM_DIM)).toBe(0);
    expect(zoomOut(ZOOM_OUT)).toBe(1);
    expect(zoomOut(1.25)).toBe(1);
    expect(zoomOut((ZOOM_DIM + ZOOM_OUT) / 2)).toBeCloseTo(0.5);
    // usual zoom: crisp near, half far (as before), bars always whole
    expect(labelFade(3, 0)).toBe(1);
    expect(labelFade(LABEL_NEAR, 0)).toBe(1);
    expect(labelFade(40, 0)).toBe(0.5);
    expect(barFade(40, 0)).toBe(1);
    // zoomed out: near ones stay crisp, far ones are gone
    expect(labelFade(LABEL_NEAR, 1)).toBe(1);
    expect(barFade(LABEL_NEAR, 1)).toBe(1);
    expect(labelFade(LABEL_NEAR + LABEL_SPAN, 1)).toBeLessThanOrEqual(0);
    expect(barFade(LABEL_NEAR + LABEL_SPAN + 5, 1)).toBeLessThanOrEqual(0);
  });

  it('fades smoothly with distance and with the zoom (no step anywhere)', () => {
    for (const zo of [0, 0.3, 0.7, 1])
      for (let d = 0; d < 30; d += 0.25) {
        expect(Math.abs(labelFade(d + 0.25, zo) - labelFade(d, zo))).toBeLessThanOrEqual(0.25 / LABEL_SPAN + 1e-9);
        expect(labelFade(d + 0.25, zo)).toBeLessThanOrEqual(labelFade(d, zo));
      }
    for (let z = 1.25; z < 4; z += 0.05) expect(Math.abs(zoomOut(z + 0.05) - zoomOut(z))).toBeLessThanOrEqual(0.05 / (ZOOM_DIM - ZOOM_OUT) + 1e-9);
  });
});

describe('trees and walls see-through only over the feet', () => {
  const { px, w, h } = TREE;
  const hides = (fx: number, fy: number, scale = 1) => hidesFeet(px, w, h, 10.5, 11, scale, 10.95, fx, fy);

  it('feet behind the crown are hidden', () => {
    expect(hides(10.5, 10.5)).toBe(true);
    expect(hides(10.2, 10.6)).toBe(true);
  });

  it('feet in front of it, above its top, or beside it are not', () => {
    // in front of its foot line (drawn over it)
    expect(hides(10.5, 11.2)).toBe(false);
    // the tile behind: soles above the crown (a 1-tile tree never hides a walker standing in the next row)
    expect(hides(10.5, 9.5)).toBe(false);
    // well to the side
    expect(hides(11.6, 10.5)).toBe(false);
  });

  it('a toe is no reason: only the very soles under the top edge, or only the thin trunk, do not count', () => {
    // soles 0.1 tile under the crown's top: most of the patch is above it
    expect(hides(10.5, 10.1)).toBe(false);
    // behind the trunk only (under the crown): it covers the middle sample alone
    expect(hides(10.5, 10.93)).toBe(false);
  });

  it('a bigger model hides more', () => {
    // drawn larger, the same tree reaches over soles that stood clear of its top edge
    expect(hides(10.5, 10.05)).toBe(false);
    expect(hides(10.5, 10.05, 1.6)).toBe(true);
  });

  it('eases toward see-through and back, settling exactly', () => {
    let a = 1;
    for (let i = 0; i < 3; i++) a = easeSee(a, true, 1 / 60);
    expect(a).toBeLessThan(1);
    expect(a).toBeGreaterThan(SEE_ALPHA);
    for (let i = 0; i < 120; i++) a = easeSee(a, true, 1 / 60);
    expect(a).toBe(SEE_ALPHA);
    for (let i = 0; i < 120; i++) a = easeSee(a, false, 1 / 60);
    expect(a).toBe(1);
  });
});
