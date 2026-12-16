/**
 * What reaches the player's ears from the realm around them (Sound 4), read from the real game state a few times a
 * second: where an open rift and a waking world boss are, how many adventurers stand close and which of them are
 * walking, and whether a hearth is near inside a settlement's walls. Fills a reused `Hearing` (no allocation per scan);
 * the sounds themselves are in realm.ts.
 */

import type { Game } from '../game/game';
import type { AgentState } from '../game/state';
import { activeWorldBoss } from '../game/worldboss';
import { stepKind, type StepKind } from './ambience';

/** Tiles within which adventurers make a crowd (about the screen around the player). */
export const CROWD_R = 12;
/** Tiles within which an adventurer's footsteps are heard. */
export const STEP_R = 10;
/** The nearest adventurers remembered (their murmurs, their spoken lines). */
export const MAX_NEAR = 12;
/** The nearest walking adventurers whose steps are heard. */
export const MAX_STEPPERS = 5;

export interface Hearing {
  /** Below ground: nothing of the surface is heard. */
  delve: boolean;
  /** The listener (the player) at the last scan. */
  x: number;
  y: number;
  /** 0 by day, 1 at night (render/daylight.ts). */
  night: number;
  /** Distance (tiles) and east-west offset to the open rift; Infinity when none is open. */
  riftD: number;
  riftDx: number;
  /** The same for the world boss while it walks the realm. */
  bossD: number;
  bossDx: number;
  /** The crowd: adventurers within CROWD_R, each counted by its closeness (1 within 3 tiles), and its weighted offset. */
  crowd: number;
  crowdDx: number;
  /** The nearest adventurers within CROWD_R, nearest first (the first `nearN` are valid). */
  near: (AgentState | null)[];
  nearD: Float64Array;
  nearN: number;
  /** The nearest walking adventurers within STEP_R and the ground under each. */
  steppers: (AgentState | null)[];
  stepD: Float64Array;
  stepKinds: StepKind[];
  stepN: number;
  /** Inside a settlement's walls (town, an outpost), and the distance and offset to the nearest hearth. */
  settled: boolean;
  hearthD: number;
  hearthDx: number;
}

export function newHearing(): Hearing {
  return {
    delve: false,
    x: 0,
    y: 0,
    night: 0,
    riftD: Infinity,
    riftDx: 0,
    bossD: Infinity,
    bossDx: 0,
    crowd: 0,
    crowdDx: 0,
    near: new Array<AgentState | null>(MAX_NEAR).fill(null),
    nearD: new Float64Array(MAX_NEAR),
    nearN: 0,
    steppers: new Array<AgentState | null>(MAX_STEPPERS).fill(null),
    stepD: new Float64Array(MAX_STEPPERS),
    stepKinds: new Array<StepKind>(MAX_STEPPERS).fill('grass'),
    stepN: 0,
    settled: false,
    hearthD: Infinity,
    hearthDx: 0,
  };
}

/** Insert `a` at distance `d` into a nearest-first list of capacity `refs.length`; returns the new count. */
function insertNearest(refs: (AgentState | null)[], ds: Float64Array, n: number, a: AgentState, d: number): number {
  const cap = refs.length;
  if (n === cap && d >= ds[cap - 1]) return n;
  let i = Math.min(n, cap - 1);
  while (i > 0 && ds[i - 1] > d) {
    refs[i] = refs[i - 1];
    ds[i] = ds[i - 1];
    i--;
  }
  refs[i] = a;
  ds[i] = d;
  return Math.min(cap, n + 1);
}

/** Fill `h` from the game (call a few times a second). `night` from render/daylight.ts. */
export function scanRealm(g: Game, h: Hearing, night: number): void {
  const px = g.p.x;
  const py = g.p.y;
  h.x = px;
  h.y = py;
  h.night = night;
  h.delve = !!g.delve;
  h.riftD = h.bossD = h.hearthD = Infinity;
  h.riftDx = h.bossDx = h.hearthDx = 0;
  h.crowd = h.crowdDx = 0;
  h.nearN = h.stepN = 0;
  h.settled = false;
  for (let i = 0; i < h.near.length; i++) h.near[i] = null;
  for (let i = 0; i < h.steppers.length; i++) h.steppers[i] = null;
  if (h.delve) return;
  const R = g.s.rift;
  if (R.active) {
    h.riftDx = R.x - px;
    h.riftD = Math.hypot(h.riftDx, R.y - py);
  }
  const wb = activeWorldBoss(g);
  if (wb) {
    h.bossDx = wb.boss.x - px;
    h.bossD = Math.hypot(h.bossDx, wb.boss.y - py);
  }
  // the crowd
  let wSum = 0;
  let wDx = 0;
  for (const a of g.s.agents) {
    if (!a.online) continue;
    const dx = a.x - px;
    const dy = a.y - py;
    if (Math.abs(dx) > CROWD_R || Math.abs(dy) > CROWD_R) continue;
    const d = Math.hypot(dx, dy);
    if (d > CROWD_R) continue;
    const w = d <= 3 ? 1 : Math.max(0, (CROWD_R - d) / (CROWD_R - 3));
    wSum += w;
    wDx += w * dx;
    h.nearN = insertNearest(h.near, h.nearD, h.nearN, a, d);
    if (d <= STEP_R) {
      const rt = g.sim.rt.get(a.id);
      if (rt && rt.path.length > 0) h.stepN = insertNearest(h.steppers, h.stepD, h.stepN, a, d);
    }
  }
  h.crowd = wSum;
  h.crowdDx = wSum > 0 ? wDx / wSum : 0;
  for (let i = 0; i < h.stepN; i++) {
    const a = h.steppers[i]!;
    h.stepKinds[i] = stepKind(g.world.tile(Math.floor(a.x), Math.floor(a.y)));
  }
  // a hearth inside the walls
  const w = g.world;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  h.settled = w.inTown(ix, iy) || w.inOutpost(ix, iy) || !!w.outpostAt(ix, iy);
  if (h.settled)
    for (const st of w.stations) {
      if (st.id !== 'hearth') continue;
      const dx = st.bx + st.w / 2 - px;
      const d = Math.hypot(dx, st.by + st.h / 2 - py);
      if (d < h.hearthD) (h.hearthD = d), (h.hearthDx = dx);
    }
}
