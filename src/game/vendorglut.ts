import type { AgentState } from './state';

/**
 * Economy 9 — the General Goods store tires of one seller's dumps.
 * The vendor pays its full floor for the first units of a good an adventurer brings in, then less and less for more
 * of the same good from the same seller; the seller's "glut" fades with time (a half-life), so a normal haul is paid
 * in full and only bulk dumping (a gatherer's whole day of copper, a fighter's tenth vendored blade within the hour)
 * is paid down. Gear counts as one good. The player's own vendor sales are not touched.
 * Cheap: one small record per adventurer, touched only when they sell to the vendor (no per-frame work).
 */

/** Units of one good per seller paid in full before the price starts to soften. */
export const GLUT_FREE = 40;
/** Softness of the decay past the free units: at GLUT_FREE + GLUT_SOFT units the vendor pays half. */
export const GLUT_SOFT = 40;
/** Gear (vendored items) is one good with its own, smaller allowance. */
export const GLUT_GEAR_FREE = 6;
export const GLUT_GEAR_SOFT = 6;
/** The price never drops below this share of the floor (the store always buys). */
export const GLUT_MIN = 0.15;
/** Half-life of a seller's glut, in world seconds. */
export const GLUT_HALF = 2 * 3600;
/** The key gear is counted under. */
export const GLUT_GEAR = '#gear';

/** Who measures the market hears of every sale to the store (scripts/folkbench.ts; nobody in the game). */
export const vendorWatch: { sold: ((key: string, qty: number, gold: number) => void) | null } = { sold: null };

/** Fade the seller's glut to `now`; drops goods that have fully recovered. */
function decay(v: NonNullable<AgentState['vend']>, now: number) {
  const dt = now - v.t;
  if (dt <= 0) return;
  const f = Math.pow(0.5, dt / GLUT_HALF);
  for (const k in v.l) {
    const x = v.l[k] * f;
    if (x < 0.5) delete v.l[k];
    else v.l[k] = x;
  }
  v.t = now;
}

/** Price factor integral from 0 to x past the free units (unit price 1), with the floor share applied. */
function paid(x: number, free: number, soft: number): number {
  if (x <= free) return x;
  const over = x - free;
  // 1 / (1 + over / soft) integrates to soft * ln(1 + over / soft); never below GLUT_MIN per unit
  const at = soft * Math.log(1 + over / soft);
  // past the point where the curve meets the floor, each unit pays GLUT_MIN
  const knee = soft * (1 / GLUT_MIN - 1);
  if (over <= knee) return free + at;
  return free + soft * Math.log(1 + knee / soft) + (over - knee) * GLUT_MIN;
}

/**
 * Gold the vendor pays this adventurer for `q` units of `key` at the full unit price `unit`, at world time `now`,
 * and records the sale in their glut. A good the seller has not dumped lately pays `unit * q` exactly.
 */
export function vendorTake(a: AgentState, key: string, unit: number, q: number, now: number): number {
  // (NaN fails every comparison: a NaN would otherwise be recorded and poison this seller's glut for good)
  if (!(q > 0 && unit > 0 && Number.isFinite(q) && Number.isFinite(unit) && Number.isFinite(now))) return 0;
  const v = (a.vend ??= { t: now, l: {} });
  decay(v, now);
  const gear = key === GLUT_GEAR;
  const free = gear ? GLUT_GEAR_FREE : GLUT_FREE;
  const soft = gear ? GLUT_GEAR_SOFT : GLUT_SOFT;
  const l0 = v.l[key] ?? 0;
  const l1 = l0 + q;
  v.l[key] = l1;
  const gold = unit * (paid(l1, free, soft) - paid(l0, free, soft));
  vendorWatch.sold?.(key, q, gold);
  return gold;
}

/** The share of the full price the next unit of `key` would fetch from this seller now (for tests and tooltips). */
export function glutFactor(a: AgentState, key: string, now: number): number {
  const v = a.vend;
  if (!v) return 1;
  const gear = key === GLUT_GEAR;
  const free = gear ? GLUT_GEAR_FREE : GLUT_FREE;
  const soft = gear ? GLUT_GEAR_SOFT : GLUT_SOFT;
  const l = (v.l[key] ?? 0) * Math.pow(0.5, Math.max(0, now - v.t) / GLUT_HALF);
  return paid(l + 1, free, soft) - paid(l, free, soft);
}
