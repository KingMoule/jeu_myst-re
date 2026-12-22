import type { Kit, KitDef, Rnd } from '../kit';
import { barrel, crate } from '../things';

const HIDES = ['#c9a272', '#a8774e', '#d8bd90', '#8a5f3e'];
const LIQUOR = ['#5a3420', '#6e5c2a', '#33241c', '#7a4a2a'];

/** A frame between x0 and x1 at depth z with two hides pegged out on it, leaning so that the camera sees them. */
function rack(k: Kit, x0: number, x1: number, z: number, rnd: Rnd) {
  const c = k.spec.look.beam, rail = 1.14;
  for (const x of [x0 + 0.06, x1 - 0.06]) k.post(x, z, rail + 0.08, c, 0.055);
  const w = (x1 - x0 - 0.2) / 2;
  for (let i = 0; i < 2; i++) {
    const x = x0 + 0.1 + (i + 0.5) * w, h = w * 0.42, foot = 0.2 + rnd(3) * 0.07, mid = (foot + rail) / 2, tint = HIDES[rnd(4)];
    const P = (dx: number, y: number, o = 0) => k.p(x + dx, y, z + (rail - y) * 0.3 + 0.02 + o);
    k.solid([P(-h, foot), P(h, foot), P(h * 0.66, mid), P(-h * 0.66, mid)], tint, 0.9);
    k.solid([P(-h * 0.66, mid), P(h * 0.66, mid), P(h, rail), P(-h, rail)], tint);
    k.solid([P(-0.02, foot + 0.1, 0.006), P(0.02, foot + 0.1, 0.006), P(0.02, rail - 0.08, 0.006), P(-0.02, rail - 0.08, 0.006)], tint, 0.66);
  }
  k.beam([x0, rail, z + 0.035], [x1, rail, z + 0.035], 0.045, c);
}

/** A six-sided tub of liquor, its middle at (x, z): the three sides the street sees, a rim and what stands in it. 42 vertices. */
function vat(k: Kit, x: number, z: number, liquor: string) {
  const r = 0.32, d = 0.24, h = 0.38;
  const foot = [[-r, 0], [-r / 2, d], [r / 2, d], [r, 0]];
  for (let i = 0; i < 3; i++) {
    const [ax, az] = foot[i], [bx, bz] = foot[i + 1], s = i === 1 ? 1 : 0.8;
    k.face('barrel', [k.p(x + ax, 0, z + az), k.p(x + bx, 0, z + bz), k.p(x + bx, h, z + bz), k.p(x + ax, h, z + az)], [s, s, s]);
  }
  for (const [q, y, c] of [[1, h, '#a37a4a'], [0.72, h + 0.005, liquor]] as const) {
    const P = (dx: number, dz: number) => k.p(x + dx * q, y, z + dz * q);
    k.solid([P(-r / 2, d), P(r / 2, d), P(r, 0), P(-r, 0)], c);
    k.solid([P(-r, 0), P(r, 0), P(r / 2, -d), P(-r / 2, -d)], c);
  }
}

/**
 * The tannery: a low tarred shed whose upper wall is open slats, hides drying on racks beside it, a row of vats. The door
 * stands at the middle of the plot; the yard with the racks takes one side or the other.
 */
export const loft: KitDef = {
  max: 900,
  sizes: [[7, 5]],
  hides: { 1: 2.2 },
  build(k, W, D, rnd, spec) {
    const L = spec.look, right = spec.opt?.door ? spec.opt.door === 'left' : rnd(2) === 0, yard = 2.1;
    const x0 = right ? 0.12 : yard, x1 = right ? W - yard : W - 0.12, z0 = 0.35, z1 = D - 0.55, low = 1.14, eave = 1.92, door = W / 2;
    k.plinth(x0, z0, x1, z1, 0.1, L.stone);
    k.walls(x0, z0, x1, z1, 0.1, low, L.low, L.lowC, 0.66, 'N');
    // the drying floor: boards with gaps between them, dark inside
    k.walls(x0, z0, x1, z1, low, eave, L.up, L.upC, 0.8, 'NS');
    const front = (a: number, b: number, c: number, d: number, tint: string, o = 0.014) => k.solid([k.p(a, c, z1 + o), k.p(b, c, z1 + o), k.p(b, d, z1 + o), k.p(a, d, z1 + o)], tint);
    front(x0, x1, low, eave - 0.05, '#17100d', 0);
    const n = Math.round((x1 - x0) / 0.34), step = (x1 - x0 - 0.15) / (n - 1);
    for (let i = 0; i < n; i++) front(x0 + i * step, x0 + i * step + 0.15, low, eave - 0.05, L.upC);
    front(x0, x1, low - 0.04, low + 0.05, L.beam, 0.022);
    front(x0, x1, eave - 0.24, eave - 0.17, L.beam, 0.022);
    const rise = L.pitch * (z1 - z0) * 0.19;
    k.roof(x0, z0, x1, z1, eave, rise, L.roof, L.roofC, { ridge: 0.5, over: 0.12, gable: 'plank', gableC: L.upC, board: L.beam, sag: 0.09, mend: true });
    // the vent that rides the ridge
    const zm = (z0 + z1) / 2, top = eave + rise, a = (x0 + x1) / 2 - 0.85 + rnd(3) * 0.2;
    k.walls(a, zm - 0.3, a + 1.6, zm + 0.3, top - 0.25, top + 0.26, 'plank', L.beam, 1, 'N');
    for (const u of [0.42, 1.18]) k.open('vent', 'S', a, 0, a + 1.6, zm + 0.3, u, top - 0.06, false, 0.6);
    k.shed(a, zm - 0.34, a + 1.6, zm + 0.34, top + 0.5, top + 0.26, L.roof, L.roofC, 0.08, L.beam);
    // the door, a window towards the yard, and the vats in their row on the other side
    const away = right ? -1 : 1;
    k.open((['door', 'doorG', 'doorP'] as const)[rnd(3)], 'S', 0, z0, W, z1, door, 0.02);
    k.step(door, z1);
    k.open('win', 'S', 0, z0, W, z1, door - away * 0.95, 0.4, true);
    const first = rnd(4);
    for (let i = 0; i < 3; i++) vat(k, door + away * (0.94 + i * 0.72), z1 + 0.27, LIQUOR[(first + i) % 4]);
    // the yard beside it: two racks
    const ya = right ? x1 + 0.14 : 0.08, yb = right ? W - 0.08 : x0 - 0.14;
    rack(k, ya, yb, 1.9, rnd);
    rack(k, ya, yb, 3.65, rnd);
    if (spec.opt?.add?.includes('stores')) { barrel(k, ya + 0.35, D - 0.3); crate(k, yb - 0.55, D - 0.45); }
    k.sign(door, 1.18, z1, spec.opt?.mark ?? '#efae4b');
  },
};
