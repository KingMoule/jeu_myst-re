import { describe, expect, it } from 'vitest';
import { T } from '../src/game/world';
import { cornerHeight, groundHeight, LAVA_RIM, lavaPools, RipplePool, SHORE_RES, shoreField, ticks, WATER_Y } from '../src/render/three/water';

/** A small map from rows of characters: '.' grass, '~' water, '#' deep, 'L' lava, '=' bridge. */
function grid(rows: string[]) {
  const key: Record<string, number> = { '.': T.GRASS, '~': T.WATER, '#': T.DEEP, L: T.LAVA, '=': T.BRIDGE };
  const h = rows.length;
  const w = rows[0].length;
  const tile = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? T.GRASS : key[rows[y][x]]);
  return { w, h, tile };
}

describe('shore field', () => {
  // land on the left, a strip of shallow water, then deep water on the right
  const g = grid(['...~~##', '...~~##', '...~~##', '...~~##']);
  const f = shoreField(g.tile, g.w, g.h);
  const W = g.w * SHORE_RES;
  const at = (x: number, y: number) => f[Math.floor(y * SHORE_RES) * W + Math.floor(x * SHORE_RES)];

  it('is dry on land and deepens away from the shore', () => {
    expect(at(1.5, 1.5)).toBe(0);
    expect(at(2.9, 1.5)).toBe(0);
    // across the water, the depth only grows
    let last = -1;
    for (let x = 3; x < 6; x += 1 / SHORE_RES) {
      const v = at(x + 0.01, 1.5);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    expect(at(5.5, 1.5)).toBe(255);
    // right at the waterline the water is shallow: that is where the foam goes
    expect(at(3.1, 1.5)).toBeLessThan(40);
  });

  it('follows the terrain corners (the same heights as the mesh)', () => {
    // a corner between two land and two water tiles sits just above the water sheet
    expect(cornerHeight(g.tile, 3, 2)).toBeCloseTo((2 * groundHeight(T.WATER)) / 4);
    expect(cornerHeight(g.tile, 3, 2)).toBeGreaterThan(WATER_Y);
    expect(cornerHeight(g.tile, 4, 2)).toBeLessThan(WATER_Y);
  });

  it('keeps blocks (a bridge) dry and foams around them', () => {
    const b = grid(['~~~~~', '~~=~~', '~~~~~']);
    const fb = shoreField(b.tile, b.w, b.h);
    const Wb = b.w * SHORE_RES;
    const v = (x: number, y: number) => fb[Math.floor(y * SHORE_RES) * Wb + Math.floor(x * SHORE_RES)];
    expect(v(2.5, 1.5)).toBe(0);
    expect(v(1.9, 1.5)).toBeLessThan(v(1.1, 1.5));
  });
});

describe('lava pools', () => {
  it('finds connected pools, biggest first, with their centres and tiles', () => {
    const g = grid(['LL...', 'LL..L', '.....']);
    const pools = lavaPools(g.tile, g.w, g.h);
    expect(pools.length).toBe(2);
    expect(pools[0].n).toBe(4);
    expect(pools[0].x).toBeCloseTo(1);
    expect(pools[0].y).toBeCloseTo(1);
    expect(pools[1].n).toBe(1);
    expect(pools[1].tiles).toEqual([1 * g.w + 4]);
  });
});

describe('ripple pool', () => {
  it('reuses a fixed set of ripples', () => {
    const p = new RipplePool(3);
    const objs = [...p.items];
    p.spawn(1, 1, 1, 1, 1);
    p.spawn(2, 2, 1, 1, 2);
    expect(p.n).toBe(2);
    p.step(1.5); // the first one ends
    expect(p.n).toBe(1);
    expect(p.items[0].x).toBe(2);
    p.spawn(3, 3, 1, 1, 1);
    p.spawn(4, 4, 1, 1, 1);
    expect(p.n).toBe(3);
    // full: the one nearest its end makes room
    p.spawn(5, 5, 1, 1, 1);
    expect(p.n).toBe(3);
    expect(p.items.slice(0, 3).map((r) => r.x).sort()).toEqual([3, 4, 5]);
    // no new objects, ever
    expect(new Set([...p.items, ...objs]).size).toBe(3);
    p.clear();
    expect(p.n).toBe(0);
  });

  it('a steady emitter fires at its rate whatever the frame times', () => {
    let n = 0;
    let t = 0;
    for (let i = 0; i < 600; i++) {
      const dt = i % 3 ? 1 / 60 : 1 / 30;
      t += dt;
      if (ticks(t, dt, 1.1, 0.3)) n++;
    }
    expect(n).toBe(Math.floor(t * 1.1 + 0.3) - Math.floor(0.3));
    expect(n).toBeGreaterThan(10);
  });
});

describe('lava beside a lake', () => {
  it('lava corners stay above the water sheet; plain shores still dip under it', () => {
    // a 4x1 strip: water, water, lava, ash
    const row = [T.WATER, T.WATER, T.LAVA, T.ASH];
    const tile = (x: number, y: number) => (y === 0 && x >= 0 && x < 4 ? row[x] : y === 0 ? T.WATER : row[Math.max(0, Math.min(3, x))]);
    for (const x of [2, 3]) expect(cornerHeight(tile, x, 0)).toBeGreaterThan(WATER_Y);
    expect(cornerHeight(tile, 1, 0)).toBeLessThan(WATER_Y);
    expect(cornerHeight(tile, 2, 0)).toBeCloseTo(WATER_Y + LAVA_RIM);
  });
});
