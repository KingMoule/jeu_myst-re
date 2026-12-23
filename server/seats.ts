// S3.6a (docs/design/server-s3.md "Build plan S3.6"): who is in the realm. A seat is a player's actor in the Game and what
// their view is owed; `Seats` holds them in join order, the documents of those who left and are not on disk yet, and the
// lock that lets each character through the door once at a time.
import type { Actor } from '../src/game/actor';
import type { ChatMsg } from '../src/game/game';
import type { PlayerDoc } from './realmdocs';

/** Players in the realm at once. */
export const MAX_PLAYERS = 16;
/** S3.6b: a lost connection keeps its seat this long: the character stays in the world, their party, cooldowns and action with them. */
export const GRACE_MS = 15_000;
/** Without an op or an intent for this long, a seat goes to somebody who waits for one (never otherwise). */
export const IDLE_MS = 600_000;
/** Errors in a row, of one kind, that put a player out. */
export const STRIKES = 10;
/** A player put out for errors is not let in again for this long. */
export const BENCH_MS = 60_000;
/** Errors of a view are "in a row" until its frames have worked this long: parts of a frame are made only about once a second. */
export const VIEW_CLEAR_MS = 10_000;
/** One line in the log, and one report, per player's errors and this long. */
export const ERROR_LOG_MS = 10_000;
/** Chat lines a seat keeps for a new view of theirs. */
export const CHAT_KEEP = 40;

/** Why the server ends a stay: the last word their client hears (`bye`), and never tries again after. */
export type OutReason = 'broken' | 'idle' | 'revoked' | 'flood';

/** No seat is free. */
export class RealmFull extends Error {
  constructor() {
    super('the realm is full');
  }
}

/** S3.6c: whoever asked to come in is gone before there was room for them. */
export class NobodyThere extends Error {}

/** The character cannot be opened, or was put out for errors a moment ago: asking again at once will not help. */
export class BrokenCharacter extends Error {}

/** What an error of theirs was raised in: a tick (their phase, or a blow dealt them), an op or intent, a frame of their view. */
export type StrikeKind = 'tick' | 'op' | 'view';

/** A chat line as the wire has it: [t, from, text, kind, color | 0, flags of a line a player typed (src/game/realm/talk.ts)]. */
export type Line = [number, string, string, string, string | 0, number?];

export interface Seat {
  id: string;
  /** Their public number: the realm knows them as `p:<n>`. */
  n: number;
  /** Set by the join in the same turn as the seat is made. */
  actor: Actor;
  /** Their events since their view last took them (toasts, chat, sfx, the station opened...). */
  events: unknown[];
  /** Counts the game's character events (bags, gear, xp, gold, a death): a view patches the character after. */
  touches: number;
  /** Toasts the Game said to them (an op that changed nothing but said why is `said`, not `refused`). */
  toasts: number;
  /** S3.6b: the last lines they heard (CHAT_KEEP). */
  chat: Line[];
  /** When they last did anything (an op, an intent), and when their connection was lost (null: it is there). */
  heardAt: number;
  lostAt: number | null;
  /** Errors in a row by kind (`strike`), the tick of the last one in a tick, when the last one in a view was, when one was last logged. */
  strikes: Record<StrikeKind, number>;
  struckAt: number;
  viewAt: number;
  loggedAt: number;
}

/** A seat for someone who comes in now; `chat`: what the realm has said to everyone (copied). */
export function newSeat(id: string, n: number, now: number, chat: Line[]): Seat {
  return { id, n, actor: null as unknown as Actor, events: [], touches: 0, toasts: 0, chat: chat.slice(), heardAt: now, lostAt: null, strikes: { tick: 0, op: 0, view: 0 }, struckAt: -2, viewAt: 0, loggedAt: -Infinity };
}

/** One more error of theirs. In ticks: counted once a tick, and in a row only from one tick to the next; an op that works clears its count, frames do after VIEW_CLEAR_MS of working (the host). */
export function strike(s: Seat, what: StrikeKind, tick: number): void {
  if (what !== 'tick') return void s.strikes[what]++;
  if (s.struckAt === tick) return;
  s.strikes.tick = s.struckAt === tick - 1 ? s.strikes.tick + 1 : 1;
  s.struckAt = tick;
}
export const isOut = (s: Seat): boolean => s.strikes.tick >= STRIKES || s.strikes.op >= STRIKES || s.strikes.view >= STRIKES;

/**
 * Who hears a line: `realm`, it is said with no player acting (the keeper). What the realm and its people say aloud (event,
 * trade, world) is everyone's, whoever's deed set it off; the rest is the acting player's; `own` is only ever theirs.
 * A whisper of the realm's to nobody in particular is nobody's.
 */
export function heardBy(m: ChatMsg, realm: boolean): 'all' | 'them' | 'none' {
  if (m.own) return realm ? 'none' : 'them';
  if (m.kind === 'event' || m.kind === 'trade' || m.kind === 'world') return 'all';
  if (!realm) return 'them';
  return m.kind === 'whisper' ? 'none' : 'all';
}

export class Seats {
  /** Who is in, in join order, by player id. */
  readonly in = new Map<string, Seat>();
  /** Who left, as they left, until `state` and their own document both hold it. They come back from here. */
  readonly parked = new Map<string, PlayerDoc>();
  private readonly joining = new Map<string, Promise<unknown>>();

  constructor(readonly max: number) {}

  /** Would this player find no seat? (Those on their way in hold theirs.) */
  full(pid: string): boolean {
    if (this.in.has(pid) || this.joining.has(pid)) return false;
    return new Set([...this.in.keys(), ...this.joining.keys()]).size >= this.max;
  }

  /** Is this player on their way in? */
  entering(pid: string): boolean {
    return this.joining.has(pid);
  }

  /** The lock: one join at a time per character, in the order asked; `RealmFull` when there is no seat for them. */
  enter<T>(pid: string, join: () => Promise<T>): Promise<T> {
    if (this.full(pid)) return Promise.reject(new RealmFull());
    const run = (this.joining.get(pid) ?? Promise.resolve()).then(join, join);
    this.joining.set(pid, run);
    const done = () => void (this.joining.get(pid) === run && this.joining.delete(pid));
    run.then(done, done);
    return run;
  }

  /** Everyone a save must hold: the parked as they left, those in as `docOf` writes them now. */
  carry(docOf: (s: Seat) => PlayerDoc): Record<string, PlayerDoc> {
    const out = Object.fromEntries(this.parked);
    for (const s of this.in.values()) out[s.id] = docOf(s);
    return out;
  }

  /** `doc` is on disk, in both places: it need not be carried any more (unless they came back, or left again). */
  written(pid: string, doc: PlayerDoc) {
    if (this.parked.get(pid) === doc) this.parked.delete(pid);
  }
}
