/**
 * The cairn (docs/design/wild2.md §2.3; the Cairnback).
 * By day it is a heap of stones by the ridge path, and a blow on it does little more than half its work; struck down to CAIRN_FLOOR it
 * gets up and fights with the life it has left. At dusk it shakes itself out by itself, and hunts until dawn. Nobody wakes
 * it by walking past. As it gets up, and again at half the life it got up with, it stamps: a ring to step out of. One that
 * has never risen lies as a heap at any hour and stirs at once by night, so that its first ring is always seen.
 */
import { dist } from '../../core/util';
import { dayPhase } from '../../render/daylight';
import { floatOnPlayer, markHazard, victims } from '../behaviors';
import { eliteOnHit } from '../elites';
import type { Game, Monster, Ref } from '../game';
import { LEASH_R, unscale } from '../shares';

/** What a blow does to a heap of stones. */
export const CAIRN_STONE = 0.6;
/** ...until this much of its life is left: no blow takes a heap below it, and the one that gets there gets it up. */
export const CAIRN_FLOOR = 0.5;
/** Seconds it takes to shake itself out (the warning) and to settle. */
export const CAIRN_WAKE = 2;
/** How near it notices a player once it is up. */
export const CAIRN_SEE = 6;

/** The stamp: the ring's radius, the seconds it fills (it shows faint before that), what it does, in blows (the Snapper's numbers). */
export const STOMP_R = 1.9;
export const STOMP_WIND = 1;
export const STOMP_MUL = 1.5;
/** The second stamp's ring shows faint this long before it fills (the first one's: CAIRN_WAKE less STOMP_WIND). */
const STOMP_FAINT = 0.4;
/** After a stamp, the least before its next swing: whoever stepped back in sees it coming. */
const STOMP_REST = 0.8;
const STONE = '#d8d2c0';

/** How far its foot is up: 0 until the last STOMP_WIND, then 0..1 as it comes down; -1 if it is not. `m.stompOff`: when it lands. */
export function stompWindup(now: number, m: Monster): number {
  if (m.stompOff === undefined || now >= m.stompOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.stompOff - now) / STOMP_WIND));
}

/** Where in the day dusk starts and the late dawn does, as `timeOfDay` has them (which makes an object each call). */
const DUSK_AT = 0.55;
const DAWN_AT = 0.93;

/** Its hours: dusk and night. */
export function cairnHours(wallMs: number): boolean {
  const t = (dayPhase(wallMs) + 1) % 1; // (rounded as timeOfDay rounds it)
  return t >= DUSK_AT && t < DAWN_AT;
}

/** A heap of stones just now: cairnTick sets and clears it. */
export const heaped = (m: Monster): boolean => m.heaped === true;

/** Nothing but a heap of stones to look at: it has not begun to stir, and nothing on the page may name it (render, ui, goal arrow). */
export const unstirred = (m: { heaped?: boolean; upAt?: number }): boolean => m.heaped === true && m.upAt === undefined;

export function cairnTaken(g: Game, m: Monster): number {
  if (!m.heaped) return 1;
  if (g.now >= (m.guardFxAt ?? 0)) {
    m.guardFxAt = g.now + 0.7;
    g.floatSeen(m.x, m.y - 1.1 * m.size, 'stone!', STONE, false, true);
  }
  return CAIRN_STONE;
}

/** It starts to shake itself out: the ring is on the ground from now, and the stamp lands as it gets up. */
export function rouse(g: Game, m: Monster): void {
  m.upAt = m.stompOff = g.now + CAIRN_WAKE;
  markHazard(g, m);
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'stirs...', STONE, false, true);
}

/** A heap takes no blow past its floor: at the floor it gets up, above it it lies where it is. */
export function cairnHit(g: Game, m: Monster, src: Ref): void {
  if (!m.heaped || m.dead) return;
  const floor = m.maxHp * CAIRN_FLOOR;
  if (m.upAt === undefined && m.hp > floor) {
    m.target = null;
    return;
  }
  if (m.hp < floor) {
    // (the shares count the life really taken: what is given back was not)
    const got = m.contrib.get(src);
    if (got !== undefined) m.contrib.set(src, got - (floor - Math.max(0, m.hp)));
    m.hp = floor;
  }
  if (m.upAt === undefined) rouse(g, m);
}

/** Down again where it stands, whole, and nothing of the last fight kept. */
function settle(g: Game, m: Monster): void {
  m.heaped = true;
  m.roseHp = m.stomps = m.stompOff = m.upAt = undefined;
  if (m.scaledFor !== undefined) unscale(m);
  m.hp = m.maxHp;
  m.contrib.clear();
  // (a chase ends a step past its leash: left there, it would drop whoever got it up at once, and mend)
  const d = dist(m.x, m.y, m.homeX, m.homeY);
  if (d > LEASH_R) {
    const back = (d - LEASH_R + 0.1) / d;
    g.moveEntity(m, (m.homeX - m.x) * back, (m.homeY - m.y) * back);
  }
}

/** The foot comes down (as a snapping shell's ring: behaviors.ts `shellSnap`). */
function stamp(g: Game, m: Monster): void {
  const dmg = m.dmg * STOMP_MUL;
  let struck = false;
  g.addFx('slam', m.x, m.y, '0.6');
  for (const ref of victims(g, (x, y) => dist(x, y, m.x, m.y) <= STOMP_R && !g.world.safeAt(x, y))) {
    floatOnPlayer(g, ref, 'Stamped!', STONE);
    g.monsterStrike(m, ref, dmg, true);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
  m.atkTimer = Math.max(m.atkTimer, STOMP_REST);
}

/** The nearest player or adventurer who struck it and is still near enough for it to notice. */
function nextStriker(g: Game, m: Monster): Ref | null {
  let best: Ref | null = null;
  let bd = CAIRN_SEE;
  for (const ref of m.contrib.keys()) {
    const p = g.posOf(ref);
    if (!p || g.world.safeAt(p.x, p.y)) continue;
    const d = dist(m.x, m.y, p.x, p.y);
    if (d < bd) {
      bd = d;
      best = ref;
    }
  }
  return best;
}

/**
 * Up, and its quarry dead, gone or somewhere safe (asked before the leash is, which would forget who struck it): by day it
 * turns on another who did, or lies down. One that has never risen lies down at any hour, one called up (wild/wake.ts) at none.
 */
function quarryLost(g: Game, m: Monster): void {
  const t = m.target ? g.posOf(m.target) : null;
  if (t && !g.world.safeAt(t.x, t.y)) return;
  const day = !m.woken && !cairnHours(g.wallClock());
  const next = day ? nextStriker(g, m) : null;
  if (next) m.target = next;
  else if (!m.target && (day || m.roseHp === undefined)) settle(g, m);
}

/** True while it owns the frame: heaped, getting up, or its foot in the air. */
export function cairnTick(g: Game, m: Monster, dt: number): boolean {
  if (!m.heaped) quarryLost(g, m);
  if (m.heaped) {
    if (m.upAt === undefined) {
      if (cairnHours(g.wallClock())) rouse(g, m);
      return true;
    }
    if (g.now < m.upAt) return true;
    m.heaped = m.upAt = undefined;
    m.roseHp = m.hp;
    m.stomps = 1;
  } else if (m.stomps === 1 && m.stompOff === undefined && m.hp <= m.roseHp! / 2) {
    m.stomps = 2;
    m.stompOff = g.now + STOMP_WIND + STOMP_FAINT;
    markHazard(g, m);
  }
  if (m.stompOff !== undefined) {
    if (g.now >= m.stompOff) {
      m.stompOff = undefined;
      stamp(g, m);
    }
    return true;
  }
  // (up with nobody to fight, so it is night: it looks twice a second)
  if (!m.target && Math.floor(g.now * 2 + m.id) !== Math.floor((g.now - dt) * 2 + m.id)) {
    const q = g.quarry(m, CAIRN_SEE);
    if (q) m.target = q.ref;
  }
  return false;
}
