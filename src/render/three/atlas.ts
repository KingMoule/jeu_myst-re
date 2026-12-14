/**
 * A texture atlas for the house fronts. Each house wears its own facade (its 2D wall band: door, windows, awning),
 * which kept every front in a draw call of its own; packed into one texture, the fronts merge like the rest of the
 * town (townmerge.ts).
 *
 * Every cell sits in a frame of its own edge pixels, repeated outwards, and starts on a grid of that frame's width:
 * filtering (linear, mipmaps, anisotropy) near a cell's edge then reads what clamping read on its own texture, and
 * never a neighbour, down to mip level 3 (8 texels per screen pixel), far beyond the view's zoom range.
 */

/** Texels of repeated edge around each cell, and the grid cells start on. */
export const ATLAS_PAD = 16;

export interface Cell {
  /** Top-left texel of the cell in the atlas (canvas rows: y down), and its size. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Packing {
  width: number;
  height: number;
  /** One per size given, in the same order. */
  cells: Cell[];
}

const up = (n: number, k: number) => Math.ceil(n / k) * k;

/**
 * Shelf packing: tallest first, in rows across a width that is a power of two (at least the widest cell, at most
 * `maxWidth` unless a cell needs more). Cells, with their frame, never overlap.
 */
export function packAtlas(sizes: { w: number; h: number }[], pad = ATLAS_PAD, maxWidth = 2048): Packing {
  const box = sizes.map((s) => ({ w: up(Math.max(1, s.w) + 2 * pad, pad), h: up(Math.max(1, s.h) + 2 * pad, pad) }));
  const widest = Math.max(pad, ...box.map((b) => b.w));
  const area = box.reduce((a, b) => a + b.w * b.h, 0);
  let width = 1;
  while (width < Math.max(widest, Math.min(maxWidth, Math.sqrt(area)))) width *= 2;
  const order = sizes.map((_, i) => i).sort((a, b) => box[b].h - box[a].h || box[b].w - box[a].w);
  const cells: Cell[] = new Array(sizes.length);
  let x = 0;
  let y = 0;
  let row = 0;
  for (const i of order) {
    if (x + box[i].w > width) {
      y += row;
      x = 0;
      row = 0;
    }
    cells[i] = { x: x + pad, y: y + pad, w: sizes[i].w, h: sizes[i].h };
    x += box[i].w;
    row = Math.max(row, box[i].h);
  }
  return { width, height: Math.max(pad, up(y + row, pad)), cells };
}

/**
 * Where a cell's own texture coordinate (u right, v up: three.js with flipY) lands in the atlas.
 */
export function cellUV(c: Cell, width: number, height: number, u: number, v: number): [number, number] {
  return [(c.x + u * c.w) / width, 1 - (c.y + (1 - v) * c.h) / height];
}

/** Paint the images in their cells, each framed by its edge pixels repeated outwards. */
export function paintAtlas(images: HTMLCanvasElement[], p: Packing, pad = ATLAS_PAD): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = p.width;
  c.height = p.height;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  images.forEach((img, i) => {
    const { x: cx, y: cy, w, h } = p.cells[i];
    x.drawImage(img, cx, cy);
    // edges, then corners: one source pixel row or column stretched over the frame
    x.drawImage(img, 0, 0, 1, h, cx - pad, cy, pad, h);
    x.drawImage(img, w - 1, 0, 1, h, cx + w, cy, pad, h);
    x.drawImage(img, 0, 0, w, 1, cx, cy - pad, w, pad);
    x.drawImage(img, 0, h - 1, w, 1, cx, cy + h, w, pad);
    x.drawImage(img, 0, 0, 1, 1, cx - pad, cy - pad, pad, pad);
    x.drawImage(img, w - 1, 0, 1, 1, cx + w, cy - pad, pad, pad);
    x.drawImage(img, 0, h - 1, 1, 1, cx - pad, cy + h, pad, pad);
    x.drawImage(img, w - 1, h - 1, 1, 1, cx + w, cy + h, pad, pad);
  });
  return c;
}
