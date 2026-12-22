import type { Kit, KitDef } from '../kit';
import { barrel, crate } from '../things';

/** The shoulders of a round arch between two piers: three facets a side, up to a level line at `y1`. 36 vertices. */
function arch(k: Kit, a: number, b: number, y0: number, y1: number, z: number, c: string) {
  const m = (a + b) / 2, r = m - a, top = y1 - 0.12, P = (p: number[], y = p[1]) => k.p(p[0], y, z);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const q = [i, i + 1].map((j) => { const t = (j / 3) * (Math.PI / 2); return [m + s * r * Math.cos(t), y0 + (top - y0) * Math.sin(t)]; }), [u, v] = s < 0 ? q : [q[1], q[0]];
    k.solid([P(u), P(v), P(v, y1), P(u, y1)], c, 0.94);
  }
}

/**
 * An upper hall on stone arches with stalls in them, and a small clock turret on the ridge. The arches are deep and
 * dark behind the goods: never pale blanks.
 */
export const market: KitDef = {
  max: 1460,
  sizes: [[9, 6], [7, 6]],
  hides: { 2: 3 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, g = 1.7, top = 2.95, z0 = 0.1, n = W > 8 ? 5 : 3, mid = n >> 1, pier = 0.2, bay = (W - 2 * pier) / n, dark = '#4a4038', inner = D - 1.5, stone = '#c9bdae';
    // the open ground floor: a dark flagged walk, and behind it the wall of the store rooms
    k.walls(0.05, z0, W - 0.05, inner, 0, g, L.low, L.lowC, 0.7, 'S');
    k.walls(0.05, z0, W - 0.05, inner, 0, g, L.low, dark, 0.6, 'NEW');
    k.solid([k.p(0, 0.05, D), k.p(W, 0.05, D), k.p(W, 0.05, inner), k.p(0, 0.05, inner)], dark, 0.9);
    k.box(-0.05, 0, D, W + 0.05, 0.1, D + 0.12, L.stone);
    for (let i = 0; i <= n; i++) { const x = pier + i * bay; k.walls(x - pier, D - 0.42, x + pier, D, 0, g, 'ashlar', stone, 0.72, 'N'); k.solid([k.p(x - pier - 0.03, 0.86, D + 0.02), k.p(x + pier + 0.03, 0.86, D + 0.02), k.p(x + pier + 0.03, 0.96, D + 0.02), k.p(x - pier - 0.03, 0.96, D + 0.02)], L.stone); }
    for (let i = 0; i < n; i++) arch(k, pier * 2 + i * bay, (i + 1) * bay, 0.95, g, D - 0.02, stone);
    // the hall over it
    k.box(-0.08, g - 0.04, z0, W + 0.08, g + 0.1, D + 0.1, L.stone);
    k.walls(0, z0, W, D, g + 0.1, top, L.up, L.upC, 0.92);
    k.frame(0, z0, W, D, g + 0.1, top, L.beam);
    const rise = L.pitch * D * 0.42, ridge = 0.55, hip = D * 0.42;
    k.roof(0, z0, W, D, top, rise, L.roof, L.roofC, { ridge, back: top - 0.35, over: 0.22, hipL: hip, hipR: hip, board: L.beam, sag: 0.06, mend: true });
    for (let i = 0; i < n; i++) k.open(i === mid ? 'winArch' : 'winBig', 'S', 0, z0, W, D, pier + (i + 0.5) * bay, g + (i === mid ? 0.16 : 0.34), true, 0.95);
    for (const s of ['E', 'W'] as const) k.open('win', s, 0, z0, W, D, D / 2, g + 0.4, true);
    // the clock turret
    const x = W / 2, z = z0 + (D - z0) * ridge, y = top + rise - 0.35, r = 0.4;
    k.walls(x - r, z - r, x + r, z + r, y, y + 1.05, 'plank', '#8a6242', 0.9);
    k.solid([k.p(x - 0.27, y + 0.44, z + r + 0.02), k.p(x + 0.27, y + 0.44, z + r + 0.02), k.p(x + 0.27, y + 0.96, z + r + 0.02), k.p(x - 0.27, y + 0.96, z + r + 0.02)], '#e8dcb8');
    k.beam([x, y + 0.69, z + r + 0.03], [x, y + 0.9, z + r + 0.03], 0.025, '#2c2325');
    k.beam([x, y + 0.69, z + r + 0.03], [x + 0.15, y + 0.62, z + r + 0.03], 0.025, '#2c2325');
    k.spire(x - r, z - r, x + r, z + r, y + 1.05, 0.75, L.roof, L.roofC, 0.14);
    // under the arches: goods in every bay but the door's, cloth over the two ends
    const goods = [['#c9843c', '#7a9a4a', '#b0453a', '#d8b860'], ['#8a7a9a', '#d8b860', '#a8584a', '#cfc4a8']];
    k.open('door2', 'S', 0, z0, W, inner, pier + (mid + 0.5) * bay, 0.05);
    k.pool(pier + (mid + 0.5) * bay, D + 0.3, 1.2);
    for (let i = 0; i < n; i++) {
      const a = pier * 2 + i * bay, b = (i + 1) * bay;
      if (i === mid) continue;
      if (i === 0 || i === n - 1) { k.awning(i ? 'awnGrn' : 'awnRed', a - 0.2, b + 0.2, D + 0.04, g - 0.12, 0.85); k.counter(a, b, D + 0.2, goods[i ? 1 : 0]); }
      if (spec.service && (i === 0 || i === n - 1)) continue;
      if ((i + rnd(2)) % 2) { crate(k, a + 0.05, D - 0.55, 0.46); crate(k, a + 0.58, D - 0.45, 0.36); }
      else { barrel(k, a + 0.25, D - 0.3); barrel(k, a + 0.7, D - 0.34); }
    }
    k.sign(pier + mid * bay, g + 0.05, D, spec.opt?.mark ?? '#efae4b');
  },
};
