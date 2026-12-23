/**
 * What makes an opening in the wall a gate. The way runs along z and the wall along x; the front (z = D) is the outer
 * side. `opt.mark: 'shut'` (a gate of the plan with `shut`) builds the walled-up one instead.
 */
import type { Kit, KitDef, Rnd } from '../kit';

const IRON = '#2c2325';
type V3 = [number, number, number];

/** A lamp standing at (x, y, z), its glass towards the front: it glows at night and lights the ground under it. */
export function lamp(k: Kit, x: number, y: number, z: number) {
  k.box(x - 0.14, y, z - 0.12, x + 0.14, y + 0.34, z + 0.12, '#ffd27a');
  k.box(x - 0.17, y + 0.34, z - 0.14, x + 0.17, y + 0.4, z + 0.14, IRON);
  const g = [k.p(x - 0.13, y + 0.02, z + 0.126), k.p(x + 0.13, y + 0.02, z + 0.126), k.p(x + 0.13, y + 0.32, z + 0.126), k.p(x - 0.13, y + 0.32, z + 0.126)];
  for (const i of [0, 1, 2, 0, 2, 3]) k.panes.push(...g[i]);
  k.halo([k.p(x - 0.6, y - 0.45, z + 0.15), k.p(x + 0.6, y - 0.45, z + 0.15), k.p(x + 0.6, y + 0.75, z + 0.15), k.p(x - 0.6, y + 0.75, z + 0.15)]);
  k.pool(x, z + 0.3);
}

/** The way closed for good: the two old hinge stones, and between them an arch of paler, newer stone. */
function walledUp(k: Kit, W: number, z: number, rnd: Rnd) {
  const L = k.spec.look, t = 0.24, a = 0.45, b = W - 0.45, n = 6, spring = 1.15, rise = Math.min(0.85, (b - a) * 0.32), mid = W / 2, R = (b - a) / 2;
  const x = (i: number) => mid - R * Math.cos((Math.PI * i) / n), y = (i: number) => spring + rise * Math.sin((Math.PI * i) / n);
  // a point of the arch, `out` beyond its inner curve, at depth d from the wall's middle
  const A = (i: number, out: number, d: number): V3 => k.p(mid - (R + out) * Math.cos((Math.PI * i) / n), spring + (rise + out) * Math.sin((Math.PI * i) / n), z + d);
  for (let i = 0; i < n; i++) {
    const f = t - 0.07, u = i * 0.5, v = u + x(i + 1) - x(i), h = Math.max(y(i), y(i + 1)), tint = ['#e2dac6', '#d6ccb6', '#e9e1cf'][rnd(3)];
    k.stuff('ashlar', [k.p(x(i), 0, z + f), k.p(x(i + 1), 0, z + f), A(i + 1, 0, f), A(i, 0, f)], u, v, 0, h, '#cdc3ae', 0.84, 1);
    k.stuff('ashlar', [k.p(x(i + 1), 0, z - f), k.p(x(i), 0, z - f), A(i, 0, -f), A(i + 1, 0, -f)], v, u, 0, h, '#cdc3ae', 0.84, 1);
    // the arch's own stones: both faces, and their backs seen from above
    k.solid([A(i, 0, t), A(i + 1, 0, t), A(i + 1, 0.32, t), A(i, 0.32, t)], tint);
    k.solid([A(i + 1, 0, -t), A(i, 0, -t), A(i, 0.32, -t), A(i + 1, 0.32, -t)], tint);
    // (pale: this crown is what the camera sees of a wall that runs away from it)
    k.solid([A(i, 0.32, t), A(i + 1, 0.32, t), A(i + 1, 0.32, -t), A(i, 0.32, -t)], tint, 0.95);
    // the joint between one stone and the next
    if (i) k.beam([x(i), y(i), z + t + 0.008], [mid - (R + 0.32) * Math.cos((Math.PI * i) / n), spring + (rise + 0.32) * Math.sin((Math.PI * i) / n), z + t + 0.008], 0.022, '#6d655a');
  }
  // the blocks left over when it was closed, still lying at its foot on both sides
  for (const d of [1, -1]) for (let i = 0; i < 3; i++) { const bx = a + 0.15 + ((b - a - 0.75) * (i + rnd(3) * 0.3)) / 2.6, bz = z + d * (0.52 + rnd(3) * 0.08), bh = 0.16 + rnd(3) * 0.06; k.box(bx, 0, bz - 0.15, bx + 0.42, bh, bz + 0.15, ['#e2dac6', '#d6ccb6', '#e9e1cf'][rnd(3)]); }
  for (const [px, s] of [[0.15, 1], [W - 0.15, -1]]) {
    k.walls(px - 0.27, z - 0.36, px + 0.27, z + 0.36, 0, 1.45, L.low, L.lowC, 0.75);
    k.box(px - 0.31, 1.45, z - 0.4, px + 0.31, 1.57, z + 0.4, L.stone);
    // the pins the leaves once hung from
    for (const h of [0.35, 1.05]) k.solid([k.p(px + s * 0.27 - 0.07, h, z + 0.37), k.p(px + s * 0.27 + 0.07, h, z + 0.37), k.p(px + s * 0.27 + 0.07, h + 0.14, z + 0.37), k.p(px + s * 0.27 - 0.07, h + 0.14, z + 0.37)], IRON);
  }
}

/** How a great leaf hangs, at the gate's end `i` of a way W wide: from (x, z), along (dx, dz), `len` long. In the gate's own frame. */
export function greatLeaf(W: number, z: number, i: number, degrees: number) {
  const s = i ? -1 : 1, a = (degrees * Math.PI) / 180;
  // (hung from the wall's side of the post, clear of the way, and opening inwards)
  return { x: i ? W + 0.1 : -0.1, z: z - 0.45, dx: s * Math.cos(a), dz: -Math.sin(a), len: W / 2 - 0.3 };
}
const LEAF_H = 2;
/** Rust, and the smith's new iron: what a leaf wears by how far it is mended (`KitOpt.stage`). */
const RUST = '#cf6a2e', NEW_IRON = '#c6d0da';
/**
 * One great leaf: upright planks between two ledges, a brace across, iron straps. `sag`: its upper hinge is gone, its far end
 * is on the ground, and a beam holds it. `stage` 1: weathered, its straps rusted; 2: new wood, bright bands over its whole width.
 */
function hang(k: Kit, W: number, z: number, i: number, degrees: number, sag: boolean, rnd: Rnd, stage?: 0 | 1 | 2) {
  const L = greatLeaf(W, z, i, degrees), foot = sag ? 0.36 : 0.12, drop = sag ? foot / L.len : 0, wood = sag ? '#80593a' : stage === 1 ? '#7d6650' : stage === 2 ? '#b47a42' : '#8f653f';
  const strap = stage === 1 ? RUST : stage === 2 ? NEW_IRON : IRON, ledge = stage === 1 ? '#8c755c' : stage === 2 ? '#c8935a' : '#a3774c', wide = stage === 2 ? 0.035 : 0;
  // q along the leaf from its hinges, y up it, f out of its face; a hanging leaf turns about its lower hinge
  const P = (q: number, y: number, f = 0): V3 => {
    const along = q + drop * y, up = foot + y - drop * q;
    return k.p(L.x + L.dx * along - L.dz * f, up, L.z + L.dz * along + L.dx * f);
  };
  const t = 0.045, l = L.len, top = (q: number) => LEAF_H - 0.3 * (q / l);
  // a face on the side f, its corners in the order seen from there, whichever way the gate opens
  const quad = (f: number, a: number, b: number, y0: number, y1: number, c: string) => { const [u, v] = f > 0 ? [a, b] : [b, a]; k.solid([P(u, y0, f), P(v, y0, f), P(v, y1, f), P(u, y1, f)], c); };
  for (const f of [t, -t]) {
    const out = (d: number) => f + Math.sign(f) * d, [u, v] = f > 0 ? [0, l] : [l, 0];
    k.stuff('plank', [P(u, 0, f), P(v, 0, f), P(v, top(v), f), P(u, top(u), f)], u, v, 0, LEAF_H, wood, 0.8, 1.05);
    for (const y of [0.28, 1.36]) { quad(out(0.012), 0, l, y, y + 0.16, ledge); quad(out(0.022), 0, l * (wide ? 1 : stage === 1 ? 0.8 : 0.62), y + 0.05 - wide, y + 0.11 + wide, strap); }
    // the brace, from the foot at the hinges to the head at the far end
    const w = 0.15, b = out(0.01), B: V3[] = [P(0.04, 0.44, b), P(0.04 + w, 0.44, b), P(l - 0.04, 1.36, b), P(l - 0.04 - w, 1.36, b)];
    k.solid(f > 0 ? B : [B[1], B[0], B[3], B[2]], stage === 1 ? '#6f5a46' : stage === 2 ? '#d6a066' : '#97704a');
  }
  // (new: its head is bound in iron too, which is most of what is seen of a leaf folded along the wall)
  k.solid([P(0, top(0), t), P(l, top(l), t), P(l, top(l), -t), P(0, top(0), -t)], stage === 2 ? NEW_IRON : stage === 1 ? '#93795c' : '#b08658');
  k.solid([P(l, 0, t), P(l, 0, -t), P(l, top(l), -t), P(l, top(l), t)], '#6d4c31');
  if (!sag) return;
  // the beam that holds it, from the ground up to the upper ledge, on the side that is seen
  const side = k.p(L.x - L.dz, 0, L.z + L.dx)[2] > k.p(L.x, 0, L.z)[2] ? 1 : -1, u = l * (0.52 + rnd(3) * 0.03);
  const G = (q: number, y: number, f: number): V3 => k.p(L.x + L.dx * q - L.dz * f * side, y, L.z + L.dz * q + L.dx * f * side);
  const v = [G(u, 0, 0.62), G(u + 0.16, 0, 0.62), G(u + 0.16, 1.3, 0.12), G(u, 1.3, 0.12)], w = [G(u + 0.16, 0, 0.62), G(u + 0.16, 0, 0.5), G(u + 0.16, 1.3, 0.02), G(u + 0.16, 1.3, 0.12)];
  for (const [q, s] of [[v, 1], [w, 0.7]] as const) { k.solid(q, '#c19a66', s); k.solid([q[1], q[0], q[3], q[2]], '#c19a66', s); }
}

/** Two stout posts either side of the way, a lamp on one, a sign board on the other, the two leaves folded back. No arch, no tower. */
export const gateposts: KitDef = {
  max: 500,
  sizes: [[3, 1], [5, 1], [4, 1]],
  hides: { 1: 2 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, z = D / 2;
    if (spec.opt?.mark === 'shut') return walledUp(k, W, z, rnd);
    const lit = rnd(2), great = spec.opt?.leaves, tall = [1.7, 1.78][rnd(2)] + (great ? 0.75 : 0), ends = [0.18, W - 0.18], len = Math.min(1.5, 0.75 + W * 0.14);
    ends.forEach((x, i) => {
      const s = i ? -1 : 1;
      k.box(x - 0.29, 0, z - 0.33, x + 0.29, 0.34, z + 0.33, L.stone);
      k.box(x - 0.19, 0.34, z - 0.19, x + 0.19, tall, z + 0.19, L.beam);
      k.box(x - 0.24, tall, z - 0.24, x + 0.24, tall + 0.1, z + 0.24, IRON);
      if (great) return hang(k, W, z, i, great[i], spec.opt?.sag === i, rnd, spec.opt?.stage);
      // the leaf, folded right back along the wall's inner side: it stands over the wall's own tiles, never over the way
      const swing = ((170 + rnd(5)) * Math.PI) / 180, x0 = x - s * 0.1, z0 = z - 0.36, dx = s * Math.cos(swing) * len, dz = -Math.sin(swing) * len;
      k.strip('plank', x0, z0, x0 + dx, z0 + dz, 1.08, '#94693f', 0.08);
      const ox = (-dz / len) * 0.015, oz = (dx / len) * 0.015;
      for (const h of [0.28, 0.9]) for (const f of [1, -1]) {
        const P = (q: number, y: number) => k.p(x0 + dx * q + ox * f, y, z0 + dz * q + oz * f), q0 = f > 0 ? 0 : 0.9, q1 = 0.9 - q0;
        k.solid([P(q0, h), P(q1, h), P(q1, h + 0.09), P(q0, h + 0.09)], IRON);
      }
    });
    // lamp and sign face south whichever way the gate is turned: each stands in a frame turned back
    const facing = (x: number, f: () => void) => k.at(x - 0.5, z - 0.5, 1, 1, 4 - (spec.turn ?? 0), f);
    facing(ends[lit], () => lamp(k, 0.5, tall + 0.1, 0.5));
    facing(ends[1 - lit], () => {
      k.box(0.08, 1.02, 0.71, 0.92, 1.52, 0.8, '#b08658');
      for (let i = 0; i < 3; i++) { const u = 0.16 + rnd(3) * 0.04, q = 0.84 - rnd(4) * 0.06, v = 1.38 - i * 0.13; k.solid([k.p(u, v, 0.806), k.p(q, v, 0.806), k.p(q, v + 0.055, 0.806), k.p(u, v + 0.055, 0.806)], '#3c2a1e'); }
    });
  },
};
