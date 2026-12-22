/**
 * The 3D view's ground marks (rings, telegraphs, stair props: Renderer.onGround), painted with 2D canvas calls and laid
 * on the ground. Each mark is measured first (its painter runs once on a context that only notes how far it reaches),
 * then painted in its own small patch of one shared canvas, and drawn as a quad where it lies.
 *
 * Why not one canvas over the whole view, as before: it grows as the camera zooms out, and past a few megabytes the
 * browser took milliseconds of the graphics card's time to repaint and copy it, every frame, for a few small marks.
 */
import * as THREE from 'three';

/** A rectangle of the ground in layer pixels (whole numbers; x0 < x1, y0 < y1). */
export interface MarkRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** Where a mark's patch sits on the canvas. */
export interface Patch extends MarkRect {
  px: number;
  py: number;
}

/** Clear pixels kept around a mark in its patch, so filtering never mixes neighbours. */
export const PATCH_PAD = 4;
/** Canvas sizes go by steps of this many pixels. */
const STEP = 256;
const MAX_SIDE = 4096;
/** Patches drawn at once; more marks than this share one patch over the view. */
export const MAX_PATCHES = 256;
/** Frames with marks after which a canvas larger than they needed shrinks to fit. */
const SHRINK_AFTER = 120;

const step = (n: number) => Math.max(STEP, Math.ceil(n / STEP) * STEP);

/**
 * A stand-in for a 2D context that paints nothing and notes the bounds of what would be painted. Knows the calls ground
 * marks use; any other call throws, and the mark is then taken to cover the whole view (`measureMark`).
 */
export class MeasureCtx {
  x0 = Infinity;
  y0 = Infinity;
  x1 = -Infinity;
  y1 = -Infinity;
  lineWidth = 1;
  globalAlpha = 1;
  globalCompositeOperation = 'source-over';
  fillStyle: unknown = '#000';
  strokeStyle: unknown = '#000';
  lineCap = 'butt';
  lineJoin = 'miter';
  lineDashOffset = 0;
  font = '10px sans-serif';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  // the current path's bounds
  private a = Infinity;
  private b = Infinity;
  private c = -Infinity;
  private d = -Infinity;
  private m = [1, 0, 0, 1, 0, 0];
  private stack: { m: number[]; lineWidth: number; font: string; globalAlpha: number }[] = [];

  private pt(x: number, y: number) {
    const m = this.m;
    const X = m[0] * x + m[2] * y + m[4];
    const Y = m[1] * x + m[3] * y + m[5];
    if (!Number.isFinite(X + Y)) throw new Error('a mark without bounds');
    this.a = Math.min(this.a, X);
    this.b = Math.min(this.b, Y);
    this.c = Math.max(this.c, X);
    this.d = Math.max(this.d, Y);
  }
  private box(x: number, y: number, w: number, h: number) {
    this.pt(x, y);
    this.pt(x + w, y);
    this.pt(x, y + h);
    this.pt(x + w, y + h);
  }
  private paint(pad: number) {
    if (this.a > this.c) return;
    const p = pad * Math.max(Math.hypot(this.m[0], this.m[1]), Math.hypot(this.m[2], this.m[3]));
    this.x0 = Math.min(this.x0, this.a - p);
    this.y0 = Math.min(this.y0, this.b - p);
    this.x1 = Math.max(this.x1, this.c + p);
    this.y1 = Math.max(this.y1, this.d + p);
  }
  /** Something painted at once (not the path): its corners, without touching the path. */
  private now(x: number, y: number, w: number, h: number, pad = 0) {
    const keep = [this.a, this.b, this.c, this.d];
    this.beginPath();
    this.box(x, y, w, h);
    this.paint(pad);
    [this.a, this.b, this.c, this.d] = keep;
  }

  save() {
    this.stack.push({ m: [...this.m], lineWidth: this.lineWidth, font: this.font, globalAlpha: this.globalAlpha });
  }
  restore() {
    const s = this.stack.pop();
    if (s) Object.assign(this, s);
  }
  translate(x: number, y: number) {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x: number, y: number) {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(r: number) {
    this.transform(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0);
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) {
    const m = this.m;
    this.m = [
      m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d,
      m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5],
    ];
  }
  beginPath() {
    this.a = this.b = Infinity;
    this.c = this.d = -Infinity;
  }
  closePath() {}
  /** (what is clipped away only makes the bounds larger than needed) */
  clip() {}
  setLineDash() {}
  moveTo(x: number, y: number) {
    this.pt(x, y);
  }
  lineTo(x: number, y: number) {
    this.pt(x, y);
  }
  quadraticCurveTo(x1: number, y1: number, x: number, y: number) {
    this.pt(x1, y1);
    this.pt(x, y);
  }
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number) {
    this.pt(x1, y1);
    this.pt(x2, y2);
    this.pt(x, y);
  }
  rect(x: number, y: number, w: number, h: number) {
    this.box(x, y, w, h);
  }
  roundRect(x: number, y: number, w: number, h: number) {
    this.box(x, y, w, h);
  }
  arc(x: number, y: number, r: number) {
    this.box(x - r, y - r, r * 2, r * 2);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number) {
    const w = rot ? Math.max(rx, ry) : rx;
    const h = rot ? w : ry;
    this.box(x - w, y - h, w * 2, h * 2);
  }
  fill() {
    this.paint(0);
  }
  stroke() {
    // (a sharp corner's tip reaches past half the line's width)
    this.paint(this.lineWidth * 2);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.now(x, y, w, h);
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    this.now(x, y, w, h, this.lineWidth);
  }
  drawImage(img: { width: number; height: number }, ...n: number[]) {
    if (n.length === 2) this.now(n[0], n[1], img.width, img.height);
    else if (n.length === 4) this.now(n[0], n[1], n[2], n[3]);
    else this.now(n[4], n[5], n[6], n[7]);
  }
  fillText(text: string, x: number, y: number) {
    // wide enough for any font and alignment
    const px = +(/([\d.]+)px/.exec(this.font)?.[1] ?? NaN);
    const w = px * (text.length + 1);
    this.now(x - w, y - px * 1.5, w * 2, px * 3, this.lineWidth);
  }
  strokeText(text: string, x: number, y: number) {
    this.fillText(text, x, y);
  }
  createLinearGradient() {
    return { addColorStop() {} };
  }
  createRadialGradient() {
    return { addColorStop() {} };
  }
}

/** What `paint` covers, in whole pixels with the patch's margin, cut to `view`; null when it paints nothing there. */
export function measureMark(paint: (ctx: CanvasRenderingContext2D) => void, view: MarkRect): MarkRect | null {
  const m = new MeasureCtx();
  try {
    paint(m as unknown as CanvasRenderingContext2D);
  } catch {
    return { ...view }; // a call the measure does not know: the whole view holds it
  }
  const r = {
    x0: Math.max(view.x0, Math.floor(m.x0) - PATCH_PAD),
    y0: Math.max(view.y0, Math.floor(m.y0) - PATCH_PAD),
    x1: Math.min(view.x1, Math.ceil(m.x1) + PATCH_PAD),
    y1: Math.min(view.y1, Math.ceil(m.y1) + PATCH_PAD),
  };
  return r.x0 < r.x1 && r.y0 < r.y1 ? r : null;
}

/** Shelves of `width` pixels holding the rectangles, in place in `out`; the height they take. */
function shelve(rects: readonly MarkRect[], order: readonly number[], width: number, out: Patch[]): number {
  let x = 0;
  let y = 0;
  let h = 0;
  for (const i of order) {
    const r = rects[i];
    const w = r.x1 - r.x0;
    if (x + w > width) ((x = 0), (y += h), (h = 0));
    out[i] = { ...r, px: x, py: y };
    x += w;
    h = Math.max(h, r.y1 - r.y0);
  }
  return y + h;
}

/**
 * A place on one canvas for each rectangle (same order), and the canvas size they need (steps of 256 pixels). When they
 * would take more room than the view itself, or are too many, null: paint one patch over the view instead.
 */
export function packMarks(rects: readonly MarkRect[], view: MarkRect): { w: number; h: number; patches: Patch[] } | null {
  if (rects.length > MAX_PATCHES) return null;
  const order = rects.map((_, i) => i).sort((a, b) => rects[b].y1 - rects[b].y0 - (rects[a].y1 - rects[a].y0));
  let w = step(Math.max(1, ...rects.map((r) => r.x1 - r.x0)));
  const patches: Patch[] = [];
  let h = shelve(rects, order, w, patches);
  while (h > w * 1.5 && w * 2 <= MAX_SIDE) h = shelve(rects, order, (w *= 2), patches);
  h = step(h);
  if (h > MAX_SIDE || (rects.length > 1 && w * h > step(view.x1 - view.x0) * step(view.y1 - view.y0))) return null;
  return { w, h, patches };
}

export class GroundLayer {
  readonly mesh: THREE.Mesh;
  readonly canvas = document.createElement('canvas');
  /** Pixels the canvas holds and patches drawn this frame (0: nothing painted, nothing sent), for the perf overlay. */
  pixels = 0;
  patches = 0;
  private ctx = this.canvas.getContext('2d')!;
  private tex: THREE.CanvasTexture;
  private pos = new THREE.BufferAttribute(new Float32Array(MAX_PATCHES * 12), 3).setUsage(THREE.DynamicDrawUsage);
  private uv = new THREE.BufferAttribute(new Float32Array(MAX_PATCHES * 8), 2).setUsage(THREE.DynamicDrawUsage);
  private usedW = 0;
  private usedH = 0;
  // the largest size needed since the last look, to shrink back after a big mark
  private peakW = 0;
  private peakH = 0;
  private frames = 0;
  /** Layer pixels of the current patch's corner: a mark's points are placed from here. */
  private ox = 0;
  private oy = 0;

  /** `ppt`: layer pixels per tile across, `squash`: its rows are squeezed like the view, so 2D ellipses keep their look. */
  constructor(
    private ppt: number,
    private squash: number,
    onBeforeCompile: THREE.Material['onBeforeCompile'],
  ) {
    this.canvas.width = this.canvas.height = 1;
    this.tex = new THREE.CanvasTexture(this.canvas);
    // uploaded every frame with marks: tagged sRGB, the browser takes a slow conversion path for it, so the texture
    // stays untagged and its shader decodes the colours itself (world3d.ts decodeSrgbMap)
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    mat.onBeforeCompile = onBeforeCompile;
    mat.customProgramCacheKey = () => 'decal-srgb';
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos);
    geo.setAttribute('uv', this.uv);
    const index = new Uint16Array(MAX_PATCHES * 6);
    for (let i = 0; i < MAX_PATCHES; i++) index.set([0, 2, 1, 0, 3, 2].map((k) => k + i * 4), i * 6);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }

  /** The canvas point of a world point, inside the patch being painted. */
  point(wx: number, wy: number): [number, number] {
    return [wx * this.ppt - this.ox, wy * this.ppt * this.squash - this.oy];
  }

  /**
   * This frame's marks, in order (`paint(mark, ctx)` paints one, its points placed with `point`), over the view's tile
   * rectangle. A mark is painted twice, once to measure it: painters only paint.
   */
  draw<M>(marks: readonly M[], paint: (mark: M, ctx: CanvasRenderingContext2D) => void, x0: number, y0: number, x1: number, y1: number) {
    this.mesh.visible = false;
    this.pixels = this.patches = 0;
    if (!marks.length) return;
    const sq = this.ppt * this.squash;
    const view = { x0: Math.floor(x0 * this.ppt), y0: Math.floor(y0 * sq), x1: Math.ceil(x1 * this.ppt), y1: Math.ceil(y1 * sq) };
    view.x1 = Math.min(view.x1, view.x0 + MAX_SIDE);
    view.y1 = Math.min(view.y1, view.y0 + MAX_SIDE);
    this.ox = this.oy = 0;
    const seen: M[] = [];
    const rects: MarkRect[] = [];
    for (const m of marks) {
      const r = measureMark((c) => paint(m, c), view);
      if (r) (seen.push(m), rects.push(r));
    }
    if (!seen.length) return;
    const pack = packMarks(rects, view);
    const list = pack ? pack.patches : [{ ...view, px: 0, py: 0 }];
    this.fit(pack ? pack.w : step(view.x1 - view.x0), pack ? pack.h : step(view.y1 - view.y0));
    const c = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    list.forEach((p, i) => {
      this.ox = p.x0 - p.px;
      this.oy = p.y0 - p.py;
      c.save();
      c.beginPath();
      c.rect(p.px, p.py, p.x1 - p.x0, p.y1 - p.y0);
      c.clip();
      if (pack) paint(seen[i], c);
      else for (const m of seen) (c.save(), paint(m, c), c.restore());
      c.restore();
      const [l, r, t, b] = [p.x0 / this.ppt, p.x1 / this.ppt, p.y0 / sq, p.y1 / sq];
      (this.pos.array as Float32Array).set([l, 0.03, t, r, 0.03, t, r, 0.03, b, l, 0.03, b], i * 12);
      const [u0, u1] = [p.px / W, (p.px + p.x1 - p.x0) / W];
      const [v0, v1] = [1 - p.py / H, 1 - (p.py + p.y1 - p.y0) / H];
      (this.uv.array as Float32Array).set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8);
    });
    this.mesh.geometry.setDrawRange(0, list.length * 6);
    this.pos.needsUpdate = this.uv.needsUpdate = this.tex.needsUpdate = true;
    this.mesh.visible = true;
    this.pixels = W * H;
    this.patches = list.length;
  }

  /** A clean canvas of at least w x h: grown at once, shrunk when a long run of frames needed less. */
  private fit(w: number, h: number) {
    const cv = this.canvas;
    this.peakW = Math.max(this.peakW, w);
    this.peakH = Math.max(this.peakH, h);
    const late = ++this.frames >= SHRINK_AFTER;
    const W = late ? this.peakW : Math.max(cv.width, w);
    const H = late ? this.peakH : Math.max(cv.height, h);
    if (late) this.frames = this.peakW = this.peakH = 0;
    if (cv.width !== W || cv.height !== H) {
      cv.width = W; // (also clears it)
      cv.height = H;
      this.tex.dispose(); // its storage is made again at the new size
    } else this.ctx.clearRect(0, 0, this.usedW, this.usedH);
    this.usedW = w;
    this.usedH = h;
  }
}
