/**
 * S2.2 (docs/SERVER.md "S2.2"): the client's view of the server's realm. `RealmView` keeps what the server said (the
 * realm's wire protocol, src/game/realm/wire.ts): monsters, loot, the character, sites and node charges. Bound to a
 * local `Game` (`bindGame`), it becomes that game's whole update: the static world is the client's own (built from the
 * seed; terrain is never streamed), the monsters and loot are the server's, other entities are drawn 100 ms in the past
 * between two server positions, and the player's own walk is predicted along the path the server confirmed, then
 * corrected (a gentle pull, or a snap beyond a tile and a half). Clicks, abilities and consumables become intents.
 * No DOM here (the socket is src/net/realmclient.ts), so the tests run it in Node.
 * S2.3: the panels' ops (src/game/ops.ts) go to the server (`Game.remoteOp`, and the Game methods that are ops replaced
 * on the instance), pending until acked; a refusal is a toast. The character the game shows is a copy of the server's:
 * a change made here that the server did not make (a panel mutating it directly) is put back within a second. The
 * realm's GameState the panels read (market, contracts, season, world boss) is the server's (`gs`), plan changes (a
 * land woven, a beacon lit) apply to the client's world as they come, and a click's walk starts at once along a path
 * planned here (predicted) until the server's own path arrives.
 */
import { FALL_R, FolkView, othersOf } from './folkview';
import { joinMarket } from './marketview';
import { RealmTalk, pageStore } from './realmtalk';
import type { ChatMsg, Floater, Fx, Game, GroundLoot, Monster, Projectile } from '../game/game';
import { MONSTER, type MonsterDef } from '../data/monsters';
import { RECIPE } from '../data/recipes';
import type { GameState, PlayerState } from '../game/state';
import type { InvEntry } from '../data/items';
import { OPS, REFUSAL, opExpect, refusalOf, type OpDef } from '../game/ops';
import { applySocial } from '../game/socialview';
import { setTownWire, type TownWire } from '../game/townkit';
import { F_BOSS, F_DUE_S, F_DUE_SHIFT, F_TARGET_ME, F_TARGET_OTHER, Q, VIEW_LEAVE, U_EXTRA, U_FACE, U_FLAGS, U_HP, U_POS, U_STATS, takeGs, type Intent, type LookWire } from '../game/realm/wire';
import { bandOf, setBand, type BandMirror } from '../game/realm/bandkit';
import { L_OUT, L_PLAYER } from '../game/realm/talk';
import { ruinAt } from '../game/ruins';
import { lootAt } from '../game/shares';
import { cutUnder } from '../game/kiln';
import { CUT_HOLDS, CUT_REFILL } from '../data/kiln';
import { placeAt } from '../game/places';
import { campFireAt } from '../game/campbarter';
import { seasonSiteUnder } from '../game/worksite';
import { tellCroftVisits, type CroftVisits } from '../game/croftvisit';
import { mirrorHazards, skyLift } from '../game/behaviors';

/** Other entities are drawn this far in the past (s), between two server positions. */
export const INTERP_S = 0.1;
/** The player's predicted position snaps to the server's beyond this many tiles; nearer, it is pulled gently. */
export const SNAP_TILES = 1.5;
/** How much of the gap to the server's position a correction closes. */
export const PULL = 0.25;
/** Held movement keys send a walk this many tiles ahead, this often (s). */
const KEY_STEP = 3;
const KEY_EVERY = 0.2;
/** S2.3: a click's walk is planned here when its target lies within this many tiles (else the server plans it). */
export const PREDICT_TILES = 40;
/** S2.3: a predicted walk waits this long (s) for the server's path before the usual corrections come back. */
export const PREDICT_WAIT = 1.2;
/** S2.3: the character shown is compared with the server's this often (s); a difference is put back. */
export const GUARD_EVERY = 1;
/** The realm's GameState keys a view mirrors (`gs`). */
const MIRRORED = ['season', 'worldBoss', 'market', 'contracts', 'rift', 'realm2', 'guilds', 'homestead'] as const;

/** A monster as the view keeps it: the game's shape, plus the last two server positions and their times. */
export interface ViewMonster extends Monster {
  /** When its next blow is due (server time), as last told, and when it was last told to move. */
  due: number;
  moved: number;
  /** Previous and latest server positions, with the server times they were sent at. */
  ax: number;
  ay: number;
  at: number;
  bx: number;
  by: number;
  bt: number;
  /** Keys of the behaviour state last applied (removed when the server's next one lacks them). */
  exKeys: string[];
  /** The latest server position in 1/Q tiles (the base the next change adds to). */
  qx: number;
  qy: number;
}

/** The character's hot state, as last sent. */
export interface MeHot {
  x: number;
  y: number;
  hp: number;
  f: number;
  mv: number;
  sp: number;
  ac: unknown[] | 0;
  cd: Record<string, number>;
  pc: number;
  tr: number;
  iv: number;
}

type Msg = { t: string; d?: any };

export class RealmView {
  readonly monsters = new Map<number, ViewMonster>();
  readonly loot = new Map<number, GroundLoot>();
  /** The character in full (from the snapshot, then patched). */
  player: PlayerState | null = null;
  me: MeHot = { x: 0, y: 0, hp: 0, f: 1, mv: 0, sp: 4.4, ac: 0, cd: {}, pc: 0, tr: 0, iv: 0 };
  /** The creature the player was at before the message now read (0: none). */
  private quarry = 0;
  /** The path the server confirmed (tiles ahead of its position). */
  path: [number, number][] = [];
  /** Bumped when a new path arrives (the binding restarts its walk on it). */
  pathRev = 0;
  /** The realm's site state by key (plan, camps, ruins, places, works). */
  readonly sites: Record<string, unknown> = {};
  /** Node charges by tile (y * mapW + x is the binding's business: here "x,y"). */
  readonly nodes = new Map<string, number>();
  /** Kilncraft: what this player dug of the clay cuts, as `GameState.clay` has it (`cl`; an older server tells of none). */
  clay: NonNullable<GameState['clay']> = {};
  /** R2-live: the realm's adventurers (`fk`, and the list in `gs.folk`). */
  readonly folk = new FolkView();
  /** Server time of the last state message, and the local clock (s) it arrived at. */
  time = 0;
  recvAt = 0;
  seq = 0;
  /** Messages whose sequence skipped one (the view asks for a resync). */
  gaps = 0;
  snaps = 0;
  keys = 0;
  welcome: { proto: number; build: string; realm: { id: string; seed: number; genVersion: number }; pid: string; hz: number; sendHz: number; time: number; wall?: number } | null = null;
  /** The server's wall clock less this computer's, in ms, as the last welcome said it (0 before one, or from a server that does not say). */
  wallOff = 0;
  bye: { reason: string; retryInS?: number } | null = null;
  /** Events (`ev`), handed to the binding (or kept for tests) as they arrive. */
  onEvent: ((e: unknown[]) => void) | null = null;
  /** Intent acks: refusals counted by reason. */
  readonly refused: Record<string, number> = {};
  acks = 0;
  /** S2.3: ops sent and not yet acked, by sequence number: the op's name and when it left (local clock, s). */
  readonly pending = new Map<number, { o: string; at: number }>();
  /** S2.3: an op's answer (the binding shows a refusal). `s`: the number it left with. */
  onOpAnswer: ((o: string, ok: boolean, err?: string, msg?: string, s?: number) => void) | null = null;
  /** S2.3: the pending count changed (the page's small "sending" mark). */
  onPending: ((n: number) => void) | null = null;
  /** S2.3: the realm's GameState the panels show, by key (`gs`). */
  readonly gs: Record<string, unknown> = {};
  /** S2.3: the last chat lines a snapshot brought [t, from, text, kind, color]. */
  chatTail: unknown[][] = [];
  /** The local clock (seconds). */
  clock: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  /** Ask the server for a fresh snapshot (the socket's job). */
  resync: (() => void) | null = null;
  /** The binding's hook: something changed that it mirrors (the character, sites). */
  onChange: ((what: 'player' | 'sites' | 'snap' | 'gs') => void) | null = null;

  /** One message from the server. */
  apply(m: Msg) {
    switch (m.t) {
      case 'welcome':
        this.welcome = m.d;
        this.wallOff = Number.isFinite(m.d?.wall) ? m.d.wall - Date.now() : 0;
        break;
      case 'bye':
        this.bye = m.d;
        break;
      case 'snap':
        this.snap(m.d);
        break;
      case 'd':
        this.delta(m.d);
        break;
      case 'ack': {
        this.acks++;
        if (m.d && m.d.ok === false) this.refused[m.d.err] = (this.refused[m.d.err] ?? 0) + 1;
        const p = m.d ? this.pending.get(m.d.s) : undefined;
        if (p) {
          this.pending.delete(m.d.s);
          this.onPending?.(this.pending.size);
          this.onOpAnswer?.(p.o, m.d.ok !== false, m.d.err, m.d.msg, m.d.s);
        }
        break;
      }
    }
  }

  /** S2.3: an op left (RealmClient.op): pending until its ack. */
  pend(s: number, o: string) {
    this.pending.set(s, { o, at: this.clock() });
    this.onPending?.(this.pending.size);
  }

  /** L2: the connection is gone: no answer to what was sent will come (the next snapshot shows what became of it; a line said does not). */
  unanswered() {
    if (!this.pending.size) return;
    const line = [...this.pending.values()].some((p) => p.o === 'chat');
    this.pending.clear();
    this.onPending?.(0);
    if (line) this.onOpAnswer?.('chat', false, 'lost');
  }

  private stamp(d: { k: number; time: number }) {
    if (this.seq && d.k !== this.seq + 1) {
      this.gaps++;
      this.resync?.();
    }
    this.seq = d.k;
    this.time = d.time;
    this.recvAt = this.clock();
  }

  private snap(d: any) {
    this.snaps++;
    this.seq = 0;
    this.stamp(d);
    this.monsters.clear();
    this.loot.clear();
    this.nodes.clear();
    this.clay = {};
    const { full, ...hot } = d.me;
    this.player = full;
    this.hot(hot);
    for (const a of d.ents) this.add(a);
    for (const l of d.loot) this.putLoot(l);
    // (none told of: nobody is about, whoever was before)
    this.folk.apply(d.fk ?? { all: 1 }, d.time, null);
    Object.assign(this.sites, d.w);
    this.putNodes(d.n);
    if (d.cl) this.putClay(d.cl);
    if (d.gs) {
      // the whole of it, onto nothing: what it does not name is gone (a market's parts, the roster of a realm that has none now)
      for (const k of Object.keys(this.gs)) delete this.gs[k];
      takeGs(this.gs, d.gs);
    }
    if (d.ch) this.chatTail = d.ch;
    // (what is pending stays so: a cut socket took its own with it, `unanswered`; after a resync the answers still come)
    this.onChange?.('snap');
  }

  private delta(d: any) {
    this.stamp(d);
    // (whom the player was striking, before the blow that ended it takes the action away; and where they stand now)
    const ac = this.me.ac;
    this.quarry = ac && ac[0] === 'attack' ? (ac[1] as number) : 0;
    if (d.me) this.hot(d.me);
    if (d.key) {
      this.keys++;
      // a keyframe: every known monster's absolute position and health, and the whole loot set (the rest is gone)
      const ents = new Set<number>((d.add ?? []).map((a: unknown[]) => a[0] as number));
      const kf: number[] = d.kf ?? [];
      for (let i = 0; i + 3 < kf.length; i += 4) {
        ents.add(kf[i]);
        const m = this.monsters.get(kf[i]);
        if (!m) continue;
        this.moveTo(m, kf[i + 1], kf[i + 2]);
        m.hp = kf[i + 3];
      }
      for (const id of [...this.monsters.keys()]) if (!ents.has(id)) this.gone(id);
      const loot = new Set<number>((d.la ?? []).map((a: unknown[]) => a[0] as number));
      for (const id of [...this.loot.keys()]) if (!loot.has(id)) this.loot.delete(id);
    }
    for (const a of d.add ?? []) this.add(a);
    if (d.u) this.upd(d.u);
    for (const id of d.del ?? []) this.gone(id);
    if (d.fk) this.folk.apply(d.fk, d.time, this.me);
    for (const l of d.la ?? []) this.putLoot(l);
    for (const l of d.lu ?? []) this.putLoot(l);
    for (const id of d.ld ?? []) this.loot.delete(id);
    if (d.w) {
      Object.assign(this.sites, d.w);
      this.onChange?.('sites');
    }
    if (d.n) this.putNodes(d.n);
    if (d.cl) this.putClay(d.cl);
    if (d.gs) {
      takeGs(this.gs, d.gs);
      this.onChange?.('gs');
    }
    for (const e of d.ev ?? []) this.onEvent?.(e);
  }

  private hot(h: any) {
    const { p, pa, ...rest } = h;
    Object.assign(this.me, rest);
    if (pa) {
      this.path = [];
      for (let i = 0; i + 1 < pa.length; i += 2) this.path.push([pa[i], pa[i + 1]]);
      this.pathRev++;
    }
    if (this.player && p) {
      // the bags come slot by slot (`pi`), what things left them key by key (`pk`), every other field whole
      const { pi, pk, ...fields } = p as { pi?: [number, InvEntry | null][]; pk?: Pick<PlayerState, 'felled' | 'spoils' | 'got'> };
      Object.assign(this.player, fields);
      for (const [i, e] of pi ?? []) this.player.inv[i] = e;
      if (pk?.felled) this.player.felled = { ...this.player.felled, ...pk.felled };
      if (pk?.got) this.player.got = { ...this.player.got, ...pk.got };
      if (pk?.spoils) this.player.spoils = { ...this.player.spoils, ...pk.spoils };
      this.onChange?.('player');
    }
    if (this.player) {
      this.player.x = this.me.x;
      this.player.y = this.me.y;
      this.player.hp = this.me.hp;
    }
  }

  private add(a: any[]) {
    const [id, kind, qx, qy, hp, maxHp, level, flags, face, look, extra] = a as [number, string, number, number, number, number, number, number, number, LookWire, Record<string, unknown> | 0];
    const x = qx / Q;
    const y = qy / Q;
    const base = MONSTER[kind];
    const def = (base ? (look.o ? { ...base, ...look.o } : base) : { ...(look.o as MonsterDef), id: kind }) as MonsterDef;
    const m = {
      id,
      def,
      name: look.n,
      level,
      x,
      y,
      hp,
      maxHp,
      dmg: 0,
      armor: 0,
      xp: 0,
      gold: 0,
      spawner: -1,
      target: null,
      atkTimer: 0,
      due: -9,
      moved: -9,
      homeX: x,
      homeY: y,
      wanderAt: 0,
      wx: x,
      wy: y,
      boss: (flags & F_BOSS) !== 0,
      flash: 0,
      face,
      contrib: new Map(),
      dead: false,
      size: look.z,
      color: look.c,
      accent: look.a,
      ax: x,
      ay: y,
      at: this.time,
      bx: x,
      by: y,
      bt: this.time,
      exKeys: [],
      qx,
      qy,
    } as ViewMonster;
    if (look.e) m.elite = look.e as Monster['elite'];
    if (look.w) m.worldBoss = look.w;
    this.setFlags(m, flags);
    if (extra) this.setExtra(m, extra);
    this.monsters.set(id, m);
  }

  /**
   * The server names it no more. It does not say why: one that was hurt, had a quarry or was somebody's was killed, and
   * the picture lets it fall instead of taking it away. Not at the view's edge or beyond it: there it was left behind
   * (a walk, a recall).
   */
  private gone(id: number) {
    const m = this.monsters.get(id);
    if (!m) return;
    this.monsters.delete(id);
    if (!(Math.max(Math.abs(m.bx - this.me.x), Math.abs(m.by - this.me.y)) > FALL_R) && (m.hp < m.maxHp || m.target || id === this.quarry || this.folk.strikes(id))) m.dead = true;
  }

  private setFlags(m: ViewMonster, flags: number) {
    m.target = flags & F_TARGET_ME ? 'player' : flags & F_TARGET_OTHER ? 'other' : null;
    m.boss = (flags & F_BOSS) !== 0;
    const due = flags >> F_DUE_SHIFT;
    m.due = due ? this.time + due * F_DUE_S : -9;
  }

  private setExtra(m: ViewMonster, extra: Record<string, unknown> | 0) {
    const r = m as unknown as Record<string, unknown>;
    for (const k of m.exKeys) delete r[k];
    m.exKeys = extra ? Object.keys(extra) : [];
    if (extra) Object.assign(r, extra);
  }

  /** A new server position (in 1/Q tiles): the last one becomes the start of the interpolation. */
  private moveTo(m: ViewMonster, qx: number, qy: number) {
    if (qx !== m.qx || qy !== m.qy) m.moved = this.time;
    m.ax = m.bx;
    m.ay = m.by;
    m.at = m.bt;
    m.qx = qx;
    m.qy = qy;
    m.bx = qx / Q;
    m.by = qy / Q;
    m.bt = this.time;
  }

  /** The flat `u` list: [id - previous id, mask, ...values] for each changed monster. */
  private upd(u: any[]) {
    let i = 0;
    let id = 0;
    while (i < u.length) {
      id += u[i++];
      const mask = u[i++] as number;
      const m = this.monsters.get(id);
      if (mask & U_POS) {
        const dx = u[i++];
        const dy = u[i++];
        if (m) this.moveTo(m, m.qx + dx, m.qy + dy);
      }
      if (mask & U_HP) {
        const hp = u[i++];
        if (m && hp < m.hp) m.flash = 0.12;
        if (m) m.hp = hp;
      }
      if (mask & U_FLAGS) {
        const f = u[i++];
        if (m) this.setFlags(m, f);
      }
      if (mask & U_FACE) {
        const f = u[i++];
        if (m) m.face = f;
      }
      if (mask & U_EXTRA) {
        const ex = u[i++];
        if (m) this.setExtra(m, ex);
      }
      if (mask & U_STATS) {
        const mh = u[i++];
        const lv = u[i++];
        if (m) ((m.maxHp = mh), (m.level = lv));
      }
    }
  }

  private putLoot(l: any[]) {
    const [id, x, y, entry, gold, expires] = l;
    const known = this.loot.get(id);
    if (known) Object.assign(known, { x, y, entry: entry || null, gold, expires });
    else this.loot.set(id, { id, x, y, entry: entry || null, gold, expires });
  }

  private putNodes(n: number[]) {
    for (let i = 0; i + 2 < n.length; i += 3) this.nodes.set(`${n[i]},${n[i + 1]}`, n[i + 2]);
  }

  private putClay(n: number[]) {
    for (const k in this.clay) if (this.time - this.clay[k][1] >= CUT_REFILL) delete this.clay[k];
    for (let i = 0; i + 2 < n.length; i += 3) this.clay[n[i]] = [CUT_HOLDS - n[i + 1], n[i + 2]];
  }

  /** The server's time now, as best known (the last message's, advanced by the local clock, at most 0.5 s). */
  serverNow(): number {
    return this.time + Math.min(0.5, Math.max(0, this.clock() - this.recvAt));
  }
}

/** The word of a blow may come this long after it was due (a tick, a send, the way here): until then it is still to come. */
const BLOW_LATE = 0.18;
/** One told to move less than this ago is after its quarry: a creature strikes standing. */
const CHASES = 0.2;
/**
 * A monster's time to its next blow, `left` seconds to when it is due: just before it while the word of it is on its
 * way, past it if none came, and past it too if it went after its quarry (`still` seconds since it last moved).
 */
export const untilBlow = (left: number, still = 9): number => (left > 0.25 ? left : still < CHASES || left <= -BLOW_LATE ? -1 : Math.max(0.001, left));

/** Where a monster stands at server time `t` (between its last two positions; held at the newest). */
export function lerpAt(m: ViewMonster, t: number): [number, number] {
  const span = m.bt - m.at;
  if (span <= 0 || t >= m.bt) return [m.bx, m.by];
  const k = Math.max(0, (t - m.at) / span);
  return [m.ax + (m.bx - m.ax) * k, m.ay + (m.by - m.ay) * k];
}

/** The intent a click at (wx, wy) means, as the solo game would read it (no local state changes). `named`: the drop whose painted name was clicked. */
export function clickIntent(g: Game, view: RealmView, wx: number, wy: number, named?: GroundLoot | null): Intent {
  if (named && view.loot.has(named.id)) return { t: 'loot', id: named.id };
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  let best: Monster | null = null;
  let bd = 0.9;
  for (const m of view.monsters.values()) {
    const d = Math.hypot(m.x - wx, m.y - 0.3 * m.size - (m.skyAt !== undefined ? skyLift(g.now, m) : 0) - wy) / m.size;
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  if (best) return { t: 'atk', id: best.id };
  const l = lootAt(view.loot.values(), wx, wy);
  if (l) return { t: 'loot', id: l.id };
  if (g.world.nodeOn(tx, ty)) return { t: 'gather', x: tx, y: ty };
  const w = g.world;
  const site =
    w.warrenAt.has(w.idx(tx, ty)) ||
    ruinAt(g, tx, ty) >= 0 ||
    !!placeAt(g, tx, ty) ||
    !!campFireAt(g, wx, wy) ||
    // (a resident in the open or on a service's front row: the server asks in the same order, a door tile first)
    !!g.residentUnder(wx, wy) ||
    !!seasonSiteUnder(g, tx, ty);
  if (site) return { t: 'use', x: wx, y: wy };
  if (cutUnder(g, tx, ty)) return { t: 'dig', x: tx, y: ty };
  if (w.stations.some((s) => tx >= s.bx && tx < s.bx + s.w && ty >= s.by && ty <= s.by + s.h && (s.id !== 'homestead' || !w.walkable(tx, ty)))) return { t: 'use', x: wx, y: wy };
  return { t: 'walk', x: tx, y: ty };
}

/** The socket side a bound game sends its intents through (and S2.3's ops: false when the socket is down). */
export interface IntentSink {
  send(it: Intent): void;
  op?(o: string, a: unknown[], x?: Record<number, string>): boolean;
  /** L2: a typed line, false when the socket is down; whether what is sent arrives; each frame. */
  chat?(line: string, whisper: boolean): boolean;
  readonly live?: boolean;
  beat?(): void;
}

/** The character without its hot fields (position, health), as text: what the guard compares. */
const coreOf = (p: PlayerState) => JSON.stringify({ ...p, x: 0, y: 0, hp: 0 });

/** The client world's realm plan, if it has one (a chunked realm's BigWorld). */
type PlanHost = {
  big?: {
    plan: { state(): { woven: string[]; built: string[]; lit: string[] }; build(w: string): void; setLit(b: string, on: boolean): void };
    setWoven(r: Iterable<string>): void;
    store: { syncMask(): boolean };
  };
};

/** S2.3: the server's plan state onto the client's world: works built, lands woven, beacons lit. True if it changed. */
export function applyPlan(world: unknown, st: { woven?: string[]; built?: string[]; lit?: string[] } | null | undefined): boolean {
  const big = (world as PlanHost).big;
  if (!big || !st) return false;
  const cur = big.plan.state();
  const was = JSON.stringify(cur);
  for (const w of st.built ?? []) if (!cur.built.includes(w)) big.plan.build(w);
  for (const b of cur.lit) if (!(st.lit ?? []).includes(b)) big.plan.setLit(b, false);
  for (const b of st.lit ?? []) if (!cur.lit.includes(b)) big.plan.setLit(b, true);
  big.setWoven(st.woven ?? cur.woven);
  big.store.syncMask();
  return JSON.stringify(big.plan.state()) !== was;
}

/**
 * Makes `g` a view of the server's realm: its update runs the view (`step`), its clicks, abilities and consumables
 * become intents. The game must be a chunked realm built from the server's seed (`welcome.realm`).
 */
export function bindGame(
  g: Game,
  view: RealmView,
  sink: IntentSink,
): { step: (dt: number) => void; stats: () => { corrections: number; snaps: number; reverted: number; predicted: number; planChanges: number } } {
  const stats = { corrections: 0, snaps: 0, reverted: 0, predicted: 0, planChanges: 0 };
  // nothing of the local simulation stays: the server's monsters and loot replace it
  g.monsters = [];
  g.loot = [];
  // the hour is the server's, however wrong this computer's clock is
  g.wallClock = () => Date.now() + view.wallOff;
  // the other players in view (`p:<n>`) are found by their ref too (what clings to them, what holds them)
  const posOf = g.posOf.bind(g);
  g.posOf = (ref) => posOf(ref) ?? othersOf(g).find((a) => a.id === ref) ?? null;
  // S2.3: the game shows a copy of the server's character; the guard puts back what the server did not do
  let serverCore = '';
  const fromServer = (keepPos: boolean) => {
    const sp = view.player;
    if (!sp) return;
    const was = g.s.player;
    const c = JSON.parse(JSON.stringify(sp)) as PlayerState;
    if (keepPos && was) ((c.x = was.x), (c.y = was.y));
    // the bag, vault and gear entries that did not change keep their objects (a panel holding one, the list dialog
    // for instance, still sees the same entry)
    if (was && was !== sp) {
      const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
      for (const k of ['inv', 'stash'] as const) c[k].forEach((e, i) => was[k][i] && same(was[k][i], e) && (c[k][i] = was[k][i]));
      for (const k of Object.keys(c.equip) as (keyof PlayerState['equip'])[]) if (was.equip[k] && same(was.equip[k], c.equip[k])) c.equip[k] = was.equip[k];
    }
    g.s.player = c;
    serverCore = coreOf(sp);
  };
  fromServer(false);
  g.recalc();
  let guardT = GUARD_EVERY;
  const guard = () => {
    if (!view.player || coreOf(g.p) === serverCore) return false;
    fromServer(true);
    g.recalc();
    stats.reverted++;
    g.emit('inv');
    g.emit('equip');
    return true;
  };
  let pathRev = -1;
  let keyT = 0;
  const p = () => g.p;
  // the player's predicted position (moves along the confirmed path between messages)
  let px = view.me.x;
  let py = view.me.y;
  let seenRecv = -1;

  // the server's node charges onto the client's own nodes (again now and then: a chunk that wakes brings fresh ones);
  // the ones far behind are forgotten (the server sends them again when they are near)
  let nodeSeq = -1;
  let nodeT = 0;
  const applyNodes = () => {
    const far = VIEW_LEAVE + 16;
    for (const [k, c] of view.nodes) {
      const [x, y] = k.split(',').map(Number);
      if (Math.abs(x - px) > far || Math.abs(y - py) > far) {
        view.nodes.delete(k);
        continue;
      }
      // (ground not in memory yet: looking would make its chunk on this frame; the entry is kept and tried again)
      if (g.world.ready && !g.world.ready(x, y)) continue;
      const n = g.world.nodeOn(x, y);
      if (n) n.charges = c;
    }
  };

  // S2.3: the realm's GameState the panels read, as the server has it
  let croftSeen: [unknown, unknown] = [undefined, undefined];
  let boardSeen: unknown = undefined;
  const mirror = () => {
    const s = g.s as unknown as Record<string, unknown>;
    for (const k of MIRRORED) {
      if (!(k in view.gs)) {
        // (a croft there was, and a snapshot without one: a realm put back to an older day)
        if (k === 'homestead' && croftSeen[0]) delete s[k];
        continue;
      }
      const v = view.gs[k];
      if (v === null || v === undefined) delete s[k];
      else s[k] = v;
    }
    // R2-live: the market's parts, and who is in the realm
    joinMarket(g.s, view.gs);
    // what the town tells: beside the state, never in `g.s.town` (the realm's own record, another shape)
    if (view.gs.town) setTownWire(g, view.gs.town as TownWire);
    view.folk.roster(g, view.gs.folk);
    // who is out with them, who would come (null: closed)
    const band = (view.gs.band as BandMirror | undefined) ?? null;
    if (band !== bandOf(g)) {
      setBand(g, band);
      g.emit('band');
    }
    // S2.4: the guild tab's indexes follow the server's guilds; the party frame reads the server's social view
    if ('guilds' in view.gs) g.sim.guilds.reindex();
    if ('social' in view.gs) applySocial(g, view.gs.social);
    // S3.5b: whose crofts there are to look at, and the one they look at; the croft's window redraws when either changed
    if ('crofts' in view.gs) tellCroftVisits(g, view.gs.crofts as CroftVisits | null);
    if (view.gs.homestead !== croftSeen[0] || view.gs.crofts !== croftSeen[1]) {
      croftSeen = [view.gs.homestead, view.gs.crofts];
      g.recalc(); // (the trophy wall's xp: hanging another piece changes nothing of the character)
      g.emit('homestead');
    }
    // (a board's op is answered before what it changed is here: an open board is drawn again once it is)
    if (view.gs.contracts !== boardSeen) {
      boardSeen = view.gs.contracts;
      g.emit('contracts');
    }
  };
  let planKey = '';
  const plan = () => {
    const st = view.sites.plan as Parameters<typeof applyPlan>[1];
    const k = JSON.stringify(st ?? null);
    if (k === planKey) return;
    planKey = k;
    if (applyPlan(g.world, st)) {
      stats.planChanges++;
      // the ground changed under the renderer's caches (the page redraws the terrain)
      g.emit('world');
    }
  };
  // L2: the chat box. A line of the server's: [_, from, text, kind, color, flags] (flags: typed by a player)
  const talk = new RealmTalk(g, (line, whisper) => sink.chat?.(line, whisper) ?? false, pageStore());
  g.realmTalk = talk;
  const hear = (c: unknown[]) => {
    const flags = Number(c[5]) || 0;
    const [from, text, kind] = [String(c[1] ?? ''), String(c[2] ?? ''), c[3] as ChatMsg['kind']];
    if (!(flags & L_PLAYER)) return g.say(from, text, kind, (c[4] as string) || undefined);
    const m: ChatMsg = { t: g.now, from, text, kind, plr: true };
    if (flags & L_OUT) m.out = true;
    g.chat.push(m);
    if (g.chat.length > 200) g.chat.shift();
    g.emit('chat', m);
  };
  const down = () => sink.live === false;
  let chatDone = false;
  // monster lore: the server's `lore` event is not forwarded, so the notes are drawn again when a field of theirs comes anew
  let notes: unknown[] = [];
  let fell: unknown[] = [];
  const notesChanged = () => {
    const p = view.player;
    if (p && (p.felled !== fell[0] || p.got !== fell[1])) {
      fell = [p.felled, p.got];
      g.emit('spoils');
    }
    if (!p || (p.beasts === notes[0] && p.beastSeen === notes[1] && p.beastDry === notes[2])) return;
    notes = [p.beasts, p.beastSeen, p.beastDry];
    g.emit('lore');
  };
  view.onChange = (what) => {
    if (what === 'snap') {
      fromServer(false);
      px = view.me.x;
      py = view.me.y;
      stats.snaps++;
      // the chat so far, once (a reconnect's snapshot does not repeat it)
      if (!chatDone) {
        chatDone = true;
        for (const c of view.chatTail) hear(c);
      }
    }
    if (what === 'player') fromServer(true);
    if (what === 'sites' || what === 'snap') {
      const s = g.s as unknown as Record<string, unknown>;
      for (const k of ['camps', 'ruins', 'places', 'works']) if (k in view.sites) s[k] = view.sites[k] ?? undefined;
      if (what === 'sites' && g.s.works?.season) g.emit('works', 'season'); // (the Yard's window, when it is open)
      plan();
    }
    if (what === 'gs' || what === 'snap') mirror();
    // (last: what the character's stats count of the realm's state is there by now)
    if (what === 'player' || what === 'snap') (g.recalc(), notesChanged());
  };

  // S2.3: the panels' ops travel to the server; what the panel gets back is the op's "on its way" answer
  g.remoteOp = (name: string, args: unknown[]) => {
    const def = (OPS as Record<string, OpDef>)[name];
    if (!def) return undefined;
    if (def.solo) {
      g.toast(REFUSAL.solo, '#ff8080');
      return def.sent;
    }
    if (!sink.op?.(name, args, opExpect(def, args, g))) g.toast('The realm is out of reach for a moment.', '#ff8080');
    return def.sent;
  };
  const methods = g as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const [name, def] of Object.entries(OPS) as [string, OpDef][]) if (def.method) methods[name] = (...a: unknown[]) => g.remoteOp!(name, a);
  view.onOpAnswer = (o, ok, err, msg) => {
    if (o === 'chat') return talk.answered(ok, err, msg);
    if (ok) return;
    // the game's own words already came as a toast ('said'); any other refusal gets one here
    if (err !== 'said') g.toast(msg || refusalOf(g, o, err ?? ''), '#ff8080', 'op', o);
    guard();
  };
  // the server checks the goals (a local check would pay a reward the server never paid)
  g.checkGoals = () => {};
  g.stopAction = () => sink.send({ t: 'stop' });
  view.onEvent = (e) => {
    switch (e[0]) {
      case 'f':
        g.floaters.push({ x: e[1] as number, y: e[2] as number, text: e[3] as string, color: e[4] as string, big: !!e[5], small: !!e[6], t: (e[7] as number) || 0 } as Floater);
        break;
      case 'x':
        g.fx.push({ kind: e[1] as string, x: e[2] as number, y: e[3] as number, tag: e[4] ? String(e[4]) : undefined, t: (e[5] as number) || 0 } as Fx);
        break;
      case 'p':
        g.projectiles.push({ x: e[1], y: e[2], tx: e[3], ty: e[4], dur: e[5], color: e[6], kind: e[7], t: e[8] || 0 } as Projectile);
        break;
      case 'c':
        hear(e);
        break;
      case 'o': {
        const st = e.length > 1 ? g.world.stations.find((s) => s.x === e[1] && s.y === e[2]) ?? null : null;
        g.openStation = st;
        g.emit('station', st);
        break;
      }
      case 'e':
        // the character's own blow lands: their weapon strikes now (the server's timer is not told)
        if (e[1] === 'sfx' && (e[2] === 'hit' || e[2] === 'crit')) g.atkTimer = g.stats.atkInterval / (g.buffs.trance > g.now ? 1.5 : 1);
        g.emit(e[1] as string, ...e.slice(2));
        break;
    }
  };

  // intents instead of the local game's own actions; a click's walk starts here at once (predicted)
  let predictUntil = 0;
  let lastSp = 4.4;
  g.clickWorld = (wx: number, wy: number, named?: GroundLoot | null) => {
    if (down()) return; // (L2: nothing starts that the server will not hear of; the page's notice says why)
    g.openStation = null;
    g.emit('station', null);
    const it = clickIntent(g, view, wx, wy, named);
    sink.send(it);
    if (it.t === 'walk' && Math.abs(it.x - px) <= PREDICT_TILES && Math.abs(it.y - py) <= PREDICT_TILES && g.world.walkable(it.x, it.y)) {
      const path = g.world.findPath(px, py, it.x, it.y, 6000);
      if (path && path.length) {
        g.path = path;
        predictUntil = view.clock() + PREDICT_WAIT;
        stats.predicted++;
      }
    }
  };
  g.useAbility = (i: number) => sink.send({ t: 'ab', i });
  g.useConsumable = (slot: number) => sink.send({ t: 'item', slot });
  g.quickDrink = () => sink.send({ t: 'quaff' });
  g.quickEat = () => sink.send({ t: 'eat' });
  g.clickAgent = () => false;

  const actionOf = (a: unknown[] | 0): Game['action'] => {
    if (!a) return null;
    switch (a[0]) {
      case 'attack': {
        const m = view.monsters.get(a[1] as number);
        return m ? { type: 'attack', monster: m } : null;
      }
      case 'gather': {
        const n = g.world.nodeOn(a[1] as number, a[2] as number);
        return n ? { type: 'gather', node: n, timer: a[3] as number } : null;
      }
      case 'dig': {
        const n = g.world.nodeOn(a[1] as number, a[2] as number);
        return n ? { type: 'dig', node: n, timer: a[3] as number } : null;
      }
      case 'station': {
        const st = g.world.stations.find((s) => s.x === a[1] && s.y === a[2]);
        return st ? { type: 'station', station: st } : null;
      }
      case 'craft': {
        const r = RECIPE[a[1] as string];
        return r ? { type: 'craft', recipe: r, left: a[2] as number, timer: a[3] as number } : null;
      }
      case 'loot': {
        const l = view.loot.get(a[1] as number);
        return l ? { type: 'loot', loot: l } : null;
      }
      default:
        return null;
    }
  };

  const step = (dt: number) => {
    sink.beat?.();
    const now = view.serverNow();
    g.s.time = Math.max(g.s.time, now);
    const me = view.me;
    const pl = p();
    if (me.sp > 0) lastSp = me.sp;
    // a new confirmed path: walk it from where we stand (it ends a predicted walk)
    if (view.pathRev !== pathRev) {
      pathRev = view.pathRev;
      g.path = view.path.map((t) => [t[0], t[1]] as [number, number]);
      predictUntil = 0;
    }
    const predicting = predictUntil > view.clock();
    // reconcile on each new message: the server's position, advanced along the path by the time since it was sent
    // (not while a predicted walk waits for the server's path: the server has not started it yet)
    if (view.recvAt !== seenRecv && !predicting) {
      seenRecv = view.recvAt;
      const lead = Math.min(0.3, Math.max(0, view.clock() - view.recvAt) + INTERP_S / 2) * me.sp;
      let [ex, ey] = [me.x, me.y];
      let left = me.mv ? lead : 0;
      for (const [tx, ty] of view.path) {
        if (left <= 0) break;
        const cx = tx + 0.5;
        const cy = ty + 0.5;
        const d = Math.hypot(cx - ex, cy - ey);
        if (d <= left) {
          ex = cx;
          ey = cy;
          left -= d;
        } else {
          ex += ((cx - ex) / d) * left;
          ey += ((cy - ey) / d) * left;
          left = 0;
        }
      }
      const err = Math.hypot(ex - px, ey - py);
      if (err > SNAP_TILES) {
        px = ex;
        py = ey;
        stats.corrections++;
        // back onto the confirmed path from the corrected spot
        g.path = view.path.map((t) => [t[0], t[1]] as [number, number]);
      } else {
        px += (ex - px) * PULL;
        py += (ey - py) * PULL;
      }
    }
    // L2: not connected: everyone stands (what was walked ahead is taken back, no key starts anything)
    if (down()) (g.path = []), (predictUntil = 0);
    // the walk between messages, at the server's pace
    g.moving = false;
    if (g.path.length) {
      // (what is left of a step past a tile's centre goes on towards the next: nothing is lost, however long the step)
      let left = (predicting ? lastSp : me.sp) * dt;
      while (left > 0 && g.path.length) {
        const [tx, ty] = g.path[0];
        const cx = tx + 0.5;
        const cy = ty + 0.5;
        const d = Math.hypot(cx - px, cy - py);
        if (Math.abs(cx - px) > 0.05) g.face = Math.sign(cx - px);
        if (d <= left) {
          px = cx;
          py = cy;
          g.path.shift();
          left -= d;
        } else {
          px += ((cx - px) / d) * left;
          py += ((cy - py) / d) * left;
          left = 0;
        }
      }
      g.moving = true;
    } else {
      // standing: settle on the server's spot (8/30 of the gap in a thirtieth of a second, however it is cut into steps)
      const settle = 1 - Math.pow(1 - 8 / 30, dt * 30);
      px += (me.x - px) * settle;
      py += (me.y - py) * settle;
      g.face = me.f || g.face;
      g.moving = me.mv === 1 && Math.hypot(me.x - px, me.y - py) > 0.05;
    }
    pl.x = px;
    pl.y = py;
    pl.hp = me.hp;
    g.cooldowns = me.cd;
    g.potionCdUntil = me.pc;
    g.buffs.trance = me.tr;
    g.invuln = me.iv ? 0.1 : 0;
    if (g.atkTimer > 0) g.atkTimer -= dt;
    g.action = down() ? null : actionOf(me.ac);
    // S2.3: the guard, now and then (a refusal runs it at once)
    if ((guardT -= dt) <= 0) {
      guardT = GUARD_EVERY;
      guard();
    }
    // held movement keys: a short walk ahead, a few times a second
    keyT -= dt;
    if ((g.keys.x || g.keys.y) && keyT <= 0 && !down()) {
      keyT = KEY_EVERY;
      const l = Math.hypot(g.keys.x, g.keys.y);
      sink.send({ t: 'walk', x: Math.floor(px + (g.keys.x / l) * KEY_STEP), y: Math.floor(py + (g.keys.y / l) * KEY_STEP) });
    }
    // others: 100 ms in the past, between two server positions
    const rt = now - INTERP_S;
    const list: Monster[] = [];
    for (const m of view.monsters.values()) {
      [m.x, m.y] = lerpAt(m, rt);
      if (m.flash > 0) m.flash -= dt;
      m.atkTimer = untilBlow(m.due - now, now - m.moved);
      list.push(m);
    }
    g.monsters = list;
    // the marks on the ground (nothing here ticks a behaviour): read off what the server said of each
    mirrorHazards(g, list);
    view.folk.step(g, rt, dt);
    g.loot = [...view.loot.values()].filter((l) => (l.entry || l.gold > 0) && l.expires > now);
    // the chunks round the player (the client's own static world), and the server's node charges on them
    g.world.follow?.(px, py);
    nodeT += dt;
    const nodesDue = nodeT >= 1;
    if (nodesDue) nodeT -= 1;
    if (view.nodes.size && (view.seq !== nodeSeq || nodesDue)) {
      nodeSeq = view.seq;
      applyNodes();
    }
    g.s.clay = view.clay;
    // visuals age as the solo game ages them
    for (const f of g.floaters) f.t += dt;
    g.floaters = g.floaters.filter((f) => f.t < 1.2);
    for (const pr of g.projectiles) pr.t += dt;
    g.projectiles = g.projectiles.filter((x) => x.t < x.dur);
    for (const f of g.fx) f.t += dt;
    g.fx = g.fx.filter((f) => f.t < 0.8);
  };
  g.update = step;
  // the snapshot this page joined with came before anyone listened: put it in place now, all of it (the sites, the mirrored
  // state, the chat so far), as a reconnect's is; else each waits for the server to change something of its kind
  if (view.snaps) view.onChange('snap');
  return { step, stats: () => ({ ...stats, snaps: view.snaps }) };
}

/** S2.3: the GameState keys the view mirrors from the server (tests). */
export function mirroredKeys(): readonly (keyof GameState)[] {
  return MIRRORED;
}
