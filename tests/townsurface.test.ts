import { describe, expect, it } from 'vitest';
import { lineDistance, paintTownGround, smoothLine, type Surface, type TownGround } from '../src/render/townsurface';

const PX = 256;
const paint = (g: TownGround, tx = 0, ty = 0) => { const d = new Uint8ClampedArray(PX * PX * 4), any = paintTownGround(d, PX, tx, ty, g); return { d, any, at: (x: number, y: number) => [...d.slice((y * PX + x) * 4, (y * PX + x) * 4 + 4)] }; };
const all = (s: Surface | null, streets: TownGround['streets'] = []): TownGround => ({ tile: () => s, streets });

describe("a planned town's ground", () => {
  it('leaves the land alone outside the town', () => {
    const p = paint(all(null));
    expect(p.any).toBe(false);
    expect(p.d.every((v) => v === 0)).toBe(true);
  });
  it('paints a street as wide as the plan says, at any angle', () => {
    for (const width of [2, 3.5, 5]) {
      const line = smoothLine([[-4, 2], [6, 7], [20, 9]]), p = paint(all(null, [{ line, width, surface: 'cobble' }]));
      for (let y = 1; y < PX; y += 6) for (let x = 1; x < PX; x += 6) { const d = lineDistance(line, x / 16, y / 16); if (Math.abs(d - width / 2) > 0.15) expect(p.at(x, y)[3] > 0).toBe(d < width / 2); }
    }
  });
  it('loses a track in the grass bit by bit where nobody follows it further', () => {
    const at = (end: 'round' | 'fade') => { const p = paint(all(null, [{ line: [[8, 1], [8, 13]], width: 3, surface: 'earth', ends: ['round', end] }])); return (y: number) => { let n = 0; for (let j = 0; j < 16; j++) for (let x = 6 * 16; x < 10 * 16; x++) if (p.at(x, y * 16 + j)[3] > 0) n++; return n / (3 * 256); }; };
    const whole = at('round'), lost = at('fade'), row = [5, 9, 11, 12].map(lost); // (whole tiles: the noise in it is a few tiles wide)
    expect(lost(5)).toBeCloseTo(whole(5), 5);
    for (let i = 1; i < row.length; i++) expect(row[i]).toBeLessThan(row[i - 1]);
    expect(row[3]).toBeLessThan(0.25);
    expect(lost(13)).toBe(0);
  });
  it('joins across chunk lines', () => {
    const g: TownGround = { tile: (x, y) => (y > 8 ? 'yard' : x > 20 ? 'gravel' : 'grass'), streets: [{ line: smoothLine([[0, 4], [16, 6], [32, 3]]), width: 3, surface: 'cobble' }], built: (x, y) => y > 9 && y < 13 && x % 7 < 4 };
    const a = paint(g), b = paint(g, 8, 0);
    for (let y = 0; y < PX; y += 5) for (let x = 0; x < PX / 2; x += 5) expect(b.at(x, y)).toEqual(a.at(x + PX / 2, y));
  });
  it('edges paving with one thin dark line, never a pale rim', () => {
    const p = paint({ tile: (x) => (x < 8 ? 'sett' : 'yard'), streets: [] }), inner = 138;
    let lined = 0;
    for (let y = 0; y < PX; y += 2) {
      const row = Array.from({ length: 20 }, (_, i) => p.at(108 + i * 2, y)[1]);
      // one block of kerb where the paving ends, and paving right up to it
      if (row.slice(8, 12).some((v) => v < inner * 0.68)) lined++;
      expect(Math.max(...row.slice(0, 8))).toBeLessThan(inner * 1.12);
    }
    expect(lined).toBeGreaterThan((PX / 2) * 0.9);
  });
  it('keeps cobble calm: its tones stay close', () => {
    const p = paint(all('cobble')), v: number[] = [];
    for (let i = 0; i < p.d.length; i += 4) v.push(p.d[i]);
    const mean = v.reduce((a, b) => a + b, 0) / v.length, dev = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
    expect(dev / mean).toBeLessThan(0.12);
  });
});
