import { dist } from '../core/util';
import type { Game, Monster, Ref } from './game';

/**
 * Monster behaviours (MonsterDef.behavior), all runtime only:
 * - pack: when one is struck, kin of the same kind (or the same camp) within earshot join the fight;
 * - skittish: at low health it bolts away for a moment, then comes back a little mended (once per life);
 * - ambush: it lies low (dim, half sunk) and ignores the world until someone steps right next to it, then strikes
 *   first with a heavy blow. Struck while hidden, it wakes without the bonus: scouting pays.
 * - shield: in a fight it guards its front (blows from the side it faces deal GUARD_MUL); right after it swings its
 *   guard is open for GUARD_OPEN seconds. Blows from behind always land in full: flanking and timing pay.
 * - mend: in a fight it channels a mend on its most wounded kin nearby (capped per life); any blow breaks the
 *   channel. Killing (or harrying) the mender first pays.
 * - burrow: when its quarry stands off, or once when badly hurt, it dives underground (cannot be struck), tunnels
 *   after its target and bursts out with a strike. Never longer than BURROW_TIME, so no fight stalls.
 */

export const PACK_RANGE = 7;
export const PACK_MAX = 4;
export const FLEE_AT = 0.3;
export const FLEE_TIME = 2.5;
export const FLEE_MEND = 0.25;
export const AMBUSH_RANGE = 2.4;
export const AMBUSH_MUL = 1.6;
export const GUARD_MUL = 0.35;
export const GUARD_OPEN = 0.9;
export const MEND_EVERY = 4;
export const MEND_CAST = 0.9;
export const MEND_RANGE = 6;
export const MEND_PCT = 0.15;
export const MEND_AT = 0.7;
export const MEND_MAX = 6;
export const BURROW_TIME = 1.4;
export const BURROW_CD = 9;
export const BURROW_RANGE = 4.5;
export const BURROW_HURT = 0.5;
export const BURROW_MUL = 1.4;
export const BURROW_SPEED = 2;

/** Underground right now (cannot be struck or picked as a target). */
export const burrowed = (m: Monster) => m.burrowUntil !== undefined;

/** Is this shield-bearer's guard up against a blow from `src` (its front, guard not open)? */
export function guarding(g: Game, m: Monster, src?: Ref): boolean {
  if (m.def.behavior !== 'shield' || !m.target || g.now < (m.guardOpenUntil ?? 0)) return false;
  const p = src === undefined || src === m.target ? null : g.posOf(src);
  if (!p) return true; // its own quarry: it turns to face it
  const t = g.posOf(m.target);
  const front = t ? Math.sign(t.x - m.x) || m.face || 1 : m.face || 1;
  const dx = p.x - m.x;
  return Math.abs(dx) < 0.3 || Math.sign(dx) === front;
}

/** Multiplier on a blow from `src` (hook from Game.hitMonster, before armour). 0 = the blow cannot land. */
export function behaviorTakenMul(g: Game, m: Monster, src: Ref): number {
  if (burrowed(m)) return 0;
  if (guarding(g, m, src)) {
    if (g.now >= (m.guardFxAt ?? 0)) {
      m.guardFxAt = g.now + 0.7;
      const p = g.posOf(src);
      g.addFx('guard', m.x, m.y, p && p.x < m.x ? 'L' : 'R');
    }
    return GUARD_MUL;
  }
  return 1;
}

/** Hook from Game.updateMonsters right after the monster swings. */
export function behaviorOnAttack(g: Game, m: Monster) {
  if (m.def.behavior === 'shield') m.guardOpenUntil = g.now + GUARD_OPEN;
}

/** The most wounded kin a mender would tend (in a fight, under MEND_AT, within MEND_RANGE), or null. */
export function mendTarget(g: Game, m: Monster): Monster | null {
  let best: Monster | null = null;
  let bf = MEND_AT;
  for (const o of g.monsters) {
    if (o === m || o.dead || o.boss || o.worldBoss || !o.target || burrowed(o)) continue;
    if (dist(o.x, o.y, m.x, m.y) > MEND_RANGE) continue;
    const f = o.hp / o.maxHp;
    if (f < bf) {
      bf = f;
      best = o;
    }
  }
  return best;
}

function mendTick(g: Game, m: Monster): boolean {
  if (m.mendCast !== undefined) {
    if (g.now < m.mendCast) return true; // channelling: stands still
    m.mendCast = undefined;
    m.mendAt = g.now + MEND_EVERY;
    const o = mendTarget(g, m);
    if (o) {
      const heal = Math.min(o.maxHp - o.hp, o.maxHp * MEND_PCT);
      if (heal > 0 && Number.isFinite(heal)) {
        o.hp += heal;
        m.mends = (m.mends ?? 0) + 1;
        g.addFx('heal', o.x, o.y);
        g.float(o.x, o.y - 0.9 * o.size, '+' + Math.round(heal), '#8fe08a', false, true);
      }
    }
    return false;
  }
  if (!m.target || (m.mends ?? 0) >= MEND_MAX || g.now < (m.mendAt ?? 0)) return false;
  if (!mendTarget(g, m)) {
    m.mendAt = g.now + 0.5;
    return false;
  }
  m.mendCast = g.now + MEND_CAST;
  g.addFx('mendcast', m.x, m.y);
  g.float(m.x, m.y - 1, 'mending…', '#8fe08a', false, true);
  return true;
}

function dive(g: Game, m: Monster) {
  m.burrowUntil = g.now + BURROW_TIME;
  m.flash = 0;
  g.addFx('dig', m.x, m.y);
  g.float(m.x, m.y - 1, 'burrows!', '#d9b27a', false, true);
}

/** Come up out of the ground; with a quarry in reach, the first swing comes at once and hits harder. */
export function surface(g: Game, m: Monster) {
  if (!burrowed(m)) return;
  m.burrowUntil = undefined;
  m.burrowAt = g.now + BURROW_CD;
  g.addFx('dig', m.x, m.y);
  if (m.target) {
    m.atkTimer = 0;
    m.ambushHit = true;
    g.float(m.x, m.y - 1, 'Erupts!', '#ff9a4a', true);
  }
}

function burrowTick(g: Game, m: Monster, dt: number): boolean {
  const t = m.target ? g.posOf(m.target) : null;
  if (burrowed(m)) {
    if (!t || g.now >= m.burrowUntil!) {
      surface(g, m);
      return false;
    }
    const d = dist(m.x, m.y, t.x, t.y);
    const reach = 0.8 + m.size * 0.35;
    if (d <= reach) {
      surface(g, m);
      return false;
    }
    const sp = Math.min(d - reach * 0.8, m.def.speed * BURROW_SPEED * dt);
    g.moveEntity(m, ((t.x - m.x) / d) * sp, ((t.y - m.y) / d) * sp);
    m.face = Math.sign(t.x - m.x) || m.face;
    return true;
  }
  if (!t || g.now < (m.burrowAt ?? 0)) return false;
  const hurt = !m.dug && m.hp < m.maxHp * BURROW_HURT;
  if (hurt || dist(m.x, m.y, t.x, t.y) > BURROW_RANGE) {
    if (hurt) m.dug = true;
    dive(g, m);
    return true;
  }
  return false;
}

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
  if (m.mendCast !== undefined) {
    m.mendCast = undefined;
    m.mendAt = g.now + MEND_EVERY / 2;
    g.float(m.x, m.y - 1, 'interrupted!', '#ffd27a', false, true);
  }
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
  return m.def.behavior === 'burrow' ? BURROW_MUL : AMBUSH_MUL;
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
  if (b === 'mend') return mendTick(g, m);
  if (b === 'burrow') return burrowTick(g, m, dt);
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
