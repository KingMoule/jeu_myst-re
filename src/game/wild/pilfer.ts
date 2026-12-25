/**
 * The pilferer (docs/design/wild2.md §2.2; the Filchbrock).
 * It is out and about round its hole with something in its jaws, and runs for the hole the moment it is noticed or struck.
 * Stand between it and its hole and it has nowhere to go: it turns, cornered, and what it carried is yours if it falls.
 * It takes nothing off the ground and nothing out of anybody's bags: what it carries is its own.
 */
import { RNG } from '../../core/rng';
import { clamp, dist } from '../../core/util';
import { PILFER_FINDS } from '../../data/wildlands';
import { charOf } from '../actor';
import { noticed } from '../behaviors';
import type { Game, Monster, Ref } from '../game';
import { makeItem, randomDrop } from '../loot';
import { geoMix } from '../realm/geo';
import type { Payee } from '../shares';

/** How near a player makes it run; how far from its hole it goes looking. */
export const PILFER_WARY = 5;
export const PILFER_ROAM = 8;
/** Times its own speed, running home (a hair under a player's walk: cut it off, do not chase it). */
export const PILFER_RUN = 1.75;
/** Whoever stands this near its hole, or this near the line it runs, has cut it off. */
export const PILFER_CUT = 1.6;
/** Seconds it stays under; seconds until it has found something new to carry. */
export const DEN_TIME = 20;
export const FIND_TIME = 45;
/** Of a hundred finds, how many are a piece of gear of the beast's own level, Rare or better, instead of a row of PILFER_FINDS. */
export const PILFER_GEAR = 3;

/** A run it has not ended in this long is given up. */
const RUN_TIME = 12;
/** This near the middle of its hole it is down it. */
const DEN_REACH = 0.5;
/** Running and less than STUCK_MOVED farther on after STUCK_TIME seconds: it cannot get there. */
const STUCK_TIME = 1;
const STUCK_MOVED = 0.2;
/** What a blow on a cornered one is multiplied by. */
const CORNERED_MUL = 1.4;

/** Down its hole: nobody sees it, points at it or reaches it (`burrowed`, behaviors.ts). pilferTick clears it as it comes out. */
export const denned = (m: Monster): boolean => m.dennedUntil !== undefined;

/** Its hole is where it lives, and it sets out with its find (both from the first time anything asks). */
function holeOf(m: Monster): [x: number, y: number] {
  if (!m.den) {
    m.den = [m.homeX, m.homeY];
    m.carrying = true;
  }
  return m.den;
}

/** Is (x, y) by the mouth of the hole, or by the line from `m` to it and nearer the hole than `m` is? */
function inTheWay(m: Monster, den: readonly [number, number], x: number, y: number): boolean {
  const left = dist(x, y, den[0], den[1]);
  if (left <= PILFER_CUT) return true;
  const dx = den[0] - m.x;
  const dy = den[1] - m.y;
  const len = dx * dx + dy * dy;
  if (!len || left >= dist(m.x, m.y, den[0], den[1])) return false;
  const t = clamp(((x - m.x) * dx + (y - m.y) * dy) / len, 0, 1);
  return dist(x, y, m.x + dx * t, m.y + dy * t) <= PILFER_CUT;
}

/**
 * The nearest to `m` of those who fight it and are in its way (`anywhere`: in its way or not): a player it may engage, or
 * an adventurer whose target it is. Null: nobody.
 */
function inItsWay(g: Game, m: Monster, anywhere = false): Ref | null {
  const den = holeOf(m);
  let best: Ref | null = null;
  let bd = Infinity;
  const roster = g.roster;
  for (let i = 0; i < roster.length; i++) {
    const c = charOf(g, roster[i]);
    const d = dist(m.x, m.y, c.x, c.y);
    if (d >= bd || !(anywhere || inTheWay(m, den, c.x, c.y)) || !g.engageable(roster[i], m)) continue;
    best = roster[i].ref;
    bd = d;
  }
  const agents = g.s.agents;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a.online || a.hp <= 0) continue;
    const d = dist(m.x, m.y, a.x, a.y);
    if (d >= bd || !(anywhere || inTheWay(m, den, a.x, a.y)) || g.sim.rt.get(a.id)?.target !== m) continue;
    best = a.id;
    bd = d;
  }
  return best;
}

/** Is a player it may engage within PILFER_WARY of it? */
function noticesPlayer(g: Game, m: Monster): boolean {
  const roster = g.roster;
  for (let i = 0; i < roster.length; i++) {
    const c = charOf(g, roster[i]);
    if (dist(m.x, m.y, c.x, c.y) <= PILFER_WARY && g.engageable(roster[i], m)) return true;
  }
  return false;
}

/** Off home. (`boltX/Y` and `breathAt`: where it was, and when it is next asked whether it has got any farther.) */
function run(g: Game, m: Monster): void {
  m.fleeUntil = g.now + RUN_TIME;
  m.target = null;
  m.bolts = 1;
  m.boltX = m.x;
  m.boltY = m.y;
  m.breathAt = g.now + STUCK_TIME;
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'runs for it!', '#ffe08a');
}

/** No way home: it turns on `ref` (null: there is nobody to turn on, and it only stops). */
function corner(g: Game, m: Monster, ref: Ref | null): void {
  m.fleeUntil = undefined;
  m.target = ref;
  if (ref !== null) g.floatSeen(m.x, m.y - 0.9 * m.size, 'cornered!', '#ff9a4a');
}

export function pilferTaken(_g: Game, m: Monster): number {
  return m.target && m.bolts ? CORNERED_MUL : 1;
}

/** Struck quiet, it runs; struck running, it runs on; cornered (it has run, and not lost its target since), it fights. */
export function pilferHit(g: Game, m: Monster, _src: Ref): void {
  holeOf(m);
  if (m.hp <= 0) return;
  if (m.fleeUntil !== undefined) m.target = null;
  else if (!m.bolts) run(g, m);
}

export function pilferTick(g: Game, m: Monster, dt: number): boolean {
  const den = holeOf(m);
  if (m.findAt !== undefined && g.now >= m.findAt) {
    m.findAt = undefined;
    m.carrying = true;
  }
  if (m.dennedUntil !== undefined) {
    if (g.now < m.dennedUntil) return true;
    const at = inItsWay(g, m);
    // somebody about who has not cut it off: it stays under, silently, until they are gone
    if (at === null && noticesPlayer(g, m)) return true;
    m.dennedUntil = undefined;
    // whole again, and nobody's: as at a leash
    m.hp = m.maxHp;
    m.contrib.clear();
    if (at !== null) {
      m.bolts = 1;
      corner(g, m, at);
    }
    return true;
  }
  if (m.fleeUntil !== undefined) {
    const at = inItsWay(g, m);
    if (at !== null) {
      corner(g, m, at);
      return true;
    }
    const d = dist(m.x, m.y, den[0], den[1]);
    if (d > DEN_REACH) {
      const sp = Math.min(d, m.def.speed * PILFER_RUN * dt);
      g.moveEntity(m, ((den[0] - m.x) / d) * sp, ((den[1] - m.y) / d) * sp);
      m.face = Math.sign(den[0] - m.x) || m.face;
    }
    if (dist(m.x, m.y, den[0], den[1]) <= DEN_REACH) {
      m.dennedUntil = g.now + DEN_TIME;
      m.carrying = false;
      m.findAt = g.now + FIND_TIME;
      m.fleeUntil = m.bolts = undefined;
      return true;
    }
    if (g.now >= m.breathAt!) {
      if (dist(m.x, m.y, m.boltX!, m.boltY!) < STUCK_MOVED) {
        corner(g, m, inItsWay(g, m, true));
        return true;
      }
      m.boltX = m.x;
      m.boltY = m.y;
      m.breathAt = g.now + STUCK_TIME;
    }
    if (g.now >= m.fleeUntil) m.fleeUntil = undefined;
    return true;
  }
  if (m.target) return false;
  m.bolts = undefined;
  if (noticesPlayer(g, m)) {
    run(g, m);
    return true;
  }
  // the ordinary wander (Game.updateMonsters walks it), its spots picked as far out as it goes looking
  if (g.now > m.wanderAt) {
    m.wanderAt = g.now + g.r.range(3, 8);
    const way = g.r.range(0, Math.PI * 2);
    const far = g.r.range(0, PILFER_ROAM);
    m.wx = den[0] + Math.cos(way) * far;
    m.wy = den[1] + Math.sin(way) * far;
  }
  return false;
}

/** Where an adventurer after it goes: one who has marked it running, to the mouth of its hole; the others at the beast (null). Coming near one that has not run yet sets it off. */
export function cutOff(g: Game, who: { id: string; x: number; y: number }, m: Monster, wits: number): { x: number; y: number } | null {
  const den = holeOf(m);
  if (m.fleeUntil === undefined) {
    if (m.target || denned(m) || dist(who.x, who.y, m.x, m.y) > PILFER_WARY) return null;
    run(g, m);
  }
  return noticed(who.id, m.id, m.fleeUntil!, wits) ? { x: den[0], y: den[1] } : null;
}

/** Killed with its find in its jaws: it is left for one paid player (`PILFER_FINDS`; `PILFER_GEAR`). */
export function pilferDeath(g: Game, m: Monster, killer: Ref, pay: readonly Payee[]): void {
  holeOf(m);
  if (!m.carrying || !pay.length) return;
  const { a } = pay.find((p) => p.a.ref === killer) ?? pay[0];
  // by a hash of the beast and the minute, none of the game's dice
  const h = geoMix(m.id, Math.floor(g.now / 60));
  g.withActor(a, () => {
    if (h % 100 >= 100 - PILFER_GEAR) {
      const r = new RNG(geoMix(h, m.level));
      let item = randomDrop(r, m.level, 0, 0, m.def.lean);
      if (item.rarity < 2) item = makeItem(r, item.base, item.tier, item.ilvl, 2);
      g.float(m.x, m.y - 1, 'it had THAT?', '#ffd27a');
      g.dropLoot(m.x, m.y, { kind: 'item', item }, 0);
    } else {
      const find = PILFER_FINDS.find((f) => h % 100 < f.upTo)!;
      g.dropLoot(m.x, m.y, { kind: 'mat', id: find.id, qty: find.qty }, 0);
    }
  });
}
