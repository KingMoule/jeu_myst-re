/**
 * Monster behaviours made visible (game/behaviors.ts): a shield-bearer's guard, a mender's channel, a pack's howl,
 * and arrows in flight. Pure timing curves, counts and art live here (unit-tested); the renderer draws them. In 3D:
 * a short wall of voxel shield-plates, unlit motes and rings of sparks, arrows as thin shafts turned along their
 * flight; classic 2D keeps its strokes (plus a thread of motes from a mender to the kin it tends).
 */
import { fromMatrix } from './sprites';

// ------------------------------------------------------------------ guard: a wall of shield-plates
/** Where the plates stand around the guard: radians off its struck side (+ toward the camera). */
export const PLATE_ANGLES = [-0.6, 0.15, 0.9];
/** Plates stand this far out from the guard's centre (tiles, times its size). */
export const PLATE_R = 0.44;
/** A plate's scale, times the guard's size. */
export const PLATE_SCALE = 0.8;
/** The middle plate springs up first, each next pair this long after (a clattering ripple out to both ends). */
export const PLATE_STAGGER = 0.05;
/** How long after the blow plate `i` starts to rise. */
export const plateDelay = (i: number) => Math.abs(i - (PLATE_ANGLES.length - 1) / 2) * PLATE_STAGGER;
/**
 * How far a plate turns from facing the camera toward facing outward. Fully outward, the plate at the side would be
 * seen edge-on from this camera; part of the way, the wall still curves around the guard and every plate reads.
 */
export const PLATE_TURN = 0.45;
const PLATE_RISE = 0.09;
const PLATE_SETTLE = 0.08;
const PLATE_OVER = 0.12;
const PLATE_HOLD = 0.38;
const PLATE_SINK = 0.3;

/** How far up a plate stands `t` s after the blow it caught: 0 sunk, 1 up (a small overshoot as it lands), then 0. */
export function plateRise(t: number): number {
  if (!(t > 0)) return 0;
  if (t < PLATE_RISE) {
    const u = 1 - t / PLATE_RISE;
    return (1 + PLATE_OVER) * (1 - u * u);
  }
  if (t < PLATE_RISE + PLATE_SETTLE) return 1 + PLATE_OVER * (1 - (t - PLATE_RISE) / PLATE_SETTLE);
  if (t < PLATE_HOLD) return 1;
  const u = (t - PLATE_HOLD) / PLATE_SINK;
  return u >= 1 ? 0 : 1 - u * u;
}

/** How bright the plates are (a tint past white): a flash as the blow lands, settling back to plain. */
export const plateGlow = (t: number) => 1 + 0.9 * Math.max(0, 1 - Math.max(0, t) / 0.25);

/** The angle (around the guard, ground plane: 0 = +x, PI/2 = toward the camera) of plate `i` on side `dir` (±1). */
export const plateAngle = (i: number, dir: number) => (dir < 0 ? Math.PI - PLATE_ANGLES[i] : PLATE_ANGLES[i]);

/** The yaw that turns a plate standing at angle `a` part of the way from facing the camera to facing out. */
export const plateYaw = (a: number) => PLATE_TURN * (a - Math.PI / 2);

/** A small heater shield: pale steel rim, a cross boss (its outline drops away in 3D). */
const PLATE_ROWS = ['rrrrrrr', 'rfffffr', 'rffcffr', 'rfcccfr', 'rffcffr', '.rfffr.', '..rfr..', '...r...'];
const PLATE_PAL = { r: '#d2e4f6', f: '#5079b0', c: '#eef7ff' };
let plate: HTMLCanvasElement | null = null;
export const plateSprite = () => plate ?? (plate = fromMatrix('fx:guardplate', PLATE_ROWS, PLATE_PAL));
/** A plate's height in tiles (at size 1): how deep it sinks when down. */
export const PLATE_TALL = (PLATE_ROWS.length / 16) * PLATE_SCALE;

// ------------------------------------------------------------------ mend: a channel, then motes to the kin it tends
/** How far through its channel a mender is (0 just begun .. 1 the heal lands). */
export function mendProgress(now: number, castEnd: number, cast: number): number {
  if (!(cast > 0)) return 1;
  return Math.max(0, Math.min(1, 1 - (castEnd - now) / cast));
}

/**
 * The upward speed that carries a particle `dh` units up in `life` seconds under gravity `grav` (units/s², positive
 * pulls down): thrown with it, a mote arcs from the mender and lands on its patient just as it ends.
 */
export const arcVy = (dh: number, life: number, grav: number) => dh / life + (grav * life) / 2;

/** How far (0..1) along its trip a mote of the classic-2D thread is: they leave the mender in a steady file. */
export const threadPhase = (t: number, i: number, n: number) => (((t * 1.6 + i / n) % 1) + 1) % 1;

/** The thread's bump above the straight line between mender and patient (0 at both ends, 1 midway). */
export const bump = (u: number) => 4 * u * (1 - u);

// ------------------------------------------------------------------ howl: rings of sparks at head height
/** The second ring of a howl leaves this long after the first (an echo). */
export const HOWL_ECHO = 0.18;
/** Sparks in one howl ring at adaptive quality 0, 1, 2 and up. */
export const howlSparks = (quality: number) => (quality >= 2 ? 22 : quality >= 1 ? 16 : 12);

/** Mote emitters (a mender's column and thread) run at this share of their rate at adaptive quality 0, 1, 2 and up. */
export const moteRate = (quality: number) => (quality >= 2 ? 1 : quality >= 1 ? 0.75 : 0.5);

// ------------------------------------------------------------------ arrows in flight
/** An arrow's shaft depth (in 3D) as a share of a held item's: a thin voxel shaft. */
export const ARROW_THIN = 0.5;
/** Half the arrow sprite's height (tiles): its shaft, not its base, rides the projectile's path. */
export const ARROW_MID = 1.5 / 16;

/** The ground-plane heading of a projectile from (x, y) to (tx, ty), as World3D.turned's yaw. */
export const flightYaw = (x: number, y: number, tx: number, ty: number) => Math.atan2(ty - y, tx - x);
