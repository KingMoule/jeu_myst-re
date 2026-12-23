import type { KitDef } from '../kit';
import { barrel, doorstep } from '../things';

/** The hearth of a forge W x D from its corner: the middle of its fire (x, z on the ground, `h` over it) and the pot of its stack (`topZ`, `top`), in tiles. */
export const forgeHearth = (W: number, D: number) => ({ x: W / 2 + 0.82, z: D - 0.75, h: 0.23, topZ: D - 1.55, top: 3.65 });

/**
 * Half a house, half an open bay on posts, its fire and anvil in front of the roof edge where they can be seen; one
 * thick stack.
 */
export const forge: KitDef = {
  max: 980,
  sizes: [[8, 5], [7, 4]],
  hides: { 1: 2 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, z0 = 0.1, x0 = 0.1, hw = W / 2, x1 = W - 0.2, eave = 1.55;
    // the house: its gable to the street and its roof hipped at the back, to leave the ground behind in sight
    k.plinth(x0, z0, hw, D, 0.16, L.stone);
    k.walls(x0, z0, hw, D, 0.16, eave, L.low, L.lowC, 0.74, 'N');
    const rise = L.pitch * (hw - x0) * 0.48;
    k.at(x0, z0, hw - x0, D - z0, 1, (a, b) => k.roof(0, 0, a, b, eave, rise, L.roof, L.roofC, { hipR: Math.min(a - 1, rise * 1.05), over: 0.1, gable: L.up, gableC: L.upC, board: L.beam, sag: 0.08, mend: true }));
    k.beam([x0, eave, D + 0.012], [hw, eave, D + 0.012], 0.06, L.beam);
    k.beam([(x0 + hw) / 2, eave, D + 0.012], [(x0 + hw) / 2, eave + rise - 0.1, D + 0.012], 0.055, L.beam);
    const door = hw - 0.8, win = 1.05;
    k.open((['door', 'doorG', 'doorP'] as const)[rnd(3)], 'S', x0, z0, hw, D, door - x0, 0.02);
    k.open((['winR', 'winG', 'winO'] as const)[rnd(3)], 'S', x0, z0, hw, D, win - x0, 0.5, true);
    k.open('win', 'W', x0, z0, hw, D, (D - z0) / 2, 0.55, true);
    k.open('vent', 'S', x0, z0, hw, D, (hw - x0) * (rnd(2) ? 0.3 : 0.7), eave + 0.17, false, 0.8);
    k.step(door, D);
    k.sign((win + door) / 2 + 0.05, 1.02, D, spec.opt?.mark ?? '#efae4b');

    // the bay: a dark floor, a roof on posts that stops short of the front, tools hanging from its beam
    const zr = D - 1.5, hi = 1.95, lo = 1.5;
    k.solid([k.p(hw, 0.03, D - 0.05), k.p(W - 0.05, 0.03, D - 0.05), k.p(W - 0.05, 0.03, z0), k.p(hw, 0.03, z0)], '#4a3d36');
    k.shed(hw + 0.12, z0, x1, zr, hi, lo, L.roof, L.roofC, 0.12, L.beam);
    // mended places on its slope
    const slope = (z: number) => hi + ((lo - hi) * (z - z0)) / (zr + 0.12 - z0) + 0.02;
    for (let i = 0; i < 2; i++) {
      const x = hw + 0.5 + i * 1.3 + rnd(4) * 0.2, z = z0 + 0.6 + rnd(4) * 0.35 + i * 0.5;
      k.stuff(L.roof, [k.p(x, slope(z + 0.45), z + 0.45), k.p(x + 0.7, slope(z + 0.45), z + 0.45), k.p(x + 0.7, slope(z), z), k.p(x, slope(z), z)], i, i + 0.7, 0.5, 0.95, L.roofC, i ? 1.15 : 0.72, i ? 1.15 : 0.72);
    }
    for (const x of [(hw + x1) / 2 + 0.45, x1 - 0.08]) k.post(x, zr, lo - 0.05, L.beam, 0.09);
    k.beam([hw, lo - 0.14, zr + 0.02], [x1, lo - 0.14, zr + 0.02], 0.06, L.beam);
    for (let i = 0; i < 4; i++) {
      const x = x1 - 1.45 + i * 0.3, len = 0.26 + ((i + rnd(2)) % 2) * 0.12;
      k.beam([x, lo - 0.18, zr + 0.11], [x, lo - 0.18 - len, zr + 0.11], 0.022, '#8b8f9a');
      k.solid([k.p(x - 0.08, lo - 0.3 - len, zr + 0.11), k.p(x + 0.08, lo - 0.3 - len, zr + 0.11), k.p(x + 0.08, lo - 0.16 - len, zr + 0.11), k.p(x - 0.08, lo - 0.16 - len, zr + 0.11)], '#5c5d68');
    }

    // the thick stack, and the hearth at its foot with the fire facing the street
    // (the Kiln's burns only while the player's own fire does: here it stands cold, and the renderer lights it, kilnFire)
    const fx = hw + 0.82, fz = zr + 0.75, cold = !!spec.kiln;
    k.chimney(fx, zr - 0.05, 0, 3.35, L.stone, 0.38);
    k.box(fx - 0.66, 0, zr + 0.2, fx + 0.66, 0.92, fz, L.stone);
    k.face('mouth', [k.p(fx - 0.54, 0.02, fz + 0.012), k.p(fx + 0.54, 0.02, fz + 0.012), k.p(fx + 0.54, 0.88, fz + 0.012), k.p(fx - 0.54, 0.88, fz + 0.012)]);
    if (cold) k.solid([k.p(fx - 0.38, 0.03, fz + 0.016), k.p(fx + 0.38, 0.03, fz + 0.016), k.p(fx + 0.38, 0.44, fz + 0.016), k.p(fx - 0.38, 0.44, fz + 0.016)], '#1d1414');
    const fire = [k.p(fx - 0.3, 0.08, fz + 0.02), k.p(fx + 0.3, 0.08, fz + 0.02), k.p(fx + 0.3, 0.4, fz + 0.02), k.p(fx - 0.3, 0.4, fz + 0.02)];
    if (cold) k.smoke = null;
    else {
      for (const i of [0, 1, 2, 0, 2, 3]) k.panes.push(...fire[i]);
      k.halo([k.p(fx - 1.2, -0.45, fz + 0.04), k.p(fx + 1.2, -0.45, fz + 0.04), k.p(fx + 1.2, 1.35, fz + 0.04), k.p(fx - 1.2, 1.35, fz + 0.04)]);
      k.pool(fx, D, 0.9);
    }

    // the anvil on its stump, the quenching trough, a barrel
    const ax = hw + 1.98, az = D - 0.4;
    k.box(ax - 0.22, 0, az - 0.18, ax + 0.22, 0.32, az + 0.18, '#7b5230');
    k.box(ax - 0.14, 0.32, az - 0.13, ax + 0.14, 0.48, az + 0.13, '#3b3a42');
    k.box(ax - 0.32, 0.48, az - 0.18, ax + 0.32, 0.68, az + 0.18, '#777b88');
    k.solid([k.p(ax + 0.32, 0.5, az + 0.18), k.p(ax + 0.66, 0.65, az + 0.02), k.p(ax + 0.32, 0.68, az + 0.18)], '#777b88');
    const tx = x1 - 0.72;
    k.box(tx, 0, D - 0.95, tx + 0.7, 0.36, D - 0.55, '#7b5230');
    k.solid([k.p(tx + 0.07, 0.37, D - 0.6), k.p(tx + 0.63, 0.37, D - 0.6), k.p(tx + 0.63, 0.37, D - 0.9), k.p(tx + 0.07, 0.37, D - 0.9)], '#4a7290');
    barrel(k, x1 - 0.15, D - 0.24);
    doorstep(k, hw, D, door, win, spec.opt?.add, rnd);
  },
};
