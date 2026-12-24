import { beastAt, CARRY_ODDS, ELITE_MARKS } from '../data/beastlore';
import type { Item } from '../data/items';
import { LORE_COLOR, LORE_RANK_NAMES } from '../data/lore';
import { MONSTER, type MonsterDef } from '../data/monsters';
import { UNIQUE } from '../data/uniques';
import { mine } from './actor';
import type { Game, Monster } from './game';
import { loreProgress, rankFor } from './lore';
import { SIGNATURE_CHANCE } from './regionals';
import { makeUnique } from './sets';
import { bestOf } from './spoils';
import type { PlayerState } from './state';
import { townWire } from './townkit';

/**
 * Monster lore (numbers and words: data/beastlore.ts): what the player's kills of a kind have taught them, in marks and ranks, and the unique its
 * elites may carry. The pages those open are the Marchbook's (wiki.ts), and what the kind has left the player is the record's (spoils.ts).
 * DOM-free; per player (`g.p`, the acting one); no draw from the game's rng but in `rollCarried`.
 *
 * Saved, optional, mended by migrate (`sanitizeBeasts`): `PlayerState.beasts` and `beastDry`, written by kills and `adoptBeasts` only: a new
 * game holds neither. `beastSeen`, what fell before spoils.ts kept its record, is read there and no longer written.
 */

/** The acting player's paid kills of a kind, elites too, from their play data (a hoarwisp's halves are not kills of their own). */
export function beastKills(g: Game, kind: string): number {
  const k = mine(g).tele?.p?.kills;
  const n = (k?.[kind] ?? 0) + (k?.[kind + '*'] ?? 0);
  // (a splitting kind dies three times: whole, then twice in half; the whole one comes first)
  return MONSTER[kind]?.behavior === 'split' ? Math.ceil(n / 3) : n;
}

/** 0 (never killed) to 4 (Steeped). */
export function beastRank(p: PlayerState, kind: string): number {
  const def = MONSTER[kind];
  return def ? loreProgress(p.beasts?.[kind] ?? 0, beastAt(def)).rank : 0;
}

/** A named beast goes by its own name, any other by its kind's. */
const nameOf = (def: MonsterDef): string => def.regional?.title ?? def.name;

/** Is `id` among the things a kind's own tables name: its goods, the bases it leans to, its unique? (For mending an old save: no view asks.) */
const listed = (def: MonsterDef, id: string): boolean => def.carry === id || !!def.lean?.includes(id) || def.drops.some((d) => d.id === id);

const RANK_NEWS = ['', '', 'You know where it lives now.', 'One look at it, and you know what it has left you most.', 'Nothing about it is news to you.'];

function announceRank(g: Game, def: MonsterDef, rank: number) {
  const name = nameOf(def);
  // (the very first page: where to read it)
  const first = Object.keys(g.p.beasts ?? {}).length === 1;
  g.toast(rank === 1 ? `📜 A new page in your notes: ${name}.${first ? ' Read it in the Marchbook.' : ''}` : `📜 ${name}: ${LORE_RANK_NAMES[rank]}. ${RANK_NEWS[rank]}`, LORE_COLOR);
  if (rank >= 3) g.emit('sfx', 'levelup');
}

/**
 * A paid kill of the acting player (game.ts killMonster, right after `teleKill`, before the pay). Marks: a half 0, a named beast
 * 1, an elite or a camp's leader ELITE_MARKS, any other 1; capped at Steeped, and nothing written once there. Bosses, and foes
 * whose `def.id` is not in MONSTER, have no marks. On a new rank: the news and `g.emit('lore')`. No allocation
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

/**
 * `it` fell from the elite `m` for the acting player, by whichever roll: when it is the unique its kind carries, `beastDry[kind]` starts over
 * from 0. Call it after both rolls (elites.ts).
 */
export function carriedFell(g: Game, m: Monster, it: Item): void {
  const { carry, id: kind } = m.def;
  if (carry && it.uniqueId === carry && !ownWay(m.def)) (g.p.beastDry ??= {})[kind] = 0;
}

/**
 * The unique `m` may carry, rolled for the acting payee (elites.ts onEliteDeath, after today's roll): null at once, and no draw,
 * without `m.def.carry`, for a beast that is no elite or is a half, or when `m.level + 1` is under the unique's `minIlvl`. Else one
 * draw of `g.r` against `carryChance`: a hit is `makeUnique(g.r, UNIQUE[carry], m.level + 1)`; a miss adds 1 to `beastDry[kind]`.
 * (The caller drops it and calls `carriedFell`, which sets the count back to 0.)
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

/** "Mark on map": the nearest ground of a kind (the realm's hunting grounds, townkit.ts `TownWire.hunts`) for the road guide. False: none is told. */
export function pinHunt(g: Game, kind: string): boolean {
  const hunt = townWire(g).hunts?.[kind]?.[0];
  const { guide } = g.world;
  if (!hunt || !Object.hasOwn(MONSTER, kind) || !guide?.setGround) return false;
  const [, x, y, lo, hi] = hunt;
  guide.setGround({ x, y, name: nameOf(MONSTER[kind]), band: [lo, hi] });
  guide.update(g.p.x, g.p.y, g.now);
  return true;
}

/**
 * The line under a hovered foe's trick: "Siltcoil lore · Practised · 22/60" (Steeped: no count); from Seasoned, what such a foe has left this
 * player most often ("Hide, 41 of 97": an elite by the elites' record); not met: the kind's `lore` line when it has one, else "Not in your
 * notes yet". '' for a boss or a foe that is not in MONSTER. Asked every frame of a hover.
 */
export function beastBadge(g: Game, m: Monster): string {
  const def = MONSTER[m.def.id];
  if (!def || m.boss) return '';
  const marks = g.p.beasts?.[def.id] ?? 0;
  if (!marks) return def.lore ?? 'Not in your notes yet';
  const pr = loreProgress(marks, beastAt(def));
  const best = pr.rank >= 3 ? bestOf(g.p, !def.regional && (m.elite || m.leader) ? `${def.id}*` : def.id) : '';
  return `${nameOf(def)} lore · ${LORE_RANK_NAMES[pr.rank]}${pr.next ? ` · ${marks}/${pr.next}` : ''}${best && ` · ${best}`}`;
}

/**
 * Credit for the kills of an older save (Game's start, `addActor`), once: only when `p.beasts` is missing. Marks from the play data
 * by `noteBeast`'s rule (`kind` 1 each, `kind*` ELITE_MARKS, a named beast 1). What those kills left nobody wrote down, so nothing is said of it.
 * One line: "You find you have been keeping notes all along: 14 beasts." Nothing to credit: nothing written or said.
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
  }
  if (count) g.system(`You find you have been keeping notes all along: ${count} beast${count === 1 ? '' : 's'}.`, LORE_COLOR);
}

/**
 * Mend the three fields of a loaded player (save.ts migrate, which the server's `openPlayer` goes through too): a field that is not a
 * plain object goes; unknown kinds, ids and broken numbers go; marks whole, 1 to the kind's Steeped; `beastSeen` whole numbers from
 * 0, only for kinds with marks (a name there is only what somebody told the player: it goes); `beastDry` whole, 0 to 1,000. No field is made.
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
      ([id, n]) => listed(def, id) && Number.isInteger(n) && (n as number) >= 0,
    );
    return kept.length ? Object.fromEntries(kept) : undefined;
  });
  mend('beastDry', (_, v) => (fin(v) && v >= 0 ? Math.min(DRY_MAX, Math.floor(v)) : undefined));
}
