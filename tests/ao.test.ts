import { describe, expect, it } from 'vitest';
import { AO_MIN, AO_ROWS, PX, aoAt, voxelFromPixels } from '../src/render/three/voxel';
import { contactShaders, cornerShade } from '../src/render/three/world3d';
import { MAP_W, T, type World } from '../src/game/world';

/** A solid w×h block of one colour. */
function block(w: number, h: number, rgb = [200, 100, 50]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([...rgb, 255], i * 4);
  return d;
}

/** The brightest red channel among front-face vertices at height y. */
function redAt(g: ReturnType<typeof voxelFromPixels>, y: number) {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  const nrm = g.getAttribute('normal');
  let best = -1;
  // front faces only (other faces carry their own fixed shading)
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - y) < 1e-6 && nrm.getZ(i) === 1) best = Math.max(best, col.getX(i));
  return best;
}

describe('contact shading', () => {
  it('aoAt fades from AO_MIN at the base to 1 above AO_ROWS pixels', () => {
    expect(aoAt(0)).toBeCloseTo(AO_MIN);
    expect(aoAt(AO_ROWS * PX)).toBe(1);
    expect(aoAt(1)).toBe(1);
    expect(aoAt(-1)).toBeCloseTo(AO_MIN);
  });

  it('darkens a model toward its feet, and not when held', () => {
    const d = block(8, 16);
    const lit = voxelFromPixels(d, 8, 16);
    const base = redAt(lit, 0);
    const top = redAt(lit, 16 * PX);
    expect(base).toBeGreaterThan(0);
    expect(base / top).toBeCloseTo(AO_MIN, 2);
    // the row just above the shaded band is fully lit (no merged quad smears the gradient upward)
    expect(redAt(lit, AO_ROWS * PX)).toBeCloseTo(top, 5);
    const held = voxelFromPixels(d, 8, 16, { ao: false });
    expect(redAt(held, 0)).toBeCloseTo(redAt(held, 16 * PX), 5);
  });

  it('marks wall blocks and house footprints as shading the ground', () => {
    const tiles = new Map<string, number>([['5,5', T.WALL], ['6,5', T.BRIDGE]]);
    const w = {
      tile: (x: number, y: number) => tiles.get(`${x},${y}`) ?? T.GRASS,
      decor: [
        { x: 30, y: 30, kind: 'tree' },
        { x: 31, y: 30, kind: 'flower' },
        { x: 32, y: 30, kind: 'lamp' },
      ],
      stations: [
        { id: 'forge', bx: 10, by: 10, w: 3, h: 2 },
        { id: 'field', bx: 20, by: 20, w: 3, h: 3 },
      ],
    } as unknown as World;
    const g = contactShaders(w);
    const at = (x: number, y: number) => g[y * MAP_W + x];
    expect(at(5, 5)).toBe(2);
    expect(at(6, 5)).toBe(0); // a bridge is flat
    expect(at(10, 10) + at(12, 11)).toBe(4);
    expect(at(30, 30)).toBe(1); // a tree shades at half weight
    expect(at(31, 30)).toBe(0); // flowers do not
    expect(at(32, 30)).toBe(1); // a lamp post's foot shades the cobbles like a tree's
    expect(at(13, 10) + at(10, 12)).toBe(0);
    expect(at(21, 21)).toBe(0); // fields are open ground
    expect(contactShaders(w)).toBe(g); // cached per world
  });

  it('corner shade: whole walls match the table, half weights fall in between', () => {
    expect(cornerShade(0)).toBe(1);
    expect(cornerShade(2)).toBeCloseTo(0.74);
    expect(cornerShade(8)).toBeCloseTo(0.58);
    const half = cornerShade(1);
    expect(half).toBeLessThan(1);
    expect(half).toBeGreaterThan(0.74);
  });
});
