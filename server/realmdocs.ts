// S3.6a (docs/design/server-s3.md "Build plan S3.6"): the realm's three kinds of document and what goes between them and
// the Game. Under `realms/<id>/`:
// - `state`: the realm (`RealmDoc`): its plan, timers and rng, its half of the GameState, and `carry`, a copy of the
//   document of everyone who is in the realm (or left and is not on disk yet): the realm and the characters it has just
//   traded with are saved in ONE atomic write, so no crash can leave goods on both sides, or on neither.
// - `players/<pid>`: one character with their own world (`PlayerDoc`), written after `state`. The newer (`seq`) of this
//   and the carried copy is the character.
// - `names`: the register (`NamesDoc`): every character's name and public number `n`; the realm knows them as `p:<n>`. S3.6c:
//   and those of deleted characters (`gone`): that entry is the deletion, whatever documents of theirs are still there.
//   It holds their player id too: a version 1 document carries no number.
// Here: the versions and their migrations, the split of an S2 realm (one GameState for the realm and "the player"), and
// the repairs of a player's own world as they join. Nothing here touches a running Game.
import { REALM2_BEACONS, REALM2_REGIONS, REALM2_WORKS, type RegionId } from '../src/data/realm2';
import { BASE, MAT } from '../src/data/items';
import { SOLO_REF, type PlayerWorld } from '../src/game/actor';
import { boxed, setAside } from '../src/game/aside';
import { sponsorOwner } from '../src/game/caravans';
import { newContracts, type ContractsState } from '../src/game/contracts';
import type { Ref } from '../src/game/game';
import { newMailbox } from '../src/game/mail';
import { newMarket } from '../src/game/market';
import { migrate, newGame } from '../src/game/save';
import { ensureOwnSeason } from '../src/game/seasons';
import type { SeasonOwnWork } from '../src/game/seasonsave';
import { SAVE_VERSION, type GameState, type Mailbox, type PlayerState } from '../src/game/state';
import { newTele } from '../src/game/telemetry';
import { ensureOwnWorks } from '../src/game/works';
import { DataFormatError } from './storage';

/** The realm document's format (`realms/<id>/state`); a newer one is refused (never overwritten). 2 (S3.6a): `seq`, `next`, `carry`. */
export const REALM_DOC_VERSION = 2;
/** A player document's format (`realms/<id>/players/<pid>`). 2 (S3.6a): `n`, `seq`, `world`. */
export const PLAYER_DOC_VERSION = 2;
/** The register's format (`realms/<id>/names`). 2 (S3.6a): `next`, `who`. */
export const NAMES_DOC_VERSION = 2;

type Rec = Record<string, unknown>;
const record = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const whole = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
const copy = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

/** `realms/<id>/state`. */
export interface RealmDoc {
  v: number;
  id: string;
  seed: number;
  genVersion: number;
  /** The save's number: one more at every save and every leave. */
  seq: number;
  /** The next character's public number (also in the register: the greater counts). */
  next: number;
  /** Everyone in the realm, and those who left and are not in `players/` yet, as of this save. By player id. */
  carry: Record<string, PlayerDoc>;
  /** Woven lands, built works, lit beacons (RealmPlan.state). */
  plan: { woven: RegionId[]; built: string[]; lit: string[] };
  /** Game times by the realm's own ids (chunk * 256 + n): regional elites away until, camps held until. */
  timers: { elites: [number, number][]; camps: [number, number][] };
  /** The game's rng, so a restart goes on with the same rolls. */
  rng: number;
  /** The realm's half of its GameState: no player, nothing of a player's own (save.ts `saveJson` form; `SAVE_VERSION` inside). */
  world: Rec;
}

/** `realms/<id>/players/<pid>`. */
export interface PlayerDoc {
  v: number;
  id: string;
  /** Their public number: the realm's records name them `p:<n>`. 0: not numbered yet (a version 1 document). */
  n: number;
  /** The save it is from (`RealmDoc.seq`). */
  seq: number;
  /** The character (position included, `x`, `y`), and their own world, in the GameState's `SAVE_VERSION`. */
  character: PlayerState;
  saveVersion: number;
  world: PlayerWorld;
}

/** `realms/<id>/names`. */
export interface NamesDoc {
  v: number;
  next: number;
  who: Record<string, { n: number; name: string }>;
  /** S3.6c: deleted characters: their numbers are never used again, and nobody takes their names. (`pid`: not in the first ones written.) */
  gone?: { n: number; name: string; pid?: string }[];
}

export const refFor = (n: number): Ref => `p:${n}`;

/**
 * Migrations of the realm document: `REALM_MIGRATIONS[n]` upgrades a doc from version n to n + 1. Never edit a
 * released one; add the next. 1 -> 2 is only the frame: what was "the player's" in `world` goes to a character's
 * document, which needs them (`splitV1`, called by the host's boot).
 */
export const REALM_MIGRATIONS: Record<number, (doc: Rec) => void> = {
  1: (d) => void Object.assign(d, { seq: 0, next: 1, carry: {} }),
};
/** Migrations of a player document, same rules. The character inside also runs through save.ts `migrate`. */
export const PLAYER_MIGRATIONS: Record<number, (doc: Rec) => void> = {
  1: (d) => {
    Object.assign(d, { n: 0, seq: 0, world: typeof d.explored === 'string' ? { realm2: { explored: d.explored } } : {} });
    delete d.explored;
  },
};
/** Migrations of the register, same rules. */
export const NAMES_MIGRATIONS: Record<number, (doc: Rec) => void> = {
  // 1 -> 2: `names` was lowercased name -> player id; everyone is numbered in the order they came
  1: (d) => {
    const who: NamesDoc['who'] = {};
    let next = 1;
    for (const [name, pid] of Object.entries(record(d.names) ? d.names : {})) if (typeof pid === 'string' && !who[pid]) who[pid] = { n: next++, name };
    Object.assign(d, { next, who });
    delete d.names;
  },
};

function upgrade(raw: unknown, what: string, to: number, steps: Record<number, (d: Rec) => void>): Rec {
  if (!record(raw)) throw new Error(`${what}: not an object`);
  let v = Number.isInteger(raw.v) ? (raw.v as number) : 1;
  if (v > to) throw new DataFormatError(`${what} is version ${v}, newer than this build reads (${to})`);
  for (; v < to; v++) steps[v]?.(raw);
  raw.v = v;
  return raw;
}

/** The realm document, upgraded to this build's version (throws `DataFormatError` on a newer one). Upgrades `raw` in place. */
export function migrateRealmDoc(raw: unknown): RealmDoc {
  const doc = upgrade(raw, 'realm document', REALM_DOC_VERSION, REALM_MIGRATIONS);
  const plan = (doc.plan ?? {}) as Partial<RealmDoc['plan']>;
  const timers = (doc.timers ?? {}) as Partial<RealmDoc['timers']>;
  const pairs = (a: unknown) => (Array.isArray(a) ? a.filter((p): p is [number, number] => Array.isArray(p) && Number.isInteger(p[0]) && Number.isFinite(p[1])) : []);
  const ids = (a: unknown, known: Set<string>) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && known.has(x)) : []);
  return {
    v: REALM_DOC_VERSION,
    id: String(doc.id ?? ''),
    seed: Number(doc.seed) >>> 0,
    genVersion: Number(doc.genVersion) || 0,
    seq: whole(doc.seq),
    next: whole(doc.next) || 1,
    carry: Object.fromEntries(Object.entries(record(doc.carry) ? doc.carry : {}).filter(([, d]) => record(d))) as RealmDoc['carry'],
    // content ids never change once released; an unknown one (a doc from a later build's content) is dropped, never fatal
    plan: {
      woven: ids(plan.woven, new Set(REALM2_REGIONS.map((r) => r.id))) as RegionId[],
      built: ids(plan.built, new Set(REALM2_WORKS.map((w) => w.id))),
      lit: ids(plan.lit, new Set(REALM2_BEACONS.map((b) => b.id))),
    },
    timers: { elites: pairs(timers.elites), camps: pairs(timers.camps) },
    rng: Number(doc.rng) >>> 0,
    world: record(doc.world) ? doc.world : {},
  };
}

/** The register, upgraded; entries out of shape are left out (they are made again from the character's document). */
export function migrateNamesDoc(raw: unknown): NamesDoc {
  const doc = upgrade(raw ?? { v: NAMES_DOC_VERSION }, 'names document', NAMES_DOC_VERSION, NAMES_MIGRATIONS);
  const who: NamesDoc['who'] = {};
  const used = new Set<number>();
  for (const [pid, e] of Object.entries(record(doc.who) ? doc.who : {})) {
    if (!record(e) || typeof e.name !== 'string' || !whole(e.n) || used.has(e.n as number)) continue;
    used.add(e.n as number);
    who[pid] = { n: e.n as number, name: e.name };
  }
  const gone = (Array.isArray(doc.gone) ? doc.gone : []).filter((e): e is { n: number; name: string; pid?: unknown } => record(e) && !!whole(e.n) && typeof e.name === 'string').map(({ n, name, pid }) => ({ n, name, ...(typeof pid === 'string' ? { pid } : {}) }));
  return { v: NAMES_DOC_VERSION, next: Math.max(whole(doc.next), 1, ...[...used, ...gone.map((e) => e.n)].map((n) => n + 1)), who, ...(gone.length ? { gone } : {}) };
}

/**
 * A player document, upgraded: its frame only (`openPlayer` repairs what is inside as they join). Upgrades `raw` in
 * place. `pid`: whose it must be; another character's document is refused.
 */
export function migratePlayerDoc(raw: unknown, pid?: string): PlayerDoc {
  const doc = upgrade(raw, 'a player document', PLAYER_DOC_VERSION, PLAYER_MIGRATIONS);
  if (pid !== undefined && doc.id && doc.id !== pid) throw new Error(`the document of ${pid} is another character's`);
  return {
    v: PLAYER_DOC_VERSION,
    id: pid ?? String(doc.id ?? ''),
    n: whole(doc.n),
    seq: whole(doc.seq),
    character: doc.character as PlayerState,
    saveVersion: whole(doc.saveVersion) || SAVE_VERSION,
    world: (record(doc.world) ? doc.world : {}) as PlayerWorld,
  };
}

// ------------------------------------------------------------------ a player's own world, repaired as they join
/** What of a contracts record is a player's own (the rest is the board's, on the realm). */
export const OWN_CONTRACTS = ['rep', 'title', 'rivalLost', 'byPlayer', 'gearDone', 'grandsDone', 'gatherGifts', 'sponsorAt', 'sponsored', 'wildHunt', 'grand'] as const satisfies readonly (keyof ContractsState)[];

/** The player's part of a contracts record, alone in one (its board is empty). */
export function ownContracts(c: Rec): ContractsState {
  const own: Rec = { ...newContracts() };
  for (const k of OWN_CONTRACTS) if (c[k] !== undefined) own[k] = c[k];
  const g = own.grand;
  if (g !== undefined && !(record(g) && Number.isFinite(g.week) && Array.isArray(g.lines) && g.lines.every((l) => record(l) && typeof l.mat === 'string' && count(l.qty) && Number.isFinite(l.got)))) delete own.grand;
  return own as unknown as ContractsState;
}

/** A mailbox with only what the game knows and can count. */
function soundMailbox(v: Rec): Mailbox {
  const m = newMailbox();
  m.gold = count(v.gold);
  for (const [id, q] of Object.entries(record(v.mats) ? v.mats : {})) if (Object.hasOwn(MAT, id) && count(q)) m.mats[id] = q as number;
  if (Array.isArray(v.items)) m.items = v.items.filter((it) => record(it) && typeof it.base === 'string' && Object.hasOwn(BASE, it.base));
  return m;
}

/** Keys of a `PlayerWorld` that save.ts `migrate` repairs in a GameState of the same shape. */
const LIKE_SOLO = ['ruins', 'outpost', 'places', 'contracts', 'rivalry', 'favor', 'homestead', 'clay'] as const;

/** The game's context a repair needs: the realm's clock and adventurers (a rival, a lender). */
export type RepairContext = Pick<GameState, 'time' | 'agents'>;

/** `character` with `world` through save.ts `migrate`: a solo-shaped GameState holding them and little else. */
function throughSave(d: PlayerDoc, world: Rec, at: RepairContext): { character: PlayerState; world: PlayerWorld } {
  const who = [world.rivalry, world.favor].map((v) => (record(v) && record(v.cur) ? v.cur.from : undefined));
  const agents = at.agents.filter((a) => who.includes(a.id)).map((a) => ({ id: a.id, name: a.name, xp: {} }));
  const raw: Rec = { version: d.saveVersion, seed: 0, time: at.time, player: copy(d.character), agents, market: newMarket() };
  for (const k of LIKE_SOLO) if (record(world[k])) raw[k] = copy(world[k]);
  const had = new Set(Object.keys(raw));
  const s = migrate(raw);
  const w: PlayerWorld = {};
  if (had.has('ruins')) (w.ruins = s.ruins), delete w.ruins!.by;
  // (the caravans' tally and the ports are the realm's)
  if (had.has('outpost')) w.outpost = { seen: s.outpost!.seen, found: s.outpost!.found, tally: 0 };
  if (had.has('places')) (w.places = s.places), (w.places!.stones = 0);
  if (had.has('contracts')) w.contracts = ownContracts(s.contracts as unknown as Rec);
  if (s.rivalry) w.rivalry = s.rivalry;
  if (s.favor) w.favor = s.favor;
  // S3.5b: their croft, repaired as a solo one is (homestead.ts `ensureHomestead`)
  if (had.has('homestead') && s.homestead) w.homestead = s.homestead;
  if (s.clay) w.clay = s.clay;
  return { character: s.player, world: w };
}

/**
 * The character and their own world as the Game takes them: every part through the game's own repairs, with this realm's
 * clock. A part that cannot be repaired is left out and named in `lost` (the host keeps the document aside); a character
 * that cannot be read throws (nothing is written over them).
 */
export function openPlayer(d: PlayerDoc, at: RepairContext): { character: PlayerState; world: PlayerWorld; lost: string[] } {
  const raw = d.world as Rec;
  const lost = Object.keys(raw).filter((k) => !record(raw[k]));
  let out: { character: PlayerState; world: PlayerWorld };
  try {
    out = throughSave(d, raw, at);
  } catch {
    out = throughSave(d, {}, at);
    for (const k of LIKE_SOLO) {
      if (!record(raw[k])) continue;
      try {
        Object.assign(out.world, throughSave(d, { [k]: raw[k] }, at).world);
      } catch {
        lost.push(k);
      }
    }
  }
  const w = out.world;
  if (record(raw.mailbox)) (w.mailbox = soundMailbox(raw.mailbox)), setAside(out.character, boxed(raw.mailbox.mats, raw.mailbox.items));
  if (record(raw.works)) (w.works = copy(raw.works) as PlayerWorld['works']), ensureOwnWorks(w);
  if (record(raw.season)) w.season = ensureOwnSeason({ keepsakes: raw.season.keepsakes as number | undefined, flair: copy(raw.season.flair) as never });
  if (record(raw.tele)) w.tele = copy(raw.tele) as unknown as PlayerWorld['tele']; // (telemetry.ts repairs it on use)
  const seen = record(raw.realm2) ? raw.realm2.explored : undefined;
  if (typeof seen === 'string' && seen.length <= 4096) w.realm2 = { explored: seen };
  return { ...out, lost };
}

// ------------------------------------------------------------------ the split of an S2 realm (version 1 -> 2)
/** Whose was everything the S2 realm kept for "the player"? The character who has played the most (a tie: the lower id). */
export function pickHeir(docs: PlayerDoc[]): PlayerDoc | null {
  const played = (d: PlayerDoc) => count((d.character as PlayerState | undefined)?.stats?.playSeconds);
  return docs.reduce<PlayerDoc | null>((a, b) => (!a || played(b) > played(a) || (played(b) === played(a) && b.id < a.id) ? b : a), null);
}

/** `o[from]` becomes `o[to]` (added to what is there: both are amounts). */
function rename(o: unknown, from: string, to: string) {
  if (!record(o) || !Object.hasOwn(o, from)) return;
  const v = o[from];
  delete o[from];
  if (o[to] === undefined) o[to] = v;
  else if (typeof v === 'number') o[to] = count(o[to]) + v;
}

/**
 * Takes out of an S2 realm's `world` all that was "the player's", into `heir.world`, and names the heir (`p:<n>`) in the
 * realm's records where they said `player`. Both are changed in place. Raw data, not repaired yet: every step checks the
 * shape it reads. Without an heir (nobody ever played) the player's half is dropped.
 */
export function splitV1(world: Rec, heir: PlayerDoc | null) {
  const own: Rec = heir ? (heir.world as Rec) : {};
  const me = refFor(heir?.n ?? 0); // (`p:0` is nobody's number)
  const name = heir ? String(heir.character?.name ?? '') : '';
  const list = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(record) : []);
  // whole keys
  for (const k of ['rivalry', 'favor'] as const) if (world[k] !== undefined) (own[k] = world[k]), delete world[k];
  // (before v0.190 the map they had explored was the realm's; since, it is in their own document)
  if (record(world.realm2) && !own.realm2) own.realm2 = { explored: world.realm2.explored };
  delete world.realm2;
  // the Trading Post: the mailbox; orders, listings and sponsored crates keep their owner under the new name
  const mk = record(world.market) ? world.market : {};
  if (record(mk.mailbox)) own.mailbox = mk.mailbox;
  mk.mailbox = newMailbox();
  for (const o of list(mk.orders)) {
    if (o.owner === SOLO_REF) o.owner = me;
    else if (o.owner === sponsorOwner(SOLO_REF)) o.owner = sponsorOwner(me);
  }
  for (const l of list(mk.listings)) if (l.seller === SOLO_REF) l.seller = me;
  if (record(world.sponsorCargo) && world.sponsorCargo.by === undefined) world.sponsorCargo.by = me;
  // old ruins: their searches; the realm keeps the days an adventurer was there first
  if (record(world.ruins)) {
    const r = world.ruins;
    const d = record(r.d) ? r.d : {};
    const by = record(r.by) ? r.by : {};
    const theirs = Object.fromEntries(Object.entries(d).filter(([k]) => !Object.hasOwn(by, k)));
    const realms = Object.fromEntries(Object.entries(d).filter(([k]) => Object.hasOwn(by, k)));
    own.ruins = { ...r, d: theirs };
    delete (own.ruins as Rec).by;
    if (Object.keys(realms).length) world.ruins = { d: realms, dry: 0, n: 0, relics: 0, by };
    else delete world.ruins;
  }
  if (record(world.places)) {
    own.places = { ...world.places, stones: 0 };
    world.places = { found: [], seen: [], d: {}, stones: count(world.places.stones) };
  }
  if (record(world.outpost)) {
    const { seen, found, ...realms } = world.outpost;
    own.outpost = { seen, found, tally: 0 };
    world.outpost = { ...realms, seen: [], found: [] };
  }
  if (record(world.tele)) {
    own.tele = { ...newTele(count(world.tele.since)), p: world.tele.p };
    world.tele.p = newTele().p;
  }
  // the board: standing, titles, counts and the Moot's deliveries; their commissions and roles carry their name
  if (record(world.contracts)) {
    const c = world.contracts;
    own.contracts = copy(ownContracts(c));
    for (const k of OWN_CONTRACTS) if (k !== 'grand') delete c[k];
    c.byPlayer = 0;
    if (record(c.grand)) (c.grand.done = false), list(c.grand.lines).forEach((l) => (l.got = 0));
    const at = (own.contracts as Rec).sponsorAt;
    if (count(at)) c.guestSponsorAt = Math.max(count(c.guestSponsorAt), at as number);
    for (const o of list(c.open)) if (o.forYou && o.to === undefined) o.to = me;
    const needs = record(c.needs) ? c.needs : {};
    for (const o of list(needs.open)) if (o.q !== undefined && o.to === undefined) o.to = me;
    for (const l of list(needs.log)) if (l.you === true) l.you = me;
    if (record(c.gathering)) {
      const G = c.gathering;
      rename(G.by, SOLO_REF, me);
      if (Array.isArray(G.came)) G.came = G.came.map((x) => (x === SOLO_REF ? me : x));
      if (G.sponsor === SOLO_REF) (G.sponsor = me), (G.sponsorName = name);
      if (G.repGiven !== undefined) (G.repBy = { ...(record(G.repBy) ? G.repBy : {}), [me]: G.repGiven }), delete G.repGiven;
    }
    for (const l of list(c.gatherLog)) if (l.you) (l.who = [...(Array.isArray(l.who) ? l.who : []), me]), delete l.you;
  }
  // the works: their own count, and a row of the plaque (the solo player's was never one)
  if (record(world.works)) {
    const w = world.works;
    const laid = record(w.mine) ? w.mine : {};
    own.works = { mine: laid, ...(record(w.own) && { own: w.own as unknown as SeasonOwnWork }) };
    w.mine = {};
    // (the season's work: their marks and ribbons go with them; the solo world's own work and crowns are not the realm's)
    for (const k of ['own', 'season', 'crowns', 'owed']) delete w[k];
    const marks = (w.marks = record(w.marks) ? w.marks : {});
    if (heir) for (const [id, n] of Object.entries(laid)) if (count(n)) marks[id] = [...(Array.isArray(marks[id]) ? marks[id] : []), [name, n, me]];
  }
  // the season: keepsakes and flourishes; the festival's tally by name
  if (record(world.season)) {
    const v = world.season;
    own.season = { keepsakes: v.keepsakes, flair: v.flair };
    delete v.keepsakes;
    delete v.flair;
    if (record(v.fest)) {
      const f = v.fest;
      if (record(f.by) && Object.hasOwn(f.by, SOLO_REF)) f.names = { ...(record(f.names) ? f.names : {}), [me]: name };
      rename(f.by, SOLO_REF, me);
      if (f.warm !== undefined) (f.warmBy = { ...(record(f.warmBy) ? f.warmBy : {}), [me]: f.warm }), delete f.warm;
    }
  }
  if (record(world.rift)) rename(world.rift.contrib, SOLO_REF, me);
  for (const gd of list(record(world.guilds) ? world.guilds.list : [])) {
    if (gd.leader === SOLO_REF) gd.leader = me;
    if (Array.isArray(gd.members)) gd.members = gd.members.map((x) => (x === SOLO_REF ? me : x));
  }
  for (const a of list(world.agents)) {
    rename(a.bonds, SOLO_REF, me);
    for (const d of list(a.duels)) if (d.vs === SOLO_REF) d.vs = me;
  }
}

/** A new character: `name`, the starting kit and nothing found, at (x, y). */
export function newCharacter(name: string, at: { x: number; y: number }, itemId: () => string): PlayerState {
  const ch = newGame(name).player;
  ch.x = at.x;
  ch.y = at.y;
  // (every new game's first sword has the same id: in a shared realm each needs its own)
  for (const it of Object.values(ch.equip)) if (it) it.uid = itemId();
  return ch;
}
