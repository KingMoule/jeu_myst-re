// The look bench's measures (scripts/lib/look/measure.ts, docs/LOOKBENCH.md) on pictures anyone can judge at a glance.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { changed, coloursOf, flatShare, likeness, maskOf, moodOf, readability, signOf, strayShare, toLab, type Pic } from '../scripts/lib/look/measure';

type RGB = [number, number, number];
const paint = (w: number, h: number, at: (x: number, y: number) => RGB): Pic => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...at(x, y), 255], (y * w + x) * 4);
  return { w, h, data };
};
const GRASS: RGB = [52, 98, 48];
const ground = paint(64, 64, () => GRASS);
/** A figure of one colour, `shape` saying where it is. */
const on = (c: RGB, shape: (x: number, y: number) => boolean) => paint(64, 64, (x, y) => (shape(x, y) ? c : GRASS));
const box = (x: number, y: number) => x >= 16 && x < 48 && y >= 24 && y < 56;
const tall = (x: number, y: number) => x >= 28 && x < 36 && y >= 8 && y < 56;

describe('look bench measures', () => {
  it('tells a veil of one colour from warm light beside cool shade', () => {
    const veil = moodOf(toLab(paint(8, 8, () => [120, 80, 50])));
    const both = moodOf(toLab(paint(8, 8, (x) => (x < 4 ? [170, 120, 70] : [60, 70, 110]))));
    expect(veil.warm).toBeGreaterThan(3);
    expect(veil.hues).toBeLessThan(0.1);
    expect(both.hues).toBeGreaterThan(3);
  });

  it('lightness runs from black to white, greys have no colour', () => {
    const lab = toLab(paint(3, 1, (x) => [[0, 0, 0], [255, 255, 255], [128, 128, 128]][x] as RGB));
    expect(lab[0]).toBeCloseTo(0, 1);
    expect(lab[3]).toBeCloseTo(100, 0);
    expect(Math.hypot(lab[7], lab[8])).toBeLessThan(0.5);
  });
  it('the mask is the figure, without specks', () => {
    const p = on([200, 60, 40], (x, y) => box(x, y) || (x === 2 && y === 2));
    const m = maskOf(p, ground);
    expect(m.reduce((s, v) => s + v, 0)).toBe(32 * 32);
    expect(m[2 * 64 + 2]).toBe(0);
  });
  it('a red figure on grass is read, a green one melts', () => {
    const red = on([200, 60, 40], box), green = on([60, 106, 54], box), mask = maskOf(red, ground);
    const a = readability(red, mask), b = readability(green, mask);
    expect(a.edge).toBeGreaterThan(20);
    expect(a.lost).toBe(0);
    expect(b.edge).toBeLessThan(9);
    expect(b.lost).toBe(1);
  });
  it('one side lost is told as a part', () => {
    const half = paint(64, 64, (x, y) => (box(x, y) ? (x < 32 ? [230, 220, 200] : [54, 100, 50]) : GRASS));
    const r = readability(half, maskOf(on([200, 60, 40], box), ground));
    expect(r.lost).toBeGreaterThan(0.3);
    expect(r.lost).toBeLessThan(0.7);
  });
  it('a plain wall is flat, a boarded one is not', () => {
    expect(flatShare(ground, null)).toBe(1);
    expect(flatShare(paint(64, 64, (_, y) => (y % 6 ? [120, 80, 50] : [70, 45, 28])), null)).toBe(0);
  });
  it('one shape in two colours, and two shapes', () => {
    const sign = (c: RGB, s: typeof box) => {
      const p = on(c, s);
      return signOf(p, maskOf(p, ground))!;
    };
    const same = likeness(sign([200, 60, 40], box), sign([60, 90, 220], box)), other = likeness(sign([200, 60, 40], box), sign([200, 60, 40], tall));
    expect(same.shape).toBeCloseTo(1, 2);
    expect(same.colour).toBeGreaterThan(20);
    expect(other.shape).toBeLessThan(0.5);
  });
  it('a colour nobody else wears stands out, a lighter one of theirs does not', () => {
    const cols = (c: RGB) => coloursOf(toLab(on(c, box)), maskOf(on([255, 255, 255], box), ground));
    const browns = [cols([110, 70, 40]), cols([90, 60, 36])];
    expect(strayShare(cols([122, 79, 46]), browns)).toBe(0);
    expect(strayShare(cols([220, 40, 200]), browns)).toBe(1);
  });
  it('two runs of one picture are the same, a repaint is not', () => {
    expect(changed(ground, ground)).toBe(0);
    expect(changed(ground, on([200, 60, 40], box))).toBeCloseTo((32 * 32) / (64 * 64), 3);
  });
  it('nothing the players get reaches for the bench', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
    for (const f of [...files('src'), 'index.html']) if (/\.(ts|html)$/.test(f)) expect(/lib\/look|lookbench/.test(readFileSync(f, 'utf8')), f).toBe(false);
  });
});
