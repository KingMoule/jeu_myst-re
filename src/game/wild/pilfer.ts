/**
 * The pilferer (docs/design/wild2.md §2.2; the Filchbrock).
 * It is out and about round its hole with something in its jaws, and runs for the hole the moment it is noticed or struck.
 * Stand between it and its hole and it has nowhere to go: it turns, cornered, and what it carried is yours if it falls.
 * One in three has a second hole a few tiles off, and makes for whichever nobody stands in the way of: both, or it is home.
 * It takes nothing off the ground and nothing out of anybody's bags: what it carries is its own, and it is settled as it
 * picks it up: gear gleams in its jaws (`gleam`), and what gleamed is what falls.
 */
import { RNG } from '../../core/rng';
import { clamp, dist } from '../../core/util';
import { PILFER_FINDS } from '../../data/wildlands';
import { charOf, type Actor } from '../actor';
import { noticed } from '../behaviors';
import type { Game, Monster, Ref } from '../game';
import { makeItem, randomDrop } from '../loot';
import { geoMix } from '../realm/geo';
import { LEASH_R, type Payee } from '../shares';

/** How near a player makes it run; how far from its hole it goes looking. */
export const PILFER_WARY = 5;
export const PILFER_ROAM = 8;
/** Times its own speed, running home (a hair under a player's walk: cut it off, do not chase it). */
export const PILFER_RUN = 1.75;
/** Whoever stands this near its hole, or this near the line it runs, has cut it off. */
export const PILFER_CUT = 1.6;
/** Cut off by one it may not fight, or stuck, it turns on the nearest it may within this of it, and on nobody farther (out of a bow's reach by a little). */
export const PILFER_TURN = 12;
/** Seconds it stays under; seconds until it has found something new to carry. */
export const DEN_TIME = 20;
export const FIND_TIME = 45;
/** Of a hundred finds, how many are a piece of gear of the beast's own level, Rare or better, instead of a row of PILFER_FINDS. */
export const PILFER_GEAR = 3;
/** One in this many has a second hole, if there is ground for it: this near the first at least, and at most. */
export const DEN2_ONE_IN = 3;
export const DEN2_NEAR = 4;
export const DEN2_FAR = 6.5;

/** The second hole's own dice, and how many spots are looked at before there is none. */
const DEN2_SALT = 0x5e77;
const DEN2_TRIES = 16;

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

type Hole = readonly [x: number, y: number];

/** It has found something: which, by a hash of the beast and the minute, none of the game's dice. */
export function pickUp(g: Game, m: Monster): void {
  m.carrying = true;
  m.find = geoMix(m.id, Math.floor(g.now / 60));
  m.gleam = isGear(m.find) || undefined;
}
const isGear = (find: number): boolean => find % 100 >= 100 - PILFER_GEAR;

/** Its hole is where it lives, and it sets out with its find (both from the first time anything asks). */
function holeOf(g: Game, m: Monster): Hole {
  if (!m.den) {
    m.den = [m.homeX, m.homeY];
    m.den2 = secondHole(g, m.homeX, m.homeY);
    if (m.find === undefined) pickUp(g, m);
  }
  return m.den;
}

/** Is there open ground, no hub's, for a hole on the tile of (x, y)? (Its four neighbours too: nobody digs into a wall.) */
function diggable(g: Game, x: number, y: number): boolean {
  const w = g.world;
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  return w.walkable(tx, ty) && w.walkable(tx - 1, ty) && w.walkable(tx + 1, ty) && w.walkable(tx, ty - 1) && w.walkable(tx, ty + 1) && !w.safeAt(x, y);
}

/** The other hole of the one that lives at (x, y), by dice of that spot alone: in the middle of a tile, with a clear run between the two. Undefined: it has but the one. */
export function secondHole(g: Game, x: number, y: number): [x: number, y: number] | undefined {
  const h = geoMix(geoMix(DEN2_SALT, Math.floor(x)), Math.floor(y));
  if (h % DEN2_ONE_IN) return undefined;
  for (let k = 1; k <= DEN2_TRIES; k++) {
    const way = ((geoMix(h, k) % 360) * Math.PI) / 180;
    const far = DEN2_NEAR + 0.75 + ((geoMix(h, -k) % 100) / 100) * (DEN2_FAR - DEN2_NEAR - 1.5);
    const bx = Math.floor(x + Math.cos(way) * far) + 0.5;
    const by = Math.floor(y + Math.sin(way) * far) + 0.5;
    if (diggable(g, bx, by) && clearRun(g, x, y, bx, by)) return [bx, by];
  }
  return undefined;
}

/** Can a beast run straight from one to the other, both ways? (Where the line slips between two tiles by a corner, both beside it are open too: `Game.moveEntity` goes round nothing.) */
function clearRun(g: Game, x: number, y: number, bx: number, by: number): boolean {
  const n = Math.ceil(dist(x, y, bx, by) * 4);
  let px = Math.floor(x);
  let py = Math.floor(y);
  for (let i = 1; i <= n; i++) {
    const tx = Math.floor(x + ((bx - x) * i) / n);
    const ty = Math.floor(y + ((by - y) * i) / n);
    if (tx === px && ty === py) continue;
    if (!g.world.walkable(tx, ty) || !g.world.walkable(tx, py) || !g.world.walkable(px, ty)) return false;
    px = tx;
    py = ty;
  }
  return true;
}

/** The hole it runs to, or is down: the nearer until it has set out for one. */
function bound(g: Game, m: Monster): Hole {
  const den = holeOf(g, m);
  if (m.runTo) return m.runTo;
  return m.den2 && dist(m.x, m.y, m.den2[0], m.den2[1]) < dist(m.x, m.y, den[0], den[1]) ? m.den2 : den;
}

/** The hole it is not making for, if it has one and nobody is in the way of it. */
function wayOut(g: Game, m: Monster): Hole | null {
  if (!m.den2) return null;
  const other = bound(g, m) === m.den2 ? m.den! : m.den2;
  return inItsWay(g, m, other, true) === null ? other : null;
}

/** Is (x, y) by the mouth of the hole, or by the line from `m` to it and nearer the hole than `m` is? */
function inTheWay(m: Monster, den: Hole, x: number, y: number): boolean {
  const left = dist(x, y, den[0], den[1]);
  if (left <= PILFER_CUT) return true;
  const dx = den[0] - m.x;
  const dy = den[1] - m.y;
  const len = dx * dx + dy * dy;
  if (!len || left >= dist(m.x, m.y, den[0], den[1])) return false;
  const t = clamp(((x - m.x) * dx + (y - m.y) * dy) / len, 0, 1);
  return dist(x, y, m.x + dx * t, m.y + dy * t) <= PILFER_CUT;
}

/** May it turn on this player? Not on one on quiet ground, unless they have struck it. */
const foe = (g: Game, a: Actor, m: Monster): boolean => g.engageable(a, m) || (m.contrib.has(a.ref) && g.fitToFight(a, m));

/** Would the leash (Game.updateMonsters) leave it a quarry at (x, y): both within reach of its home, and that not somewhere safe? */
const holds = (g: Game, m: Monster, x: number, y: number): boolean =>
  dist(x, y, m.homeX, m.homeY) <= LEASH_R && dist(m.x, m.y, m.homeX, m.homeY) <= LEASH_R && !g.world.safeAt(x, y);

/**
 * The nearest to `m` of those in its way to `den` (null: anywhere within PILFER_TURN of it): a player it may turn on (`all`: one who only
 * stands there on quiet ground too), or an adventurer whose target it is. One called up at a place looks at nobody its leash would take from it. Null: nobody.
 */
function inItsWay(g: Game, m: Monster, den: Hole | null, all = false): Ref | null {
  let best: Ref | null = null;
  // (whoever is in its way is no farther from it than the hole and PILFER_CUT more: the rest are not looked at twice)
  let bd = den ? dist(m.x, m.y, den[0], den[1]) + PILFER_CUT + 0.01 : PILFER_TURN;
  const roster = g.roster;
  for (let i = 0; i < roster.length; i++) {
    const c = charOf(g, roster[i]);
    const d = dist(m.x, m.y, c.x, c.y);
    if (d >= bd || (den && !inTheWay(m, den, c.x, c.y)) || !(all ? g.fitToFight(roster[i], m) : foe(g, roster[i], m)) || (m.woken && !holds(g, m, c.x, c.y))) continue;
    best = roster[i].ref;
    bd = d;
  }
  const agents = g.s.agents;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a.online || a.hp <= 0) continue;
    const d = dist(m.x, m.y, a.x, a.y);
    if (d >= bd || (den && !inTheWay(m, den, a.x, a.y)) || g.sim.rt.get(a.id)?.target !== m || (m.woken && !holds(g, m, a.x, a.y))) continue;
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

/** Off home, by the nearer hole if nobody is in the way of it, else the other. (`boltX/Y` and `breathAt`: where it was, and when it is next asked whether it has got any farther.) */
function run(g: Game, m: Monster): void {
  m.fleeUntil = g.now + RUN_TIME;
  m.target = null;
  m.runTo = undefined;
  m.runTo = bound(g, m);
  if (inItsWay(g, m, m.runTo, true) !== null) m.runTo = wayOut(g, m) ?? m.runTo;
  m.bolts = 1;
  m.boltX = m.x;
  m.boltY = m.y;
  m.breathAt = g.now + STUCK_TIME;
  g.floatSeen(m.x, m.y - 0.9 * m.size, 'runs for it!', '#ffe08a');
}

/** No way home: it turns on `ref` (null: there is nobody to turn on, and it only stops). */
function corner(g: Game, m: Monster, ref: Ref | null): void {
  m.fleeUntil = m.runTo = undefined;
  m.target = ref;
  if (ref !== null) g.floatSeen(m.x, m.y - 0.9 * m.size, 'cornered!', '#ff9a4a');
}

export function pilferTaken(_g: Game, m: Monster): number {
  return m.target && m.bolts ? CORNERED_MUL : 1;
}

/** Struck quiet, it runs; struck running, it runs on; cornered (it has run, and not lost its target since), it fights. */
export function pilferHit(g: Game, m: Monster, _src: Ref): void {
  if (m.woken) return;
  holeOf(g, m);
  if (m.hp <= 0) return;
  if (m.fleeUntil !== undefined) m.target = null;
  else if (!m.bolts) run(g, m);
}

/**
 * One called up at a place (wild/wake.ts) has no hole to run to: cornered from the first, it turns on whoever is nearest.
 * (On nobody its leash would take from it the same tick, `inItsWay`: it would turn on them again the next, and so on.)
 */
function standsItsGround(g: Game, m: Monster): boolean {
  m.bolts = 1;
  if (!m.target) {
    m.target = inItsWay(g, m, null);
    if (m.target) g.floatSeen(m.x, m.y - 0.9 * m.size, 'cornered!', '#ff9a4a');
  }
  return false;
}

export function pilferTick(g: Game, m: Monster, dt: number): boolean {
  if (m.woken) return standsItsGround(g, m);
  const den = holeOf(g, m);
  if (m.findAt !== undefined && g.now >= m.findAt) {
    m.findAt = undefined;
    pickUp(g, m);
  }
  if (m.dennedUntil !== undefined) {
    if (g.now < m.dennedUntil) return true;
    const at = inItsWay(g, m, bound(g, m));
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
    let to = bound(g, m);
    if (inItsWay(g, m, to, true) !== null) {
      const other = wayOut(g, m);
      if (!other) {
        corner(g, m, inItsWay(g, m, to) ?? inItsWay(g, m, null));
        return true;
      }
      // (it turns: asked afresh whether it gets any farther, unless it only shuffles on the spot)
      m.runTo = to = other;
      if (dist(m.x, m.y, m.boltX!, m.boltY!) >= STUCK_MOVED) {
        m.boltX = m.x;
        m.boltY = m.y;
        m.breathAt = g.now + STUCK_TIME;
      }
    }
    const d = dist(m.x, m.y, to[0], to[1]);
    if (d > DEN_REACH) {
      const sp = Math.min(d, m.def.speed * PILFER_RUN * dt);
      g.moveEntity(m, ((to[0] - m.x) / d) * sp, ((to[1] - m.y) / d) * sp);
      m.face = Math.sign(to[0] - m.x) || m.face;
    }
    if (dist(m.x, m.y, to[0], to[1]) <= DEN_REACH) {
      m.dennedUntil = g.now + DEN_TIME;
      m.carrying = false;
      m.findAt = g.now + FIND_TIME;
      m.fleeUntil = m.bolts = m.runTo = m.find = m.gleam = undefined;
      return true;
    }
    if (g.now >= m.breathAt!) {
      if (dist(m.x, m.y, m.boltX!, m.boltY!) < STUCK_MOVED) {
        // (`bolts` 2: it has tried the other hole for want of a way to the first)
        const other = m.bolts === 1 ? wayOut(g, m) : null;
        if (!other) {
          corner(g, m, inItsWay(g, m, null));
          return true;
        }
        m.runTo = other;
        m.bolts = 2;
      }
      m.boltX = m.x;
      m.boltY = m.y;
      m.breathAt = g.now + STUCK_TIME;
    }
    if (g.now >= m.fleeUntil) m.fleeUntil = m.runTo = undefined;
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

/** Where an adventurer after it goes: one who has marked it running, to the mouth of the hole it runs to, or stays by the other if they stand there (so two of them hold both); the others at the beast (null). Coming near one that has not run yet sets it off. */
export function cutOff(g: Game, who: { id: string; x: number; y: number }, m: Monster, wits: number): { x: number; y: number } | null {
  if (m.woken) return null;
  holeOf(g, m);
  if (m.fleeUntil === undefined) {
    if (m.target || denned(m) || dist(who.x, who.y, m.x, m.y) > PILFER_WARY) return null;
    run(g, m);
  }
  if (!noticed(who.id, m.id, m.fleeUntil!, wits)) return null;
  let to = bound(g, m);
  if (m.den2) {
    const other = to === m.den2 ? m.den! : m.den2;
    if (dist(who.x, who.y, other[0], other[1]) <= PILFER_CUT) to = other;
  }
  return { x: to[0], y: to[1] };
}

/** Killed with its find in its jaws: it is left for one paid player, as it was settled when it was picked up (`PILFER_FINDS`; `PILFER_GEAR`). */
export function pilferDeath(g: Game, m: Monster, killer: Ref, pay: readonly Payee[]): void {
  if (!m.woken) holeOf(g, m);
  if (!m.carrying || !pay.length) return;
  const { a } = pay.find((p) => p.a.ref === killer) ?? pay[0];
  if (m.find === undefined) pickUp(g, m);
  const h = m.find!;
  g.withActor(a, () => {
    if (isGear(h)) {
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
