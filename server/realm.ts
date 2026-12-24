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
// S3.6b: up to MAX_PLAYERS of them: each hears their own chat, walks in turn, and answers for their own errors.
import { performance } from 'node:perf_hooks';
import { Game, type ChatMsg } from '../src/game/game';
import { L_OUT, L_PLAYER, addressee, cleanLine } from '../src/game/realm/talk';
import { FORWARD_EVENTS, VIEW_R, checkName, nameKey, realmVoice, type Intent } from '../src/game/realm/wire';
import { OPS, opArgs, opAt, opSame, type OpDef } from '../src/game/ops';
import { freeSeat } from '../src/game/socialops';
import { forgetPlayer } from '../src/game/forget';
import { LURE_ZONE } from '../src/data/itembook';
import { MAT } from '../src/data/items';
import { RealmPlan } from '../src/game/realm/plan';
import { BigWorld, realm2Realm } from '../src/game/realm/bigworld';
import { CN } from '../src/game/realm/chunkstore';
import { HARNESS_START, RealmGameWorld } from '../src/game/realm/harness';
import { startFolk } from '../src/game/realm/folk';
import { arrivalSpot } from '../src/game/realm/arrival';
import { prepareTown, townTick } from '../src/game/realm/townview';
import type { PathPlan } from '../src/game/realm/bigworld';
import { memoryOnly, migrate, newGame, saveJson } from '../src/game/save';
import { SAVE_VERSION, type GameState, type PlayerState } from '../src/game/state';
import { charOf, type Actor, type PlayerWorld } from '../src/game/actor';
import { canTake } from '../src/game/shares';
import { cutUnder } from '../src/game/kiln';
import { newId, nextIdSeq } from '../src/core/util';
import type { RealmConfig } from '../src/game/realm';
import { DataFormatError, JsonDoc, type Storage } from './storage';
import {
  BENCH_MS,
  BrokenCharacter,
  CHAT_KEEP,
  ERROR_LOG_MS,
  GRACE_MS,
  IDLE_MS,
  MAX_PLAYERS,
  NobodyThere,
  RealmFull,
  STRIKES,
  VIEW_CLEAR_MS,
  Seats,
  heardBy,
  isOut,
  newSeat,
  strike,
  type Line,
  type OutReason,
  type Seat,
  type StrikeKind,
} from './seats';
import { mirrorFor, sitesFor } from './viewer';
import {
  NAMES_DOC_VERSION,
  PLAYER_DOC_VERSION,
  REALM_DOC_VERSION,
  migrateNamesDoc,
  migratePlayerDoc,
  migrateRealmDoc,
  newCharacter,
  openPlayer,
  pickHeir,
  refFor,
  splitV1,
  type NamesDoc,
  type PlayerDoc,
  type RealmDoc,
} from './realmdocs';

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
/** Events kept for a player between two sends (beyond: the oldest go). */
export const MAX_EVENTS = 256;
/** Adds to a list that keeps its last `max`. */
const keep = <T>(list: T[], v: T, max: number) => {
  list.push(v);
  if (list.length > max) list.splice(0, list.length - max);
};

/** S2.3: a join that needs a name first (a new character), or whose name cannot be taken. */
export class NameError extends Error {
  constructor(readonly why: 'name' | 'short' | 'chars' | 'taken' | 'kept') {
    super(`name: ${why}`);
  }
}

/** S3.6c: a character cannot be deleted: there is none, they are in the realm, or `character` is not the name that was given. */
export class DeleteError extends Error {
  constructor(readonly why: 'not_found' | 'in_realm' | 'name', readonly character?: string) {
    super(`delete: ${why}`);
  }
}

/** S2.3: an op's answer: null when done, else a refusal code (and the game's words for it, if any). */
export interface OpAnswer {
  err: string | null;
  msg?: string;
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
  /** S3.6a: players at once (MAX_PLAYERS by default). */
  maxPlayers?: number;
  /** R2-live: the realm's adventurers (`startFolk`); 0 or undefined: none. */
  folk?: number;
  /** S3.6b: GRACE_MS and IDLE_MS (tests: shorter; a grace of 0: a lost connection leaves at once). */
  graceMs?: number;
  idleMs?: number;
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
  /** S3.6c: stays the server ended since boot, by reason. */
  out: Record<OutReason, number>;
  /**
   * S3.6c: the coin that came to the players who are in, over the hours they have played (their play data): `made`, the realm gave
   * it (kills, quests, the vendor...); `traded`, it came from others at the Trading Post.
   */
  faucets: { players: number; hours: number; made: number; traded: number; madePerHour: number; tradedPerHour: number };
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
  /** R2-live: adventurers in the realm, online, near a player; their errors since boot. */
  folk: { all: number; online: number; live: number; errors: number };
}

const DOC_SEGMENT = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Reasons of a player's coin (`tele.p.gold`) that are others' coin. */
const TRADED = new Set(['market sale', 'gear sale', 'mailbox']);

/** A slice of the warm-up: every chunk, row by row, yielding between slices. */
const yieldTurn = () => new Promise<void>((ok) => setImmediate(ok));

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
  /** S3.6a: who is in the realm, who has just left, who is on their way in. */
  private readonly seats: Seats;
  /** S3.6a: the register: names and public numbers, by player id. */
  private names: NamesDoc = { v: NAMES_DOC_VERSION, next: 1, who: {} };
  /** S3.6a: the number of the last save or leave (`RealmDoc.seq`). */
  private seq = 0;
  private jobs: PathJob[] = [];
  private readonly paths = { planned: 0, pieces: 0, deferred: 0 };
  private readonly durations = new Float64Array(TICK_WINDOW);
  private tickCount = 0;
  private overruns = 0;
  private dropped = 0;
  private tickErrors = 0;
  private folkErrors = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nextAt = 0;
  private lastSaveAt = 0;
  private saving: Promise<void> | null = null;
  /** S3.6a: the save waiting for the one under way (everyone who asks meanwhile shares it). */
  private nextSave: Promise<void> | null = null;
  private readonly saves = { count: 0, lastAt: 0, lastMs: 0, failures: 0 };
  /** S2.2: called after every tick (the views send from here); its cost is kept apart from the tick's. */
  readonly afterTick = new Set<(tick: number) => void>();
  private readonly sendDurations = new Float64Array(TICK_WINDOW);
  private sendCount = 0;
  /** S3.6b: the server ends a player's stay (the sockets say why, and close); called before they leave. */
  onOut: ((pid: string, why: OutReason) => void) | null = null;
  /** S3.6b: the last lines everyone heard (what a newcomer reads), and until when who was put out for errors stays out. */
  private readonly lines: Line[] = [];
  private readonly bench = new Map<string, number>();
  /** S3.6c: characters being deleted right now: nobody comes in as one. */
  private readonly deleting = new Set<string>();
  private readonly outs: Record<OutReason, number> = { broken: 0, idle: 0, revoked: 0, flood: 0 };
  /** The game's update is under way (`onActorError`). */
  private ticking = false;
  private readonly intents = { ok: 0, refused: 0 };
  /** S2.3: ops taken and refused since boot. */
  private readonly opsCount = { ok: 0, refused: 0 };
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
    this.seats = new Seats(o.maxPlayers ?? MAX_PLAYERS);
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
      const read = await this.readOwn('state');
      const from = (read?.doc as { v?: unknown } | undefined)?.v ?? 1;
      const names = (await storage.readDoc(`realms/${this.id}/names`))?.doc;
      const old = JSON.stringify([read?.doc, names]); // (the migrations change what they read)
      const doc = read ? migrateRealmDoc(read.doc) : null;
      if (doc && (doc.seed !== this.config.seed >>> 0 || doc.genVersion !== this.config.genVersion))
        throw new DataFormatError(`the realm '${this.id}' was made on seed ${doc.seed} gen ${doc.genVersion}, not ${this.config.seed} gen ${this.config.genVersion}`);
      log(doc ? `realm ${this.id}: loading (saved rev ${read!.rev})` : `realm ${this.id}: new realm on seed ${this.config.seed}`);
      this.names = migrateNamesDoc(names);
      if (doc) {
        this.seq = doc.seq;
        this.names.next = Math.max(this.names.next, doc.next);
        if (from === 1) await this.splitRealm(doc, JSON.parse(old));
        await this.unpack(doc);
      }
      const half = await this.readmit(doc);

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
      this.game = new Game(s, (cfg.seed ^ Math.floor(s.time)) >>> 0, cfg, world);
      this.game.restKeeper(s.player);
      this.game.onActorError = (a, e) => {
        const seat = this.seats.in.get(a.id);
        // (in a tick: theirs. While somebody else's op, view or join has them act: said in the log, never a strike, or a
        // hostile client that finds an op that throws as another player could put that player out)
        if (seat) this.struck(seat, this.ticking ? 'tick' : null, e, this.ticking ? 'tick' : "in another's turn");
      };
      if (doc) this.game.r.state = doc.rng;
      this.listen(this.game);
      this.people();
      // (a realm booted without its chunks, as tests do: reading the lands would make them)
      if (this.o.warm !== 'none' || this.o.folk) this.town(() => prepareTown(this.game));
      this.boot.ms = performance.now() - t0;
      const m = process.memoryUsage();
      log(
        `realm ${this.id}: ready in ${(this.boot.ms / 1000).toFixed(1)} s (plan ${Math.round(this.boot.planMs)} ms, warm-up ${Math.round(this.boot.warmMs)} ms, ` +
          `${this.big.store.size} chunks, ${Math.round(this.big.store.bytes / 1024)} kB), heap ${Math.round(m.heapUsed / 1048576)} MB, rss ${Math.round(m.rss / 1048576)} MB, ${this.hz} Hz`,
      );
      this.state = 'running';
      this.lastSaveAt = this.now();
      // the split of an S2 realm is on disk before anyone plays on it (one write: all of it, or none)
      if (doc && from === 1) await this.save('split');
      // S3.6c: (a deletion the last stop cut short; and an older `state` put back may still know somebody deleted since)
      for (const { n } of this.names.gone ?? []) forgetPlayer(this.game, refFor(n));
      if (half.length) await this.finishDeleting(half);
      if (this.o.loop !== false && !this.aborted) this.schedule(true);
    } catch (e) {
      this.state = 'failed';
      log(`error: realm ${this.id} failed to boot: ${(e as Error)?.message ?? e}`);
      log(
        `realm ${this.id}: nobody can play in it for now; its saved files were left as they were. What to do: stop the server and start it once more; if this line comes back, ` +
          'stop it and put back the newest backup made while it still worked (npm run server:move -- import <backup folder> --force; the present data folder is moved aside, not deleted), or ask for help with this log. ' +
          'If the reason above says "newer than this build", start the newer version of the server instead. Delete nothing.',
      );
      throw e;
    }
  }

  /** R2-live (docs/design/r2-live.md §7): the realm's adventurers, when asked for; if they cannot begin, it runs without them. */
  private people(): void {
    const n = this.o.folk;
    if (!n) return;
    const g = this.game;
    // a realm peopled for the first time: the whole of its state as it was, should the peopling fail half way (players'
    // orders, listings, contracts and the clock are in it)
    const before = g.s.agents.length ? null : structuredClone({ ...g.s, player: undefined });
    g.sim.onFolkError = (where, e) => {
      this.folkErrors++;
      this.o.log(`error: realm ${where}: ${(e as Error)?.message ?? e}`);
      this.o.onError?.(e);
    };
    try {
      startFolk(g, n);
    } catch (e) {
      g.sim.folk = null;
      if (before) {
        const s = g.s as unknown as Record<string, unknown>;
        for (const k of Object.keys(s)) if (!(k in before)) delete s[k];
        Object.assign(s, before, { player: s.player });
      }
      this.o.log(`error: realm ${this.id}: its adventurers could not begin: ${(e as Error)?.message ?? e}`);
      return;
    }
    this.o.log(`realm ${this.id}: ${g.s.agents.length} adventurers (${g.sim.onlineCount()} online)`);
  }

  /** What the drawn town does (townview.ts): an error in it is said in the log, and never the tick's nor the boot's. */
  private town(work: () => void): void {
    try {
      work();
    } catch (e) {
      this.o.log(`error: realm ${this.id}: the town: ${(e as Error)?.message ?? e}`);
      this.o.onError?.(e);
    }
  }

  private folkStatus(): RealmStatus['folk'] {
    const sim = this.game?.sim;
    const on = sim?.folk ? sim.online() : [];
    return { all: this.game?.s.agents.length ?? 0, online: on.length, live: on.filter((a) => sim.folk!.live(a)).length, errors: this.folkErrors };
  }

  /**
   * S3.6a: an S2 realm (one player's world and the realm's in one): the player's half goes to the one who played it. The
   * documents as they were (`state`, `names`) are kept under `v1/`, for good: a document's older versions go after a few saves.
   */
  private async splitRealm(doc: RealmDoc, [state, names]: [unknown, unknown]) {
    const { storage, log } = this.o;
    const docs: PlayerDoc[] = [];
    const old: [string, unknown][] = [['state', state]];
    if (names) old.push(['names', names]);
    for (const pid of await storage.listDocs(`realms/${this.id}/players`)) {
      // (one that cannot be read stops the boot with nothing written: it could be the one who played, and the split is for good)
      const read = await this.readOwn(`players/${pid}`);
      if (!read) continue;
      old.push([`players/${pid}`, JSON.parse(JSON.stringify(read.doc))]);
      docs.push(migratePlayerDoc(read.doc, pid));
    }
    for (const [name, raw] of old) await storage.writeDoc(`realms/${this.id}/v1/${name}`, raw);
    const heir = pickHeir(docs);
    if (heir) {
      heir.n = this.register(heir.id, String(heir.character?.name ?? ''), heir.n);
      heir.seq = ++this.seq;
      doc.carry[heir.id] = heir;
    }
    splitV1(doc.world, heir);
    log(`realm ${this.id}: split into the realm and ${docs.length} character(s)${heir ? `, its one player's world to ${heir.id}` : ''}`);
  }

  /** S3.6a: the characters the realm's document carries that are newer than their own (a crash between the two). */
  private async unpack(doc: RealmDoc) {
    for (const [pid, d] of Object.entries(doc.carry)) {
      if (!DOC_SEGMENT.test(pid)) continue;
      const own = (await this.o.storage.readDoc<{ seq?: unknown }>(`realms/${this.id}/players/${pid}`))?.doc;
      const seq = Number(own?.seq) || 0;
      this.seq = Math.max(this.seq, seq, Number(d.seq) || 0);
      if ((!own || (Number(d.seq) || 0) > seq) && !this.tombOf(pid, d.n)) this.seats.parked.set(pid, d);
    }
    const n = this.seats.parked.size;
    if (n) this.o.log(`realm ${this.id}: ${n} character(s) taken from the realm's own document (theirs is older or not there)`);
  }

  /** A document of this realm; null when there is none. One that is there and cannot be read throws: nobody starts anew over it. */
  private async readOwn(name: string) {
    const full = `realms/${this.id}/${name}`;
    const read = await this.o.storage.readDoc(full);
    const at = full.lastIndexOf('/');
    if (!read && (await this.o.storage.listDocs(full.slice(0, at))).includes(full.slice(at + 1))) throw new Error(`${full} is damaged and has no older version`);
    return read;
  }

  /**
   * S3.6a: characters the register does not know (it was lost, or is an older copy) are in it again before anyone new asks for a name.
   * S3.6c: not the deleted ones: the server stopped before all of theirs was gone (`finishDeleting`); they are the answer.
   */
  private async readmit(doc: RealmDoc | null): Promise<{ pid: string; n: number }[]> {
    const { storage, log } = this.o;
    const lost: PlayerDoc[] = [];
    const half: { pid: string; n: number }[] = [];
    // (someone new may be in the realm's save only: the server stopped before their own first document)
    for (const pid of new Set([...(await storage.listDocs(`realms/${this.id}/players`)), ...Object.keys(doc?.carry ?? {})])) {
      if (this.names.who[pid]) continue;
      try {
        const raw = doc?.carry[pid] ?? (await storage.readDoc(`realms/${this.id}/players/${pid}`))?.doc;
        if (!raw) continue;
        const d = migratePlayerDoc(JSON.parse(JSON.stringify(raw)), pid);
        const tomb = this.tombOf(pid, d.n);
        if (tomb) half.push({ pid, n: tomb.n });
        else lost.push(d);
      } catch (e) {
        log(`error: realm ${this.id}: ${pid} is not in the register: ${(e as Error).message}`);
      }
    }
    // (those who have a number first: the others take what is free)
    for (const d of lost.sort((a, b) => (b.n ? 1 : 0) - (a.n ? 1 : 0))) this.register(d.id, String(d.character?.name ?? ''), d.n);
    if (lost.length) log(`realm ${this.id}: ${lost.length} character(s) put back in the register`);
    return half;
  }

  /**
   * S3.6c: the tombstone of the deleted character this document (player `pid`, number `n`) is of, if it is of one. The pid
   * counts only for a document with no number (version 1): whoever begins anew after a deletion has one.
   */
  private tombOf(pid: string, n: unknown) {
    const numbered = Number.isInteger(n) && (n as number) > 0;
    return this.names.gone?.find((e) => (numbered ? e.n === n : e.pid === pid));
  }

  /** S3.6c: nobody comes in while the character they had is being deleted (the error has a code: they are told to come again). */
  private notDeleting(pid: string) {
    if (this.deleting.has(pid)) throw Object.assign(new Error('their character is being deleted'), { code: 'EBUSY' });
  }

  /** S3.6c: a player's document as they left it: parked, else from the disk. A deleted character's is nobody's. */
  private async docOf(pid: string): Promise<unknown> {
    const doc = this.seats.parked.get(pid) ?? (await this.readOwn(`players/${pid}`))?.doc;
    return doc && !this.tombOf(pid, (doc as { n?: unknown }).n) ? doc : null;
  }

  /**
   * S3.6c: the admin deletes the character of player `pid`, who is not in the realm (`name`: the character's, so that nobody deletes
   * another one by mistake). Their key goes on working: they may begin anew. The register is the deletion: a stop at any moment after
   * it is finished by the next boot. Then the realm forgets them (`forgetPlayer`), and their documents go. Backups keep them.
   */
  async deleteCharacter(pid: string, name: string): Promise<{ n: number; name: string }> {
    if (this.state !== 'running') throw new Error(`the realm is ${this.state}`);
    const who = Object.hasOwn(this.names.who, pid) ? this.names.who[pid] : undefined;
    if (!who || this.deleting.has(pid)) throw new DeleteError('not_found');
    if (this.seats.in.has(pid) || this.seats.entering(pid)) throw new DeleteError('in_realm');
    if (name.toLowerCase() !== who.name.toLowerCase()) throw new DeleteError('name', who.name);
    this.deleting.add(pid);
    try {
      const gone = this.names.gone;
      this.names.gone = [...(gone ?? []), { n: who.n, name: who.name, pid }];
      delete this.names.who[pid];
      try {
        await this.saveNames();
      } catch (e) {
        // (not on disk: not deleted)
        this.names.who[pid] = who;
        if (gone) this.names.gone = gone;
        else delete this.names.gone;
        throw e;
      }
      await this.finishDeleting([{ pid, n: who.n }]);
    } finally {
      this.deleting.delete(pid);
    }
    return { ...who };
  }

  /** S3.6c: the realm forgets these deleted characters; once that is saved, their documents go (else the next boot does it). */
  private async finishDeleting(list: { pid: string; n: number }[]) {
    for (const { pid, n } of list) {
      this.seats.parked.delete(pid);
      forgetPlayer(this.game, refFor(n));
    }
    try {
      await this.save('delete');
      for (const { pid, n } of list) {
        await this.o.storage.removeDoc(`realms/${this.id}/players/${pid}`);
        await this.o.storage.removeDoc(`realms/${this.id}/damaged/${pid}`);
        this.o.log(`realm ${this.id}: character ${n} (${pid}) is deleted`);
      }
    } catch (e) {
      this.o.log(`error: realm ${this.id}: a deletion is not finished on disk (the next start does it): ${(e as Error)?.message ?? e}`);
    }
  }

  /** S3.6a: the public number of a player: the register's, else `n` if it is free, else the next one. */
  private register(pid: string, name: string, n = 0): number {
    const known = this.names.who[pid];
    if (known) return known.n;
    if (!n || Object.values(this.names.who).some((e) => e.n === n)) n = this.names.next;
    this.names.next = Math.max(this.names.next, n + 1);
    this.names.who[pid] = { n, name };
    return n;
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
    delete s.realm2;
    // the realm's timers by index are re-made from `timers` as camps wake (indices are per session)
    delete s.camps;
    memoryOnly(s);
    return s;
  }

  // ------------------------------------------------------------------ players
  /** The points the awake area follows: every player's position (none: nothing is awake). */
  points(): [number, number][] {
    const out: [number, number][] = [];
    for (const s of this.seats.in.values()) {
      const c = charOf(this.game, s.actor);
      out.push([c.x, c.y]);
    }
    return out;
  }

  /** The first player in the realm, if any (the tests and tools of one player). */
  get player(): string | null {
    return this.seats.in.keys().next().value ?? null;
  }

  /** Is this player in the realm? */
  seated(pid: string): boolean {
    return this.seats.in.has(pid);
  }

  /** Would this player find no seat? */
  full(pid: string): boolean {
    return this.seats.full(pid);
  }

  /** Runs `fn` with this player acting in the Game (all the host does for a player goes through here). */
  as<T>(pid: string, fn: () => T): T {
    const seat = this.seats.in.get(pid);
    if (!seat) throw new Error('not in the realm');
    return this.game.withActor(seat.actor, fn);
  }

  /**
   * A player comes in: their character and their own world (or a new one, at the start hub) take a seat. One join at a
   * time per character: a second waits for the first and finds the seat taken by themselves. `there`: is whoever asks still there?
   */
  join(pid: string, name?: string, there: () => boolean = () => true): Promise<PlayerState> {
    if (!DOC_SEGMENT.test(pid)) return Promise.reject(new Error('bad player id'));
    if (this.state !== 'running') return Promise.reject(new Error(`the realm is ${this.state}`));
    if ((this.bench.get(pid) ?? 0) > this.now()) return Promise.reject(new BrokenCharacter('put out for errors a moment ago'));
    this.bench.delete(pid);
    const enter = () => this.seats.enter(pid, () => this.enter(pid, name).catch((e) => Promise.reject(this.opening(e))));
    if (!this.seats.full(pid)) return enter();
    // S3.6b: a full realm: somebody idle gives their seat up, but only to someone who can really take it
    if (!this.idlest()) return Promise.reject(new RealmFull());
    return this.canEnter(pid, name).then(
      () => {
        // (S3.6c: their connection went while their character was read: nobody waits any more, and nobody gives a seat up)
        if (!there()) throw new NobodyThere('gone before there was room');
        if (this.state === 'running' && this.seats.full(pid)) this.makeRoom(); // (none any more: `enter` says full)
        return enter();
      },
      (e) => Promise.reject(this.opening(e)),
    );
  }

  /** S3.6b: would `enter` let them in? Throws what it would: no name or a bad one, a document that cannot be opened. Changes nothing. */
  private async canEnter(pid: string, name?: string): Promise<void> {
    this.notDeleting(pid);
    const doc = await this.docOf(pid);
    if (doc) openPlayer(migratePlayerDoc(JSON.parse(JSON.stringify(doc)), pid), this.game.s);
    else this.newName(pid, name);
  }

  /** S2.3: a new character needs a name, valid and not taken by another player of the realm. L2: nor one that reads as the game's voice or as an adventurer. */
  private newName(pid: string, name?: string): string {
    if (name === undefined) throw new NameError('name');
    const c = checkName(name);
    if ('why' in c) throw new NameError(c.why);
    const low = c.name.toLowerCase();
    const others = Object.entries(this.names.who).filter(([id]) => id !== pid).map(([, e]) => e);
    if ([...others, ...(this.names.gone ?? [])].some((e) => e.name.toLowerCase() === low)) throw new NameError('taken');
    if (realmVoice(c.name)) throw new NameError('kept');
    const key = nameKey(c.name);
    if (this.game.s.agents.some((a) => nameKey(a.name) === key)) throw new NameError('taken');
    return c.name;
  }

  /** S3.6b: why a join failed: a name, a realm that stops or a disk (its errors have a code) as it is; anything else is the character itself. */
  private opening(e: unknown): unknown {
    if (e instanceof NameError || e instanceof RealmFull || e instanceof BrokenCharacter) return e;
    if (this.state !== 'running' || (e as NodeJS.ErrnoException)?.code) return e;
    return new BrokenCharacter((e as Error)?.message ?? String(e));
  }

  private async enter(pid: string, name?: string): Promise<PlayerState> {
    this.notDeleting(pid);
    const here = this.seats.in.get(pid);
    if (here) {
      // (back within the grace, or on another device: they never left)
      here.lostAt = null;
      here.heardAt = this.now();
      return charOf(this.game, here.actor);
    }
    const doc = await this.docOf(pid);
    const g = this.game;
    let ch: PlayerState;
    let world: Actor['mine'] = {};
    let n: number;
    if (doc) {
      // (a copy: a parked document may be on its way to the disk)
      const raw = JSON.parse(JSON.stringify(doc));
      const kept = JSON.stringify(raw);
      const d = migratePlayerDoc(raw, pid);
      const back = openPlayer(d, g.s);
      ch = back.character;
      world = back.world;
      if (back.lost.length) {
        this.o.log(`error: realm ${this.id}: ${pid} joins without ${back.lost.join(', ')} (damaged; the document is kept aside)`);
        await this.o.storage.writeDoc(`realms/${this.id}/damaged/${pid}`, JSON.parse(kept));
      }
      const known = this.names.who[pid]?.name;
      n = this.register(pid, ch.name, d.n);
      this.names.who[pid].name = ch.name; // (a version 1 register had it in small letters)
      if (known !== ch.name) await this.saveNames();
      this.seq = Math.max(this.seq, d.seq);
      // (a realm restored from an older copy: its next item id must be past the ones they carry)
      g.s.idSeq = nextIdSeq([ch, world.mailbox], g.s.idSeq);
    } else {
      const named = this.newName(pid, name);
      n = this.register(pid, named);
      this.names.who[pid].name = named; // (a name asked for before, if they never got in)
      await this.saveNames();
      ch = newCharacter(named, this.world.startAt, () => newId());
    }
    if (this.state !== 'running') throw new Error(`the realm is ${this.state}`);
    if (!this.world.walkable(Math.floor(ch.x), Math.floor(ch.y))) {
      // (not on anybody: the adventurers and those in the realm)
      const where: [number, number][] = [...this.points(), ...g.s.agents.map((a): [number, number] => [a.x, a.y])];
      Object.assign(ch, arrivalSpot(this.world, pid, new Set(where.map(([x, y]) => this.world.idx(Math.floor(x), Math.floor(y))))));
    }
    // (the seat first: what the Game says as they join is theirs)
    const seat: Seat = newSeat(pid, n, this.now(), this.lines);
    const held = JSON.stringify(g.s.market.away ?? null);
    this.seats.in.set(pid, seat);
    try {
      seat.actor = g.addActor(pid, refFor(n), ch, world);
    } catch (e) {
      // (nobody came in: what the realm held for them is held still)
      this.seats.in.delete(pid);
      g.removeActor(pid);
      if (held !== 'null') g.s.market.away = JSON.parse(held);
      throw e;
    }
    this.seats.parked.delete(pid);
    return ch;
  }

  private saveNames() {
    return this.o.storage.writeDoc(`realms/${this.id}/names`, JSON.parse(JSON.stringify(this.names)));
  }

  /** Whether a player already has a character here (a new one is asked for a name first). */
  async hasCharacter(pid: string): Promise<boolean> {
    if (!DOC_SEGMENT.test(pid)) return false;
    if (this.seats.in.has(pid) || this.seats.parked.has(pid)) return true;
    const doc = (await this.o.storage.readDoc<{ n?: unknown }>(`realms/${this.id}/players/${pid}`))?.doc;
    return !!doc && !this.tombOf(pid, doc.n);
  }

  /**
   * A player leaves, at once: out of their party, out of the Game, their document parked (they may come straight back).
   * Resolves when it is saved, with the realm it goes with.
   */
  leave(pid: string): Promise<void> {
    const seat = this.seats.in.get(pid);
    if (!seat) return Promise.resolve();
    const g = this.game;
    // S2.4: the party they are in and the offers made to them end with their stay
    try {
      g.withActor(seat.actor, () => freeSeat(g));
    } catch (e) {
      // (whatever is wrong with them, they leave, and what they own is parked)
      this.o.log(`error: realm ${this.id}: ${pid} leaves: ${(e as Error)?.message ?? e}`);
    }
    this.seq++;
    this.seats.parked.set(pid, this.playerDoc(seat));
    this.jobs = this.jobs.filter((j) => j.pid !== pid);
    this.seats.in.delete(pid);
    g.removeActor(pid);
    return this.save('leave');
  }

  /** S3.6b: their connection is gone and they did not say goodbye: the seat waits for them (GRACE_MS), then `tick` lets them go. */
  drop(pid: string): Promise<void> {
    const seat = this.seats.in.get(pid);
    if (!seat) return Promise.resolve();
    if ((this.o.graceMs ?? GRACE_MS) <= 0) return this.leave(pid);
    seat.lostAt ??= this.now();
    return Promise.resolve();
  }

  /** S3.6b: somebody waits for a seat: the one who has done nothing for longest gives theirs up, if that is long enough. True: there is one now. */
  makeRoom(): boolean {
    const idle = this.idlest();
    if (!idle) return false;
    this.o.log(`realm ${this.id}: ${idle.id} did nothing for a while and gives their seat up`);
    this.putOut(idle.id, 'idle');
    return true;
  }

  /** The seat that has done nothing for longest, if that is long enough to give it up. */
  private idlest(): Seat | null {
    let idle: Seat | null = null;
    for (const s of this.seats.in.values()) if (!idle || s.heardAt < idle.heardAt) idle = s;
    return idle && this.now() - idle.heardAt >= (this.o.idleMs ?? IDLE_MS) ? idle : null;
  }

  /** S3.6b: the server ends their stay: their sockets hear why, then they leave as anyone does (parked, saved). */
  putOut(pid: string, why: OutReason) {
    this.countOut(why);
    this.onOut?.(pid, why);
    void this.leave(pid).catch(() => {}); // (a save that failed is in the log, and they stay parked)
  }

  /** S3.6c: one more stay the server ended (`/status`). */
  countOut(why: OutReason) {
    this.outs[why]++;
  }

  /** S3.6b: after a tick, never inside one: who is out for errors, and whose connection has been gone too long. */
  private showOut() {
    const t = this.now();
    for (const s of this.seats.in.values()) {
      if (isOut(s)) {
        this.o.log(`error: realm ${this.id}: ${s.id} is put out after ${STRIKES} errors in a row; the character is saved as it is`);
        this.bench.set(s.id, t + BENCH_MS);
        this.putOut(s.id, 'broken');
      } else if (s.lostAt !== null && t - s.lostAt >= (this.o.graceMs ?? GRACE_MS)) void this.leave(s.id).catch(() => {});
    }
  }

  /** S3.6b: an error of this player's: counted against them (`what`; null: not), logged and reported now and then. Never the realm's. */
  private struck(seat: Seat, what: StrikeKind | null, e: unknown, where: string) {
    if (what) strike(seat, what, this.tickCount);
    const t = this.now();
    if (what === 'view') seat.viewAt = t;
    if (t - seat.loggedAt < ERROR_LOG_MS) return;
    seat.loggedAt = t;
    this.o.log(`error: realm ${where}: ${(e as Error)?.message ?? e} (${seat.id})`);
    this.o.onError?.(e);
  }

  /**
   * S3.6b: a frame of a player's view, made with them acting; null when it failed (the socket closes, and the error is counted
   * against them). Frames that work clear the count after VIEW_CLEAR_MS, a snapshot (`whole`) never: a view whose every tenth frame
   * breaks would close the page and take it back for ever.
   */
  view<T>(pid: string, fn: () => T, whole = false): T | null {
    const seat = this.seats.in.get(pid);
    if (!seat) return null;
    try {
      const r = this.as(pid, fn);
      if (!whole && this.now() - seat.viewAt >= VIEW_CLEAR_MS) seat.strikes.view = 0;
      return r;
    } catch (e) {
      this.struck(seat, 'view', e, 'view');
      return null;
    }
  }

  // ------------------------------------------------------------------ S2.2: intents and events
  /**
   * The game's events that the players' views forward: what happens while a player acts is theirs, what the realm does
   * (the keeper acting) is everyone's. Chat goes by its kind too (seats.ts `heardBy`).
   */
  private listen(g: Game) {
    const each = (fn: (s: Seat) => void) => {
      if (g.actor === g.keeper) this.seats.in.forEach(fn);
      else {
        const s = this.seats.in.get(g.actor.id);
        if (s) fn(s);
      }
    };
    const push = (e: unknown[]) => each((s) => keep(s.events, e, MAX_EVENTS));
    for (const name of FORWARD_EVENTS) g.on(name, (...a: unknown[]) => push(['e', name, ...a.map((v) => (v === undefined ? 0 : v))]));
    for (const name of ['inv', 'equip', 'levelup', 'gold', 'xp', 'death'] as const) g.on(name, () => each((s) => s.touches++));
    g.on('chat', (m: ChatMsg) => {
      const who = heardBy(m, g.actor === g.keeper);
      if (who === 'none') return;
      const line: Line = [m.t, m.from, m.text, m.kind, m.color ?? 0];
      const hear = (s: Seat) => {
        keep(s.events, ['c', ...line.slice(1)] as unknown[], MAX_EVENTS);
        keep(s.chat, line, CHAT_KEEP);
      };
      if (who === 'them') return each(hear);
      keep(this.lines, line, CHAT_KEEP);
      for (const s of this.seats.in.values()) hear(s);
    });
    g.on('toast', () => each((s) => s.toasts++));
    // the station opened (by its door tile) or closed
    g.on('station', (st: { x: number; y: number } | null) => push(st ? ['o', st.x, st.y] : ['o']));
  }

  /** A player's events since the last call (their view sends them). */
  takeEvents(pid: string): unknown[] {
    const seat = this.seats.in.get(pid);
    if (!seat?.events.length) return [];
    const out = seat.events;
    seat.events = [];
    return out;
  }

  /** A new view of theirs begins: its snapshot has everything that happened, but for the toasts (what sold while away). */
  startView(pid: string) {
    const seat = this.seats.in.get(pid);
    if (seat) seat.events = seat.events.filter((e) => Array.isArray(e) && e[1] === 'toast' && e[0] === 'e');
  }

  /** How often this player's character changed (`Seat.touches`). */
  touchesOf(pid: string): number {
    return this.seats.in.get(pid)?.touches ?? 0;
  }

  /** The site state a player's view mirrors: the plan's (woven, built, lit), camps held, their ruins, places, works. */
  siteState(pid: string): Record<string, unknown> {
    return { plan: this.big.plan.state(), ...this.as(pid, () => sitesFor(this.game)) };
  }

  /** S2.3: the GameState a player's view mirrors where the panels show it (viewer.ts; about once a second). */
  mirrorState(pid: string): Record<string, unknown> {
    return this.as(pid, () => mirrorFor(this.game));
  }

  /**
   * L2: a line this player typed, signed with their character's name: everyone in the realm reads it, or (`whisper`) only the
   * player whose name it begins with. The Game never hears it (nobody answers, nothing of it is saved or logged).
   * The answer: null when it was passed on, else why not (`msg`: the name it is about).
   */
  talk(pid: string, raw: unknown, whisper: boolean): OpAnswer {
    const seat = this.seats.in.get(pid);
    if (!seat || this.state !== 'running') return { err: 'not_in' };
    seat.heardAt = this.now();
    const line = cleanLine(raw);
    if (!line) return { err: 'empty' };
    const from = charOf(this.game, seat.actor).name;
    this.game.sim.pace.hush(this.game.now); // (their words: the adventurers leave room, ChatPace)
    const hear = (s: Seat, name: string, text: string, kind: string, flags: number) => {
      keep(s.events, ['c', name, text, kind, 0, flags], MAX_EVENTS);
      keep(s.chat, [this.game.now, name, text, kind, 0, flags], CHAT_KEEP);
    };
    if (!whisper) {
      keep(this.lines, [this.game.now, from, line, 'world', 0, L_PLAYER], CHAT_KEEP);
      for (const s of this.seats.in.values()) hear(s, from, line, 'world', L_PLAYER);
      return { err: null };
    }
    const a = addressee(line, Object.entries(this.names.who).map(([id, e]) => ({ id, name: e.name })));
    if (!a) return { err: 'nobody', msg: line.split(' ')[0] };
    if (a.to.id === pid) return { err: 'self' };
    const to = this.seats.in.get(a.to.id);
    // (one whose connection is gone would never read it: their page shows the lines of a stay once)
    if (!to || to.lostAt !== null) return { err: 'offline', msg: a.to.name };
    hear(to, from, a.text, 'whisper', L_PLAYER);
    hear(seat, a.to.name, a.text, 'whisper', L_PLAYER | L_OUT);
    return { err: null };
  }

  /** The last lines this player heard, and before they came the ones everyone did (a snapshot gives them to a new view). */
  chatTail(pid: string): Line[] {
    return this.seats.in.get(pid)?.chat ?? [];
  }

  /**
   * S2.3: a player's op (src/game/ops.ts), run with them acting; its arguments checked for shape and against the
   * character (slots in range, holding what the client saw), where the player stands, then run on the realm's Game
   * with the Game's own checks (gold, levels, recipes, stations). The answer: null when it did something, else why.
   */
  op(pid: string, name: unknown, args: unknown, x?: unknown): OpAnswer {
    const seat = this.seats.in.get(pid);
    let r: OpAnswer = { err: 'not_in' };
    if (seat && this.state === 'running') {
      seat.heardAt = this.now();
      try {
        r = this.game.withActor(seat.actor, () => this.runOp(seat, name, args, x));
        seat.strikes.op = 0;
      } catch (e) {
        this.struck(seat, 'op', e, `op ${String(name).slice(0, 40)}`);
        seat.touches++; // (whatever it did, their patch goes out)
        r = { err: 'bad' };
      }
    }
    if (r.err) this.opsCount.refused++;
    else this.opsCount.ok++;
    return r;
  }

  private runOp(seat: Seat, name: unknown, raw: unknown, x: unknown): OpAnswer {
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
    const toasts = seat.toasts;
    const touches = seat.touches;
    const ret = def.run(g, ...args); // (what it throws, `op` answers)
    // whatever it did, the character's patch goes out with the next send
    seat.touches++;
    if (def.ok) {
      const why = def.ok(ret);
      // 'said' only when the game really toasted; else the client toasts the game's words (`msg`) itself (S2.4)
      if (why) return { err: why === 'said' && seat.toasts === toasts ? 'refused' : why, msg: def.msg?.(ret) };
      return { err: null };
    }
    // no answer to read: it did something if the character, the action or the game's own events changed
    if (g.action !== action || seat.touches !== touches + 1 || JSON.stringify(g.p) !== before) return { err: null };
    return { err: seat.toasts !== toasts ? 'said' : 'refused' };
  }

  /**
   * A player's intent, run with them acting, validated: a target must exist, be alive and lie within
   * ACT_RANGE; a slot must hold something usable. Cooldowns, levels and reach are the Game's own checks (it walks the
   * player over first). Returns null when taken, else a short reason code.
   */
  intent(pid: string, it: Intent): string | null {
    const seat = this.seats.in.get(pid);
    let r: string | null = 'not_in';
    if (seat && this.state === 'running') {
      seat.heardAt = this.now();
      try {
        r = this.game.withActor(seat.actor, () => this.runIntent(pid, it));
        seat.strikes.op = 0;
      } catch (e) {
        this.struck(seat, 'op', e, `intent ${it.t}`);
        r = 'bad';
      }
    }
    if (r) this.intents.refused++;
    else this.intents.ok++;
    return r;
  }

  private runIntent(pid: string, it: Intent): string | null {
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
      case 'dig': {
        const tx = Math.floor(it.x);
        const ty = Math.floor(it.y);
        if (!near(tx, ty)) return 'range';
        const cut = cutUnder(g, tx, ty);
        if (!cut) return 'gone';
        settle();
        g.startDig(cut);
        return g.action?.type === 'dig' ? null : 'refused';
      }
      case 'loot': {
        const l = g.loot.find((x) => x.id === it.id);
        // (S3.6a: another player's own loot is not there for them)
        if (!l || (!l.entry && l.gold <= 0) || !canTake(l, g.actor.ref)) return 'gone';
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
        if (!d || !(d.heal || d.buff || d.edge || d.mend || LURE_ZONE[e.id])) return 'bad';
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
    if (!this.seats.in.has(pid) || !Number.isFinite(tx) || !Number.isFinite(ty)) return false;
    // a new walk replaces the player's last one
    this.jobs = this.jobs.filter((j) => j.pid !== pid);
    this.jobs.push({ pid, tx: Math.floor(tx), ty: Math.floor(ty), plan: null, started: false });
    return true;
  }

  /**
   * Path work within the budget: plan the queued walks, then refine their pieces onto the walker's path. S3.6b: in turn, one
   * piece each: whoever has had theirs goes to the end of the queue, and the next tick begins where this one stopped.
   */
  private pathWork() {
    if (!this.jobs.length) return;
    const t0 = performance.now();
    const budget = this.o.pathBudgetMs ?? PATH_BUDGET_MS;
    while (this.jobs.length && performance.now() - t0 < budget) {
      const j = this.jobs.shift()!;
      const seat = this.seats.in.get(j.pid)!; // (a leave takes their jobs with it)
      try {
        if (this.pathPiece(j, seat.actor)) this.jobs.push(j);
      } catch (e) {
        this.struck(seat, 'tick', e, 'walk');
      }
    }
    if (this.jobs.length) this.paths.deferred++;
  }

  /** The next piece of a walk (planned first if it is not yet). True: there is more of it. */
  private pathPiece(j: PathJob, walker: Actor): boolean {
    if (!j.plan) {
      const c = charOf(this.game, walker);
      j.plan = this.big.planPath(c.x, c.y, j.tx, j.ty);
      this.paths.planned++;
      if (!j.plan) return false;
    }
    const piece = j.plan.next();
    if (piece) {
      this.paths.pieces++;
      if (!j.started) {
        walker.rt.path = piece.slice();
        walker.rt.action = null;
        j.started = true;
      } else for (const t of piece) walker.rt.path.push(t);
    }
    return !j.plan.done;
  }

  // ------------------------------------------------------------------ the tick
  /** One fixed step: path work in its budget, then the game. Returns its cost in ms. */
  tick(): number {
    const t0 = performance.now();
    this.pathWork();
    this.ticking = this.game.guarded = true; // (from here on an error in a player's part is that player's: `onActorError`)
    try {
      this.game.update(this.dt);
    } finally {
      this.ticking = this.game.guarded = false;
    }
    this.town(() => townTick(this.game));
    this.showOut();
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
  /** The realm's part of its document, right now. */
  realmDoc(): Omit<RealmDoc, 'seq' | 'carry'> {
    return JSON.parse(this.realmText({}));
  }
  /**
   * The same in JSON, with `more` of the document's fields after it. Straight into text, and only once: the realm's state is
   * some two megabytes, and each further pass over it (a copy, then the storage's own) held the tick loop as long again.
   */
  private realmText(more: Partial<RealmDoc>): string {
    const g = this.game;
    const world = saveJson({ ...g.s, player: undefined, camps: undefined } as unknown as GameState);
    const head: Omit<RealmDoc, 'seq' | 'carry' | 'world'> = {
      v: REALM_DOC_VERSION,
      id: this.id,
      seed: this.config.seed >>> 0,
      genVersion: this.config.genVersion,
      next: this.names.next,
      plan: this.big.plan.state(),
      timers: this.world.savedTimers(g.s.camps, g.now),
      rng: g.r.state,
    };
    const rest = JSON.stringify(more).slice(1);
    return `${JSON.stringify(head).slice(0, -1)},"world":${world}${rest === '}' ? '' : ','}${rest}`;
  }

  /** A player's document of right now (a copy: nothing in it changes after). */
  private playerDoc(seat: Seat): PlayerDoc {
    const doc: PlayerDoc = { v: PLAYER_DOC_VERSION, id: seat.id, n: seat.n, seq: this.seq, saveVersion: SAVE_VERSION, character: charOf(this.game, seat.actor), world: seat.actor.mine };
    const out = JSON.parse(JSON.stringify(doc)) as PlayerDoc;
    // S3.5b: when their croft was last theirs to see to (homestead.ts `crofterJoins` counts from here); on the copy, never on the live one
    const croft = (out.world as PlayerWorld).homestead;
    if (croft) croft.left = this.game.now;
    return out;
  }

  /**
   * Saves the realm and its players: now, or (a save is under way) once it is done, with everyone else who asks
   * meanwhile. Resolves when a save that began after the call is on disk.
   */
  save(reason: string): Promise<void> {
    if (!this.game || (this.state !== 'running' && this.state !== 'stopping')) return Promise.resolve();
    if (this.saving)
      return (this.nextSave ??= this.saving.catch(() => {}).then(() => {
        this.nextSave = null;
        if (this.state !== 'failed') return this.write(reason); // (a realm that failed meanwhile keeps its last good save)
      }));
    return this.write(reason);
  }

  private write(reason: string): Promise<void> {
    const run = this.writeAll(reason);
    const tracked: Promise<void> = run.finally(() => {
      if (this.saving === tracked) this.saving = null;
    });
    this.saving = tracked;
    return tracked;
  }

  /**
   * One save: everything serialised in one turn (a consistent moment of the realm and everyone in it), then written: first
   * `state`, which carries every character of that moment (S3.6a: this one write is the save), then each character's own
   * document. One that cannot be written does not stop the others; it stays carried.
   */
  private async writeAll(reason: string): Promise<void> {
    const t0 = performance.now();
    this.lastSaveAt = this.now();
    try {
      this.seq++;
      const carry = this.seats.carry((s) => this.playerDoc(s));
      const realm = new JsonDoc(this.realmText({ seq: this.seq, carry }));
      await this.o.storage.writeDoc(`realms/${this.id}/state`, realm);
      let failed: unknown = null;
      for (const [pid, doc] of Object.entries(carry)) {
        try {
          await this.o.storage.writeDoc(`realms/${this.id}/players/${pid}`, doc);
          this.seats.written(pid, doc);
        } catch (e) {
          failed = e;
        }
      }
      if (failed) throw failed;
      this.saves.count++;
      this.saves.lastAt = this.now();
      this.saves.lastMs = performance.now() - t0;
    } catch (e) {
      this.saves.failures++;
      this.o.log(`error: realm ${this.id} save (${reason}) failed: ${(e as Error)?.message ?? e}`);
      this.o.onError?.(e);
      throw e;
    }
  }

  /** Stops the loop and saves (a boot in progress stops where it is, saving nothing). Safe to call twice. */
  close(): Promise<void> {
    return (this.closing ??= (async () => {
      this.aborted = true;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      // a boot in progress stops at its next slice (the storage must not close under its reads)
      await this.booting?.catch(() => {});
      // a failed realm keeps its last good save (and its state: nothing more is written): only a running one is saved
      if (this.state === 'running') {
        this.state = 'stopping';
        this.town(() => this.game.sim.folk?.payAll()); // (what the adventurers in town still owed: it is not saved)
        await this.save('close').catch(() => {});
      }
      // (who left during that save has asked for another: it ends before the storage closes)
      while (this.nextSave ?? this.saving) await (this.nextSave ?? this.saving)!.catch(() => {});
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

  private faucets(): RealmStatus['faucets'] {
    let made = 0;
    let traded = 0;
    let s = 0;
    for (const { actor } of this.seats.in.values()) {
      const p = actor.mine.tele?.p;
      for (const [why, v] of Object.entries(p?.gold ?? {})) if (Number.isFinite(v)) TRADED.has(why) ? (traded += v) : (made += v);
      for (const v of Object.values(p?.time ?? {})) if (Number.isFinite(v)) s += v;
    }
    const h = s / 3600;
    const per = (v: number) => (h > 0 ? Math.round(v / h) : 0);
    return { players: this.seats.in.size, hours: round2(h), made: Math.round(made), traded: Math.round(traded), madePerHour: per(made), tradedPerHour: per(traded) };
  }

  status(): RealmStatus {
    const t = this.now();
    return {
      state: this.state,
      boot: { chunks: this.boot.chunks, of: this.boot.of, ms: Math.round(this.boot.ms), warmMs: Math.round(this.boot.warmMs), planMs: Math.round(this.boot.planMs) },
      chunks: { made: this.big?.store.size ?? 0, awake: this.world ? this.world.awakeChunks().length : 0, kB: this.big ? Math.round(this.big.store.bytes / 1024) : 0 },
      players: this.seats.in.size,
      out: { ...this.outs },
      faucets: this.faucets(),
      strayP: this.game ? this.game.strayP : 0,
      timeS: this.game ? Math.floor(this.game.now) : 0,
      saves: { count: this.saves.count, lastAgoS: this.saves.lastAt ? Math.max(0, Math.floor((t - this.saves.lastAt) / 1000)) : null, lastMs: Math.round(this.saves.lastMs), failures: this.saves.failures },
      paths: { queued: this.jobs.length, ...this.paths },
      intents: { ...this.intents },
      ops: { ...this.opsCount },
      folk: this.folkStatus(),
    };
  }
}
