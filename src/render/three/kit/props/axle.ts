/** The town's landmark (ruling A5): seen on arrival, taller than a person. */
import type { KitDef } from '../kit';

type V3 = [number, number, number];
const WOOD = '#7d5a3c', PALE = '#d3a870', IRON = '#4a4446';

/**
 * The axle that broke, upright in a ring of stones: one wheel still on its upper end, tilted, so that it is seen
 * spokes and all from above; the length that snapped off leans on it, its torn end pale.
 */
export const axle: KitDef = {
  max: 480,
  sizes: [[1, 1], [2, 2]],
  hides: { 1: 2 },
  build(k, W, D, rnd, spec) {
    const cx = W / 2, cz = D / 2, stone = spec.look.stone, turn = rnd(8) * 0.08;
    // the ring of stones, uneven
    const ring = (i: number, r: number, y: number): V3 => { const a = (i / 7) * Math.PI * 2 + turn; return k.p(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r); };
    for (let i = 0; i < 7; i++) {
      const h = 0.28 + rnd(4) * 0.07, s = 0.86 + rnd(4) * 0.06;
      k.solid([ring(i, 0.74, 0), ring(i + 1, 0.74, 0), ring(i + 1, 0.62, h), ring(i, 0.62, h)], stone, s * 0.8);
      k.solid([ring(i, 0.62, h), ring(i + 1, 0.62, h), ring(i + 1, 0.08, h + 0.09), ring(i, 0.08, h + 0.09)], stone, s);
    }
    // the axle: a squared beam, ironed where the wheel turned
    const H = 3.5, t = 0.17;
    k.pile(cx - t, cz - t, cx + t, cz + t, 0.25, H, 'plank', WOOD);
    for (const y of [1.08, 2.4]) k.walls(cx - t - 0.035, cz - t - 0.035, cx + t + 0.035, cz + t + 0.035, y, y + 0.19, 'plaster', IRON);
    // the wheel, leaning towards whoever arrives
    const R = 1.05, r = 0.81, tilt = 0.42, n = 12, at = (a: number, q: number, up: number): V3 => k.p(cx + Math.sin(a) * q, H + up - Math.cos(a) * q * tilt, cz + Math.cos(a) * q * 0.92 + up * 0.3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + turn, b = ((i + 1) / n) * Math.PI * 2 + turn;
      k.solid([at(a, R, 0.14), at(b, R, 0.14), at(b, r, 0.14), at(a, r, 0.14)], '#a87a50', i % 2 ? 1 : 0.92);
      k.solid([at(a, R, -0.04), at(b, R, -0.04), at(b, R, 0.14), at(a, R, 0.14)], IRON);
    }
    // eight spokes, each its own length from the hub
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + turn + 0.2, c = Math.cos(a) * 0.065, s = Math.sin(a) * 0.065, e = (d: number, f: number): V3 => { const x = Math.sin(a) * r * d + c * f, z = Math.cos(a) * r * d - s * f; return k.p(cx + x, H + 0.12 - z * tilt, cz + z * 0.92 + 0.036); };
      k.solid([e(0.1, 1), e(0.1, -1), e(1, -1), e(1, 1)], '#8a6240', i % 2 ? 1 : 0.9);
    }
    k.box(cx - 0.19, H - 0.03, cz - 0.15, cx + 0.19, H + 0.3, cz + 0.24, IRON);
    // the length that broke off, leaning on it
    const foot = [cx + 0.84, cz + 0.42], head = [cx + 0.28, cz + 0.15], w = 0.15, B = (p: number[], y: number, dx: number, dz: number): V3 => k.p(p[0] + dx * w, y, p[1] + dz * w);
    k.solid([B(foot, 0, -1, 1), B(foot, 0, 1, 1), B(head, 1.58, 1, 1), B(head, 1.77, -1, 1)], WOOD, 0.95);
    k.solid([B(foot, 0, 1, 1), B(foot, 0, 1, -1), B(head, 1.83, 1, -1), B(head, 1.58, 1, 1)], WOOD, 0.8);
    k.solid([B(head, 1.77, -1, 1), B(head, 1.58, 1, 1), B(head, 1.83, 1, -1), B(head, 2.01, -1, -1)], PALE);
  },
};
