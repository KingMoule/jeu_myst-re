import { describe, expect, it } from 'vitest';
import { T } from '../src/game/world';
import { paintDebris } from '../src/render/debris2d';

/** What `paintDebris` draws over an 8 x 8 chunk whose rows above `wall` are rock and whose ground is `ground`. */
function paint(ground: number, safe = false, wall = 3) {
  const dots: [number, number, number, number, string][] = [];
  const ctx = { fillStyle: '' as CanvasRenderingContext2D['fillStyle'], fillRect(x: number, y: number, w: number, h: number) { dots.push([x, y, w, h, this.fillStyle as string]); } };
  paintDebris(ctx, 16, 32, 8, (_, y) => (y < 32 + wall ? T.WALL : ground), () => safe);
  return dots;
}

describe('the foot of a cliff', () => {
  it('lies only on the first open row under the rock, 5 pixels deep', () => {
    const dots = paint(T.GRASS);
    expect(dots.length).toBeGreaterThan(8);
    for (const [x, y, w, h] of dots) expect(x >= 0 && x + w <= 128 && y >= 48 && y + h <= 53, `${x},${y} ${w}x${h}`).toBe(true);
  });

  it('thins away from the wall', () => {
    const covered = [0, 0, 0, 0, 0];
    for (const [, y, w, h] of paint(T.GRASS).filter((d) => !(d[2] === 16))) for (let j = 0; j < h; j++) covered[y + j - 48] += w;
    expect(covered[4]).toBeLessThan(covered[0] / 2);
  });

  it('the same every time, and never on a road, a floor, water or safe ground', () => {
    expect(paint(T.SNOW)).toEqual(paint(T.SNOW));
    for (const t of [T.ROAD, T.FLOOR, T.WATER, T.LAVA, T.BRIDGE, T.WALL]) expect(paint(t)).toEqual([]);
    expect(paint(T.GRASS, true)).toEqual([]);
  });

  it('keeps off the corners the mountain has cut away', () => {
    // one block of rock, 4 wide: its south-west and south-east corner tiles are cut whole, the two between are not
    const dots: [number, number][] = [];
    const ctx = { fillStyle: '' as CanvasRenderingContext2D['fillStyle'], fillRect(x: number, _y: number, w: number) { dots.push([x, x + w]); } };
    paintDebris(ctx, 0, 0, 8, (x, y) => (x >= 2 && x < 6 && y < 3 ? T.WALL : T.GRASS), () => false);
    expect(dots.length).toBeGreaterThan(8);
    for (const [from, to] of dots) expect(from >= 48 && to <= 80, `${from}-${to}`).toBe(true);
  });
});
