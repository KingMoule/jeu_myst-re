// Parcels (docs/design/town/people.md §8, ticket B2-4): an adventurer pays Kit to have something carried to another hub; a
// player carries it and is paid that fee. No gold is made: the fee leaves the sender's purse as the parcel is handed over,
// is held in the realm's row (`GameState.town.parcels`), and leaves the row once. The realm's row is the only truth: a
// player's record (`PlayerState.town.parcel`) counts the day's three and points at a row that may be gone. DOM-free.
//
// Who calls: `sendParcel` the adventurers' side (realm/folk.ts, ticket B2-12, as one arrives at Kit's counter); `parcelTake`
// the op; `parcelsTick` the server once a second (realm/townview.ts, ticket B2-3). Fees and limits: townkit.ts `PARCEL*`.
import { dist } from '../core/util';
import type { Cond } from '../data/quests';
import { REALM2_HUBS } from '../data/realm2';
import { actorOf, charOf, refOf, type Actor } from './actor';
import type { Game } from './game';
import { activeRuns } from './quests';
import { insideTown, townOf } from './realm/town';
import { realmDay } from './ruins';
import {
  PARCELS_DAY, PARCELS_MOST, PARCEL_LIFE, PARCEL_OVER, PARCEL_PURSE, bagFee, parcelFee, residentsTown, townWire,
  type ParcelRow, type ParcelSave, type PostRow,
} from './townkit';
import { newTown } from './townwork';
import type { PlannedTown } from './worldlike';
import type { AgentState } from './state';

/** The sender of a bag that is nobody's (`gold` 0, only for a quest): nothing is paid for it and nothing goes back. */
export const TOWN_SENDER = 'town';
/** The hub's ground: within this many tiles of the muster (`PostRow` x, y) one has arrived. */
export const POST_R = 12;
/** A return bag is paid by an adventurer within this many tiles of the post. */
const BAG_R = 40;

const wireRow = (p: ParcelSave): ParcelRow => [p.id, p.name, p.to, p.gold, Math.floor(p.at), p.who ? 1 : 0, p.back ? 1 : 0];
const hubName = (hub: string): string => REALM2_HUBS.find((h) => h.id === hub)?.name ?? hub;

/** A small string hash (FNV-1a, as notices.ts): who has something to send, and where to. No rng drawn. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** A new row in the realm's list, under a number never used before: that number. */
function addRow(g: Game, row: Omit<ParcelSave, 'id'>): number {
  const town = (g.s.town ??= newTown());
  const rows = (town.parcels ??= []);
  const id = rows.reduce((most, p) => Math.max(most, p.id), town.sent ?? 0) + 1;
  town.sent = id;
  rows.push({ id, ...row });
  return id;
}

/** The acting player's record points at the row `id`. `counted`: one of the day's three (a bag to or from the town is not). */
function point(g: Game, id: number, counted: boolean) {
  const today = realmDay(g.now);
  const mine = (g.p.town ??= {});
  const was = mine.parcel;
  mine.parcel = counted ? { day: today, n: was?.day === today ? was.n + 1 : 1, id } : { day: was?.day ?? today, n: was?.n ?? 0, id };
}

/** The hubs a goal asks a haul to. */
const haulsOf = (c: Cond): string[] => ('any' in c ? c.any.flatMap(haulsOf) : 'act' in c && c.act === 'haul' && c.id ? [c.id] : []);

/** The parcels as every page is told them: `[id, name, to, gold, floor(at), who ? 1 : 0, back ? 1 : 0]`, by id. */
export function parcelRows(g: Game): ParcelRow[] {
  return (g.s.town?.parcels ?? []).map(wireRow).sort((a, b) => a[0] - b[0]);
}

/**
 * An adventurer at Kit's counter hands a parcel over, if they have one to send: true. Not when they own under PARCEL_PURSE,
 * when PARCELS_MOST wait, when a parcel of theirs is in the rows, when no post is known, nor two times in three:
 * `hash32(id|floor(now / 60)) % 3 !== 0` (FNV-1a as in notices.ts, no rng). Where to: the post of the lowest `lv` when none
 * waits for it (so there is always one for a newcomer), else of the posts no waiting parcel goes to, by `(hash >>> 4) % count`
 * in the order of `posts`. The fee `parcelFee(road)` leaves `a.gold` here. No ledger: the gold is still in the realm.
 */
export function sendParcel(g: Game, a: AgentState, posts: readonly PostRow[]): boolean {
  // (`!(>=)`: a damaged purse sends nothing)
  if (!(a.gold >= PARCEL_PURSE) || !posts.length) return false;
  const rows = g.s.town?.parcels ?? [];
  if (rows.some((p) => p.by === a.id)) return false;
  const waiting = rows.filter((p) => !p.who && p.by !== TOWN_SENDER);
  if (waiting.length >= PARCELS_MOST) return false;
  const hash = hash32(`${a.id}|${Math.floor(g.now / 60)}`);
  if (hash % 3 !== 0) return false;
  const waited = (post: PostRow) => waiting.some((p) => p.to === post[0]);
  let post = posts.reduce((low, p) => (p[5] < low[5] ? p : low));
  if (waited(post)) {
    const free = posts.filter((p) => !waited(p));
    if (!free.length) return false;
    post = free[(hash >>> 4) % free.length];
  }
  const fee = parcelFee(post[4]);
  a.gold -= fee;
  addRow(g, { by: a.id, name: a.name, to: post[0], gold: fee, at: g.now });
  return true;
}

/** The running quest that asks a haul to `hub`, by its title: of two, the one `hubsAsked` puts it first for. */
export function askerOf(g: Game, hub: string): string | undefined {
  let either: string | undefined;
  for (const [def, run] of activeRuns(g)) {
    const goal = def.steps[run.s]?.goal;
    if (!goal || !haulsOf(goal).includes(hub)) continue;
    if (!('any' in goal && goal.any.some((c) => !haulsOf(c).length))) return def.title;
    either ??= def.title;
  }
  return either;
}

/** The hubs the acting player's running quests ask a haul to, each once: first those of a step that nothing else would do. */
export function hubsAsked(g: Game): string[] {
  const only: string[] = [];
  const either: string[] = [];
  for (const [def, run] of activeRuns(g)) {
    const goal = def.steps[run.s]?.goal;
    if (goal) ('any' in goal && goal.any.some((c) => !haulsOf(c).length) ? either : only).push(...haulsOf(goal));
  }
  return [...new Set([...only, ...either])];
}

/**
 * The town's own bags: of the hubs asked for (`hubsAsked`, in that order), those the player could not begin otherwise: no row
 * they carry goes there and no waiting one they may take does (`parcelBar`). A bag of the town pays nothing, counts among
 * neither the three waiting nor the three a day, and asks no level: it is the quest that sends them.
 */
export function questBags(g: Game, now: number): string[] {
  const hubs = hubsAsked(g);
  if (!hubs.length) return hubs;
  const carried = carriedRow(g)?.[2];
  const rows = (g.remoteOp ? townWire(g).parcels : parcelRows(g)) ?? [];
  return hubs.filter((hub) => hub !== carried && !rows.some((row) => row[2] === hub && !parcelBar(g, row, now)));
}
/** The first of them, or null: none is needed. */
export const questBag = (g: Game, now: number): string | null => questBags(g, now)[0] ?? null;

/** Why the acting player cannot take a parcel now: 'blocked' (one is carried already), 'had' (PARCELS_DAY today), 'locked' (its road is over their level: `lv > combat + PARCEL_OVER`), 'gone'; or null. The card's reason and the op's are this one. */
export function parcelBar(g: Game, row: ParcelRow | undefined, now: number): 'blocked' | 'had' | 'locked' | 'gone' | null {
  if (!row || row[5]) return 'gone';
  if (carriedRow(g)) return 'blocked';
  const had = g.p.town?.parcel;
  if (had && had.day === realmDay(now) && had.n >= PARCELS_DAY) return 'had';
  // (a hub no post serves cannot be delivered to)
  const lv = townWire(g).posts?.find((p) => p[0] === row[2])?.[5];
  if (lv === undefined) return 'gone';
  return lv > g.level('combat') + PARCEL_OVER ? 'locked' : null;
}

/** Op `parcelTake` [id, hub]. 0: the town's bag for `hub`, one of `questBags` (no hub: the first of them, `questBag`), a new row { by: TOWN_SENDER, name: 'the town', gold: 0, who }, `n` as it was. Else the row gets `who`, the player `parcel = { day, n: n + 1, id }` (another day: n = 1). `at` stays: the day runs from Kit's hand. 'ok' or `parcelBar`'s word. */
export function parcelTake(g: Game, id: number, hub?: string | null): string {
  if (id === 0) {
    const bags = questBags(g, g.now);
    const to = hub ? bags.find((h) => h === hub) : bags[0];
    if (!to) return 'gone';
    if (carriedRow(g)) return 'blocked';
    point(g, addRow(g, { by: TOWN_SENDER, name: 'the town', to, gold: 0, at: g.now, who: refOf(g) }), false);
    return 'ok';
  }
  const row = g.s.town?.parcels?.find((p) => p.id === id);
  const why = parcelBar(g, row && wireRow(row), g.now);
  if (!row || why) return why ?? 'gone';
  row.who = refOf(g);
  point(g, id, true);
  return 'ok';
}

/** The row the acting player carries, or undefined. On a page: from `townWire(g).parcels` by the record's `id`. */
export function carriedRow(g: Game): ParcelRow | undefined {
  const id = g.p.town?.parcel?.id;
  if (id === undefined) return undefined;
  // (a page has no `GameState.town`, and its own actor's ref is not the realm's)
  if (g.remoteOp) return townWire(g).parcels?.find((row) => row[0] === id && row[5]);
  const ref = refOf(g);
  const row = g.s.town?.parcels?.find((p) => p.id === id && p.who === ref);
  return row && wireRow(row);
}

/**
 * Once a second on the server, the realm's own pass (nobody acting); nothing to do costs one length check.
 * 1. A row older than PARCEL_LIFE goes: the fee back to its sender (`g.credit(by, gold, 'refund')`); a sender gone for good
 *    (`g.sim.byId(by)` undefined): `g.ledger('out', 'parcels', gold)`. The carrier, if in the game, hears `The day is out. The
 *    parcel for <name> went back.`
 * 2. Of each carried row whose carrier is in the game (`g.roster`), not down a delve, alive and within POST_R of its post (a
 *    return bag: inside the town's outline): the row goes, then `g.credit(who, gold, 'parcel')`, `g.act('haul', to)` as that
 *    player, toast `Delivered to <name>: <gold> gold.` (no fee: `Delivered to <name>.`) A death or a logout keeps the parcel.
 * 3. A parcel delivered to a post: the nearest adventurer online within 40 tiles of it who owns PARCEL_PURSE pays
 *    bagFee(road) for a bag to the town, and it is in the player's hands at once (`back: 1`, a new id, `at` now; it is no
 *    choice to make: a bag not brought costs nothing). Nobody there: none.
 */
export function parcelsTick(g: Game, posts: readonly PostRow[]): void {
  const rows = g.s.town?.parcels;
  if (!rows?.length) return;
  // (copies: rows go as they are settled, and a return bag made on the way waits for the next second)
  for (const row of rows.slice()) if (g.now - row.at >= PARCEL_LIFE) sendBack(g, rows, row);
  const town = residentsTown(g);
  for (const row of rows.slice()) deliver(g, rows, row, posts, town);
}

/** A parcel's day is out: the row goes first, so whatever follows its fee is paid once at most. */
function sendBack(g: Game, rows: ParcelSave[], row: ParcelSave) {
  rows.splice(rows.indexOf(row), 1);
  if (row.by !== TOWN_SENDER) {
    if (g.sim.byId(row.by)) g.credit(row.by, row.gold, 'refund');
    else g.ledger('out', 'parcels', row.gold);
  }
  const a = actorOf(g, row.who);
  if (a) g.withActor(a, () => g.toast(`The day is out. The parcel for ${hubName(row.to)} went back.`));
}

/** A carried row whose carrier stands where it goes is paid; at a post, somebody may have a bag for the way home. */
function deliver(g: Game, rows: ParcelSave[], row: ParcelSave, posts: readonly PostRow[], town: PlannedTown | null) {
  const { who, to, gold } = row;
  const a = actorOf(g, who);
  if (!who || !a || a.rt.delve) return;
  const ch = charOf(g, a);
  if (!(ch.hp > 0)) return;
  // the town has no post: a bag for it has arrived anywhere inside its outline
  const home = town?.plan.hub === to ? town : null;
  const post = home ? undefined : posts.find((p) => p[0] === to);
  const there = home ? insideTown(townOf(to)!, ch.x - home.x, ch.y - home.y) : !!post && dist(ch.x, ch.y, post[2], post[3]) <= POST_R;
  if (!there) return;
  rows.splice(rows.indexOf(row), 1);
  g.withActor(a, () => {
    g.credit(who, gold, 'parcel');
    g.act('haul', to);
    g.toast(gold ? `Delivered to ${hubName(to)}: ${gold} gold.` : `Delivered to ${hubName(to)}.`);
  });
  if (post && town) returnBag(g, a, who, post, town.plan.hub);
}

/** The nearest adventurer by the post who can afford it has a bag for the town: in the player's hands at once. */
function returnBag(g: Game, a: Actor, who: string, post: PostRow, to: string) {
  let from: AgentState | undefined;
  let best = Infinity;
  for (const s of g.sim.online()) {
    const d = dist(s.x, s.y, post[2], post[3]);
    if (s.gold >= PARCEL_PURSE && d <= BAG_R && d < best) ((from = s), (best = d));
  }
  if (!from) return;
  const sender = from;
  g.withActor(a, () => {
    if (carriedRow(g)) return;
    const fee = bagFee(post[4]);
    sender.gold -= fee;
    point(g, addRow(g, { by: sender.id, name: sender.name, to, gold: fee, at: g.now, who, back: 1 }), false);
  });
}

/** A damaged list from disk (save.ts `sanitizeTown`): sound rows only, each id once, and the next number. */
export function mendParcels(raw: unknown): ParcelSave[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const word = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 60;
  const out: ParcelSave[] = [];
  for (const r of raw.slice(0, 200)) {
    if (typeof r !== 'object' || r === null) continue;
    const { id, by, name, to, gold, at, who, back } = r as Record<string, unknown>;
    if (!Number.isInteger(id) || seen.has(id as number) || !word(by) || !word(name) || !word(to)) continue;
    if (!Number.isInteger(gold) || (gold as number) < (by === TOWN_SENDER ? 0 : 1) || typeof at !== 'number' || !Number.isFinite(at)) continue;
    seen.add(id as number);
    out.push({ id: id as number, by, name, to, gold: gold as number, at, ...(word(who) && { who }), ...(back === 1 && { back }) });
  }
  return out;
}
