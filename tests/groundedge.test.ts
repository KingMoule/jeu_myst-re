import { describe, expect, it } from 'vitest';
import { hash2 } from '../src/core/rng';
import { T } from '../src/game/world';
import { bedAround, blockKind, CRUST, DAMP, dampBlock, edgeAmt, fillAround, fillCorners, ICE, iceAmt, KERB, raggedTile, RAGGED, SNOW, snowAmt, SOFT } from '../src/render/groundedge';

/** A small map from rows of characters: '.' grass, ',' dark grass, 's' sand, 'r' road, 'm' marsh, 'a' ash, '*' snow,
 * '~' water, 'f' paving (FLOOR), '#' wall, 'l' lava, 'i' ice. Outside the rows: the nearest row/column (clamped). */
export function grid(rows: string[]) {
  const key: Record<string, number> = {
    '.': T.GRASS, ',': T.DARKGRASS, s: T.SAND, r: T.ROAD, m: T.SWAMP, a: T.ASH, '*': T.SNOW,
    '~': T.WATER, f: T.FLOOR, '#': T.WALL, l: T.LAVA, i: T.ICE,
  };
  const h = rows.length;
  const w = rows[0].length;
  return { tile: (x: number, y: number) => key[rows[Math.max(0, Math.min(h - 1, y))][Math.max(0, Math.min(w - 1, x))]] };
}

describe('ground edges: neighbours (worked example)', () => {
  it('fillAround reads north, east, south, west', () => {
    const g = grid(['.s.', 'rm~', '.a.']);
    expect([...fillAround(g, 1, 1, new Int16Array(4))]).toEqual([T.SAND, T.WATER, T.ASH, T.ROAD]);
  });
  it('raggedTile: only a soft tile with a different soft neighbour', () => {
    const a = new Int16Array(4);
    expect(raggedTile(T.GRASS, fillAround(grid(['...', '...', '...']), 1, 1, a))).toBe(false);
    expect(raggedTile(T.GRASS, fillAround(grid(['...', '..s', '...']), 1, 1, a))).toBe(true);
    expect(raggedTile(T.GRASS, fillAround(grid(['...', '..~', '...']), 1, 1, a))).toBe(false); // water is not soft
    expect(raggedTile(T.FLOOR, fillAround(grid(['...', '.fr', '...']), 1, 1, a))).toBe(false); // paving is not soft
    expect(raggedTile(T.ICE, fillAround(grid(['***', '*i*', '***']), 1, 1, a))).toBe(true); // snow drifts over ice
    expect(SOFT.has(T.LAVA) || SOFT.has(T.WATER) || SOFT.has(T.FLOOR)).toBe(false);
  });
});

/** Run `f(x, y, px, py)` over `size` x `size` tiles and their 64 blocks. */
function eachBlock(size: number, f: (x: number, y: number, px: number, py: number, bx: number, by: number) => void): void {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) f(x, y, bx * 2, by * 2, bx, by);
}

/** Over 20 x 20 tiles: the share of the blocks at block column `col` (or row `row`) of a tile whose kind is `t`. */
function share(t: number, rows: string[], cx: number, cy: number, pick: (bx: number, by: number) => boolean, kind: number): number {
  const around = fillAround(grid(rows), cx, cy, new Int16Array(4));
  let hit = 0;
  let total = 0;
  eachBlock(20, (x, y, px, py, bx, by) => {
    if (!pick(bx, by)) return;
    total++;
    if (blockKind(t, around, x, y, px, py) === kind) hit++;
  });
  return hit / total;
}

describe('ground edges: ragged borders (plan §1)', () => {
  it('a non-soft tile and a soft tile without soft neighbours of another kind always paint their own kind', () => {
    const cases: [number, string[], number, number][] = [
      [T.GRASS, ['...', '...', '...'], 1, 1],
      [T.GRASS, ['~~~', '~.~', '~~~'], 1, 1],
      [T.WATER, ['...', '.~.', '...'], 1, 1],
      [T.FLOOR, ['sss', 'sfs', 'rrr'], 1, 1],
      [T.LAVA, ['...', '.l.', '...'], 1, 1],
      [T.ICE, ['iii', 'iii', 'iii'], 1, 1],
    ];
    for (const [t, rows, cx, cy] of cases) {
      const around = fillAround(grid(rows), cx, cy, new Int16Array(4));
      eachBlock(6, (x, y, px, py) => {
        expect(blockKind(t, around, x, y, px, py)).toBe(t);
      });
    }
  });

  it('grass with sand to the east: blocks 0-5 stay grass; block column 7 turns sand ~RAGGED[0], column 6 ~RAGGED[1]', () => {
    const rows = ['...s'];
    expect(share(T.GRASS, rows, 2, 0, (bx) => bx <= 5, T.GRASS)).toBe(1);
    const c7 = share(T.GRASS, rows, 2, 0, (bx) => bx === 7, T.SAND);
    const c6 = share(T.GRASS, rows, 2, 0, (bx) => bx === 6, T.SAND);
    expect(c7).toBeGreaterThan(RAGGED[0] - 0.1);
    expect(c7).toBeLessThan(RAGGED[0] + 0.1);
    expect(c6).toBeGreaterThan(RAGGED[1] - 0.08);
    expect(c6).toBeLessThan(RAGGED[1] + 0.08);
    // the west side (no different neighbour there) is untouched, and so is a block row far from the east border
    expect(share(T.GRASS, rows, 2, 0, (bx) => bx === 0, T.GRASS)).toBe(1);
  });

  it('never takes a non-soft neighbour (water, paving, wall, lava)', () => {
    for (const c of ['~', 'f', '#', 'l']) {
      const around = fillAround(grid(['..' + c + '.']), 1, 0, new Int16Array(4));
      eachBlock(10, (x, y, px, py) => {
        expect(blockKind(T.GRASS, around, x, y, px, py)).toBe(T.GRASS);
      });
    }
  });

  it('a corner block between two different soft neighbours takes one of them, both sides about equally often', () => {
    const around = fillAround(grid(['.s.', 'r..', '...']), 1, 1, new Int16Array(4)); // sand north, road west
    expect([around[0], around[3]]).toEqual([T.SAND, T.ROAD]);
    let sand = 0;
    let road = 0;
    let own = 0;
    for (let y = 0; y < 30; y++) {
      for (let x = 0; x < 30; x++) {
        const k = blockKind(T.GRASS, around, x, y, 0, 0);
        if (k === T.SAND) sand++;
        else if (k === T.ROAD) road++;
        else if (k === T.GRASS) own++;
        else throw new Error('unexpected kind ' + k);
      }
    }
    const swaps = sand + road;
    expect(own).toBeGreaterThan(0);
    expect(swaps).toBeGreaterThan(300);
    expect(sand / swaps).toBeGreaterThan(0.3);
    expect(sand / swaps).toBeLessThan(0.7);
  });

  it('is deterministic and depends on the world position (two tiles differ, the same tile repeats)', () => {
    const around = fillAround(grid(['...s']), 2, 0, new Int16Array(4));
    const pattern = (x: number, y: number): string => {
      let s = '';
      for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) s += blockKind(T.GRASS, around, x, y, bx * 2, by * 2) === T.SAND ? 's' : 'g';
      return s;
    };
    expect(pattern(3, 4)).toBe(pattern(3, 4));
    const seen = new Set<string>();
    for (let x = 0; x < 10; x++) seen.add(pattern(x, 4));
    expect(seen.size).toBeGreaterThan(5);
  });
});

/** Every block of 20 x 20 tiles of kind `t` with `rows` around the tile (cx, cy): the edge amounts by [bx, by]. */
function edgeStats(t: number, rows: string[], cx: number, cy: number) {
  const around = fillAround(grid(rows), cx, cy, new Int16Array(4));
  const hits: number[][] = [];
  const counts: number[][] = [];
  for (let by = 0; by < 8; by++) {
    hits.push(new Array(8).fill(0));
    counts.push(new Array(8).fill(0));
  }
  const values = new Set<number>();
  eachBlock(20, (x, y, px, py, bx, by) => {
    const v = edgeAmt(t, around, x, y, px, py);
    counts[by][bx]++;
    if (v !== 0) hits[by][bx]++;
    values.add(v);
  });
  return { around, hits, counts, values };
}

describe('ground edges: lava crust and kerbstones (plan §2, §4)', () => {
  it('lava inside a pool: no crust (0); other kinds: 0 unless FLOOR by soft ground', () => {
    const pool = edgeStats(T.LAVA, ['lll', 'lll', 'lll'], 1, 1);
    expect([...pool.values]).toEqual([0]);
    const around = fillAround(grid(['...', '.r.', '...']), 1, 1, new Int16Array(4));
    for (const t of [T.GRASS, T.ROAD, T.SAND, T.SNOW, T.ICE, T.WATER, T.WALL, T.SWAMP, T.ASH]) {
      eachBlock(4, (x, y, px, py) => {
        expect(edgeAmt(t, around, x, y, px, py)).toBe(0);
      });
    }
    const paving = edgeStats(T.FLOOR, ['fff', 'fff', 'fff'], 1, 1);
    expect([...paving.values]).toEqual([0]);
  });

  it('lava with grass to the north: block row 0 crusts ~CRUST[0][0] of the time at CRUST[0][1], row 1 ~CRUST[1][0], rows 2-7 never', () => {
    const { hits, counts, values } = edgeStats(T.LAVA, ['...', 'lll', 'lll'], 1, 1);
    expect([...values].sort()).toEqual([CRUST[1][1], CRUST[0][1], 0].sort());
    const rate = (by: number) => hits[by].reduce((a, b) => a + b, 0) / counts[by].reduce((a, b) => a + b, 0);
    expect(rate(0)).toBeGreaterThan(0.7);
    expect(rate(0)).toBeLessThan(0.9);
    expect(rate(1)).toBeGreaterThan(0.25);
    expect(rate(1)).toBeLessThan(0.45);
    for (let by = 2; by < 8; by++) expect(rate(by)).toBe(0);
    // the amount in each row is its own CRUST amount
    const around = fillAround(grid(['...', 'lll', 'lll']), 1, 1, new Int16Array(4));
    eachBlock(10, (x, y, px, py, _bx, by) => {
      const v = edgeAmt(T.LAVA, around, x, y, px, py);
      if (by === 0) expect([0, CRUST[0][1]]).toContain(v);
      else if (by === 1) expect([0, CRUST[1][1]]).toContain(v);
      else expect(v).toBe(0);
    });
  });

  it('paving with road to the south: block row 7 is all kerb (stone, a joint every KERB.every blocks), rows 0-6 are 0', () => {
    const around = fillAround(grid(['fff', 'fff', 'frf']), 1, 1, new Int16Array(4));
    expect(around[2]).toBe(T.ROAD);
    eachBlock(12, (x, y, px, py, bx, by) => {
      const v = edgeAmt(T.FLOOR, around, x, y, px, py);
      if (by < 7) expect(v).toBe(0);
      else expect(v).toBe((x * 8 + bx) % KERB.every === 0 ? KERB.joint : KERB.stone);
    });
  });

  it('paving by a wall or water: no kerb; paving by road on two sides: both rows kerbed', () => {
    for (const c of ['#', '~']) {
      const around = fillAround(grid(['fff', 'fff', 'f' + c + 'f']), 1, 1, new Int16Array(4));
      eachBlock(6, (x, y, px, py) => {
        expect(edgeAmt(T.FLOOR, around, x, y, px, py)).toBe(0);
      });
    }
    const around = fillAround(grid(['fff', 'ffr', 'frf']), 1, 1, new Int16Array(4)); // road east and south
    expect([around[1], around[2]]).toEqual([T.ROAD, T.ROAD]);
    eachBlock(6, (x, y, px, py, bx, by) => {
      const v = edgeAmt(T.FLOOR, around, x, y, px, py);
      if (by === 7 || bx === 7) expect(v).not.toBe(0);
      else expect(v).toBe(0);
    });
  });
});

describe('ground edges: snow and ice grain (plan §3)', () => {
  it('snow amounts stay within [driftAmt - grain, glintAmt]; about SNOW.glint of blocks glint; drift patches exist', () => {
    let total = 0;
    let glint = 0;
    let drift = 0;
    eachBlock(30, (x, y, px, py) => {
      const n = hash2(x * 16 + px, y * 16 + py, 7);
      const v = snowAmt(x, y, px, py, n);
      total++;
      expect(v).toBeGreaterThanOrEqual(SNOW.driftAmt - SNOW.grain);
      expect(v).toBeLessThanOrEqual(SNOW.glintAmt);
      if (v === SNOW.glintAmt) glint++;
      else if (v === SNOW.driftAmt) drift++;
    });
    expect(glint / total).toBeGreaterThan(0.015);
    expect(glint / total).toBeLessThan(0.05);
    expect(drift / total).toBeGreaterThan(0.08);
    expect(drift / total).toBeLessThan(0.45);
  });

  it('ice: a crack (+ICE.crackAmt) on about ICE.crack of tiles, ICE.len blocks long on one diagonal', () => {
    let tiles = 0;
    let cracked = 0;
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        tiles++;
        const cells: number[][] = [];
        for (let by = 0; by < 8; by++) {
          for (let bx = 0; bx < 8; bx++) {
            const n = hash2(x * 16 + bx * 2, y * 16 + by * 2, 7);
            const v = iceAmt(x, y, bx * 2, by * 2, n);
            expect(v).toBeLessThanOrEqual(ICE.crackAmt);
            expect(v).toBeGreaterThanOrEqual(-ICE.grain / 2);
            if (v === ICE.crackAmt) cells.push([bx, by]);
          }
        }
        if (cells.length === 0) continue;
        cracked++;
        expect(cells.length).toBe(ICE.len);
        const down = cells.every(([bx, by]) => bx === by);
        const up = cells.every(([bx, by]) => bx === 7 - by);
        expect(down || up).toBe(true);
      }
    }
    expect(cracked / tiles).toBeGreaterThan(0.45);
    expect(cracked / tiles).toBeLessThan(0.75);
  });
});

describe('ground edges: damp sand along the shore (3D ground)', () => {
  /** The share of damp blocks over the tile (cx, cy), by block row (over 20 x 20 world positions). */
  const rows = (map: string[], cx: number, cy: number, bed: boolean): number[] => {
    const c = fillCorners(grid(map).tile, cx, cy, new Float32Array(4));
    const hit = new Array(8).fill(0);
    eachBlock(20, (x, y, px, py, _bx, by) => {
      if (dampBlock(c, bed, x, y, px, py)) hit[by]++;
    });
    return hit.map((n) => n / (400 * 8));
  };

  it('water reads as its sandy bed, other kinds as they are', () => {
    expect([...bedAround(fillAround(grid(['.~.', 'r.l', '.~.']), 1, 1, new Int16Array(4)))]).toEqual([T.SAND, T.LAVA, T.SAND, T.ROAD]);
  });

  it('sand away from the water stays dry; open water is damp all over', () => {
    expect(rows(['sss', 'sss', 'sss'], 1, 1, false)).toEqual(new Array(8).fill(0));
    expect(rows(['~~~', '~~~', '~~~'], 1, 1, true)).toEqual(new Array(8).fill(1));
  });

  it('a straight shore: the sand darkens toward the water, row by row, and the bed goes on from there', () => {
    const land = rows(['sss', 'sss', '~~~', '~~~'], 1, 1, false);
    for (let i = 1; i < 8; i++) expect(land[i]).toBeGreaterThanOrEqual(land[i - 1]);
    expect(land.slice(0, 4)).toEqual([0, 0, 0, 0]); // the upper half of the tile is dry
    expect(land[6]).toBeGreaterThan(0.4);
    expect(land[6]).toBeLessThan(0.95);
    expect(land[7]).toBeGreaterThan(0.95);
    expect(rows(['sss', 'sss', '~~~', '~~~'], 1, 2, true)).toEqual(new Array(8).fill(1));
    expect(DAMP.full).toBeLessThan(DAMP.from);
  });

  it('a lone water tile (never under the sheet) keeps a damp hollow in its middle and dry corners', () => {
    const c = fillCorners(grid(['sss', 's~s', 'sss']).tile, 1, 1, new Float32Array(4));
    eachBlock(6, (x, y, px, py, bx, by) => {
      const damp = dampBlock(c, true, x, y, px, py);
      if ((bx === 3 || bx === 4) && (by === 3 || by === 4)) expect(damp).toBe(true);
      if ((bx === 0 || bx === 7) && (by === 0 || by === 7)) expect(damp).toBe(false);
    });
  });
});
