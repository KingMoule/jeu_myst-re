import { dist } from '../core/util';
import type { Game, Monster, Ref } from './game';

/**
 * Monster behaviours (MonsterDef.behavior), all runtime only:
 * - pack: when one is struck, kin of the same kind (or the same camp) within earshot join the fight;
 * - skittish: at low health it bolts away for a moment, then comes back a little mended (once per life);
 * - ambush: it lies low (dim, half sunk) and ignores the world until someone steps right next to it, then strikes
 *   first with a heavy blow. Struck while hidden, it wakes without the bonus: scouting pays.
 */

export const PACK_RANGE = 7;
export const PACK_MAX = 4;
export const FLEE_AT = 0.3;
export const FLEE_TIME = 2.5;
export const FLEE_MEND = 0.25;
export const AMBUSH_RANGE = 2.4;
export const AMBUSH_MUL = 1.6;

/** Fresh spawn: ambushers start hidden. */
export function initBehavior(m: Monster) {
  if (m.def.behavior === 'ambush') m.lurk = true;
}

/** Hook from Game.hitMonster (after the target is set). `fresh` = this blow started the fight. */
export function behaviorOnHit(g: Game, m: Monster, src: Ref, fresh: boolean) {
  if (m.lurk) {
    m.lurk = false;
    g.float(m.x, m.y - 1, 'Revealed!', '#c8e0ff', false, true);
  }
  if (fresh && m.def.behavior === 'pack') callPack(g, m, src);
}

/** Kin within earshot answer the call (same kind, or the same camp). Returns how many came. */
export function callPack(g: Game, m: Monster, src: Ref): number {
  let n = 0;
  for (const o of g.monsters) {
    if (n >= PACK_MAX) break;
    if (o === m || o.dead || o.boss || o.target) continue;
    if (o.def.id !== m.def.id && (m.camp === undefined || o.camp !== m.camp)) continue;
    if (dist(o.x, o.y, m.x, m.y) > PACK_RANGE) continue;
    o.target = src;
    o.lurk = false;
    g.float(o.x, o.y - 0.9 * o.size, '!', '#ffcc66');
    n++;
  }
  if (n) g.addFx('howl', m.x, m.y);
  return n;
}

/** The ambusher's opening blow multiplier (spent once). Hook from Game.updateMonsters. */
export function ambushMul(m: Monster): number {
  if (!m.ambushHit) return 1;
  m.ambushHit = false;
  return AMBUSH_MUL;
}

/** Spring the ambush on `ref`. */
export function springAmbush(g: Game, m: Monster, ref: Ref) {
  m.lurk = false;
  m.target = ref;
  m.atkTimer = 0;
  m.ambushHit = true;
  g.float(m.x, m.y - 1, 'Ambush!', '#ff7a3d', true);
}

/**
 * Per-frame hook from Game.updateMonsters, before the ordinary chase/attack/wander. Returns true when the behaviour
 * owned the monster's frame (hiding or fleeing).
 */
export function behaviorTick(g: Game, m: Monster, dt: number, canSpring: () => boolean): boolean {
  const b = m.def.behavior;
  if (b === 'ambush') {
    if (m.lurk) {
      if (canSpring() && dist(m.x, m.y, g.p.x, g.p.y) < AMBUSH_RANGE) {
        springAmbush(g, m, 'player');
        return false;
      }
      if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * dt);
      return true;
    }
    // back home and idle: lie low again
    if (!m.target && dist(m.x, m.y, m.homeX, m.homeY) < 1.2 && m.hp >= m.maxHp) {
      m.lurk = true;
      m.ambushHit = false;
    }
    return false;
  }
  if (b === 'skittish') {
    if (m.fleeUntil !== undefined) {
      if (g.now < m.fleeUntil) {
        const t = m.target ? g.posOf(m.target) : null;
        if (t) {
          const d = dist(m.x, m.y, t.x, t.y) || 1;
          const sp = m.def.speed * dt;
          g.moveEntity(m, ((m.x - t.x) / d) * sp, ((m.y - t.y) / d) * sp);
          m.face = Math.sign(m.x - t.x) || m.face;
        }
        return true;
      }
      m.fleeUntil = undefined;
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * FLEE_MEND);
      m.atkTimer = Math.max(m.atkTimer, 0.6);
      g.float(m.x, m.y - 1, 'mended', '#8fe08a', false, true);
      return false;
    }
    if (m.target && !m.fled && m.hp > 0 && m.hp < m.maxHp * FLEE_AT) {
      m.fled = true;
      m.fleeUntil = g.now + FLEE_TIME;
      g.float(m.x, m.y - 1, 'flees!', '#ffe08a');
      return true;
    }
  }
  return false;
}
