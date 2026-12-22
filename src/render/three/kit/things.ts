/** Small things that stand about: before doors, in yards. Each a few dozen vertices. */
import type { Add, Kit, Rnd } from './kit';

export const barrel = (k: Kit, x: number, z: number) => k.skinBox('barrel', x - 0.18, 0, z - 0.18, x + 0.18, 0.5, z + 0.18, '#5e4028');
export const crate = (k: Kit, x: number, z: number, s = 0.42, y = 0) => k.skinBox('crate', x, y, z, x + s, y + s * 0.85, z + s, '#a37a4a');
/** Firewood against a fence or a wall, its cut ends to the front. */
export const logs = (k: Kit, x: number, z: number, w = 1.4) => {
  k.face('logs', [k.p(x, 0, z + 0.5), k.p(x + w, 0, z + 0.5), k.p(x + w, 0.62, z + 0.5), k.p(x, 0.62, z + 0.5)]);
  k.stuff('log', [k.p(x + 0.12, 0.42, z + 0.5), k.p(x + w - 0.12, 0.42, z + 0.5), k.p(x + w - 0.3, 0.6, z), k.p(x + 0.3, 0.6, z)], 0, w, 0, 0.5, '#8c5f3a', 0.9, 1);
};
export const bench = (k: Kit, x: number, z: number, w = 1) => {
  k.box(x, 0.24, z, x + w, 0.3, z + 0.3, '#9c6c42');
  for (const a of [x + 0.08, x + w - 0.16]) k.box(a, 0, z + 0.04, a + 0.08, 0.24, z + 0.26, '#573424');
};
/** A box of flowers under a window whose sill is at (x, y) on the front at z. 12 vertices. */
export const planter = (k: Kit, x: number, y: number, z: number, w = 0.8) => {
  k.face('planter', [k.p(x - w / 2, y - 0.2, z + 0.16), k.p(x + w / 2, y - 0.2, z + 0.16), k.p(x + w / 2, y + 0.2, z + 0.16), k.p(x - w / 2, y + 0.2, z + 0.16)]);
  k.solid([k.p(x - w / 2, y - 0.02, z + 0.155), k.p(x + w / 2, y - 0.02, z + 0.155), k.p(x + w / 2, y - 0.02, z), k.p(x - w / 2, y - 0.02, z)], '#3c2a1e');
};
/** A climbing plant on the front at z. 6 vertices. */
export const ivy = (k: Kit, x: number, z: number, h: number, w = 1.2) => k.face('ivy', [k.p(x, 0, z + 0.04), k.p(x + w, 0, z + 0.04), k.p(x + w, h, z + 0.04), k.p(x, h, z + 0.04)]);
/** Weeds at the foot of a wall, on the front at z. 6 vertices. */
export const weeds = (k: Kit, x: number, z: number, w: number, h = 0.3) => k.stuff('crop', [k.p(x, 0, z + 0.12), k.p(x + w, 0, z + 0.12), k.p(x + w, h, z + 0.03), k.p(x, h, z + 0.03)], x, x + w, 0, 0.5, '#7f9650', 0.7, 1);
/** A bed of earth with a row of leaves or flowers for every 0.6 tile of its depth. */
export const bed = (k: Kit, x0: number, z0: number, x1: number, z1: number, rnd: Rnd) => {
  k.solid([k.p(x0, 0.07, z1), k.p(x1, 0.07, z1), k.p(x1, 0.07, z0), k.p(x0, 0.07, z0)], '#5a4330');
  k.solid([k.p(x0, 0, z1), k.p(x1, 0, z1), k.p(x1, 0.07, z1), k.p(x0, 0.07, z1)], '#7a5b3d');
  const n = Math.max(1, Math.round((z1 - z0) / 0.6)), kind = rnd(3);
  for (let i = 0; i < n; i++) {
    const z = z0 + ((i + 0.6) * (z1 - z0)) / n, u = rnd(8) / 2, l = x1 - x0 - 0.16, flower = kind === 0 && i === 0;
    // leaning back, so that the camera sees leaves and not a line
    const row = (m: 'crop' | 'bloom', c: string, up: number) => k.stuff(m, [k.p(x0 + 0.08, 0.06 + up, z), k.p(x1 - 0.08, 0.06 + up, z), k.p(x1 - 0.08, 0.44 + up, z - 0.24), k.p(x0 + 0.08, 0.44 + up, z - 0.24)], u, u + l, 0, 0.5, c, 0.8, 1.05);
    row('crop', ['#86a256', '#6f8f4e', '#9bb066'][rnd(3)], 0);
    if (flower) row('bloom', ['#d06a50', '#deb650', '#c79ab0'][rnd(3)], 0.05);
  }
};
/**
 * What a household keeps before its door: the things the plan asks for, or two of its own choosing. `door` and `win`:
 * where they stand along the front (`z`), so that nothing blocks them.
 */
export function doorstep(k: Kit, W: number, z: number, door: number, win: number, asked: readonly Add[] | undefined, rnd: Rnd) {
  const pool: Add[] = ['bench', 'planter', 'ivy', 'stores', 'planter'];
  const adds = asked ?? (k.spec.service ? [] : [pool[rnd(5)], pool[rnd(5)]]);
  const far = door < W / 2 ? W - 0.75 : 0.35;
  if (adds.includes('planter')) planter(k, win, 0.46, z);
  if (adds.includes('bench')) bench(k, Math.max(0.1, Math.min(W - 1.1, win - 0.5)), z + 0.06);
  if (adds.includes('ivy')) ivy(k, far > W / 2 ? W - 1.15 : -0.05, z, 1.75);
  if (adds.includes('stores')) { barrel(k, far + 0.1, z + 0.25); if (W > 4) crate(k, far + (far > W / 2 ? -0.62 : 0.4), z + 0.08); }
}
