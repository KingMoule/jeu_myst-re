import { describe, expect, it } from 'vitest';
import { houseDims, LABEL_MIN_PX, SMALL_ROOF, stationLabelAnchor, stationLabelPx, stationTop } from '../src/render/three/buildings3d';
import type { Station } from '../src/game/world';

const st = (id: string, bx: number, by: number, w: number, h: number) => ({ id, name: id, bx, by, w, h }) as unknown as Station;
const at = () => ({ x: 0, y: 0, h: 0 });

describe('station name labels in 3D', () => {
  it("a house's name lies on its own front roof slope, between eave and ridge", () => {
    const s = st('vendor', 91, 97, 3, 2);
    const a = stationLabelAnchor(s, at());
    const { wall, rise } = houseDims(s);
    expect(a.x).toBe(92.5);
    // in front of the ridge (mid-depth), behind the front eave
    expect(a.y).toBeGreaterThan(s.by + s.h / 2);
    expect(a.y).toBeLessThan(s.by + s.h + 0.18);
    // below the top of its own roof: never floated over onto the house behind
    expect(a.h).toBeGreaterThan(wall);
    expect(a.h).toBeLessThan(wall + rise);
    expect(a.h).toBeLessThan(stationTop(s));
  });

  it('a board wears its name just over its own top, in its own plane (not on the wall behind it)', () => {
    for (const s of [st('board', 106, 97, 2, 1), st('contracts', 106, 102, 2, 1), st('scorch_board', 46, 39, 3, 1)]) {
      const a = stationLabelAnchor(s, at());
      expect(a.x).toBe(s.bx + s.w / 2);
      // the board stands in front of its footprint: its name does too, not mid-footprint where it read higher
      expect(a.y).toBeGreaterThan(s.by + s.h);
      expect(a.h).toBeGreaterThan(stationTop(s));
      expect(a.h).toBeLessThan(stationTop(s) + 0.35);
    }
  });

  it('non-houses keep their name a little above their top', () => {
    for (const s of [st('runestone', 92, 108, 4, 2), st('homestead', 73, 90, 9, 7), st('scorch_well', 43, 43, 2, 2)]) {
      const a = stationLabelAnchor(s, at());
      expect(a.y).toBe(s.by + s.h / 2);
      expect(a.h).toBeCloseTo(stationTop(s) + 0.35);
    }
  });

  it('fills the given object (no allocation per label)', () => {
    const o = at();
    expect(stationLabelAnchor(st('forge', 104, 91, 5, 4), o)).toBe(o);
  });
});

describe('station name size in 3D (stationLabelPx)', () => {
  it('a name that fits its roof keeps its size, at any zoom', () => {
    expect(stationLabelPx(13, 60, 2, 1.25)).toBe(13);
    expect(stationLabelPx(18, 200, 5, 4)).toBe(18);
  });

  it('zoomed out, a name wider than a small roof shrinks to fit it', () => {
    const room = (SMALL_ROOF + 1) * 16 * 1.25;
    const px = stationLabelPx(13, 110, 2, 1.25);
    expect(px).toBeLessThan(13);
    expect(px).toBeGreaterThanOrEqual(LABEL_MIN_PX);
    expect((110 * px) / 13).toBeLessThanOrEqual(room);
    // the same name zoomed in has room again
    expect(stationLabelPx(17, 140, 2, 3.5)).toBe(17);
  });

  it('a wide station gives its name the room of its own width', () => {
    expect(stationLabelPx(13, 110, 9, 1.25)).toBe(13);
  });

  it('a name that would be smaller than the minimum is hidden', () => {
    expect(stationLabelPx(13, 400, 2, 1.25)).toBe(0);
  });
});
