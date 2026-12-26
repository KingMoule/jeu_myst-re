// S2.2 (docs/SERVER.md "S2.2"): the realm's view protocol over `/ws`, shared by the server (which encodes) and the
// client (which decodes, src/net/realmview.ts). Tight JSON text frames, `{ t, s?, d? }`.
//
// Up (intents only, never state; the server validates each and runs it through the same `Game` methods the UI calls):
//   hello { proto, build }  walk { x, y }  atk { id }  gather { x, y }  loot { id }  use { x, y }  ab { i }
//   item { slot }  quaff  eat  stop  ping { t }  resync
//   S2.3: hello { proto, build, name? } (a new character's name)   op { o, a, x? } (a panel's op, src/game/ops.ts: its
//   name, its arguments, what the bag and vault slots it names held on the client)
// Down:
//   welcome { proto, build, realm: { id, seed, genVersion }, pid, hz, sendHz, time, wall }   bye { reason }   (`wall`: the server's
//   clock in ms, by which the page tells the hour of the realm's day)
//   snap { k, time, me, ents, loot, w, n }       on join and after a resync: the whole view, `me.full` the character
//   d { k, time, key?, me?, add?, u?, kf?, del?, la?, lu?, ld?, ev?, w?, n? }   at SEND_HZ; `key: 1` every KEY_EVERY
//                                                 sends: `kf` (every known monster's absolute position and health)
//                                                 and the whole loot set again (the client drops what is not in them)
//   L2: chat { x, w? } (a typed line; w: 1, a whisper that begins with a name)
//   ack { s, ok, err?, msg? }   pong { t }
//   S2.3: `gs` in snap and d (every MIRROR_EVERY sends): the realm's GameState the panels show, by key, as it changes
//   (season, world boss, market, contracts, rift, the explored mask); `ch` in snap: the last chat lines
//   [t, from, text, kind, color, flags?] (flags: realm/talk.ts); R2-live: a list of rows (a part of the market, the realm's roster) goes whole once,
//   then as { d, u }, the rows gone and the rows new or changed (`partChange`, `takeGs`); `gs.town` (townkit `TownWire`)
//   whole once, then the parts of it that changed (`townChange`; one that names all of TOWN_PARTS is whole: what it leaves out is gone); bye { reason: 'name', why } when a new character needs a name (or it was refused)
// Entities are the monsters within VIEW_R tiles of the player (kept until VIEW_LEAVE): `add` [id, kind, X, Y, hp,
// maxHp, level, flags, face, look, extra] (X, Y in 1/Q tiles), `u` flat [id - previous id, mask, ...the masked values
// in order] (a position as its change in 1/Q tiles), `del` [ids], `kf` flat [id, X, Y, hp] on keyframes. `extra`
// holds the behaviour state the renderer draws (telegraphs, hazards: every optional field of a Monster), on change.
// Loot: `la`/`lu` [id, x, y, entry | 0, gold, expires], `ld` [ids]. Events `ev`: floaters, effects, projectiles, chat,
// the game's own events (toast, sfx, levelup, inv...) and the station opened. `w`: the realm's site state by key (plan
// state, camps held, ruins, places, works); `n`: nodes' charges [x, y, charges, ...] as they change.
// DOM-free (src/game).
import { SOLO_REF } from '../actor';
import type { Floater, Fx, Game, Monster, Projectile, Ref } from '../game';
import { blowReach } from '../behaviors';
import { MONSTER_FIELDS } from '../monstershape';
import { canTake } from '../shares';
import { FolkEncoder } from './folkwire';
import { MONSTER, type MonsterDef } from '../../data/monsters';
import type { TownWire } from '../townkit';
import { CUT_HOLDS, CUT_REFILL } from '../../data/kiln';

export const PROTO = 1;
/** State messages a second (the realm ticks at REALM_HZ). */
export const SEND_HZ = 10;
/** Entities within this many tiles of the player are sent; they stay until VIEW_LEAVE (hysteresis). */
export const VIEW_R = 48;
export const VIEW_LEAVE = 56;
/** Sends between keyframes (5 s at SEND_HZ). */
export const KEY_EVERY = 50;
/** Positions travel in 1/Q tiles (integers). */
export const Q = 16;
/** Monsters farther than this (tiles, on either axis) move on every other send. */
export const NEAR_R = 20;
/** Path tiles sent ahead of the player (the client walks them between messages). */
export const PATH_MAX = 64;
/** Node charges are looked at every this many sends. */
export const NODE_EVERY = 5;
/** The largest message a client may send (bytes). */
export const MAX_UP = 16 * 1024;
/** Brackets within brackets in a client's message at most (S3.6b; the page's own need a handful): past thousands, what copies or prints it overflows. */
export const MAX_DEPTH = 16;
/** Does this JSON text nest deeper than MAX_DEPTH? (Read before it is parsed; brackets inside strings do not count.) */
export function tooDeep(text: string): boolean {
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (quoted) {
      if (c === 92) i++; // (a backslash and what it escapes)
      else if (c === 34) quoted = false;
    } else if (c === 34) quoted = true;
    else if (c === 91 || c === 123) {
      if (++depth > MAX_DEPTH) return true;
    } else if (c === 93 || c === 125) depth--;
  }
  return false;
}
/** S2.3: sends between looks at the mirrored GameState (1 s at SEND_HZ). */
export const MIRROR_EVERY = 10;
/** S2.3: a character's name: 2 to 16 letters, digits, spaces, `-` or `_`, with a letter. */
export const NAME_MAX = 16;

/** S2.3: a new character's name as the realm takes it (trimmed, spaces folded), or why not. */
export function checkName(raw: unknown): { name: string } | { why: 'short' | 'chars' } {
  if (typeof raw !== 'string') return { why: 'short' };
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > NAME_MAX) return { why: 'short' };
  if (!/^[A-Za-z0-9_\- ]+$/.test(name) || !/[A-Za-z]/.test(name)) return { why: 'chars' };
  return { name };
}

/** L2: a name as an eye that skims takes it: no case, no spaces or dashes, and 0, 1 and l for the letters they pass for. */
export const nameKey = (name: string) => name.toLowerCase().replace(/[ _-]/g, '').replace(/0/g, 'o').replace(/[1l]/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't');
/** Names that would read as the game's own voice: these, and any that begins with one of the second list. */
const VOICES = new Set(['server', 'realm', 'the realm', 'mod', 'mods', 'gm', 'owner', 'host', 'staff', 'support', 'party', 'guild', 'everyone', 'nobody', 'you'].map(nameKey));
const VOICE_STARTS = ['system', 'admin', 'moderator', 'game master', 'hollowmarch'].map(nameKey);
export function realmVoice(name: string): boolean {
  // (and with a number behind it: "Server 1")
  return [name, name.replace(/[\d _-]+$/, '')].map(nameKey).some((k) => VOICES.has(k) || VOICE_STARTS.some((v) => k.startsWith(v)));
}

/** `upd` mask bits. */
export const U_POS = 1;
export const U_HP = 2;
export const U_FLAGS = 4;
export const U_FACE = 8;
export const U_EXTRA = 16;
export const U_STATS = 32;
/** `flags` bits. */
export const F_TARGET_ME = 1;
export const F_TARGET_OTHER = 2;
export const F_BOSS = 4;
/**
 * Above the flags: when a melee monster's next blow is due (F_DUE_S steps from the message's time, 0: not known). Said
 * with the flags whenever it is put off, that is after each of its blows, and taken back (0) if its quarry is out of
 * reach as it nears: all a page needs to see it draw back.
 */
export const F_DUE_SHIFT = 3;
export const F_DUE_S = 0.05;
const F_DUE_MAX = 127;

/** Game events forwarded as they are (their arguments are plain values). */
export const FORWARD_EVENTS = ['toast', 'sfx', 'levelup', 'xp', 'gold', 'hurt', 'death', 'inv', 'equip', 'goals', 'quest', 'quests', 'questRealm', 'bounty', 'resident'] as const;

/** S2.3: a panel's op as it comes up (src/game/ops.ts checks its name and arguments). */
export interface OpMsg {
  o: string;
  a: unknown[];
  x?: Record<string, string>;
}

/** An op message's shape (name, arguments, what the slots held), or null. */
export function parseOp(d: unknown): OpMsg | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const o = d as Record<string, unknown>;
  if (typeof o.o !== 'string' || o.o.length > 40 || !Array.isArray(o.a) || o.a.length > 8) return null;
  if (o.x !== undefined && (!o.x || typeof o.x !== 'object' || Array.isArray(o.x))) return null;
  return { o: o.o, a: o.a, x: o.x as Record<string, string> | undefined };
}

export type Intent =
  | { t: 'walk'; x: number; y: number }
  | { t: 'atk'; id: number }
  | { t: 'gather'; x: number; y: number }
  /** Clay dug at the cut on that tile (kiln.ts `cutUnder`). */
  | { t: 'dig'; x: number; y: number }
  | { t: 'loot'; id: number }
  | { t: 'use'; x: number; y: number }
  | { t: 'ab'; i: number }
  | { t: 'item'; slot: number }
  | { t: 'quaff' }
  | { t: 'eat' }
  | { t: 'stop' };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;
const int = (v: unknown): v is number => Number.isInteger(v) && Math.abs(v as number) < 1e9;

/** An intent from a client message (type and shape checked; the server still validates its sense), or null. */
export function parseIntent(t: unknown, d: unknown): Intent | null {
  const o = (d && typeof d === 'object' && !Array.isArray(d) ? d : {}) as Record<string, unknown>;
  switch (t) {
    case 'walk':
    case 'gather':
    case 'dig':
    case 'use':
      return num(o.x) && num(o.y) ? { t, x: o.x, y: o.y } : null;
    case 'atk':
    case 'loot':
      return int(o.id) ? { t, id: o.id } : null;
    case 'ab':
      return int(o.i) ? { t, i: o.i } : null;
    case 'item':
      return int(o.slot) ? { t, slot: o.slot } : null;
    case 'quaff':
    case 'eat':
    case 'stop':
      return { t };
    default:
      return null;
  }
}

export const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** JSON with numbers to 3 decimals (behaviour state: times and spots). */
const tight = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'number' ? r3(x) : x));

/** Monster fields that travel in the record itself or never (server-side bookkeeping); every other one is `extra`. */
const NOT_EXTRA = new Set([
  'id', 'def', 'name', 'level', 'x', 'y', 'hp', 'maxHp', 'dmg', 'armor', 'xp', 'gold', 'spawner', 'target', 'atkTimer', 'homeX', 'homeY',
  'wanderAt', 'wx', 'wy', 'boss', 'flash', 'face', 'contrib', 'teleAt', 'dead', 'size', 'color', 'accent', 'elite', 'worldBoss', 'thornPricked',
  // a notice's target mark (questboard.ts): its strikers and the posting are the server's; the client draws the elite
  'bounty',
  // the wild between the towns (src/game/wild/): whom a herd watches, what it runs from, its breath, what a pilferer found (its page sees only whether it gleams), where it runs and when it finds more, a cairn's count of its stamps, which place it was called up at, when a yoked pair next runs
  'watch', 'boltX', 'boltY', 'bolts', 'breathAt', 'stalkedBy', 'find', 'runTo', 'findAt', 'roseHp', 'stomps', 'woken', 'chainAt',
  // the wall it is getting round (skirt.ts)
  'skirt',
]);

/** The rest of a monster's fields. */
const EXTRA = MONSTER_FIELDS.filter((k) => !NOT_EXTRA.has(k));

/** The behaviour fields that name who is held or dusted: `me`, the player whose view it is, reads `player` (as on their page). */
const HOLDS = ['rootHeld', 'dusted'] as const;

/** The behaviour state the renderer draws: every optional field set on the monster. */
export function monsterExtra(m: Monster, me: Ref = SOLO_REF): Record<string, unknown> | null {
  let out: Record<string, unknown> | null = null;
  for (const k of EXTRA) {
    const v = m[k];
    if (v !== undefined) (out ??= {})[k] = v;
  }
  if (out && me !== SOLO_REF) for (const k of HOLDS) if (m[k]?.includes(me)) out[k] = m[k]!.map((r) => (r === me ? SOLO_REF : r));
  return out;
}

/** A monster's def as the client rebuilds it: its id, and the fields that differ from the data's (elites, bosses). */
export function defWire(def: MonsterDef): { id: string; o?: Partial<MonsterDef> } {
  const base = MONSTER[def.id];
  if (!base) return { id: def.id, o: { ...def } };
  let o: Record<string, unknown> | undefined;
  for (const k of Object.keys(def) as (keyof MonsterDef)[]) if (def[k] !== base[k] && JSON.stringify(def[k]) !== JSON.stringify(base[k])) (o ??= {})[k] = def[k];
  return o ? { id: def.id, o: o as Partial<MonsterDef> } : { id: def.id };
}

/** A monster's look: what never changes once it is up (name, colours, size, def overrides, elite, world boss). */
export interface LookWire {
  n: string;
  c: string;
  a: string;
  z: number;
  o?: Partial<MonsterDef>;
  e?: unknown;
  w?: string;
}

/** `me`: the ref of the player whose view it is (S3.6). */
const flagsOf = (m: Monster, me: Ref) => (m.target === me ? F_TARGET_ME : m.target ? F_TARGET_OTHER : 0) | (m.boss ? F_BOSS : 0);

/** The time to its next blow, as the flags carry it (0: it strikes nobody as things are). */
function dueOf(g: Game, m: Monster): number {
  if (!m.target || m.def.ranged || !(m.atkTimer > 0)) return 0;
  const t = g.posOf(m.target);
  if (!t || Math.hypot(t.x - m.x, t.y - m.y) > blowReach(m)) return 0;
  return Math.min(F_DUE_MAX, Math.round(m.atkTimer / F_DUE_S));
}

interface MonSent {
  x: number;
  y: number;
  hp: number;
  flags: number;
  /** When the page believes its next blow is due (the realm's time). */
  due: number;
  face: number;
  extra: string;
  maxHp: number;
  level: number;
}

/** What the player's action is, as the client rebuilds it (targets by id or by tile). */
export function actionWire(g: Game): unknown[] | 0 {
  const a = g.action;
  if (!a) return 0;
  switch (a.type) {
    case 'attack':
      return ['attack', a.monster.id];
    case 'gather':
      return ['gather', a.node.x, a.node.y, r2(a.timer)];
    case 'dig':
      return ['dig', a.node.x, a.node.y, r2(a.timer)];
    case 'station':
      return ['station', a.station.x, a.station.y];
    case 'craft':
      return ['craft', a.recipe.id, a.left, r2(a.timer)];
    case 'loot':
      return ['loot', a.loot.id];
    case 'snare':
      return ['snare', a.warren.x, a.warren.y];
    case 'ruin': {
      const s = g.world.ruins[a.ruin];
      return s ? ['ruin', s.x, s.y] : 0;
    }
    case 'place':
      return ['place', a.site.x, a.site.y];
    case 'hidden':
      return ['hidden', a.site.x, a.site.y];
    case 'barter':
      return ['barter', a.site];
  }
  return 0;
}

/** Player fields sent hot (every send) rather than in the character's patch. */
const HOT_PLAYER = new Set(['x', 'y', 'hp']);
/** Player fields patched key by key (`pk`): long, and each kill or harvest changes one key of them (spoils.ts). Keys only ever come. */
const KEYED_PLAYER = new Set(['felled', 'spoils', 'got']);

// ---- R2-live: the lists of `gs` (docs/design/r2-live.md §6). Every row has a key: its first field, or its `id`.
type Row = readonly unknown[] | { id: number };
const rowKey = (r: Row) => (Array.isArray(r) ? r[0] : (r as { id: number }).id) as number;
const inOrder = (l: readonly Row[]) => l.every((r, i) => !i || rowKey(l[i - 1]) < rowKey(r));
/** A list's change since the one a page holds: the keys gone, the rows new or changed. */
export interface PartChange {
  d: number[];
  u: Row[];
}
const changes = new WeakMap<object, { was: object; c: PartChange | null }>();

/** What turns `was` into `now`; null: only the whole list will do (keys out of order, or no less to send). */
export function partChange(was: readonly Row[], now: readonly Row[]): PartChange | null {
  // (every viewer of a part nobody owns a row of asks for the same pair)
  const known = changes.get(now);
  if (known?.was === was) return known.c;
  let c: PartChange | null = null;
  if (inOrder(was) && inOrder(now)) {
    const old = new Map(was.map((r) => [rowKey(r), r]));
    const u: Row[] = [];
    for (const r of now) {
      const o = old.get(rowKey(r));
      old.delete(rowKey(r));
      if (o === undefined || JSON.stringify(o) !== JSON.stringify(r)) u.push(r);
    }
    if (old.size + u.length < now.length || (!old.size && !u.length)) c = { d: [...old.keys()], u };
  }
  changes.set(now, { was, c });
  return c;
}

/** What a message says of the mirrored state, onto what the page holds of it (a changed list is a new array). */
export function takeGs(gs: Record<string, unknown>, got: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(got)) {
    if (k === 'town' && v && typeof v === 'object') {
      gs.town = takeTown(gs.town, v as Record<string, unknown>);
      continue;
    }
    const c = v as PartChange | null;
    if (!Array.isArray(c?.d) || !Array.isArray(c.u)) {
      gs[k] = v;
      continue;
    }
    const rows = new Map(((gs[k] as Row[] | undefined) ?? []).map((r) => [rowKey(r), r]));
    for (const id of c.d) rows.delete(id);
    for (const r of c.u) rows.set(rowKey(r), r);
    gs[k] = [...rows.values()].sort((a, b) => rowKey(a) - rowKey(b));
  }
}

// ---- The town's residents (docs/design/town/people.md §7): `gs.town` is a `TownWire`, one frozen object for everybody.
/** What every town has. A message with all of them, the news as a list, is the whole town; any other is a difference. */
const TOWN_PARTS = ['beasts', 'pot', 'marks', 'heads', 'news', 'fair'] as const satisfies readonly (keyof TownWire)[];
const wholeTown = (t: Record<string, unknown>) => Array.isArray(t.news) && TOWN_PARTS.every((k) => (t[k] ?? null) !== null);

const townChanges = new WeakMap<TownWire, { was: TownWire; c: Record<string, unknown> | null }>();

/**
 * What turns the town a page holds into `now`: the parts that are not the same object (townview.ts keeps those that read as
 * before), the news by rows ({ d, u }), null for a part that is gone. Null: nothing to say. Every viewer asks for the same pair.
 * (All of TOWN_PARTS at once, which hardly ever happens, would read as a whole town: then it is one.)
 */
export function townChange(was: TownWire, now: TownWire): Record<string, unknown> | null {
  const known = townChanges.get(now);
  if (known?.was === was) return known.c;
  let c: Record<string, unknown> | null = null;
  const a = was as unknown as Record<string, unknown>;
  const b = now as unknown as Record<string, unknown>;
  for (const k of Object.keys(b)) if (a[k] !== b[k]) (c ??= {})[k] = k === 'news' ? (partChange(was.news, now.news) ?? b[k]) : b[k];
  for (const k of Object.keys(a)) if (!(k in b)) (c ??= {})[k] = null;
  if (c && wholeTown(c)) c = b;
  townChanges.set(now, { was, c });
  return c;
}

/** The town with a message's parts in it, or the message's own when it is whole: a new object. */
function takeTown(was: unknown, got: Record<string, unknown>): Record<string, unknown> {
  const town = wholeTown(got) ? {} : { ...(was as Record<string, unknown> | undefined) };
  takeGs(town, got);
  for (const k of Object.keys(got)) if (got[k] === null) delete town[k];
  return town;
}

/** Options of an encoder (tests use smaller ones). */
export interface EncoderOptions {
  radius?: number;
  leave?: number;
  keyEvery?: number;
}

/** S2.3: what else a view mirrors: the realm's GameState by key, the last chat lines (for a snapshot). */
export interface ViewSources {
  mirror?: () => Record<string, unknown>;
  chat?: () => unknown[];
}

/**
 * One client's view of the realm (server side): the snapshot on join, then a delta per send with what changed in the
 * player's area since the last one. Keeps what it last sent of each thing.
 */
export class ViewEncoder {
  readonly radius: number;
  readonly leave: number;
  readonly keyEvery: number;
  private seq = 0;
  private sinceKey = 0;
  private mons = new Map<number, MonSent>();
  private lootSent = new Map<number, string>();
  private hot = new Map<string, string>();
  private pkeys = new Map<string, string>();
  /** The rows of KEYED_PLAYER as last sent, by `field key`. */
  private spoilsSent = new Map<string, string>();
  private inv: string[] = [];
  private site = new Map<string, string>();
  private gsSent = new Map<string, string>();
  /** R2-live: the lists as last sent, by key. */
  private gsPart = new Map<string, readonly Row[]>();
  private townSent: TownWire | null = null;
  private nodeSent = new Map<number, number>();
  /** Kilncraft: the player's own record of each cut dug, as last sent (kiln.ts makes a new one for every lump). */
  private claySent = new Map<string, readonly [number, number]>();
  private seenFx = new WeakSet<object>();
  /** R2-live: the adventurers about the player (`fk`), on a realm that has some. */
  private folk: FolkEncoder | null = null;
  private pathRef: unknown = null;
  private pathLenAtSend = 0;
  private pathSent = 0;
  private playerDirty = true;
  /** Bytes of the messages this encoder made (the caller adds what it sends). */
  messages = 0;

  constructor(
    private readonly g: Game,
    /** The realm's site state by key (plan state, camps held, ruins, places, works). */
    private readonly sites: () => Record<string, unknown>,
    o: EncoderOptions = {},
    private readonly more: ViewSources = {},
  ) {
    this.radius = o.radius ?? VIEW_R;
    this.leave = o.leave ?? VIEW_LEAVE;
    this.keyEvery = o.keyEvery ?? KEY_EVERY;
  }

  /** The character changed (an inventory or equipment event): its patch goes out with the next send. */
  touch() {
    this.playerDirty = true;
  }

  /** The whole view (on join and after a resync): the character in full, every entity, loot, sites and nodes. */
  snap(): Record<string, unknown> {
    this.mons.clear();
    this.lootSent.clear();
    this.hot.clear();
    this.pkeys.clear();
    this.site.clear();
    this.gsSent.clear();
    this.gsPart.clear();
    this.townSent = null;
    this.nodeSent.clear();
    this.claySent.clear();
    this.pathRef = null;
    this.sinceKey = 0;
    this.markSeen();
    const g = this.g;
    const full = JSON.parse(JSON.stringify(g.p)) as Record<string, unknown>;
    this.spoilsSent.clear();
    for (const [k, v] of Object.entries(full)) {
      if (HOT_PLAYER.has(k)) continue;
      if (!KEYED_PLAYER.has(k)) this.pkeys.set(k, JSON.stringify(v));
      else for (const [key, row] of Object.entries(v as object)) this.spoilsSent.set(`${k} ${key}`, JSON.stringify(row));
    }
    this.inv = g.p.inv.map((e) => JSON.stringify(e));
    this.playerDirty = false;
    const me = this.meHot() ?? {};
    (me as Record<string, unknown>).full = full;
    const out: Record<string, unknown> = { k: ++this.seq, time: r3(g.now), me, ents: this.entities(false).add ?? [], loot: this.lootDiff(true).la ?? [] };
    const fk = this.folkDiff(true, true);
    if (fk) out.fk = fk;
    out.w = this.siteDiff() ?? {};
    out.n = this.nodeDiff() ?? [];
    const cl = this.clayDiff();
    if (cl) out.cl = cl;
    if (this.more.mirror) out.gs = this.mirrorDiff() ?? {};
    if (this.more.chat) out.ch = this.more.chat();
    return out;
  }

  /** The changes since the last send (a keyframe every `keyEvery`), with `events` (already gathered for this player). */
  delta(events: unknown[] = []): Record<string, unknown> {
    const g = this.g;
    const key = ++this.sinceKey >= this.keyEvery;
    if (key) this.sinceKey = 0;
    const out: Record<string, unknown> = { k: ++this.seq, time: r3(g.now) };
    if (key) {
      out.key = 1;
      this.lootSent.clear();
    }
    const me = this.meHot();
    if (me) out.me = me;
    const e = this.entities(key);
    if (e.add) out.add = e.add;
    if (e.u) out.u = e.u;
    if (e.kf) out.kf = e.kf;
    if (e.del) out.del = e.del;
    const fk = this.folkDiff(key);
    if (fk) out.fk = fk;
    const l = this.lootDiff(key);
    if (l.la) out.la = l.la;
    if (l.lu) out.lu = l.lu;
    if (l.ld) out.ld = l.ld;
    const ev = this.visuals();
    for (const x of events) ev.push(x);
    if (ev.length) out.ev = ev;
    if (key || this.seq % NODE_EVERY === 0) {
      const w = this.siteDiff();
      if (w) out.w = w;
      const n = this.nodeDiff();
      if (n) out.n = n;
      const cl = this.clayDiff();
      if (cl) out.cl = cl;
    }
    if (this.more.mirror && this.seq % MIRROR_EVERY === 0) {
      const gs = this.mirrorDiff();
      if (gs) out.gs = gs;
    }
    return out;
  }

  private folkDiff(all: boolean, whole = false) {
    // (a realm with neither adventurers nor a second player: nobody to tell of)
    if (!this.folk && !this.g.sim.folk && this.g.roster.length < 2) return null;
    return (this.folk ??= new FolkEncoder(this.g)).diff(all, whole);
  }

  /** The mirrored GameState's keys that changed since sent (whole values: small, or seldom changed; lists by rows). */
  private mirrorDiff(): Record<string, unknown> | null {
    let out: Record<string, unknown> | null = null;
    for (const [k, v] of Object.entries(this.more.mirror!())) {
      // (the town, the same frozen object for everybody: by its parts)
      if (k === 'town') {
        const now = v as TownWire;
        const c = this.townSent ? townChange(this.townSent, now) : now;
        this.townSent = now;
        if (c) (out ??= {}).town = c;
        continue;
      }
      // (R2-live: a part the server keeps and never writes in: the same object is the same part)
      if (Array.isArray(v) && Object.isFrozen(v)) {
        const was = this.gsPart.get(k);
        if (was === v) continue;
        this.gsPart.set(k, v);
        const c = was && partChange(was, v);
        if (!c || c.d.length || c.u.length) (out ??= {})[k] = c ?? v;
        continue;
      }
      const j = JSON.stringify(v ?? null);
      if (this.gsSent.get(k) === j) continue;
      this.gsSent.set(k, j);
      (out ??= {})[k] = JSON.parse(j);
    }
    return out;
  }

  private near(x: number, y: number, r: number) {
    const p = this.g.p;
    return Math.abs(x - p.x) <= r && Math.abs(y - p.y) <= r;
  }

  /** The hot part of `me` (position, health, pace, path, action, cooldowns) and the character's patch when dirty. */
  private meHot(): Record<string, unknown> | null {
    const g = this.g;
    const p = g.p;
    const out: Record<string, unknown> = {};
    const put = (k: string, v: unknown) => {
      const j = JSON.stringify(v);
      if (this.hot.get(k) === j) return;
      this.hot.set(k, j);
      out[k] = v;
    };
    put('x', r2(p.x));
    put('y', r2(p.y));
    put('hp', Math.round(p.hp * 10) / 10);
    put('f', g.face);
    put('mv', g.moving ? 1 : 0);
    put('sp', r2(g.speed));
    put('ac', actionWire(g));
    put('cd', g.cooldowns);
    put('pc', r3(g.potionCdUntil));
    put('tr', r3(g.buffs.trance));
    put('iv', g.invuln > 0 ? 1 : 0);
    // the path ahead: a new one (or one that grew, the server refining a long walk), or the sent window running out
    const path = g.path;
    const left = this.pathSent - (this.pathLenAtSend - path.length);
    if (path !== this.pathRef || path.length > this.pathLenAtSend || (left < 16 && path.length > left)) {
      const n = Math.min(PATH_MAX, path.length);
      const flat: number[] = [];
      for (let i = 0; i < n; i++) flat.push(path[i][0], path[i][1]);
      out.pa = flat;
      this.pathRef = path;
      this.pathSent = n;
    }
    this.pathLenAtSend = path.length;
    if (this.playerDirty) {
      this.playerDirty = false;
      const patch = this.playerPatch();
      if (patch) out.p = patch;
    }
    return Object.keys(out).length ? out : null;
  }

  /** The character's top-level fields that changed (the bags slot by slot, `pi`; what things left them key by key, `pk`). */
  private playerPatch(): Record<string, unknown> | null {
    const p = this.g.p as unknown as Record<string, unknown>;
    let out: Record<string, unknown> | null = null;
    for (const k of Object.keys(p)) {
      if (HOT_PLAYER.has(k)) continue;
      if (k === 'inv' && Array.isArray(p.inv) && p.inv.length === this.inv.length) {
        const slots: unknown[] = [];
        p.inv.forEach((e, i) => {
          const j = JSON.stringify(e);
          if (j !== this.inv[i]) {
            this.inv[i] = j;
            slots.push([i, e]);
          }
        });
        if (slots.length) (out ??= {}).pi = slots;
        this.pkeys.set('inv', JSON.stringify(p.inv));
        continue;
      }
      if (KEYED_PLAYER.has(k)) {
        for (const [key, row] of Object.entries((p[k] ?? {}) as Record<string, unknown>)) {
          const j = JSON.stringify(row);
          if (this.spoilsSent.get(`${k} ${key}`) === j) continue;
          this.spoilsSent.set(`${k} ${key}`, j);
          const pk = ((out ??= {}).pk ??= {}) as Record<string, Record<string, unknown>>;
          (pk[k] ??= {})[key] = JSON.parse(j);
        }
        continue;
      }
      const j = JSON.stringify(p[k]);
      if (j === undefined || this.pkeys.get(k) === j) continue;
      this.pkeys.set(k, j);
      if (k === 'inv') this.inv = (p.inv as unknown[]).map((e) => JSON.stringify(e));
      (out ??= {})[k] = JSON.parse(j);
    }
    // the last aim put back to the plain catch takes `aims` off the character: a patch of whole fields would keep it
    if (this.pkeys.has('aims') && p.aims === undefined) {
      this.pkeys.delete('aims');
      (out ??= {}).aims = null;
    }
    return out;
  }

  /**
   * Monsters in the area: new ones in full (`add`), changed ones masked (`u`, flat), gone ones by id. Positions are in
   * 1/Q tiles: absolute in `add` and `kf`, the change since the last sent one in `u` (the client adds it up: TCP keeps
   * the order, keyframes put the absolute values back). Monsters beyond NEAR_R move on every other send. A keyframe
   * (`all`) also lists every known monster still in the area with its absolute position and health (`kf`): the client
   * drops any it holds that is in neither `kf` nor `add`.
   */
  private entities(all: boolean): { add?: unknown[]; u?: unknown[]; del?: number[]; kf?: number[] } {
    const add: unknown[] = [];
    const u: unknown[] = [];
    const kf: number[] = [];
    const del: number[] = [];
    const live = new Set<number>();
    const odd = (this.seq & 1) === 1;
    const p = this.g.p;
    let lastId = 0;
    const list = this.g.monsters.slice().sort((a, b) => a.id - b.id);
    for (const m of list) {
      if (m.dead) continue;
      const known = this.mons.get(m.id);
      if (!this.near(m.x, m.y, known ? this.leave : this.radius)) continue;
      live.add(m.id);
      const x = Math.round(m.x * Q);
      const y = Math.round(m.y * Q);
      const hp = Math.round(m.hp);
      const flags = flagsOf(m, this.g.actor.ref);
      const due = dueOf(this.g, m);
      const dueAt = this.g.now + due * F_DUE_S;
      const ex = monsterExtra(m, this.g.actor.ref);
      const extra = ex ? tight(ex) : '';
      if (!known) {
        const d = defWire(m.def);
        const look: LookWire = { n: m.name, c: m.color, a: m.accent, z: m.size };
        if (d.o) look.o = d.o;
        if (m.elite) look.e = m.elite;
        if (m.worldBoss) look.w = m.worldBoss;
        add.push([m.id, d.id, x, y, hp, Math.round(m.maxHp), m.level, flags | (due << F_DUE_SHIFT), m.face, look, ex ? JSON.parse(extra) : 0]);
        this.mons.set(m.id, { x, y, hp, flags, due: dueAt, face: m.face, extra, maxHp: Math.round(m.maxHp), level: m.level });
        continue;
      }
      let mask = 0;
      const vals: unknown[] = [];
      const far = Math.abs(m.x - p.x) > NEAR_R || Math.abs(m.y - p.y) > NEAR_R;
      if (all) {
        // a keyframe: the absolute position and health of every known one
        known.x = x;
        known.y = y;
        known.hp = hp;
        kf.push(m.id, x, y, hp);
      } else if ((known.x !== x || known.y !== y) && (!far || odd)) ((mask |= U_POS), vals.push(x - known.x, y - known.y), (known.x = x), (known.y = y));
      if (known.hp !== hp) ((mask |= U_HP), vals.push(hp), (known.hp = hp));
      // (put off by more than the rounding: it has just struck, or something holds it back; or near, and not coming)
      const late = known.due - this.g.now;
      if (known.flags !== flags || (due > 0 ? dueAt > known.due + 0.12 : late > 0.1 && late < 0.45)) ((mask |= U_FLAGS), vals.push(flags | (due << F_DUE_SHIFT)), (known.flags = flags), (known.due = dueAt));
      if (known.face !== m.face) ((mask |= U_FACE), vals.push(m.face), (known.face = m.face));
      if (known.extra !== extra) ((mask |= U_EXTRA), vals.push(ex ? JSON.parse(extra) : 0), (known.extra = extra));
      const mh = Math.round(m.maxHp);
      if (known.maxHp !== mh || known.level !== m.level) ((mask |= U_STATS), vals.push(mh, m.level), (known.maxHp = mh), (known.level = m.level));
      if (mask) {
        u.push(m.id - lastId, mask, ...vals);
        lastId = m.id;
      }
    }
    for (const id of this.mons.keys()) if (!live.has(id)) del.push(id);
    for (const id of del) this.mons.delete(id);
    return { add: add.length ? add : undefined, u: u.length ? u : undefined, del: del.length ? del : undefined, kf: all && kf.length ? kf : undefined };
  }

  private lootDiff(all: boolean): { la?: unknown[]; lu?: unknown[]; ld?: number[] } {
    const la: unknown[] = [];
    const lu: unknown[] = [];
    const ld: number[] = [];
    const live = new Set<number>();
    for (const l of this.g.loot) {
      if (!l.entry && l.gold <= 0) continue;
      if (!canTake(l, this.g.actor.ref)) continue; // (S3.6: another player's own loot is never sent)
      const known = this.lootSent.get(l.id);
      if (known === undefined && !this.near(l.x, l.y, this.radius)) continue;
      live.add(l.id);
      const rec = [l.id, r2(l.x), r2(l.y), l.entry ?? 0, l.gold, r3(l.expires)];
      const j = JSON.stringify(rec);
      if (known === j) continue;
      this.lootSent.set(l.id, j);
      (known === undefined ? la : lu).push(rec);
    }
    if (!all) for (const id of this.lootSent.keys()) if (!live.has(id)) ld.push(id);
    for (const id of ld) this.lootSent.delete(id);
    return { la: la.length ? la : undefined, lu: lu.length ? lu : undefined, ld: ld.length ? ld : undefined };
  }

  /** Visual one-shots added since the last send in the area: floaters, effects, projectiles. */
  private visuals(): unknown[] {
    const g = this.g;
    const out: unknown[] = [];
    const r = this.radius;
    const fresh = (o: object) => {
      if (this.seenFx.has(o)) return false;
      this.seenFx.add(o);
      return true;
    };
    // (S3.6b: another player's gains are theirs to read)
    for (const f of g.floaters as Floater[]) if ((!f.of || f.of === g.actor.ref) && fresh(f) && this.near(f.x, f.y, r)) out.push(['f', r2(f.x), r2(f.y), f.text, f.color, f.big ? 1 : 0, f.small ? 1 : 0, r2(f.t)]);
    for (const f of g.fx as Fx[]) if (fresh(f) && this.near(f.x, f.y, r)) out.push(['x', f.kind, r2(f.x), r2(f.y), f.tag ?? 0, r2(f.t)]);
    for (const p of g.projectiles as Projectile[]) if (fresh(p) && this.near(p.x, p.y, r)) out.push(['p', r2(p.x), r2(p.y), r2(p.tx), r2(p.ty), r2(p.dur), p.color, p.kind, r2(p.t)]);
    return out;
  }

  private markSeen() {
    const g = this.g;
    for (const f of g.floaters) this.seenFx.add(f);
    for (const f of g.fx) this.seenFx.add(f);
    for (const p of g.projectiles) this.seenFx.add(p);
  }

  private siteDiff(): Record<string, unknown> | null {
    let out: Record<string, unknown> | null = null;
    for (const [k, v] of Object.entries(this.sites())) {
      const j = JSON.stringify(v ?? null);
      if (this.site.get(k) === j) continue;
      this.site.set(k, j);
      (out ??= {})[k] = v ?? null;
    }
    return out;
  }

  /**
   * The clay cuts in the area this player has dug since sent, flat: the shoal's tile (y * mapW + x), the lumps left, when the last
   * one was dug (the page fills the cut again by itself, CUT_REFILL later). An older page does not read it.
   */
  private clayDiff(): number[] | null {
    const own = this.g.actor.mine.clay;
    if (!own) return null;
    for (const k of this.claySent.keys()) if (!own[k]) this.claySent.delete(k);
    const out: number[] = [];
    const W = this.g.world.mapW;
    for (const k in own) {
      const d = own[k];
      const at = Number(k);
      if (this.claySent.get(k) === d || this.g.now - d[1] >= CUT_REFILL || !this.near(at % W, Math.floor(at / W), this.radius)) continue;
      this.claySent.set(k, d);
      out.push(at, CUT_HOLDS - d[0], r2(d[1]));
    }
    return out.length ? out : null;
  }

  /** Nodes in the area whose charges changed since sent (all of them the first time they are in the area). */
  private nodeDiff(): number[] | null {
    const p = this.g.p;
    const r = this.radius;
    const out: number[] = [];
    const W = this.g.world.mapW;
    for (const n of this.g.world.nodesIn(Math.floor(p.x - r), Math.floor(p.y - r), Math.ceil(p.x + r), Math.ceil(p.y + r))) {
      const k = n.y * W + n.x;
      if (this.nodeSent.get(k) === n.charges) continue;
      this.nodeSent.set(k, n.charges);
      out.push(n.x, n.y, n.charges);
    }
    return out.length ? out : null;
  }
}
