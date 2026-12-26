/**
 * The yoked (docs/design/wild2.md, "Release 2"; the Slagyoke): two bodies and one blow between them.
 * Two of one haunt that are both up are a pair for life. In a fight they part to either side of their quarry's line, the
 * chain on the ground between them (the warning), then run: it sweeps whoever its front passes. Something solid under the
 * chain, a trunk or a rock, stops it dead and throws both down, open to every blow; a run that meets nobody only winds
 * them. One dead, the other drags the chain: slow for good, and it never runs or pairs again. One whose fellow has not
 * come yet (or a newcomer beside a widow) is an ordinary beast.
 */
import { dist } from '../../core/util';
import { floatOnPlayer, markHazard, solidAt, victims, winded } from '../behaviors';
import { eliteOnHit } from '../elites';
import type { ChainRun, Game, Monster, Ref } from '../game';
import { LEASH_R } from '../shares';

/** How far apart they run, so how long the chain is: the lane is this wide (tiles). A step from its middle to clear is half of it. */
export const CHAIN_WIDE = 5;
/** The warning: seconds they walk apart, the lane on the ground. */
export const CHAIN_WIND = 1.3;
/** The first run comes this long into a fight, the next ones this long after the last ended. */
export const CHAIN_FIRST = 2.5;
export const CHAIN_CD = 7;
/** How far they run, the least worth starting, and how far before their quarry the line begins (tiles). */
export const CHAIN_LONG = 10;
const CHAIN_LEAST = 4;
const CHAIN_BACK = 3;
/** Tiles a second. */
export const CHAIN_SPEED = 8;
/** What the chain does, in blows of the one that leads. */
export const CHAIN_MUL = 2.8;
/** Both must be this near their quarry to begin, and it this near their home. */
const YOKE_REACH = 7;
const YOKE_HOME = 12;
/** Snagged: how long both lie sprawling, and what a blow does to them meanwhile. */
export const SNAG_DOWN = 3.5;
export const SNAG_MUL = 1.5;
/** A run that met nobody: they stand winded this long. */
export const MISS_DOWN = 2.5;
/** After any run, the least before their next swing. */
const CHAIN_REST = 0.8;
/** The one left: how much slower, for good. */
export const WIDOW_SLOW = 40;
/** What a chain catches on is looked for this often along its way, and this often across it (tiles). */
const SNAG_STEP = 0.25;
const SNAG_ACROSS = 0.5;
const HALF = CHAIN_WIDE / 2;
/** This near its end of the line when the walk is over, or the run is called off (tiles). */
const END_NEAR = 1;
const IRON = '#c9bfb2';

/** How far through their parting they are (0 the lane is laid .. 1 they run), or -1 when not. */
export function chainWindup(now: number, m: Monster): number {
  const C = m.chain;
  if (!C || now >= C.off) return -1;
  return Math.max(0, Math.min(1, 1 - (C.off - now) / C.wind));
}

/** Is (x, y) in the lane still ahead of the chain (within `pad` more of it)? */
export function inChain(C: ChainRun, x: number, y: number, pad = 0): boolean {
  const px = x - C.x0;
  const py = y - C.y0;
  const along = px * C.ux + py * C.uy;
  return along >= C.at - pad && along <= C.len + pad && Math.abs(py * C.ux - px * C.uy) <= HALF + pad;
}

/** The other of the pair, if it is here and alive. */
export function yokeMate(g: Game, m: Monster): Monster | undefined {
  if (m.mate === undefined || m.mate < 0) return undefined;
  for (const o of g.monsters) if (o.id === m.mate) return o.dead ? undefined : o;
  return undefined;
}

/** Look for a fellow of the same haunt that has none: the nearest. (By its kind's id: an elite's def is its own.) */
function pairUp(g: Game, m: Monster): Monster | undefined {
  let best: Monster | undefined;
  let bd = Infinity;
  for (const o of g.monsters) {
    if (o === m || o.dead || o.mate !== undefined || o.def.id !== m.def.id || o.spawner !== m.spawner) continue;
    const d = dist(m.x, m.y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  if (best) {
    m.mate = best.id;
    best.mate = m.id;
  }
  return best;
}

/** `m` takes up its mate's fight, if it can hold to it: near enough its own home, and the quarry not somewhere safe. */
function joinIn(g: Game, m: Monster, foe: Ref): void {
  if (m.target || m.dead || dist(m.x, m.y, m.homeX, m.homeY) > LEASH_R - 3) return;
  const p = g.posOf(foe);
  if (p && !g.world.safeAt(p.x, p.y) && dist(m.x, m.y, p.x, p.y) < LEASH_R) m.target = foe;
}

/** A blow on one is a quarry for both. */
export function yokedHit(g: Game, m: Monster, src: Ref): void {
  const o = yokeMate(g, m);
  if (o) joinIn(g, o, src);
}

export const sprawling = (now: number, m: Monster): boolean => now < (m.sprawlUntil ?? 0);

export const yokedTaken = (g: Game, m: Monster): number => (sprawling(g.now, m) ? SNAG_MUL : 1);

/** One is dead: the other drags the chain from now on. */
export function yokedDeath(g: Game, m: Monster): void {
  const o = yokeMate(g, m);
  m.chain = undefined;
  if (!o) return;
  o.mate = -1;
  o.chain = o.chainAt = undefined;
  drag(g, o);
  g.floatSeen(o.x, o.y - 0.9 * o.size, 'drags the chain', IRON, false, true);
}

function drag(g: Game, m: Monster): void {
  m.slowPct = WIDOW_SLOW;
  m.slowUntil = g.now + 3600;
}

/** Can `m` stand at (x, y) on a run: open ground, no safe place, and not so far from home that it would let go? */
function footing(g: Game, m: Monster, x: number, y: number): boolean {
  return g.world.walkable(Math.floor(x), Math.floor(y)) && !g.world.safeAt(x, y) && dist(x, y, m.homeX, m.homeY) <= LEASH_R - 0.5;
}

/** Is anything solid under the chain, `a` tiles along? */
function snagAt(g: Game, C: ChainRun, a: number): boolean {
  for (let s = -HALF + 0.5; s <= HALF - 0.5 + 1e-6; s += SNAG_ACROSS) if (solidAt(g, C.x0 + C.ux * a - C.uy * s, C.y0 + C.uy * a + C.ux * s)) return true;
  return false;
}

/** On which side of the line `m` runs: +1 along (-uy, ux), or -1. Theirs as they stand; the one that leads takes the +1 of a tie. */
function sideOf(m: Monster, o: Monster, C: ChainRun): number {
  const s = (m.y - o.y) * C.ux - (m.x - o.x) * C.uy;
  return s > 1e-6 ? 1 : s < -1e-6 ? -1 : m.id === C.lead ? 1 : -1;
}

/** Rough ground: the headings tried in turn (radians off the straight one), each from both distances before the quarry. */
const TURNS = [0, 0.45, -0.45, 0.9, -0.9];
const BACKS = [CHAIN_BACK, CHAIN_BACK / 2];

/** The run at the quarry at (tx, ty), as straight as the ground allows, or null: no room for any. */
export function planRun(g: Game, m: Monster, o: Monster, tx: number, ty: number): ChainRun | null {
  const mx = (m.x + o.x) / 2;
  const my = (m.y + o.y) / 2;
  let d = dist(mx, my, tx, ty);
  let ux = d > 0.3 ? (tx - mx) / d : 0;
  let uy = d > 0.3 ? (ty - my) / d : 0;
  if (!ux && !uy) {
    // (it stands between them: across the line from one to the other)
    d = dist(m.x, m.y, o.x, o.y);
    ux = d > 0.05 ? -(o.y - m.y) / d : 1;
    uy = d > 0.05 ? (o.x - m.x) / d : 0;
  }
  for (const turn of TURNS) {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    for (const back of BACKS) {
      const C = lay(g, m, o, tx, ty, ux * c - uy * s, ux * s + uy * c, back);
      if (C) return C;
    }
  }
  return null;
}

/** The run along (ux, uy) from `back` tiles before the quarry, or null: something stands where it begins, or it is too short. */
export function lay(g: Game, m: Monster, o: Monster, tx: number, ty: number, ux: number, uy: number, back: number): ChainRun | null {
  const C: ChainRun = { lead: m.id, x0: tx - ux * back, y0: ty - uy * back, ux, uy, len: 0, off: g.now + CHAIN_WIND, wind: CHAIN_WIND, at: 0, hit: [] };
  const side = sideOf(m, o, C) * HALF;
  const open = (a: number) =>
    footing(g, m, C.x0 + ux * a - uy * side, C.y0 + uy * a + ux * side) && footing(g, o, C.x0 + ux * a + uy * side, C.y0 + uy * a - ux * side);
  if (!open(0) || snagAt(g, C, 0)) return null;
  while (C.len < CHAIN_LONG && open(C.len + 0.5)) C.len += 0.5;
  return C.len < CHAIN_LEAST ? null : C;
}

function stop(g: Game, m: Monster, o: Monster, wait: number): void {
  m.chain = o.chain = undefined;
  m.chainAt = g.now + wait;
}

/** The walk apart: each to its end of the line, there as the warning runs out. */
function part(g: Game, m: Monster, o: Monster, C: ChainRun, dt: number): void {
  const left = C.off - g.now;
  const k = Math.min(1, dt / Math.max(dt, left + dt));
  const side = sideOf(m, o, C) * HALF;
  const go = (b: Monster, s: number) => {
    g.moveEntity(b, (C.x0 - C.uy * s - b.x) * k, (C.y0 + C.ux * s - b.y) * k);
    b.face = Math.sign(C.ux) || b.face;
  };
  go(m, side);
  go(o, -side);
}

/** The run, up to `now`: whoever the chain's front passes is struck, once; the first thing solid under it ends it. */
function sweep(g: Game, m: Monster, o: Monster, C: ChainRun): void {
  const side = sideOf(m, o, C) * HALF;
  const a0 = C.at;
  let a1 = Math.min(C.len, Math.max(a0, (g.now - C.off) * CHAIN_SPEED));
  let snag = false;
  for (let k = Math.floor(a0 / SNAG_STEP) + 1; k * SNAG_STEP <= a1; k++)
    if (snagAt(g, C, k * SNAG_STEP)) {
      a1 = k * SNAG_STEP;
      snag = true;
      break;
    }
  C.at = a1;
  const put = (b: Monster, s: number) => {
    b.x = C.x0 + C.ux * a1 - C.uy * s;
    b.y = C.y0 + C.uy * a1 + C.ux * s;
    b.face = Math.sign(C.ux) || b.face;
  };
  put(m, side);
  put(o, -side);
  const dmg = m.dmg * CHAIN_MUL;
  let struck = false;
  const caught = victims(g, (x, y) => {
    const px = x - C.x0;
    const py = y - C.y0;
    const along = px * C.ux + py * C.uy;
    return along >= a0 - 0.3 && along <= a1 + 0.3 && Math.abs(py * C.ux - px * C.uy) <= HALF && !g.world.safeAt(x, y);
  });
  for (const ref of caught) {
    if (C.hit.includes(ref)) continue;
    C.hit.push(ref);
    const p = g.posOf(ref);
    if (p) g.addFx('slam', p.x, p.y, '0.5');
    floatOnPlayer(g, ref, 'Swept off your feet!', '#ffb36a');
    g.monsterStrike(m, ref, dmg);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
  if (!snag && a1 < C.len) return;
  if (m.chain !== C) return; // (a blow given back felled one of them)
  const down = snag ? SNAG_DOWN : C.hit.length ? 0 : MISS_DOWN;
  for (const b of [m, o]) {
    if (snag) {
      b.sprawlUntil = g.now + down;
      g.floatSeen(b.x, b.y - 0.9 * b.size, 'Sprawling!', '#c8e0ff', true);
    } else if (down) b.windedUntil = g.now + down;
    b.atkTimer = Math.max(b.atkTimer, down, CHAIN_REST);
  }
  if (snag) g.addFx('slam', C.x0 + C.ux * a1, C.y0 + C.uy * a1, '0.7');
  stop(g, m, o, down + CHAIN_CD * (m.elite?.atkMul ?? 1));
}

/** True while it owns the frame: parting, running, or down. */
export function yokedTick(g: Game, m: Monster, dt: number): boolean {
  const now = g.now;
  if (m.mate === -1) {
    // (another's slow wore off, or is weaker than the chain: the chain drags all the same)
    if (now >= (m.slowUntil ?? 0) || (m.slowPct ?? 0) < WIDOW_SLOW) drag(g, m);
    return sprawling(now, m) || winded(g, m);
  }
  let o = yokeMate(g, m);
  if (!o) {
    // (its mate went with its part of the land, not by a death: it may find another)
    m.mate = m.chain = m.chainAt = undefined;
    if (Math.floor(now + m.id * 0.37) !== Math.floor(now - dt + m.id * 0.37)) o = pairUp(g, m);
    if (!o) return sprawling(now, m) || winded(g, m);
  }
  const C = m.chain;
  if (C) {
    if (m.id !== C.lead) {
      if (o.chain !== C) m.chain = undefined;
      return true;
    }
    if (now < C.off) part(g, m, o, C, dt);
    else {
      const side = C.at === 0 ? sideOf(m, o, C) * HALF : 0;
      const off = (b: Monster, s: number) => dist(b.x, b.y, C.x0 - C.uy * s, C.y0 + C.ux * s) > END_NEAR;
      if (side && (off(m, side) || off(o, -side))) stop(g, m, o, 1); // (something kept one of them from its end)
      else sweep(g, m, o, C);
    }
    return true;
  }
  if (sprawling(now, m) || winded(g, m)) return true;
  if (m.target) joinIn(g, o, m.target);
  if (m.id > o.id) return false;
  // the one that leads: when, and where
  const foe = m.target ?? o.target;
  if (!foe) {
    m.chainAt = undefined;
    return false;
  }
  if (m.chainAt === undefined) m.chainAt = now + CHAIN_FIRST;
  if (now < m.chainAt || sprawling(now, o) || winded(g, o)) return false;
  const t = g.posOf(foe);
  if (!t || dist(m.x, m.y, t.x, t.y) > YOKE_REACH || dist(o.x, o.y, t.x, t.y) > YOKE_REACH) return false;
  const run = dist(t.x, t.y, m.homeX, m.homeY) > YOKE_HOME || g.world.safeAt(t.x, t.y) ? null : planRun(g, m, o, t.x, t.y);
  if (!run) {
    m.chainAt = now + 1;
    return false;
  }
  m.chain = o.chain = run;
  markHazard(g, m);
  markHazard(g, o);
  g.floatSeen((m.x + o.x) / 2, (m.y + o.y) / 2 - 0.9 * m.size, 'they part…', '#ffb36a', false, true);
  return true;
}
