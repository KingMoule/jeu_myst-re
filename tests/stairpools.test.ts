import { describe, expect, it } from 'vitest';
import { DT_FLOOR, generateFloor } from '../src/game/dungeon';
import { poolRuns, stairPools, wetness, POOL_GRAIN } from '../src/render/stairpools';
import { sheetGeometry } from '../src/render/three/poolsheet';

const floors = Array.from({ length: 240 }, (_, i) => generateFloor(1 + (i % 30), 1000 + i * 77));

describe('the Hollow Stair\'s pools', () => {
  it('are the same for the same floor, and lie on some floors only', () => {
    for (const f of floors.slice(0, 40)) expect(stairPools(generateFloor(f.depth, 1000 + floors.indexOf(f) * 77))).toEqual(stairPools(f));
    const wet = floors.filter((f) => stairPools(f).length).length;
    expect(wet).toBeGreaterThan(floors.length * 0.3);
    expect(wet).toBeLessThan(floors.length);
    for (const f of floors) if (f.biome.def.id === 'ashvault' || f.biome.def.id === 'emberwrit') expect(stairPools(f)).toEqual([]);
  });

  it('cover open floor only, clear of the stairs, the chest and hidden things, and change no tile', () => {
    for (const f of floors) {
      const before = f.world.tiles.slice();
      const keep = [f.start, f.stairs, f.chest, ...f.world.hidden.map((h) => [h.x, h.y] as const)];
      for (const p of stairPools(f)) {
        for (const [x, y] of keep) expect(wetness(p, x + 0.5, y + 0.5)).toBeLessThan(0);
        poolRuns(f, p, (a, b, y, k) => {
          expect(k).toBeGreaterThan(0);
          for (let x = a; x < b; x++) {
            const [tx, ty] = [Math.floor(x / POOL_GRAIN), Math.floor(y / POOL_GRAIN)];
            if ((f.world.tile(tx, ty) as number) !== DT_FLOOR) throw new Error(`water on a wall at ${tx},${ty}`);
            if (keep.some(([kx, ky]) => kx === tx && ky === ty)) throw new Error(`water over a mark at ${tx},${ty}`);
          }
        });
      }
      expect(f.world.tiles.every((t, i) => t === before[i])).toBe(true);
    }
  });

  it('a chunk paints exactly its part of a pool', () => {
    const f = floors.find((g) => stairPools(g).length)!;
    const p = stairPools(f)[0];
    const count = (...box: number[]) => {
      let n = 0;
      poolRuns(f, p, (a, b) => (n += b - a), ...box);
      return n;
    };
    const cx = Math.floor(p.x);
    expect(count(0, 0, cx, 200) + count(cx, 0, 200, 200)).toBe(count());
  });

  it('the sheet is one small mesh', () => {
    for (const f of floors) {
      const g = sheetGeometry(f);
      expect(g.getAttribute('position').count).toBeLessThan(4000);
      if (g.index!.count) expect(Math.max(...(g.index!.array as Uint16Array))).toBeLessThan(g.getAttribute('position').count);
    }
  });
});
