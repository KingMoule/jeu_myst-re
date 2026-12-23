/** What trade leaves about. */
import type { Kit, KitDef } from '../kit';

type P = [x: number, y: number, z: number];
/** A flat face of one colour: bottom-left, bottom-right, top-right, top-left as seen (a triangle: the first three). */
const flat = (k: Kit, c: string, ...v: P[]) => k.solid(v.map((q) => k.p(...q)), c);

/**
 * Striped cloth over a counter of goods, open to the south. A service. It draws its own cloth and counter: a stall
 * without them would be four sticks, whether or not anybody trades there yet.
 */
export const stall: KitDef = {
  max: 420,
  sizes: [[2, 2]],
  hides: { 1: 1.4 },
  build(k, W, D, rnd, spec) {
    const x0 = 0.14, x1 = W - 0.14, zb = 0.45, zf = D - 0.4, beam = spec.look.beam;
    for (const x of [x0, x1]) { k.post(x, zb, 1.5, beam, 0.05); k.post(x, zf, 1.24, beam, 0.05); }
    const cloth = rnd(2) ? 'awnRed' : 'awnGrn', a = x0 - 0.12, b = x1 + 0.12, stage = spec.opt?.stage;
    if (stage === 0) {
      // bare poles and the rails the cloth was tied to, one rag of it left
      const rag = cloth === 'awnRed' ? '#a87a70' : '#8d9478', at = rnd(2) ? x0 + 0.12 : x1 - 0.5;
      k.box(x0 - 0.05, 1.2, zf - 0.03, x1 + 0.05, 1.26, zf + 0.03, beam);
      k.box(x0 - 0.05, 1.46, zb - 0.03, x1 + 0.05, 1.52, zb + 0.03, beam);
      flat(k, rag, [at + 0.06, 0.92, zf + 0.05], [at + 0.2, 1, zf + 0.05], [at + 0.38, 1.27, zf + 0.05], [at, 1.27, zf + 0.05]);
    } else {
      // (worn: bleached, the stripes' colour barely there)
      const worn = stage === 1;
      const over = (u: number, v: number, up = 0): [number, number, number] => k.p(a + (b - a) * u, 1.24 + 0.46 * v + up, zf + 0.12 + (zb - zf - 0.22) * v);
      if (worn) {
        const tint: P = cloth === 'awnRed' ? [1, 0.76, 0.7] : [0.84, 0.92, 0.72];
        for (const u of [0, 0.5]) k.face('awnOld', [over(u, 0), over(u + 0.5, 0), over(u + 0.5, 1), over(u, 1)], tint);
        // what it was mended with, and where it was not: the dark of the stall shows through
        const bit = (u: number, v: number, w: number, h: number, c: string, up: number) => k.solid([over(u, v, up), over(u + w, v, up), over(u + w, v + h, up), over(u, v + h, up)], c);
        for (const [u, v, c] of [[0.1 + rnd(3) * 0.04, 0.42, '#c99a3e'], [0.62 + rnd(3) * 0.05, 0.12, '#6f8aa6']] as const) { bit(u, v, 0.2, 0.4, '#54463a', 0.008); bit(u + 0.02, v + 0.05, 0.16, 0.3, c, 0.014); }
        for (const [u, v, w, h] of [[0.4, 0, 0.1, 0.24], [0.43, 0.24, 0.05, 0.16], [0.86, 0.66, 0.08, 0.17], [0.02, 0, 0.05, 0.14]]) bit(u, v, w, h, '#2e2620', 0.008);
      } else k.face(cloth, [over(0, 0), over(1, 0), over(1, 1), over(0, 1)]);
      if (!worn) k.face(cloth, [k.p(a, 1.07, zf + 0.125), k.p(b, 1.07, zf + 0.125), k.p(b, 1.24, zf + 0.125), k.p(a, 1.24, zf + 0.125)]);
    }
    const c0 = x0 + 0.08, c1 = x1 - 0.08, cz = D - 0.66, top = 0.56;
    k.box(c0, 0, cz, c1, 0.48, D - 0.22, '#7b5230');
    k.box(c0 - 0.06, 0.48, cz - 0.03, c1 + 0.06, top, D - 0.18, '#b98d5a');
    // what is for sale: heaps of one trade's colours
    const goods = [['#d0843a', '#b8453a', '#d8b848', '#7f9a46'], ['#8a5aa0', '#c8564a', '#4f86a0', '#e0c46a'], ['#c8794a', '#a8583c', '#d9a86a', '#8c9a8a']][rnd(3)], n = 6, step = (c1 - c0) / n;
    for (let i = 0; i < n; i++) {
      const x = c0 + i * step + 0.02, w = step - 0.045, h = 0.11 + rnd(5) * 0.025, z = D - 0.27, c = goods[(i + rnd(2)) % 4];
      flat(k, c, [x, top, z], [x + w, top, z], [x + w - 0.04, top + h, z - 0.08], [x + 0.04, top + h, z - 0.08]);
      flat(k, c, [x + 0.04, top + h, z - 0.08], [x + w - 0.04, top + h, z - 0.08], [x + w - 0.04, top + h * 0.7, z - 0.3], [x + 0.04, top + h * 0.7, z - 0.3]);
    }
    // stock waiting behind the counter
    const left = rnd(2) === 0;
    k.skinBox('crate', left ? c0 : c1 - 0.42, 0, zb + 0.12, left ? c0 + 0.42 : c1, 0.4, zb + 0.5, '#a37a4a');
    const bx = left ? c1 - 0.2 : c0 + 0.2;
    k.skinBox('barrel', bx - 0.17, 0, zb + 0.14, bx + 0.17, 0.5, zb + 0.48, '#5e4028');
  },
};

/** A two-wheeled cart, its shafts down, sacks on it. */
export const cart: KitDef = {
  max: 420,
  sizes: [[3, 2], [2, 1]],
  hides: { 1: 0.9 },
  build(k, W, D, rnd) {
    // `u` runs from the tail to the tips of the shafts, `v` across to the south; `m` turns the cart about
    const s = W >= 3 ? 1.35 : 1, m = rnd(2) ? -1 : 1, X = (u: number) => W / 2 + m * s * u, Z = (v: number) => D / 2 + s * v;
    const face = (c: string, ...v: P[]) => { const q = v.map(([u, y, z]): P => [X(u), y * s, Z(z)]); flat(k, c, ...(m > 0 ? q : q.reverse())); };
    const bed = (u: number) => 0.44 - (u + 0.25) * 0.3, tail = -0.9, nose = 0.34, side = 0.27;
    const wheel = (v: number, rim: string, spoked: boolean) => {
      const x = X(-0.25), y = 0.37 * s, z = Z(v), R = 0.37 * s, r = 0.27 * s;
      const at = (a: number, l: number): P => [x + Math.cos(a) * l, y + Math.sin(a) * l, z];
      for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * Math.PI) / 4, b = a + Math.PI / 4; flat(k, rim, at(a, R), at(b, R), at(b, r), at(a, r)); }
      if (!spoked) return;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4 + 0.2, nx = -Math.sin(a) * 0.028 * s, ny = Math.cos(a) * 0.028 * s;
        const [px, py] = at(a, r), [qx, qy] = at(a + Math.PI, r);
        flat(k, '#b98d5a', [qx - nx, qy - ny, z + 0.004], [px - nx, py - ny, z + 0.004], [px + nx, py + ny, z + 0.004], [qx + nx, qy + ny, z + 0.004]);
      }
      const h = 0.07 * s;
      flat(k, '#2c2325', [x - h, y - h, z + 0.008], [x + h, y - h, z + 0.008], [x + h, y + h, z + 0.008], [x - h, y + h, z + 0.008]);
    };
    wheel(-0.36, '#3f2a20', false);
    face('#5e4230', [tail, bed(tail), side], [nose, bed(nose), side], [nose, bed(nose), -side], [tail, bed(tail), -side]);
    const board = (v: number, c: string) => {
      face(c, [tail, bed(tail), v], [nose, bed(nose), v], [nose, bed(nose) + 0.18, v], [tail, bed(tail) + 0.18, v]);
      face('#c99a68', [tail, bed(tail) + 0.18, v], [nose, bed(nose) + 0.18, v], [nose, bed(nose) + 0.18, v - 0.05], [tail, bed(tail) + 0.18, v - 0.05]);
    };
    board(-side, '#7b5230');
    // three sacks in the bed and one thrown on top: full below, tied at the neck
    const sack = (i: number, u: number, up: number, v: number) => {
      const y = bed(u) + up, h = 0.3 + rnd(4) * 0.015, c = ['#d6b980', '#b8975f', '#c9aa72'][i % 3], mid = y + h * 0.55;
      face(c, [u - 0.14, y, v], [u + 0.14, y, v], [u + 0.2, mid, v], [u - 0.2, mid, v]);
      face(c, [u - 0.2, mid, v], [u + 0.2, mid, v], [u + 0.08, y + h, v], [u - 0.08, y + h, v]);
      face('#ead2a0', [u - 0.2, mid, v + 0.002], [u - 0.11, mid, v + 0.002], [u - 0.04, y + h, v + 0.002], [u - 0.08, y + h, v + 0.002]);
      face('#6a5232', [u - 0.04, y + h, v], [u + 0.04, y + h, v], [u + 0.08, y + h + 0.08, v], [u - 0.08, y + h + 0.08, v]);
    };
    for (let i = 0; i < 3; i++) sack(i + rnd(2) * 3, -0.66 + i * 0.36 + rnd(4) * 0.012, 0, 0.02 + i * 0.03);
    sack(rnd(3), -0.5 + rnd(6) * 0.05, 0.22, -0.04);
    board(side, '#9c6c42');
    face('#6e4a30', [tail, bed(tail), side], [tail + 0.08, bed(tail + 0.08), side], [tail + 0.08, bed(tail) + 0.24, side + 0.004], [tail, bed(tail) + 0.24, side + 0.004]);
    for (const v of [-0.2, 0.2]) {
      face('#8a5f3a', [nose, bed(nose) - 0.01, v], [0.98, 0.02, v], [0.98, 0.09, v], [nose, bed(nose) + 0.07, v]);
      face('#b98d5a', [nose, bed(nose) + 0.07, v], [0.98, 0.09, v], [0.98, 0.09, v - 0.06], [nose, bed(nose) + 0.07, v - 0.06]);
    }
    wheel(0.37, '#6b4729', true);
  },
};

/** A stone trough with water in it. */
export const trough: KitDef = {
  max: 120,
  sizes: [[2, 1]],
  hides: { 1: 0.4 },
  build(k, W, D, rnd, spec) {
    const x0 = 0.14 + rnd(4) * 0.02, x1 = W - 0.14 - rnd(4) * 0.02, z0 = D * 0.24, z1 = D * 0.82, y = 0.46, t = 0.11, c = spec.look.stone;
    const u = rnd(16) / 4, wall = (a: [number, number], b: [number, number], l: number, tint: string) => k.stuff('ashlar', [k.p(a[0], 0.1, a[1]), k.p(b[0], 0.1, b[1]), k.p(b[0], y, b[1]), k.p(a[0], y, a[1])], u, u + l, 0, y, tint);
    wall([x0, z1], [x1, z1], x1 - x0, c);
    wall([x1, z1], [x1, z0], z1 - z0, '#7d746e');
    wall([x0, z0], [x0, z1], z1 - z0, '#8d837c');
    for (const [a, b, p, q] of [[x0, x1, z1 - t, z1], [x0, x1, z0, z0 + t], [x0, x0 + t, z0 + t, z1 - t], [x1 - t, x1, z0 + t, z1 - t]]) flat(k, '#c4bab0', [a, y, q], [b, y, q], [b, y, p], [a, y, p]);
    flat(k, '#5f5854', [x0 + t, y - 0.09, z0 + t], [x1 - t, y - 0.09, z0 + t], [x1 - t, y, z0 + t], [x0 + t, y, z0 + t]);
    const w = y - 0.08;
    flat(k, '#4f86a0', [x0 + t, w, z1 - t], [x1 - t, w, z1 - t], [x1 - t, w, z0 + t], [x0 + t, w, z0 + t]);
    for (let i = 0; i < 2; i++) {
      const gx = x0 + 0.2 + i * 0.7 + rnd(8) * 0.05, gz = z0 + 0.24 + rnd(4) * 0.04;
      flat(k, '#bcdce4', [gx, w + 0.008, gz], [gx + 0.22, w + 0.008, gz], [gx + 0.24, w + 0.008, gz - 0.075], [gx + 0.02, w + 0.008, gz - 0.075]);
    }
    // two blocks it rests on
    for (const x of [x0 + 0.08, x1 - 0.36]) {
      flat(k, '#746b66', [x, 0, z1 - 0.03], [x + 0.28, 0, z1 - 0.03], [x + 0.28, 0.1, z1 - 0.03], [x, 0.1, z1 - 0.03]);
      flat(k, '#5c5450', [x + 0.28, 0, z1 - 0.03], [x + 0.28, 0, z0], [x + 0.28, 0.1, z0], [x + 0.28, 0.1, z1 - 0.03]);
    }
  },
};

/** Hurdles round trodden straw. */
export const pen: KitDef = {
  max: 160,
  sizes: [[3, 2]],
  hides: { 1: 0.6 },
  build(k, W, D, rnd) {
    const x0 = 0.1, x1 = W - 0.1, z0 = 0.16, z1 = D - 0.12, h = 0.62, hurdle = '#a5825a', cx = W / 2, cz = (z0 + z1) / 2;
    // straw, ragged round its edge
    const rim = [[1, 0], [0.8, 0.85], [0, 1], [-0.8, 0.85], [-1, 0], [-0.8, -0.85], [0, -1], [0.8, -0.85]].map(([a, b]): P => { const r = 0.82 + rnd(8) * 0.022; return [cx + a * r * (cx - x0), 0.02, cz - b * r * (cz - z0)]; });
    for (let i = 0; i < 8; i++) flat(k, '#ab9052', [cx, 0.02, cz], rim[i], rim[(i + 1) % 8]);
    for (let i = 0; i < 8; i++) {
      const x = x0 + 0.3 + (i % 4) * ((x1 - x0 - 0.9) / 3) + rnd(8) * 0.04, z = cz + (i < 4 ? -0.4 : 0.15) + rnd(8) * 0.04, lean = (rnd(5) - 2) * 0.06;
      flat(k, ['#dcc276', '#c9ac64', '#7f6838'][rnd(3)], [x, 0.03, z + 0.09], [x + 0.3, 0.03, z + 0.09 + lean], [x + 0.3, 0.03, z + lean], [x, 0.03, z]);
    }
    const gap = 0.3 + rnd(2) * (x1 - x0 - 1.5);
    k.strip('wattle', x0, z0, x1, z0, h, hurdle);
    for (const x of [x0, x1]) {
      k.strip('wattle', x, z0, x, z1, h, hurdle);
      flat(k, '#80603c', [x - 0.07, h, z1], [x + 0.07, h, z1], [x + 0.07, h, z0], [x - 0.07, h, z0]);
    }
    k.strip('wattle', x0, z1, x0 + gap, z1, h, hurdle);
    k.strip('wattle', x0 + gap + 0.8, z1, x1, z1, h, hurdle);
  },
};
