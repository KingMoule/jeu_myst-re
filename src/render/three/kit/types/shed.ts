import type { Kit, KitDef } from '../kit';
import { barrel, crate, logs } from '../things';

/** A hexagon of a wheel, facing the front, its hub at (x, y). 18 vertices. */
function wheel(k: Kit, x: number, y: number, z: number, r: number) {
  const P = (dx: number, dy: number, o = 0) => k.p(x + dx * r, y + dy * r, z + o);
  k.solid([P(-0.5, -1), P(0.5, -1), P(1, 0), P(-1, 0)], '#3b2a22');
  k.solid([P(-1, 0), P(1, 0), P(0.5, 1), P(-0.5, 1)], '#4a352a');
  k.solid([P(-0.25, -0.25, 0.01), P(0.25, -0.25, 0.01), P(0.25, 0.25, 0.01), P(-0.25, 0.25, 0.01)], '#a37a4a');
}

/** What waits under the front edge, between x = a and x = b: sawn timber, dressed stone, a cart, or casks. */
function goods(k: Kit, kind: number, a: number, b: number, z: number) {
  const w = Math.min(1.5, b - a - 0.2), x = (a + b - w) / 2, stone = k.spec.look.stone;
  if (kind === 0) {
    logs(k, x, z - 0.55, w);
    k.box(x, 0, z + 0.04, x + w * 0.9, 0.1, z + 0.22, '#c79a62');
    k.box(x + w * 0.12, 0.1, z + 0.03, x + w, 0.19, z + 0.2, '#a97c4a');
  } else if (kind === 1) {
    k.box(x, 0, z - 0.3, x + w * 0.46, 0.34, z + 0.12, stone);
    k.box(x + w * 0.54, 0, z - 0.24, x + w, 0.3, z + 0.18, '#b9b0a2');
    k.box(x + w * 0.22, 0.34, z - 0.26, x + w * 0.66, 0.6, z + 0.08, '#c6beb0');
  } else if (kind === 2) {
    k.box(x + 0.08, 0.3, z - 0.34, x + w - 0.08, 0.56, z + 0.04, '#8a5f3a');
    crate(k, x + w * 0.32, z - 0.34, 0.36, 0.56);
    wheel(k, x + 0.34, 0.27, z + 0.07, 0.27);
    wheel(k, x + w - 0.34, 0.27, z + 0.07, 0.27);
  } else {
    barrel(k, x + 0.22, z - 0.1);
    crate(k, x + w - 0.5, z - 0.24);
    crate(k, x + w * 0.38, z - 0.02, 0.32);
  }
}

/**
 * A roof on posts and no walls: timber, stone or a cart kept dry under its front edge. The middle bay is the way in and
 * stays clear. Told from the others by its posts and the gaps between them.
 */
export const shed: KitDef = {
  max: 760,
  sizes: [[7, 5], [7, 4], [6, 3], [5, 4]],
  hides: { 1: 2 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, x0 = 0.15, x1 = W - 0.15, z0 = 0.2, z1 = D - 0.4, eave = 1.6, gap = Math.max(0.85, W * 0.17);
    // beaten earth in the shade of the roof
    k.solid([k.p(x0, 0.02, z1), k.p(x1, 0.02, z1), k.p(x1, 0.02, z0), k.p(x0, 0.02, z0)], '#665341');
    for (const x of [x0 + 0.08, W / 2, x1 - 0.08]) k.beam([x, 0, z0], [x, eave - 0.1, z0], 0.08, L.beam);
    const posts = [x0 + 0.08, W / 2 - gap, W / 2 + gap, x1 - 0.08];
    posts.forEach((x, i) => {
      k.post(x, z1, eave - 0.12, L.beam, 0.1);
      // a knee brace to each side that has a neighbour
      if (i > 0) k.beam([x - 0.46, eave - 0.2, z1 + 0.11], [x, eave - 0.66, z1 + 0.11], 0.045, L.beam);
      if (i < 3) k.beam([x, eave - 0.66, z1 + 0.11], [x + 0.46, eave - 0.2, z1 + 0.11], 0.045, L.beam);
    });
    k.beam([x0, eave - 0.2, z1 + 0.105], [x1, eave - 0.2, z1 + 0.105], 0.07, L.beam);
    k.roof(x0, z0, x1, z1, eave, L.pitch * D * 0.2, L.roof, L.roofC, { ridge: 0.42, over: 0.14, gable: 'plank', gableC: L.beam, board: L.beam, sag: 0.08, mend: true });
    const a = rnd(4), b = (a + 1 + rnd(3)) % 4, add = spec.opt?.add ?? [];
    goods(k, add.includes('stores') ? 3 : a, x0 + 0.1, W / 2 - gap - 0.06, z1);
    // a service trades over a board at its front, and says so on its sign (ruling A6)
    if (spec.service) k.counter(W / 2 + gap + 0.2, x1 - 0.2, z1 - 0.2, ['#c79a62', '#a97c4a', L.stone, '#c79a62']);
    else goods(k, b, W / 2 + gap + 0.06, x1 - 0.1, z1);
    if (add.includes('awning')) k.awning('awnGrn', W / 2 + gap, x1, z1 + 0.1, eave - 0.1, 0.6);
    k.sign(W / 2 - gap, 0.9, z1 + 0.1, spec.opt?.mark ?? '#efae4b');
  },
};
