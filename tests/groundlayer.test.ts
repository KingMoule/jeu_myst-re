import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroundLayer, measureMark, packMarks, PATCH_PAD, type MarkRect } from '../src/render/three/groundlayer';

const VIEW: MarkRect = { x0: 0, y0: 0, x1: 2800, y1: 1230 };
type Ctx = CanvasRenderingContext2D;
const ring = (x: number, y: number, r: number) => (c: Ctx) => {
  c.lineWidth = 2;
  c.beginPath();
  c.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2);
  c.stroke();
};
const overlap = (a: MarkRect, b: MarkRect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

describe('measuring a ground mark', () => {
  it('finds a ring with its line and margin, in whole pixels', () => {
    const r = measureMark(ring(500.3, 400.7, 20), VIEW)!;
    expect(r.x0).toBeLessThanOrEqual(480.3 - 1 - PATCH_PAD + 1);
    expect(r.x1).toBeGreaterThanOrEqual(520.3 + 1 + PATCH_PAD - 1);
    expect(r.y0).toBeLessThanOrEqual(390.7 - 1);
    expect(r.y1).toBeGreaterThanOrEqual(410.7 + 1);
    expect(r.x1 - r.x0).toBeLessThan(64);
    for (const v of Object.values(r)) expect(Number.isInteger(v)).toBe(true);
  });

  it('follows moves, turns and scales, and forgets them on restore', () => {
    const r = measureMark((c) => {
      c.save();
      c.translate(1000, 600);
      c.rotate(Math.PI / 2);
      c.scale(2, 2);
      c.fillRect(0, 0, 50, 10); // turned: 20 wide to the left, 100 down
      c.restore();
      c.fillRect(990, 590, 5, 5);
    }, VIEW)!;
    expect([r.x0, r.x1, r.y0, r.y1].map((v) => Math.round(v / 10) * 10)).toEqual([980, 1000, 590, 700]);
  });

  it('a mark out of view paints nothing; one half out is cut at the edge', () => {
    expect(measureMark(ring(-500, 100, 20), VIEW)).toBeNull();
    expect(measureMark(() => {}, VIEW)).toBeNull();
    expect(measureMark(ring(0, 100, 20), VIEW)!.x0).toBe(0);
  });

  it('a call it does not know, or a mark without bounds, takes the whole view', () => {
    expect(measureMark((c) => c.isPointInPath(1, 1), VIEW)).toEqual(VIEW);
    expect(measureMark(ring(NaN, 1, 5), VIEW)).toEqual(VIEW);
  });
});

describe('packing the patches', () => {
  it('never overlaps two patches and keeps them on the canvas', () => {
    const rects: MarkRect[] = [];
    for (let i = 0; i < 60; i++) rects.push({ x0: i * 7, y0: i * 3, x1: i * 7 + 20 + ((i * 37) % 130), y1: i * 3 + 12 + ((i * 53) % 90) });
    const p = packMarks(rects, VIEW)!;
    const at = p.patches.map((q) => ({ x0: q.px, y0: q.py, x1: q.px + q.x1 - q.x0, y1: q.py + q.y1 - q.y0 }));
    at.forEach((a, i) => {
      expect(p.patches[i].x0).toBe(rects[i].x0); // same order as the marks: later ones are drawn over earlier ones
      expect(a.x1).toBeLessThanOrEqual(p.w);
      expect(a.y1).toBeLessThanOrEqual(p.h);
      for (let j = 0; j < i; j++) expect(overlap(a, at[j])).toBe(false);
    });
  });

  it('two rings at opposite corners of the widest view stay a small canvas', () => {
    const p = packMarks([measureMark(ring(40, 40, 30), VIEW)!, measureMark(ring(2700, 1180, 30), VIEW)!], VIEW)!;
    expect(p.w * p.h).toBeLessThanOrEqual(256 * 256);
  });

  it('marks bigger than the view together fall back to one patch over it', () => {
    expect(packMarks([VIEW, VIEW], VIEW)).toBeNull();
    expect(packMarks([VIEW], VIEW)).not.toBeNull();
  });
});

describe('what a frame paints and sends', () => {
  let paints = 0;
  beforeEach(() => {
    paints = 0;
    const ctx = new Proxy({}, { get: (_, k) => (k === 'stroke' ? () => paints++ : () => {}), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
  });
  afterEach(() => vi.unstubAllGlobals());

  const layer = () => new GroundLayer(22, 0.766, () => {});
  const texture = (g: GroundLayer) => (g.mesh.material as unknown as { map: { version: number } }).map;
  const mark = (x: number, y: number) => ({ x, y });
  const paint = (g: GroundLayer) => (m: { x: number; y: number }, c: Ctx) => {
    const [x, y] = g.point(m.x, m.y);
    ring(x, y, 10)(c);
  };

  it('no marks: nothing painted, nothing sent, nothing drawn', () => {
    const g = layer();
    const v = texture(g).version;
    for (let i = 0; i < 100; i++) g.draw([], paint(g), 0, 0, 127, 73);
    expect([paints, texture(g).version - v, g.mesh.visible, g.pixels]).toEqual([0, 0, false, 0]);
  });

  it('a few marks across the farthest zoom: one small upload, whatever the size of the view', () => {
    const g = layer();
    const v = texture(g).version;
    const marks = [mark(5, 5), mark(120, 70), mark(60, 30)];
    for (let i = 0; i < 10; i++) g.draw(marks, paint(g), 0, 0, 127, 73);
    expect(paints).toBe(30);
    expect(texture(g).version - v).toBe(10);
    expect(g.patches).toBe(3);
    expect(g.pixels).toBeLessThanOrEqual(256 * 256); // the canvas over the view was 2794 x 1231
  });

  it('lays each patch where its mark lies', () => {
    const g = layer();
    g.draw([mark(60, 30)], paint(g), 0, 0, 127, 73);
    const p = (g.mesh.geometry.getAttribute('position').array as Float32Array).slice(0, 12);
    expect((p[0] + p[3]) / 2).toBeCloseTo(60, 1);
    expect((p[2] + p[8]) / 2).toBeCloseTo(30, 1);
  });

  it('the canvas shrinks back some time after a big mark', () => {
    const g = layer();
    g.draw([mark(60, 30)], (_m, c) => c.fillRect(0, 0, 2000, 1000), 0, 0, 127, 73);
    expect(g.pixels).toBeGreaterThan(1e6);
    for (let i = 0; i < 1300; i++) g.draw([mark(60, 30)], paint(g), 0, 0, 127, 73);
    expect(g.pixels).toBeLessThanOrEqual(256 * 256);
  });
});
