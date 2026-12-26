/**
 * Body language: how a standing model is bent this frame (both views), so a walker has weight and a creature shows
 * what it is about. Nothing is modelled for it: a pose is a lean, a squash and a lift on the picture already drawn, and
 * which of its walking pictures to show. The gait runs on the ground covered, not on the clock: feet keep up with the
 * body whatever its speed, and whoever stands still stands still (they breathe).
 * Cosmetic only: read from what is drawn, never written to the game. With reduced motion asked for, only the walking
 * pictures remain.
 */

/** What is remembered of a drawn body between frames (one per body, made when first seen). */
export interface Gait {
  x: number;
  y: number;
  /** When it was last drawn. */
  seen: number;
  /** Ground speed as seen (tiles/s, smoothed) and which way across the view it goes (-1..1, smoothed). */
  v: number;
  dir: number;
  /** The walk cycle (0..1: two steps) and how much of a walk it is (0 standing .. 1). */
  phase: number;
  walk: number;
  /** Had a quarry last frame, when it noticed the one it has, and when it lost the last. */
  hunting: boolean;
  noticed: number;
  lost: number;
  /** When that, and its attack timer, were last looked at (a longer while ago: it was out of view). */
  watched: number;
  timed: number;
  /** Its attack timer and whether it fought, last frame; when its last blow landed. */
  timer: number;
  fought: boolean;
  blow: number;
  /** How far it is drawn back for a blow (0..1). */
  back: number;
  /** How far down its weapon or tool is (0 raised for use .. 1 carried). */
  carry: number;
  /** The foot that came down last (0 or 1), and whether one did this frame (`footfall`). */
  foot: number;
  fell: boolean;
  /** The way it last faced for a reason, and when that was (`idleFace`). */
  face: number;
  faced: number;
  /** Its health when last drawn, and when it last lost some (`stung`). */
  hp: number;
  hurt: number;
}

/** A bend of the model: `lean` tiles sideways per tile of height (+ to the right), its width and height, its lift. */
export interface Pose {
  lean: number;
  sx: number;
  sy: number;
  lift: number;
}

export const newGait = (x: number, y: number): Gait => ({ x, y, seen: -9, v: 0, dir: 0, phase: 0, walk: 0, hunting: false, noticed: -9, lost: -9, watched: -9, timed: -9, timer: Infinity, fought: false, blow: -9, back: 0, carry: 1, foot: 0, fell: false, face: 0, faced: -9, hp: 0, hurt: -9 });
export const newPose = (): Pose => ({ lean: 0, sx: 1, sy: 1, lift: 0 });

/** How a kind of body moves. */
export interface Move {
  /** Tiles covered in one cycle (two steps, or one hop). */
  stride: number;
  /** How high a step (or a hop) lifts it, in tiles. */
  rise: number;
  /** Lean into the way it goes at a full walk, and the rocking from one foot to the other. */
  lean: number;
  rock: number;
  /** Depth of its breath, standing. */
  breath: number;
  /** How far it leans from one leg to the other, standing. */
  shift?: number;
  /** Moves by leaping off the ground: crouch, spring, land. */
  hops?: boolean;
}

export const PERSON: Move = { stride: 1.5, rise: 0.05, lean: 0.09, rock: 0.012, breath: 0.016, shift: 0.022 };
const WALKER: Move = { stride: 1.4, rise: 0.05, lean: 0.08, rock: 0, breath: 0.026 };
const HEAVY: Move = { stride: 1.7, rise: 0.05, lean: 0.03, rock: 0.055, breath: 0.022, shift: 0.02 };
const FLOATER: Move = { stride: 2, rise: 0, lean: 0.13, rock: 0, breath: 0.03 };
const MOVES: Record<string, Move> = {
  slime: { stride: 0.95, rise: 0.17, lean: 0.05, rock: 0, breath: 0.05, hops: true },
  toad: { stride: 1.35, rise: 0.24, lean: 0.06, rock: 0, breath: 0.045, hops: true },
  imp: { stride: 1.1, rise: 0.09, lean: 0.12, rock: 0, breath: 0.03 },
  humanoid: PERSON,
  captain: PERSON,
  bandit: { stride: 1.4, rise: 0.05, lean: 0.12, rock: 0.012, breath: 0.018, shift: 0.04 },
  husk: { stride: 1.2, rise: 0.02, lean: 0.05, rock: 0.07, breath: 0.03, shift: 0.05 },
  raider: { stride: 1.5, rise: 0.05, lean: 0.07, rock: 0.03, breath: 0.022, shift: 0.02 },
  mole: { stride: 0.8, rise: 0.02, lean: 0.03, rock: 0.05, breath: 0.035 },
  drift: { stride: 1.5, rise: 0.03, lean: 0.05, rock: 0.02, breath: 0.03 },
  bog: { stride: 1.6, rise: 0, lean: 0.08, rock: 0.05, breath: 0.045, shift: 0.035 },
  tender: { stride: 2, rise: 0, lean: 0.13, rock: 0, breath: 0.02, shift: 0.03 },
  gulper: { stride: 1.2, rise: 0.12, lean: 0.04, rock: 0, breath: 0.07, hops: true },
  leaper: { stride: 1.7, rise: 0.3, lean: 0.1, rock: 0, breath: 0.03, hops: true },
  troll: { stride: 1.7, rise: 0.05, lean: 0.05, rock: 0.07, breath: 0.03, shift: 0.03 },
  bulwark: { stride: 1.5, rise: 0.03, lean: 0.01, rock: 0.05, breath: 0.012 },
  wolf: { stride: 1.6, rise: 0.07, lean: 0.07, rock: 0, breath: 0.026 },
  boar: { stride: 1.15, rise: 0.035, lean: 0.05, rock: 0.02, breath: 0.03 },
  whelp: { stride: 1, rise: 0.09, lean: 0.07, rock: 0, breath: 0.035 },
  hare: { stride: 1.5, rise: 0.22, lean: 0.06, rock: 0, breath: 0.03, hops: true },
  brock: { stride: 1.05, rise: 0.03, lean: 0.05, rock: 0.05, breath: 0.03 },
  // (heaped by day it draws the same breath, all there is to tell it from a cairn beside the lichen on its slab)
  cairn: { stride: 1.25, rise: 0.05, lean: 0.02, rock: 0.06, breath: 0.012 },
  yoke: { stride: 1.3, rise: 0.035, lean: 0.03, rock: 0.045, breath: 0.03 },
  skulk: { stride: 1.2, rise: 0.04, lean: 0.14, rock: 0.03, breath: 0.035, shift: 0.04 },
  hound: { stride: 1.5, rise: 0.055, lean: 0.05, rock: 0.02, breath: 0.032 },
  stalker: { stride: 1.9, rise: 0.04, lean: 0.06, rock: 0, breath: 0.022 },
  heaver: { stride: 1.5, rise: 0.05, lean: 0.04, rock: 0.075, breath: 0.028, shift: 0.03 },
  wraith: FLOATER,
  wisp: FLOATER,
  golem: HEAVY,
  brute: HEAVY,
  bear: HEAVY,
  colossus: HEAVY,
  // the great ones (bossrows.ts): slow, long steps that bring the whole weight down (strides are for size 1)
  mossback: { stride: 1.3, rise: 0.045, lean: 0.015, rock: 0.05, breath: 0.018, shift: 0.012 },
  murkmother: { stride: 1.6, rise: 0, lean: 0.09, rock: 0.07, breath: 0.03, shift: 0.05 },
  kilnheart: { stride: 1.1, rise: 0.04, lean: 0.01, rock: 0.07, breath: 0.03 },
  shepherd: { stride: 1.7, rise: 0.02, lean: 0.07, rock: 0.02, breath: 0.014, shift: 0.03 },
  maw: { stride: 0.9, rise: 0.05, lean: 0.03, rock: 0.05, breath: 0.05 },
  veyr: { stride: 1.7, rise: 0.03, lean: 0.07, rock: 0.02, breath: 0.018, shift: 0.03 },
  gorrath: { stride: 1.6, rise: 0.06, lean: 0.03, rock: 0.06, breath: 0.035, shift: 0.025 },
  hollowbone: { stride: 1.8, rise: 0, lean: 0.1, rock: 0.02, breath: 0.02, shift: 0.035 },
  bell: { stride: 1.2, rise: 0.04, lean: 0.02, rock: 0.11, breath: 0.01, shift: 0.05 },
  boss: HEAVY,
  treeling: HEAVY,
  serpent: { stride: 1.2, rise: 0, lean: 0.03, rock: 0.05, breath: 0.03 },
};
export const moveOf = (shape: string): Move => MOVES[shape] ?? WALKER;

/** Slower than this (tiles/s) is standing: a server's small corrections of a place are no walk. */
const STANDS = 0.35;
/** Farther than this in one frame is a jump of the view or the body, not a stride. */
const LEAP = 1.5;

/** A body not looked at for this long (s) is coming into view: what happened meanwhile is not news. */
const AWAY = 1;

/** It is drawn now, at (x, y). One coming back into view starts from rest: the ground it covered unseen is no step, and what it drew back for is past. */
export function sight(b: Gait, x: number, y: number, t: number): void {
  if (!(t - b.seen < AWAY)) ((b.x = x), (b.y = y), (b.v = b.dir = b.phase = b.walk = b.back = b.hp = 0));
  b.seen = t;
}

/** Follow a body to where it is drawn this frame. */
export function follow(b: Gait, x: number, y: number, dt: number, stride: number): void {
  const dx = x - b.x;
  const dy = y - b.y;
  b.x = x;
  b.y = y;
  if (!(dt > 0)) return;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > LEAP) return void ((b.v = b.walk = b.phase = 0), (b.dir = 0));
  const k = Math.min(1, dt * 10);
  b.v += (d / dt - b.v) * k;
  const goes = b.v > STANDS;
  // sideways only: walking up or down the view leans nowhere
  b.dir += ((goes && d > 1e-5 ? dx / d : 0) - b.dir) * k;
  b.walk = goes ? Math.min(1, b.walk + dt * 9) : Math.max(0, b.walk - dt * 6);
  if (b.walk <= 0) b.phase = 0;
  else b.phase = (b.phase + d / stride) % 1;
  const foot = b.phase < 0.5 ? 0 : 1;
  b.fell = goes && b.walk > 0.6 && foot !== b.foot;
  b.foot = foot;
}

/** Did a foot come down this frame (a hopper: did it land)? */
export const footfall = (b: Gait, m: Move): boolean => b.fell && (!m.hops || b.foot === 0);

/** How far off the ground its walk has it now (tiles): its shade on the ground draws in with it. */
export function aloft(b: Gait, m: Move): number {
  if (b.walk <= 0 || !m.hops || b.phase < 0.3) return 0;
  return m.rise * Math.sin(((b.phase - 0.3) / 0.7) * Math.PI) * b.walk;
}

/** Seconds somebody goes on looking the way they last had a reason to. */
const LOOKS_ON = 4;
/**
 * The way a person faces (1 right, -1 left): `for_` where they walk, fight or work, 0 with no reason. Then, after a
 * moment, they look about them, each in their own time (`still`: they keep to one side of their own).
 */
export function idleFace(b: Gait, for_: number, t: number, seed: number, still = false): number {
  if (for_) {
    b.faced = t;
    return (b.face = for_);
  }
  if (b.face && t - b.faced < LOOKS_ON) return b.face;
  return Math.sin(seed * 7) + (still ? 0 : 0.9 * Math.sin(t * 0.23 + seed * 5) + 0.5 * Math.sin(t * 0.61 + seed * 3)) < 0 ? -1 : 1;
}

/** The walking picture: 0 standing (and passing), 1 and 2 the two steps. */
export function stepOf(b: Gait): 0 | 1 | 2 {
  if (b.walk < 0.15) return 0;
  return b.phase < 0.3 ? 1 : b.phase < 0.5 ? 0 : b.phase < 0.8 ? 2 : 0;
}

const TAU = Math.PI * 2;
export const NOTICE = 0.34;

/** The pose of its walk and its breath (into `out`): `t` the view's seconds, `seed` keeps a crowd out of step. */
export function bodyPose(b: Gait, m: Move, t: number, seed: number, out: Pose): Pose {
  const w = b.walk;
  const u = b.phase;
  let sy = 1 + Math.sin(t * 2.2 + seed) * m.breath * (1 - w);
  let lift = 0;
  let lean = b.dir * m.lean * w;
  if (w < 1 && m.shift) lean += m.shift * Math.sin(t * 0.8 + seed * 1.7) * (1 - w);
  if (w > 0) {
    if (m.hops) {
      // gather on the ground, spring, stretch in the air
      if (u < 0.3) sy -= 0.2 * Math.sin((u / 0.3) * Math.PI) * w;
      else {
        const up = Math.sin(((u - 0.3) / 0.7) * Math.PI);
        lift = m.rise * up * w;
        sy += 0.1 * up * w;
      }
    } else if (m.rise > 0 || m.rock > 0) {
      // lowest as a foot comes down, highest as the legs pass
      const up = 0.5 - 0.5 * Math.cos(2 * TAU * (u - 0.15));
      lift = m.rise * up * w;
      if (m.rise > 0) sy -= 0.045 * (1 - up) * w;
      lean += m.rock * Math.sin(TAU * u) * w;
    }
  }
  out.lean = lean;
  out.sy = sy;
  out.sx = 1 - (sy - 1) * 0.5;
  out.lift = lift;
  return out;
}

/**
 * Keep in mind whether a creature hunts, to tell when it notices someone: not what it was already after when it came into
 * view. Also for one drawn without body language (lurking, underground), so that it still starts as it bursts out.
 */
export function watch(b: Gait, t: number, hunts: boolean): void {
  const came = !(t - b.watched < AWAY);
  b.watched = t;
  if (came) {
    b.hunting = hunts;
    b.noticed = -9;
  } else if (hunts !== b.hunting) {
    b.hunting = hunts;
    // (one lost for a moment and found again is no news: it does not start twice)
    if (!hunts) b.lost = t;
    else if (t - b.lost > 1.5) b.noticed = t;
  }
}

/** What a creature shows of its state, on top of its walk. `hp`: what is left of its health (0..1). */
export function mood(b: Gait, m: Move, t: number, seed: number, hunts: boolean, hp: number, out: Pose): Pose {
  watch(b, t, hunts);
  if (hunts) out.lean += b.dir * m.lean * 0.7 * b.walk;
  // it starts at whoever it has just noticed
  const n = (t - b.noticed) / NOTICE;
  if (n >= 0 && n < 1 && m.rise > 0) {
    const up = Math.sin(n * Math.PI);
    out.lift += 0.16 * up;
    grow(out, 0.09 * up);
  }
  // badly hurt: low on its legs, panting, and favouring one side
  if (hp < 0.35) {
    grow(out, -0.055 + Math.sin(t * 9 + seed) * 0.022 * (1 - b.walk));
    if (b.phase > 0 && b.phase < 0.5) grow(out, -0.07 * b.walk);
  }
  return out;
}

/**
 * Seconds since its last blow landed, seen from its attack timer starting over: so the blow that ends a fight is struck
 * through too, when the foe and the fight are already gone.
 */
export function sinceBlow(b: Gait, timer: number, fights: boolean, t: number): number {
  // coming into view: what was missed while away is forgotten
  if (!(t - b.timed < AWAY)) b.blow = -9;
  else if ((fights || b.fought) && timer > b.timer + 0.05) b.blow = t;
  b.timed = t;
  b.timer = timer;
  b.fought = fights;
  return t - b.blow;
}

/**
 * A blow's step of `step` tiles (back below 0) for a body at (x, y), into `out`: towards `to`, never past half
 * the room between two bodies (`size`: the creature's of the two), so that both may strike at once and neither is lost in the
 * other; with nobody known there, a short one the way `face` looks.
 */
export function stepTo(out: [number, number], step: number, x: number, y: number, to: { x: number; y: number } | null | undefined, face: number, size = 1): [number, number] {
  out[0] = out[1] = 0;
  if (!step) return out;
  if (!to) return ((out[0] = Math.sign(face) * Math.min(step, 0.22)), out);
  const dx = to.x - x;
  const dy = to.y - y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.05) return out;
  const k = Math.min(step, Math.max(0.05, (d - 0.4 - 0.4 * size) / 2)) / d;
  out[0] = dx * k;
  out[1] = dy * k;
  return out;
}

/**
 * Drawing back over the last moments before a blow (`left` seconds to it, `Infinity`: none to come), away from the side it
 * faces. It lets go in a moment, as the blow falls or as its quarry gets away. The blows drawn are blows.ts's; this is
 * what the realm's wire is held to (how early a page knows of a blow).
 */
export const WIND_UP = 0.24;
export function windUp(out: Pose, b: Gait, left: number, face: number, dt: number): Pose {
  const k = left > 0 && left < WIND_UP ? 1 - left / WIND_UP : 0;
  b.back = Math.max(k, b.back - dt * 8);
  if (b.back <= 0) return out;
  out.lean -= Math.sign(face) * 0.15 * b.back;
  return grow(out, -0.07 * b.back);
}

/** Seconds the picture of a blow landing is held, and that of one taken (a boss's blow, twice as long). */
export const BLOW_SHOWN = 0.16;
export const HURT_SHOWN = 0.12;
/**
 * Which of the two to show, if any: 1 its own blow (`since` seconds old), 2 one it took (`stung` seconds ago, of strength
 * `k` as `squeeze`). A boss, struck by a crowd all the time, only shows a crit.
 */
export function blowShown(since: number, stung: number, k: number, boss: boolean): 0 | 1 | 2 {
  if (since >= 0 && since < BLOW_SHOWN * (boss ? 2 : 1)) return 1;
  return stung >= 0 && stung < HURT_SHOWN * (boss ? 1.5 : 1) && k >= (boss ? 1 : 0.5) ? 2 : 0;
}

/** Taller by `k` of its height, and narrower for it (squatter and wider below 0). */
export function grow(out: Pose, k: number): Pose {
  out.sy += k;
  out.sx -= k * 0.6;
  return out;
}

/**
 * How far from its resting angle a body holds its weapon or tool (radians, facing right): lowered to `carry` while there
 * is no use for it (then it swings a little with the steps, unless `calm`), raised within a moment when there is.
 */
export function holdAt(b: Gait, rest: number, carry: number | undefined, use: boolean, dt: number, calm = false): number {
  b.carry += ((use ? 0 : 1) - b.carry) * Math.min(1, dt * 12);
  const sway = calm ? 0 : Math.sin(TAU * b.phase) * 0.09 * b.walk * b.carry;
  return sway + (carry === undefined ? 0 : (carry - rest) * b.carry);
}

/** How hard a blow of strength `k` still squeezes a body, `since` seconds after it (a crit holds for `hold` first). */
export function squeeze(since: number, k: number, hold = 0): number {
  if (!(since >= 0) || !(k > 0)) return 0;
  const u = Math.max(0, since - hold) / 0.2;
  return u >= 1 ? 0 : 0.26 * k * (1 - u) * (1 - u);
}

/** Seconds since somebody last lost health in view. A loss under a hundredth of it (a poison, a burn) is no blow. */
export function stung(b: Gait, hp: number, maxHp: number, t: number): number {
  if (hp < b.hp - maxHp * 0.01) b.hurt = t;
  b.hp = hp;
  return t - b.hurt;
}

/** How far a body slides along as the last blow fells it (tiles, at size 1), `u` (0..1) of its fall gone by. */
export const thrown = (u: number): number => 0.34 * (1 - (1 - Math.min(1, Math.max(0, u))) ** 2);

/** How a body goes down: on its side (what stands tall), over on its back with its legs up (a beast), or in a heap (what has no bones, or is one). */
export type Fall = 'side' | 'over' | 'heap';
const HEAPS = new Set(['slime', 'wraith', 'wisp', 'cairn']);
const UPRIGHT = new Set(['humanoid', 'captain', 'warlord', 'treeling', 'golem', 'brute', 'imp', 'troll', 'colossus', 'boss', 'horror']);
export const fallOf = (shape: string): Fall => (HEAPS.has(shape) ? 'heap' : UPRIGHT.has(shape) ? 'side' : 'over');

/** A body on its way down: its turn across the view (radians, + to the right), how high its middle is (tiles), its width and height. */
export interface Down {
  roll: number;
  mid: number;
  sx: number;
  sy: number;
}
/** Into `out`: a body of `w` by `h` tiles, `u` of the way down (0..1). It always touches the ground, but for the toss of one going over. */
export function falling(how: Fall, w: number, h: number, u: number, dir: number, out: Down): Down {
  out.sx = 1 + (how === 'heap' ? 0.4 * u : 0);
  out.sy = 1 - (how === 'heap' ? 0.72 * u : 0);
  out.roll = how === 'heap' ? 0 : dir * u * (how === 'side' ? 1.45 : 2.85);
  const c = Math.abs(Math.cos(out.roll)), s = Math.abs(Math.sin(out.roll));
  // (a figure is narrower than its picture: arms and all it lies lower than that)
  out.mid = 0.5 * (h * c + (how === 'side' ? 0.75 * w : w) * s) * out.sy + (how === 'over' ? 0.16 * Math.sin(Math.PI * Math.min(1, u)) : 0);
  return out;
}

/** A small glad hop, `since` seconds after something came to hand. */
export function gladHop(since: number, out: Pose): Pose {
  const u = since / 0.26;
  if (!(u >= 0) || u >= 1) return out;
  const up = Math.sin(u * Math.PI);
  out.lift += 0.07 * up;
  return grow(out, u < 0.3 ? -0.06 : 0.05 * up);
}

/**
 * Bend a model matrix (column-major, upright, already scaled by `scale`): the pose's width and height, and its lean as
 * a shear, so the feet stay planted and the shadow follows. No trigonometry, nothing made.
 */
export function bend(e: number[], p: Pose, scale: number): void {
  e[0] *= p.sx;
  e[10] *= p.sx;
  e[5] *= p.sy;
  e[4] = p.lean * scale * p.sy;
}
