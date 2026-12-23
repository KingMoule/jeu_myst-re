/**
 * The town kit's one picture. 64 art pixels wide (4 tiles, repeating sideways): first the bands, wall and roof stuff
 * that a face of any length can wear, then the cells, single things (doors, windows, a stack of logs). Bands are painted
 * in greys and take a building's own colour from its vertices; cells have their own colours. A cut-out band or cell has
 * holes (fences, leaves). Painted into a plain pixel buffer, without a canvas: tests and the classic view read it too.
 *
 * A new stuff is one more line in BANDS or CELLS: it costs no draw call and nothing per frame.
 */
import * as THREE from 'three';

/** The sheet's size in art pixels. */
export const SW = 64;
export const SH = 1024;
/** Each art pixel is this many texels wide: edges stay crisp when the camera is near. */
const UP = 4;
/** Every band and cell repeats its edge pixels this far outwards, so that a far view never mixes in its neighbour. */
const PAD = 4;

export interface Cell { x: number; y: number; w: number; h: number }
type Paint = (x: number, y: number, w: number, h: number, c: string) => void;

export const BAND_NAMES = ['plaster', 'plank', 'log', 'rubble', 'brindle', 'ashlar', 'brick', 'shingle', 'slate', 'pantile', 'thatch', 'turf', 'limewash', 'picket', 'wattle', 'crop', 'bloom'] as const;
export type Band = (typeof BAND_NAMES)[number];
export const CELL_NAMES = ['white', 'door', 'doorG', 'doorP', 'door2', 'barn', 'win', 'winR', 'winG', 'winO', 'winBig', 'winArch', 'slit', 'shop', 'mouth', 'vent', 'awnRed', 'awnGrn', 'ivy', 'planter', 'boards', 'logs', 'barrel', 'crate', 'awnOld'] as const;
export type CellName = (typeof CELL_NAMES)[number];

const n2 = (x: number, y: number, s = 0) => {
  let n = Math.imul(x + 101, 374761393) ^ Math.imul(y + 57, 668265263) ^ Math.imul(s + 7, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Grey bands: brightness (0 to 1) at a pixel, y downwards. `up`: y = 0 at the foot (roofs count from the eave). A negative value is a hole. */
const BANDS: Record<Band, { h: number; up?: boolean; at: (x: number, y: number) => number }> = {
  plaster: { h: 32, at: (x, y) => 0.93 + (n2(x >> 1, y >> 1) - 0.5) * 0.07 - (n2(x >> 3, y >> 2, 3) > 0.86 ? 0.07 : 0) - (y > 28 ? (y < 31 ? 0.1 : 0.16) : 0) },
  plank: { h: 32, at: (x, y) => (x % 4 === 3 ? 0.58 : 0.84 + n2(x >> 2, 0, 1) * 0.16 - (n2(x, y >> 2, 2) > 0.85 ? 0.08 : 0)) },
  log: { h: 32, at: (x, y) => [0.98, 0.9, 0.8, 0.5][y & 3] - (n2(x >> 3, y >> 2, 4) > 0.8 ? 0.07 : 0) },
  rubble: { h: 32, at: (x, y) => {
    const r = y >> 2, off = Math.floor(n2(0, r, 5) * 6), i = Math.floor((x + off) / 6);
    return y % 4 === 3 || (x + off) % 6 === 5 ? 0.56 : 0.76 + n2(i % 11, r, 6) * 0.24 + (y % 4 === 0 ? 0.04 : 0);
  } },
  // two stones: pale field stone, and dark squared blocks of an older wall laid in among it
  brindle: { h: 32, at: (x, y) => {
    const R = y >> 2, bx = x + (R % 3) * 3, C = Math.floor((bx % 64) / 8), dark = n2(C, R, 31) > 0.62;
    if (dark) return y % 4 === 3 || bx % 8 === 7 ? 0.52 : 0.64 + (y % 4 === 0 ? 0.05 : 0) + n2(C, R, 32) * 0.1;
    const r = y >> 2, off = Math.floor(n2(0, r, 5) * 6), i = Math.floor((x + off) / 6);
    return y % 4 === 3 || (x + off) % 6 === 5 ? 0.66 : 0.84 + n2(i % 11, r, 6) * 0.16;
  } },
  ashlar: { h: 32, at: (x, y) => {
    const r = Math.floor(y / 6), bx = x + (r & 1) * 4;
    return y % 6 === 5 || bx % 8 === 7 ? 0.66 : 0.88 + n2((bx >> 3) % 8, r, 7) * 0.1 + (y % 6 === 0 ? 0.02 : 0);
  } },
  brick: { h: 32, at: (x, y) => {
    const r = Math.floor(y / 3), bx = x + (r & 1) * 2;
    return y % 3 === 2 || bx % 4 === 3 ? 0.62 : 0.78 + n2((bx >> 2) % 16, r, 8) * 0.22;
  } },
  shingle: { h: 64, up: true, at: (x, y) => {
    const c = y >> 2, off = (c % 2) * 2, i = mod(x - off, 64) >> 2;
    return y % 4 === 0 || mod(x - off, 4) === 3 ? 0.66 : 0.86 + (y % 4) * 0.02 - n2(i, c, 9) * 0.12;
  } },
  slate: { h: 64, up: true, at: (x, y) => {
    const c = Math.floor(y / 5), off = (c % 2) * 4, i = mod(x - off, 64) >> 3;
    return y % 5 === 0 || mod(x - off, 8) === 7 ? 0.62 : 0.8 + n2(i, c, 10) * 0.2;
  } },
  pantile: { h: 64, up: true, at: (x, y) => [0.7, 0.92, 1, 0.86][x & 3] * (y % 6 === 0 ? 0.72 : y % 6 === 1 ? 1 : 0.94) - n2(x >> 2, Math.floor(y / 6), 11) * 0.08 },
  thatch: { h: 64, up: true, at: (x, y) => 0.84 + (n2(x, y >> 2, 13) - 0.5) * 0.26 - ((y + Math.floor(n2(x >> 1, 0, 12) * 3)) % 16 < 2 ? 0.2 : 0) },
  turf: { h: 64, up: true, at: (x, y) => 0.8 + (n2(x >> 1, y >> 1, 14) - 0.5) * 0.3 + (n2(x, y, 15) > 0.93 ? 0.16 : 0) },
  // shingles under many coats of lime: the courses barely show, and here and there it has worn off
  limewash: { h: 32, up: true, at: (x, y) => {
    const c = y >> 3, i = mod(x - (c % 2) * 4, 64) >> 3, worn = n2(i, c, 60) > 0.86;
    return (y % 8 === 0 ? 0.86 : 0.95 + (n2(x >> 1, y >> 1, 61) - 0.5) * 0.05) - (worn ? 0.09 : 0) - (mod(x - (c % 2) * 4, 8) === 7 ? 0.03 : 0);
  } },
  // cut-outs, y = 0 at the ground: a paling fence, a woven hurdle, a row of leaves, the heads of a row of flowers
  picket: { h: 10, up: true, at: (x, y) => {
    const i = x >> 2, top = 8 + (n2(i, 0, 40) > 0.6 ? 1 : 0) - (n2(i, 0, 41) > 0.85 ? 2 : 0);
    if (x % 4 === 3) return y === 2 || y === 6 ? 0.6 : -1;
    return y > top || (y === top && x % 4 !== 1) ? -1 : 0.78 + n2(i, 0, 42) * 0.22 - (y < 2 ? 0.12 : 0);
  } },
  wattle: { h: 10, up: true, at: (x, y) => (x % 8 === 0 ? 0.62 : y > 8 ? -1 : [1, 0.74][((x >> 3) + (y >> 1)) & 1] - (y & 1 ? 0.18 : 0)) },
  crop: { h: 8, up: true, at: (x, y) => {
    const lx = x % 8 - 3.5, top = 5 + Math.floor(n2(x >> 3, 0, 43) * 3) - Math.abs(lx) * 0.8;
    return y > top || Math.abs(lx) > 3 ? -1 : 0.7 + (y / 8) * 0.3 - (n2(x, y, 44) > 0.7 ? 0.2 : 0);
  } },
  bloom: { h: 8, up: true, at: (x, y) => {
    const lx = x % 5, top = 4 + Math.floor(n2(Math.floor(x / 5), 0, 45) * 4);
    return lx > 2 || y > top || y < top - 1 ? -1 : lx === 1 && y === top ? 1 : 0.84;
  } },
};

const INK = '#2e1c18', BEAM = '#5e3a26', SUN = '#a9764a', LEAF = '#4a6b38';
const glass = (p: Paint, x: number, y: number, w: number, h: number) => {
  p(x, y, w, h, '#4c5458');
  p(x, y, w, 1, '#363b3e');
  for (let i = 0; i < w; i += 3) p(x + i, y + 1, 1, 2, '#99a29c');
};
const window = (shut?: string) => (p: Paint, w: number, h: number) => {
  const a = shut ? 4 : 0, in_ = w - 2 * a;
  if (shut) for (const x of [0, w - 4]) {
    p(x, 1, 4, h - 2, shut); p(x, 1, 1, h - 2, INK); p(x + 3, 1, 1, h - 2, INK);
    for (let y = 2; y < h - 2; y += 2) p(x + 1, y, 2, 1, '#00000048');
  }
  p(a, 0, in_, h, INK); p(a, 0, in_, 1, SUN);
  glass(p, a + 1, 1, in_ - 2, h - 3);
  p(a + (in_ >> 1), 1, 1, h - 3, BEAM); p(a + 1, (h >> 1) - 1, in_ - 2, 1, BEAM); p(a, h - 1, in_, 1, '#c8ab84');
};
const door = (wood: string, arched = false) => (p: Paint, w: number, h: number) => {
  p(0, 0, w, h, arched ? '#8b8078' : INK); p(0, 0, w, 1, arched ? '#b5aaa0' : SUN);
  p(2, 2, w - 4, h - 2, INK);
  for (let x = 2; x < w - 2; x += 3) { const y = arched && (x < 4 || x > w - 6) ? 4 : 2; p(x, y, 2, h - 1 - y, wood); }
  p(2, 6, w - 4, 1, '#4b4a50'); p(2, h - 6, w - 4, 1, '#4b4a50');
  p(w - 5, (h >> 1) + 1, 2, 2, '#ffcf68'); p(0, h - 1, w, 1, '#b09a79');
};
const awning = (a: string, b: string) => (p: Paint, w: number, h: number) => {
  for (let x = 0; x < w; x += 4) { p(x, 0, 4, h, (x >> 2) & 1 ? a : b); p(x, h - 4, 4, 1, '#0000002e'); p(x, h - 1, 4, 1, '#0000004c'); }
};
/** Cells: width, height, painter, and `hole`, the colour that hides behind the holes of a cut-out. */
const CELLS: Record<CellName, { w: number; h: number; hole?: string; paint: (p: Paint, w: number, h: number) => void }> = {
  white: { w: 4, h: 4, paint: (p) => p(0, 0, 4, 4, '#ffffff') },
  door: { w: 12, h: 18, paint: door('#8a5a34') },
  doorG: { w: 12, h: 18, paint: door('#56664a') },
  doorP: { w: 12, h: 18, paint: door('#6d4343') },
  door2: { w: 20, h: 21, paint: door('#7a4c2c', true) },
  barn: { w: 28, h: 24, paint: (p, w, h) => {
    p(0, 0, w, h, INK);
    for (let x = 1; x < w - 1; x += 3) p(x, 1, 2, h - 1, '#7b5230');
    p(w / 2 - 1, 0, 2, h, INK);
    for (let i = 0; i < h - 4; i++) { const u = Math.round((i / (h - 4)) * 10); p(2 + u, 2 + i, 2, 1, SUN); p(w - 4 - u, 2 + i, 2, 1, SUN); }
    p(1, 2, w - 2, 1, SUN); p(1, h - 3, w - 2, 1, SUN);
  } },
  win: { w: 9, h: 10, paint: window() },
  winR: { w: 16, h: 10, paint: window('#8d3f32') },
  winG: { w: 16, h: 10, paint: window('#5a6b4c') },
  winO: { w: 16, h: 10, paint: window('#a9843f') },
  winBig: { w: 18, h: 12, paint: (p, w, h) => {
    p(0, 0, w, h, INK); p(0, 0, w, 1, SUN); glass(p, 1, 1, w - 2, h - 3);
    for (const x of [5, 9, 13]) p(x, 1, 1, h - 3, BEAM);
    p(1, 5, w - 2, 1, BEAM); p(0, h - 1, w, 1, '#c8ab84');
  } },
  winArch: { w: 8, h: 16, paint: (p, w, h) => {
    p(0, 0, w, h, '#9a8f88'); p(1, 0, w - 2, 3, '#b5aaa0'); p(1, 3, w - 2, h - 5, INK);
    glass(p, 2, 3, w - 4, h - 6); p(3, 3, 1, h - 6, BEAM); p(0, h - 2, w, 2, '#c4bab0');
  } },
  slit: { w: 4, h: 12, paint: (p, w, h) => { p(0, 0, w, h, '#a39a92'); p(1, 1, 2, h - 2, '#1c1a22'); } },
  shop: { w: 30, h: 15, paint: (p, w, h) => {
    const goods = ['#c9843c', '#7a9a4a', '#b0453a', '#d8b860', '#8a7a9a'];
    p(0, 0, w, h, INK); p(1, 1, w - 2, h - 5, '#3b2a26');
    for (let i = 0; i < 9; i++) { p(2 + i * 3, 6 + (i % 2), 2, 4 - (i % 2), goods[(i * 7) % 5]); if (i % 3) p(2 + i * 3, 2 + (i % 2), 2, 2, goods[(i * 3) % 5]); }
    p(1, 5, w - 2, 1, BEAM); p(0, h - 5, w, 2, SUN); p(0, h - 3, w, 3, BEAM);
  } },
  mouth: { w: 16, h: 14, paint: (p, w, h) => {
    p(0, 0, w, h, '#6d655f'); for (let x = 0; x < w; x += 4) p(x, 0, 1, 3, '#4b4540');
    p(2, 3, w - 4, h - 4, '#1d1414'); p(3, h - 6, w - 6, 4, '#c2441c'); p(4, h - 5, w - 8, 3, '#ff8a2d'); p(6, h - 4, w - 12, 2, '#ffd27a');
  } },
  vent: { w: 12, h: 8, paint: (p, w, h) => { p(0, 0, w, h, INK); for (let y = 1; y < h - 1; y += 2) p(1, y, w - 2, 1, SUN); } },
  awnRed: { w: 32, h: 16, paint: awning('#9b2d2d', '#e8d8a8') },
  awnGrn: { w: 32, h: 16, paint: awning('#5d6f45', '#e4dcb4') },
  // the same cloth after years of sun: bleached (its tint is the stripes' old colour) and moth-eaten; half as wide as the others
  awnOld: { w: 16, h: 16, hole: '#8d8676', paint: (p, w, h) => {
    awning('#a89f90', '#ece5d4')(p, w, h);
    for (let i = 0; i < 14; i++) p(Math.floor(n2(i, 1, 60) * w), Math.floor(n2(i, 2, 60) * h), 1, 2, '#00000018');
  } },
  // a climbing plant: thick at the foot, ragged at the top
  ivy: { w: 24, h: 28, hole: '#3f5a30', paint: (p, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const reach = h * (0.35 + 0.6 * n2(x >> 2, 0, 50)), edge = Math.min(x, w - 1 - x) / 5;
      if (h - y > reach || n2(x >> 1, y >> 1, 51) > 0.52 + edge * 0.3 + (y / h) * 0.3) continue;
      p(x, y, 1, 1, n2(x, y, 52) > 0.72 ? '#7d9a52' : n2(x, y, 53) > 0.6 ? '#3c572f' : '#567840');
    }
  } },
  planter: { w: 16, h: 8, hole: LEAF, paint: (p, w, h) => {
    for (let x = 1; x < w - 1; x++) { const t = 2 + Math.floor(n2(x, 0, 54) * 3); p(x, t, 1, h - 3 - t, LEAF); if (n2(x, 0, 55) > 0.5) p(x, t - 1, 1, 2, ['#c9543c', '#e0b84a', '#e8dcc8'][x % 3]); }
    p(0, h - 3, w, 3, '#6e4a30'); p(0, h - 3, w, 1, '#96693f');
  } },
  // boards nailed over a hole
  boards: { w: 18, h: 12, hole: '#6e4a30', paint: (p, w, h) => {
    for (let i = 0; i < 4; i++) { const a = Math.floor(n2(i, 0, 56) * 3), b = Math.floor(n2(i, 0, 57) * 3); p(a, i * 3, w - a - b, 2, ['#8f6a43', '#7b5a38', '#a37a4a', '#86623c'][i]); p(a + 1, i * 3, 1, 1, INK); p(w - b - 2, i * 3 + 1, 1, 1, INK); if (i < 3) p(a + 2, i * 3 + 2, w - a - b - 4, 1, '#3a2a20'); }
  } },
  logs: { w: 24, h: 12, hole: '#4a3324', paint: (p, w, h) => {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6 - r; i++) { const x = i * 4 + r * 2, y = h - 4 - r * 4; p(x, y, 4, 4, '#4a3324'); p(x, y, 3, 3, n2(i, r, 58) > 0.5 ? '#b98d5a' : '#a37848'); p(x + 1, y + 1, 1, 1, '#d8b27c'); }
  } },
  barrel: { w: 8, h: 9, paint: (p, w, h) => { for (let x = 0; x < w; x++) p(x, 0, 1, h, ['#6b4729', '#8a5f3a', '#976a42', '#7f5634'][x & 3]); p(0, 2, w, 1, '#3f3a3c'); p(0, 6, w, 1, '#3f3a3c'); } },
  crate: { w: 8, h: 8, paint: (p, w, h) => { p(0, 0, w, h, '#73502f'); p(1, 1, w - 2, h - 2, '#a37a4a'); for (let i = 1; i < 7; i++) p(i, i, 1, 1, '#73502f'); p(1, 3, w - 2, 1, '#8d6639'); } },
};

/** Where each band and cell lies on the sheet. */
export const CELL = {} as Record<Band | CellName, Cell>;
let used = PAD;
for (const k of BAND_NAMES) {
  CELL[k] = { x: 0, y: used, w: SW, h: BANDS[k].h };
  used += BANDS[k].h + 2 * PAD;
}
{
  let x = PAD, row = 0;
  for (const k of [...CELL_NAMES].sort((a, b) => CELLS[b].h - CELLS[a].h)) {
    const { w, h } = CELLS[k];
    if (x + w + PAD > SW) { x = PAD; used += row + 2 * PAD; row = 0; }
    CELL[k] = { x, y: used, w, h };
    x += w + 2 * PAD;
    row = Math.max(row, h);
  }
  used += row + PAD;
}
/** Rows taken so far, of SH. */
export const SHEET_USED = used;

let px: Uint8ClampedArray | null = null;
/** The sheet's own pixels (RGBA, top row first), SW x SH. */
export function sheetPixels(): Uint8ClampedArray {
  if (px) return px;
  const d = (px = new Uint8ClampedArray(SW * SH * 4));
  const put = (x: number, y: number, r: number, g: number, b: number, a: number) => { const o = (y * SW + x) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a; };
  for (const k of BAND_NAMES) {
    const c = CELL[k], b = BANDS[k];
    for (let y = 0; y < c.h; y++) for (let x = 0; x < SW; x++) { const v = b.at(x, b.up ? c.h - 1 - y : y), g = (v < 0 ? 0.6 : Math.min(1, v)) * 255; put(x, c.y + y, g, g, g, v < 0 ? 0 : 255); }
  }
  for (const k of CELL_NAMES) {
    const c = CELL[k], s = CELLS[k];
    if (s.hole) { const n = parseInt(s.hole.slice(1), 16); for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) put(c.x + x, c.y + y, n >> 16, (n >> 8) & 255, n & 255, 0); }
    s.paint((x, y, w, h, col) => {
      const n = parseInt(col.slice(1, 7), 16), a = col.length > 7 ? parseInt(col.slice(7), 16) / 255 : 1;
      for (let j = Math.max(0, y); j < Math.min(c.h, y + h); j++) for (let i = Math.max(0, x); i < Math.min(c.w, x + w); i++) {
        const o = ((c.y + j) * SW + c.x + i) * 4, m = (q: number, v: number) => d[o + q] * (1 - a) + v * a;
        put(c.x + i, c.y + j, m(0, n >> 16), m(1, (n >> 8) & 255), m(2, n & 255), 255);
      }
    }, c.w, c.h);
  }
  for (const c of Object.values(CELL)) for (let y = -PAD; y < c.h + PAD; y++) for (let x = c.w === SW ? 0 : -PAD; x < (c.w === SW ? SW : c.w + PAD); x++) {
    if (x >= 0 && y >= 0 && x < c.w && y < c.h) continue;
    const o = ((c.y + Math.max(0, Math.min(c.h - 1, y))) * SW + c.x + Math.max(0, Math.min(c.w - 1, x))) * 4;
    put(c.x + x, c.y + y, d[o], d[o + 1], d[o + 2], d[o + 3]);
  }
  return d;
}

let sheet: THREE.DataTexture | null = null;
/** The texture every building of every town wears. Painted once: call it while loading, never first in play. */
export function kitSheet(): THREE.DataTexture {
  if (sheet) return sheet;
  const d = sheetPixels(), W = SW * UP, H = SH * UP, out = new Uint32Array(W * H), src = new Uint32Array(d.buffer);
  for (let y = 0; y < SH; y++) {
    const row = (H - 1 - y * UP) * W; // the texture's first row is its foot
    for (let x = 0; x < SW; x++) out.fill(src[y * SW + x], row + x * UP, row + (x + 1) * UP);
    for (let i = 1; i < UP; i++) out.copyWithin(row - i * W, row, row + W);
  }
  sheet = new THREE.DataTexture(new Uint8Array(out.buffer), W, H);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.wrapS = THREE.RepeatWrapping;
  sheet.magFilter = THREE.LinearFilter;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return sheet;
}
