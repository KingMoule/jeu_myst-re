/**
 * The chat director (N6, docs/design/population2.md §8): decides which adventurer lines are said and when.
 * It never writes a fact: every line it lets through, and every thread it starts, comes from a real sim event that the
 * caller hands it (a trade that filled, a bid on the book, a friend who logged in, the player speaking to their party).
 *
 * Budgets replace the old realm-wide 5 s gap:
 *  - per adventurer: at least `AGENT_GAP` s between ambient lines (replies inside a thread are exempt);
 *  - per area (a cell of `AREA` tiles, what one player standing there hears): a gap that shrinks with the priority,
 *    so over budget the more important line wins (addressed > party > thread reply > rare > need/trade > ambient);
 *  - trade channel: at most one line per `TRADE_GAP` s realm-wide;
 *  - threads: 2-4 turns between two adventurers, one per area per `THREAD_GAP` s, with their own repetition guard.
 *  - talk about the player (chat7): when the player does something notable in sight of adventurers, one nearby comments
 *    and sometimes a second answers; one such thread per area per `PLAYER_GAP` s, each speaker quiet for `PLAYER_QUIET` s.
 *  - deeds (chat8): a big sale on the post or a rare/epic off the bench; the doer brags or a nearby onlooker comments,
 *    sometimes answered; one per area per `DEED_GAP` s. Party deeds (an elite falls, a level-up, a won roll) go on the
 *    player's party channel; one per party per `PARTY_DEED_GAP` s.
 *  - purchases (chat9): a buyer speaks about what they really just bought (a fill on the post, a bargain, a gear
 *    listing); one per area per `BUY_GAP` s, each buyer at most once per `BUY_AGENT_GAP` s. These draw from the host's
 *    `side` rng and only READ the shared budgets, so they never move the sim's rng or what adventurers do.
 *    A bargain that was really said is sometimes answered by the seller of that fill, if near (Chat 8): same rng, shared
 *    budgets only READ, each seller at most once per `ANSWER_GAP` s. Where the seller does not, an onlooker may (`follow`:
 *    chatter.ts), as after any other purchase, a need-gather line and a find on a beast.
 *  - the player's quests (Q11): one line when a quest is taken or claimed, per area per `QUEST_GAP` s; like the purchases,
 *    they draw from `side` and only READ the shared budgets.
 * Dropped lines are counted (`dropped`). Runtime only: nothing here is saved. DOM-free.
 */
import { BUY_TALK, DEED_TALK, NEED_GATHER_TALK, PARTY_DEEDS, PLAYER_TALK, SELLER_ANSWER, THREADS, type AnswerTone, type BuyCause, type DeedCause, type PartyDeedCause, type PlayerCause, type PlayerTone, type ThreadCause } from '../data/chatbank';
import { BEAST_LINES } from '../data/beastlore';
import type { AgentState } from './state';

export const AGENT_GAP = 45;
export const AREA = 32;
export const TRADE_GAP = 20;
export const THREAD_GAP = 40;
/** Turns of a thread are this many seconds apart (range). */
export const TURN_DELAY: [number, number] = [3, 7];
/** Silence an area needs between two threads about the player (chat7). */
export const PLAYER_GAP = 25;
/** A speaker who talked this recently does not open or answer a thread about the player. */
export const PLAYER_QUIET = 12;
/** How far (tiles) an adventurer can stand from the player and still see what they did. */
export const PLAYER_SIGHT = 14;
/** Chance that a second onlooker answers the first. */
export const PLAYER_ANSWER = 0.45;
/** chat8: silence an area needs between two talks about an adventurer's deed (a sale, a craft). */
export const DEED_GAP = 30;
/** chat8: chance that the second speaker of a deed talk answers. */
export const DEED_ANSWER = 0.5;
/** chat8: chance that an onlooker (rather than the doer) opens a deed talk, when one is near and free. */
export const DEED_ONLOOKER = 0.45;
/** chat8: silence the player's party channel needs between two comments on party deeds. */
export const PARTY_DEED_GAP = 20;
/** How many recent thread openers (realm-wide) are kept out of the draw. */
export const THREAD_RECENT = 8;
/** chat9: silence an area needs between two purchase lines. */
export const BUY_GAP = 45;
/** chat9: one purchase line per buyer per this many seconds. */
export const BUY_AGENT_GAP = 240;
/** Chat 8: chance that the seller of a bargain answers the buyer's line. */
export const SELLER_ANSWERS = 0.4;
/** Chat 8: how far (tiles) the seller may stand from the buyer: whoever reads the one reads the other. */
export const ANSWER_NEAR = AREA / 2;
/** Chat 8: one such answer per seller per this many seconds. */
export const ANSWER_GAP = 240;
/** Needs follow-up: silence an area needs between two need-gather lines. */
export const NEED_GATHER_GAP = 45;
/** Monster lore: silence an area needs between two lines on a find on a beast. */
export const BEAST_FIND_GAP = 45;
/** chat9: a fill at or below this share of the buyer's belief is a bargain. */
export const BUY_BARGAIN = 0.8;

/** Quests Q11: silence an area needs between two remarks on the player's quests. */
export const QUEST_GAP = 60;

/** Quests Q7: realm-wide silence between two bounty-claim lines. */
export const CLAIM_GAP = 60;

export const enum Prio {
  Ambient = 0,
  Need = 1,
  Rare = 2,
  Reply = 3,
  Party = 4,
  Addressed = 5,
}
/** Silence an area needs before a line of each priority (seconds). */
export const AREA_GAP = [4, 3, 1.5, 1.5, 0.5, 0];

/**
 * Threads that fit a trade that already filled (the others end without a sale, so they would invent a fact).
 * Indices into THREADS.trade.threads.
 */
export const TRADE_DONE = [0, 1, 3, 5];

/** The draws a chat line needs (an RNG fits). */
export interface ChatRng {
  pick<T>(a: T[]): T;
  range(a: number, b: number): number;
  chance(p: number): boolean;
}

/**
 * One exchange under way, shared by its queued turns: checked as each falls due (Sim.sayQueued). `at`: said face to
 * face, where it began. `over`: a turn went unsaid, so the rest is dropped. `after`: the delays its turns were queued with;
 * `booked`: the places the pace still holds for them.
 */
export interface Exchange {
  at?: { x: number; y: number };
  over?: boolean;
  after?: number[];
  booked?: number;
}

/** A realm's pace, as a player sees it: lines of adventurers in any minute at most, some of them kept for answers to a player. */
export const PACE_MOST = 14;
export const PACE_KEPT = 2;
/** After a player's words (or the game's to them): this long with at most one line every `HUSH_GAP` s, answers apart. */
export const HUSH = 40;
export const HUSH_GAP = 6;

/**
 * Which adventurer lines a realm's players hear. A line refused is not said later: it is not said. An exchange is begun
 * only when there is room for all of it, so that none is left without its answer.
 */
export class ChatPace {
  /** Lines refused (diag). */
  dropped = 0;
  private said: number[] = [];
  private last = -1e9;
  private hushedUntil = -1e9;

  hush(now: number) {
    this.hushedUntil = now + HUSH;
  }

  hushed(now: number): boolean {
    return now < this.hushedUntil;
  }

  /** Is there room for so many lines that answer nobody? */
  room(now: number, lines: number): boolean {
    for (let i = this.said.length - 1; i >= 0; i--) if (now - this.said[i] >= 60) this.said.splice(i, 1);
    return this.said.length + lines <= PACE_MOST - PACE_KEPT;
  }

  allow(now: number, answer: boolean, x?: Exchange): boolean {
    const booked = !!x?.booked;
    const lines = x?.after?.length ?? 1;
    const full = !booked && !this.room(now, lines - (answer ? PACE_KEPT : 0));
    if (full || (!answer && this.hushed(now) && now - this.last < HUSH_GAP)) {
      this.dropped++;
      return false;
    }
    if (booked) x!.booked!--;
    else {
      this.said.push(now);
      // (the other turns' places, each counted until that turn is a minute old)
      for (let i = 1; i < lines; i++) this.said.push(now + x!.after![i] - x!.after![0]);
      if (x) x.booked = lines - 1;
    }
    this.last = now;
    return true;
  }
}

export interface ChatHost {
  readonly now: number;
  readonly quiet: boolean;
  pick<T>(a: T[]): T;
  range(a: number, b: number): number;
  chance(p: number): boolean;
  /** Queue a line said by `from` after `delay` seconds (on the party channel in `partyColor` when given). */
  queue(from: string, text: string, delay: number, partyColor?: string, turn?: Exchange): void;
  /** chat9: a separate rng for lines that must not move the sim's own draws (purchases); the host's methods otherwise. */
  readonly side?: ChatRng;
  /** R2-live: does a line speak of what this realm does not offer? A thread with one such turn is never begun (no answer is left hanging). */
  closed?(text: string): boolean;
  /**
   * chatter.ts: the words in place of the ones just drawn from `pool` (so the host's own draws stay what they were): one
   * that was not said within the hour (from `other`, when `pool` has none left).
   */
  words?(pool: readonly string[], other?: readonly string[]): string | null;
  /** chatter.ts: what `a` and `b` say in a thread, turn by turn (`a` first); null: they leave it unsaid. */
  talk?(cause: ThreadCause, a: AgentState, b: AgentState, vars: Record<string, string | number>): string[] | null;
  /** chatter.ts: `a` says a line of this kind in `after` s, as the first of `turn`: somebody near may answer it (none of `not`: an onlooker). */
  follow?(kind: 'bargain' | 'gear' | 'good' | 'find' | 'need', a: AgentState, after: number, turn: Exchange, vars: Record<string, string | number>, not?: readonly (string | undefined)[]): void;
}

const areaKey = (x: number, y: number) => Math.floor(x / AREA) * 4096 + Math.floor(y / AREA);

export class ChatDirector {
  /** Lines let through / dropped over budget (diag). */
  said = 0;
  dropped = 0;
  threads = 0;
  private areaLast = new Map<number, number>();
  private areaThread = new Map<number, number>();
  private tradeLast = -1e9;
  private recentThreads: string[] = [];
  private areaPlayer = new Map<number, number>();
  /** When an area last heard a word about the player's own deed (`playerWord`): read by `questSaid` only. */
  private areaWord = new Map<number, number>();
  /** Threads about the player that were said (diag). */
  playerThreads = 0;
  private areaDeed = new Map<number, number>();
  private partyDeedAt = new Map<number, number>();
  /** chat8: deed talks (sales, crafts) and party deed comments that were said (diag). */
  deedTalks = 0;
  partyDeeds = 0;

  private areaBuy = new Map<number, number>();
  private buyAt = new Map<string, number>();
  private answerAt = new Map<string, number>();
  /** chat9: purchase lines that were said, and the sellers' answers (diag). */
  buyLines = 0;
  sellerLines = 0;
  /** Needs follow-up: the Need each adventurer last spoke of (one line per Need), and the lines said (diag). */
  private gatherNeedOf = new Map<string, number>();
  private areaGather = new Map<number, number>();
  gatherLines = 0;
  /** Quests Q11: remarks on the player's quests, by area, and how many were said (diag). */
  private areaQuest = new Map<number, number>();
  questLines = 0;

  /** Monster lore: finds on beasts told, by area, and how many lines were said (diag). */
  private areaFind = new Map<number, number>();
  beastLines = 0;

  constructor(private h: ChatHost) {}

  /**
   * May `a` say a line of priority `prio` now? On yes the budgets are spent. `force` (rare, one-off events: a rift, a
   * legendary find, a newcomer) skips the per-adventurer gap. The trade channel has its own realm-wide gap.
   */
  allow(a: AgentState, prio: Prio, force = false, channel: 'world' | 'trade' = 'world'): boolean {
    const now = this.h.now;
    if (this.h.quiet) return false;
    if (channel === 'trade') {
      if (!force && (now - this.tradeLast < TRADE_GAP || now - a.lastChat < AGENT_GAP)) return this.drop();
      this.tradeLast = now;
      a.lastChat = now;
      this.said++;
      return true;
    }
    const k = areaKey(a.x, a.y);
    if (!force && prio < Prio.Reply && now - a.lastChat < AGENT_GAP) return this.drop();
    if (!force && now - (this.areaLast.get(k) ?? -1e9) < AREA_GAP[prio]) return this.drop();
    this.areaLast.set(k, now);
    a.lastChat = now;
    this.said++;
    return true;
  }

  /**
   * Quests Q7: an adventurer just claimed a notice's bounty (a real kill). The claim outranks ambient talk in its
   * area, but the claimer's own gap still holds, and at most one claim line per `CLAIM_GAP` s realm-wide.
   */
  claim(a: AgentState): boolean {
    if (this.h.quiet) return false;
    if (this.h.now - this.claimLast < CLAIM_GAP) return this.drop();
    if (!this.allow(a, Prio.Party)) return false;
    this.claimLast = this.h.now;
    return true;
  }
  private claimLast = -1e9;

  private drop() {
    this.dropped++;
    return false;
  }

  /**
   * Start a thread between `a` (opens) and `b` (answers) about a real event of kind `cause`. Turns alternate A, B, A;
   * `{p}` is the other speaker's name. Returns false (and says nothing) when over budget.
   */
  thread(cause: ThreadCause, a: AgentState, b: AgentState, vars: Record<string, string | number> = {}, only?: number[]): boolean {
    const now = this.h.now;
    if (this.h.quiet || a === b || !a.online || !b.online) return false;
    const k = areaKey(a.x, a.y);
    if (now - (this.areaThread.get(k) ?? -1e9) < THREAD_GAP) return false;
    if (now - a.lastChat < AGENT_GAP / 3 || !this.allow(a, Prio.Need)) return false;
    const all = THREADS[cause].threads;
    let pool = only ? only.map((i) => all[i]).filter(Boolean) : all;
    if (this.h.closed) pool = pool.filter((t) => !t.some((l) => this.h.closed!(l)));
    const fresh = pool.filter((t) => !this.recentThreads.includes(t[0]));
    const t = this.h.pick(fresh.length ? fresh : pool);
    this.recentThreads.push(t[0]);
    if (this.recentThreads.length > THREAD_RECENT) this.recentThreads.splice(0, this.recentThreads.length - THREAD_RECENT);
    this.areaThread.set(k, now);
    this.threads++;
    // (the drawn thread keeps its pace and its place in the budgets; with `talk`, other words are said in it, or none)
    const said = this.h.talk?.(cause, a, b, vars);
    const turn: Exchange = {};
    let at = 0;
    for (let i = 0; i < t.length; i++) {
      const sp = i % 2 === 0 ? a : b;
      const other = sp === a ? b : a;
      let text = t[i].split('{p}').join(other.name);
      for (const key in vars) text = text.split(`{${key}}`).join(String(vars[key]));
      if (i > 0) at += this.h.range(TURN_DELAY[0], TURN_DELAY[1]);
      if (said === undefined) this.h.queue(sp.name, text, at, undefined, turn);
      else if (said?.[i]) this.h.queue(sp.name, said[i], at, undefined, turn);
      sp.lastChat = now + at;
    }
    for (let i = t.length; said && i < said.length; i++) this.h.queue((i % 2 === 0 ? a : b).name, said[i], (at += (this.h.side ?? this.h).range(TURN_DELAY[0], TURN_DELAY[1])), undefined, turn);
    this.said += t.length - 1;
    return true;
  }

  /**
   * chat7: a thread about the player, who really just did `cause` at (`x`, `y`) in sight of `a` (and maybe `b`). `a`
   * comments in the tone of their opinion of the player (plus a few personality lines); `b`, when given, answers `a`
   * with `PLAYER_ANSWER` odds, in the tone of their relation to `a`. One per area per `PLAYER_GAP` s; the speakers
   * spend their own gap. Returns false (and says nothing) when over budget.
   */
  aboutPlayer(cause: PlayerCause, x: number, y: number, a: AgentState, aTone: PlayerTone, b: AgentState | null, bTone: AnswerTone, vars: Record<string, string | number>): boolean {
    const now = this.h.now;
    if (this.h.quiet || !a.online || now - a.lastChat < PLAYER_QUIET) return false;
    const k = areaKey(x, y);
    if (now - (this.areaPlayer.get(k) ?? -1e9) < PLAYER_GAP) return this.drop();
    const bank = PLAYER_TALK[cause];
    const pers = bank.byPers[a.personality];
    const pool = pers && this.h.chance(0.3) ? pers : bank.open[aTone];
    const fill = (t: string) => {
      let text = t.split('{a}').join(a.name);
      for (const key in vars) text = text.split(`{${key}}`).join(String(vars[key]));
      return text;
    };
    const fresh = pool.filter((t) => !this.recentThreads.includes(t));
    const open = this.h.pick(fresh.length ? fresh : pool);
    this.recentThreads.push(open);
    if (this.recentThreads.length > THREAD_RECENT) this.recentThreads.splice(0, this.recentThreads.length - THREAD_RECENT);
    this.areaPlayer.set(k, now);
    this.areaLast.set(k, now);
    this.areaWord.set(k, now);
    let at = this.h.range(1.5, 4);
    const turn: Exchange = { at: { x, y } };
    this.h.queue(a.name, fill(this.h.words?.(pool, bank.open[aTone]) ?? open), at, undefined, turn);
    a.lastChat = now + at;
    this.said++;
    this.playerThreads++;
    if (b && b !== a && b.online && now - b.lastChat >= PLAYER_QUIET && this.h.chance(PLAYER_ANSWER)) {
      at += this.h.range(TURN_DELAY[0], TURN_DELAY[1]);
      const drawn = this.h.pick(bank.answer[bTone]);
      this.h.queue(b.name, fill(this.h.words?.(bank.answer[bTone]) ?? drawn), at, undefined, turn);
      b.lastChat = now + at;
      this.said++;
    }
    return true;
  }

  /** Draw a template from `pool`, keeping the recent openers out (shared guard), then fill `vars`. */
  private draw(pool: string[], vars: Record<string, string | number>, guard: boolean, other?: string[]): string {
    const fresh = guard ? pool.filter((t) => !this.recentThreads.includes(t)) : pool;
    const t = this.h.pick(fresh.length ? fresh : pool);
    if (guard) {
      this.recentThreads.push(t);
      if (this.recentThreads.length > THREAD_RECENT) this.recentThreads.splice(0, this.recentThreads.length - THREAD_RECENT);
    }
    let text = this.h.words?.(pool, other) ?? t;
    for (const key in vars) text = text.split(`{${key}}`).join(String(vars[key]));
    return text;
  }

  /**
   * chat8: `d` really just did `cause` (sold something big, crafted a rare or epic). Either `d` brags and the onlooker
   * `o` may answer, or `o` (when given and free) opens and `d` may answer. `oTone` is `o`'s relation to `d`, `dTone`
   * `d`'s relation to `o`. One per area per `DEED_GAP` s; speakers who talked within `PLAYER_QUIET` s stay silent.
   */
  deed(cause: DeedCause, d: AgentState, o: AgentState | null, oTone: AnswerTone, dTone: AnswerTone, vars: Record<string, string | number>): boolean {
    const now = this.h.now;
    if (this.h.quiet || !d.online) return false;
    const free = (x: AgentState | null): x is AgentState => !!x && x !== d && x.online && now - x.lastChat >= PLAYER_QUIET;
    const dFree = now - d.lastChat >= PLAYER_QUIET;
    const oFree = free(o);
    if (!dFree && !oFree) return false;
    const k = areaKey(d.x, d.y);
    if (now - (this.areaDeed.get(k) ?? -1e9) < DEED_GAP) return this.drop();
    const bank = DEED_TALK[cause];
    const all = { ...vars, d: d.name, o: o?.name ?? '' };
    const onlooker = oFree && (!dFree || this.h.chance(DEED_ONLOOKER));
    const [first, second] = onlooker ? [o!, d] : [d, o];
    let pool: string[];
    if (onlooker) pool = bank.open[oTone];
    else {
      const pers = bank.byPers[d.personality];
      pool = pers && this.h.chance(0.3) ? pers : bank.self;
    }
    this.areaDeed.set(k, now);
    this.areaLast.set(k, now);
    let at = this.h.range(1, 3);
    const turn: Exchange = {};
    this.h.queue(first.name, this.draw(pool, all, true, onlooker ? undefined : bank.self), at, undefined, turn);
    first.lastChat = now + at;
    this.said++;
    this.deedTalks++;
    if (second && second.online && now - second.lastChat >= PLAYER_QUIET && this.h.chance(DEED_ANSWER)) {
      at += this.h.range(TURN_DELAY[0], TURN_DELAY[1]);
      this.h.queue(second.name, this.draw(onlooker ? bank.reply[dTone] : bank.cheer[oTone], all, false), at, undefined, turn);
      second.lastChat = now + at;
      this.said++;
    }
    return true;
  }

  /**
   * chat8: on the player's party channel (`partyId`, `color`), `s` comments on what `d` (an adventurer, or null for the
   * player, named by `vars.d`) really just did; an adventurer doer may answer. `sTone` is `s`'s relation to the doer,
   * `dTone` the doer's to `s`. One per party per `PARTY_DEED_GAP` s.
   */
  partyDeed(cause: PartyDeedCause, partyId: number, color: string, s: AgentState, sTone: AnswerTone, d: AgentState | null, dTone: AnswerTone, vars: Record<string, string | number>): boolean {
    const now = this.h.now;
    if (this.h.quiet || !s.online || s === d || now - s.lastChat < PLAYER_QUIET) return false;
    if (now - (this.partyDeedAt.get(partyId) ?? -1e9) < PARTY_DEED_GAP) return this.drop();
    this.partyDeedAt.set(partyId, now);
    const bank = PARTY_DEEDS[cause];
    const all = { ...vars, o: s.name };
    let at = this.h.range(1, 3);
    const turn: Exchange = {};
    this.h.queue(s.name, this.draw(bank.open[sTone], all, true), at, color, turn);
    s.lastChat = now + at;
    this.said++;
    this.partyDeeds++;
    if (d && d.online && now - d.lastChat >= PLAYER_QUIET && this.h.chance(DEED_ANSWER)) {
      at += this.h.range(TURN_DELAY[0], TURN_DELAY[1]);
      this.h.queue(d.name, this.draw(bank.reply[dTone], all, false), at, color, turn);
      d.lastChat = now + at;
      this.said++;
    }
    return true;
  }

  /**
   * chat9: `a` really just bought `item` (`cause`: a fill as the buyer, a bargain, a gear listing); they may say so.
   * Cheap enough for every fill: a few map reads before anything is built. Purchase lines only READ the shared budgets
   * (the speaker's last line, the area's last line) and keep their own (`BUY_GAP` per area, `BUY_AGENT_GAP` per buyer),
   * and draw from the host's `side` rng: the sim's rng, `a.lastChat` and the other causes' budgets are untouched.
   * `odds` is the chance to speak once the budgets allow it. Slots: good/gear {item} {gold}; bargain {item} {each} {worth}.
   * `seller`: the adventurer who sold in this fill, who may answer a bargain (`sellerAnswer`);
   * neither they nor the item's `maker` answer as an onlooker.
   */
  bought(cause: BuyCause, a: AgentState, item: string, gold: number, each: number, worth: number, odds: number, seller?: AgentState, maker?: string, why?: () => string | null): boolean {
    const now = this.h.now;
    if (this.h.quiet || !a.online) return false;
    if (now - (this.buyAt.get(a.id) ?? -1e9) < BUY_AGENT_GAP || now - a.lastChat < PLAYER_QUIET) return false;
    const r: ChatRng = this.h.side ?? this.h;
    if (!r.chance(odds)) return false;
    const k = areaKey(a.x, a.y);
    if (now - (this.areaBuy.get(k) ?? -1e9) < BUY_GAP || now - (this.areaLast.get(k) ?? -1e9) < AREA_GAP[Prio.Need]) return this.drop();
    this.areaBuy.set(k, now);
    this.buyAt.set(a.id, now);
    const bank = BUY_TALK[cause];
    const pers = bank.byPers[a.personality];
    const pool = pers && r.chance(0.4) ? pers : bank.any;
    // (`why`: their own reason for it, when it has words left)
    let text = why?.() ?? this.h.words?.(pool, bank.any) ?? r.pick(pool);
    text = text.split('{item}').join(item).split('{gold}').join(String(gold)).split('{each}').join(String(each)).split('{worth}').join(String(worth));
    const at = r.range(1, 3);
    const turn: Exchange = {};
    this.h.queue(a.name, text, at, undefined, turn);
    this.said++;
    this.buyLines++;
    // (a line the realm will not say leaves nothing to answer)
    if (this.h.closed?.(text)) return true;
    if (cause === 'bargain' && seller && this.sellerAnswer(seller, a, each, at, r, turn)) return true;
    this.h.follow?.(cause, a, at, turn, cause === 'bargain' ? { item, each, worth } : { item, gold }, [seller?.name, maker]);
    return true;
  }

  /**
   * Chat 8: `s` really sold what `b` just called a bargain (their line is said in `after` s); if near and free, `s` may
   * answer it once, a turn later. Only READS the shared budgets and draws from `r` (the side rng), like the line itself.
   */
  sellerAnswer(s: AgentState, b: AgentState, each: number, after: number, r: ChatRng, turn?: Exchange): boolean {
    const now = this.h.now;
    if (s === b || !s.online || Math.hypot(s.x - b.x, s.y - b.y) > ANSWER_NEAR) return false;
    if (now - (this.answerAt.get(s.id) ?? -1e9) < ANSWER_GAP || now - s.lastChat < PLAYER_QUIET) return false;
    if (now - (this.areaLast.get(areaKey(s.x, s.y)) ?? -1e9) < AREA_GAP[Prio.Reply] || !r.chance(SELLER_ANSWERS)) return false;
    this.answerAt.set(s.id, now);
    const pers = SELLER_ANSWER.byPers[s.personality];
    const pool = pers && r.chance(0.4) ? pers : SELLER_ANSWER.any;
    const text = (this.h.words?.(pool, SELLER_ANSWER.any) ?? r.pick(pool)).split('{b}').join(b.name).split('{each}').join(String(each));
    this.h.queue(s.name, text, after + r.range(TURN_DELAY[0], TURN_DELAY[1]), undefined, turn);
    this.said++;
    this.sellerLines++;
    return true;
  }

  /**
   * Needs follow-up: `a` really just set out to gather `mat` for their own inputs Need `needId` (Sim.doGather). Once per
   * adventurer per Need; like the purchase lines it only READS the shared budgets, keeps its own area gap and draws from
   * the host's `side` rng, so the sim's draws and what adventurers do are untouched. Silent in the catch-up.
   */
  needGather(a: AgentState, needId: number, mat: string, skill: string): boolean {
    const now = this.h.now;
    if (this.h.quiet || !a.online || this.gatherNeedOf.get(a.id) === needId) return false;
    this.gatherNeedOf.set(a.id, needId);
    if (now - a.lastChat < PLAYER_QUIET) return false;
    const k = areaKey(a.x, a.y);
    if (now - (this.areaGather.get(k) ?? -1e9) < NEED_GATHER_GAP || now - (this.areaLast.get(k) ?? -1e9) < AREA_GAP[Prio.Need]) return this.drop();
    const r: ChatRng = this.h.side ?? this.h;
    this.areaGather.set(k, now);
    const own = NEED_GATHER_TALK.bySkill[skill];
    const from = own && r.chance(0.4) ? own : NEED_GATHER_TALK.any;
    const text = (this.h.words?.(from, NEED_GATHER_TALK.any) ?? r.pick(from)).split('{mat}').join(mat);
    const turn: Exchange = {};
    const at = r.range(1, 3);
    this.h.queue(a.name, text, at, undefined, turn);
    this.said++;
    this.gatherLines++;
    if (!this.h.closed?.(text)) this.h.follow?.('need', a, at, turn, { mat });
    return true;
  }

  /**
   * Monster lore: `a` really just got `item` from a `mob` (Sim.tellFind); they may tell of it. Like the need-gather line it
   * only READS the shared budgets, keeps its own area gap and draws from the host's `side` rng.
   */
  beastFind(a: AgentState, item: string, mob: string): boolean {
    const now = this.h.now;
    if (this.h.quiet || !a.online || now - a.lastChat < PLAYER_QUIET) return false;
    const k = areaKey(a.x, a.y);
    if (now - (this.areaFind.get(k) ?? -1e9) < BEAST_FIND_GAP || now - (this.areaLast.get(k) ?? -1e9) < AREA_GAP[Prio.Need]) return this.drop();
    const r: ChatRng = this.h.side ?? this.h;
    this.areaFind.set(k, now);
    let text = this.h.words?.(BEAST_LINES) ?? r.pick(BEAST_LINES);
    // ("off an Ashen Raider")
    if (/^[AEIOU]/.test(mob)) text = text.replace(/\b([Aa]) \{mob\}/g, '$1n {mob}');
    const turn: Exchange = {};
    const at = r.range(1, 3);
    this.h.queue(a.name, text.split('{item}').join(item).split('{mob}').join(mob), at, undefined, turn);
    this.said++;
    this.beastLines++;
    if (!this.h.closed?.(text)) this.h.follow?.('find', a, at, turn, { item, mob });
    return true;
  }

  /** `a` was just let through (`allow`) with a word on the player's own drop or level. Moves no budget. */
  playerWord(a: AgentState) {
    this.areaWord.set(areaKey(a.x, a.y), this.h.now);
  }

  /**
   * Quests Q11: the player, at (`x`, `y`), really just took or claimed a quest; one of `pool` remarks on it in the words
   * `line` picks. Built like `bought`: the shared budgets (the speaker's last line, their area's) are only READ, the gap
   * is its own (`QUEST_GAP` per area of the player's), and every draw is the host's `side` rng. A claim's own pay (a rare
   * piece, a level) may have been remarked on this very moment (`playerWord`): that remark comes first and its speakers
   * are done, but it does not silence somebody else on the quest itself.
   */
  questSaid(x: number, y: number, pool: readonly AgentState[], line: (a: AgentState, r: ChatRng) => string): boolean {
    const now = this.h.now;
    if (this.h.quiet) return false;
    const quiet = (a: AgentState) => {
      const at = areaKey(a.x, a.y);
      return this.areaWord.get(at) === now || now - (this.areaLast.get(at) ?? -1e9) >= AREA_GAP[Prio.Need];
    };
    const free = pool.filter((a) => a.online && now - a.lastChat >= PLAYER_QUIET && quiet(a));
    if (!free.length) return false;
    const k = areaKey(x, y);
    if (now - (this.areaQuest.get(k) ?? -1e9) < QUEST_GAP) return this.drop();
    const r: ChatRng = this.h.side ?? this.h;
    this.areaQuest.set(k, now);
    const a = r.pick(free);
    this.h.queue(a.name, line(a, r), r.range(1.5, 4));
    this.said++;
    this.questLines++;
    return true;
  }
}
