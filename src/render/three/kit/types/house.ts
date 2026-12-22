import type { KitDef } from '../kit';
import { crate, doorstep, weeds } from '../things';

/**
 * The town's ordinary good house: eaves to the street, dormers when it has a half storey, a stack at one end. What is
 * added says what it is for: a shop's cloth and counter, an apothecary's row of tall windows, a storehouse's hoist, a
 * lamp-maker's lantern on the ridge.
 */
export const house: KitDef = {
  max: 1150,
  sizes: [[6, 5], [5, 5], [5, 4], [4, 5], [4, 4]],
  hides: { 1: 1.6, 1.5: 2.2, 2: 2.8 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, S = spec.opt?.storeys ?? ([1, 1.5, 2] as const)[rnd(3)], add = spec.opt?.add ?? [], z0 = 0.1, floor = 1.5;
    const top = S === 1 ? 1.55 : S === 1.5 ? 2.1 : 2.75, ridge = 0.52, rise = L.pitch * D * 0.44, slope = rise / (D * (1 - ridge));
    k.plinth(0, z0, W, D, 0.16, L.stone);
    k.walls(0, z0, W, D, 0.16, S > 1 ? floor : top, L.low, L.lowC, 0.74);
    if (S > 1) { k.walls(0, z0, W, D, floor, top, L.up, L.upC, 0.92); k.frame(0, z0, W, D, floor, top, L.beam); }
    const left = spec.opt?.door ? spec.opt.door === 'left' : rnd(2) === 0, hip = rnd(3) === 0;
    k.roof(0, z0, W, D, top, rise, L.roof, L.roofC, { ridge, back: top - 0.15, over: 0.16, gable: L.up, gableC: L.upC, board: L.beam, sag: 0.1, mend: true, ...(hip ? { [left ? 'hipR' : 'hipL']: 1.1 } : {}) });
    const door = left ? W * 0.28 : W * 0.72, win = left ? W - 1.15 : 1.15;
    k.open((['door', 'doorG', 'doorP'] as const)[rnd(3)], 'S', 0, z0, W, D, door, 0.02);
    k.step(door, D);
    if (add.includes('glass')) for (let i = 0; i < 3; i++) k.open('winArch', 'S', 0, z0, W, D, win + (i - 1) * 0.58, 0.42, true);
    else k.open(spec.service ? 'shop' : (['winR', 'winG', 'winO'] as const)[rnd(3)], 'S', 0, z0, W, D, win, 0.5, true, spec.service ? 0.95 : 1);
    for (const side of ['E', 'W'] as const) k.open('win', side, 0, z0, W, D, (D - z0) / 2, 0.55, true);
    if (S === 2) { const n = Math.max(2, Math.round(W / 1.7)); for (let i = 0; i < n; i++) k.open('win', 'S', 0, z0, W, D, ((i + 0.5) * W) / n, floor + 0.32, true); }
    if (S === 1.5) for (const x of W >= 5 ? [W * 0.27, W * 0.73] : [W / 2]) k.dormer(x, D, top, slope);
    k.chimney(left ? W - 0.6 : 0.6, D * 0.5, top, top + rise + 0.3, '#8d5a48', 0.2);
    // what the trade adds
    if (add.includes('awning')) k.awning('awnGrn', 0.25, W - 0.25, D, floor - 0.02, 0.8);
    if (add.includes('counter')) k.counter(left ? W - 2.1 : 0.4, left ? W - 0.4 : 2.1, D + 0.32, ['#c9843c', '#7a9a4a', '#b0453a', '#d8b860']);
    if (add.includes('sign')) k.sign(door, floor + 0.05, D, spec.opt?.mark ?? '#efae4b');
    if (add.includes('hood')) k.hood(door, D, 1.32);
    if (add.includes('hoist')) { k.box(W / 2 - 0.05, top + 0.55, D - 0.5, W / 2 + 0.05, top + 0.66, D + 0.6, L.beam); k.box(W / 2 - 0.012, 0.8, D + 0.5, W / 2 + 0.012, top + 0.55, D + 0.525, '#c8a870'); crate(k, W / 2 - 0.2, D + 0.3, 0.42, 0.44); crate(k, W / 2 + 0.3, D + 0.1); }
    if (add.includes('lantern')) {
      const x = left ? W * 0.36 : W * 0.64, z = D * ridge, y = top + rise - 0.1;
      k.box(x - 0.24, y, z - 0.24, x + 0.24, y + 0.16, z + 0.24, L.beam);
      k.box(x - 0.17, y + 0.16, z - 0.17, x + 0.17, y + 0.58, z + 0.17, '#ffd27a');
      k.spire(x - 0.2, z - 0.2, x + 0.2, z + 0.2, y + 0.58, 0.34, L.roof, L.roofC, 0.1);
    }
    weeds(k, left ? W * 0.45 : 0.1, D + 0.05, W * 0.4);
    doorstep(k, W, D, door, win, spec.opt?.add, rnd);
  },
};
