import type { KitDef } from '../kit';
import { doorstep, weeds } from '../things';

/**
 * One low storey with its eaves to the street, under a deep roof that comes down over a lean-to at the back. A stack
 * climbs its gable end from the ground. Told from the others by being low and wide, and by that stack.
 */
export const cottage: KitDef = {
  max: 500,
  sizes: [[5, 4], [4, 4], [4, 5], [3, 3]],
  hides: { 1: 1.4 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, x0 = 0.1, x1 = W - 0.1, z0 = 0.15, eave = 1.55;
    // the lean-to takes the back 0.8 tile
    k.plinth(x0, z0, x1, D, 0.16, L.stone);
    k.walls(x0, z0 + 0.8, x1, D, 0.16, eave, L.low, L.lowC, 0.78);
    k.walls(x0, z0, x1, z0 + 0.8, 0.16, 0.9, L.low, L.lowC, 0.78, 'S');
    // one end is hipped, the stack stands at the other
    const doorLeft = spec.opt?.door ? spec.opt.door === 'left' : rnd(2) === 0;
    k.roof(x0, z0, x1, D, eave, L.pitch * (D / 2) * 0.95, L.roof, L.roofC, { back: 0.85, ridge: 0.56, over: 0.14, gable: 'plank', gableC: L.beam, board: L.beam, sag: 0.09, mend: true, [doorLeft ? 'hipL' : 'hipR']: 0.9 });
    const door = doorLeft ? Math.min(W * 0.34, 1.6) : W - Math.min(W * 0.34, 1.6), win = doorLeft ? W - Math.min(1.25, W * 0.28) : Math.min(1.25, W * 0.28);
    k.open((['door', 'doorG', 'doorP'] as const)[rnd(3)], 'S', x0, z0, x1, D, door - x0, 0.02);
    k.open((['winR', 'winG', 'winO'] as const)[rnd(3)], 'S', x0, z0, x1, D, win - x0, 0.5, true, W < 4 ? 0.85 : 1);
    for (const side of ['E', 'W'] as const) k.open('win', side, x0, z0, x1, D, (D - z0) / 2, 0.55, true);
    k.step(door, D);
    if (spec.opt?.add?.includes('hood')) k.hood(door, D, 1.3);
    k.chimney(doorLeft ? W - 0.22 : 0.22, D * 0.55, 0, 1.45 + D * 0.5, L.stone, 0.25);
    weeds(k, doorLeft ? W * 0.5 : 0.2, D + 0.05, W * 0.4);
    doorstep(k, W, D, door, win, spec.opt?.add, rnd);
  },
};
