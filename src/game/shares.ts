// S3.2 (docs/design/server-s3.md §3 and "Build plan S3.2"): who among the players is paid for a kill, how much, and
// whose loot lies on the ground. Solo (one player, ref 'player') every rule here is today's rule exactly: one player
// on a kill is paid by the old test (killer, or more than 30 % of its health, or a companion's kill below) at full
// weight, no loot has an owner, no elite or boss grows. Pure helpers: nothing here draws on the rng.
import { dist } from '../core/util';
import { levelForXp } from '../data/skills';
import { actorOf, charOf, isPlayerRef, type Actor } from './actor';
import type { Game, GroundLoot, Monster, Ref } from './game';
import type { RiftState } from './state';
import { MATE_HP_STEP } from './realm/bandkit';
import { wholeFor } from './realm/bandrules';

/** What a kill gave somebody of a company (`BandLink.earned`); `gear`: pieces. */
export interface Got {
  xp: number;
  gold: number;
  gear: number;
  /** An adventurer's rare piece, by its name (a rarer one they tell the world). */
  item?: string;
}

/** One paid player on a kill and the weight of their pay (XP, gold and drop chances; guaranteed rolls stay whole). */
export interface Payee {
  a: Actor;
  w: number;
  /** Only for the player of a company: the weight of an elite's spoils (elites.ts; for all others they are whole), and what they got. */
  part?: number;
  got?: Got;
}

/** With two or more players on a kill, a player must have dealt this share of all the damage it took to be paid. */
export const PAY_MIN_SHARE = 0.05;
/** A paid player's weight is `min(1, PAY_GROUP_BONUS x share)`: a pair at 50/50 earns 0.6 each. */
export const PAY_GROUP_BONUS = 1.2;
/** Adventurers' (and other non-players') damage counts this much in the players' share (they keep their own pay). */
export const PAY_ADVENTURER_WEIGHT = 0.5;
/** Extra health per extra engaged player: elites +50 %, bosses (rift and world) +70 %, counted up to 5 players. */
export const ELITE_HP_STEP = 0.5;
export const BOSS_HP_STEP = 0.7;
export const SCALE_CAP = 5;

/**
 * The players paid for `m`'s kill, in the order they first struck it (the rng draws in that order).
 * - No player on it: nobody, except a companion's kill below (`allyKill`), paid to the acting player as today.
 * - One player on it (a contribution entry): today's rule, weight 1: paid if they are the killer, or dealt more than
 *   30 % of its maximum health, or it is a companion's kill.
 * - Two or more players on it: each player present (in the game) with at least `PAY_MIN_SHARE` of all the damage it
 *   took is paid, weight `min(1, PAY_GROUP_BONUS x share)`, where `share` is their damage over the players' damage
 *   (present or not) plus `PAY_ADVENTURER_WEIGHT` x everyone else's. The killing blow counts for nothing more.
 * - `company` (`BandLink.pay`, docs/design/realm-parties.md §2.5): its player is paid by the weight it gives, struck or not (0 or
 *   less: not paid at all); for everybody else a company is one player who struck all its blows. Its adventurers: sim.ts `payMate`.
 * A fresh array per kill (a reward may kill again before the caller is done with it).
 */
export function killPayees(g: Game, m: Monster, killer: Ref, allyKill: boolean, company: ReadonlyMap<Ref, number> | null = null): Payee[] {
  if (!company) return strikersPaid(g, m, m.contrib, killer, allyKill);
  const out = sidesPaid(g, m, killer, (r) => (company.has(r) && g.sim.band?.side(r)) || r, allyKill).filter((p) => !company.has(p.a.ref));
  for (const [r, w] of company) {
    const a = w > 0 && isPlayerRef(r) ? actorOf(g, r) : undefined;
    if (a) out.push({ a, w, part: spoilsWeight(m, levelForXp(charOf(g, a).xp.combat), w, partOf(g, m, r, company)), got: { xp: 0, gold: 0, gear: 0 } });
  }
  return out;
}

/** The rules of `killPayees` with companies as one player each: `side` gives the player of a company for any of it, else the ref itself. */
export function sidesPaid(g: Game, m: Monster, killer: Ref, side: (r: Ref) => Ref, allyKill = false): Payee[] {
  const dealt = new Map<Ref, number>();
  for (const [r, v] of m.contrib) dealt.set(side(r), (dealt.get(side(r)) ?? 0) + v);
  return strikersPaid(g, m, dealt, side(killer), allyKill);
}

/** The weight of an elite's spoils for a paid one of a company, Combat level `lv`: a named beast less than 6 levels over them leaves them whole. */
export function spoilsWeight(m: Monster, lv: number, w: number, part = 1): number {
  return m.def.regional && wholeFor({ regional: true, level: m.level }, lv, part) ? 1 : w;
}

/** The part of their own company's blows that `r` struck at `m`; 1 where nobody of it struck. */
function partOf(g: Game, m: Monster, r: Ref, company: ReadonlyMap<Ref, number>): number {
  const own = g.sim.band?.side(r);
  let all = 0;
  for (const q of company.keys()) if (g.sim.band?.side(q) === own) all += m.contrib.get(q) ?? 0;
  return all > 0 ? (m.contrib.get(r) ?? 0) / all : 1;
}

/** Pay the acting player of a company for `m`, and count into `got` what they were given (their gold and gear lie on the ground). */
export function rewardCounted(g: Game, m: Monster, w: number, got: Got): void {
  const xp = g.p.xp.combat;
  const n = g.loot.length;
  g.rewardPlayerKill(m, 0, w);
  got.xp += g.p.xp.combat - xp;
  for (let i = n; i < g.loot.length; i++) {
    got.gold += g.loot[i].gold;
    if (g.loot[i].entry?.kind === 'item') got.gear++;
  }
}

/** The rules themselves, on who dealt what (`dealt`: `m.contrib`, or that by sides). */
function strikersPaid(g: Game, m: Monster, dealt: ReadonlyMap<Ref, number>, killer: Ref, allyKill: boolean): Payee[] {
  let players = 0;
  let one: Actor | undefined;
  let oneRef: Ref = '';
  for (const r of dealt.keys())
    if (isPlayerRef(r) && actorOf(g, r)) {
      if (++players === 1) (one = actorOf(g, r), oneRef = r);
    }
  if (players <= 1) {
    if (!one) {
      // a player's killing blow with no entry (never today, kept for safety), else a companion's kill below
      one = actorOf(g, killer) ?? (allyKill && isPlayerRef(g.actor.ref) ? g.actor : undefined);
      oneRef = one?.ref ?? '';
    }
    if (!one) return [];
    const dmg = dealt.get(oneRef) ?? 0;
    return killer === oneRef || dmg > m.maxHp * 0.3 || allyKill ? [{ a: one, w: 1 }] : [];
  }
  let total = 0;
  let pool = 0;
  for (const [r, v] of dealt) {
    if (!Number.isFinite(v) || v <= 0) continue;
    total += v;
    pool += isPlayerRef(r) ? v : v * PAY_ADVENTURER_WEIGHT;
  }
  const out: Payee[] = [];
  if (total <= 0) return out;
  for (const [r, v] of dealt) {
    if (!isPlayerRef(r) || !Number.isFinite(v) || v < total * PAY_MIN_SHARE) continue;
    const a = actorOf(g, r);
    if (a) out.push({ a, w: Math.min(1, (PAY_GROUP_BONUS * v) / pool) });
  }
  return out;
}

/** A drop chance for a paid player of weight `w`: sure drops (chance 1 or more) stay sure, every player rolls their own. */
export function scaleChance(chance: number, w: number): number {
  return w === 1 || chance >= 1 ? chance : chance * w;
}

/** The drop a click at (x, y) means: the nearest within reach of the pointer. In a heap the first of the list was somebody else's. */
export function lootAt(all: Iterable<GroundLoot>, x: number, y: number, ref?: Ref): GroundLoot | undefined {
  let best: GroundLoot | undefined;
  let bd = 0.7;
  for (const l of all) {
    const d = dist(l.x, l.y, x, y);
    if (d < bd && (ref === undefined || canTake(l, ref))) (bd = d), (best = l);
  }
  return best;
}
/** The drop whose painted name was clicked or is under the pointer (`named`), if it still lies there for `ref`: a name wins over whatever stands there. */
export function namedLoot(all: readonly GroundLoot[], named: GroundLoot | null | undefined, ref?: Ref): GroundLoot | undefined {
  return named && all.includes(named) && (ref === undefined || canTake(named, ref)) ? named : undefined;
}
/** May the player `ref` see and take this loot? Free loot (no owner: always solo) or their own. */
export function canTake(l: GroundLoot, ref: Ref): boolean {
  return l.owner === undefined || l.owner === ref;
}

/**
 * A player strikes elite or boss `m` for the first time while another player is already on it (the caller checks
 * the first strike and that the game holds two players or more): its health grows to
 * `base x (1 + step x (n - 1))`, `n` the players present with a contribution entry plus the striker, at most
 * `SCALE_CAP`; the damage already taken stays taken. Never lowered while it fights (`unscale` on its reset). A rift
 * boss's saved bar follows. A company on a named beast adds its own step (`grow`).
 */
export function scaleForPlayers(g: Game, m: Monster, striker: Ref): void {
  let n = 1;
  for (const r of m.contrib.keys()) if (r !== striker && isPlayerRef(r) && actorOf(g, r)) n++;
  grow(g, m, Math.min(SCALE_CAP, n));
}

/**
 * Named beast `m` was just struck (behaviors.ts `behaviorOnHit`, the blow counted): it grows for each adventurer of a company
 * on it (docs/design/realm-parties.md §2.6), one player in the game or many. A blow that felled it has felled it.
 */
export function scaleForCompany(g: Game, m: Monster): void {
  if (m.hp <= 0 || (g.sim.band?.strikers(m) ?? 0) < 2) return;
  let n = 0;
  for (const r of m.contrib.keys()) if (isPlayerRef(r) && actorOf(g, r)) n++;
  grow(g, m, Math.min(SCALE_CAP, Math.max(1, n)));
}

/** `m` grows for `n` players and, a named beast, for a company's strikers past the first: SCALE_CAP in all, never lowered. */
function grow(g: Game, m: Monster, n: number): void {
  const mates = m.def.regional ? Math.min(SCALE_CAP - n, Math.max(0, (g.sim.band?.strikers(m) ?? 0) - 1)) : 0;
  if (n + mates <= (m.scaledFor ?? 1)) return;
  growFor(m, n, mates);
  if (m.boss && !m.worldBoss && g.s.rift.active) g.s.rift.bossMaxHp = m.maxHp;
}

/** `m`'s health for `n` players and `mates` of a company, on its own health; the damage already taken stays taken. */
function growFor(m: Monster, n: number, mates = 0): void {
  const base = m.baseHp ?? m.maxHp;
  const max = Math.round(base * (1 + (m.boss ? BOSS_HP_STEP : ELITE_HP_STEP) * (n - 1) + MATE_HP_STEP * mates));
  if (max <= m.maxHp) return;
  m.baseHp = base;
  m.hp += max - m.maxHp;
  m.maxHp = max;
  m.scaledFor = n + mates;
}

/**
 * S3.6c: the guardian of a rift that was open when the realm stopped, just made again from its level: as many players' size as
 * the saved bar says (counted, not copied: the next to join grows it from its own health), its wounds, and who dealt them.
 */
export function restoreRiftBoss(m: Monster, R: RiftState): void {
  const n = Math.round((R.bossMaxHp / m.maxHp - 1) / BOSS_HP_STEP) + 1;
  if (n > 1) growFor(m, Math.min(SCALE_CAP, n));
  m.hp = Math.min(m.maxHp, R.bossHp);
  R.bossHp = m.hp;
  R.bossMaxHp = m.maxHp;
  for (const [ref, v] of Object.entries(R.contrib ?? {})) if (v > 0) m.contrib.set(ref, v);
}

/** How far from its home a non-boss follows its quarry before it gives up (Game.updateMonsters' leash). */
export const LEASH_R = 13;

/**
 * Is a player still on grown monster `m`'s fight: one in the game, with a contribution entry, alive and within
 * `LEASH_R` of its home? False once they all left, or died and woke far away: then it gives its growth back, as at a
 * leash. Only asked of a grown non-boss with no target (never solo).
 */
export function fightGoesOn(g: Game, m: Monster): boolean {
  for (const r of m.contrib.keys()) {
    if (!isPlayerRef(r)) continue;
    const a = actorOf(g, r);
    if (!a) continue;
    const c = charOf(g, a);
    if (c.hp > 0 && dist(m.homeX, m.homeY, c.x, c.y) <= LEASH_R) return true;
  }
  return false;
}

/** A scaled monster gives up its fight (leash, lost quarry): back to its own health before it heals up. */
export function unscale(m: Monster): void {
  if (m.baseHp === undefined) return;
  m.maxHp = m.baseHp;
  m.hp = Math.min(m.hp, m.maxHp);
  m.scaledFor = 1;
}

/** Every player within `r` tiles of (x, y), in join order, each run as the acting one (area blows, bursts). */
export function forPlayersNear(g: Game, x: number, y: number, r: number, fn: (a: Actor) => void): void {
  const list = g.roster;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const c = charOf(g, a);
    if (dist(x, y, c.x, c.y) < r) g.withActor(a, () => fn(a));
  }
}
