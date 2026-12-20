// S3.1a (docs/design/server-s3.md §3, "Build plan" S3.1a): the actor. `Game` was written for one player: `g.p` and
// the player's runtime fields live on the Game itself. An actor bundles one player's character, its per-player world
// state and those runtime fields, so the shared realm (S3.6) can hold several and switch between them with
// `Game.withActor`. The Game forwards `p` and every field of `ActorRuntime` to the acting actor, so the existing
// uses compile and behave unchanged. Solo: one actor (`SOLO_REF`), always acting; the save never changes.
// Type-only imports from game.ts (no runtime cycle).
import type { Game, PlayerAction, Ref } from './game';
import type { DelveRun } from './dungeon';
import type { SkillId } from '../data/skills';
import type { GameState, PlayerState, Stats } from './state';
import type { Station } from './world';

/** The solo player's id and ref (the ref every `=== 'player'` test in the game means today). */
export const SOLO_REF = 'player';

/**
 * The per-player state the shared realm keeps apart, picked from the GameState by key (S3.3 and S3.5 add the keys,
 * docs/design/server-s3.md §3 "Per player"). Solo: the actor's `mine` is the GameState itself, so the solo save and
 * `SAVE_VERSION` never change; the server (S3.6) gives each actor its own object, saved in the player document.
 */
export type PlayerWorldKey = never;
export type PlayerWorld = Pick<GameState, PlayerWorldKey>;

/**
 * One player's runtime state: not saved, started afresh on every load or join. These were fields of `Game`; `Game`
 * now forwards each of them (same name) to `this.actor.rt`. Keep the names: the Game's accessors and the S2
 * swapPlayer reset in server/realm.ts go by them.
 */
export interface ActorRuntime {
  /** The tiles still to walk (A* path). */
  path: [number, number][];
  action: PlayerAction;
  /** World time each ability is ready again, by ability id. */
  cooldowns: Record<string, number>;
  buffs: { trance: number };
  /** World time when the potion slot is ready again. */
  potionCdUntil: number;
  /** Derived stats (`Game.recalc`); undefined only between `newRuntime()` and the actor's first recalc. */
  stats: Stats;
  atkTimer: number;
  eatTimer: number;
  /** World time of the last hit taken (out of combat after 6 s). */
  lastHurt: number;
  invuln: number;
  moving: boolean;
  face: number;
  /** Walking pace this tick (tiles a second; the realm server sends it for the client's prediction). */
  speed: number;
  openStation: Station | null;
  /** Held movement keys (-1, 0, 1 each). */
  keys: { x: number; y: number };
  /** The actor's Hollow Stair run (S3.12 makes the world swap per party; until then one run at a time). */
  delve: DelveRun | null;
  /** What the actor's blows this moment count as in the play data (an ability's id while it is cast, else basic). */
  teleSrc: string;
  /** XP gained since the last XP drop, per skill, and the seconds until the next drop may show. */
  xpDrops: Partial<Record<SkillId, number>>;
  xpDropIn: number;
}

/** Every field of `ActorRuntime`, in declaration order (Game's accessors and the forwarding test walk it). */
export const RUNTIME_KEYS = [
  'path', 'action', 'cooldowns', 'buffs', 'potionCdUntil', 'stats', 'atkTimer', 'eatTimer', 'lastHurt', 'invuln',
  'moving', 'face', 'speed', 'openStation', 'keys', 'delve', 'teleSrc', 'xpDrops', 'xpDropIn',
] as const satisfies readonly (keyof ActorRuntime)[];

/** The values a player starts with: exactly the old `Game` field initialisers (`stats` is filled by `recalc`). */
export function newRuntime(): ActorRuntime {
  return {
    path: [],
    action: null,
    cooldowns: {},
    buffs: { trance: 0 },
    potionCdUntil: 0,
    stats: undefined as unknown as Stats,
    atkTimer: 0,
    eatTimer: 0,
    lastHurt: -99,
    invuln: 0,
    moving: false,
    face: 1,
    speed: 0,
    openStation: null,
    keys: { x: 0, y: 0 },
    delve: null,
    teleSrc: 'basic',
    xpDrops: {},
    xpDropIn: 0,
  };
}

export interface Actor {
  /** Key in `Game.players`: `SOLO_REF` solo; the player's id on the server (never shown to other players). */
  readonly id: string;
  /** How monsters, the market and the sim name this actor: `SOLO_REF` solo; `p:<n>` on the server (S3.6). */
  readonly ref: Ref;
  /**
   * The character. While the actor acts, `g.s.player` is the truth (`g.p` reads it; the S2 realm host and the
   * client's realm view assign it directly): read a character through `charOf`, never `a.ch` of the acting actor.
   * `withActor` copies `g.s.player` back into the outgoing actor's `ch` at every switch.
   */
  ch: PlayerState;
  /** Per-player world state (see `PlayerWorld`); solo: `g.s`. */
  mine: PlayerWorld;
  rt: ActorRuntime;
}

export function makeActor(id: string, ref: Ref, ch: PlayerState, mine: PlayerWorld): Actor {
  return { id, ref, ch, mine, rt: newRuntime() };
}

/** The actor's character, right even for the acting actor after a direct `g.s.player` swap. */
export function charOf(g: Game, a: Actor): PlayerState {
  return a === g.actor ? g.s.player : a.ch;
}
