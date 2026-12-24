import { describe, expect, it } from 'vitest';
import { bareAt, cragAmt, cragMesh, cragTop, cuts, DEEP, depthOf } from '../src/render/crag';
import { T } from '../src/game/world';
import { blendAt, mixedTile } from '../src/render/groundblend';
import { mountainAt } from '../src/render/groundpaint';

const grid = (rows: string[]) => (x: number, y: number) => rows[y]?.[x] === '#';

describe('mountains', () => {
  const rock = grid(['.......', '.#####.', '.#####.', '.#####.', '.#####.', '.#####.', '.......']);
  it('know how deep a tile lies', () => {
    expect([0, 1, 2, 3].map((i) => depthOf(rock, i, 3))).toEqual([0, 1, 2, DEEP]);
  });
  it('hide no more ground behind them than the flat slab did', () => {
    // (a top `h` tiles high, `d` tiles in from the edge, hides h - d of what lies north of it)
    for (let d = 1; d <= DEEP; d++) for (let x = 0; x < 200; x++) expect(cragTop(d, x, 7) - (d - 1)).toBeLessThan(0.7 + 0.12);
  });
  it('cut the outer corners only, and close their mesh', () => {
    expect(cuts(rock, 1, 1, [])).toEqual([1, 0, 0, 0]);
    expect(cuts(rock, 3, 1, [])).toEqual([0, 0, 0, 0]);
    expect(cuts(grid(['...', '.#.', '...']), 1, 1, [])).toEqual([0.5, 0.5, 0.5, 0.5]);
    for (const [r, x, y] of [[rock, 1, 1], [rock, 1, 3], [rock, 3, 3], [grid(['...', '.#.', '...']), 1, 1], [grid(['...', '.##', '...']), 1, 1]] as const) {
      let top = 0, bare = 0;
      cragMesh(cuts(r, x, y, []), (a, b) => (r(a, b) ? cragTop(depthOf(r, a, b), a, b) : 0), x, y, (a, b, c, side, isBare) => {
        const area = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
        // (seen from above, the top and the bare ground all turn the same way)
        if (!side) (expect(area).toBeLessThanOrEqual(0), isBare ? (bare -= area) : (top -= area));
      });
      expect(top + bare).toBeCloseTo(1);
    }
  });
  it('wear their own stone down their sides, not one row of it pulled down', () => {
    for (const [x, y] of [[1, 1], [1, 3], [3, 5], [5, 5]] as const) {
      let faces = 0;
      cragMesh(cuts(rock, x, y, []), (a, b) => (rock(a, b) ? cragTop(depthOf(rock, a, b), a, b) : 0), x, y, (a, b, c, side) => {
        for (const p of [a, b, c]) (expect(Math.min(p[4], p[5])).toBeGreaterThanOrEqual(0), expect(Math.max(p[4], p[5])).toBeLessThanOrEqual(1));
        if (!side) return;
        faces++;
        // the triangle has a room of its own in the tile's picture
        expect(Math.abs((b[4] - a[4]) * (c[5] - a[5]) - (c[4] - a[4]) * (b[5] - a[5]))).toBeGreaterThan(0.1);
      });
      expect(faces).toBeGreaterThan(0);
    }
  });
  it('are not the walls of a town, its land woven in or not', () => {
    const world = { tile: (x: number) => (x < 40 ? T.WALL : T.GRASS), safeAt: (x: number) => x < 5, plan: { hubs: () => [{ x: 20, y: 0, safe: 6 }] } };
    expect([2, 10, 14, 15, 20, 25, 26, 45].map((x) => mountainAt(world, x, 0))).toEqual([false, true, true, false, false, false, true, false]);
    expect(mountainAt({ ...world, plan: undefined }, 20, 0)).toBe(true);
  });
  it('bare as much ground in the paint as in the mesh', () => {
    const cut = [1, 0, 0, 0];
    let n = 0;
    for (let py = 0; py < 16; py += 2) for (let px = 0; px < 16; px += 2) n += +bareAt(cut, px, py);
    expect(Math.abs(n / 64 - 0.5)).toBeLessThan(0.08);
  });
  it('crack plainly on their slopes and faintly on their broad tops', () => {
    const darkest = (depth: number) => {
      let least = 1;
      for (let x = 0; x < 40; x++) for (let py = 0; py < 16; py += 2) for (let px = 0; px < 16; px += 2) least = Math.min(least, cragAmt(depth, 0, false, false, x, 5, px, py));
      return least;
    };
    expect(darkest(1)).toBeLessThan(-0.2);
    expect(darkest(2)).toBeLessThan(-0.2);
    expect(darkest(3)).toBeGreaterThan(-0.16);
  });
  it('wear stone, and snow only where it is cold and high', () => {
    let snow = 0;
    for (let x = 0; x < 40; x++) for (let px = 0; px < 16; px += 2) {
      expect(Math.abs(cragAmt(3, 0, false, false, x, 5, px, 4))).toBeLessThan(0.5);
      expect(cragAmt(1, 0, true, false, x, 5, px, 4)).not.toBe(9);
      snow += +(cragAmt(3, 0, true, false, x, 5, px, 4) === 9);
    }
    expect(snow).toBeGreaterThan(80);
  });
});

describe('where two grounds meet', () => {
  const G = 1, S = 2;
  const at = (rows: string[], x: number, y: number) => Array.from({ length: 9 }, (_, i) => { const c = rows[y + ((i / 3) | 0) - 1]?.[x + (i % 3) - 1]; return c === 'g' ? G : c === 's' ? S : -1; });
  const share = (rows: string[], x: number, y: number, k: number) => {
    const ids = at(rows, x, y);
    let n = 0;
    for (let py = 0; py < 16; py += 2) for (let px = 0; px < 16; px += 2) n += +(ids[blendAt(ids, x, y, px, py)] === k);
    return n / 64;
  };
  it('leaves a tile alone in the middle of its own ground, and beside water', () => {
    const plain = ['ggg', 'ggg', 'ggg'], shore = ['ggw', 'ggw', 'ggw'];
    expect(mixedTile(at(plain, 1, 1))).toBe(false);
    expect(mixedTile(at(shore, 1, 1))).toBe(false);
    expect(share(shore, 1, 1, G)).toBe(1);
  });
  it('turns stairs into a slope: neither ground wins by it', () => {
    const rows = Array.from({ length: 60 }, (_, y) => Array.from({ length: 60 }, (_, x) => (x > y ? 's' : 'g')).join(''));
    let g = 0, n = 0;
    for (let i = 5; i < 55; i++) for (const d of [-1, 0, 1, 2]) (g += share(rows, i + d, i, G)), n++;
    expect(Math.abs(g / n - 0.5)).toBeLessThan(0.06);
  });
  it('goes on from one tile into the next', () => {
    const rows = Array.from({ length: 12 }, () => 'gggggsssss');
    // the ground on both sides of the tiles' own line is the same nearly everywhere
    let same = 0, all = 0;
    for (let y = 1; y < 11; y++) for (let py = 0; py < 16; py += 2) {
      const a = at(rows, 4, y), b = at(rows, 5, y);
      same += +(a[blendAt(a, 4, y, 14, py)] === b[blendAt(b, 5, y, 0, py)]), all++;
    }
    expect(same / all).toBeGreaterThan(0.75);
  });
});
