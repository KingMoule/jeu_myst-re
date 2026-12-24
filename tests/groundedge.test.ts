import { describe, expect, it } from 'vitest';
import { hash2 } from '../src/core/rng';
import { T } from '../src/game/world';
import { groundId, GroundPaint, stoneId } from '../src/render/groundpaint';
import { CRUST, DAMP, dampBlock, edgeAmt, fillAround, fillCorners, ICE, iceAmt, KERB, overWater, SNOW, snowAmt, SOFT } from '../src/render/groundedge';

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
    expect(SOFT.has(T.LAVA) || SOFT.has(T.WATER) || SOFT.has(T.FLOOR)).toBe(false);
  });
});

/** Run `f(x, y, px, py)` over `size` x `size` tiles and their 64 blocks. */
function eachBlock(size: number, f: (x: number, y: number, px: number, py: number, bx: number, by: number) => void): void {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) f(x, y, bx * 2, by * 2, bx, by);
}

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

  it('the bank in a water tile stands out of the water down to the waterline, damp or not', () => {
    const over = (map: string[]) => {
      const c = fillCorners(grid(map).tile, 1, 1, new Float32Array(4));
      return Array.from({ length: 8 }, (_, by) => Array.from({ length: 8 }, (_, bx) => overWater(c, bx * 2, by * 2)).filter(Boolean).length);
    };
    const bank = over(['sss', '~~~', '~~~']);
    expect(bank[0]).toBe(8);
    expect(bank[7]).toBe(0);
    for (let i = 1; i < 8; i++) expect(bank[i]).toBeLessThanOrEqual(bank[i - 1]);
    expect(over(['~~~', '~~~', '~~~'])).toEqual(new Array(8).fill(0));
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

describe('ground paint: borders and mountains, chunk by chunk (docs/design/look3.md)', () => {
  // a made-up land: patches of three grounds, a road, a lake and a mountain across the chunk edges at x = 16 and y = 16
  const kindAt = (x: number, y: number): number => {
    if (x >= 11 && x <= 20 && y >= 12 && y <= 21 && !(x > 18 && y < 14)) return T.WALL;
    if (y === 6) return T.ROAD;
    if (x > 24 && y > 24) return T.WATER;
    const n = hash2(x >> 2, y >> 2, 5);
    return n < 0.4 ? T.GRASS : n < 0.7 ? T.SAND : T.SWAMP;
  };
  const source = {
    ground: (x: number, y: number) => (SOFT.has(kindAt(x, y)) ? groundId(kindAt(x, y), 0x102030 + kindAt(x, y)) : -1),
    rock: (x: number, y: number) => kindAt(x, y) === T.WALL,
    stone: (x: number, y: number) => stoneId(0x6a625c, x < 16 ? 'snow' : 'woods'),
  };
  /** Every block of a tile as `p` paints it. */
  const tileOf = (p: GroundPaint, x: number, y: number): string => {
    if (!p.tile(x, y)) return 'plain';
    const out: string[] = [];
    for (let py = 0; py < 16; py += 2) for (let px = 0; px < 16; px += 2) { const a = p.block(px, py); out.push(`${p.kind}:${p.rgb}:${a}`); }
    return out.join();
  };

  it('two chunks painted apart agree with one painted whole, in both views', () => {
    for (const flat of [false, true]) {
      const whole = new GroundPaint(source, 0, 0, 32, flat);
      for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const part = new GroundPaint(source, cx * 16, cy * 16, 16, flat);
        for (let y = cy * 16; y < cy * 16 + 16; y++) for (let x = cx * 16; x < cx * 16 + 16; x++) expect(tileOf(part, x, y), `${x},${y}`).toBe(tileOf(whole, x, y));
      }
    }
  });

  it('water, walls and paving never spread, and keep their own ground', () => {
    const p = new GroundPaint(source, 16, 16, 16, true);
    expect(p.tile(28, 28)).toBe(false);
    for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) {
      if (!p.tile(x, y)) continue;
      for (let py = 0; py < 16; py += 2) for (let px = 0; px < 16; px += 2) {
        p.block(px, py);
        expect(SOFT.has(p.kind) || (kindAt(x, y) === T.WALL && p.kind === T.WALL)).toBe(true);
      }
    }
  });

  it('where a border runs through a tile, the frost lies on its grass blocks and no others', () => {
    // a road between two meadows, and a tile of plain grass at the side
    const kind = (x: number) => (x > 3 && x < 6 ? T.ROAD : T.GRASS);
    const p = new GroundPaint({ ground: (x) => groundId(kind(x), 1), rock: () => false, stone: () => 0 }, 0, 0, 16, false);
    let grass = 0, road = 0;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const mix = p.tile(x, y), blocks: boolean[] = [];
      if (mix) for (let py = 0; py < 16; py += 2) for (let px = 0; px < 16; px += 2) (p.block(px, py), blocks.push(p.kind === T.GRASS));
      const r = p.rimes.get(y * 16 + x);
      expect(!!r, `${x},${y}`).toBe(mix);
      // read as the ground's shader reads it
      blocks.forEach((on, i) => { const cy = i >> 3; expect(((r![1 + (cy >> 1)] >> ((cy & 1) * 8 + (i & 7))) & 1) === 1).toBe(on); on ? grass++ : road++; });
    }
    expect(Math.min(grass, road)).toBeGreaterThan(200);
  });

  it('a cut corner of the mountain wears the ground beside it; without soft ground there, no corner goes', () => {
    const p = new GroundPaint(source, 0, 0, 16, false);
    expect(p.crags.cut(11, 12, [0, 0, 0, 0])).toEqual([1, 0, 0, 0]);
    p.tile(11, 12);
    p.block(0, 0);
    expect(SOFT.has(p.kind)).toBe(true);
    p.block(14, 14);
    expect(p.kind).toBe(T.WALL);
    const bare = new GroundPaint({ ...source, ground: () => -1 }, 0, 0, 16, false);
    expect(bare.crags.cut(11, 12, [0, 0, 0, 0])).toEqual([0, 0, 0, 0]);
  });
});
