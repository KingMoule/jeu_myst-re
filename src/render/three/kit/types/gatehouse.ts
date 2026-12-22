import type { KitDef } from '../kit';
import { lamp } from '../props/gate';
import { doorstep } from '../things';

/**
 * The keeper's house beside a gate: two-stone ground floor, boarded upper floor, grey-brown slate, a lamp towards the
 * way. No tower, no battlements. Plain on purpose: eaves to the street, two clean gables, no dormers.
 */
export const gatehouse: KitDef = {
  max: 720,
  sizes: [[4, 4], [3, 4]],
  hides: { 1.5: 2.4, 2: 3 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, S = spec.opt?.storeys === 1.5 ? 1.5 : 2, x0 = 0.05, x1 = W - 0.05, z0 = 0.1, floor = 1.55, top = S === 1.5 ? 2.15 : 2.7;
    const rise = L.pitch * D * 0.44;
    k.plinth(x0, z0, x1, D, 0.18, L.stone);
    k.walls(x0, z0, x1, D, 0.18, floor, L.low, L.lowC, 0.74);
    k.walls(x0, z0, x1, D, floor, top, L.up, L.upC, 0.86);
    // the floor's own timber all round, and a post at each front corner of the boards
    k.box(x0 - 0.05, floor - 0.08, z0 - 0.05, x1 + 0.05, floor + 0.07, D + 0.05, L.beam);
    for (const x of [x0 + 0.07, x1 - 0.07]) k.solid([k.p(x - 0.07, floor, D + 0.012), k.p(x + 0.07, floor, D + 0.012), k.p(x + 0.07, top, D + 0.012), k.p(x - 0.07, top, D + 0.012)], L.beam);
    k.roof(x0, z0, x1, D, top, rise, L.roof, L.roofC, { over: 0.16, gable: L.up, gableC: L.upC, board: L.beam, sag: 0.08, mend: true });
    const doorLeft = spec.opt?.door ? spec.opt.door === 'left' : rnd(2) === 0, door = doorLeft ? 0.78 : W - 0.78, win = doorLeft ? W - 0.82 : 0.82;
    k.open('door', 'S', x0, z0, x1, D, door - x0, 0.02);
    k.open('win', 'S', x0, z0, x1, D, win - x0, 0.6, true);
    for (const side of ['E', 'W'] as const) k.open('win', side, x0, z0, x1, D, (D - z0) / 2, 0.6, true);
    // the keeper's lookout upstairs; under a half storey there is only room for a vent
    const shut = (['winR', 'winG', 'winO'] as const)[rnd(3)];
    if (S === 2) for (const u of W < 4 ? [W / 2] : [W * 0.28, W * 0.72]) k.open(shut, 'S', x0, z0, x1, D, u - x0, floor + 0.28, true, 0.95);
    else k.open('vent', 'S', x0, z0, x1, D, W / 2 - x0, floor + 0.09, false, 0.8);
    k.chimney(doorLeft ? W - 0.55 : 0.55, D * (0.4 + rnd(3) * 0.05), top, top + rise + 0.25, L.stone, 0.19);
    k.step(door, D);
    // the lamp, on an arm out over the way, at the door's corner
    const lx = doorLeft ? 0.16 : W - 0.16;
    k.box(lx - 0.03, 1.86, D, lx + 0.03, 1.93, D + 0.52, '#2c2325');
    k.box(lx - 0.02, 1.68, D + 0.42, lx + 0.02, 1.86, D + 0.46, '#2c2325');
    lamp(k, lx, 1.28, D + 0.44);
    doorstep(k, W, D, door, win, spec.opt?.add ?? [rnd(2) ? 'bench' : 'stores'], rnd);
  },
};
