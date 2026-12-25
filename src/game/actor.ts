// S3.1a (docs/design/server-s3.md §3, "Build plan" S3.1a): the actor. `Game` was written for one player: `g.p` and
// the player's runtime fields live on the Game itself. An actor bundles one player's character, its per-player world
// state and those runtime fields, so the shared realm (S3.6) can hold several and switch between them with
// `Game.withActor`. The Game forwards `p` and every field of `ActorRuntime` to the acting actor, so the existing
// uses compile and behave unchanged. Solo: one actor (`SOLO_REF`), always acting; the save never changes.
// Type-only imports from game.ts (no runtime cycle).
import type { Game, PlayerAction, Ref } from './game';
import type { DelveRun } from './dungeon';
import type { SkillId } from '../data/skills';
import type { SeasonSave } from './seasons';
import type { GameState, Mailbox, PlayerState, Stats } from './state';
import type { WorksSave } from './works';
import type { Station } from './world';

/** The solo player's id and ref (the ref every `=== 'player'` test in the game means today). */
export const SOLO_REF = 'player';

/**
 * The per-player state the shared realm keeps apart, picked from the GameState by key (S3.3 and S3.5 add the keys,
 * docs/design/server-s3.md §3 "Per player", "Build plan S3.3"). Solo: the actor's `mine` is the GameState itself, so
 * the solo save and `SAVE_VERSION` never change; a second actor gets its own object (`newPlayerWorld`), which the
 * server (S3.6) saves in the player document. A key moves here whole: a realm-wide field inside it (`ruins.by`,
 * `outpost.tally`, `outpost.ports`, `places.stones`) is still read and written on `g.s` (solo: the same object), never through `mine`.
 * S3.3a: ruin searches and the moon's boon, the outposts found and seen, the explored mask. S3.3b: `places` (finds,
 * days, story stages, seasonal gifts, unread omens). S3.4a: `tele`, whose `p` is the player's own play data (its `b`,
 * `errors`, `sessions` and `away` are the realm's, on `g.s`), and `mailbox`, which has no key of its own in the solo save
 * (`g.s.market.mailbox`): always go through mail.ts `mailboxOf`. S3.4b: `contracts`, whose standing, titles, counts and
 * deliveries to the Moot are the player's; the board itself (`open`, `gear`, `needs`, the gatherings) is the realm's, on
 * `g.s`. Write through contracts.ts `contractsOf(mine(g))`, which makes a joiner's. S3.5a: `rivalry` (a rival's contest) and
 * `favor` (a friend's loan), whole; and two that are only a part of their key: `works` is `{ mine, own }`, their own blocks
 * (works.ts `myBlocks`) and their part in the season's work, `season` their keepsakes and flourishes (seasons.ts `ownSeason`). The rest of those two keys (blocks
 * laid, the plaque, the season, the festival) is the realm's: never `ensureWorks` / `ensureSeason` on a joiner's. S3.5b:
 * `homestead`, whole: a croft each on the one plot of ground (homestead.ts). `clay`, whole: what they dug of the clay cuts
 * (kiln.ts).
 */
export type PlayerWorldKey = 'ruins' | 'outpost' | 'realm2' | 'places' | 'tele' | 'contracts' | 'rivalry' | 'favor' | 'homestead' | 'clay';
export type PlayerWorld = Partial<Pick<GameState, PlayerWorldKey>> & {
  mailbox?: Mailbox;
  works?: Pick<WorksSave, 'mine' | 'own'>;
  season?: Pick<SeasonSave, 'keepsakes' | 'flair'>;
};

/** What a player who joins starts with: nothing searched, found or explored (every field is made on first use). */
export function newPlayerWorld(): PlayerWorld {
  return {};
}

/**
 * The acting player's own world state (solo: `g.s` itself). Per-player code reads and writes the `PlayerWorldKey`
 * fields through it (`ensureRuins(mine(g))`, `mine(g).outpost?.found`). A stray read in a realm phase, like `refOf`.
 */
export function mine(g: Game): PlayerWorld {
  g.stray();
  return g.actor.mine;
}

/**
 * Is every player below the Hollow Stair? The realm halves' gate where the solo code tested `g.delve` (S3.3 P3: the
 * same value solo), read off each runtime without acting (no stray), allocation-free (adventurers' hot paths).
 * S3.6: with nobody in the game, no: the realm goes on above ground.
 */
export function everyBelow(g: Game): boolean {
  const list = g.roster;
  if (!list.length) return false;
  for (let i = 0; i < list.length; i++) if (!list[i].rt.delve) return false;
  return true;
}

/**
 * Does any player in the game pass `test` on their own world state? For the realm's decisions that once read the one
 * player's flag (caravans to Scorchwell once it is found): solo exactly that flag. Reads without acting (no stray).
 */
export function someMine(g: Game, test: (w: PlayerWorld) => boolean): boolean {
  for (const a of g.roster) if (test(a.mine)) return true;
  return false;
}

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
  /** World time the player was last told that the bags are full (Game.tellFull: what lies there is tried every tick). */
  fullSaid: number;
}

/** Every field of `ActorRuntime`, in declaration order (Game's accessors and the forwarding test walk it). */
export const RUNTIME_KEYS = [
  'path', 'action', 'cooldowns', 'buffs', 'potionCdUntil', 'stats', 'atkTimer', 'eatTimer', 'lastHurt', 'invuln',
  'moving', 'face', 'speed', 'openStation', 'keys', 'delve', 'teleSrc', 'xpDrops', 'xpDropIn', 'fullSaid',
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
    fullSaid: -99,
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

// ---------------------------------------------------------------- S3.1b: refs and the keeper
// docs/design/server-s3.md "Build plan S3.1b". The three helpers replace every literal `'player'` in the game (the
// sweep, rules R1-R6 there): solo they are exactly `'player'` and `=== 'player'`, so the solo game never changes.

/** The keeper's id and ref: never a player's ref (`isPlayerRef` is false), never an adventurer's id (`a<n>`). */
export const KEEPER_ID = '~keeper';
export const KEEPER_REF = '~keeper';

/**
 * Is `r` a player's ref, any player's (solo `'player'`, the server's `p:<n>`), as opposed to an adventurer's id, a
 * system ref (`'camp'`, `'raid'`...) or the keeper? A classification: it never reads the acting player (sweep rule R3).
 */
export function isPlayerRef(r: string | null | undefined): boolean {
  return r === SOLO_REF || (typeof r === 'string' && r.startsWith('p:'));
}

/** The actor playing as `r` in this Game; undefined for an adventurer, a system ref, the keeper or an offline player. */
export function actorOf(g: Game, r: string | null | undefined): Actor | undefined {
  return r == null ? undefined : g.byRef.get(r);
}

/**
 * The acting actor's ref: what `'player'` meant where the code acts for the player (sweep rule R1). In a realm phase
 * with a keeper it is the keeper's (nothing is paid, nothing targets it) and it counts as a stray read.
 */
export function refOf(g: Game): Ref {
  g.stray();
  return g.actor.ref;
}

/**
 * Is `r` the acting actor's ref: what `r === 'player'` meant where the branch then reads the player (`g.p`, the
 * runtime fields, a toast or pay to them; sweep rule R2). A stray read in a realm phase, like `refOf`.
 */
export function isMe(g: Game, r: string | null | undefined): boolean {
  g.stray();
  return r === g.actor.ref;
}
