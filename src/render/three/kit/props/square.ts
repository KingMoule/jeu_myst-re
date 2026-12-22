/** What stands on the two squares and is looked at. */
import type { Kit, KitDef } from '../kit';

type P = [x: number, y: number, z: number];
/** A flat face of one colour: bottom-left, bottom-right, top-right, top-left as seen (a triangle: the first three). */
const flat = (k: Kit, c: string, ...v: P[]) => k.solid(v.map((q) => k.p(...q)), c);

/** Two stones, a roof on two posts, bucket and rope. */
export const well: KitDef = {
  max: 420,
  sizes: [[2, 2]],
  hides: { 1: 1.2 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, cx = W / 2, x0 = cx - 0.6, x1 = cx + 0.6, z0 = 0.55, z1 = D - 0.4, h = 0.55, top = h + 0.1;
    // the square mouth: brindled curb under a pale coping, dark water down in it
    k.walls(x0, z0, x1, z1, 0, h, 'brindle', '#9c8f84', 0.72, 'N');
    const ax = x0 - 0.07, bx = x1 + 0.07, az = z0 - 0.07, bz = z1 + 0.07, t = 0.2;
    for (const [p, q, r, s] of [[ax, bx, bz - t, bz], [ax, bx, az, az + t], [ax, ax + t, az + t, bz - t], [bx - t, bx, az + t, bz - t]]) flat(k, L.stone, [p, top, s], [q, top, s], [q, top, r], [p, top, r]);
    flat(k, '#877d77', [ax, h - 0.02, bz], [bx, h - 0.02, bz], [bx, top, bz], [ax, top, bz]);
    flat(k, '#4a4340', [ax + t, 0.4, az + t], [bx - t, 0.4, az + t], [bx - t, top, az + t], [ax + t, top, az + t]);
    flat(k, '#1d2c36', [ax + t, 0.4, bz - t], [bx - t, 0.4, bz - t], [bx - t, 0.4, az + t], [ax + t, 0.4, az + t]);
    const gx = x0 + 0.25 + rnd(8) * 0.08, gz = z0 + 0.55 + rnd(4) * 0.05;
    flat(k, '#4f7485', [gx, 0.41, gz], [gx + 0.26, 0.41, gz], [gx + 0.3, 0.41, gz - 0.08], [gx + 0.04, 0.41, gz - 0.08]);
    // two posts, the windlass between them, and the bucket on its rope
    const zm = (z0 + z1) / 2, px = 0.73;
    for (const s of [-px, px]) {
      k.box(cx + s - 0.13, 0, zm - 0.14, cx + s + 0.13, 0.16, zm + 0.14, L.stone);
      k.post(cx + s, zm, 1.66, L.beam, 0.065);
    }
    k.box(cx - px, 1.14, zm - 0.06, cx + px, 1.25, zm + 0.06, '#9c6c42');
    k.box(cx + px + 0.07, 0.96, zm - 0.03, cx + px + 0.13, 1.24, zm + 0.03, '#2c2325');
    const u = cx - 0.22 + rnd(8) * 0.06, y = 0.74 + rnd(4) * 0.04;
    flat(k, '#e8d8a8', [u - 0.022, y + 0.26, zm + 0.07], [u + 0.022, y + 0.26, zm + 0.07], [u + 0.022, 1.2, zm + 0.07], [u - 0.022, 1.2, zm + 0.07]);
    k.skinBox('barrel', u - 0.14, y, zm - 0.03, u + 0.14, y + 0.27, zm + 0.2, '#3a2a1e');
    k.roof(cx - 0.75, zm - 0.27, cx + 0.75, zm + 0.23, 1.64, 0.33, L.roof, L.roofC, { over: 0.11, gable: 'plank', gableC: L.beam, board: L.beam, boardW: 0.08 });
  },
};

/** A standing stone with lines cut in it. */
export const readstone: KitDef = {
  max: 200,
  sizes: [[1, 1]],
  hides: { 1: 1.2 },
  build(k, W, D, rnd, spec) {
    const cx = W / 2, zf = D * 0.7, zb = zf - 0.22, lean = (rnd(5) - 2) * 0.02, y1 = 1.1 + rnd(5) * 0.025, peak = y1 + 0.17;
    const stone = '#b4aaa2', a = cx - 0.3, b = cx + 0.3, c = cx - 0.25 + lean, d = cx + 0.25 + lean, m = cx + lean + (rnd(3) - 1) * 0.07;
    k.box(cx - 0.4, 0, zb - 0.1, cx + 0.4, 0.11, zf + 0.12, spec.look.stone);
    flat(k, stone, [a, 0.11, zf], [b, 0.11, zf], [d, y1, zf], [c, y1, zf]);
    flat(k, stone, [c, y1, zf], [d, y1, zf], [m, peak, zf]);
    flat(k, '#7b726e', [b, 0.11, zf], [b, 0.11, zb], [d, y1, zb], [d, y1, zf]);
    flat(k, '#8d837e', [a, 0.11, zb], [a, 0.11, zf], [c, y1, zf], [c, y1, zb]);
    flat(k, '#d0c8be', [c, y1, zf], [m, peak, zf], [m, peak, zb], [c, y1, zb]);
    flat(k, '#c2b9b0', [m, peak, zf], [d, y1, zf], [d, y1, zb], [m, peak, zb]);
    // the cut lines, each broken somewhere of its own
    const cut = (u0: number, u1: number, v: number) => flat(k, '#40373c', [u0, v, zf + 0.012], [u1, v, zf + 0.012], [u1, v + 0.055, zf + 0.012], [u0, v + 0.055, zf + 0.012]);
    for (let i = 0; i < 6; i++) {
      const v = 0.26 + i * 0.14, l = cx - 0.21 + rnd(3) * 0.03 + lean * (v / y1), r = l + 0.36 + rnd(4) * 0.02, g = l + 0.08 + rnd(8) * 0.027;
      cut(l, g, v);
      cut(g + 0.06, r, v);
    }
    cut(m - 0.05, m + 0.05, y1 + 0.02);
    const s = rnd(2) ? 0.3 : -0.42;
    k.box(cx + s, 0, zf + 0.1, cx + s + 0.13, 0.12, zf + 0.23, '#8f857f');
  },
};

/** A post with four boards that point four ways, and the stump of a fifth: sawn off clean, nobody says why (voice.md). */
export const fingerpost: KitDef = {
  max: 220,
  sizes: [[1, 1]],
  hides: { 1: 1.6 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, cx = W / 2, cz = D * 0.55;
    k.box(cx - 0.2, 0, cz - 0.18, cx + 0.2, 0.14, cz + 0.18, L.stone);
    k.post(cx, cz, 1.78, L.beam, 0.065);
    k.spire(cx - 0.08, cz - 0.08, cx + 0.08, cz + 0.08, 1.78, 0.18, L.roof, L.roofC, 0.04);
    // degrees round from east, towards the south; from the top down, so that neighbours part left and right
    const ways = [0, 180, -38, 142, 218], heights = [1.54, 1.31, 1.08, 0.85, 0.62], turn = rnd(5);
    for (let i = 0; i < 5; i++) {
      const way = ((ways[(i + turn) % 5] + rnd(5) * 4 - 8) * Math.PI) / 180, dx = Math.cos(way), dz = Math.sin(way), right = dx > 0;
      // the face turns to the south, where the looker is
      const nx = right ? -dz : dz, nz = right ? dx : -dx, y = heights[i], h = 0.18, long = 0.44 + rnd(4) * 0.03, tip = long + 0.12;
      const at = (l: number, v: number, o = 0.075): P => [cx + dx * l + nx * o, v, cz + dz * l + nz * o];
      if (i === 2) {
        // the stump: short, square, its end grain pale and fresh towards the looker
        const u = right ? 1 : -1, x0 = cx + u * 0.04, x1 = cx + u * 0.3, lo = Math.min(x0, x1), hi = Math.max(x0, x1);
        k.box(lo, y, cz + 0.02, hi, y + h, cz + 0.12, '#a98a5c');
        flat(k, '#fff0c4', [hi - (right ? 0.05 : hi - lo), y, cz + 0.126], [right ? hi : lo + 0.05, y, cz + 0.126], [right ? hi : lo + 0.05, y + h, cz + 0.126], [hi - (right ? 0.05 : hi - lo), y + h, cz + 0.126]);
        continue;
      }
      const wood = ['#dcc08c', '#cfae78', '#e4cf9e'][rnd(3)], l0 = right ? 0.02 : long, l1 = right ? long : 0.02;
      flat(k, wood, at(l0, y), at(l1, y), at(l1, y + h), at(l0, y + h));
      if (right) flat(k, wood, at(long, y), at(tip, y + h / 2), at(long, y + h));
      else flat(k, wood, at(tip, y + h / 2), at(long, y), at(long, y + h));
      flat(k, '#f0deb4', at(l0, y + h), at(l1, y + h), at(l1, y + h, 0.02), at(l0, y + h, 0.02));
      const q0 = right ? 0.13 : long - 0.07, q1 = right ? long - 0.07 : 0.13;
      flat(k, '#5a4030', at(q0, y + 0.065, 0.085), at(q1, y + 0.065, 0.085), at(q1, y + 0.115, 0.085), at(q0, y + 0.115, 0.085));
    }
  },
};

/** A bench with a back. */
export const seat: KitDef = {
  max: 130,
  sizes: [[2, 1]],
  hides: { 1: 0.6 },
  build(k, W, D, rnd) {
    const x0 = 0.14 + rnd(8) * 0.014, x1 = W - 0.14 - rnd(8) * 0.014, z = D * 0.42, back = 0.86 + rnd(5) * 0.012;
    const wood = ['#a8764a', '#9c6c42', '#b08456', '#8f6a43'][rnd(4)], dark = '#4a2f22';
    // two planks with a gap between them, and an arm at each end
    for (const [a, b] of [[0.02, 0.17], [0.24, 0.39]]) {
      flat(k, wood, [x0, 0.4, z + b], [x1, 0.4, z + b], [x1, 0.4, z + a], [x0, 0.4, z + a]);
      flat(k, '#6e4a30', [x0, 0.33, z + b], [x1, 0.33, z + b], [x1, 0.4, z + b], [x0, 0.4, z + b]);
    }
    for (const x of [x0 - 0.07, x1 - 0.04]) {
      flat(k, dark, [x, 0, z + 0.4], [x + 0.11, 0, z + 0.4], [x + 0.11, 0.58, z + 0.4], [x, 0.58, z + 0.4]);
      flat(k, '#6e4a30', [x, 0.58, z + 0.4], [x + 0.11, 0.58, z + 0.4], [x + 0.11, 0.58, z - 0.02], [x, 0.58, z - 0.02]);
    }
    for (const x of [x0 + 0.26, x1 - 0.34]) flat(k, dark, [x, 0.4, z], [x + 0.08, 0.4, z], [x + 0.08, back, z], [x, back, z]);
    for (const y of [0.53, back - 0.13]) {
      flat(k, wood, [x0, y, z + 0.02], [x1, y, z + 0.02], [x1, y + 0.13, z + 0.02], [x0, y + 0.13, z + 0.02]);
      flat(k, '#c99a68', [x0, y + 0.13, z + 0.02], [x1, y + 0.13, z + 0.02], [x1, y + 0.13, z - 0.06], [x0, y + 0.13, z - 0.06]);
    }
  },
};

/** A roofed board with papers in several colours. */
export const noticeboard: KitDef = {
  max: 420,
  sizes: [[2, 1]],
  hides: { 1: 1.2 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, z = D * 0.6, x0 = 0.24, x1 = W - 0.24, f = z + 0.062;
    for (const x of [x0 - 0.05, x1 + 0.05]) k.post(x, z, 1.46, L.beam, 0.07);
    k.box(x0, 0.3, z - 0.05, x1, 1.14, z + 0.05, '#5e4230');
    const bar = (y: number) => flat(k, '#a37a4a', [x0, y, f], [x1, y, f], [x1, y + 0.07, f], [x0, y + 0.07, f]);
    bar(0.3);
    bar(1.07);
    const paper = ['#f1e8d0', '#e8d29a', '#d98a72', '#9fbccb', '#b7cc8e', '#f1e8d0', '#d9b0c4'], step = (x1 - x0) / 4, from = rnd(7);
    for (let i = 0; i < 8; i++) {
      const row = i >> 2, w = 0.22 + rnd(4) * 0.025, h = 0.25 + rnd(4) * 0.02, x = x0 + (i % 4) * step + 0.025 + rnd(4) * 0.015, y = (row ? 0.73 : 0.4) + rnd(3) * 0.02, o = f + 0.004 + row * 0.002;
      flat(k, paper[(from + i * 3) % 7], [x, y, o], [x + w, y, o], [x + w, y + h, o], [x, y + h, o]);
      const u = x + w / 2, v = y + h - 0.065;
      flat(k, '#6a3a30', [u - 0.035, v, o + 0.004], [u + 0.035, v, o + 0.004], [u + 0.035, v + 0.045, o + 0.004], [u - 0.035, v + 0.045, o + 0.004]);
    }
    k.roof(x0 - 0.12, z - 0.2, x1 + 0.12, z + 0.2, 1.41, 0.26, L.roof, L.roofC, { over: 0.08, gable: 'plank', gableC: L.beam, board: L.beam, boardW: 0.07 });
  },
};
