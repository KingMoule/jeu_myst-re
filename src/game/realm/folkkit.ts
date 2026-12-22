// R2-live (docs/design/r2-live.md): the adventurers of a chunked realm, the shapes its parts share. The brain is the
// Sim's scale path (coarse steps: gold, goods, xp); the body (folk.ts) walks the realm's map and, near a player, really
// strikes and gathers; the wire (folkwire.ts) tells each page who stands about them, and who is in the realm.
// Types and constants only: the solo bundle carries no code of it. DOM-free.
import type { AgentState } from '../state';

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
  /** They found no place at the counter: at work they stand at a meeting spot, tools away. */
  apart?: boolean;
}

/** What the Sim asks of the bodies (`Sim.folk`; null: no adventurers here, or the solo game). */
export interface FolkLink {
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
}

/** What a body shows on a page: 0 stands, 1 walks, 2 fights (`to`: the monster's id), 3 gathers (`to`: y * mapW + x), 4 busy at a bench or stall. */
export type Doing = 0 | 1 | 2 | 3 | 4;
/** A body that comes into view: [n, name, X, Y, hp %, level, doing, to, tunic, hair, skin, weapon base | 0, its rarity, helm 0|1]. n: the number in 'a<n>' (below 0 is kept for players). X, Y in 1/Q tiles. */
export type FolkAdd = [number, string, number, number, number, number, Doing, number, string, string, string, string | 0, number, 0 | 1];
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
