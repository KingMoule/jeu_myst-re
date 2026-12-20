import { describe, expect, it } from 'vitest';
import { T } from '../src/game/world';
import { blockKind, CRUST, edgeAmt, fillAround, iceAmt, KERB, raggedTile, RAGGED, snowAmt, SOFT } from '../src/render/groundedge';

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
    expect(SOFT.has(T.ICE) || SOFT.has(T.LAVA) || SOFT.has(T.WATER) || SOFT.has(T.FLOOR)).toBe(false);
  });
});

describe('ground edges: ragged borders (plan §1)', () => {
  it.todo('a non-soft tile and a soft tile without soft neighbours of another kind always paint their own kind');
  it.todo('grass with sand to the east: blocks 0-5 stay grass; block column 7 turns sand ~RAGGED[0], column 6 ~RAGGED[1]');
  it.todo('never takes a non-soft neighbour (water, paving, wall, lava, ice)');
  it.todo('a corner block between two different soft neighbours takes one of them, both sides about equally often');
  it.todo('is deterministic and depends on the world position (two tiles differ, the same tile repeats)');
});

describe('ground edges: lava crust and kerbstones (plan §2, §4)', () => {
  it.todo('lava inside a pool: no crust (0); other kinds: 0 unless FLOOR by soft ground');
  it.todo('lava with grass to the north: block row 0 crusts ~CRUST[0][0] of the time at CRUST[0][1], row 1 ~CRUST[1][0], rows 2-7 never');
  it.todo('paving with road to the south: block row 7 is all kerb (stone, a joint every KERB.every blocks), rows 0-6 are 0');
  it.todo('paving by a wall or water: no kerb; paving by road on two sides: both rows kerbed');
});

describe('ground edges: snow and ice grain (plan §3)', () => {
  it.todo('snow amounts stay within [driftAmt - grain, glintAmt]; about SNOW.glint of blocks glint; drift patches exist');
  it.todo('ice: a crack (+ICE.crackAmt) on about ICE.crack of tiles, ICE.len blocks long on one diagonal');
});

// keep the imports the todos will use
void [blockKind, CRUST, edgeAmt, iceAmt, KERB, RAGGED, snowAmt, expect];
