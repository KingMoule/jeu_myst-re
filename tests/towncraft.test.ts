import { expect, it, vi } from 'vitest';
import type { Station } from '../src/game/world';
import { CUTS, lampMoth, paintCrossing, paintMark, paintShop, shopLight, townMark } from '../src/render/towncraft';
import { atlasFronts, buildStation, houseWindows } from '../src/render/three/buildings3d';
import { MergedTown } from '../src/render/three/townmerge';
import { LAMP } from '../src/render/props';

const look = { roof: '#875543', wall: '#bb9966', trim: '#d6aa71' };
const sizes = { market: [6, 4], forge: [5, 4], hearth: [5, 3], workbench: [5, 3], alembic: [4, 2], vendor: [3, 2], vault: [3, 2] };
const shops = Object.entries(sizes).map(([id, [w, h]], i) =>
  ({ id, name: id, x: 10 * i, y: 12, bx: 10 * i, by: 7, w, h } as Station));

it('keeps the seven cuts distinct, pixel aligned, and inside their plate', () => {
  const seen = new Set<string>();
  for (const st of shops) {
    const rows = townMark(st)!;
    expect(rows).toHaveLength(7);
    expect(rows.every(v => Number.isInteger(v) && v >= 0 && v < 128)).toBe(true);
    const pixels = Array(121).fill('');
    paintMark(rows, (x, y, w, h, color) => {
      expect([x, y, w, h].every(Number.isInteger) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 11 && y + h <= 11).toBe(true);
      for (let i = y; i < y + h; i++) pixels.fill(color, i * 11 + x, i * 11 + x + w);
    });
    seen.add(pixels.join());
  }
  expect(seen.size).toBe(shops.length);
  expect(townMark({ ...shops[0], site: 'outpost' })).toBeUndefined();
  expect(townMark({ ...shops[0], id: 'board' })).toBeUndefined();
  expect(townMark({ ...shops[0], w: 2 })).toBeUndefined();
});

it('paints with the same boundaries at chunk edges and preserves the panes', () => {
  for (const st of shops) {
    const w = st.w * 16, h = st.h * 16;
    const panes = houseWindows(st);
    const draw = (ox: number, oy: number) => {
      const pixels = Array((w + 4) * h).fill('');
      const ctx = { fillStyle: '', fillRect(x: number, y: number, a: number, b: number) {
        x = x - ox + 2;
        y -= oy;
        if (x < 0 || y < 0 || a <= 0 || b <= 0 || x + a > w + 4 || y + b > h) throw Error(st.id);
        for (let j = y; j < y + b; j++) pixels.fill(this.fillStyle, j * (w + 4) + x, j * (w + 4) + x + a);
      } };
      paintShop(ctx as unknown as CanvasRenderingContext2D, st, look, ox, oy, Math.floor(h * 0.55), panes, CUTS[st.id]);
      return pixels;
    };
    const pixels = draw(4, 14);
    expect(pixels).toEqual(draw(-16, -32));
    for (const p of panes) {
      const i = (p.y + 1) * (w + 4) + p.x + 2;
      expect(pixels[i]).toBe('#fff2bc');
      expect(pixels[i + 4]).toBe(pixels[i]);
      expect(pixels[i + 2]).not.toBe(pixels[i]);
    }
  }
});

it('staggers ignition without steps, clipping or dependence on traversal order', () => {
  const light = (x: number, k: number) => shopLight(x, 0, k, 4.5);
  for (let x = -16; x <= 16; x++) {
    expect(light(x, 0)).toBe(0);
    expect(light(x, 1)).toBeGreaterThan(0.84);
    let prev = 0;
    for (let i = 0; i <= 100; i++) {
      const v = light(x, i / 100);
      expect(v >= prev && v <= 1 && v - prev < 0.03).toBe(true);
      prev = v;
    }
  }
  expect(light(0, 0.4)).toBeGreaterThan(light(15, 0.4));
  expect(shopLight(5, 0, 1, 0)).not.toBe(shopLight(5, 0, 1, 1));
});

it('bakes the inlay inside the square, with grain and its original canvas alpha intact', () => {
  const fillRect = vi.fn();
  const ctx = { globalAlpha: 0.7, fillRect } as unknown as CanvasRenderingContext2D;
  paintCrossing(ctx, 32, 32);
  expect(ctx.globalAlpha).toBe(0.7);
  expect(fillRect.mock.calls.length).toBeGreaterThan(2500);
  expect(fillRect.mock.calls.length).toBeLessThan(64 * 64);
  expect(fillRect.mock.calls.every(([x, y]) => x >= 0 && y >= 0 && x < 64 && y < 64)).toBe(true);
});

it('keeps a centred lantern and bounds its optional night effect', () => {
  expect(LAMP.every(row => row.length === 9 && row[4] !== '.')).toBe(true);
  const fillRect = vi.fn();
  const ctx = { globalAlpha: 0.8, fillRect } as unknown as CanvasRenderingContext2D;
  lampMoth(ctx, 0, 0, 40, 1, 0, 0.45);
  lampMoth(ctx, 0, 0, 19, 1, 0, 1);
  expect(fillRect).not.toHaveBeenCalled();
  for (let i = 0; i < 100; i++) lampMoth(ctx, 0, 0, 40, 1, i / 30, 1);
  expect(fillRect.mock.calls.length).toBeGreaterThan(100);
  expect(fillRect.mock.calls.length).toBeLessThanOrEqual(300);
  expect(fillRect.mock.calls.every(([x, y]) => Math.abs(x) < 22 && Math.abs(y) < 20)).toBe(true);
  expect(ctx.globalAlpha).toBe(0.8);
});

it('batches real shop geometry into five surfaces and puts every part back after fading', () => {
  // Only canvas painting is stubbed. Build the real Three meshes and texture atlas.
  const context = { drawImage() {}, fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  try {
    const groups = shops.map(st => buildStation(st, look, document.createElement('canvas'))!);
    expect(atlasFronts(groups)).toBeTruthy();
    const town = new MergedTown(groups);
    expect(town.meshes).toHaveLength(5);
    const positions = () => town.meshes.map(m => m.geometry.getAttribute('position').array.slice());
    const before = positions();
    expect(before.every(a => a.every(Number.isFinite))).toBe(true);
    town.showGlow(true);
    town.setGlow(0, 0.35);
    town.setOwn(0, true);
    expect(groups[0].children.filter(child => child.visible)).toHaveLength(3);
    town.setOwn(0, false);
    expect(positions()).toEqual(before);
    expect(groups[0].children.every(child => !child.visible)).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
