// S2.1 (docs/SERVER.md "S2"): the realm runs on the server, behind a flag (`realm` in the config, `HM_REALM=1`; off by
// default). One authoritative realm `Game` in Node on the Realm 2.0 map (the big config, `realm2Realm()`), ticking at
// a fixed rate on the server's clock.
//
// - Boot (after the server listens, so `/status` and the health check answer meanwhile): the realm's saved state, the
//   plan in that state, every chunk's record and portals (`warmUp`, in slices of ~50 ms between which the server
//   serves), then the `Game` over a `RealmGameWorld` that keeps every chunk (no byte budget on the server).
// - The awake area follows the players' positions (`RealmGameWorld.interest`); with nobody in, no chunk is awake and a
//   tick costs next to nothing (the realm's time still runs: camps and regional elites come back on their timers).
// - Per-tick budgets: path intents are planned and refined (BigWorld `planPath`, piece by piece) until `PATH_BUDGET_MS`
//   is spent, the rest wait for the next tick; cold chunks are made one a tick (`WAKE_PER_TICK`) beyond the ones under
//   the players (after the warm-up every chunk is warm, so this only bites with `warm: 'none'`).
// - Persistence under `realms/<id>/` with the storage's atomic gzip writes: `state` (the realm: woven lands, built
//   works, lit beacons, regional elites' and camps' timers by the realm's own ids, and the realm's `GameState` without
//   its player: ruins, cairns and places, the clock) and `players/<pid>` (a character with its position). Saved every
//   `SAVE_EVERY_S` and on close; read at boot. Both carry a version and a migration hook (`REALM_MIGRATIONS`,
//   `PLAYER_MIGRATIONS`); the character also runs through the game's own save migrations (save.ts `migrate`).
// S2.2: intents (`intent`: walk, attack, gather, loot, use a site, abilities, consumables), validated here (range,
// ownership; the Game keeps its own cooldowns and level checks), and the acting player's events gathered for their
// view (`takeEvents`); the view itself (wire.ts `ViewEncoder`) and the sockets live in `server/realmws.ts`.
// S2.3: the panels' ops (`op`: craft, trade, equip, stash, market... src/game/ops.ts), checked and run on the realm's
// Game; the realm's GameState the panels show (`mirror`: season, world boss, market, contracts, the explored mask); a
// name chosen at first join (unique in the realm: `realms/<id>/names`); the explored mask saved with the character.
// Not yet (S3): several players at once.
import { performance } from 'node:perf_hooks';
import { Game, type ChatMsg } from '../src/game/game';
import { FORWARD_EVENTS, VIEW_R, checkName, type Intent } from '../src/game/realm/wire';
import { OPS, opArgs, opAt, opSame, type OpDef } from '../src/game/ops';
import { freeSeat } from '../src/game/socialops';
import { socialView } from '../src/game/socialview';
import { MAT } from '../src/data/items';
import { RealmPlan } from '../src/game/realm/plan';
import { BigWorld, realm2Realm } from '../src/game/realm/bigworld';
import { CN } from '../src/game/realm/chunkstore';
import { HARNESS_START, RealmGameWorld } from '../src/game/realm/harness';
import type { PathPlan } from '../src/game/realm/bigworld';
import { REALM2_BEACONS, REALM2_REGIONS, REALM2_WORKS, type RegionId } from '../src/data/realm2';
import { memoryOnly, migrate, newGame, saveJson } from '../src/game/save';
import { SAVE_VERSION, type GameState, type PlayerState } from '../src/game/state';
import type { RealmConfig } from '../src/game/realm';
import { DataFormatError, type Storage } from './storage';

/** The realm document's format (`realms/<id>/state`); a newer one is refused (never overwritten). */
export const REALM_DOC_VERSION = 1;
/** A player document's format (`realms/<id>/players/<pid>`). */
export const PLAYER_DOC_VERSION = 1;
/** The realm's names document (`realms/<id>/names`): every character's name, for uniqueness. */
export const NAMES_DOC_VERSION = 1;
/** Ticks a second of the realm's fixed step. */
export const REALM_HZ = 20;
/** Path work a tick may spend (planning and refining players' walks); the rest waits for the next tick. */
export const PATH_BUDGET_MS = 4;
/** Seconds between periodic saves of the realm and its players. */
export const SAVE_EVERY_S = 60;
/** The boot's warm-up yields to the server's other work after this many milliseconds. */
export const BOOT_SLICE_MS = 50;
/** Tick durations kept for the `/status` numbers (the last 30 s at 20 Hz). */
export const TICK_WINDOW = 600;
/** A tick late by this many steps drops the backlog (a paused or starved process never replays minutes at once). */
export const MAX_BEHIND = 10;
/** Errors in a row that stop the tick loop (the realm is then `failed`; its last good save stays on disk). */
export const MAX_TICK_ERRORS = 10;
/** Targets of an intent (a monster, a node, loot, a site) must be this near the player (their view's area). */
export const ACT_RANGE = VIEW_R;
/** Events kept for the acting player between two sends (beyond: the oldest go). */
export const MAX_EVENTS = 256;

/**
 * Migrations of the realm document: `REALM_MIGRATIONS[n]` upgrades a doc from version n to n + 1. Never edit a
 * released one; add the next. (Version 1 is the first: none yet.)
 */
export const REALM_MIGRATIONS: Record<number, (doc: Record<string, unknown>) => void> = {};
/** Migrations of a player document, same rules. The character inside also runs through save.ts `migrate`. */
export const PLAYER_MIGRATIONS: Record<number, (doc: Record<string, unknown>) => void> = {};

/** `realms/<id>/state`. */
export interface RealmDoc {
  v: number;
  id: string;
  seed: number;
  genVersion: number;
  /** Woven lands, built works, lit beacons (RealmPlan.state). */
  plan: { woven: RegionId[]; built: string[]; lit: string[] };
  /** Game times by the realm's own ids (chunk * 256 + n): regional elites away until, camps held until. */
  timers: { elites: [number, number][]; camps: [number, number][] };
  /** The game's rng, so a restart goes on with the same rolls. */
  rng: number;
  /** The realm's GameState without its player (save.ts `saveJson` form; `SAVE_VERSION` inside). */
  world: Record<string, unknown>;
}

/** `realms/<id>/players/<pid>`. */
export interface PlayerDoc {
  v: number;
  id: string;
  /** The character (position included, `x`, `y`), in the GameState's `SAVE_VERSION`. */
  character: PlayerState;
  saveVersion: number;
  /** S2.3: the character's world-map memory (GameState.realm2.explored, base64; optional: none yet). */
  explored?: string;
}

/** S2.3: a join that needs a name first (a new character), or whose name cannot be taken. */
export class NameError extends Error {
  constructor(readonly why: 'name' | 'short' | 'chars' | 'taken') {
    super(`name: ${why}`);
  }
}

/** S2.3: an op's answer: null when done, else a refusal code (and the game's words for it, if any). */
export interface OpAnswer {
  err: string | null;
  msg?: string;
}

/** A player in the realm. TODO(S3): a context per player (path, target, action, cooldowns), not `Game.p`'s. */
interface PlayerCtx {
  id: string;
  character: PlayerState;
  joinedAt: number;
  /** The explored mask (GameState.realm2.explored) while they are out of the Game. */
  explored?: string;
}

/** A queued walk: planned on the first slice of budget, refined piece by piece after. */
interface PathJob {
  pid: string;
  tx: number;
  ty: number;
  plan: PathPlan | null;
  started: boolean;
}

export interface RealmOptions {
  storage: Storage;
  log: (line: string) => void;
  /** The realm's id: its folder `realms/<id>/` (lowercase, as a document name segment). */
  id?: string;
  /** The realm's config (seed): `realm2Realm()` by default. */
  config?: RealmConfig;
  hz?: number;
  /** Boot warm-up: every chunk with portals (the server), or none (chunks made as players walk; tests). */
  warm?: 'all' | 'none';
  saveEveryS?: number;
  pathBudgetMs?: number;
  /** Wall clock (ms): the loop's schedule and save times. */
  now?: () => number;
  /** Start the fixed-rate loop once booted (default true; tests call `tick()` themselves). */
  loop?: boolean;
  /** A tick or a save failed (the server files it as a server report). */
  onError?: (e: unknown) => void;
}

export type RealmState = 'booting' | 'running' | 'stopping' | 'stopped' | 'failed';

/** The `/status` tick block with a realm (numbers only). */
export interface RealmTickStatus {
  hz: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  /** Ticks over their step (1000 / hz ms), since boot. */
  overruns: number;
  ticks: number;
  /** Steps dropped because the loop fell behind (MAX_BEHIND). */
  dropped: number;
  awakeChunks: number;
  monsters: number;
  /** S2.2: the views' work after a tick (encoding and sending), mean and max over the window. */
  sendMeanMs: number;
  sendMaxMs: number;
}

/** The `/status` realm block (numbers and states only, spoiler-free). */
export interface RealmStatus {
  state: RealmState;
  /** Boot progress (chunks warmed of all), then the boot's cost. */
  boot: { chunks: number; of: number; ms: number; warmMs: number; planMs: number };
  chunks: { made: number; awake: number; kB: number };
  players: number;
  /**
   * S3.1b: player reads made in the Game's realm phases since boot (`Game.strayP`): code that still reads "the player"
   * where no player acts. Grows every tick until the S3 sweeps and S3.2-S3.12 convert it; S3.14 asserts 0.
   */
  strayP: number;
  /** Realm time (game seconds). */
  timeS: number;
  saves: { count: number; lastAgoS: number | null; lastMs: number; failures: number };
  paths: { queued: number; planned: number; pieces: number; deferred: number };
  /** S2.2: intents taken and refused since boot. */
  intents: { ok: number; refused: number };
  /** S2.3: ops taken and refused since boot. */
  ops: { ok: number; refused: number };
}

const DOC_SEGMENT = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** A slice of the warm-up: every chunk, row by row, yielding between slices. */
const yieldTurn = () => new Promise<void>((ok) => setImmediate(ok));

/** The realm document, upgraded to this build's version (throws `DataFormatError` on a newer one). */
export function migrateRealmDoc(raw: unknown): RealmDoc {
  if (!raw || typeof raw !== 'object') throw new Error('realm document: not an object');
  const doc = raw as Record<string, unknown>;
  let v = Number.isInteger(doc.v) ? (doc.v as number) : 1;
  if (v > REALM_DOC_VERSION) throw new DataFormatError(`the realm document is version ${v}, newer than this build reads (${REALM_DOC_VERSION})`);
  while (v < REALM_DOC_VERSION) {
    REALM_MIGRATIONS[v]?.(doc);
    v++;
  }
  doc.v = v;
  const plan = (doc.plan ?? {}) as Partial<RealmDoc['plan']>;
  const timers = (doc.timers ?? {}) as Partial<RealmDoc['timers']>;
  const pairs = (a: unknown) => (Array.isArray(a) ? a.filter((p): p is [number, number] => Array.isArray(p) && Number.isInteger(p[0]) && Number.isFinite(p[1])) : []);
  const ids = (a: unknown, known: Set<string>) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && known.has(x)) : []);
  return {
    v,
    id: String(doc.id ?? ''),
    seed: Number(doc.seed) >>> 0,
    genVersion: Number(doc.genVersion) || 0,
    // content ids never change once released; an unknown one (a doc from a later build's content) is dropped, never fatal
    plan: {
      woven: ids(plan.woven, new Set(REALM2_REGIONS.map((r) => r.id))) as RegionId[],
      built: ids(plan.built, new Set(REALM2_WORKS.map((w) => w.id))),
      lit: ids(plan.lit, new Set(REALM2_BEACONS.map((b) => b.id))),
    },
    timers: { elites: pairs(timers.elites), camps: pairs(timers.camps) },
    rng: Number(doc.rng) >>> 0,
    world: doc.world && typeof doc.world === 'object' ? (doc.world as Record<string, unknown>) : {},
  };
}

/** A player document, upgraded; its character through the game's save migrations. */
export function migratePlayerDoc(raw: unknown): PlayerDoc {
  if (!raw || typeof raw !== 'object') throw new Error('player document: not an object');
  const doc = raw as Record<string, unknown>;
  let v = Number.isInteger(doc.v) ? (doc.v as number) : 1;
  if (v > PLAYER_DOC_VERSION) throw new DataFormatError(`a player document is version ${v}, newer than this build reads (${PLAYER_DOC_VERSION})`);
  while (v < PLAYER_DOC_VERSION) {
    PLAYER_MIGRATIONS[v]?.(doc);
    v++;
  }
  // the character alone through save.ts's migrations (they fill and repair a whole GameState; the rest is dropped)
  const s = migrate({ version: Number(doc.saveVersion) || SAVE_VERSION, seed: 0, time: 0, player: doc.character });
  const out: PlayerDoc = { v, id: String(doc.id ?? ''), character: s.player, saveVersion: SAVE_VERSION };
  if (typeof doc.explored === 'string' && doc.explored.length <= 4096) out.explored = doc.explored;
  return out;
}

export class RealmHost {
  readonly id: string;
  readonly config: RealmConfig;
  readonly hz: number;
  state: RealmState = 'booting';
  game!: Game;
  world!: RealmGameWorld;
  big!: BigWorld;
  readonly boot = { chunks: 0, of: CN * CN, ms: 0, warmMs: 0, planMs: 0 };

  private readonly o: RealmOptions;
  private readonly now: () => number;
  /** TODO(S3): several players at once; S2 has one acting player (`Game.p`) at a time. */
  private readonly players = new Map<string, PlayerCtx>();
  private acting: string | null = null;
  /** How many times a player joined again while already acting (a leave's save in flight checks it). */
  private rejoined = new Map<string, number>();
  /** The stand-in character while nobody plays (never saved; nothing is awake round it). */
  private keeper!: PlayerState;
  private jobs: PathJob[] = [];
  private readonly paths = { planned: 0, pieces: 0, deferred: 0 };
  private readonly durations = new Float64Array(TICK_WINDOW);
  private tickCount = 0;
  private overruns = 0;
  private dropped = 0;
  private tickErrors = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nextAt = 0;
  private lastSaveAt = 0;
  private saving: Promise<void> | null = null;
  private readonly saves = { count: 0, lastAt: 0, lastMs: 0, failures: 0 };
  /** S2.2: the acting player's events since their view last took them (toasts, chat, sfx, the station opened...). */
  private events: unknown[] = [];
  /** S2.2: counts the game's character events (bags, gear, xp, gold, a death): a view patches the character after. */
  touches = 0;
  /** S2.2: called after every tick (the views send from here); its cost is kept apart from the tick's. */
  readonly afterTick = new Set<(tick: number) => void>();
  private readonly sendDurations = new Float64Array(TICK_WINDOW);
  private sendCount = 0;
  private readonly intents = { ok: 0, refused: 0 };
  /** S2.3: ops taken and refused since boot. */
  private readonly opsCount = { ok: 0, refused: 0 };
  /** S2.3: toasts the Game said (an op that changed nothing but said why is `said`, not `refused`). */
  private toasts = 0;
  /** S2.3: every character's name in the realm, lowercased, to its player id. */
  private names = new Map<string, string>();
  private aborted = false;
  private booting: Promise<void> | null = null;
  private closing: Promise<void> | null = null;

  private constructor(o: RealmOptions) {
    this.o = o;
    this.id = o.id ?? 'realm2';
    if (!DOC_SEGMENT.test(this.id)) throw new Error(`realm id '${this.id}' is not a document name`);
    this.config = o.config ?? realm2Realm();
    this.hz = o.hz ?? REALM_HZ;
    this.now = o.now ?? Date.now;
  }

  /** Boots the realm (see the header); resolves once it ticks. `close()` during the boot stops it. */
  static async open(o: RealmOptions): Promise<RealmHost> {
    const host = new RealmHost(o);
    await (host.booting = host.start());
    return host;
  }

  /** The host before its boot (the server shows `booting` meanwhile), then `ready` resolves when it runs. */
  static begin(o: RealmOptions): { host: RealmHost; ready: Promise<void> } {
    const host = new RealmHost(o);
    return { host, ready: (host.booting = host.start()) };
  }

  private get dt(): number {
    return 1 / this.hz;
  }

  private async start(): Promise<void> {
    const { log, storage } = this.o;
    const t0 = performance.now();
    try {
      const read = await storage.readDoc(`realms/${this.id}/state`);
      const doc = read ? migrateRealmDoc(read.doc) : null;
      if (doc && (doc.seed !== this.config.seed >>> 0 || doc.genVersion !== this.config.genVersion))
        throw new DataFormatError(`the realm '${this.id}' was made on seed ${doc.seed} gen ${doc.genVersion}, not ${this.config.seed} gen ${this.config.genVersion}`);
      log(doc ? `realm ${this.id}: loading (saved rev ${read!.rev})` : `realm ${this.id}: new realm on seed ${this.config.seed}`);
      const names = await storage.readDoc<{ v?: number; names?: Record<string, unknown> }>(`realms/${this.id}/names`);
      for (const [k, v] of Object.entries(names?.doc?.names ?? {})) if (typeof v === 'string') this.names.set(k, v);

      const cfg = this.config;
      const tp = performance.now();
      const plan = new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }, doc?.plan);
      this.big = new BigWorld(plan, cfg); // no byte budget: the server keeps every chunk
      this.boot.planMs = performance.now() - tp;
      await yieldTurn();

      const tw = performance.now();
      if (this.o.warm !== 'none') await this.warmUp();
      else this.boot.of = 0;
      this.boot.warmMs = performance.now() - tw;
      if (this.aborted) return;

      const world = new RealmGameWorld(this.big, HARNESS_START);
      this.world = world;
      for (const [rid, t] of doc?.timers.elites ?? []) world.restoredElites.set(rid, t);
      for (const [rid, t] of doc?.timers.camps ?? []) world.restoredCamps.set(rid, t);
      const s = this.realmState(doc, world);
      world.onCampTimer = (k, until) => void ((s.camps ??= {})[k] = until);
      world.interest = () => this.points();
      this.keeper = s.player;
      this.game = new Game(s, (cfg.seed ^ Math.floor(s.time)) >>> 0, cfg, world);
      if (doc) this.game.r.state = doc.rng;
      this.listen(this.game);
      this.boot.ms = performance.now() - t0;
      const m = process.memoryUsage();
      log(
        `realm ${this.id}: ready in ${(this.boot.ms / 1000).toFixed(1)} s (plan ${Math.round(this.boot.planMs)} ms, warm-up ${Math.round(this.boot.warmMs)} ms, ` +
          `${this.big.store.size} chunks, ${Math.round(this.big.store.bytes / 1024)} kB), heap ${Math.round(m.heapUsed / 1048576)} MB, rss ${Math.round(m.rss / 1048576)} MB, ${this.hz} Hz`,
      );
      this.state = 'running';
      this.lastSaveAt = this.now();
      if (this.o.loop !== false && !this.aborted) this.schedule(true);
    } catch (e) {
      this.state = 'failed';
      log(`error: realm ${this.id} failed to boot: ${(e as Error)?.message ?? e}`);
      throw e;
    }
  }

  /** Every chunk's record and portals, in slices (the event loop turns between them). */
  private async warmUp(): Promise<void> {
    const log = this.o.log;
    const all = CN * CN;
    let next = 0;
    let at = performance.now();
    const t0 = at;
    while (next < all && !this.aborted) {
      // a slice: chunks until BOOT_SLICE_MS has passed (each ~8 ms cold, with its portals)
      const sliceStart = performance.now();
      while (next < all && performance.now() - sliceStart < BOOT_SLICE_MS) this.big.warmUp({ ids: [next++], portals: true, dropLabels: false });
      this.boot.chunks = next;
      const t = performance.now();
      if (t - at >= 1000 || next === all) {
        at = t;
        log(`realm ${this.id}: warm-up ${next}/${all} chunks, ${Math.round(t - t0)} ms, ${Math.round(this.big.store.bytes / 1024)} kB`);
      }
      await yieldTurn();
    }
    // the district label cache is only needed to make chunks: every one is made, drop it
    if (!this.aborted) this.big.warmUp({ ids: [], dropLabels: true });
  }

  /** The realm's GameState: the saved one with the keeper as its player, or a new one. */
  private realmState(doc: RealmDoc | null, world: RealmGameWorld): GameState {
    const keeper = newGame('Keeper', this.config.seed).player;
    keeper.x = world.startAt.x;
    keeper.y = world.startAt.y;
    const s = doc && Object.keys(doc.world).length ? migrate({ ...doc.world, player: keeper }) : newGame('Keeper', this.config.seed);
    s.player = keeper;
    delete s.realm2; // the explored mask is the character's (their own document)
    // the realm's timers by index are re-made from `timers` as camps wake (indices are per session)
    delete s.camps;
    memoryOnly(s);
    return s;
  }

  // ------------------------------------------------------------------ players (S2: one at a time)
  /** The points the awake area follows: every player's position (none: nothing is awake). */
  points(): [number, number][] {
    // TODO(S3): every player's own position; in S2 the one player is `Game.p`
    return this.acting ? [[this.game.p.x, this.game.p.y]] : [];
  }

  /** The acting player's id, if any. */
  get player(): string | null {
    return this.acting;
  }

  /**
   * A player comes in: their saved character (or a new one at the start hub) becomes the acting player. S2 has one
   * at a time: another player is refused until they leave. TODO(S3): a player id maps to its own context.
   */
  async join(pid: string, name?: string): Promise<PlayerState> {
    if (!DOC_SEGMENT.test(pid)) throw new Error('bad player id');
    if (this.state !== 'running') throw new Error(`the realm is ${this.state}`);
    if (this.acting === pid) {
      // back while a leave of theirs is still saving (a dropped socket and its quick reconnect): the leave stands down
      this.rejoined.set(pid, (this.rejoined.get(pid) ?? 0) + 1);
      return this.game.p;
    }
    if (this.acting) throw new Error('one player at a time until S3');
    const read = await this.o.storage.readDoc(`realms/${this.id}/players/${pid}`);
    let ch: PlayerState;
    let explored: string | undefined;
    if (read) {
      const d = migratePlayerDoc(read.doc);
      ch = d.character;
      explored = d.explored;
    } else {
      // S2.3: a new character needs a name, valid and not taken by another player of the realm
      if (name === undefined) throw new NameError('name');
      const c = checkName(name);
      if ('why' in c) throw new NameError(c.why);
      const owner = this.names.get(c.name.toLowerCase());
      if (owner && owner !== pid) throw new NameError('taken');
      if (this.acting) throw new Error('one player at a time until S3');
      this.names.set(c.name.toLowerCase(), pid);
      await this.o.storage.writeDoc(`realms/${this.id}/names`, { v: NAMES_DOC_VERSION, names: Object.fromEntries(this.names) });
      ch = newGame(c.name).player;
      ch.x = this.world.startAt.x;
      ch.y = this.world.startAt.y;
    }
    if (this.acting) throw new Error('one player at a time until S3');
    if (!this.world.walkable(Math.floor(ch.x), Math.floor(ch.y))) {
      ch.x = this.world.startAt.x;
      ch.y = this.world.startAt.y;
    }
    this.players.set(pid, { id: pid, character: ch, joinedAt: this.now(), explored });
    this.acting = pid;
    this.swapPlayer(ch, explored);
    return ch;
  }

  /** Whether a player already has a character here (a new one is asked for a name first). */
  async hasCharacter(pid: string): Promise<boolean> {
    if (!DOC_SEGMENT.test(pid)) return false;
    if (this.players.has(pid)) return true;
    return !!(await this.o.storage.readDoc(`realms/${this.id}/players/${pid}`));
  }

  /** A player leaves: their character is saved, the keeper stands in (nothing stays awake). */
  async leave(pid: string): Promise<void> {
    const ctx = this.players.get(pid);
    if (!ctx) return;
    if (this.acting === pid) ctx.explored = this.game.s.realm2?.explored;
    const back = this.rejoined.get(pid) ?? 0;
    await this.savePlayer(ctx);
    // they came back (join) while the save was under way: they are still playing
    if ((this.rejoined.get(pid) ?? 0) !== back) return;
    this.rejoined.delete(pid);
    this.players.delete(pid);
    if (this.acting === pid) {
      this.acting = null;
      this.jobs = [];
      this.events = [];
      this.swapPlayer(this.keeper);
    }
  }

  /** The Game's acting character becomes `ch` (S2: its runtime state, path, action and targets, starts afresh). */
  private swapPlayer(ch: PlayerState, explored?: string) {
    const g = this.game;
    // S2.4: the seat's party and the offers made to it stay with the one who leaves it
    freeSeat(g);
    g.s.player = ch;
    // the character's own map memory (the keeper has none)
    if (explored) g.s.realm2 = { explored };
    else delete g.s.realm2;
    g.path = [];
    g.action = null;
    g.keys = { x: 0, y: 0 };
    g.openStation = null;
    g.cooldowns = {};
    g.potionCdUntil = 0;
    g.buffs.trance = 0;
    for (const m of g.monsters) if (m.target === 'player') m.target = null;
    g.recalc();
  }

  // ------------------------------------------------------------------ S2.2: intents and events
  /** The game's events that the acting player's view forwards (S2: every event is the acting player's). */
  private listen(g: Game) {
    const push = (e: unknown[]) => {
      if (!this.acting) return;
      this.events.push(e);
      if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
    };
    for (const name of FORWARD_EVENTS) g.on(name, (...a: unknown[]) => push(['e', name, ...a.map((v) => (v === undefined ? 0 : v))]));
    for (const name of ['inv', 'equip', 'levelup', 'gold', 'xp', 'death'] as const) g.on(name, () => this.touches++);
    g.on('chat', (m: ChatMsg) => push(['c', m.from, m.text, m.kind, m.color ?? 0]));
    g.on('toast', () => this.toasts++);
    // the station opened (by its door tile) or closed
    g.on('station', (st: { x: number; y: number } | null) => push(st ? ['o', st.x, st.y] : ['o']));
  }

  /** The acting player's events since the last call (their view sends them). */
  takeEvents(pid: string): unknown[] {
    if (pid !== this.acting || !this.events.length) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  /** The realm's site state a view mirrors: the plan's (woven, built, lit), camps held, ruins, places, works. */
  siteState(): Record<string, unknown> {
    const s = this.game.s;
    return { plan: this.big.plan.state(), camps: s.camps ?? null, ruins: s.ruins ?? null, places: s.places ?? null, works: s.works ?? null };
  }

  /**
   * S2.3: the realm's GameState a view mirrors where the panels show it (sent when it changes, about once a second):
   * the season, the world boss, the market (book, listings, mailbox, history), the contracts board, the rift, the
   * character's explored mask; S2.4: the guilds and the acting player's social view (party, its invite, names).
   * TODO(S3): the mailbox and the mask per player.
   */
  mirrorState(): Record<string, unknown> {
    const s = this.game.s;
    return {
      season: s.season ?? null,
      worldBoss: s.worldBoss ?? null,
      market: s.market,
      contracts: s.contracts,
      rift: s.rift,
      realm2: s.realm2 ?? null,
      // S2.4: the guild tab reads the realm's guilds; the party frame and invite card the acting player's social view
      guilds: s.guilds ?? null,
      social: this.acting ? socialView(this.game) : null,
    };
  }

  /** The last chat lines (a snapshot gives them to a view that joins). */
  chatTail(n = 40): unknown[] {
    return this.game.chat.slice(-n).map((m) => [m.t, m.from, m.text, m.kind, m.color ?? 0]);
  }

  /**
   * S2.3: a player's op (src/game/ops.ts): the acting player's only; its arguments checked for shape and against the
   * character (slots in range, holding what the client saw), where the player stands, then run on the realm's Game
   * with the Game's own checks (gold, levels, recipes, stations). The answer: null when it did something, else why.
   */
  op(pid: string, name: unknown, args: unknown, x?: unknown): OpAnswer {
    const r = this.runOp(pid, name, args, x);
    if (r.err) this.opsCount.refused++;
    else this.opsCount.ok++;
    return r;
  }

  private runOp(pid: string, name: unknown, raw: unknown, x: unknown): OpAnswer {
    if (pid !== this.acting || this.state !== 'running') return { err: 'not_in' };
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(OPS, name)) return { err: 'bad' };
    const def = (OPS as Record<string, OpDef>)[name];
    if (def.solo) return { err: 'solo' };
    const g = this.game;
    const args = opArgs(def, raw, g);
    if (!args) return { err: 'bad' };
    if (!opSame(def, args, x, g)) return { err: 'moved' };
    if (!opAt(def, g)) return { err: 'range' };
    const before = JSON.stringify(g.p);
    const action = g.action;
    const toasts = this.toasts;
    const touches = this.touches;
    let ret: unknown;
    try {
      ret = def.run(g, ...args);
    } catch (e) {
      this.o.log(`error: realm op ${name}: ${(e as Error)?.message ?? e}`);
      this.o.onError?.(e);
      this.touches++;
      return { err: 'bad' };
    }
    // whatever it did, the character's patch goes out with the next send
    this.touches++;
    if (def.ok) {
      const why = def.ok(ret);
      // 'said' only when the game really toasted; else the client toasts the game's words (`msg`) itself (S2.4)
      if (why) return { err: why === 'said' && this.toasts === toasts ? 'refused' : why, msg: def.msg?.(ret) };
      return { err: null };
    }
    // no answer to read: it did something if the character, the action or the game's own events changed
    if (g.action !== action || this.touches !== touches + 1 || JSON.stringify(g.p) !== before) return { err: null };
    return { err: this.toasts !== toasts ? 'said' : 'refused' };
  }

  /**
   * A player's intent, validated: it must be the acting player's; a target must exist, be alive and lie within
   * ACT_RANGE; a slot must hold something usable. Cooldowns, levels and reach are the Game's own checks (it walks the
   * player over first). Returns null when taken, else a short reason code.
   */
  intent(pid: string, it: Intent): string | null {
    const r = this.runIntent(pid, it);
    if (r) this.intents.refused++;
    else this.intents.ok++;
    return r;
  }

  private runIntent(pid: string, it: Intent): string | null {
    if (pid !== this.acting || this.state !== 'running') return 'not_in';
    const g = this.game;
    const p = g.p;
    const near = (x: number, y: number) => Math.abs(x - p.x) <= ACT_RANGE && Math.abs(y - p.y) <= ACT_RANGE;
    const settle = () => {
      // a new act replaces a pending walk (the Game's own walk to the target takes over)
      this.jobs = this.jobs.filter((j) => j.pid !== pid);
      g.openStation = null;
    };
    switch (it.t) {
      case 'walk':
        if (!this.world.inBounds(Math.floor(it.x), Math.floor(it.y))) return 'range';
        g.action = null;
        g.openStation = null;
        return this.walk(pid, it.x, it.y) ? null : 'bad';
      case 'atk': {
        const m = g.monsters.find((x) => x.id === it.id);
        if (!m || m.dead) return 'gone';
        if (!near(m.x, m.y)) return 'range';
        settle();
        g.action = { type: 'attack', monster: m };
        g.path = [];
        return null;
      }
      case 'gather': {
        const tx = Math.floor(it.x);
        const ty = Math.floor(it.y);
        if (!near(tx, ty)) return 'range';
        const n = this.world.nodeOn(tx, ty);
        if (!n) return 'gone';
        settle();
        g.startGather(n);
        return g.action?.type === 'gather' ? null : 'refused';
      }
      case 'loot': {
        const l = g.loot.find((x) => x.id === it.id);
        if (!l || (!l.entry && l.gold <= 0)) return 'gone';
        if (!near(l.x, l.y)) return 'range';
        settle();
        g.action = { type: 'loot', loot: l };
        g.walkTo(Math.floor(l.x), Math.floor(l.y));
        return null;
      }
      case 'use': {
        if (!near(it.x, it.y)) return 'range';
        settle();
        return g.useSite(it.x, it.y) ? null : 'gone';
      }
      case 'ab':
        if (it.i < 0 || it.i > 3) return 'bad';
        g.useAbility(it.i);
        return null;
      case 'item': {
        // only the player's own bags, and only what can be used from them
        const e = p.inv[it.slot];
        if (it.slot < 0 || it.slot >= p.inv.length || !e || e.kind !== 'mat') return 'bad';
        const d = MAT[e.id];
        if (!d || !(d.heal || d.buff || d.edge || d.mend)) return 'bad';
        g.useConsumable(it.slot);
        return null;
      }
      case 'quaff':
        g.quickDrink();
        return null;
      case 'eat':
        g.quickEat();
        return null;
      case 'stop':
        this.jobs = this.jobs.filter((j) => j.pid !== pid);
        g.action = null;
        g.path = [];
        g.openStation = null;
        return null;
    }
  }

  /** A walk intent (S2.2's `/ws` brings them): planned and refined within the tick's path budget. */
  walk(pid: string, tx: number, ty: number): boolean {
    if (pid !== this.acting || !Number.isFinite(tx) || !Number.isFinite(ty)) return false;
    // a new walk replaces the player's last one
    this.jobs = this.jobs.filter((j) => j.pid !== pid);
    this.jobs.push({ pid, tx: Math.floor(tx), ty: Math.floor(ty), plan: null, started: false });
    return true;
  }

  /** Path work within the budget: plan the queued walks, then refine their pieces onto the walker's path. */
  private pathWork() {
    if (!this.jobs.length) return;
    const t0 = performance.now();
    const budget = this.o.pathBudgetMs ?? PATH_BUDGET_MS;
    const g = this.game;
    while (this.jobs.length && performance.now() - t0 < budget) {
      const j = this.jobs[0];
      if (!j.plan) {
        j.plan = this.big.planPath(g.p.x, g.p.y, j.tx, j.ty);
        this.paths.planned++;
        if (!j.plan) {
          this.jobs.shift();
          continue;
        }
      }
      const piece = j.plan.next();
      if (piece) {
        this.paths.pieces++;
        if (!j.started) {
          g.path = piece.slice();
          g.action = null;
          j.started = true;
        } else for (const t of piece) g.path.push(t);
      }
      if (j.plan.done) this.jobs.shift();
    }
    if (this.jobs.length) this.paths.deferred++;
  }

  // ------------------------------------------------------------------ the tick
  /** One fixed step: path work in its budget, then the game. Returns its cost in ms. */
  tick(): number {
    const t0 = performance.now();
    this.pathWork();
    this.game.update(this.dt);
    const ms = performance.now() - t0;
    this.durations[this.tickCount % TICK_WINDOW] = ms;
    this.tickCount++;
    if (ms > 1000 / this.hz) this.overruns++;
    if (this.afterTick.size) {
      const t1 = performance.now();
      for (const f of this.afterTick) f(this.tickCount);
      this.sendDurations[this.sendCount++ % TICK_WINDOW] = performance.now() - t1;
    }
    return ms;
  }

  private schedule(first = false) {
    const t = this.now();
    if (first) this.nextAt = t;
    this.timer = setTimeout(() => this.loopTurn(), Math.max(0, this.nextAt - t));
  }

  private loopTurn() {
    this.timer = null;
    if (this.state !== 'running') return;
    const step = 1000 / this.hz;
    const t = this.now();
    // behind by too many steps (the process was paused or starved): drop the backlog instead of replaying it
    if (t - this.nextAt > MAX_BEHIND * step) {
      const n = Math.floor((t - this.nextAt) / step);
      this.dropped += n;
      this.nextAt += n * step;
    }
    // the steps that are due (normally one)
    let n = 0;
    while (this.nextAt <= t && n < MAX_BEHIND) {
      try {
        this.tick();
        this.tickErrors = 0;
      } catch (e) {
        this.tickErrors++;
        this.o.log(`error: realm tick: ${(e as Error)?.message ?? e}`);
        this.o.onError?.(e);
        if (this.tickErrors >= MAX_TICK_ERRORS) {
          this.state = 'failed';
          this.o.log(`error: realm ${this.id} stopped after ${MAX_TICK_ERRORS} failed ticks in a row`);
          return;
        }
      }
      this.nextAt += step;
      n++;
    }
    if (t - this.lastSaveAt >= (this.o.saveEveryS ?? SAVE_EVERY_S) * 1000 && !this.saving) void this.save('periodic').catch(() => {});
    this.schedule();
  }

  // ------------------------------------------------------------------ persistence
  /** The realm document of right now. */
  realmDoc(): RealmDoc {
    const g = this.game;
    const world = JSON.parse(saveJson(g.s)) as Record<string, unknown>;
    delete world.player;
    delete world.camps;
    delete world.realm2; // the character's own (their document)
    return {
      v: REALM_DOC_VERSION,
      id: this.id,
      seed: this.config.seed >>> 0,
      genVersion: this.config.genVersion,
      plan: this.big.plan.state(),
      timers: this.world.savedTimers(g.s.camps, g.now),
      rng: g.r.state,
      world,
    };
  }

  /** A player's document of right now (the acting player's explored mask from the Game). */
  private playerDoc(ctx: PlayerCtx): PlayerDoc {
    if (this.acting === ctx.id) ctx.explored = this.game.s.realm2?.explored;
    const doc: PlayerDoc = { v: PLAYER_DOC_VERSION, id: ctx.id, character: JSON.parse(JSON.stringify(ctx.character)), saveVersion: SAVE_VERSION };
    if (ctx.explored) doc.explored = ctx.explored;
    return doc;
  }

  private async savePlayer(ctx: PlayerCtx) {
    await this.o.storage.writeDoc(`realms/${this.id}/players/${ctx.id}`, this.playerDoc(ctx));
  }

  /** Saves the realm and its players now (one save at a time: a second call waits for the first, then saves). */
  save(reason: string): Promise<void> {
    if (!this.game || (this.state !== 'running' && this.state !== 'stopping')) return Promise.resolve();
    const run = (this.saving ?? Promise.resolve()).catch(() => {}).then(async () => {
      const t0 = performance.now();
      this.lastSaveAt = this.now();
      try {
        // serialised in one turn (a consistent snapshot), written after
        const realm = this.realmDoc();
        const players = [...this.players.values()].map((c) => ({ c, doc: this.playerDoc(c) }));
        await this.o.storage.writeDoc(`realms/${this.id}/state`, realm);
        for (const p of players) await this.o.storage.writeDoc(`realms/${this.id}/players/${p.c.id}`, p.doc);
        this.saves.count++;
        this.saves.lastAt = this.now();
        this.saves.lastMs = performance.now() - t0;
      } catch (e) {
        this.saves.failures++;
        this.o.log(`error: realm ${this.id} save (${reason}) failed: ${(e as Error)?.message ?? e}`);
        this.o.onError?.(e);
        throw e;
      }
    });
    const tracked = run.finally(() => {
      if (this.saving === tracked) this.saving = null;
    });
    this.saving = tracked;
    return run;
  }

  /** Stops the loop and saves (a boot in progress stops where it is, saving nothing). Safe to call twice. */
  close(): Promise<void> {
    return (this.closing ??= (async () => {
      this.aborted = true;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      // a boot in progress stops at its next slice (the storage must not close under its reads)
      await this.booting?.catch(() => {});
      const was = this.state;
      if (was === 'running' || was === 'failed') {
        this.state = 'stopping';
        // a failed realm keeps its last good save: only a running one is written
        if (was === 'running') await this.save('close').catch(() => {});
        else await this.saving?.catch(() => {});
      }
      this.state = 'stopped';
    })());
  }

  // ------------------------------------------------------------------ /status
  tickStatus(): RealmTickStatus {
    const n = Math.min(this.tickCount, TICK_WINDOW);
    const xs = Array.from(this.durations.subarray(0, n)).sort((a, b) => a - b);
    const q = (p: number) => (n ? xs[Math.min(n - 1, Math.floor(p * n))] : 0);
    const mean = n ? xs.reduce((a, b) => a + b, 0) / n : 0;
    return {
      hz: this.state === 'running' ? this.hz : 0,
      meanMs: round2(mean),
      p50Ms: round2(q(0.5)),
      p95Ms: round2(q(0.95)),
      maxMs: round2(n ? xs[n - 1] : 0),
      overruns: this.overruns,
      ticks: this.tickCount,
      dropped: this.dropped,
      awakeChunks: this.world ? this.world.awakeChunks().length : 0,
      monsters: this.game ? this.game.monsters.length : 0,
      ...this.sendStats(),
    };
  }

  private sendStats() {
    const n = Math.min(this.sendCount, TICK_WINDOW);
    let sum = 0;
    let max = 0;
    for (let i = 0; i < n; i++) ((sum += this.sendDurations[i]), (max = Math.max(max, this.sendDurations[i])));
    return { sendMeanMs: round2(n ? sum / n : 0), sendMaxMs: round2(max) };
  }

  status(): RealmStatus {
    const t = this.now();
    return {
      state: this.state,
      boot: { chunks: this.boot.chunks, of: this.boot.of, ms: Math.round(this.boot.ms), warmMs: Math.round(this.boot.warmMs), planMs: Math.round(this.boot.planMs) },
      chunks: { made: this.big?.store.size ?? 0, awake: this.world ? this.world.awakeChunks().length : 0, kB: this.big ? Math.round(this.big.store.bytes / 1024) : 0 },
      players: this.players.size,
      strayP: this.game ? this.game.strayP : 0,
      timeS: this.game ? Math.floor(this.game.now) : 0,
      saves: { count: this.saves.count, lastAgoS: this.saves.lastAt ? Math.max(0, Math.floor((t - this.saves.lastAt) / 1000)) : null, lastMs: Math.round(this.saves.lastMs), failures: this.saves.failures },
      paths: { queued: this.jobs.length, ...this.paths },
      intents: { ...this.intents },
      ops: { ...this.opsCount },
    };
  }
}
