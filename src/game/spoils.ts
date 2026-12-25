import { CLAYS } from '../data/kiln';
import { BASE, MAT, NODE_DEFS, type InvEntry, type Slot } from '../data/items';
import { ALL_LORES, LORE_BY_KIND } from '../data/lore';
import { CAMP_KINDS, MONSTER, RIFT_BOSSES } from '../data/monsters';
import { ROOTGRUBBER_GOLD } from '../data/places';
import { RECIPE } from '../data/recipes';
import { SET, SET_COLOR, UNIQUE, UNIQUE_COLOR } from '../data/uniques';
import { isRare, STEPS } from '../data/wikidefs';
import { WORLD_BOSS } from '../data/worldbosses';
import { mine } from './actor';
import type { Game, Monster } from './game';
import type { PlayerState } from './state';

/**
 * What things have left the player (docs/design/wiki.md §2.1): by record key, how many kills or harvests (`PlayerState.felled`), and each thing
 * those gave (`PlayerState.spoils`). The encyclopedia's tables are built from this alone, never from the coded ones. DOM-free; per player (`g.p`,
 * the acting one); draws nothing.
 *
 * Keys: a beast's kind (`wolf`); its elites and the captains it leads camps with (`wolf*`; a named beast is a kind by itself, no star); a boss
 * (`wb_mossback`, `rb_maw`, `gw_den`, `mf_pool`); a camp's cache by the camp's land (`camp1`); a node, crop, warren, crag or clay cut (its kind); and
 * the wardens of the Hollow Stair (STAIR_WARDEN), whatever beast wears the part, so that their shards are no beast's.
 *
 * What counts:
 * - A kill counts for each player paid for it, once, at whatever share.
 * - A thing counts when it falls, not when it is picked up: full bags, walking past it or a reload (the ground is not saved) lose
 *   nothing, and no rate comes out too low for them.
 * - Only what the thing itself leaves: not a bounty's pay, a raid's reward, or gold a power spills.
 * - `times` counts kills, not pieces: an elite that leaves its hides twice over left them once.
 * - A hoarwisp and its two halves are one kill, whichever of the three the player was paid for.
 * - Gathering: everything beside the plain good (a find, a curio, a rare critter's good, a season's, a seed back, another catch aimed at).
 *
 * Saved, optional, mended by migrate (`sanitizeSpoils`), made by the first kill or harvest. Bounded: the content's keys and ids only.
 *
 * `PlayerState.got` counts each material that came by the player's own hands, whatever gave it: not what they bought, were given or found in a chest.
 * An older character is credited once with what their save still shows of it (`adoptGoods`).
 *
 * A view asks `haulOf`, `haulKeys`, `fellFrom`, `bestOf` and `gotCount`, and nothing else: they hold no word of what has not been found, nor that there is any.
 */

/** Kills (or harvests) since the record began, and the coin they left in all; then the XP some of those kills gave, and how many they were (none of a kill older than that count). */
export type Felled = [kills: number, coin: number, xp?: number, paid?: number];
/** In how many of those kills it fell, how many in all, and which kill gave the first (1 on; 0: it was found before the record began). */
export type Spoil = [times: number, qty: number, first: number];

export const STAIR_WARDEN = 'stair_warden';

const RIFT_KEY: Record<string, string> = Object.fromEntries(RIFT_BOSSES.map((b) => [b.name, b.id]));
/** The two beasts of a place: their record is the place's (`Monster.place`). */
const PLACE_BOSSES = ['gw_den', 'mf_pool'];
/** Every key there is, but the starred ones. */
const KEYS = new Set<string>([
  ...Object.keys(MONSTER),
  ...Object.keys(WORLD_BOSS),
  ...RIFT_BOSSES.map((b) => b.id),
  ...PLACE_BOSSES,
  STAIR_WARDEN,
  ...CAMP_KINDS.map((c) => campKey(c.zone)),
  ...ALL_LORES.map((l) => l.node),
  ...NODE_DEFS.map((d) => d.id),
  ...Object.keys(CLAYS),
]);
const starred = (kind: string) => Object.hasOwn(MONSTER, kind) && !MONSTER[kind].regional;
const isKey = (key: string) => (key.endsWith('*') ? starred(key.slice(0, -1)) : KEYS.has(key));

// ------------------------------------------------------------------ writing

/** One foe's or camp's end: its record, and who (`ref`) and what (`ref id`) has been counted for it, so that nothing counts twice. */
export interface Fall {
  key: string;
  seen: Set<string>;
}
const FALLS = new WeakMap<Monster, Fall>();

function keyOf(g: Game, m: Monster): string {
  if (m.worldBoss) return m.worldBoss;
  if (m.boss) return RIFT_KEY[m.name] ?? '';
  if (g.delve?.wardenId === m.id) return STAIR_WARDEN;
  if (m.place && PLACE_BOSSES.includes(m.place)) return m.place;
  return (m.elite || m.leader) && starred(m.def.id) ? `${m.def.id}*` : m.def.id;
}

/** The end of `m`, the same one however often it is asked for; null for a foe that has no record. */
export function fallOf(g: Game, m: Monster): Fall | null {
  let f = FALLS.get(m);
  if (!f) FALLS.set(m, (f = { key: keyOf(g, m), seen: new Set() }));
  return isKey(f.key) ? f : null;
}

/** `half` came out of `whole` (behaviors.ts `splitApart`): one kill between them. */
export function halfOf(g: Game, whole: Monster, half: Monster): void {
  const f = fallOf(g, whole);
  if (f) FALLS.set(half, f);
}

/** A camp cleared (camps.ts `clearCamp`). */
export function campFall(zone: number): Fall {
  return { key: campKey(zone), seen: new Set() };
}
function campKey(zone: number): string {
  return `camp${zone}`;
}

/** The acting player is paid for it, `coin` with it: call it before anything falls. Runs on every kill. */
export function noteFelled(g: Game, f: Fall, coin: number): void {
  const p = g.p;
  const row = ((p.felled ??= {})[f.key] ??= [0, 0]);
  if (fresh(f, g.actor.ref)) row[0]++;
  if (coin > 0) row[1] += coin;
  g.emit('spoils', f.key);
}

/** The XP the acting player had of it, their bonuses in it; call it after `noteFelled`. */
export function noteXp(g: Game, f: Fall, xp: number): void {
  const row = g.p.felled?.[f.key];
  if (!row || !(xp > 0)) return;
  row[2] = (row[2] ?? 0) + Math.round(xp);
  row[3] = (row[3] ?? 0) + (fresh(f, `xp ${g.actor.ref}`) ? 1 : 0);
}

/** `entry` falls from it for the acting player (game.ts `dropLoot`, while `g.fallen` is set). */
export function noteFell(g: Game, f: Fall, entry: InvEntry): void {
  const ref = g.actor.ref;
  if (!f.seen.has(ref)) return; // (not paid for it: there is no kill to set it against)
  const it = entry.kind === 'item' ? entry.item : undefined;
  const id = it ? it.uniqueId ?? it.setId ?? it.base : (entry as { id: string }).id;
  add(g, f.key, id, fresh(f, `${ref} ${id}`) ? 1 : 0, entry.kind === 'mat' ? entry.qty : 1);
  if (entry.kind === 'mat') noteGot(g, id, entry.qty);
}

/** `n` harvests (a snare's catches) of the kind `key`: call it before what they gave beside the plain good. */
export function noteHarvest(g: Game, key: string, n = 1): void {
  if (!KEYS.has(key) || !(n >= 1)) return;
  ((g.p.felled ??= {})[key] ??= [0, 0])[0] += n;
  g.emit('spoils', key);
}

/** `qty` of `id` out of that harvest; `times`: of how many of its catches. In the bags or lost to full ones alike. */
export function noteHaul(g: Game, key: string, id: string, qty: number, times = 1): void {
  if (g.p.felled?.[key] && qty > 0) add(g, key, id, times, qty);
}

/**
 * `qty` of a material came by the acting player's own hands. What falls is counted by `noteFell`, what is gathered, grown or made by `Game.act`
 * (`gather`, `harvest`, `craft`); only a thing neither tells of needs a call of its own.
 */
export function noteGot(g: Game, id: string, qty: number): void {
  if (!(qty > 0) || !Object.hasOwn(MAT, id)) return;
  const got = (g.p.got ??= {});
  got[id] = (got[id] ?? 0) + qty;
}

function add(g: Game, key: string, id: string, times: number, qty: number): void {
  const p = g.p;
  const own = ((p.spoils ??= {})[key] ??= {});
  const had = own[id];
  if (had) (had[0] += times), (had[1] += qty);
  else own[id] = [times, qty, foundBefore(p, key, id) ? 0 : p.felled![key][0]];
  g.emit('spoils', key);
}

function fresh(f: Fall, what: string): boolean {
  if (f.seen.has(what)) return false;
  f.seen.add(what);
  return true;
}

const kindOf = (key: string) => (key.endsWith('*') ? key.slice(0, -1) : key);

/**
 * Was `id` found at `key` before the record began? The old notes and the curio book know. The curio book is written as they turn up too, so
 * only a thing neither of the kind's records holds is from before.
 */
function foundBefore(p: PlayerState, key: string, id: string): boolean {
  const kind = kindOf(key);
  if (p.spoils?.[kind]?.[id] || p.spoils?.[`${kind}*`]?.[id]) return false;
  return typeof p.beastSeen?.[kind]?.[id] === 'number' || (LORE_BY_KIND[key]?.curio === id && !!p.lore?.found?.includes(id));
}

// ------------------------------------------------------------------ reading

/** Something the player has had. */
export interface Thing {
  what: 'good' | 'gear' | 'unique' | 'set';
  id: string;
  name: string;
  icon: string;
  color?: string;
  /** Gear and uniques. */
  slot?: Slot;
}
export interface Find extends Thing {
  /** In how many of the haul's kills it fell, how many in all, and times over kills (0 to 1). */
  times: number;
  qty: number;
  rate: number;
  /** Which kill gave the first, counted from the start of the record; 0: it had been found before that. */
  first: number;
}

/** What one record holds. Raw counts: the wording is the view's. */
export interface Haul {
  key: string;
  /** Kills or harvests since the record began; 0: only `before` is known. */
  kills: number;
  coin: number;
  /** A kill's mean. */
  coinEach: number;
  /** Kills since the last thing that was new (all of them when nothing has fallen). */
  sinceNew: number;
  /** Goods, then named uniques, sets (any piece of one), gear by base; within each the most frequent first. */
  finds: Find[];
  /** Pieces of ordinary gear in all. */
  gear: number;
  /** Found before the record began and not since: that it falls is known, how often is not. Under the plain key, never a starred one. */
  before: Thing[];
}

function thingOf(id: string): Thing | null {
  if (Object.hasOwn(MAT, id)) return { what: 'good', id, name: MAT[id].name, icon: MAT[id].icon, color: MAT[id].color };
  if (Object.hasOwn(UNIQUE, id)) {
    const base = BASE[UNIQUE[id].base];
    return { what: 'unique', id, name: UNIQUE[id].name, icon: base.icon, color: UNIQUE_COLOR, slot: base.slot };
  }
  if (Object.hasOwn(SET, id)) return { what: 'set', id, name: SET[id].name, icon: BASE[SET[id].pieces[0].base].icon, color: SET_COLOR };
  if (Object.hasOwn(BASE, id)) return { what: 'gear', id, name: BASE[id].name, icon: BASE[id].icon, slot: BASE[id].slot };
  return null;
}

const ORDER: Record<Thing['what'], number> = { good: 0, unique: 1, set: 2, gear: 3 };
const byWhat = (a: Thing, b: Thing) => ORDER[a.what] - ORDER[b.what];
const byName = (a: Thing, b: Thing) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** The ids found at `key` before the record began and not since. */
function beforeAt(p: PlayerState, key: string): string[] {
  if (key.endsWith('*')) return [];
  const ids = Object.keys(p.beastSeen?.[key] ?? {});
  const curio = LORE_BY_KIND[key]?.curio;
  if (curio) ids.push(curio);
  return ids.filter((id) => foundBefore(p, key, id));
}

/** A kill's mean XP, by the kills it was counted for; null while there is none. */
export function xpEach(p: PlayerState, key: string): number | null {
  const [, , xp, paid] = p.felled?.[key] ?? [];
  return xp && paid ? xp / paid : null;
}

/** What this player has had at a record key; null when they have had nothing to do with it. A fresh object. */
export function haulOf(p: PlayerState, key: string): Haul | null {
  const felled = p.felled?.[key];
  const before = beforeAt(p, key).map(thingOf).filter((t): t is Thing => !!t).sort((a, b) => byWhat(a, b) || byName(a, b));
  if (!felled && !before.length) return null;
  const [kills, coin] = felled ?? [0, 0];
  const finds: Find[] = [];
  let gear = 0;
  let last = 0;
  for (const [id, [times, qty, first]] of Object.entries(p.spoils?.[key] ?? {})) {
    const thing = thingOf(id);
    if (!thing) continue;
    finds.push({ ...thing, times, qty, first, rate: kills ? times / kills : 0 });
    if (thing.what === 'gear') gear += qty;
    last = Math.max(last, first);
  }
  finds.sort((a, b) => byWhat(a, b) || b.times - a.times || byName(a, b));
  return { key, kills, coin, coinEach: kills ? coin / kills : 0, sinceNew: kills - last, finds, gear, before };
}

/** Every key `haulOf` has an answer for. */
export function haulKeys(p: PlayerState): string[] {
  const out = new Set(Object.keys(p.felled ?? {}));
  for (const key of [...Object.keys(p.beastSeen ?? {}), ...ALL_LORES.map((l) => l.node)]) if (!out.has(key) && beforeAt(p, key).length) out.add(key);
  return [...out];
}

/** The keys that have given this player `id` (a good, a gear base, a unique, a set), from the record and from before it. */
export function fellFrom(p: PlayerState, id: string): string[] {
  return haulKeys(p).filter((key) => !!p.spoils?.[key]?.[id] || beforeAt(p, key).includes(id));
}

/** What a key has left this player most often, for a line of its own: "Hide, 41 of 97"; '' when no good has fallen there. Cheap: a hover asks it every frame. */
export function bestOf(p: PlayerState, key: string): string {
  const own = p.spoils?.[key];
  let best = '';
  let most = 0;
  for (const id in own) if (own[id][0] > most && Object.hasOwn(MAT, id)) (best = id), (most = own[id][0]);
  return best && `${MAT[best].name}, ${most} of ${p.felled?.[key]?.[0] ?? most}`;
}

/** How many of a material came by this player's own hands since the record began. */
export const gotCount = (p: PlayerState, id: string): number => p.got?.[id] ?? 0;

// ------------------------------------------------------------------ loading

/**
 * Credit for an older character (Game's start, `addActor`), once: only when neither `got` nor `felled` is there and they have lived a little.
 * 1 for each good that their bags, vault, shelf, curio book or old notes hold; of what they made, what the play data says, up to the last step
 * of the good's article. And Old Rootgrubber: his den is only `found` by the kill, so that is known; what fell with it is not. (The Peatmaw's
 * pool is found by looking into it: nothing to go by.) No kill or rate is made up for anything else.
 */
export function adoptGoods(g: Game): void {
  const p = g.p;
  if (p.got !== undefined || p.felled !== undefined || !(p.stats.kills > 0 || p.stats.gathered > 0)) return;
  const w = mine(g);
  const got: Record<string, number> = {};
  const one = (id: string) => void (Object.hasOwn(MAT, id) && (got[id] ??= 1));
  for (const [id, n] of Object.entries(w.tele?.p?.crafts ?? {})) {
    const out = Object.hasOwn(RECIPE, id) ? RECIPE[id].outMat : undefined;
    if (!out || !(n >= 1)) continue;
    const steps = isRare(out.id) ? STEPS.rare : STEPS.item;
    got[out.id] = Math.min(steps[steps.length - 1].at, (got[out.id] ?? 0) + Math.floor(n) * out.qty);
  }
  for (const bag of [p.inv, p.stash]) for (const e of bag) if (e?.kind === 'mat') one(e.id);
  for (const id of [...(w.homestead?.shelf ?? []), ...(p.lore?.found ?? [])]) one(id);
  for (const seen of Object.values(p.beastSeen ?? {})) for (const id of Object.keys(seen)) one(id);
  if (Object.keys(got).length) p.got = got;
  if (w.places?.found.includes('gw_den')) p.felled = { gw_den: [1, ROOTGRUBBER_GOLD] };
}

const MOST = 1e9;
const plain = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
/** A whole number from 0 to `most`; 0 for anything else. */
const whole = (v: unknown, most = MOST): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(most, Math.floor(v)) : 0);

/**
 * Mend the record of a loaded player (save.ts migrate, the server's players too): unknown keys and things go, and so does all of a key without a
 * whole count of kills; nothing fell in more kills than there were, nor fewer than one a time. No field is made.
 */
export function sanitizeSpoils(p: { felled?: unknown; spoils?: unknown; got?: unknown }): void {
  if (p.got !== undefined) {
    if (plain(p.got)) p.got = Object.fromEntries(Object.entries(p.got).flatMap(([id, n]) => (Object.hasOwn(MAT, id) && whole(n) ? [[id, whole(n)]] : [])));
    else delete p.got;
  }
  const felled: Record<string, Felled> = {};
  if (plain(p.felled)) for (const [key, v] of Object.entries(p.felled)) if (isKey(key) && Array.isArray(v) && whole(v[0])) {
    felled[key] = [whole(v[0]), whole(v[1])];
    // (from before XP was counted, or a broken pair: none)
    if (whole(v[2]) && whole(v[3], whole(v[0]))) felled[key].push(whole(v[2]), whole(v[3], whole(v[0])));
  }
  if (p.felled !== undefined) {
    if (plain(p.felled)) p.felled = felled;
    else delete p.felled;
  }
  if (p.spoils === undefined) return;
  if (!plain(p.spoils)) return void delete p.spoils;
  const spoils: Record<string, Record<string, Spoil>> = {};
  for (const [key, raw] of Object.entries(p.spoils)) {
    if (!Object.hasOwn(felled, key) || !plain(raw)) continue;
    const kills = felled[key][0];
    const own: Record<string, Spoil> = {};
    for (const [id, v] of Object.entries(raw)) {
      const times = Array.isArray(v) ? whole(v[0], kills) : 0;
      if (times && thingOf(id)) own[id] = [times, Math.max(times, whole((v as unknown[])[1])), whole((v as unknown[])[2], kills)];
    }
    if (Object.keys(own).length) spoils[key] = own;
  }
  p.spoils = spoils;
}
