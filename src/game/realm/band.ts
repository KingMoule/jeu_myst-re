// Company on the shared realm (docs/design/realm-parties.md): who would come, an outing's life, the orders of those who came,
// what a page is told. Runtime only: a restart ends every outing and nothing is lost. `REALM_OPEN.party` off: nobody
// makes one. Its parts: bandrules.ts (who, why, pay), bandtrail.ts (the way), bandfoe.ts (whom), bandmemory.ts (after).
// It acts for the realm: a character is read by `charOf`; what is theirs (a word, a memory) is done as them, in `as`.
import { RNG } from '../../core/rng';
import { dist } from '../../core/util';
import { bandLine, type BandMoment } from '../../data/bandlines';
import { plural } from '../../data/caravans';
import { MAT } from '../../data/items';
import { MONSTER } from '../../data/monsters';
import { levelForXp } from '../../data/skills';
import { actorOf, charOf, isPlayerRef, type Actor } from '../actor';
import { affinity, opinionLabel } from '../bonds';
import type { Game, Monster, Ref } from '../game';
import { lowestDurFrac } from '../repair';
import { PAY_GROUP_BONUS, sidesPaid } from '../shares';
import type { AgentState, PlayerState } from '../state';
import { tallyView } from '../tally';
import { tooStrong } from '../townanswers/common';
import { sighted } from '../townanswers/road';
import { TALLY_KILLS, residentsTown } from '../townkit';
import { pickFoe, type Foe } from './bandfoe';
import { BAND, type AskWord, type BandBodies, type BandLink, type BandMirror, type EndCard, type EndMate, type Key, type MateDoing, type MateRow, type Offer, type Order, type Why } from './bandkit';
import { greet, remember } from './bandmemory';
import { isActive, mayCome, nextStep, rank, weightOf, wholeFor, whyCome, type Candidate, type Ground } from './bandrules';
import { mark, newTrail, placeOf, wayTo, type Trail } from './bandtrail';
import { insideTown, townOf } from './town';

/** Tiles between them past which they wait (§2.3), and in which one who is live may be asked out of the town (§2.1). */
const FAR = 40;
/** So near, one who was coming is there; tiles about a mate in which beasts are looked at (§3.5), and from the player at which they let one go. */
const NEAR = 8;
const SIGHT = 16;
/** Tiles a second (§2.3): their walk, the most over the player's, and how many tiles from their place they go that fast. */
const PACE = 4;
const HASTE = 1.25;
const LAG = 4;
/** Seconds: between two thoughts, two looks for a foe, two asks, two remarks nobody needs; apart so long, they say they will not wait. */
const THINK = 0.25;
const SCAN = 0.5;
const ASK_REST = 3;
const REMARK = 20;
const WARN = 180;
/** §2.4, 5: shares of their health; tiles they step back, for how long (s), and how long until they would again. */
const HURT = 0.35;
const BADLY = 0.2;
const BACK = 6;
const BACK_S = 6;
const BACK_REST = 20;
/** With nothing left to eat: under this share of their health they hang back, until that one; after so long (s) of it they go home. */
const LOW = 0.5;
const SOUND = 0.8;
const LOW_S = 90;
/** A fight is on for so long (s) after a blow; the player's keeps them from being still so long; a log-off waits so long for one at most. */
const FIGHTING = 6;
const FOUGHT = 10;
const HOLD = 60;
/** §2.6: with the player so long (s), it is remembered. §3.4: an end card is told so long. */
const KEPT = 180;
const CARD = 600;
/** Named to the same player no longer than this in one go (s), then left to their day for a while: one who stands at the card all day keeps nobody from theirs. */
const NAMED = 120;
const NAMED_REST = 60;
/** The greeting (§2.6): s in the town, tiles. */
const TOWN_S = 5;
const GREET_R = 10;

const STAND: Order = { do: 'stand' };
const SIT: Order = { do: 'sit' };
const EAT: Order = { do: 'eat' };
const NOTHING: BandMirror = Object.freeze({ run: null, offers: [], end: null });

/** How an outing ended. */
export type How = 'parted' | 'bored' | 'done' | 'long' | 'idle' | 'alone' | 'left' | 'error';

interface Mate {
  readonly a: AgentState;
  readonly o: Outing;
  /** Not there yet. */
  coming: boolean;
  /** Seconds with the player. */
  with: number;
  /** They struck the named beast; they were there as it was done; they fell. */
  struck: boolean;
  saw: boolean;
  fell: boolean;
  /** When they last struck or were struck. */
  blow: number;
  foe: Monster | null;
  scanAt: number;
  thinkAt: number;
  /** Since when they are too far apart (0: they are not); whether they said so. */
  apart: number;
  warned: boolean;
  sat: boolean;
  /** Stepping back until then; not again before. */
  backTill: number;
  backRest: number;
  /** Hanging back since (0: they are not), with nothing left to eat; whether they said so. */
  low: number;
  spent: boolean;
  /** Since when their log-off waits. */
  held: number;
  kills: number;
  gold: number;
  /** What they are told now: one of the three below, or a fixed one. `n`: the trail's as the path was made. */
  now: Order;
  readonly walk: { do: 'walk'; path: [number, number][]; pace: number };
  readonly to: { do: 'to'; at: [number, number]; pace: number };
  readonly strike: { do: 'strike'; m: Monster };
  n: number;
  readonly straight: (to: [number, number]) => [number, number][] | null;
}

interface Outing {
  readonly ref: Ref;
  readonly key: Key;
  readonly mob: string;
  /** The least level of a beast that counts. */
  readonly least: number;
  readonly t0: number;
  /** Who is with the player; who was. */
  readonly mates: Mate[];
  readonly past: Mate[];
  readonly trail: Trail;
  /** When it was over (0: it is not), and whether it had reached its end. */
  done: number;
  won: boolean;
  /** The last blow on the named beast. */
  beast: number;
  /** The player: their last blow, on what; since when they are still, and where; tiles a second. */
  blow: number;
  foe: Monster | null;
  still: number;
  x: number;
  y: number;
  speed: number;
  kills: number;
  xp: number;
  gold: number;
  gear: number;
  /** The next look at it; the next remark nobody needs. */
  at: number;
  remark: number;
}

interface Named { offer: Offer; a: AgentState; until: number }

/** A player in the realm: who is named to them, their visit to the town, their page's copy. */
interface Guest {
  readonly ref: Ref;
  at: number;
  look: number;
  /** At the wardens' card or the board. */
  near: boolean;
  names: Named[];
  asked: number;
  /** In the town since (0: not), and whether somebody has greeted them on this visit. */
  town: number;
  greeted: boolean;
  view: BandMirror;
}

export class Band implements BandLink {
  /** Its own rolls: never the Sim's, the bodies' or the Game's. */
  readonly r: RNG;
  /** For the realm's status (§2.9, §4 "Watch"): looks with something to go out for, those that named somebody, yeses, minutes out, how outings ended. */
  readonly count = { looks: 0, named: 0, asked: 0, minutes: 0, ended: {} as Partial<Record<How, number>> };
  private readonly outs = new Map<Ref, Outing>();
  /** Every mate of every outing, by id: whoever is here is with a player (`has`). */
  private readonly mates = new Map<string, Mate>();
  private readonly guests = new Map<Ref, Guest>();
  private readonly ends = new Map<Ref, { card: EndCard; until: number }>();
  /** Who was named, by id: to whom, since when in one go, until when. */
  private readonly named = new Map<string, { ref: Ref; from: number; until: number }>();
  /** A beast struck down and not yet done with: by whom; who of the companies was paid. */
  private readonly downed = new WeakMap<Monster, { by?: Ref; paid?: ReadonlyMap<Ref, number> }>();
  /** The errands seen drawn: only a new one costs one of a look's draws. */
  private readonly drawn = new WeakMap<AgentState, object>();
  private readonly told = new Set<string>();
  private readonly foes: Foe[] = [];
  private readonly here: AgentState[] = [];
  private readonly open = (x: number, y: number) => this.g.world.walkable(x, y);
  private cards = 0;
  private sweep = 0;

  constructor(readonly g: Game, readonly bodies: BandBodies) {
    this.r = new RNG((g.s.seed ^ Math.floor(g.s.time) ^ 0x0ba4d) >>> 0);
  }

  // ------------------------------------------------------------------ the tick
  /** Each player and each outing once a second in turn, the trails each tick. An error costs its outing, never the realm's tick. */
  tick(_dt: number): void {
    const { now, roster } = this.g;
    for (let i = 0; i < roster.length; i++) {
      const v = this.guests.get(roster[i].ref) ?? this.arrive(roster[i].ref, now);
      if (now >= v.at) {
        v.at = now + 1;
        this.visit(v, roster[i], now);
      }
    }
    for (const o of this.outs.values())
      try {
        this.run(o, now);
      } catch (e) {
        this.fail(o, e);
      }
    if (now < this.sweep) return;
    this.sweep = now + 10;
    for (const [ref, e] of this.ends) if (now >= e.until) this.ends.delete(ref);
    for (const [id, n] of this.named) if (now >= n.until + NAMED_REST) this.named.delete(id);
  }

  private arrive(ref: Ref, now: number): Guest {
    // (one after the other: not everybody on the same tick)
    const v: Guest = { ref, at: now + (this.guests.size % 10) / 10, look: 0, near: false, names: [], asked: -Infinity, town: 0, greeted: false, view: NOTHING };
    this.guests.set(ref, v);
    return v;
  }

  /** A player's second: who would come, a greeting, their page. */
  private visit(v: Guest, p: Actor, now: number): void {
    try {
      v.near = !!this.as(p, () => this.g.nearSeat('gate_wardens'));
      if (v.near && now >= v.look) {
        v.look = now + BAND.look;
        this.look(v, p, now);
      }
      this.greeting(v, p, now);
      this.tell(v, now);
    } catch (e) {
      v.at = now + 60;
      this.drop(v, now);
      this.report(e);
    }
  }

  /** `fn` with `p` acting. An error in it is the company's to answer for, not the player's (`Game.withActor` would count it as theirs). */
  private as<T>(p: Actor, fn: () => T): T | undefined {
    let bad: { e: unknown } | undefined;
    const v = this.g.withActor(p, () => {
      try {
        return fn();
      } catch (e) {
        bad = { e };
        return undefined;
      }
    });
    if (bad) throw bad.e;
    return v;
  }

  /** Tell the host, once per message. */
  private report(e: unknown): void {
    const key = e instanceof Error ? e.message : String(e);
    if (this.told.has(key)) return;
    if (this.told.size >= 200) this.told.clear();
    this.told.add(key);
    this.g.sim.onFolkError?.('band', e);
  }

  private fail(o: Outing, e: unknown): void {
    this.report(e);
    this.end(o, 'error');
  }

  // ------------------------------------------------------------------ who would come (§2.1)
  /** May one more go out with them (§2.7)? */
  private room(o: Outing | undefined): boolean {
    const out = this.mates.size;
    if (out >= BAND.most) return false;
    return !o || (!o.done && o.mates.length < (out >= BAND.thin ? 1 : BAND.each));
  }

  /**
   * What the acting player could be joined for now: the tally while it is under twelve, the slate's first two beasts that are
   * up and not too strong; with an outing, only what it is for.
   */
  private grounds(o: Outing | undefined, now: number): Ground[] {
    const { g } = this;
    const out: Ground[] = [];
    const t = tallyView(g, now);
    if (t?.mob && t.n >= 0 && t.n < TALLY_KILLS && t.at) out.push({ key: 'tally', at: [t.at[1], t.at[2]], mob: t.mob, lv: t.lv });
    let beasts = 0;
    for (const { id, state, haunt } of sighted(g)) {
      if (state !== 1 || tooStrong(g, haunt[2])) continue;
      out.push({ key: `beast:${id}`, at: [haunt[0], haunt[1]], mob: id, lv: haunt[2] });
      if (++beasts === 2) break;
    }
    return o ? out.filter((x) => x.key === o.key) : out;
  }

  private candidate(a: AgentState, p: PlayerState, ref: Ref, d: number, now: number): Candidate {
    const live = this.bodies.live(a);
    return {
      a, cl: levelForXp(a.xp.combat), idle: live && this.bodies.idle(a), near: live && d <= FAR, left: a.toggleAt - now, worst: lowestDurFrac(a.gear),
      bond: affinity(a, ref), before: !!p.company?.some((r) => r[0] === numberOf(a)), drawn: null,
      lacks: (mob) => this.lacks(a, mob), bare: () => !this.g.sim.benchFor(a),
    };
  }

  /** A good that beasts of `mob` often leave (BAND.often) and `a` is short of, for their crafts or for what they set out to gather. */
  private lacks(a: AgentState, mob: string): string | undefined {
    const ids = MONSTER[mob].drops.filter((d) => d.chance >= BAND.often).map((d) => d.id);
    return ids.length ? this.g.sim.shortOf(a, ids) : undefined;
  }

  /** What their reason is about (`Offer.of`). */
  private about(a: AgentState, why: Why, mob: string): { of?: string } {
    const of = why === 'goods' ? MAT[this.lacks(a, mob) ?? '']?.name : why === 'save' ? a.goal?.label : undefined;
    return of ? { of } : {};
  }

  /** Is somebody free to be named to `ref`: with nobody, nobody else's name, not kept at the ready for too long? */
  private free(a: AgentState, ref: Ref, now: number): boolean {
    if (this.has(a)) return false;
    const was = this.named.get(a.id);
    return !was || !((was.ref !== ref && now < was.until) || (now - was.from >= NAMED && now < was.until + NAMED_REST));
  }

  private look(v: Guest, p: Actor, now: number): void {
    const { ref } = v;
    const o = this.outs.get(ref);
    if (!this.room(o)) return this.drop(v, now);
    const grounds = this.as(p, () => this.grounds(o, now)) ?? [];
    v.names = v.names.filter((n) => now < n.until && n.a.online && !this.has(n.a) && grounds.some((x) => x.key === n.offer.key));
    if (!grounds.length) return;
    const lacks = (x: Ground) => BAND.each - v.names.filter((n) => n.offer.key === x.key).length;
    const open = grounds.filter((x) => lacks(x) > 0);
    if (open.length) this.name(v, o, open, lacks, charOf(this.g, p), now);
    this.count.looks++;
    if (v.names.length) this.count.named++;
  }

  private name(v: Guest, o: Outing | undefined, open: readonly Ground[], lacks: (x: Ground) => number, ch: PlayerState, now: number): void {
    const lv = levelForXp(ch.xp.combat);
    const list: { c: Candidate; d: number }[] = [];
    for (const a of this.g.sim.online()) {
      // (`mayCome` asks for one who is live: a realm of many has few of them about)
      if (!this.bodies.live(a) || !this.free(a, v.ref, now) || o?.past.some((m) => m.a === a)) continue;
      const d = dist(a.x, a.y, ch.x, ch.y);
      const c = this.candidate(a, ch, v.ref, d, now);
      if (open.some((x) => mayCome(c, x, lv))) list.push({ c, d });
    }
    list.sort((x, y) => x.d - y.d);
    // (the nearest first: `BAND.draws` new errands a look; one drawn before is known)
    let draws = 0;
    for (const { c } of list) {
      if (draws >= BAND.draws && !this.drawn.has(c.a)) continue;
      c.drawn = this.bodies.drawn(c.a);
      if (this.drawn.get(c.a) === c.drawn) continue;
      this.drawn.set(c.a, c.drawn);
      draws++;
    }
    for (const x of open) {
      const would = list.flatMap(({ c, d }) => {
        const why = mayCome(c, x, lv) && !v.names.some((n) => n.a === c.a && n.offer.key === x.key) ? whyCome(c, x) : null;
        return why ? [{ c, why, at: rank(why, d) }] : [];
      });
      would.sort((q, w) => q.at - w.at);
      for (const { c, why } of would.slice(0, lacks(x))) {
        const { a } = c;
        const until = now + BAND.good;
        v.names.push({ offer: { key: x.key, n: numberOf(a), name: a.name, lv: c.cl, pers: a.personality, why, ...this.about(a, why, x.mob) }, a, until });
        const was = this.named.get(a.id);
        this.named.set(a.id, { ref: v.ref, from: was && now < was.until + NAMED_REST ? was.from : now, until });
        // (what they would have done instead is known from here on, though it was not what they are named for)
        this.drawn.set(a, c.drawn ?? this.bodies.drawn(a));
        this.bodies.stay(a, until);
      }
    }
  }

  /** Of those named to them only `keep` still are; the others go on with their day. */
  private drop(v: Guest, now: number, keep: (n: Named) => boolean = () => false): void {
    const kept = v.names.filter(keep);
    for (const { a, until } of v.names) {
      const n = this.named.get(a.id);
      if (now >= until || n?.ref !== v.ref || kept.some((k) => k.a === a)) continue;
      n.until = now;
      this.bodies.stay(a, now);
    }
    v.names = kept;
  }

  // ------------------------------------------------------------------ the acting player's ops
  /** §2.7: once in 3 s; a second only for the same outing, before it is done. */
  ask(key: string, n: number): AskWord {
    const { g } = this;
    const p = g.actor;
    const v = this.guests.get(p.ref);
    if (!v || !(key === 'tally' || (key.startsWith('beast:') && Object.hasOwn(MONSTER, key.slice(6))))) return 'none';
    const { now } = g;
    if (now - v.asked < ASK_REST) return 'blocked';
    v.asked = now;
    let o = this.outs.get(p.ref);
    if (o && (o.done || o.key !== key)) return 'blocked';
    if (!this.room(o)) return 'full';
    const named = v.names.find((x) => x.offer.key === key && x.offer.n === n);
    if (!named || now >= named.until) return 'gone';
    const ground = this.grounds(o, now).find((x) => x.key === key);
    if (!ground) return 'none';
    const { a, offer } = named;
    const ch = charOf(g, p);
    // (as they are now: they may have logged off, or gone with somebody else)
    if (this.has(a) || g.sim.byId(a.id) !== a || !mayCome(this.candidate(a, ch, p.ref, dist(a.x, a.y, ch.x, ch.y), now), ground, levelForXp(ch.xp.combat))) {
      this.drop(v, now, (x) => x.a !== a);
      this.tell(v, now);
      return 'gone';
    }
    this.bodies.join(a);
    if (!o) this.outs.set(p.ref, (o = this.begin(p, ground, now)));
    const m = this.mate(a, o, now);
    o.mates.push(m);
    this.mates.set(a.id, m);
    this.named.delete(a.id);
    this.count.asked++;
    this.say(o, m, `joined_${offer.why}`, 1, offer.of ? { of: offer.of } : {});
    // (whoever was named for something else, or has no place any more, is free again)
    const more = this.room(o);
    this.drop(v, now, (x) => more && x.a !== a && x.offer.key === key);
    this.tell(v, now);
    // (who sees them go may say so: chatter.ts)
    const near = g.sim.chatter?.onlooker(a.x, a.y, a);
    if (near) g.sim.chatter.saw('company.gone', near, undefined, { who: a.name, p: ch.name }, 6, 90);
    // (gone out with somebody: what a quest calls joining a party)
    g.act('party', 'join');
    return 'ok';
  }

  part(): AskWord {
    const o = this.outs.get(this.g.actor.ref);
    if (!o) return 'none';
    this.end(o, o.done ? 'done' : 'parted');
    return 'ok';
  }

  seen(id: number): AskWord {
    const { ref } = this.g.actor;
    if (this.ends.get(ref)?.card.id !== id) return 'none';
    this.ends.delete(ref);
    const v = this.guests.get(ref);
    if (v) this.tell(v, this.g.now);
    return 'ok';
  }

  // ------------------------------------------------------------------ an outing's life
  private begin(p: Actor, x: Ground, now: number): Outing {
    const ch = charOf(this.g, p);
    return {
      // (`least`: as tally.ts `tallyKill` counts them)
      ref: p.ref, key: x.key, mob: x.mob, least: x.key === 'tally' ? x.lv - 5 : 0, t0: now, mates: [], past: [], trail: newTrail(), done: 0, won: false, beast: now,
      blow: -Infinity, foe: null, still: now, x: ch.x, y: ch.y, speed: p.rt.speed, kills: 0, xp: 0, gold: 0, gear: 0, at: now, remark: 0,
    };
  }

  private mate(a: AgentState, o: Outing, now: number): Mate {
    return {
      a, o, coming: true, with: 0, struck: false, saw: false, fell: false, blow: -Infinity, foe: null, scanAt: now, thinkAt: now, apart: 0, warned: false, sat: false,
      backTill: 0, backRest: 0, low: 0, spent: false, held: 0, kills: 0, gold: 0, now: STAND, n: -1,
      walk: { do: 'walk', path: [], pace: PACE }, to: { do: 'to', at: [0, 0], pace: PACE }, strike: { do: 'strike', m: null as unknown as Monster },
      straight: (to) => this.bodies.straight(a, to),
    };
  }

  private run(o: Outing, now: number): void {
    const p = actorOf(this.g, o.ref);
    if (!p) return this.end(o, 'left');
    const ch = charOf(this.g, p);
    this.tread(o.trail, ch.x, ch.y);
    if (now < o.at) return;
    o.at = now + 1;
    this.second(o, p, ch, now);
  }

  /** Where the player is, on their trail. A stride of more than a tile is filled in if it can be walked; if not, the trail begins anew. */
  private tread(t: Trail, x: number, y: number): void {
    if (t.n) {
      const last = (t.n - 1) % BAND.trail;
      const ax = t.x[last];
      const ay = t.y[last];
      const dx = Math.floor(x) - ax;
      const dy = Math.floor(y) - ay;
      const far = Math.max(Math.abs(dx), Math.abs(dy));
      if (far > 1 && dx * dx + dy * dy <= BAND.jump * BAND.jump) {
        let px = ax;
        let py = ay;
        for (let s = 1; s <= far; s++) {
          const nx = Math.floor(ax + (dx * s) / far + 0.5);
          const ny = Math.floor(ay + (dy * s) / far + 0.5);
          // (a diagonal of the trail is walked by the tile beside it: bandtrail.ts `step`)
          if (!this.open(nx, ny) || (nx !== px && ny !== py && !this.open(nx, py))) {
            t.n = 0;
            break;
          }
          mark(t, (px = nx), (py = ny));
        }
      }
    }
    mark(t, x, y);
  }

  private second(o: Outing, p: Actor, ch: PlayerState, now: number): void {
    if (!o.mates.length) return this.end(o, 'alone');
    const { rt } = p;
    o.speed = rt.speed;
    if (o.key === 'tally' && !o.done) {
      const run = ch.town?.tally?.run;
      if (run?.mob !== o.mob) o.done = now; // (off the wardens' slate: nothing more to do)
      else if (run.n >= TALLY_KILLS) this.reach(o, now);
    }
    if (o.done && now - o.done >= BAND.after) return this.end(o, 'done');
    if (now - o.t0 >= BAND.long) return this.end(o, 'long');
    if (o.key !== 'tally' && !o.done && now - o.beast >= BAND.idleBeast) return this.end(o, 'idle');
    for (const m of o.mates)
      // (nobody near: no order is asked for them, and they stand)
      if (!this.bodies.live(m.a)) {
        m.now = STAND;
        m.foe = null;
      }
    // still: no input, nothing under way (a window or a card open is standing), no fight
    const act = rt.action?.type;
    const busy = rt.moving || !!rt.keys.x || !!rt.keys.y || rt.path.length > 0 || (!!act && act !== 'station' && act !== 'resident') || dist(o.x, o.y, ch.x, ch.y) > 0.1;
    o.x = ch.x;
    o.y = ch.y;
    if (busy || now - Math.max(o.blow, rt.lastHurt) < FOUGHT || o.mates.some((m) => this.fighting(m, now))) o.still = now;
    if (now - o.still >= BAND.bored) return this.end(o, 'bored');
    for (const m of o.mates.slice()) this.minded(o, m, dist(m.a.x, m.a.y, ch.x, ch.y), now);
    if (!o.mates.length) this.end(o, 'alone');
  }

  /** One mate's second, `d` tiles from the player: apart (then they wait, warn, part), with them, sitting. */
  private minded(o: Outing, m: Mate, d: number, now: number): void {
    // (§2.4, 5: they cannot go on: struck while they hang back and badly hurt, or no better after all that time)
    if (m.low && (now - m.low >= LOW_S || (this.health(m.a) < HURT && m.blow > m.low && now - m.blow < FIGHTING))) {
      this.say(o, m, 'home', 0);
      this.release(m);
      this.bodies.free(m.a);
      return;
    }
    if (d > FAR) {
      m.apart ||= now;
      m.sat = false;
      if (now - m.apart >= BAND.apart) {
        this.say(o, m, 'parts', 1);
        this.release(m);
        this.bodies.free(m.a);
      } else if (now - m.apart >= WARN && !m.warned) {
        m.warned = true;
        this.say(o, m, 'warns', 0);
      }
      return;
    }
    m.apart = 0;
    m.warned = false;
    if (!m.coming) m.with++;
    const sits = !m.coming && d <= NEAR && now - o.still >= BAND.still;
    if (sits && !m.sat) this.say(o, m, 'sits', 0, {}, true);
    m.sat = sits;
  }

  /** It is done: at twelve, or the named beast is down. */
  private reach(o: Outing, now: number): void {
    o.done = now;
    o.won = true;
    for (const m of o.mates) m.saw = true;
    const p = actorOf(this.g, o.ref);
    const ch = p && charOf(this.g, p);
    const m = ch && o.mates.find((x) => dist(x.a.x, x.a.y, ch.x, ch.y) <= FAR);
    if (m) this.say(o, m, o.key === 'tally' ? 'twelve' : 'down', 1);
  }

  /** Out of the company from this moment (`has`), kept for its card. */
  private release(m: Mate): void {
    const { o } = m;
    if (this.mates.get(m.a.id) === m) this.mates.delete(m.a.id);
    const i = o.mates.indexOf(m);
    if (i >= 0) o.mates.splice(i, 1);
    if (!o.past.includes(m)) o.past.push(m);
    m.foe = null;
    m.now = STAND;
  }

  /** The outing is over, once: they part, it is remembered, the card is written. Nothing that fails in it keeps anybody. */
  private end(o: Outing, how: How): void {
    if (this.outs.get(o.ref) !== o) return;
    this.outs.delete(o.ref);
    const { now } = this.g;
    this.count.ended[how] = (this.count.ended[how] ?? 0) + 1;
    this.count.minutes += (now - o.t0) / 60;
    const p = actorOf(this.g, o.ref);
    const left = o.mates.slice();
    for (const m of left) this.release(m);
    const safe = (fn: () => void) => {
      try {
        fn();
      } catch (e) {
        this.report(e);
      }
    };
    left.forEach((m, i) => {
      if (p && how !== 'left' && how !== 'error') safe(() => this.say(o, m, how === 'bored' ? 'bored' : 'parts', 0.5 + 2 * i));
      safe(() => this.bodies.free(m.a));
    });
    if (!p) return;
    const back = o.kills > 0 ? left.find((m) => m.with > 0 && !m.fell) : undefined;
    const beast = MONSTER[o.mob];
    if (back && beast) safe(() => this.g.sim.chatter?.saw(beast.regional ? 'company.beast' : 'company.back', back.a, undefined, { p: charOf(this.g, p).name, mobs: beast.regional?.title ?? plural(beast.name) }, 40, 600));
    // (nobody ever got there and nothing fell: no outing to speak of)
    if (o.kills || o.past.some((m) => m.with > 0))
      safe(() => {
        const card = this.as(p, () => this.cardOf(o, now));
        if (card) this.ends.set(o.ref, { card, until: now + CARD });
      });
    const v = this.guests.get(o.ref);
    if (v) safe(() => this.tell(v, now));
  }

  /** The acting player's: what each will remember is written as their line of it is made. */
  private cardOf(o: Outing, now: number): EndCard {
    const { g } = this;
    const mates = o.past.map((m): EndMate => {
      const { a } = m;
      const kept = (m.with >= KEPT || m.struck) && g.sim.byId(a.id) === a;
      const bond = affinity(a, o.ref);
      const { label, next, more } = kept ? remember(g, a, o.key, o.mob, now, o.won && m.saw) : { label: opinionLabel(bond), next: nextStep(bond)?.name ?? null, more: nextStep(bond)?.more ?? 0 };
      return { name: a.name, kills: m.kills, gold: Math.round(m.gold), bond: label, next, more, fell: m.fell ? 1 : 0, kept: kept ? 1 : 0 };
    });
    return { id: ++this.cards, key: o.key, mob: o.mob, secs: Math.round(now - o.t0), kills: o.kills, xp: Math.round(o.xp), gold: Math.round(o.gold), gear: o.gear, mates };
  }

  /** `m` says it to their player alone. `free`: a remark nobody needs, one in REMARK s for the whole company. */
  private say(o: Outing, m: Mate, moment: BandMoment, delay: number, slots: Record<string, string> = {}, free = false): void {
    const { now } = this.g;
    const p = actorOf(this.g, o.ref);
    if (!p || (free && now < o.remark)) return;
    if (free) o.remark = now + REMARK;
    const def = MONSTER[o.mob];
    const beast = def.regional?.title ?? def.name;
    this.as(p, () => {
      const text = bandLine(this.r, moment, m.a.personality, { p: this.g.p.name, mobs: o.key === 'tally' ? plural(def.name) : beast, beast, ...slots });
      this.g.sim.queueLine(m.a.name, text, delay, 'whisper');
    });
  }

  // ------------------------------------------------------------------ what each does (§2.3, §2.4)
  has(a: AgentState): boolean {
    return this.mates.has(a.id);
  }

  together(a: Ref, b: Ref): boolean {
    const o = this.outs.get(a) ?? this.mates.get(a)?.o;
    return !!o && (o.ref === b || this.mates.get(b)?.o === o);
  }

  order(a: AgentState): Order {
    const m = this.mates.get(a.id);
    if (!m) return STAND;
    const { now } = this.g;
    if (now >= m.thinkAt || m.foe?.dead)
      try {
        m.thinkAt = now + THINK;
        m.now = this.think(m, now);
      } catch (e) {
        this.fail(m.o, e);
        return STAND;
      }
    return m.now;
  }

  private fighting(m: Mate, now: number): boolean {
    return m.now.do === 'strike' || now - m.blow < FIGHTING;
  }

  private think(m: Mate, now: number): Order {
    const { a, o } = m;
    const p = actorOf(this.g, o.ref);
    if (!p) return STAND;
    const ch = charOf(this.g, p);
    const d = dist(a.x, a.y, ch.x, ch.y);
    if (d <= NEAR) m.coming = false;
    this.rests(m, now);
    if (now >= m.scanAt || m.foe?.dead) {
      m.scanAt = now + SCAN;
      m.foe = this.choose(m, p, ch, now);
    }
    const back = this.hurt(m, now);
    if (back) return back;
    if (m.foe) {
      m.strike.m = m.foe;
      return m.strike;
    }
    // (too far: they wait where they are; one who has yet to come goes on)
    if (d > FAR && !m.coming) return STAND;
    const most = Math.max(PACE, HASTE * o.speed);
    if (m.coming) return this.go(m, ch.x, ch.y, most);
    if (m.sat) return SIT;
    const t = o.trail;
    if (!t.n) return STAND;
    const s = this.behind(t);
    const [x, y] = m.low ? [t.x[s], t.y[s]] : placeOf(t, o.mates.indexOf(m) ? 1 : 0, this.open);
    const off = dist(a.x, a.y, x + 0.5, y + 0.5);
    // (a trail that has just begun: their place is where the player stands)
    if (off < 0.75 || (d < 2.2 && x === Math.floor(ch.x) && y === Math.floor(ch.y))) return STAND;
    const pace = Math.min(most, PACE + (Math.max(0, off - 1) / (LAG - 1)) * (most - PACE));
    if (m.n !== t.n || !m.walk.path.length || m.now !== m.walk) {
      const path = wayTo(t, [Math.floor(a.x), Math.floor(a.y)], [x, y], m.straight);
      if (!path) return this.go(m, x, y, pace);
      if (!path.length) return STAND;
      m.walk.path = path;
      m.n = t.n;
    }
    m.walk.pace = pace;
    return m.walk;
  }

  private go(m: Mate, x: number, y: number, pace: number): Order {
    m.to.at[0] = Math.floor(x);
    m.to.at[1] = Math.floor(y);
    m.to.pace = pace;
    return m.to;
  }

  private health(a: AgentState): number {
    return a.hp / this.g.sim.runtimeOf(a).stats.maxHp;
  }

  /** The tile of the trail BACK behind its newest, or its oldest. */
  private behind(t: Trail): number {
    return Math.max(0, t.n - BAND.trail, t.n - 1 - BACK) % BAND.trail;
  }

  /** §2.4, 5: with nothing left to eat they hang back in time, and are heard to say so once; until they are sound, or find food. */
  private rests(m: Mate, now: number): void {
    const { a, o } = m;
    const part = this.health(a);
    if (part >= SOUND || (part >= LOW && !m.low) || hasFood(a)) return void (m.low = 0);
    if (m.low) return;
    m.low = now;
    m.scanAt = now;
    m.n = -1; // (their place is another one)
    if (!m.spent) this.say(o, m, 'spent', 0);
    m.spent = true;
  }

  /** §2.4, 5: under 35% of their health they eat; under 20% they step back along the trail first. Null: they are well enough. */
  private hurt(m: Mate, now: number): Order | null {
    if (m.low) return null;
    const { a, o } = m;
    const part = this.health(a);
    if (now < m.backTill) {
      if (m.walk.path.length) return m.walk;
      return part < HURT && hasFood(a) ? EAT : STAND;
    }
    if (part >= HURT) return null;
    const food = hasFood(a);
    if (food && part >= BADLY) return EAT;
    if (now >= m.backRest && (m.foe || now - m.blow < FIGHTING)) {
      const t = o.trail;
      const s = this.behind(t);
      const path = t.n ? wayTo(t, [Math.floor(a.x), Math.floor(a.y)], [t.x[s], t.y[s]], m.straight) : null;
      if (path?.length) {
        m.backTill = now + BACK_S;
        m.backRest = now + BACK_REST;
        m.walk.path = path;
        m.walk.pace = Math.max(PACE, HASTE * o.speed);
        m.n = -1;
        this.say(o, m, 'hurt', 0, {}, true);
        return m.walk;
      }
    }
    return food ? EAT : null;
  }

  /** Whom they strike: bandfoe.ts says; one who has a beast of their own keeps to it. */
  private choose(m: Mate, p: Actor, ch: PlayerState, now: number): Monster | null {
    const { a, o } = m;
    const { foes } = this;
    const other = o.mates.find((x) => x !== m) ?? null;
    const apart = dist(a.x, a.y, ch.x, ch.y) > FAR;
    foes.length = 0;
    for (const f of this.g.monsters) {
      // (most of a realm's beasts are far off: the cheap test first)
      if (f.dead || Math.abs(f.x - a.x) > SIGHT || Math.abs(f.y - a.y) > SIGHT) continue;
      const d = dist(a.x, a.y, f.x, f.y);
      if (d > SIGHT) continue;
      const from = dist(ch.x, ch.y, f.x, f.y);
      // (the player has walked on: what is at their heels, no more)
      if (!apart && from > SIGHT && !(d < 3 && f.target === a.id)) continue;
      const byPlayer = f.contrib.has(o.ref);
      // another player's, or an adventurer's who is not with us
      let byOther = !byPlayer && f.target !== null && f.target !== o.ref && f.target !== a.id && f.target !== other?.a.id;
      if (!byOther) for (const r of f.contrib.keys()) if (r !== o.ref && isPlayerRef(r) && actorOf(this.g, r)) byOther = true;
      const kind = f.def.id === o.mob && !o.done && f.level >= o.least && (o.key !== 'tally' || from <= BAND.reach);
      foes.push({ m: f, d, at: f.target, byPlayer, byOther, kind, taken: other?.foe === f });
    }
    if (!foes.length) return null;
    const act = p.rt.action;
    const theirs = act?.type === 'attack' && !act.monster.dead ? act.monster : o.foe && !o.foe.dead && now - o.blow < FOUGHT ? o.foe : null;
    const me = { id: a.id, cl: levelForXp(a.xp.combat), other: other?.a.id, low: m.low > 0 };
    const you = { ref: o.ref, hp: ch.hp / p.rt.stats.maxHp, fought: now - Math.max(o.blow, p.rt.lastHurt), foe: theirs };
    const first = pickFoe(me, you, foes, o.key);
    const keeps = first && m.foe && m.foe !== first && m.foe !== theirs && you.hp >= 0.5 && pickFoe(me, you, foes.filter((f) => f.m === m.foe), o.key);
    foes.length = 0;
    return keeps || first;
  }

  /** Their log-off waits for the fight, HOLD s at most. */
  hold(a: AgentState): boolean {
    const m = this.mates.get(a.id);
    const { now } = this.g;
    if (!m || !this.fighting(m, now)) return false;
    m.held ||= now;
    return now - m.held < HOLD;
  }

  // ------------------------------------------------------------------ blows and pay (§2.5)
  blow(ref: Ref, m?: Monster): void {
    const mate = this.mates.get(ref);
    const o = mate?.o ?? this.outs.get(ref);
    if (!o) return;
    const { now } = this.g;
    if (mate) mate.blow = now;
    else if (m) {
      o.blow = now;
      o.foe = m;
    }
    if (!m) return;
    if (o.key !== 'tally' && m.def.id === o.mob) {
      o.beast = now;
      if (mate) mate.struck = true;
    }
    if (m.hp <= 0) this.downed.set(m, { by: ref });
  }

  side(ref: Ref): Ref | undefined {
    return this.mates.get(ref)?.o.ref ?? (this.outs.has(ref) ? ref : undefined);
  }

  /**
   * §2.5: a company is one player at a beast (shares.ts `sidesPaid`): each has their weight of the table times its share. What the
   * table gives a company over that share is cut as far as it must be when others are paid for the beast too, so that it never
   * pays more in all than the best of those companies would have had of it alone (or PAY_GROUP_BONUS, as separate players have).
   */
  pay(m: Monster, killer: Ref): ReadonlyMap<Ref, number> | null {
    let out: Map<Ref, number> | null = null;
    const { now } = this.g;
    for (const o of this.outs.values()) {
      if (!m.contrib.has(o.ref) && !o.mates.some((x) => m.contrib.has(x.a.id))) continue;
      const p = actorOf(this.g, o.ref);
      const ch = p && charOf(this.g, p);
      const you = !!ch && isActive(m.contrib.has(o.ref), now, o.blow, dist(ch.x, ch.y, m.x, m.y), ch.hp);
      const active = o.mates.filter((x) => isActive(m.contrib.has(x.a.id), now, x.blow, dist(x.a.x, x.a.y, m.x, m.y), x.a.hp));
      const n = active.length + (you ? 1 : 0);
      // (nobody of them was there as it fell: each is paid as anybody is)
      if (!n) continue;
      const dealt = (r: Ref) => m.contrib.get(r) ?? 0;
      const all = active.reduce((sum, x) => sum + dealt(x.a.id), you ? dealt(o.ref) : 0);
      const of = (r: Ref, lv: number) => {
        const part = all > 0 ? dealt(r) / all : undefined;
        return wholeFor({ regional: !!m.def.regional, level: m.level }, lv, n > 1 ? part : 1) ? 1 : weightOf(n, part);
      };
      out ??= new Map();
      out.set(o.ref, you ? of(o.ref, levelForXp(ch.xp.combat)) : 0);
      for (const x of o.mates) out.set(x.a.id, active.includes(x) ? of(x.a.id, levelForXp(x.a.xp.combat)) : 0);
    }
    if (out) {
      this.share(m, killer, out);
      this.downed.set(m, { by: this.downed.get(m)?.by, paid: out });
    }
    return out;
  }

  /** From the table's weights in `out` to what each is paid. */
  private share(m: Monster, killer: Ref, out: Map<Ref, number>): void {
    const side = (r: Ref) => (out.has(r) && this.side(r)) || r;
    const shares = new Map(sidesPaid(this.g, m, killer, side).map((p) => [p.a.ref, p.w]));
    // what the table comes to for each company, and over its share for all of them
    const sums = new Map<Ref, number>();
    for (const [r, w] of out) sums.set(side(r), (sums.get(side(r)) ?? 0) + w);
    let base = 0;
    let over = 0;
    // (who is paid nothing counts for nothing: a stranger's scratch takes no more from a company than from a lone player)
    let most = PAY_GROUP_BONUS;
    for (const [r, s] of shares) {
      const sum = sums.get(r) ?? 1;
      base += s;
      over += s * Math.max(0, sum - 1);
      most = Math.max(most, sum);
    }
    const keep = over > 0 ? Math.min(1, Math.max(0, most - base) / over) : 1;
    for (const [r, w] of out) {
      const sum = sums.get(side(r))!;
      out.set(r, w * (shares.get(side(r)) ?? 0) * (sum > 1 ? (1 + (sum - 1) * keep) / sum : 1));
    }
  }

  /** The mates of every company on it, and one for their players: shares.ts grows it for each past the first. */
  strikers(m: Monster): number {
    let mates = 0;
    let players = 0;
    for (const o of this.outs.values()) {
      if (m.contrib.has(o.ref)) players = 1;
      for (const x of o.mates) if (m.contrib.has(x.a.id)) mates++;
    }
    return mates + players;
  }

  killed(m: Monster): void {
    const { now } = this.g;
    const { by, paid } = this.downed.get(m) ?? {};
    this.downed.delete(m);
    for (const o of this.outs.values()) {
      if (o.foe === m) o.foe = null;
      const ours = !!paid && ((paid.get(o.ref) ?? 0) > 0 || o.mates.some((x) => paid.get(x.a.id)));
      if (ours) {
        o.kills++;
        const x = o.mates.find((q) => q.a.id === by);
        if (x) x.kills++;
      }
      if (o.done) continue;
      if (o.key !== 'tally') {
        if (m.def.id !== o.mob) continue;
        // (somebody else's: it is over all the same)
        if (ours) this.reach(o, now);
        else o.done = now;
      } else if (ours) {
        const p = actorOf(this.g, o.ref);
        const run = p && charOf(this.g, p).town?.tally?.run;
        if (run?.mob === o.mob && run.n >= TALLY_KILLS) this.reach(o, now);
      }
    }
  }

  earned(ref: Ref, xp: number, gold: number, gear: number, item?: string): void {
    const m = this.mates.get(ref);
    if (m) {
      m.gold += gold;
      if (item) this.say(m.o, m, 'rare', 2, { item }, true);
      return;
    }
    const o = this.outs.get(ref);
    if (!o) return;
    o.xp += xp;
    o.gold += gold;
    o.gear += gear;
  }

  // ------------------------------------------------------------------ who falls, who leaves
  /**
   * A mate is out of it, home already; the last one: the outing ends as the company next ticks, so the kill under way still
   * counts. The player woke elsewhere: no trail leads there from here, and the mates wait (§2.3).
   */
  fell(ref: Ref): void {
    const m = this.mates.get(ref);
    if (m) {
      m.fell = true;
      this.release(m);
      m.o.at = 0;
      this.say(m.o, m, 'fell', 3);
      return;
    }
    const o = this.outs.get(ref);
    if (o) o.trail.n = 0;
  }

  gone(ref: Ref): void {
    const m = this.mates.get(ref);
    if (m) {
      this.release(m);
      m.o.at = 0;
      return;
    }
    if (!isPlayerRef(ref)) return;
    const o = this.outs.get(ref);
    if (o) this.end(o, 'left');
    const v = this.guests.get(ref);
    if (!v) return;
    this.drop(v, this.g.now);
    this.guests.delete(ref);
  }

  // ------------------------------------------------------------------ the next day (§2.6)
  private greeting(v: Guest, p: Actor, now: number): void {
    const { g, here } = this;
    const ch = charOf(g, p);
    const t = residentsTown(g);
    if (!t || !insideTown(townOf(t.plan.hub)!, Math.floor(ch.x) - t.x, Math.floor(ch.y) - t.y)) {
      v.town = 0;
      v.greeted = false;
      return;
    }
    v.town ||= now;
    if (v.greeted || now - v.town < TOWN_S || !ch.company?.some((r) => !r[5])) return;
    here.length = 0;
    g.sim.grid.near(ch.x, ch.y, GREET_R, here);
    const near = here.filter((a) => a.online && this.bodies.live(a) && !this.has(a));
    here.length = 0;
    const told = () => ch.company!.reduce((n, r) => n + r[5], 0);
    const was = told();
    if (near.length) this.as(p, () => greet(g, near, now));
    v.greeted = told() > was;
  }

  // ------------------------------------------------------------------ what their page is told
  view(ref: Ref): BandMirror {
    return this.guests.get(ref)?.view ?? NOTHING;
  }

  private tell(v: Guest, now: number): void {
    const o = this.outs.get(v.ref);
    const end = this.ends.get(v.ref);
    const offers = v.near ? v.names.filter((n) => now < n.until && n.a.online && !this.has(n.a)).map((n) => n.offer) : [];
    const p = o && actorOf(this.g, v.ref);
    const ch = p && charOf(this.g, p);
    if (!ch && !offers.length && !end) return void (v.view = NOTHING);
    v.view = {
      run: o && ch ? { key: o.key, mob: o.mob, done: o.done ? 1 : 0, mates: o.mates.map((m) => this.row(m, ch, now)) } : null,
      offers,
      end: end && now < end.until ? end.card : null,
    };
  }

  private row(m: Mate, ch: PlayerState, now: number): MateRow {
    const { a } = m;
    const hp = (100 * a.hp) / this.g.sim.runtimeOf(a).stats.maxHp;
    let doing: MateDoing = m.sat ? 'sitting' : 'with';
    if (this.fighting(m, now)) doing = 'fighting';
    else if (m.coming) doing = 'coming';
    else if (m.apart) doing = 'waiting';
    else if (m.low) doing = 'resting';
    return { n: numberOf(a), name: a.name, lv: levelForXp(a.xp.combat), hp: Math.max(0, Math.min(100, Math.round(hp))), far: Math.round(dist(a.x, a.y, ch.x, ch.y)), doing };
  }
}

/** The number in 'a<n>'. */
const numberOf = (a: AgentState): number => Number(a.id.slice(1));

function hasFood(a: AgentState): boolean {
  for (const k in a.bag) if (a.bag[k] > 0 && MAT[k]?.heal) return true;
  return false;
}
