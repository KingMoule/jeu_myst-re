import type { KitDef } from '../kit';

/**
 * The one tower, at Bridge Gate: taller than wide, two kinds of stone, a boarded top floor under a pointed slate roof.
 * No door. A modest one: a foot that leans in, pale dressed stones at its corners, a few slits, nothing to fight from.
 */
export const tower: KitDef = {
  max: 640,
  sizes: [[3, 3], [4, 4]],
  hides: { 3: 4.4 },
  build(k, W, D, rnd, spec) {
    // the back wall stands in from the footprint: the eaves there are what hides the ground
    const L = spec.look, x0 = 0.15, x1 = W - 0.15, z0 = 0.35, z1 = D - 0.1, stone = 2.75, eave = 3.7, rise = Math.min(1.75, L.pitch * 1.7), o = 0.14;
    const P = (x: number, y: number, z: number) => k.p(x, y, z);
    k.walls(x0, z0, x1, z1, 0, 2, L.low, L.lowC, 0.72);
    k.walls(x0, z0, x1, z1, 2, stone, L.low, L.lowC);
    // the foot, leaning in, on the three sides that are seen
    const foot = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, l: number) =>
      k.stuff(L.low, [P(ax, 0, az), P(bx, 0, bz), P(cx, 0.62, cz), P(dx, 0.62, dz)], 0, l, 0, 0.62, L.lowC, 0.66, 0.92);
    foot(x0 - o, z1 + o, x1 + o, z1 + o, x1, z1 + 0.004, x0, z1 + 0.004, x1 - x0);
    foot(x1 + o, z1 + o, x1 + o, z0 - o, x1 + 0.004, z0, x1 + 0.004, z1, z1 - z0);
    foot(x0 - o, z0 - o, x0 - o, z1 + o, x0 - 0.004, z1, x0 - 0.004, z0, z1 - z0);
    // dressed stones up the front corners, long and short by turns
    for (let i = 0; i < 5; i++) for (const s of [0, 1]) {
      const y = 0.66 + i * 0.41, l = (i + s) % 2 ? 0.34 : 0.58, a = s ? x1 - l : x0;
      k.stuff('ashlar', [P(a, y, z1 + 0.014), P(a + l, y, z1 + 0.014), P(a + l, y + 0.28, z1 + 0.014), P(a, y + 0.28, z1 + 0.014)], i, i + l, 0, 0.3, L.stone, 1.15, 1.25);
    }
    // a mended place, in newer stone
    const mx = W * (0.3 + rnd(4) * 0.06), my = 0.8 + rnd(3) * 0.2;
    k.stuff('rubble', [P(mx, my, z1 + 0.008), P(mx + 0.75, my, z1 + 0.008), P(mx + 0.75, my + 0.5, z1 + 0.008), P(mx, my + 0.5, z1 + 0.008)], 0, 0.75, 0, 0.5, '#c6b9a4', 0.85, 1);
    const left = rnd(2) === 0;
    k.open('slit', 'S', x0, z0, x1, z1, (x1 - x0) * (left ? 0.3 : 0.7), 1.6);
    k.open('slit', 'S', x0, z0, x1, z1, (x1 - x0) * (left ? 0.72 : 0.28), 0.35);
    for (const side of ['E', 'W'] as const) k.open('slit', side, x0, z0, x1, z1, (z1 - z0) / 2, 1.4);
    // the boarded floor, standing a little out on its beam ends
    const e = 0.09, floor = stone + 0.13;
    for (let i = 0; i < 3; i++) { const x = x0 + 0.12 + (i * (x1 - x0 - 0.38)) / 2; k.box(x, stone - 0.16, z1 - 0.02, x + 0.14, stone, z1 + e + 0.05, L.beam); }
    k.box(x0 - e - 0.02, stone, z0 - e, x1 + e + 0.02, floor, z1 + e + 0.02, L.beam);
    k.walls(x0 - e, z0 - e, x1 + e, z1 + e, floor, eave, L.up, L.upC, 0.86);
    for (const x of [x0 - e + 0.07, W / 2, x1 + e - 0.07]) k.solid([P(x - 0.07, floor, z1 + e + 0.012), P(x + 0.07, floor, z1 + e + 0.012), P(x + 0.07, eave, z1 + e + 0.012), P(x - 0.07, eave, z1 + e + 0.012)], L.beam);
    // the wardens' lights
    k.open('win', 'S', x0 - e, z0 - e, x1 + e, z1 + e, (x1 - x0 + 2 * e) * (left ? 0.74 : 0.26), floor + 0.1, true);
    for (const side of ['E', 'W'] as const) k.open('win', side, x0 - e, z0 - e, x1 + e, z1 + e, (z1 - z0) / 2 + e, floor + 0.1, true);
    const ov = 0.18, a = x0 - e - ov, b = x1 + e + ov, f = z1 + e + ov, g = z0 - e - ov;
    k.spire(x0 - e, z0 - e, x1 + e, z1 + e, eave, rise, L.roof, L.roofC, ov);
    // the boards under the eaves
    for (const [px, pz, qx, qz] of [[a, f, b, f], [b, f, b, g], [a, g, a, f]]) k.solid([P(px, eave - 0.09, pz), P(qx, eave - 0.09, qz), P(qx, eave, qz), P(px, eave, pz)], L.beam);
    const cx = W / 2, cz = (z0 + z1) / 2;
    k.box(cx - 0.04, eave + rise - 0.12, cz - 0.04, cx + 0.04, eave + rise + 0.3, cz + 0.04, '#2c2325');
  },
};
