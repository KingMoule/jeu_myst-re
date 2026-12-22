/** Trade's heaps and the bell: what the plan sets on the ground beside a workplace. */
import type { Kit, KitDef } from '../kit';

type P = [x: number, y: number, z: number];
/** A flat face of one colour: bottom-left, bottom-right, top-right, top-left as seen (a triangle: the first three). */
const flat = (k: Kit, c: string, v: P[], s = 1) => k.solid(v.map((q) => k.p(...q)), c, s);
/** An upright face towards the south, and a level one seen from above. */
const front = (k: Kit, c: string, x0: number, x1: number, y0: number, y1: number, z: number, s = 1) => flat(k, c, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], s);
const top = (k: Kit, c: string, x0: number, x1: number, y: number, z0: number, z1: number, s = 1) => flat(k, c, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], s);

/**
 * The dusk bell in Bell Yard: a bronze bell (a small `spire` on a box, '#b88a45', a pale line at its lip) under a little
 * shingled roof on two stout posts, its rope hanging to hand height on the right. Tallest thing of its yard: 2.1 tiles.
 */
export const bell: KitDef = {
  max: 260,
  sizes: [[2, 1]],
  hides: { 1: 1.6 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, cx = W / 2, z = D * 0.5, bronze = '#b88a45';
    for (const x of [cx - 0.66, cx + 0.66]) {
      front(k, L.stone, x - 0.17, x + 0.17, 0, 0.14, z + 0.18);
      k.post(x, z, 1.74, L.beam, 0.09);
    }
    k.box(cx - 0.66, 1.45, z - 0.06, cx + 0.66, 1.56, z + 0.06, L.beam);
    const x = cx - 0.08 + (rnd(5) - 2) * 0.012, y = 0.74 + rnd(4) * 0.015;
    k.box(x - 0.25, y, z - 0.14, x + 0.25, y + 0.43, z + 0.14, bronze);
    k.spire(x - 0.25, z - 0.14, x + 0.25, z + 0.14, y + 0.43, 0.2, 'slate', '#cc9a34', 0);
    front(k, '#f2d892', x - 0.29, x + 0.29, y, y + 0.08, z + 0.15);
    front(k, '#6e5028', x - 0.055, x + 0.055, y - 0.07, y, z + 0.13);
    // the rope, from the yoke to where a hand takes it
    const r = cx + 0.38 + rnd(8) * 0.012, lean = (rnd(5) - 2) * 0.02, foot = 0.56 + rnd(4) * 0.03;
    flat(k, '#e8d8a8', [[r + lean - 0.022, foot, z + 0.16], [r + lean + 0.022, foot, z + 0.16], [r + 0.022, 1.48, z + 0.16], [r - 0.022, 1.48, z + 0.16]]);
    front(k, '#a8584a', r + lean - 0.05, r + lean + 0.05, foot - 0.14, foot + 0.04, z + 0.165);
    k.roof(cx - 0.72, z - 0.2, cx + 0.72, z + 0.2, 1.74, 0.26, 'shingle', L.roofC, { over: 0.08, gable: 'plank', gableC: L.beam, board: L.beam, boardW: 0.07 });
  },
};

/** Sawn timber and trunks lying north to south, two layers on bearers, their pale cut ends to the south. At most 0.8 high. */
export const lumber: KitDef = {
  max: 200,
  sizes: [[1, 3], [1, 2]],
  hides: { 1: 0.6 },
  build(k, W, D, rnd) {
    const cx = W / 2, z0 = 0.14, z1 = D - 0.16;
    for (const z of [z0 + 0.3, z1 - 0.34]) {
      front(k, '#4a3324', cx - 0.47, cx + 0.47, 0, 0.1, z + 0.14);
      top(k, '#6e4a30', cx - 0.47, cx + 0.47, 0.1, z, z + 0.14);
    }
    // a trunk: three faces of bark along it, and its cut end with the heart
    const trunk = (x: number, y: number, r: number, back = 0) => {
      const a = z0 + rnd(6) * 0.045, b = z1 - back - rnd(6) * 0.05, h = r * 1.8, m = y + h / 2, t = y + h, bark = ['#8c5f3a', '#7a5232', '#9a6c42'][rnd(3)];
      const u = rnd(8) / 2, along = (q: P[], w: number, lit: number) => k.stuff('log', q.map((v) => k.p(...v)), u, u + b - a, 0, w, bark, lit, lit);
      along([[x + r / 2, t, b], [x + r / 2, t, a], [x - r / 2, t, a], [x - r / 2, t, b]], r, 1.12);
      along([[x - r / 2, t, b], [x - r / 2, t, a], [x - r, m, a], [x - r, m, b]], r, 1);
      along([[x + r, m, b], [x + r, m, a], [x + r / 2, t, a], [x + r / 2, t, b]], r, 0.72);
      flat(k, '#d8b27c', [[x - r / 2, y, b], [x + r / 2, y, b], [x + r, m, b], [x - r, m, b]]);
      flat(k, '#e6c48e', [[x - r, m, b], [x + r, m, b], [x + r / 2, t, b], [x - r / 2, t, b]]);
      front(k, '#96693f', x - r * 0.22, x + r * 0.22, m - r * 0.22, m + r * 0.22, b + 0.008);
    };
    for (let i = -1; i <= 1; i++) trunk(cx + i * 0.3, 0.1, 0.145);
    // on top, one more trunk and a squared baulk
    const s = rnd(2) ? 1 : -1;
    trunk(cx - s * 0.15, 0.36, 0.14, 0.34);
    const x = cx + s * 0.16, a = z0 + 0.12 + rnd(4) * 0.05, b = z1 - 0.66 - rnd(4) * 0.05;
    top(k, '#b8925e', x - 0.12, x - 0.01, 0.56, a, b);
    top(k, '#a9824f', x + 0.01, x + 0.12, 0.56, a, b);
    front(k, '#eccb96', x - 0.12, x + 0.12, 0.36, 0.56, b);
  },
};

/** Dressed blocks in two uneven stacks, three tones of `look.stone`, one block set apart. At most 0.9 high. */
export const stones: KitDef = {
  max: 220,
  sizes: [[1, 2]],
  hides: { 1: 0.6 },
  build(k, W, D, rnd, spec) {
    const c = spec.look.stone, from = rnd(3);
    let n = 0;
    const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      const s = [0.76, 0.98, 1.2][(from + n++ * 2) % 3];
      front(k, c, x0, x1, y0, y1, z1, s * 0.82);
      top(k, c, x0, x1, y1, z0, z1, s * 1.18);
      flat(k, c, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], s * 0.62);
      flat(k, c, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], s * 0.68);
    };
    const j = () => rnd(5) * 0.012, mid = W / 2 + (rnd(5) - 2) * 0.03;
    // the taller stack at the back: two courses and one on top
    const h = 0.28;
    block(0.07 + j(), mid - 0.02, 0, h, 0.2, 0.78);
    block(mid + 0.02, W - 0.07 - j(), 0, h, 0.16 + j(), 0.74);
    block(0.1 + j(), mid + 0.08, h, 2 * h, 0.22, 0.72);
    block(mid + 0.12, W - 0.1 - j(), h, 2 * h - 0.03, 0.2, 0.7);
    block(0.22 + j(), 0.7 + j(), 2 * h, 0.83 + j() / 2, 0.26, 0.66);
    // the lower one before it
    block(0.08 + j(), mid - 0.1, 0, 0.25, 0.92, 1.36);
    block(mid - 0.06, W - 0.09 - j(), 0, 0.25, 0.9 + j(), 1.34);
    block(0.24 + j(), 0.74 + j(), 0.25, 0.47, 0.94, 1.3);
    // and one set apart, not yet laid by
    const x = rnd(2) ? 0.1 + j() : 0.46 + j();
    block(x, x + 0.4, 0, 0.21, 1.56, 1.86);
  },
};

/** Two sunk tubs in a row, as `vat` in types/loft.ts draws them, liquor of two colours, a paddle across one. At most 0.6 high. */
export const vats: KitDef = {
  max: 180,
  sizes: [[1, 2]],
  hides: { 1: 0.6 },
  build(k, W, D, rnd) {
    const liquors = ['#5a3420', '#6e5c2a', '#33241c', '#7a4a2a'], first = rnd(4), r = 0.42, d = 0.31, h = 0.4;
    const x = W / 2, foot = [[-r, 0], [-r / 2, d], [r / 2, d], [r, 0]];
    for (let n = 0; n < 2; n++) {
      const z = D * (n ? 0.73 : 0.27) + (rnd(5) - 2) * 0.012;
      for (let i = 0; i < 3; i++) {
        const [ax, az] = foot[i], [bx, bz] = foot[i + 1], s = i === 1 ? 1 : 0.8;
        k.face('barrel', [k.p(x + ax, 0, z + az), k.p(x + bx, 0, z + bz), k.p(x + bx, h, z + bz), k.p(x + ax, h, z + az)], [s, s, s]);
      }
      for (const [q, y, c] of [[1, h, '#a37a4a'], [0.74, h + 0.005, liquors[(first + n * 2) % 4]]] as const) {
        const at = (dx: number, dz: number): P => [x + dx * q, y, z + dz * q];
        flat(k, c, [at(-r / 2, d), at(r / 2, d), at(r, 0), at(-r, 0)]);
        flat(k, c, [at(-r, 0), at(r, 0), at(r / 2, -d), at(-r / 2, -d)]);
      }
    }
    // the paddle, laid across one of them, and what has dripped on the ground
    const n = rnd(2), z = D * (n ? 0.73 : 0.27) + (rnd(5) - 2) * 0.02, y = h + 0.09, s = rnd(2) ? 1 : -1;
    const piece = (c: string, u0: number, u1: number, w: number) => {
      const a = Math.min(x + s * u0, x + s * u1), b = Math.max(x + s * u0, x + s * u1);
      top(k, c, a, b, y, z - w, z + w);
      front(k, '#6e4a30', a, b, y - 0.06, y, z + w);
    };
    piece('#d0a870', -0.47, 0.22, 0.035);
    piece('#c09058', 0.22, 0.46, 0.09);
    top(k, liquors[(first + n * 2) % 4], x + s * 0.2, x + s * 0.2 + 0.24, 0.02, D / 2 - 0.1, D / 2 + 0.06);
  },
};
