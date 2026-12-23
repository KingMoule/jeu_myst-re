import { dist } from '../core/util';
import { beastAt, CARRY_ODDS, DROP_HINTS, ELITE_MARKS, FANFARE, HABITS, howOften, oddsWords, RARE_ROW, SLOT_SHAPE, SHED_BEFORE } from '../data/beastlore';
import { ELITE_BASE } from '../data/elites';
import { BASE, MAT, type Item, type Slot } from '../data/items';
import { LORE_COLOR, LORE_RANK_NAMES } from '../data/lore';
import { BEHAVIOR_HINTS, CAMP_KINDS, MONSTER, monsterStats, NESTS, ZONES, type DropRow, type MonsterDef } from '../data/monsters';
import { FIRST_HAUNTS } from '../data/firstlands';
import { REALM2_REGIONS } from '../data/realm2';
import { UNIQUE, UNIQUE_COLOR } from '../data/uniques';
import { charOf, mine, refOf } from './actor';
import { PLAYER_SIGHT } from './chatdirector';
import type { Game, Monster } from './game';
import { loreProgress, rankFor } from './lore';
import { STAIR_FALL, STAIR_TOP } from './realm/firsthaunts';
import { SIGNATURE_CHANCE } from './regionals';
import { makeUnique } from './sets';
import type { PlayerState } from './state';
import { townWire } from './townkit';

/**
 * Monster lore: the hunter's notes (docs/design/monster-lore.md; numbers and words: data/beastlore.ts). A page a kind of beast,
 * opened by the first paid kill; it fills with what fell for the player, what an adventurer told them, and what each rank
 * makes plain. DOM-free; per player (`g.p`, the acting one); no draw from the game's rng but in `rollCarried`.
 *
 * Saved, optional, mended by migrate (`sanitizeBeasts`): `PlayerState.beasts`, `beastSeen`, `beastDry`. Written by kills, drops,
 * hearsay and `adoptBeasts` only: a new game holds none of them.
 *
 * A view asks `beastPage`, `beastLands`, `beastBadge`, `sourcesOf` and `favouring`, and nothing else: a dark box has no id and
 * no name in it, so no view can give one away.
 */

/** One thing a kind may leave. In the page's order: its goods as the table has them, the bases it leans to, its unique. */
export interface BeastBox {
  what: 'good' | 'gear' | 'unique';
  /** Not known yet: only `icon` (drawn as a silhouette), `slot`, `hint`, `note` and `often` may be there. */
  dark: boolean;
  icon: string;
  /** Gear and uniques: the slot. */
  slot?: Slot;
  /** Known only. */
  id?: string;
  name?: string;
  color?: string;
  /** Where the player has it from: "Your 31st siltcoil", "From before your notes", "Wren Tallow had one" (then `told`). */
  from?: string;
  told?: boolean;
  /** Practised, goods: "often", "now and then", "seldom", "rarely". Seasoned, a known box: the odds ("about 1 in 3"). */
  often?: string;
  /** Seasoned, a known good that comes in more than one: "1-2". */
  qty?: string;
  /** Seasoned, a dark box: DROP_HINTS. */
  hint?: string;
  /** A unique, from Seasoned: "Only its elites carry it" (a named beast: "It carries this itself"). */
  note?: string;
}

/** A met kind's page, cut to its rank. */
export interface BeastPage {
  kind: string;
  name: string;
  color: string;
  /** Its land's zone (data/monsters.ts ZONES). */
  zone: number;
  /** "Level 7 and up", "Level 15-27", "Level 14". */
  levels: string;
  rank: number;
  marks: number;
  /** Marks for the next rank; null at Steeped. */
  next: number | null;
  /** The way to the next rank, 0 to 1. */
  pct: number;
  /** What the next rank tells, in a few words; '' at Steeped, and at Seasoned with nothing left dark. */
  nextTells: string;
  habits: string;
  /** Its trick and the answer to it (BEHAVIOR_HINTS); '' when it has none. */
  trick: string;
  /** Practised. */
  where?: string;
  /** Practised, on a realm that tells it: the nearest place to hunt it, for "Mark on map". */
  at?: { district: string; x: number; y: number };
  /** Practised: "about 5 g or more" (a kind met at any level from its lowest), "about 13 g". */
  coin?: string;
  boxes: BeastBox[];
  /** How many boxes are dark. The Unfound view: pages where this is not 0. */
  dark: number;
}

/** A land's part of the Beasts half: its met kinds, lowest level first, and how many are left to meet. */
export interface BeastLand {
  zone: number;
  name: string;
  met: string[];
  unmet: number;
}

/** The acting player's paid kills of a kind, elites too, from their play data (a hoarwisp's halves are not kills of their own). */
export function beastKills(g: Game, kind: string): number {
  const k = mine(g).tele?.p?.kills;
  const n = (k?.[kind] ?? 0) + (k?.[kind + '*'] ?? 0);
  // (a splitting kind dies three times: whole, then twice in half; the whole one comes first)
  return MONSTER[kind]?.behavior === 'split' ? Math.ceil(n / 3) : n;
}

/** Which kill of the kind this is, for a first drop's box. A splitting kind's tally mixes in its halves, some of them never slain: its marks tell. */
function killNo(g: Game, def: MonsterDef): number {
  const at = beastAt(def);
  const marks = g.p.beasts?.[def.id] ?? 0;
  if (def.behavior !== 'split' || !marks || marks >= at[at.length - 1]) return Math.max(1, beastKills(g, def.id));
  return Math.max(1, marks - (ELITE_MARKS - 1) * (mine(g).tele?.p?.kills?.[def.id + '*'] ?? 0));
}

/** 0 (never killed) to 4 (Steeped). */
export function beastRank(p: PlayerState, kind: string): number {
  const def = MONSTER[kind];
  return def ? loreProgress(p.beasts?.[kind] ?? 0, beastAt(def)).rank : 0;
}

/** A named beast goes by its own name, any other by its kind's. */
const nameOf = (def: MonsterDef): string => def.regional?.title ?? def.name;

/** The lowest level of a kind by its table: the order of the pages, and its usual kill. */
const lowestLevel = (def: MonsterDef): number => def.band?.[0] ?? ZONES[def.zone].minLevel + def.levelOffset;

/** Do camps muster it, and is it their leader? */
const inCamp = (def: MonsterDef): boolean => CAMP_KINDS.some((c) => c.leader === def.id || c.alt?.id === def.id || c.members.includes(def.id));
const leads = (def: MonsterDef): boolean => CAMP_KINDS.some((c) => c.leader === def.id);

/** The zone whose kinds live round the first town (ZONES). */
const FIRST_ZONE = 1;

/**
 * The level no beast of the kind stands under, on this map: what its page says ("Level 7 and up"). A haunt rolls a level either side of
 * its table, and a camp's leader follows its camp. The shared realm spawns the same kinds from its own lands' floors (realm/content.ts,
 * steps 11 to 15), so a siltcoil of 15 on the solo map is met there from 1.
 */
function levelFloor(def: MonsterDef, realm: boolean): number {
  const lo = landFloor(def, realm);
  if (!realm || def.band || ZONES[def.zone].id !== FIRST_ZONE) return lo;
  // (the first town's hunting grounds and the Stair's pocket set their own levels: realm/firsthaunts.ts)
  return Math.min(lo, STAIR_TOP - STAIR_FALL, ...FIRST_HAUNTS.filter((h) => h.kind === def.id).map((h) => h.levels[0]));
}

function landFloor(def: MonsterDef, realm: boolean): number {
  if (def.band) return def.band[0];
  const nest = def.nests ? NESTS.find((n) => n.id === def.id) : undefined;
  if (!realm) return nest ? nest.lo : Math.max(1, lowestLevel(def) - (leads(def) ? 2 : 1));
  const lo = Math.min(...REALM2_REGIONS.filter((r) => r.family === def.zone).map((r) => r.band[0]));
  if (nest) {
    // (a land's lowest nesting kind takes every level under its own)
    const first = NESTS.every((n) => MONSTER[n.id].zone !== def.zone || n.lo >= nest.lo);
    return first ? lo : lo + nest.lo - ZONES[def.zone].minLevel;
  }
  // (a camp stands two levels over its ground, its leader two over that; hurlers live out on open ground too)
  if (def.campOnly) return def.behavior === 'hurl' ? lo : lo + 2;
  const wild = lo + Math.max(0, def.levelOffset - 1);
  return leads(def) ? Math.min(wild, lo + 4) : inCamp(def) ? Math.min(wild, lo + 2) : wild;
}

/** The mean coin of a kill at a level (a named beast pays as an elite, regionals.ts). */
const coinAt = (def: MonsterDef, level: number): number => Math.round(monsterStats(level, def).gold * (def.regional ? ELITE_BASE.goldMul : 1));

/** What one roll of a row is worth at base value. */
const rowWorth = (d: DropRow): number => ((d.min + d.max) / 2) * MAT[d.id].baseValue;

/** Is `id` among the things a kind's own tables name: its goods, the bases it leans to, its unique? */
const listed = (def: MonsterDef, id: string): boolean => def.carry === id || !!def.lean?.includes(id) || def.drops.some((d) => d.id === id);

/**
 * Is a listed thing named on `p`'s page of the kind: seen or told, or made plain by the rank (Seasoned: the gear and the goods of
 * RARE_ROW or more; Steeped: everything)?
 */
function named(p: PlayerState, def: MonsterDef, rank: number, id: string, what: BeastBox['what'], chance = 0): boolean {
  if (p.beastSeen?.[def.id]?.[id] !== undefined || rank >= 4) return true;
  return rank >= 3 && (what === 'gear' || (what === 'good' && chance >= RARE_ROW));
}

/** The met kinds, lowest level first. */
const metKinds = (p: PlayerState): MonsterDef[] =>
  Object.values(MONSTER)
    .filter((d) => beastRank(p, d.id) > 0)
    .sort((a, b) => lowestLevel(a) - lowestLevel(b));

const RANK_NEWS = ['', '', 'You know where it lives now.', 'You know its goods by name.', 'Nothing about it is news to you.'];

function announceRank(g: Game, def: MonsterDef, rank: number) {
  const name = nameOf(def);
  // (the very first page: where the notes are)
  const first = Object.keys(g.p.beasts ?? {}).length === 1;
  g.toast(rank === 1 ? `📜 A new page in your notes: ${name}.${first ? ' Read them under Skills, Lore, Beasts.' : ''}` : `📜 ${name}: ${LORE_RANK_NAMES[rank]}. ${RANK_NEWS[rank]}`, LORE_COLOR);
  if (rank >= 3) g.emit('sfx', 'levelup');
}

/**
 * A paid kill of the acting player (game.ts killMonster, right after `teleKill`, before the pay). Marks: a half 0, a named beast
 * 1, an elite or a camp's leader ELITE_MARKS, any other 1; capped at Steeped, and nothing written once there. Bosses, and foes
 * whose `def.id` is not in MONSTER, are not in the notes. On a new rank: the news (plan §2.2) and `g.emit('lore')`. No allocation
 * otherwise: it runs on every kill.
 */
export function noteBeast(g: Game, m: Monster): void {
  const def = MONSTER[m.def.id];
  if (!def || m.boss || m.half) return;
  const at = beastAt(def);
  const cap = at[at.length - 1];
  const p = g.p;
  const had = p.beasts?.[def.id] ?? 0;
  if (had >= cap) return;
  const marks = Math.min(cap, had + (!def.regional && (m.elite || m.leader) ? ELITE_MARKS : 1));
  (p.beasts ??= {})[def.id] = marks;
  const rank = rankFor(marks, at);
  if (rank <= rankFor(had, at)) return;
  announceRank(g, def, rank);
  g.emit('lore');
}

/** The floater of a new note, and how high over the player it starts: over the top xp drop (game.ts `flushXpDrops`). */
const NOTE = 'New in your notes: ';
const NOTE_ROW = 2.6;

/**
 * `id` (a good, a gear piece's base, a unique) falls from `m` for the acting player: at the drop, not the pick-up. Only what the
 * kind's own tables name (`drops`, `lean`, `carry`) is noted. The first time (nothing there, or only hearsay): `beastSeen[kind][id]` =
 * which kill of the kind it is (`killNo`), and the news: "New in your notes: Hide" floats over the player (pushed on `g.floaters` with `of: g.actor.ref`,
 * never `g.float`, which draws from the game's rng); a unique, or a good worth FANFARE times the kind's mean kill, also the toast and
 * the 'rare' sound; then `g.emit('lore')`. The carried unique falling, first or not, sets `beastDry[kind]` to 0.
 */
export function noteDrop(g: Game, m: Monster, id: string): void {
  const def = m.def;
  const kind = def.id;
  if (!MONSTER[kind] || m.boss) return;
  const p = g.p;
  if (def.carry === id && !ownWay(def)) (p.beastDry ??= {})[kind] = 0;
  if (typeof p.beastSeen?.[kind]?.[id] === 'number' || !listed(def, id)) return;
  ((p.beastSeen ??= {})[kind] ??= {})[id] = killNo(g, def);
  const good = def.drops.find((d) => d.id === id);
  const thing = good ? MAT[id].name : def.carry === id ? UNIQUE[id].name : BASE[id].name;
  // (a row of its own over the player, clear of the loot and xp floaters, and as bold as the loot's; two at once stack)
  const of = refOf(g);
  const above = g.floaters.filter((f) => f.of === of && f.text.startsWith(NOTE)).length;
  g.floaters.push({ x: p.x, y: p.y - NOTE_ROW - 0.5 * above, text: `${NOTE}${thing}`, color: LORE_COLOR, t: 0, of });
  const meanKill = () => def.drops.reduce((sum, d) => sum + d.chance * rowWorth(d), coinAt(def, lowestLevel(def)));
  if ((def.carry === id && !ownWay(def)) || (good && rowWorth(good) >= FANFARE * meanKill())) {
    g.toast(`📜 ${nameOf(def)}: a first ${thing}.`, LORE_COLOR);
    g.emit('sfx', 'rare');
  }
  g.emit('lore');
}

/**
 * An adventurer's find, told: `who` had `id` from a `kind`. For each player who has met the kind and has nothing in that box:
 * `beastSeen[kind][id] = who.name`. `all`: every player (announced to the realm); else those within PLAYER_SIGHT of `who` or in
 * their party. The caller decides that it is worth telling (plan §2.7). No news of its own: the line was said.
 */
export function noteHearsay(g: Game, kind: string, id: string, who: { id: string; name: string; x: number; y: number }, all: boolean): void {
  const def = MONSTER[kind];
  if (!def || !listed(def, id)) return;
  for (const a of g.roster) {
    const p = charOf(g, a);
    if (!p.beasts?.[kind] || p.beastSeen?.[kind]?.[id] !== undefined) continue;
    // (a player below the Stair is not in sight of anyone above it)
    const near = !a.rt.delve && dist(p.x, p.y, who.x, who.y) < PLAYER_SIGHT;
    if (all || near || g.sim.parties.partyOf(a.ref)?.members.includes(who.id)) ((p.beastSeen ??= {})[kind] ??= {})[id] = who.name;
  }
}

/**
 * The unique `m` may carry, rolled for the acting payee (elites.ts onEliteDeath, after today's roll): null at once, and no draw,
 * without `m.def.carry`, for a beast that is no elite or is a half, or when `m.level + 1` is under the unique's `minIlvl`. Else one
 * draw of `g.r` against `carryChance`: a hit is `makeUnique(g.r, UNIQUE[carry], m.level + 1)`; a miss adds 1 to `beastDry[kind]`.
 * (The caller drops it and calls `noteDrop`, which sets the count back to 0.)
 */
export function rollCarried(g: Game, m: Monster): Item | null {
  const { carry, id: kind } = m.def;
  if (!carry || !m.elite || m.half || ownWay(m.def)) return null;
  const u = UNIQUE[carry];
  if (!u || m.level + 1 < u.minIlvl) return null;
  const p = g.p;
  const dry = p.beastDry?.[kind] ?? 0;
  if (g.r.chance(carryOdds(m.def, dry, g.chunked))) return makeUnique(g.r, u, m.level + 1);
  (p.beastDry ??= {})[kind] = Math.min(DRY_MAX, dry + 1);
  return null;
}

/** The chance the next elite of the kind (a named beast: the next kill) leaves its unique: CARRY_ODDS and `beastDry`. 0: none. */
export function carryChance(p: PlayerState, kind: string, realm = false): number {
  const def = MONSTER[kind];
  return def ? carryOdds(def, p.beastDry?.[kind] ?? 0, realm) : 0;
}

const DRY_MAX = 1000;

/** Its unique is its signature: rolled, dropped and told by regionals.ts at a flat chance, never by `rollCarried`. */
const ownWay = (def: MonsterDef): boolean => !!def.carry && UNIQUE[def.carry]?.regional === def.id;

/** `realm`: a chunked realm, where elites are rare and a dry one counts for more. */
function carryOdds(def: MonsterDef, dry: number, realm: boolean): number {
  if (!def.carry) return 0;
  if (ownWay(def)) return SIGNATURE_CHANCE;
  const [base, step] = def.regional ? CARRY_ODDS.named : realm ? CARRY_ODDS.realmElite : CARRY_ODDS.elite;
  return Math.min(1, base + step * dry);
}

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/** A box of a kind's page: what it hides goes in only when it is named. */
function boxOf(p: PlayerState, def: MonsterDef, rank: number, what: BeastBox['what'], id: string, row?: DropRow, realm = false): BeastBox {
  const known = named(p, def, rank, id, what, row?.chance);
  const unique = what === 'unique' ? UNIQUE[id] : undefined;
  const base = what === 'good' ? undefined : BASE[unique?.base ?? id];
  const box: BeastBox = { what, dark: !known, icon: !base ? MAT[id].icon : known ? base.icon : SLOT_SHAPE[base.slot] };
  if (base) box.slot = base.slot;
  if (known) {
    box.id = id;
    box.name = unique?.name ?? base?.name ?? MAT[id].name;
    if (unique) box.color = UNIQUE_COLOR;
    else if (!base) box.color = MAT[id].color;
    const seen = p.beastSeen?.[def.id]?.[id];
    if (typeof seen === 'string') {
      box.from = `${seen} had one`;
      box.told = true;
    } else if (seen === 0) box.from = 'From before your notes';
    else if (seen !== undefined) box.from = `Your ${ordinal(seen)} ${def.regional ? def.regional.title : def.name.toLowerCase()}`;
  }
  if (row && rank >= 2) box.often = rank >= 3 && known ? oddsWords(row.chance) : howOften(row.chance);
  if (row && rank >= 3 && known && row.max > 1) box.qty = row.min === row.max ? `${row.max}` : `${row.min}-${row.max}`;
  if (rank >= 3 && !known && DROP_HINTS[id]) box.hint = DROP_HINTS[id];
  if (unique && rank >= 3) box.note = def.regional ? 'It carries this itself' : 'Only its elites carry it';
  // (the unique's odds as they stand today: Steeped only)
  if (unique && rank >= 4) box.often = oddsWords(carryOdds(def, p.beastDry?.[def.id] ?? 0, realm));
  return box;
}

function levelsOf(def: MonsterDef, realm: boolean): string {
  if (def.band) return def.band[0] === def.band[1] ? `Level ${def.band[0]}` : `Level ${def.band[0]}-${def.band[1]}`;
  const nest = def.nests && !realm ? NESTS.find((n) => n.id === def.id) : undefined;
  return nest ? `Level ${nest.lo}-${nest.hi}` : `Level ${levelFloor(def, realm)} and up`;
}

/**
 * Its land, and the camps that muster it. On the shared realm the land is a kind's own (`region`); the kinds of the solo map live in
 * several there, so those have their camps, and the nearest ground (`BeastPage.at`) says the rest. '' when neither is known.
 */
const whereOf = (def: MonsterDef, realm: boolean): string =>
  [...(realm ? REALM2_REGIONS.filter((r) => r.id === def.region).map((r) => r.name) : [ZONES[def.zone].name]), ...CAMP_KINDS.filter((c) => c.leader === def.id || c.alt?.id === def.id || c.members.includes(def.id)).map((c) => c.name)].join('; ');

/** A kind's page as its rank shows it (plan §2.3, the only place that rule lives); null when it was never killed. */
export function beastPage(g: Game, kind: string): BeastPage | null {
  const def = MONSTER[kind];
  const p = g.p;
  const marks = p.beasts?.[kind] ?? 0;
  if (!def || !marks) return null;
  const { rank, next, pct } = loreProgress(marks, beastAt(def));
  if (!rank) return null;
  const boxes = def.drops.map((d) => boxOf(p, def, rank, 'good', d.id, d));
  for (const id of def.lean ?? []) boxes.push(boxOf(p, def, rank, 'gear', id));
  if (def.carry) boxes.push(boxOf(p, def, rank, 'unique', def.carry, undefined, g.chunked));
  const page: BeastPage = {
    kind,
    name: nameOf(def),
    color: def.color,
    zone: def.zone,
    levels: levelsOf(def, g.chunked),
    rank,
    marks,
    next,
    pct,
    nextTells: ['', 'where it lives, and how often it leaves each thing', def.lean ? 'its goods by name, the odds, and the gear it favours' : 'its goods by name, and the odds', boxes.some((b) => b.dark) ? 'everything that is left' : '', ''][rank],
    habits: HABITS[kind] ?? def.lore ?? '',
    trick: def.behavior ? BEHAVIOR_HINTS[def.behavior] : '',
    boxes,
    dark: boxes.filter((b) => b.dark).length,
  };
  if (rank >= 2) {
    page.where = whereOf(def, g.chunked) || undefined;
    page.coin = def.band
      ? `about ${coinAt(def, def.regional ? def.band[1] : Math.round((def.band[0] + def.band[1]) / 2))} g`
      : `about ${coinAt(def, levelFloor(def, g.chunked))} g or more`;
    // (the realm's hunting grounds, nearest by road first: townkit.ts `TownWire.hunts`)
    const hunt = townWire(g).hunts?.[kind]?.[0];
    if (hunt) page.at = { district: hunt[0], x: hunt[1], y: hunt[2] };
  }
  return page;
}

/** The shared realm's regions, the lowest first (the list's own order among equals). */
const REGIONS_BY_LEVEL = [...REALM2_REGIONS].sort((a, b) => a.band[0] - b.band[0]);

/**
 * The lands of the map with something to hunt, in order: the four of the solo map, or (on a chunked realm, `g.chunked`, the only
 * place its own kinds count) the realm's regions under the names its map gives them. There a kind stands under its own region; one
 * of the solo map's lives in several of its family and goes under the first by level.
 */
export function beastLands(g: Game): BeastLand[] {
  const p = g.p;
  const kinds = Object.values(MONSTER).filter((d) => g.chunked || d.realm !== 'realm2');
  const homeOf = (d: MonsterDef) => d.region ?? REGIONS_BY_LEVEL.find((r) => r.family === d.zone)?.id;
  const lands = g.chunked
    ? REGIONS_BY_LEVEL.map((r) => ({ zone: r.family as number, name: r.name, here: kinds.filter((d) => homeOf(d) === r.id) }))
    : ZONES.slice(1).map((z) => ({ zone: z.id, name: z.name, here: kinds.filter((d) => d.zone === z.id) }));
  return lands
    .filter(({ here }) => here.length)
    .map(({ zone, name, here }) => {
      const met = here.filter((d) => beastRank(p, d.id) > 0).sort((a, b) => lowestLevel(a) - lowestLevel(b));
      return { zone, name, met: met.map((d) => d.id), unmet: here.length - met.length };
    });
}

/**
 * The line under a hovered foe's trick: "Siltcoil lore · Practised · 22/60" (Steeped: no count); not met: the kind's `lore` line when it
 * has one, else "Not in your notes yet". '' for a boss or a foe that is not in MONSTER.
 */
export function beastBadge(g: Game, m: Monster): string {
  const def = MONSTER[m.def.id];
  if (!def || m.boss) return '';
  const marks = g.p.beasts?.[def.id] ?? 0;
  if (!marks) return def.lore ?? 'Not in your notes yet';
  const pr = loreProgress(marks, beastAt(def));
  return `${nameOf(def)} lore · ${LORE_RANK_NAMES[pr.rank]}${pr.next ? ` · ${marks}/${pr.next}` : ''}`;
}

/** The names of the met kinds on whose page `id` (a good, a base, a unique) is named, lowest level first. */
export function sourcesOf(p: PlayerState, id: string): string[] {
  return metKinds(p)
    .filter((def) => {
      const rank = beastRank(p, def.id);
      const good = def.drops.find((d) => d.id === id);
      if (good) return named(p, def, rank, id, 'good', good.chance);
      if (def.lean?.includes(id)) return named(p, def, rank, id, 'gear');
      return def.carry === id && named(p, def, rank, id, 'unique');
    })
    .map(nameOf);
}

/** The same for a gear slot: the met kinds known to favour a base of it. */
export function favouring(p: PlayerState, slot: Slot): string[] {
  return metKinds(p)
    .filter((def) => def.lean?.some((id) => BASE[id].slot === slot && named(p, def, beastRank(p, def.id), id, 'gear')))
    .map(nameOf);
}

/**
 * Credit for the kills of an older save (Game's start, `addActor`), once: only when `p.beasts` is missing. Marks from the play data
 * by `noteBeast`'s rule (`kind` 1 each, `kind*` ELITE_MARKS, a named beast 1); a good it shed then (SHED_BEFORE) counts as seen, with 0, when
 * beastKills x chance is 3 or more. One line: "You find you have been keeping notes all along: 14 beasts." Nothing to credit: nothing written or said.
 */
export function adoptBeasts(g: Game): void {
  const p = g.p;
  if (p.beasts !== undefined) return;
  const tally = mine(g).tele?.p?.kills;
  if (!tally) return;
  let count = 0;
  for (const def of Object.values(MONSTER)) {
    const kills = beastKills(g, def.id);
    if (!(kills >= 1)) continue;
    const elites = def.regional ? 0 : Math.min(kills, tally[def.id + '*'] ?? 0);
    const at = beastAt(def);
    (p.beasts ??= {})[def.id] = Math.min(at[at.length - 1], Math.floor(kills + elites * (ELITE_MARKS - 1)));
    count++;
    const old = SHED_BEFORE.get(def.id);
    for (const d of def.drops) if (kills * d.chance >= 3 && (!old || old.includes(d.id))) ((p.beastSeen ??= {})[def.id] ??= {})[d.id] = 0;
  }
  if (count) g.system(`You find you have been keeping notes all along: ${count} beast${count === 1 ? '' : 's'}.`, LORE_COLOR);
}

/**
 * Mend the three fields of a loaded player (save.ts migrate, which the server's `openPlayer` goes through too): a field that is not a
 * plain object goes; unknown kinds, ids and broken numbers go; marks whole, 1 to the kind's Steeped; `beastSeen` whole numbers from
 * 0 or names of 1 to 24 letters, only for kinds with marks; `beastDry` whole, 0 to 1,000. No field is made.
 */
export function sanitizeBeasts(p: { beasts?: unknown; beastSeen?: unknown; beastDry?: unknown }): void {
  const plain = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
  const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  // a field's entries of known kinds, each mended or (undefined) dropped
  const mend = (key: 'beasts' | 'beastSeen' | 'beastDry', one: (def: MonsterDef, v: unknown) => unknown) => {
    const raw = p[key];
    if (raw === undefined) return;
    if (!plain(raw)) return void delete p[key];
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (!Object.hasOwn(MONSTER, k)) continue;
      const kept = one(MONSTER[k], v);
      if (kept !== undefined) out[k] = kept;
    }
    p[key] = out;
  };
  mend('beasts', (def, v) => {
    const at = beastAt(def);
    return fin(v) && v >= 1 ? Math.min(at[at.length - 1], Math.floor(v)) : undefined;
  });
  mend('beastSeen', (def, v) => {
    if (!plain(v) || !(p.beasts as Record<string, number> | undefined)?.[def.id]) return undefined;
    const kept = Object.entries(v).filter(
      ([id, n]) => listed(def, id) && (typeof n === 'string' ? n.length >= 1 && n.length <= 24 : Number.isInteger(n) && (n as number) >= 0),
    );
    return kept.length ? Object.fromEntries(kept) : undefined;
  });
  mend('beastDry', (_, v) => (fin(v) && v >= 0 ? Math.min(DRY_MAX, Math.floor(v)) : undefined));
}
