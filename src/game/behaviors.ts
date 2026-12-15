import { dist } from '../core/util';
import { eliteOnHit } from './elites';
import type { Ember, Game, Lane, Monster, Ref } from './game';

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
 * - leap (Monsters 5.0): every LEAP_CD in a fight it marks the spot where its quarry stands (a ring on the ground) and
 *   crouches for LEAP_WIND, then crashes down there: everyone inside the ring takes LEAP_MUL of a blow. Step out of
 *   the ring; if it lands on nobody it is winded for WINDED_TIME (no swings, blows land for WINDED_MUL).
 * - scorch (Monsters 5.0): in a fight it leaves embers behind it as it moves; an ember glows harmlessly for
 *   EMBER_KINDLE, then burns whoever stands in it (EMBER_MUL of a blow every EMBER_TICK) until EMBER_LIFE. Every
 *   DART_CD, right after a swing, it darts through its quarry to the far side, laying a line of embers under its feet:
 *   step off before they catch. Its embers go out when it dies.
 * - hurl (Monsters 5.1): every HURL_CD in a fight it heaves a boulder overhead for HURL_WIND while a lane lights up on
 *   the ground, from its feet through the spot where its quarry stands and HURL_PAST beyond (never through a wall or
 *   into town, never down a lane its quarry has no room to step out of). Then the boulder rolls down the lane at
 *   HURL_SPEED: whoever is still in it is struck once for HURL_MUL of a blow. Step out to the side (backing away along
 *   the lane does not help). It stands still while it heaves and follows through for HURL_REST after the throw.
 *   An elite hurler's boulder splits in two FORK_BEFORE short of its quarry's spot (Monsters 5.2): two forks fan out
 *   at ±FORK_ANGLE, both lit on the ground from the heave. Step well out to the side, or on into the gap between them.
 * Adventurers (and companions below) read the ground too: most step out of a mark, a lane or off embers (sidestep).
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
export const LEAP_CD = 7;
export const LEAP_FIRST = 1.5;
export const LEAP_MAX = 7;
export const LEAP_WIND = 1;
export const LEAP_AIR = 0.45;
export const LEAP_MUL = 1.6;
export const LEAP_PEAK = 1.1;
export const WINDED_TIME = 1.6;
export const WINDED_MUL = 1.35;
export const EMBER_STEP = 0.5;
export const EMBER_R = 0.45;
export const EMBER_KINDLE = 0.6;
export const EMBER_LIFE = 3.6;
export const EMBER_TICK = 0.5;
export const EMBER_MUL = 0.3;
export const EMBER_MAX = 14;
export const DART_CD = 4.5;
export const DART_FIRST = 1.5;
/** A dart's pace: quick for its kind (tiles/s), never a blur nor a crawl. */
export const dartSpeed = (m: Monster) => Math.max(3.5, Math.min(6, m.def.speed * 1.8));
export const DART_MAX = 1.2;
/** How far to the side of its quarry a dart passes (tiles): the embers still lie under its feet. */
export const DART_SIDE = 0.25;
export const HURL_CD = 8;
export const HURL_FIRST = 2;
/** The farthest quarry it hurls at (tiles). */
export const HURL_RANGE = 7;
/** Heaving the boulder overhead: the lane fills (seconds). */
export const HURL_WIND = 1.2;
/** The boulder's pace down the lane (tiles/s). */
export const HURL_SPEED = 6.5;
/** How far past its quarry's spot the lane runs, and the longest and shortest lanes (tiles). */
export const HURL_PAST = 3;
export const HURL_LEN = 9;
export const HURL_MIN = 1.5;
/** Half the lane's width: the boulder strikes whoever stands this close to its path (tiles). */
export const HURL_HALF = 0.55;
export const HURL_MUL = 1.5;
/** The follow-through after the throw: no step, no swing (seconds). */
export const HURL_REST = 0.5;
/** Monsters 5.2, an elite's split boulder: it splits this far short of its quarry's spot (tiles)... */
export const FORK_BEFORE = 1.2;
/** ...into two forks this far either side of the lane (radians), each at least FORK_MIN tiles long. */
export const FORK_ANGLE = 0.45;
export const FORK_MIN = 1.5;
/** Share of the marks and embers an adventurer notices in time (they step out); the rest catch them. */
export const SIDESTEP_WITS = 0.75;
/** A monster gives up its quarry this far from home (Game.updateMonsters); a leap never lands past it. */
const LEASH = 13;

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
  if (winded(g, m)) return WINDED_MUL;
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
  else if (m.def.behavior === 'scorch' && m.dartAt !== undefined && g.now >= m.dartAt) startDart(g, m);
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
  if (b === 'leap') return leapTick(g, m);
  if (b === 'hurl') return hurlTick(g, m);
  if (b === 'scorch') return scorchTick(g, m, dt);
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

// ------------------------------------------------------------------ Monsters 5.0: hazards on the ground
/** Monsters with a mark or embers on the ground, per world (the Hollow Stair's floors have their own). */
const HAZARDS = new WeakMap<object, Set<Monster>>();
const NONE: readonly Monster[] = [];
let listed: { world: object; now: number; list: Monster[] } | null = null;

function markHazard(g: Game, m: Monster) {
  let s = HAZARDS.get(g.world);
  if (!s) HAZARDS.set(g.world, (s = new Set()));
  if (s.has(m)) return;
  s.add(m);
  listed = null;
}

const hasHazard = (m: Monster) => !m.dead && (m.leapOff !== undefined || !!m.embers?.length || m.hurl !== undefined);

/** The monsters of the current world with a leap mark, a boulder lane or embers on the ground (cached for the moment). */
export function hazardMonsters(g: Game): readonly Monster[] {
  const s = HAZARDS.get(g.world);
  if (!s || !s.size) return NONE;
  if (listed && listed.world === g.world && listed.now === g.now) return listed.list;
  const list: Monster[] = [];
  for (const m of s) {
    if (hasHazard(m)) list.push(m);
    else s.delete(m);
  }
  listed = { world: g.world, now: g.now, list };
  return list;
}

/**
 * Everyone who could be standing in harm's way at (x, y) per `test`: the player, then the companions below or the
 * online adventurers up top. Collected first: a blow may end the delve or someone's life.
 */
function victims(g: Game, test: (x: number, y: number) => boolean): Ref[] {
  const out: Ref[] = [];
  if (test(g.p.x, g.p.y)) out.push('player');
  const run = g.delve;
  if (run && g.world === run.floor.world) {
    for (const al of run.allies ?? []) if (!al.down && test(al.x, al.y)) out.push(al.id);
    return out;
  }
  for (const a of g.sim.agents) if (a.online && a.hp > 0 && test(a.x, a.y)) out.push(a.id);
  return out;
}

// ---- leap
/** The radius of a leaper's mark (tiles). */
export const leapRadius = (m: Monster) => 0.9 + 0.35 * m.size;
/** Crouched over its mark or in the air. */
export const leaping = (m: Monster) => m.leapOff !== undefined;
/** Catching its breath after a leap that hit nobody. */
export const winded = (g: Game, m: Monster) => g.now < (m.windedUntil ?? 0);

/** Is (x, y) inside a leap's mark right now? */
export function inLeapMark(g: Game, x: number, y: number): boolean {
  for (const m of hazardMonsters(g)) if (m.leapX !== undefined && dist(x, y, m.leapX, m.leapY!) <= leapRadius(m)) return true;
  return false;
}

/** How far through its crouch a leaper is (0 just marked .. 1 takes off), or -1 when not crouching. */
export function leapWindup(now: number, m: Monster): number {
  if (m.leapOff === undefined || now >= m.leapOff) return -1;
  return Math.max(0, Math.min(1, 1 - (m.leapOff - now) / LEAP_WIND));
}

/** How high a leaper is (tiles) `now`: an arc over its flight, 0 on the ground. */
export function leapHeight(now: number, m: Monster): number {
  if (m.leapOff === undefined || now < m.leapOff) return 0;
  const u = Math.min(1, (now - m.leapOff) / LEAP_AIR);
  return 4 * u * (1 - u) * LEAP_PEAK;
}

function leapTick(g: Game, m: Monster): boolean {
  const now = g.now;
  if (m.leapOff !== undefined) {
    if (now < m.leapOff) {
      // crouched, eyes on the mark: no swing, no step
      m.face = Math.sign(m.leapX! - m.x) || m.face;
      return true;
    }
    if (m.leapFromX === undefined) {
      m.leapFromX = m.x;
      m.leapFromY = m.y;
    }
    const u = (now - m.leapOff) / LEAP_AIR;
    if (u < 1) {
      m.x = m.leapFromX + (m.leapX! - m.leapFromX) * u;
      m.y = m.leapFromY! + (m.leapY! - m.leapFromY!) * u;
      return true;
    }
    land(g, m);
    return true;
  }
  if (winded(g, m)) return true;
  if (!m.target) {
    m.leapAt = undefined;
    return false;
  }
  if (m.leapAt === undefined) {
    m.leapAt = now + LEAP_FIRST;
    return false;
  }
  if (now < m.leapAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > LEAP_MAX || dist(t.x, t.y, m.homeX, m.homeY) > LEASH - 1 || g.world.safeAt(t.x, t.y)) return false;
  if (!g.world.walkable(Math.floor(t.x), Math.floor(t.y))) return false;
  m.leapX = t.x;
  m.leapY = t.y;
  m.leapOff = now + LEAP_WIND;
  m.leapFromX = m.leapFromY = undefined;
  m.face = Math.sign(t.x - m.x) || m.face;
  markHazard(g, m);
  g.float(m.x, m.y - 0.9 * m.size, 'crouches…', '#ffb36a', false, true);
  return true;
}

/** Crash down on the mark: everyone in the ring is struck; nobody there and it is winded. */
function land(g: Game, m: Monster) {
  m.x = m.leapX!;
  m.y = m.leapY!;
  m.leapOff = m.leapX = m.leapY = m.leapFromX = m.leapFromY = undefined;
  m.leapAt = g.now + LEAP_CD * (m.elite?.atkMul ?? 1);
  const r = leapRadius(m);
  const dmg = m.dmg * LEAP_MUL;
  const hit = victims(g, (x, y) => dist(x, y, m.x, m.y) <= r);
  g.addFx('slam', m.x, m.y, r.toFixed(2));
  for (const ref of hit) g.monsterStrike(m, ref, dmg);
  if (hit.length) {
    if (m.elite) eliteOnHit(m, dmg);
    m.atkTimer = Math.max(m.atkTimer, 0.6);
  } else {
    m.windedUntil = g.now + WINDED_TIME;
    m.atkTimer = Math.max(m.atkTimer, WINDED_TIME);
    g.float(m.x, m.y - 0.9 * m.size, 'winded!', '#c8e0ff', false, true);
  }
}

// ---- scorch
/** Is this ember burning `now` (past its kindle, not yet out)? */
export const emberBurning = (now: number, e: Ember) => now - e.at >= EMBER_KINDLE && now - e.at < EMBER_LIFE;

/** Is (x, y) inside one of `m`'s burning embers? */
export function burningAt(now: number, m: Monster, x: number, y: number): boolean {
  for (const e of m.embers ?? []) if (emberBurning(now, e) && dist(x, y, e.x, e.y) <= EMBER_R) return true;
  return false;
}

function layEmber(g: Game, m: Monster) {
  m.emberX = m.x;
  m.emberY = m.y;
  if (g.world.safeAt(m.x, m.y)) return;
  const E = (m.embers ??= []);
  E.push({ x: m.x, y: m.y, at: g.now });
  if (E.length > EMBER_MAX) E.shift();
  markHazard(g, m);
}

/** On the move in a fight: an ember every EMBER_STEP. */
function trail(g: Game, m: Monster) {
  if (m.emberX === undefined) {
    m.emberX = m.x;
    m.emberY = m.y;
  } else if (dist(m.x, m.y, m.emberX, m.emberY!) >= EMBER_STEP) layEmber(g, m);
}

/** Embers die out; burning ones hurt whoever stands in them, every EMBER_TICK. */
function burn(g: Game, m: Monster) {
  const E = m.embers;
  if (!E || !E.length) return;
  const now = g.now;
  let n = 0;
  while (n < E.length && now - E[n].at >= EMBER_LIFE) n++;
  if (n) E.splice(0, n);
  if (!E.length) return;
  markHazard(g, m);
  // oldest first: if the oldest has not caught yet, none has
  if (now - E[0].at < EMBER_KINDLE || now < (m.burnAt ?? 0)) return;
  m.burnAt = now + EMBER_TICK;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of E) {
    if (e.x < x0) x0 = e.x;
    if (e.x > x1) x1 = e.x;
    if (e.y < y0) y0 = e.y;
    if (e.y > y1) y1 = e.y;
  }
  x0 -= EMBER_R;
  y0 -= EMBER_R;
  x1 += EMBER_R;
  y1 += EMBER_R;
  const hit = victims(g, (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && burningAt(now, m, x, y));
  const dmg = m.dmg * EMBER_MUL;
  for (const ref of hit) g.monsterStrike(m, ref, dmg, false);
}

/** Right after a swing: dash through the quarry to its far side (its own reach past it), a touch to one side. */
function startDart(g: Game, m: Monster) {
  m.dartAt = g.now + DART_CD * (m.elite?.atkMul ?? 1);
  const t = m.target ? g.posOf(m.target) : null;
  if (!t) return;
  let dx = t.x - m.x;
  let dy = t.y - m.y;
  let d = Math.hypot(dx, dy);
  if (d < 0.05) {
    dx = m.face || 1;
    dy = 0;
    d = 1;
  }
  const ux = dx / d;
  const uy = dy / d;
  const past = 0.9 + m.size * 0.35;
  const side = (m.id + Math.floor(g.now)) % 2 ? 1 : -1;
  for (const s of [side, -side, 0]) {
    const tx = t.x + ux * past - uy * DART_SIDE * s;
    const ty = t.y + uy * past + ux * DART_SIDE * s;
    if (!g.world.walkable(Math.floor(tx), Math.floor(ty)) || g.world.safeAt(tx, ty)) continue;
    m.dartX = tx;
    m.dartY = ty;
    m.dartUntil = g.now + DART_MAX;
    layEmber(g, m);
    return;
  }
}

/** Is it dashing through its quarry right now? */
export const darting = (m: Monster) => m.dartUntil !== undefined;

function scorchTick(g: Game, m: Monster, dt: number): boolean {
  burn(g, m);
  if (m.dartUntil !== undefined) {
    const dx = m.dartX! - m.x;
    const dy = m.dartY! - m.y;
    const d = Math.hypot(dx, dy);
    let done = g.now >= m.dartUntil || d < 0.05;
    if (!done) {
      const k = Math.min(1, (dartSpeed(m) * dt) / d);
      const ox = m.x;
      const oy = m.y;
      g.moveEntity(m, dx * k, dy * k);
      m.face = Math.sign(dx) || m.face;
      trail(g, m);
      done = k >= 1 || (m.x === ox && m.y === oy);
    }
    if (done) {
      m.dartUntil = m.dartX = m.dartY = undefined;
      m.atkTimer = Math.max(m.atkTimer, 0.5);
      const t = m.target ? g.posOf(m.target) : null;
      if (t) m.face = Math.sign(t.x - m.x) || m.face;
    }
    return true;
  }
  if (!m.target) {
    m.emberX = m.emberY = m.dartAt = undefined;
    return false;
  }
  if (m.dartAt === undefined) m.dartAt = g.now + DART_FIRST;
  trail(g, m);
  return false;
}

// ---- hurl
/** Heaving a boulder overhead, or its boulder still rolling down its lane. */
export const hurling = (m: Monster) => m.hurl !== undefined;

/** How far through its heave a hurler is (0 just lifted .. 1 it throws), or -1 when no boulder is overhead. */
export function heaveWindup(now: number, m: Monster): number {
  const L = m.hurl;
  if (!L || now >= L.off) return -1;
  return Math.max(0, Math.min(1, 1 - (L.off - now) / HURL_WIND));
}

/** Distance from (x, y) to the part of a lane still ahead of its boulder (Infinity once the boulder has passed). */
export function laneDist(L: Lane, x: number, y: number): number {
  const px = x - L.x0;
  const py = y - L.y0;
  const along = px * L.ux + py * L.uy;
  if (along < L.at - HURL_HALF) return Infinity;
  const c = Math.max(L.at, Math.min(L.len, along));
  return Math.hypot(px - L.ux * c, py - L.uy * c);
}

/** Distance from (x, y) to the parts of a throw still ahead of its boulder(s): its lane and its forks, if any. */
export function hurlDist(L: Lane, x: number, y: number): number {
  let d = laneDist(L, x, y);
  if (L.forks) for (const f of L.forks) d = Math.min(d, laneDist(f, x, y));
  return d;
}

/** The lanes of a throw with a boulder on them `now` (the lane, then its forks once it has split); none while heaved. */
export function rollingLanes(now: number, L: Lane): Lane[] {
  if (now < L.off) return [];
  if (L.at < L.len || !L.forks) return L.at < L.len ? [L] : [];
  return L.forks.filter((f) => f.at < f.len);
}

/** Is (x, y) in a boulder's lane (or one of its forks), ahead of the boulder (within `pad` more of it)? */
export function inHurlLane(g: Game, x: number, y: number, pad = 0): boolean {
  for (const m of hazardMonsters(g)) if (m.hurl && hurlDist(m.hurl, x, y) <= HURL_HALF + pad) return true;
  return false;
}

/**
 * How far a boulder rolls from (x, y) along (ux, uy), up to `want` tiles, in quarter-tile steps: it stops short of a
 * wall or the town, and of a wall corner it would scrape on a diagonal (both tiles beside a diagonal step must be open).
 */
function rollRoom(g: Game, x: number, y: number, ux: number, uy: number, want: number): number {
  const w = g.world;
  let len = 0;
  let tx = Math.floor(x);
  let ty = Math.floor(y);
  for (let k = 1; k * 0.25 <= want + 1e-9; k++) {
    const px = x + ux * k * 0.25;
    const py = y + uy * k * 0.25;
    const nx = Math.floor(px);
    const ny = Math.floor(py);
    if (!w.walkable(nx, ny) || w.safeAt(px, py)) break;
    if (nx !== tx && ny !== ty && (!w.walkable(nx, ty) || !w.walkable(tx, ny))) break;
    tx = nx;
    ty = ny;
    len = k * 0.25;
  }
  return len;
}

/**
 * The lane a hurler at its spot would send a boulder down at a quarry standing at (tx, ty): from its feet, through
 * that spot and HURL_PAST beyond, cut short by a wall or the town. Null when the quarry stands behind a wall, the lane
 * is too short, or the quarry would have no room to step out of it to either side.
 */
export function aimLane(g: Game, m: Monster, tx: number, ty: number): Lane | null {
  const w = g.world;
  let dx = tx - m.x;
  let dy = ty - m.y;
  const d = Math.hypot(dx, dy);
  if (!Number.isFinite(d)) return null;
  if (d < 0.05) {
    dx = m.face || 1;
    dy = 0;
  }
  const n = Math.hypot(dx, dy);
  const ux = dx / n;
  const uy = dy / n;
  const want = Math.min(HURL_LEN, d + HURL_PAST);
  const len = rollRoom(g, m.x, m.y, ux, uy, want);
  if (len < HURL_MIN || len < d - 0.3) return null;
  const side = HURL_HALF + 0.5;
  const open = (k: number) => w.walkable(Math.floor(tx - uy * side * k), Math.floor(ty + ux * side * k));
  if (!open(1) && !open(-1)) return null;
  const lane: Lane = { x0: m.x, y0: m.y, ux, uy, len, off: g.now + HURL_WIND, at: 0, hit: [] };
  if (m.elite) forkLane(g, lane, Math.max(HURL_MIN, d - FORK_BEFORE), want);
  return lane;
}

/** Split a lane in two at `at` tiles (an elite's boulder): forks at ±FORK_ANGLE, as far as it would have rolled. */
function forkLane(g: Game, L: Lane, at: number, want: number) {
  if (at >= L.len - 0.25) return;
  const x0 = L.x0 + L.ux * at;
  const y0 = L.y0 + L.uy * at;
  const forks: Lane[] = [];
  for (const s of [1, -1]) {
    const c = Math.cos(FORK_ANGLE);
    const sn = Math.sin(FORK_ANGLE) * s;
    const ux = L.ux * c - L.uy * sn;
    const uy = L.uy * c + L.ux * sn;
    const len = rollRoom(g, x0, y0, ux, uy, Math.max(FORK_MIN, want - at));
    if (len >= FORK_MIN) forks.push({ x0, y0, ux, uy, len, off: L.off + at / HURL_SPEED, at: 0, hit: L.hit });
  }
  if (!forks.length) return; // no room for either fork: it rolls on straight
  L.len = at;
  L.forks = forks;
}

function hurlTick(g: Game, m: Monster): boolean {
  const now = g.now;
  const L = m.hurl;
  if (L) {
    if (now < L.off) {
      // the boulder overhead, eyes down the lane: no step, no swing
      m.face = Math.sign(L.ux) || m.face;
      return true;
    }
    roll(g, m, L);
    return now < L.off + HURL_REST;
  }
  if (!m.target) {
    m.hurlAt = undefined;
    return false;
  }
  if (m.hurlAt === undefined) {
    m.hurlAt = now + HURL_FIRST;
    return false;
  }
  if (now < m.hurlAt) return false;
  const t = g.posOf(m.target);
  if (!t || dist(m.x, m.y, t.x, t.y) > HURL_RANGE || dist(t.x, t.y, m.homeX, m.homeY) > LEASH - 1 || g.world.safeAt(t.x, t.y)) return false;
  const lane = aimLane(g, m, t.x, t.y);
  if (!lane) {
    m.hurlAt = now + 1;
    return false;
  }
  m.hurl = lane;
  m.face = Math.sign(lane.ux) || m.face;
  m.atkTimer = Math.max(m.atkTimer, HURL_WIND + HURL_REST + 0.3);
  markHazard(g, m);
  g.float(m.x, m.y - 1.9 * m.size, 'heaves…', '#ffb36a', false, true);
  return true;
}

/** The boulder (or, once split, both halves) rolls on; its lane is gone once every boulder has broken up. */
function roll(g: Game, m: Monster, L: Lane) {
  if (L.at < L.len) {
    rollOne(g, m, L);
    if (L.at < L.len) return;
    if (L.forks) g.addFx('crumble', L.x0 + L.ux * L.len, L.y0 + L.uy * L.len, m.color + m.accent);
  }
  let left = false;
  for (const f of L.forks ?? []) {
    if (f.at >= f.len) continue;
    rollOne(g, m, f);
    if (f.at < f.len) left = true;
    else g.addFx('crumble', f.x0 + f.ux * f.len, f.y0 + f.uy * f.len, m.color + m.accent);
  }
  if (left) return;
  m.hurl = undefined;
  m.hurlAt = g.now + HURL_CD * (m.elite?.atkMul ?? 1);
  if (!L.forks) g.addFx('crumble', L.x0 + L.ux * L.len, L.y0 + L.uy * L.len, m.color + m.accent);
}

/** One boulder rolls on down its lane: whoever stands by the stretch it covered this frame is struck (once per throw). */
function rollOne(g: Game, m: Monster, L: Lane) {
  const a0 = L.at;
  const a1 = Math.min(L.len, Math.max(a0, (g.now - L.off) * HURL_SPEED));
  L.at = a1;
  const ax = L.x0 + L.ux * a0;
  const ay = L.y0 + L.uy * a0;
  const bx = L.x0 + L.ux * a1;
  const by = L.y0 + L.uy * a1;
  const r = HURL_HALF;
  const x0 = Math.min(ax, bx) - r;
  const x1 = Math.max(ax, bx) + r;
  const y0 = Math.min(ay, by) - r;
  const y1 = Math.max(ay, by) + r;
  const seg = a1 - a0;
  const hit = victims(g, (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const c = Math.max(0, Math.min(seg, (x - ax) * L.ux + (y - ay) * L.uy));
    return Math.hypot(x - ax - L.ux * c, y - ay - L.uy * c) <= r;
  });
  const dmg = m.dmg * HURL_MUL;
  let struck = false;
  for (const ref of hit) {
    if (L.hit.includes(ref)) continue;
    L.hit.push(ref);
    const p = g.posOf(ref);
    if (p) g.addFx('slam', p.x, p.y, '0.6');
    g.monsterStrike(m, ref, dmg);
    struck = true;
  }
  if (struck && m.elite) eliteOnHit(m, dmg);
}

/** Its boulder breaks up where it is (overhead or on its way) and its lane is gone: hook for a hurler's death. */
export function dropBoulder(g: Game, m: Monster) {
  const L = m.hurl;
  if (!L) return;
  m.hurl = undefined;
  if (g.now < L.off) g.addFx('crumble', m.x, m.y, m.color + m.accent);
  else for (const b of rollingLanes(g.now, L)) g.addFx('crumble', b.x0 + b.ux * b.at, b.y0 + b.uy * b.at, m.color + m.accent);
}

// ---- reading the ground (adventurers and companions)
/** A stable 0..1 roll per (who, monster, moment): does `who` notice this mark or ember in time? */
function noticed(id: string, mid: number, at: number, wits: number): boolean {
  let h = Math.imul(mid + 1, 2654435761) ^ Math.imul(Math.floor(at) + 7, 40503);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 < wits;
}

/**
 * An adventurer (or companion) standing in a leap's mark, a boulder's lane or on embers it noticed steps out, at
 * `speed` tiles/s.
 * Returns true when it spent the frame stepping (the caller skips its swing and its path).
 */
export function sidestep(g: Game, who: { id: string; x: number; y: number }, speed: number, dt: number, wits = SIDESTEP_WITS): boolean {
  const hz = hazardMonsters(g);
  if (!hz.length || !(dt > 0)) return false;
  const now = g.now;
  let ex = 0;
  let ey = 0;
  let near: Monster | null = null;
  let lane: Lane | null = null;
  const push = (cx: number, cy: number, r: number) => {
    const d = dist(who.x, who.y, cx, cy);
    const w = (r - d) / r;
    if (d > 1e-3) {
      ex += ((who.x - cx) / d) * w;
      ey += ((who.y - cy) / d) * w;
    }
  };
  for (const m of hz) {
    if (m.leapOff !== undefined && m.leapX !== undefined) {
      const r = leapRadius(m) + 0.25;
      if (dist(who.x, who.y, m.leapX, m.leapY!) < r && noticed(who.id, m.id, m.leapOff, wits)) {
        push(m.leapX, m.leapY!, r);
        near = m;
      }
    }
    for (const e of m.embers ?? []) {
      if (now - e.at >= EMBER_LIFE - EMBER_TICK) continue;
      const r = EMBER_R + 0.2;
      if (dist(who.x, who.y, e.x, e.y) < r && noticed(who.id, m.id, e.at, wits)) {
        push(e.x, e.y, r);
        near = m;
      }
    }
    // a boulder's lane, ahead of the boulder: out to the side, away from its middle line
    // (and an elite's forks: in both at once, the pulls add up to a step on into the gap between them)
    const T = m.hurl;
    if (T && noticed(who.id, m.id, T.off, wits)) {
      const r = HURL_HALF + 0.3;
      for (const L of T.forks ? [T, ...T.forks] : [T]) {
        if (!(laneDist(L, who.x, who.y) < r)) continue;
        const c = Math.max(L.at, Math.min(L.len, (who.x - L.x0) * L.ux + (who.y - L.y0) * L.uy));
        push(L.x0 + L.ux * c, L.y0 + L.uy * c, r);
        near = m;
        lane = L;
      }
    }
  }
  if (!near) return false;
  let l = Math.hypot(ex, ey);
  if (l < 1e-3) {
    // dead centre (or between two pulls): step to one side of the lane, or of the line to the monster
    const dx = lane ? lane.ux : near.x - who.x;
    const dy = lane ? lane.uy : near.y - who.y;
    const s = noticed(who.id, near.id, 0, 0.5) ? 1 : -1;
    ex = -dy * s || s;
    ey = dx * s;
    l = Math.hypot(ex, ey);
  }
  // a wall in the way: slide along it, to whichever side is open (out of a lane: the other side)
  const step = speed * dt;
  const ux = ex / l;
  const uy = ey / l;
  for (const [dx, dy] of lane ? [[ux, uy], [-ux, -uy], [-uy, ux], [uy, -ux]] : [[ux, uy], [-uy, ux], [uy, -ux]]) {
    const ox = who.x;
    const oy = who.y;
    g.moveEntity(who, dx * step, dy * step);
    if (Math.hypot(who.x - ox, who.y - oy) > step * 0.4) break;
  }
  return true;
}
