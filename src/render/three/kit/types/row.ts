import type { KitDef } from '../kit';
import { doorstep, weeds } from '../things';

/**
 * A narrow house with its gable to the street, made to stand shoulder to shoulder: a line of them is a saw-edge of
 * gables of different heights, no two eaves quite level. Upper floors lean out over the street on beam ends. Its roof is hipped at the back, so
 * that it hides little of the street behind.
 */
export const row: KitDef = {
  max: 780,
  sizes: [[4, 5], [3, 5], [3, 4], [4, 4]],
  hides: { 1: 1.7, 1.5: 2.3, 2: 2.8 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, S = spec.opt?.storeys ?? ([1, 1.5, 2] as const)[rnd(3)], z0 = 0.1, floor = 1.5;
    const top = (S === 1 ? 1.6 : S === 1.5 ? 2.2 : 2.75) + ((spec.seed * 7) % 5 - 2) * 0.05, out = S > 1 ? 0.28 : 0, front = D - out;
    k.plinth(0, z0, W, front, 0.14, L.stone, 0.03);
    k.walls(0, z0, W, front, 0.14, S > 1 ? floor : top, L.low, L.lowC, 0.74);
    if (S > 1) {
      k.walls(0, z0, W, D, floor, top, L.up, L.upC, 0.9);
      k.frame(0, z0, W, D, floor, top, L.beam);
      // the beam ends that carry the upper floor, and the shade under it
      for (let i = 0; i < 4; i++) { const x = 0.12 + (i * (W - 0.36)) / 3; k.box(x, floor - 0.16, front - 0.02, x + 0.12, floor, D + 0.02, L.beam); }
    }
    // the ridge runs along the depth: the roof is laid in a turned frame, whose right end is the back of the house
    const rise = L.pitch * W * 0.5;
    k.at(0, z0, W, D - z0, 1, (a, b) => k.roof(0, 0, a, b, top, rise, L.roof, L.roofC, { hipR: Math.min(a - 1, rise * 1.05), over: 0.12, gable: L.up, gableC: L.upC, board: L.beam, sag: 0.08, mend: true }));
    const doorLeft = spec.opt?.door ? spec.opt.door === 'left' : rnd(2) === 0, door = doorLeft ? 0.62 : W - 0.62, win = doorLeft ? W - 1.02 : 1.02;
    k.open((['door', 'doorG', 'doorP'] as const)[rnd(3)], 'S', 0, z0, W, front, door, 0.02);
    k.open(spec.service ? 'shop' : rnd(2) ? 'winBig' : 'winO', 'S', 0, z0, W, front, win, 0.48, true, 0.85);
    const shut = (['winR', 'winG', 'winO'] as const)[rnd(3)], k2 = W < 4 ? 0.8 : 1;
    if (S > 1) for (const u of W < 4 && S === 1.5 ? [W / 2] : [W * 0.24, W * 0.76]) k.open(shut, 'S', 0, z0, W, D, u, floor + (S === 2 ? 0.36 : 0.06), true, S === 2 ? k2 : 0.88 * k2);
    // the loft's window, or a vent
    k.open(rnd(3) ? 'win' : 'vent', 'S', 0, z0, W, D, W / 2, top + 0.2, true, 0.8);
    k.chimney(W * (rnd(2) ? 0.2 : 0.8), D * (0.38 + rnd(3) * 0.1), top, top + rise * 0.92, '#8d5a48', 0.17);
    k.step(door, front);
    if (spec.service) k.sign(win, floor - 0.1, D, spec.opt?.mark ?? '#efae4b');
    weeds(k, doorLeft ? 1.15 : 0.1, front + 0.03, W - 1.25);
    doorstep(k, W, front, door, win, spec.opt?.add, rnd);
  },
};
