// S3.6a (docs/design/server-s3.md "Build plan S3.6"): who is in the realm. A seat is a player's actor in the Game and what
// their view is owed; `Seats` holds them in join order, the documents of those who left and are not on disk yet, and the
// lock that lets each character through the door once at a time.
import type { Actor } from '../src/game/actor';
import type { PlayerDoc } from './realmdocs';

/** Players in the realm at once. One until S3.6b opens the others' seats (sockets, chat and path work per seat). */
export const MAX_PLAYERS = 1;

/** No seat is free. */
export class RealmFull extends Error {
  constructor() {
    super('the realm is full');
  }
}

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
