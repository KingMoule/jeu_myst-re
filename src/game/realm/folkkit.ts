// R2-live (docs/design/r2-live.md): the adventurers of a chunked realm, the shapes its parts share. The brain is the
// Sim's scale path (coarse steps: gold, goods, xp); the body (folk.ts) walks the realm's map and, near a player, really
// strikes and gathers; the wire (folkwire.ts) tells each page who stands about them, and who is in the realm.
// Types and constants only: the solo bundle carries no code of it. DOM-free.
import type { AgentState } from '../state';
import type { SupperFolk } from '../supper';
import type { XY } from '../../data/towns/types';
import type { NewsKind, NewsRow, Owed, OwedKind } from '../townkit';
import type { Station } from '../world';

/** What an adventurer is out doing. 'trade' and 'idle' leave the coarse step free to roll its own act. */
export type Act = 'fight' | 'gather' | 'craft' | 'trade' | 'idle';

/** Within this many tiles (either axis) of a player a body is live: tile paths, real blows, real nodes (view: 48-56). */
export const LIVE_R = 64;
/** A live body falls back to coarse steps past this. */
export const LIVE_OUT = 72;
/** Paths the bodies may ask of the map in one tick, all together. */
export const PLANS_PER_TICK = 2;
/** Bodies within LIVE_R of a player beyond which nobody else is sent there. */
export const CROWD = 14;
/** Fewer than this round a player: someone fitting is sent their way (folk.ts `company`). */
export const COMPANY = 4;

/** One adventurer's body (runtime only: after a restart they start a new errand from their saved position). */
export interface Body {
  act: Act;
  phase: 'go' | 'work';
  /** The errand's spot, and the points still ahead (roads by the L2 graph; no tiles). */
  x: number;
  y: number;
  way: [number, number][];
  /** Game time their work there ends. */
  until: number;
  live: boolean;
  /** Seconds before they look or plan again; plans failed in a row. */
  wait: number;
  stuck: number;
  /** What they gather (a material id), '' otherwise. */
  yields: string;
  /** Their deaths when the errand began: one more, and it is over (they woke at home). */
  deaths: number;
  /** They found no place at the counter: at work they stand at a meeting spot, tools away. (So does a guest at the supper.) */
  apart?: boolean;
  /** Town (docs/design/town/people.md §3): the counter work they still owe, in steps (the next errand takes it over). */
  owed?: Owed;
  /** The stops still ahead before they leave town, the next one first (two at most). Absent until their work is nearly done. */
  stops?: Station['id'][];
  /** The station whose counter they stand at now: at work, in its line's first places, not `apart`. */
  at?: Station['id'];
}

/** What the Sim asks of the bodies (`Sim.folk`; null: no adventurers here, or the solo game); `sup`: the town's supper does. */
export interface FolkLink extends SupperFolk {
  /** Once a tick, after the Sim's own update. */
  tick(dt: number): void;
  /** A walkable spot in a hub's yard: where they log in, wake after a death and arrive. */
  home(a: AgentState): [number, number];
  /** The act their coarse step books: what the body is out doing (undefined: the step rolls its own). */
  act(a: AgentState): Act | undefined;
  /** At work near a player: real blows and nodes pay them, their coarse step books no act of its own. */
  working(a: AgentState): boolean;
  /** Seconds real blows and nodes paid them since this was last asked: their coarse step books only the rest. */
  paid(a: AgentState): number;
  /** Near a player: what they do is heard. */
  live(a: AgentState): boolean;
  body(a: AgentState): Body | undefined;
  /** The place they are at, for the realm's list ("Brindlehollow", a land's name). */
  where(a: AgentState): string;
  // ---- the town (docs/design/town/people.md §3)
  /** The town's news (townkit `NewsRow`), oldest first: the last NEWS_KEEP rows, NEWS_LIFE seconds. Runtime only; another array each time it changes. */
  readonly news: readonly NewsRow[];
  /** Is this a body in the town, in sight of a player, that must not do this work in its step (not at that counter)? The step then calls `owe`. 'self': in the town at all. */
  holds(a: AgentState, kind: OwedKind): boolean;
  /** One step of that work (or a `part` of one) is owed; it is paid at the counter (`Sim.payOwed`), or silent, when they leave. */
  owe(a: AgentState, kind: OwedKind, part?: number): void;
  /** They log off: what they still owe is booked at once, silent. */
  leave(a: AgentState): void;
  /** The same for everybody: before the realm's last save (a stop). Not before every save: each minute's would leave nothing to pay at a counter. */
  payAll(): void;
  /** Something was made at a station, aloud: a material, or ('') a rare or better piece by name. News only at that station's counter. */
  made(a: AgentState, station: Station['id'], mat: string, piece?: string): void;
  /** Struck down by a real blow of this kind of beast. */
  fell(a: AgentState, kind: string, at?: { x: number; y: number }): void;
  /** Write a row of news, unless its kind had its turn lately (people.md §3's caps). True when it was written. */
  tell(kind: NewsKind, at: string, what: string, who: string[], n?: number): boolean;
  /** The season's work (duskcrew.ts): up to `n` free adventurers of the town, none of the supper's guests, walk to `tiles` (world tiles) and stay until `until`. Their ids. */
  raise?(n: number, until: number, tiles: readonly XY[]): string[];
}

/** What a body shows on a page: 0 stands, 1 walks, 2 fights (`to`: the monster's id), 3 gathers (`to`: y * mapW + x), 4 busy at a bench or stall, 5 (players only) stands holding a rope of the season's work (an older page takes it for 0). */
export type Doing = 0 | 1 | 2 | 3 | 4 | 5;
/** A body that comes into view: [n, name, X, Y, hp %, level, doing, to, tunic, hair, skin, weapon base | 0, its rarity, helm 0|1, what they wear]. n: the number in 'a<n>' (below 0 is kept for players). X, Y in 1/Q tiles. The last (worn.ts `wornCode`) is missing from an older server; an older page does not read it. Sent again for a body in view when its gear changes. */
export type FolkAdd = [number, string, number, number, number, number, Doing, number, string, string, string, string | 0, number, 0 | 1, number?];
/** One that changed: [n, X, Y, hp %, doing, to]. */
export type FolkUpd = [number, number, number, number, Doing, number];
/** The `fk` key of snap and d. `all`: `a` and `u` name everyone in view (a snapshot, a keyframe). */
export interface FolkMsg {
  a?: FolkAdd[];
  u?: FolkUpd[];
  d?: number[];
  all?: 1;
}
/** One adventurer in the realm's list (`gs.folk`, made once a minute): [n, name, personality, combat, total, gold, kills, deepest, online 0|1, act, where]. */
export type RosterRow = [number, string, string, number, number, number, number, number, 0 | 1, Act, string];
