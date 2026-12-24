import { describe, expect, it } from 'vitest';
import { BASELINE, layoutNames, MAX_NAMES, nameAt, ROW_H, type DropSpot, type NameRow } from '../src/render/lootnames';

/** A drop whose picture (20 px) is centred at (x, y), its name 32 px above as the renderer puts it. */
const drop = (x: number, y: number, rarity = 1, w = 100, hovered = false): DropSpot => ({ x0: x - 10, y0: y - 10, x1: x + 10, y1: y + 10, nx: x, ny: y - 24, w, rarity, hovered });
const lay = (spots: DropSpot[], width = 1000, height = 640) => {
  const rows: NameRow[] = [];
  return rows.slice(0, layoutNames(spots, spots.length, rows, () => 50, 48, width, height));
};
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const clean = (rows: NameRow[], spots: DropSpot[]) => {
  const boxes = rows.map((r) => ({ x: r.x, y: r.y, w: r.w, h: ROW_H }));
  boxes.forEach((a, i) => {
    boxes.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false));
    spots.forEach((s) => expect(overlap(a, { x: s.x0, y: s.y0, w: s.x1 - s.x0, h: s.y1 - s.y0 })).toBe(false));
  });
};
const heap = (n: number, x = 500, y = 400) => Array.from({ length: n }, (_, i) => drop(x + Math.cos(i * 2.4) * 40, y + Math.sin(i * 2.4) * 25, 1 + (i % 4)));

describe('the names over what lies on the ground', () => {
  it('leaves a lone name where it has always stood', () => {
    const rows = lay([drop(500, 400)]);
    expect(rows).toEqual([{ spot: 0, more: 0, x: 500 - 53, y: 400 - 24 - BASELINE, w: 106 }]);
    expect(lay([drop(500, 400, 1, 0)])).toEqual([]);
  });
  it('stacks a heap in one column over it, best first, five names and the count of the rest', () => {
    const spots = heap(12), rows = lay(spots);
    expect(rows.length).toBe(MAX_NAMES + 1);
    expect(rows[MAX_NAMES]).toMatchObject({ spot: -1, more: 7 });
    expect(new Set(rows.map((r) => r.x)).size).toBe(1);
    const ranks = rows.slice(0, MAX_NAMES).map((r) => spots[r.spot].rarity);
    expect(ranks).toEqual([...ranks].sort((a, b) => b - a));
    expect(rows.map((r) => r.y)).toEqual(rows.map((r) => r.y).sort((a, b) => a - b));
    clean(rows, spots);
  });
  it('always shows the one under the pointer, and finds a name where it is painted', () => {
    const spots = heap(12);
    spots[4].hovered = true; // a common one, far down the list
    spots[4].rarity = 1;
    const rows = lay(spots);
    const at = rows.find((r) => r.spot === 4)!;
    expect(at).toBeDefined();
    expect(nameAt(rows, rows.length, at.x + at.w / 2, at.y + 3)).toBe(4);
    expect(nameAt(rows, rows.length, 5, 5)).toBe(-1);
    clean(rows, spots);
  });
  it('keeps two heaps, and two long names side by side, off each other', () => {
    const two = [...heap(6, 450, 400), ...heap(6, 640, 390)];
    clean(lay(two), two);
    const pair = [drop(400, 300, 2, 220), drop(520, 300, 1, 220)];
    const rows = lay(pair);
    expect(rows.map((r) => r.spot)).toEqual([0, 1]);
    clean(rows, pair);
  });
  it('goes beside the heap at the top of the screen', () => {
    const spots = heap(8, 500, 50), rows = lay(spots);
    expect(rows.every((r) => r.y >= 0)).toBe(true);
    expect(rows[0].x).toBeGreaterThan(Math.max(...spots.map((s) => s.x1)));
    clean(rows, spots);
  });
});
