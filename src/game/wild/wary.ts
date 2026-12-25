/**
 * The wary (docs/design/wild2.md §2.1; the Whinhare). A herd grazes with its ears down, then puts them up, all together,
 * and looks: whoever MOVES near it meanwhile is seen, and the whole herd bolts. Whoever stands still is a bush. A blow on
 * one that has not seen it coming lands for UNAWARE_MUL and bowls it over: it fights where it is, and only the others run.
 * A hare that has bolted BOLTS times is out of breath: struck then, it turns and fights like any other beast, so a chase
 * always ends; and none bolts farther than BOLT_FAR from home, where its leash (LEASH_R) still lets it fight.
 * The herd's clock is worked out from the game's own (nothing is saved, nobody is told): hares of one haunt share it.
 */
import { dist } from '../../core/util';
import { charOf } from '../actor';
import { noticed } from '../behaviors';
import { ownRoll } from '../bookdrops';
import type { Game, Monster, Ref } from '../game';
import type { Payee } from '../shares';

/** The herd's round, seconds: ears down until EARS_RISE, rising (the warning) until EARS_UP, up to the round's end. */
export const EARS_ROUND = 6;
export const EARS_RISE = 3.3;
export const EARS_UP = 4;
/** How near a mover is seen, in tiles; how far one may shift and still pass for standing still. */
export const EARS_SEE = 7;
export const EARS_SLIP = 0.35;
/** Whoever is within this when the ears come up is watched until they go down (as far as anyone could come meanwhile). */
const EARS_WATCH = EARS_SEE + 10;
export const BOLT_TIME = 3;
/** Times its own speed. */
export const BOLT_SPEED = 1.9;
/** This far from home, and heading out, a bolt is over: short of LEASH_R, past which it would drop whoever struck it and mend. */
export const BOLT_FAR = 10;
export const HERD_R = 12;
export const BOLTS = 2;
/** Left alone for this long it has its breath back. */
export const BREATH = 25;
export const UNAWARE_MUL = 2;
/** What a stalked one leaves besides its drops, and how often. */
export const STALK_FIND = 'pt_blacktip';
export const STALK_ODDS = 0.25;
/** This roll's own number among `ownRoll`'s. */
const STALK_SALT = 0x57a1c;

/** Who the herd watches, and where they stood when its ears came up. */
export interface Watched {
  ref: Ref;
  x: number;
  y: number;
}

/** Where in its herd's round a hare is, 0..EARS_ROUND. */
export function earsPhase(now: number, m: Monster): number {
  const herd = m.spawner >= 0 ? m.spawner : m.id;
  return (now + ((herd * 37) % 60) / 10) % EARS_ROUND;
}

export const bolting = (now: number, m: Monster): boolean => m.def.behavior === 'wary' && m.fleeUntil !== undefined && now < m.fleeUntil;
/** Its ears are up, and it is looking (not merely rising). */
export const looking = (now: number, m: Monster): boolean => m.earsAt !== undefined && now >= m.earsAt + EARS_UP - EARS_RISE;

/** One hare off, away from (x, y). A winded one stays where it is. */
function bolt(g: Game, m: Monster, x: number, y: number): boolean {
  if ((m.bolts ?? 0) >= BOLTS || bolting(g.now, m)) return false;
  m.bolts = (m.bolts ?? 0) + 1;
  m.fleeUntil = g.now + BOLT_TIME;
  m.boltX = x;
  m.boltY = y;
  m.earsAt = undefined;
  m.watch = undefined;
  m.target = null;
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'bolts!', '#ffe08a');
  return true;
}

/** The whole herd takes fright at something at (x, y); not `m` itself if it is `down`. Returns how many ran. */
export function startle(g: Game, m: Monster, x: number, y: number, down = false): number {
  let n = !down && bolt(g, m, x, y) ? 1 : 0;
  for (const o of g.monsters) if (o !== m && !o.dead && !o.target && o.def.id === m.def.id && o.spawner === m.spawner && dist(o.x, o.y, m.x, m.y) <= HERD_R && bolt(g, o, x, y)) n++;
  return n;
}

/** A blow that finds it grazing (or with its ears still rising) lands harder. */
export function waryTaken(g: Game, m: Monster): number {
  if (m.target || bolting(g.now, m) || looking(g.now, m)) return 1;
  g.floatSeen(m.x, m.y - 1.1 * m.size, 'unaware!', '#ffd27a', false, true);
  return UNAWARE_MUL;
}

/**
 * Struck unaware (`fresh`: it had nobody to fight, and waryTaken's double), it is down and fights, and the rest are off.
 * Struck looking, it is off with them; with no breath left it turns on whoever struck it.
 */
export function waryHit(g: Game, m: Monster, src: Ref, fresh: boolean): void {
  if (fresh && !bolting(g.now, m) && !looking(g.now, m)) {
    const by = g.posOf(src);
    if (by) startle(g, m, by.x, by.y, true);
    if (m.bolts === undefined) m.stalkedBy = src;
    m.bolts = BOLTS;
    m.breathAt = g.now + BREATH;
    m.earsAt = m.watch = undefined;
    if (m.hp > 0) g.floatSeen(m.x, m.y - 0.7 * m.size, 'bowled over!', '#ffe08a');
    return;
  }
  if (m.hp <= 0) return;
  if (bolting(g.now, m)) {
    m.target = null;
    return;
  }
  const p = g.posOf(src);
  if (p && startle(g, m, p.x, p.y) && bolting(g.now, m)) return;
  if (m.earsAt !== undefined) m.earsAt = m.watch = undefined;
}

export function waryTick(g: Game, m: Monster, dt: number): boolean {
  if (m.fleeUntil !== undefined) {
    const out = (m.x - m.boltX!) * (m.x - m.homeX) + (m.y - m.boltY!) * (m.y - m.homeY) > 0;
    if (g.now < m.fleeUntil && !g.world.safeAt(m.x, m.y) && !(out && dist(m.x, m.y, m.homeX, m.homeY) >= BOLT_FAR)) {
      const d = dist(m.x, m.y, m.boltX!, m.boltY!) || 1;
      const sp = m.def.speed * BOLT_SPEED * dt;
      g.moveEntity(m, ((m.x - m.boltX!) / d) * sp, ((m.y - m.boltY!) / d) * sp);
      m.face = Math.sign(m.x - m.boltX!) || m.face;
      return true;
    }
    m.fleeUntil = undefined;
    m.breathAt = g.now + BREATH;
  }
  if (m.target) return false;
  if (m.bolts && g.now >= (m.breathAt ?? 0)) m.bolts = m.stalkedBy = undefined;
  const at = earsPhase(g.now, m);
  if (at < EARS_RISE) {
    if (m.earsAt !== undefined) m.earsAt = m.watch = undefined;
    return false;
  }
  if (m.earsAt === undefined) m.earsAt = g.now - (at - EARS_RISE);
  if (at < EARS_UP) return true;
  if (!m.watch) {
    m.watch = [];
    for (const a of g.roster) {
      const c = charOf(g, a);
      if (Math.abs(c.x - m.x) < EARS_WATCH && Math.abs(c.y - m.y) < EARS_WATCH && g.engageable(a, m)) m.watch.push({ ref: a.ref, x: c.x, y: c.y });
    }
  }
  for (const w of m.watch) {
    const p = g.posOf(w.ref);
    if (p && dist(p.x, p.y, w.x, w.y) > EARS_SLIP && dist(p.x, p.y, m.x, m.y) < EARS_SEE) {
      startle(g, m, p.x, p.y);
      return true;
    }
  }
  return true;
}

/** Fallen to the player who came up on it before it had ever run (`stalkedBy`): now and then a second ear-tip, on dice of its own. */
export function waryDeath(g: Game, m: Monster, pay: readonly Payee[]): void {
  const by = pay.find((p) => p.a.ref === m.stalkedBy);
  if (by) g.withActor(by.a, () => {
    if (ownRoll(g.s.seed, by.a.ref, g.p.stats.kills, STALK_SALT) < STALK_ODDS) g.dropLoot(m.x, m.y - 0.3, { kind: 'mat', id: STALK_FIND, qty: 1 }, 0);
  });
}

/**
 * An adventurer walking up to one: those who mark the ears in time stop dead until they are down again (true: they spent
 * the frame standing), the others walk on and are seen.
 */
export function stalk(g: Game, who: { id: string; x: number; y: number }, m: Monster, wits: number): boolean {
  if (m.earsAt === undefined || m.target) return false;
  if (dist(who.x, who.y, m.x, m.y) > EARS_SEE + 1) return false;
  if (noticed(who.id, m.id, m.earsAt, wits)) return true;
  if (looking(g.now, m) && dist(who.x, who.y, m.x, m.y) < EARS_SEE) startle(g, m, who.x, who.y);
  return false;
}
