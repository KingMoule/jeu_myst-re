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
 * Dropped lines are counted (`dropped`). Runtime only: nothing here is saved. DOM-free.
 */
import { PLAYER_TALK, THREADS, type AnswerTone, type PlayerCause, type PlayerTone, type ThreadCause } from '../data/chatbank';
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
/** How many recent thread openers (realm-wide) are kept out of the draw. */
export const THREAD_RECENT = 8;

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

export interface ChatHost {
  readonly now: number;
  readonly quiet: boolean;
  pick<T>(a: T[]): T;
  range(a: number, b: number): number;
  chance(p: number): boolean;
  /** Queue a line said by `from` after `delay` seconds. */
  queue(from: string, text: string, delay: number): void;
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
  /** Threads about the player that were said (diag). */
  playerThreads = 0;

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
    const pool = only ? only.map((i) => all[i]).filter(Boolean) : all;
    const fresh = pool.filter((t) => !this.recentThreads.includes(t[0]));
    const t = this.h.pick(fresh.length ? fresh : pool);
    this.recentThreads.push(t[0]);
    if (this.recentThreads.length > THREAD_RECENT) this.recentThreads.splice(0, this.recentThreads.length - THREAD_RECENT);
    this.areaThread.set(k, now);
    this.threads++;
    let at = 0;
    for (let i = 0; i < t.length; i++) {
      const sp = i % 2 === 0 ? a : b;
      const other = sp === a ? b : a;
      let text = t[i].split('{p}').join(other.name);
      for (const key in vars) text = text.split(`{${key}}`).join(String(vars[key]));
      if (i > 0) at += this.h.range(TURN_DELAY[0], TURN_DELAY[1]);
      this.h.queue(sp.name, text, at);
      sp.lastChat = now + at;
    }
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
    let at = this.h.range(1.5, 4);
    this.h.queue(a.name, fill(open), at);
    a.lastChat = now + at;
    this.said++;
    this.playerThreads++;
    if (b && b !== a && b.online && now - b.lastChat >= PLAYER_QUIET && this.h.chance(PLAYER_ANSWER)) {
      at += this.h.range(TURN_DELAY[0], TURN_DELAY[1]);
      this.h.queue(b.name, fill(this.h.pick(bank.answer[bTone])), at);
      b.lastChat = now + at;
      this.said++;
    }
    return true;
  }
}
