/**
 * S2.2 (docs/SERVER.md "S2.2"): the client's view of the server's realm. `RealmView` keeps what the server said (the
 * realm's wire protocol, src/game/realm/wire.ts): monsters, loot, the character, sites and node charges. Bound to a
 * local `Game` (`bindGame`), it becomes that game's whole update: the static world is the client's own (built from the
 * seed; terrain is never streamed), the monsters and loot are the server's, other entities are drawn 100 ms in the past
 * between two server positions, and the player's own walk is predicted along the path the server confirmed, then
 * corrected (a gentle pull, or a snap beyond a tile and a half). Clicks, abilities and consumables become intents.
 * No DOM here (the socket is src/net/realmclient.ts), so the tests run it in Node.
 */
import type { Floater, Fx, Game, GroundLoot, Monster, Projectile } from '../game/game';
import { MONSTER, type MonsterDef } from '../data/monsters';
import { RECIPE } from '../data/recipes';
import type { PlayerState } from '../game/state';
import type { InvEntry } from '../data/items';
import { F_BOSS, F_TARGET_ME, F_TARGET_OTHER, Q, VIEW_LEAVE, U_EXTRA, U_FACE, U_FLAGS, U_HP, U_POS, U_STATS, type Intent, type LookWire } from '../game/realm/wire';
import { ruinAt } from '../game/ruins';
import { placeAt } from '../game/places';
import { campFireAt } from '../game/campbarter';
import { skyLift } from '../game/behaviors';

/** Other entities are drawn this far in the past (s), between two server positions. */
export const INTERP_S = 0.1;
/** The player's predicted position snaps to the server's beyond this many tiles; nearer, it is pulled gently. */
export const SNAP_TILES = 1.5;
/** How much of the gap to the server's position a correction closes. */
export const PULL = 0.25;
/** Held movement keys send a walk this many tiles ahead, this often (s). */
const KEY_STEP = 3;
const KEY_EVERY = 0.2;

/** A monster as the view keeps it: the game's shape, plus the last two server positions and their times. */
export interface ViewMonster extends Monster {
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
  /** The path the server confirmed (tiles ahead of its position). */
  path: [number, number][] = [];
  /** Bumped when a new path arrives (the binding restarts its walk on it). */
  pathRev = 0;
  /** The realm's site state by key (plan, camps, ruins, places, works). */
  readonly sites: Record<string, unknown> = {};
  /** Node charges by tile (y * mapW + x is the binding's business: here "x,y"). */
  readonly nodes = new Map<string, number>();
  /** Server time of the last state message, and the local clock (s) it arrived at. */
  time = 0;
  recvAt = 0;
  seq = 0;
  /** Messages whose sequence skipped one (the view asks for a resync). */
  gaps = 0;
  snaps = 0;
  keys = 0;
  welcome: { proto: number; build: string; realm: { id: string; seed: number; genVersion: number }; pid: string; hz: number; sendHz: number; time: number } | null = null;
  bye: { reason: string; retryInS?: number } | null = null;
  /** Events (`ev`), handed to the binding (or kept for tests) as they arrive. */
  onEvent: ((e: unknown[]) => void) | null = null;
  /** Intent acks: refusals counted by reason. */
  readonly refused: Record<string, number> = {};
  acks = 0;
  /** The local clock (seconds). */
  clock: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  /** Ask the server for a fresh snapshot (the socket's job). */
  resync: (() => void) | null = null;
  /** The binding's hook: something changed that it mirrors (the character, sites). */
  onChange: ((what: 'player' | 'sites' | 'snap') => void) | null = null;

  /** One message from the server. */
  apply(m: Msg) {
    switch (m.t) {
      case 'welcome':
        this.welcome = m.d;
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
      case 'ack':
        this.acks++;
        if (m.d && m.d.ok === false) this.refused[m.d.err] = (this.refused[m.d.err] ?? 0) + 1;
        break;
    }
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
    const { full, ...hot } = d.me;
    this.player = full;
    this.hot(hot);
    for (const a of d.ents) this.add(a);
    for (const l of d.loot) this.putLoot(l);
    Object.assign(this.sites, d.w);
    this.putNodes(d.n);
    this.onChange?.('snap');
  }

  private delta(d: any) {
    this.stamp(d);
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
      for (const id of [...this.monsters.keys()]) if (!ents.has(id)) this.monsters.delete(id);
      const loot = new Set<number>((d.la ?? []).map((a: unknown[]) => a[0] as number));
      for (const id of [...this.loot.keys()]) if (!loot.has(id)) this.loot.delete(id);
    }
    if (d.me) this.hot(d.me);
    for (const a of d.add ?? []) this.add(a);
    if (d.u) this.upd(d.u);
    for (const id of d.del ?? []) this.monsters.delete(id);
    for (const l of d.la ?? []) this.putLoot(l);
    for (const l of d.lu ?? []) this.putLoot(l);
    for (const id of d.ld ?? []) this.loot.delete(id);
    if (d.w) {
      Object.assign(this.sites, d.w);
      this.onChange?.('sites');
    }
    if (d.n) this.putNodes(d.n);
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
      // the bags come slot by slot (`pi`), every other field whole
      const { pi, ...fields } = p as { pi?: [number, InvEntry | null][] };
      Object.assign(this.player, fields);
      for (const [i, e] of pi ?? []) this.player.inv[i] = e;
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

  private setFlags(m: ViewMonster, flags: number) {
    m.target = flags & F_TARGET_ME ? 'player' : flags & F_TARGET_OTHER ? 'other' : null;
    m.boss = (flags & F_BOSS) !== 0;
  }

  private setExtra(m: ViewMonster, extra: Record<string, unknown> | 0) {
    const r = m as unknown as Record<string, unknown>;
    for (const k of m.exKeys) delete r[k];
    m.exKeys = extra ? Object.keys(extra) : [];
    if (extra) Object.assign(r, extra);
  }

  /** A new server position (in 1/Q tiles): the last one becomes the start of the interpolation. */
  private moveTo(m: ViewMonster, qx: number, qy: number) {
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

  /** The server's time now, as best known (the last message's, advanced by the local clock, at most 0.5 s). */
  serverNow(): number {
    return this.time + Math.min(0.5, Math.max(0, this.clock() - this.recvAt));
  }
}

/** Where a monster stands at server time `t` (between its last two positions; held at the newest). */
export function lerpAt(m: ViewMonster, t: number): [number, number] {
  const span = m.bt - m.at;
  if (span <= 0 || t >= m.bt) return [m.bx, m.by];
  const k = Math.max(0, (t - m.at) / span);
  return [m.ax + (m.bx - m.ax) * k, m.ay + (m.by - m.ay) * k];
}

/** The intent a click at (wx, wy) means, as the solo game would read it (no local state changes). */
export function clickIntent(g: Game, view: RealmView, wx: number, wy: number): Intent {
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
  for (const l of view.loot.values()) if (Math.hypot(l.x - wx, l.y - wy) < 0.7) return { t: 'loot', id: l.id };
  if (g.world.nodeOn(tx, ty)) return { t: 'gather', x: tx, y: ty };
  const w = g.world;
  const site =
    w.warrenAt.has(w.idx(tx, ty)) ||
    ruinAt(g, tx, ty) >= 0 ||
    !!placeAt(g, tx, ty) ||
    !!campFireAt(g, wx, wy) ||
    w.stations.some((s) => tx >= s.bx && tx < s.bx + s.w && ty >= s.by && ty <= s.by + s.h && (s.id !== 'homestead' || !w.walkable(tx, ty)));
  if (site) return { t: 'use', x: wx, y: wy };
  return { t: 'walk', x: tx, y: ty };
}

/** The socket side a bound game sends its intents through. */
export interface IntentSink {
  send(it: Intent): void;
}

/**
 * Makes `g` a view of the server's realm: its update runs the view (`step`), its clicks, abilities and consumables
 * become intents. The game must be a chunked realm built from the server's seed (`welcome.realm`).
 */
export function bindGame(g: Game, view: RealmView, sink: IntentSink): { step: (dt: number) => void; stats: () => { corrections: number; snaps: number } } {
  const stats = { corrections: 0, snaps: 0 };
  // nothing of the local simulation stays: the server's monsters and loot replace it
  g.monsters = [];
  g.loot = [];
  if (view.player) g.s.player = view.player;
  g.recalc();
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
  let nodeTick = 0;
  const applyNodes = () => {
    const far = VIEW_LEAVE + 16;
    for (const [k, c] of view.nodes) {
      const [x, y] = k.split(',').map(Number);
      if (Math.abs(x - px) > far || Math.abs(y - py) > far) {
        view.nodes.delete(k);
        continue;
      }
      const n = g.world.nodeOn(x, y);
      if (n) n.charges = c;
    }
  };

  view.onChange = (what) => {
    if (what === 'snap') {
      if (view.player) g.s.player = view.player;
      px = view.me.x;
      py = view.me.y;
      stats.snaps++;
    }
    if (what === 'player' || what === 'snap') g.recalc();
    if (what === 'sites' || what === 'snap') {
      const s = g.s as unknown as Record<string, unknown>;
      for (const k of ['camps', 'ruins', 'places', 'works']) if (k in view.sites) s[k] = view.sites[k] ?? undefined;
    }
  };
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
        g.say(e[1] as string, e[2] as string, e[3] as never, (e[4] as string) || undefined);
        break;
      case 'o': {
        const st = e.length > 1 ? g.world.stations.find((s) => s.x === e[1] && s.y === e[2]) ?? null : null;
        g.openStation = st;
        g.emit('station', st);
        break;
      }
      case 'e':
        g.emit(e[1] as string, ...e.slice(2));
        break;
    }
  };

  // intents instead of the local game's own actions
  g.clickWorld = (wx: number, wy: number) => {
    g.openStation = null;
    g.emit('station', null);
    sink.send(clickIntent(g, view, wx, wy));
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
    const now = view.serverNow();
    g.s.time = Math.max(g.s.time, now);
    const me = view.me;
    const pl = p();
    // a new confirmed path: walk it from where we stand
    if (view.pathRev !== pathRev) {
      pathRev = view.pathRev;
      g.path = view.path.map((t) => [t[0], t[1]] as [number, number]);
    }
    // reconcile on each new message: the server's position, advanced along the path by the time since it was sent
    if (view.recvAt !== seenRecv) {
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
    // the walk between messages, at the server's pace
    g.moving = false;
    if (g.path.length) {
      const [tx, ty] = g.path[0];
      const cx = tx + 0.5;
      const cy = ty + 0.5;
      const d = Math.hypot(cx - px, cy - py);
      const stepLen = me.sp * dt;
      if (d <= stepLen) {
        px = cx;
        py = cy;
        g.path.shift();
      } else {
        px += ((cx - px) / d) * stepLen;
        py += ((cy - py) / d) * stepLen;
        if (Math.abs(cx - px) > 0.05) g.face = Math.sign(cx - px);
      }
      g.moving = true;
    } else {
      // standing: settle on the server's spot
      px += (me.x - px) * Math.min(1, dt * 8);
      py += (me.y - py) * Math.min(1, dt * 8);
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
    g.action = actionOf(me.ac);
    // held movement keys: a short walk ahead, a few times a second
    keyT -= dt;
    if ((g.keys.x || g.keys.y) && keyT <= 0) {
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
      list.push(m);
    }
    g.monsters = list;
    g.loot = [...view.loot.values()].filter((l) => (l.entry || l.gold > 0) && l.expires > now);
    // the chunks round the player (the client's own static world), and the server's node charges on them
    g.world.follow?.(px, py);
    if (view.nodes.size && (view.seq !== nodeSeq || ++nodeTick % 30 === 0)) {
      nodeSeq = view.seq;
      applyNodes();
    }
    // visuals age as the solo game ages them
    for (const f of g.floaters) f.t += dt;
    g.floaters = g.floaters.filter((f) => f.t < 1.2);
    for (const pr of g.projectiles) pr.t += dt;
    g.projectiles = g.projectiles.filter((x) => x.t < x.dur);
    for (const f of g.fx) f.t += dt;
    g.fx = g.fx.filter((f) => f.t < 0.8);
  };
  g.update = step;
  return { step, stats: () => ({ ...stats, snaps: view.snaps }) };
}
