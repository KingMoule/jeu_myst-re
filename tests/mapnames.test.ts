import { describe, expect, it } from 'vitest';
import { layNames, type MapName } from '../src/render/mapnames';

const W = 600, H = 600, h = 20;
const at = (text: string, x: number, y: number, w = 90): MapName => ({ text, x, y, gap: 6, w });
const apart = (l: ReturnType<typeof layNames>) =>
  l.every((a, i) => l.every((b, j) => i === j || a.x + a.n.w <= b.x || b.x + b.n.w <= a.x || a.y + h <= b.y || b.y + h <= a.y));

describe('the names on the map', () => {
  it('leaves a name alone over its mark', () => {
    expect(layNames([at('Alone', 300, 300)], 0, 0, W, H, h)).toMatchObject([{ x: 255, y: 274 }]);
  });
  it('gives the spot to the name nearest to the player, and moves the farther one', () => {
    const l = layNames([at('Far', 300, 306), at('Near', 300, 300)], 300, 200, W, H, h);
    expect(l.map((o) => o.n.text)).toEqual(['Near', 'Far']);
    expect(l[0]).toMatchObject({ x: 255, y: 274 });
    expect(apart(l)).toBe(true);
  });
  it('never writes one name on another: with no room left, the farthest are not written', () => {
    const crowd = Array.from({ length: 30 }, (_, i) => at(`n${i}`, 300 + (i % 6) * 5, 300 + Math.floor(i / 6) * 5));
    const l = layNames(crowd, 300, 300, W, H, h);
    expect(l[0].n.text).toBe('n0');
    expect(l.length).toBeGreaterThan(1);
    expect(l.length).toBeLessThan(30);
    expect(apart(l)).toBe(true);
  });
  it('lays your goal before nearer names, so a crowd never hides it', () => {
    const crowd = Array.from({ length: 60 }, (_, i) => at(`n${i}`, 540, 240 + i * 2));
    const goal = at('Goal', W - 4, 300), names = (l: MapName[]) => layNames(l, 300, 300, W, H, h).map((o) => o.n.text);
    expect(names([...crowd, goal])).not.toContain('Goal');
    expect(names([...crowd, { ...goal, first: true }])[0]).toBe('Goal');
  });
  it('never hides your own mark under another name', () => {
    const you = { ...at('You', 300, 300, 40), gap: 12, first: true };
    const l = layNames([you, { ...at('Goal', 310, 330, 130), gap: 22, first: true }, at('Town', 300, 310)], 300, 300, W, H, h);
    expect(l).toHaveLength(3);
    for (const o of l.slice(1)) expect(o.x < 306 && o.x + o.n.w > 294 && o.y < 306 && o.y + h > 294).toBe(false);
  });
  it('keeps every name inside the sheet', () => {
    for (const o of layNames([at('a', 0, 0), at('b', W, H), at('c', W, 0), at('d', 0, H)], 300, 300, W, H, h)) {
      expect(o.x).toBeGreaterThanOrEqual(4);
      expect(o.x + o.n.w).toBeLessThanOrEqual(W - 4);
      expect(o.y).toBeGreaterThanOrEqual(4);
      expect(o.y + h).toBeLessThanOrEqual(H - 4);
    }
  });
});
