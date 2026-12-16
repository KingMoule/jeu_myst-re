import { describe, expect, it } from 'vitest';
import { houseDims, stationLabelAnchor, stationTop } from '../src/render/three/buildings3d';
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

  it('non-houses keep their name a little above their top', () => {
    for (const s of [st('runestone', 92, 108, 4, 2), st('board', 106, 97, 2, 1), st('homestead', 73, 90, 9, 7), st('scorch_well', 43, 43, 2, 2)]) {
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
