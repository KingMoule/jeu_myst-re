/** A great old tree of the town: the only green thing taller than a house of one storey. */
import type { Kit, KitDef } from '../kit';

type V3 = [number, number, number];
const GREENS = ['#4f8f3a', '#5a9a3e', '#478438'];
const lin = (v: number) => Math.pow(v / 255, 2.2);
/** The same greens at the crown's top, a little lighter. */
const TOP: Record<string, V3> = Object.fromEntries(GREENS.map((c) => [c, [1, 3, 5].map((i) => Math.min(1, lin(parseInt(c.slice(i, i + 2), 16)) * 1.16)) as V3]));

/** A mass of leaves: six-sided, its shoulders sloping in to a flat top, its underside in shade. At most 84 vertices. */
function mass(k: Kit, x: number, y: number, z: number, r: number, h: number, c: string, turn: number) {
  // rings from the bottom up: how wide, how high
  const ring = [[0.74, 0], [1, 0.34], [0.7, 0.88]], n = 6;
  const at = (j: number, i: number): V3 => { const a = turn + (i / n) * Math.PI * 2; return k.p(x + Math.sin(a) * r * ring[j][0], y + h * ring[j][1], z + Math.cos(a) * r * 0.9 * ring[j][0]); };
  for (let i = 0; i < n; i++) {
    const a = turn + ((i + 0.5) / n) * Math.PI * 2, s = 0.9 + 0.1 * Math.cos(a) - 0.06 * Math.sin(a), u = i * r;
    if (Math.cos(a) > -0.3) k.stuff('turf', [at(0, i), at(0, i + 1), at(1, i + 1), at(1, i)], u, u + r, 0, h * 0.4, c, s * 0.6, s * 0.8);
    k.stuff('turf', [at(1, i), at(1, i + 1), at(2, i + 1), at(2, i)], u, u + r, h * 0.4, h, c, s * 0.84, s);
  }
  for (const i of [0, 2, 4]) k.tri('turf', [at(2, i), at(2, i + 1), at(2, i + 2)], [[0.2 + i, 1], [0.8 + i, 1.4], [0.3 + i, 1.8]], TOP[c]);
  k.tri('turf', [at(2, 0), at(2, 2), at(2, 4)], [[0, 2], [1, 2], [0.5, 2.8]], TOP[c]);
}

/** An oak: a thick short trunk with its roots showing, and a wide crown of a few masses, no two trees with the same. */
export const oak: KitDef = {
  max: 600,
  sizes: [[1, 1]],
  // (its crown; kittown.ts opens the porthole behind it as behind a house)
  hides: { 1: 4.4 },
  build(k, W, D, rnd, spec) {
    // (a great one's trunk stays within its tile, or nearly)
    const q = spec.opt?.great ? 1.5 : 1, wide = q > 1 ? 1.32 : 1, cx = W / 2, cz = D / 2, bark = ['#6b4a30', '#74523a', '#5f432e'][rnd(3)], lean = (rnd(5) - 2) * 0.03, t = (0.21 + rnd(3) * 0.02) * wide, fork = 1.55 * q;
    // the trunk, wider at the foot, seen from the south, the east and the west
    const P = (sx: number, sz: number, w: number, y: number): V3 => k.p(cx + sx * w + (lean * y) / fork, y, cz + sz * w);
    for (const [ax, az, bx, bz, s] of [[-1, 1, 1, 1, 1], [1, 1, 1, -1, 0.7], [-1, -1, -1, 1, 0.8]]) {
      k.stuff('log', [P(ax, az, t * 1.75, 0), P(bx, bz, t * 1.75, 0), P(bx, bz, t, 0.42), P(ax, az, t, 0.42)], 0, 0.7, 0, 0.42, bark, s * 0.72, s * 0.9);
      k.stuff('log', [P(ax, az, t, 0.42), P(bx, bz, t, 0.42), P(bx, bz, t * 0.9, fork), P(ax, az, t * 0.9, fork)], 0, 0.5, 0.42, fork, bark, s * 0.9, s * 0.62);
    }
    // one bough on each side, into the leaves
    for (const s of [-1, 1]) k.beam([cx + lean, (1.1 + rnd(3) * 0.08) * q, cz + 0.12], [cx + s * 0.72 * q, 1.75 * q, cz + 0.12], 0.065 * wide, bark);
    // the crown: a mass to each side, one towards the viewer, the highest at the back
    const j = (n: number) => (rnd(7) - 3) * n, g = rnd(3), c = (i: number) => GREENS[(g + i) % 3], x = cx + lean, big = rnd(2) ? 1 : -1;
    const leaves = (dx: number, y: number, dz: number, r: number, h: number, i: number) => mass(k, x + dx * q, y * q, cz + dz * q, r * q, h * q, c(i), rnd(6) * 0.17);
    leaves(j(0.05), 2.3 + j(0.04), -0.3, 1.16 + rnd(4) * 0.03, 1.45 + rnd(4) * 0.05, 1);
    leaves(-big * 0.62, 1.95 + j(0.04), -0.02, 0.76 + rnd(3) * 0.02, 1.25 + rnd(3) * 0.05, 0);
    leaves(big * 0.66, 1.75 + j(0.05), 0.06, 0.7 + rnd(3) * 0.02, 1.15 + rnd(3) * 0.05, 2);
    leaves(big * 0.12 + j(0.05), 1.62 + j(0.03), 0.42, 0.84 + rnd(3) * 0.03, 1.1 + rnd(3) * 0.05, 0);
    // a crown this old has more boughs: low ones reaching out, one breaking its round top
    if (q > 1) {
      leaves(-big * 0.98, 1.5, 0.3, 0.52, 0.8, 1);
      leaves(big * 1.0, 1.42, 0.34, 0.5, 0.76, 1);
      leaves(big * 0.5, 2.85, -0.1, 0.62, 0.8, 2);
    }
  },
};
