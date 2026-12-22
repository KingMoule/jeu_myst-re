import { describe, expect, it } from 'vitest';
import { drawPoolGround, POOL_PAL, poolRows, type PoolRope } from '../src/render/keepingpool';

const ROPES: PoolRope[] = ['slack', 'down', 'tug'];

/** A canvas context that only counts save/restore and keeps the radii it is given. */
function stubCtx() {
  const seen = { saves: 0, restores: 0, radii: [] as number[] };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save: () => void seen.saves++,
    restore: () => void seen.restores++,
    beginPath: () => {},
    fill: () => {},
    stroke: () => {},
    ellipse: (_x: number, _y: number, rx: number, ry: number) => void seen.radii.push(rx, ry),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, seen };
}

describe('the Keeping Pool look', () => {
  it('draws 17 x 23 rows in every state and frame', () => {
    for (const rope of ROPES)
      for (const frame of [0, 1]) {
        const rows = poolRows(rope, frame);
        expect(rows).toHaveLength(23);
        for (const r of rows) expect(r).toHaveLength(17);
      }
  });

  it('tells the three ropes apart', () => {
    const drawn = ROPES.map((rope) => poolRows(rope, 0).join('\n'));
    expect(new Set(drawn).size).toBe(3);
  });

  it('only moves with the frame while something tugs', () => {
    expect(poolRows('slack', 1)).toEqual(poolRows('slack', 0));
    expect(poolRows('down', 1)).toEqual(poolRows('down', 0));
    expect(poolRows('tug', 1)).not.toEqual(poolRows('tug', 0));
  });

  it('uses only letters of its palette', () => {
    for (const rope of ROPES)
      for (const frame of [0, 1])
        for (const c of poolRows(rope, frame).join('')) if (c !== '.') expect(Object.keys(POOL_PAL)).toContain(c);
  });

  it('draws the water with balanced save/restore and sound radii', () => {
    for (const rope of ROPES)
      for (const t of [0, 1.7, 1e6]) {
        const { ctx, seen } = stubCtx();
        drawPoolGround(ctx, 100, 80, 30, 14, rope, t);
        expect(seen.saves).toBe(1);
        expect(seen.restores).toBe(1);
        expect(seen.radii.length).toBeGreaterThan(0);
        for (const r of seen.radii) {
          expect(Number.isFinite(r)).toBe(true);
          expect(r).toBeGreaterThanOrEqual(0);
        }
      }
  });
});
