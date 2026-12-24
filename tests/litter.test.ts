import { describe, expect, it } from 'vitest';
import { T } from '../src/game/world';
import { LANDS, litterAt, paintLitter, STAMPS } from '../src/render/litter';
import { LOOK_NAMES, type LookName } from '../src/render/realmlooks';

const lands = Object.keys(LANDS) as LookName[];
const KEPT = [T.GRASS, T.DARKGRASS, T.SWAMP, T.ASH, T.SNOW, T.SAND];
const BARE = [T.ROAD, T.WATER, T.DEEP, T.FLOOR, T.WALL, T.BRIDGE, T.ICE, T.LAVA];

describe('litter', () => {
  it('every dry land has some', () => {
    expect([...lands].sort()).toEqual(LOOK_NAMES.filter((l) => !['sea', 'lake', 'river'].includes(l)).sort());
    for (const look of lands) for (const [stamp, weight] of LANDS[look]!.lies) expect(STAMPS[stamp] && weight > 0, `${look}: ${stamp}`).toBeTruthy();
  });

  it('every stamp is at most 12 x 10, its rows of one width, in its palette only', () => {
    for (const [name, { rows, pal }] of Object.entries(STAMPS)) {
      expect(rows.length, name).toBeLessThanOrEqual(10);
      expect(rows[0].length, name).toBeLessThanOrEqual(12);
      for (const row of rows) {
        expect(row.length, name).toBe(rows[0].length);
        for (const c of row) if (c !== '.') expect(pal[c], `${name}: ${c}`).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
      }
    }
  });

  it('same tile, same answer', () => {
    for (const look of lands) for (let i = 0; i < 200; i++) expect(litterAt(look, KEPT[0], i, i * 7)).toEqual(litterAt(look, KEPT[0], i, i * 7));
  });

  it('lies on about its land\'s share of tiles, and stays inside its tile', () => {
    for (const look of lands) {
      let n = 0;
      for (let i = 0; i < 4000; i++) {
        const l = litterAt(look, T.GRASS, i % 80, (i / 80) | 0);
        if (!l) continue;
        n++;
        const { rows } = STAMPS[l.stamp];
        expect(l.dx >= 0 && l.dy >= 0 && l.dx + rows[0].length <= 16 && l.dy + rows.length <= 16, `${look}: ${l.stamp} at ${l.dx},${l.dy}`).toBe(true);
      }
      expect(Math.abs(n / 4000 - LANDS[look]!.share), look).toBeLessThan(0.03);
    }
  });

  it('nothing on roads, floors, walls, water, ice or lava', () => {
    for (const look of lands) for (const t of BARE) for (let i = 0; i < 100; i++) expect(litterAt(look, t, i, 3)).toBeNull();
  });

  it('paints only the tiles it was given', () => {
    for (const look of lands) {
      let dots = 0;
      paintLitter({ fillStyle: '', fillRect: (x, y) => { dots++; expect(x >= 0 && x < 128 && y >= 0 && y < 128, look).toBe(true); } }, 40, 24, 8, () => T.GRASS, () => look);
      expect(dots, look).toBeGreaterThan(0);
    }
  });
});
