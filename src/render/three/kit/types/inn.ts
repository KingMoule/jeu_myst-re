import type { KitDef } from '../kit';
import { barrel, bench, planter } from '../things';

/**
 * An L round a yard: a tall gabled head to the street, a long wing set back behind it with a gallery on posts and
 * outside stairs, two stacks, barrels in the yard. The largest roof of its street, and the one with most light in it.
 */
export const inn: KitDef = {
  max: 1450,
  sizes: [[8, 5], [9, 6]],
  hides: { 2: 3 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, floor = 1.5, top = 2.75, head = W * 0.39, back = D * 0.58, z0 = 0.1, jut = 0.2, shut = (['winR', 'winG', 'winO'] as const)[rnd(3)];
    // the long wing, set back: its ridge along the street, its far end hipped or gabled
    const rise = L.pitch * back * 0.5, hip = rnd(2) === 0;
    k.plinth(0, z0, W, back, 0.16, L.stone);
    k.walls(0, z0, W, back, 0.16, floor, L.low, L.lowC, 0.7);
    k.walls(0, z0, W, back, floor, top, L.up, L.upC, 0.9);
    k.frame(head, z0, W, back, floor, top, L.beam, ['S', 'E']);
    k.roof(0, z0, W, back, top, rise, L.roof, L.roofC, { back: top - 0.3, over: 0.16, gable: L.up, gableC: L.upC, board: L.beam, sag: 0.1, mend: true, ...(hip ? { hipR: 1.2 } : {}) });
    // the head: a gable to the street, its upper floor standing out over the lower one
    k.plinth(0, back, head, D, 0.16, L.stone);
    k.walls(0, back - 0.1, head, D, 0.16, floor, L.low, L.lowC, 0.7, 'N');
    k.walls(0, back - 0.1, head, D + jut, floor, top, L.up, L.upC, 0.9, 'N');
    k.frame(0, back, head, D + jut, floor, top, L.beam);
    k.box(0, floor - 0.1, D, head, floor, D + jut, L.beam);
    const zr = z0 + back * 0.42;
    k.at(0, zr, head, D + jut - zr, 1, (a, b) => k.roof(0, 0, a, b, top, L.pitch * head * 0.52, L.roof, L.roofC, { over: 0.16, hipR: 0.01, gable: L.up, gableC: L.upC, board: L.beam, boardW: 0.2 }));
    // the gallery along the wing, shallow, so that the door under it is seen, and the stairs up to it from the yard
    const gz = back + 0.55, x0 = head + 0.02;
    k.box(x0, floor - 0.12, back, W, floor, gz, '#7b5230');
    for (let i = 0; i < 4; i++) k.post(x0 + 0.1 + (i * (W - x0 - 0.2)) / 3, gz - 0.08, floor + 0.5, L.beam, 0.06);
    k.box(x0, floor + 0.44, gz - 0.12, W, floor + 0.5, gz - 0.03, L.beam);
    k.strip('picket', x0, gz - 0.075, W, gz - 0.075, 0.46, '#a87a4c', floor);
    for (let i = 0; i < 6; i++) k.box(W - 1.75 + i * 0.28, 0, gz, W - 1.47 + i * 0.28, ((i + 1) * floor) / 6, gz + 0.6, i % 2 ? '#8a6240' : '#6b4a2f');
    // doors and windows
    const door = Math.max(head + 0.8, W / 2 + 0.3);
    k.open('door2', 'S', 0, z0, W, back, door, 0.02);
    k.pool(door, gz + 0.2, 1.3);
    k.open('winBig', 'S', 0, z0, W, back, door + 1.2, 0.3, true, 0.9);
    for (const u of [0.18, 0.5, 0.82]) k.open('win', 'S', 0, z0, W, back, head + u * (W - head), floor + 0.36, true);
    k.open('winBig', 'S', 0, z0, head, D, head / 2, 0.45, true, 1.25);
    for (const u of [0.27, 0.73]) k.open(shut, 'S', 0, z0, head, D + jut, head * u, floor + 0.36, true);
    k.open('win', 'S', 0, z0, head, D + jut, head / 2, top + 0.34, true, 0.9);
    k.open('win', 'E', 0, back, head, D + jut, (D - back) / 2, floor + 0.36, true);
    for (const u of [0.3, 0.75]) k.open('win', 'W', 0, z0, head, D, D * u, 0.5, true);
    // the parlour's stack on the head, the kitchen's, wide, at the far end
    k.chimney(0.55, back * 0.62, top, top + rise + 0.35, '#8d5a48', 0.2);
    k.chimney(W - 1.7, z0 + (back - z0) * 0.5, top, top + rise + 0.5, '#8d5a48', 0.28);
    // the yard
    barrel(k, head + 0.3, D - 0.25);
    barrel(k, head + 0.72, D - 0.38);
    if (rnd(2)) bench(k, 0.3, D + 0.08, 1.1);
    else planter(k, head / 2, 0.46, D, 1.2);
    k.sign(head - 0.4, floor - 0.3, D + jut, spec.opt?.mark ?? '#efae4b');
  },
};
