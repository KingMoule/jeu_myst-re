import { describe, expect, it } from 'vitest';
import { PX, voxelFromPixels } from '../src/render/three/voxel';

/** A test sprite from rows of palette keys ('.' = empty). */
function pixels(rows: string[], pal: Record<string, [number, number, number]>) {
  const h = rows.length;
  const w = rows[0].length;
  const d = new Uint8ClampedArray(w * h * 4);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      const [r, g, b] = pal[ch];
      d.set([r, g, b, 255], (y * w + x) * 4);
    }),
  );
  return { d, w, h };
}

/** Area of the faces turned toward each axis direction, in pixel units. */
function areas(rows: string[], pal: Record<string, [number, number, number]>, opts = {}) {
  const { d, w, h } = pixels(rows, pal);
  const geo = voxelFromPixels(d, w, h, opts);
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const out: Record<string, number> = {};
  for (let i = 0; i < p.count; i += 3) {
    const ax = p.getX(i + 1) - p.getX(i), ay = p.getY(i + 1) - p.getY(i), az = p.getZ(i + 1) - p.getZ(i);
    const bx = p.getX(i + 2) - p.getX(i), by = p.getY(i + 2) - p.getY(i), bz = p.getZ(i + 2) - p.getZ(i);
    const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2 / (PX * PX);
    const k = `${n.getX(i)},${n.getY(i)},${n.getZ(i)}`;
    out[k] = (out[k] ?? 0) + area;
  }
  return { out, tris: p.count / 3 };
}

const PAL: Record<string, [number, number, number]> = { a: [200, 40, 40], b: [40, 200, 40], c: [40, 40, 200] };

describe('voxel models', () => {
  it('a flat slab: one quad per side, exact areas', () => {
    // no contact-shading bands here: this checks pure merging
    const { out, tris } = areas(['aaaa', 'aaaa', 'aaaa'], PAL, { flat: true, maxHalf: 1, ao: false });
    expect(out['0,0,1']).toBeCloseTo(12);
    expect(out['0,0,-1']).toBeCloseTo(12);
    expect(out['1,0,0']).toBeCloseTo(3 * 2);
    expect(out['0,1,0']).toBeCloseTo(4 * 2);
    expect(tris).toBe(12); // a box: 6 quads
  });

  it('keeps every surface (area) while merging: colours split the faces, nothing is lost', () => {
    const rows = ['..aab..', '.aaabb.', 'aaccbbb', 'aaccbbb', '.aabbb.', '..ab...'];
    const solid = rows.join('').replace(/\./g, '').length;
    const { out, tris } = areas(rows, PAL);
    expect(out['0,0,1']).toBeCloseTo(solid);
    expect(out['0,0,-1']).toBeCloseTo(solid);
    // fewer triangles than one front and one back quad per pixel would need on their own
    expect(tris).toBeLessThan(solid * 4);
  });

  it('stands on its lowest row, or hangs over its bare ones (`air`)', () => {
    // (the last row of a sprite's canvas is its outline's)
    const { d, w, h } = pixels(['...', '.a.', '...', '...', '...'], PAL);
    const low = (air: boolean) => { const p = voxelFromPixels(d, w, h, { air }).getAttribute('position'); return Math.min(...Array.from({ length: p.count }, (_, i) => p.getY(i))) / PX; };
    expect([low(false), low(true)]).toEqual([0, 2]);
  });

  it('opposite sides balance (a closed surface)', () => {
    const { out } = areas(['.ab.', 'abca', 'acca', '.aa.'], PAL);
    expect(out['1,0,0']).toBeCloseTo(out['-1,0,0']);
    expect(out['0,1,0']).toBeCloseTo(out['0,-1,0']);
  });
});
