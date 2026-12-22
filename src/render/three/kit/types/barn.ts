import * as THREE from 'three';
import type { Kit, KitDef } from '../kit';
import { barrel, crate, doorstep, logs } from '../things';

const col = new THREE.Color();
/** A roof's tint a third of the way to grey, as `Kit.roof` lays its own, `s` times as bright. */
const calm = (c: string, s: number) => {
  col.set(c);
  const l = col.r * 0.3 + col.g * 0.59 + col.b * 0.11;
  col.setRGB((col.r + (l - col.r) / 3) * s, (col.g + (l - col.g) / 3) * s, (col.b + (l - col.b) / 3) * s);
  return `#${col.getHexString()}`;
};
/** A flat strip laid on a roof, seen from above. */
const lid = (k: Kit, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: string) =>
  k.solid([k.p(x0, y0, z1), k.p(x1, y1, z1), k.p(x1, y1, z0), k.p(x0, y0, z0)], c);

/** What leans by the doors, between x = a and x = b: straw bales, casks or firewood. */
function goods(k: Kit, kind: number, a: number, b: number, z: number) {
  const w = Math.min(1.1, b - a), x = (a + b - w) / 2;
  if (kind === 0) {
    k.box(x, 0, z, x + w * 0.6, 0.34, z + 0.34, '#c4a352');
    k.box(x + w * 0.4, 0, z + 0.14, x + w, 0.3, z + 0.46, '#b3924a');
    k.box(x + w * 0.16, 0.34, z + 0.02, x + w * 0.72, 0.62, z + 0.3, '#d2b462');
  } else if (kind === 1) { barrel(k, x + 0.22, z + 0.22); crate(k, x + w - 0.42, z + 0.06); }
  else logs(k, x, z - 0.14, w);
}

/**
 * Round-shouldered roof with its gable to the street, tall cross-braced doors, a hoist over them. The roof breaks twice:
 * a steep lower slope and a flat upper one on each side of the ridge. Dark, but for one lamp by the doors.
 */
export const barn: KitDef = {
  max: 560,
  sizes: [[7, 4], [5, 5]],
  hides: { 1: 2.2, 1.5: 2.8 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, tall = (spec.opt?.storeys ?? (rnd(2) ? 1.5 : 1)) > 1;
    const x0 = 0.15, x1 = W - 0.15, xm = W / 2, z0 = 0.3, z1 = D - 0.42; // what leans by the doors stays on the barn's own ground
    const eave = tall ? 1.4 : 1.05, sh = eave + (tall ? 0.9 : 0.74), top = sh + (tall ? 0.5 : 0.46);
    const s = (x1 - x0) * 0.14, ov = 0.15, lo = eave - (ov * (sh - eave)) / s, zb = z0 - 0.15, zf = z1 + 0.14, deep = zf - zb;
    k.plinth(x0, z0, x1, z1, 0.14, L.stone);
    k.walls(x0, z0, x1, z1, 0.14, eave, L.low, L.lowC, 0.74, 'N');
    // the gable: the broken outline filled in boards
    col.set(L.upC);
    const tint: [number, number, number] = [col.r, col.g, col.b];
    const gable = (...q: [number, number][]) => k.tri(L.up, q.map(([x, y]) => k.p(x, y, z1)), q.map(([x, y]) => [x - x0, y - eave]), tint);
    gable([x0, eave], [x1, eave], [x1 - s, sh]);
    gable([x0, eave], [x1 - s, sh], [x0 + s, sh]);
    gable([x0 + s, sh], [x1 - s, sh], [xm, top]);
    // each half of the roof is two single slopes laid in a turned frame, falling to the east or to the west
    const run = xm - x0 + ov, inner = xm - x0 - s;
    for (const [x, t] of [[xm, 1], [x0 - ov, 3]]) k.at(x, zb, run, deep, t, () => {
      k.shed(0, 0, deep, inner, top, sh, L.roof, L.roofC, 0, L.beam);
      k.shed(0, inner, deep, run, sh, lo, L.roof, L.roofC, 0, L.beam);
    });
    for (const [x, d] of [[x0 + s, 1], [x1 - s, -1]]) lid(k, x - 0.05, x + 0.05, sh + 0.04 - d * 0.02, sh + 0.04 + d * 0.02, zb, zf, L.beam);
    lid(k, xm - 0.11, xm + 0.11, top + 0.06, top + 0.06, zb, zf, calm(L.roofC, 0.7));
    // two mended places
    for (let i = 0; i < 2; i++) {
      const left = rnd(2) === 0, u = 0.15 + rnd(5) * 0.08, z = zb + 0.5 + rnd(8) * 0.12 * (deep - 1.6), len = 0.45 + rnd(3) * 0.2;
      const at = (f: number) => (left ? xm - inner * f : xm + inner * f), y = (f: number) => top - (top - sh) * f + 0.03;
      const [a, b] = left ? [u + 0.3, u] : [u, u + 0.3];
      lid(k, at(a), at(b), y(a), y(b), z, z + len, calm(L.roofC, i ? 1.15 : 0.66));
    }
    // the boards along the gable
    const edge: [number, number][] = [[x0 - ov, lo], [x0 + s, sh], [xm, top], [x1 - s, sh], [x1 + ov, lo]];
    for (let i = 0; i < 4; i++) k.beam([edge[i][0], edge[i][1], zf + 0.01], [edge[i + 1][0], edge[i + 1][1], zf + 0.01], 0.075, L.beam);
    // the doors, their posts and lintel
    const size = Math.min(tall ? 1.25 : 1.08, (x1 - x0) / 4), dw = (28 / 16) * size, dh = (24 / 16) * size;
    k.open('barn', 'S', 0, z0, W, z1, xm, 0.02, false, size);
    const trim = (a: number, b: number, c: number, d: number) => k.solid([k.p(a, c, z1 + 0.03), k.p(b, c, z1 + 0.03), k.p(b, d, z1 + 0.03), k.p(a, d, z1 + 0.03)], L.beam);
    trim(xm - dw / 2 - 0.11, xm - dw / 2, 0, dh + 0.12);
    trim(xm + dw / 2, xm + dw / 2 + 0.11, 0, dh + 0.12);
    trim(xm - dw / 2, xm + dw / 2, dh + 0.02, dh + 0.12);
    trim(x0, x0 + 0.1, 0.14, eave);
    trim(x1 - 0.1, x1, 0.14, eave);
    // the hoist: a beam out of the gable, its rope and block; a tall barn has the loft's hatch behind them
    const hy = top - 0.34;
    if (tall) k.open('vent', 'S', 0, z0, W, z1, xm, dh + 0.16, false, 0.9);
    k.box(xm - 0.1, hy, z1 - 0.02, xm + 0.1, hy + 0.13, z1 + 0.66, '#a37a4a');
    k.beam([xm, dh - 0.08, z1 + 0.56], [xm, hy, z1 + 0.56], 0.018, '#e0c890');
    k.solid([k.p(xm - 0.09, dh - 0.22, z1 + 0.57), k.p(xm + 0.09, dh - 0.22, z1 + 0.57), k.p(xm + 0.09, dh - 0.06, z1 + 0.57), k.p(xm - 0.09, dh - 0.06, z1 + 0.57)], '#d8c08a');
    // small shuttered openings low on each side, and one in each side wall
    const u = (x0 + xm - dw / 2 - 0.11) / 2, cell = rnd(2) ? 'vent' : 'slit';
    for (const x of [u, W - u]) k.open(cell, 'S', 0, z0, W, z1, x, cell === 'vent' ? 0.66 : 0.4, false, cell === 'vent' ? 0.85 : 0.75);
    for (const side of ['E', 'W'] as const) k.open('vent', side, 0, z0, W, z1, (z1 - z0) / 2, 0.55);
    // the one lamp
    const lamp = xm + (rnd(2) ? 1 : -1) * (dw / 2 + 0.24);
    k.box(lamp - 0.075, 1.02, z1 + 0.02, lamp + 0.075, 1.22, z1 + 0.14, '#ffd27a');
    lid(k, lamp - 0.11, lamp + 0.11, 1.26, 1.26, z1, z1 + 0.18, '#2c2325');
    k.halo([k.p(lamp - 0.6, 0.55, z1 + 0.16), k.p(lamp + 0.6, 0.55, z1 + 0.16), k.p(lamp + 0.6, 1.75, z1 + 0.16), k.p(lamp - 0.6, 1.75, z1 + 0.16)]);
    k.pool(lamp, z1 + 0.3, 0.6);
    const add = spec.opt?.add, door = xm, win = lamp < xm ? W - u : u;
    if (add) doorstep(k, W, z1, door, win, add, rnd);
    else {
      const a = rnd(3);
      goods(k, a, x0 + 0.05, xm - dw / 2 - 0.16, z1 + 0.04);
      // one heap only where a sign may hang
      if (!spec.service && rnd(2)) goods(k, (a + 1) % 3, xm + dw / 2 + 0.16, x1 - 0.05, z1 + 0.04);
    }
    k.sign(xm - dw / 2 - 0.45, 1.05, z1, spec.opt?.mark ?? '#efae4b');
  },
};
