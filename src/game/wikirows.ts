import { beastAt, oddsWords } from '../data/beastlore';
import { AFFIXES, BASE } from '../data/items';
import { MONSTER } from '../data/monsters';
import { craftedIlvl, type Recipe } from '../data/recipes';
import { BEFORE_COUNT, COLS, FELLED_LINE, NOTES } from '../data/wiki/site';
import { RATE } from '../data/wikidefs';
import type { Game } from './game';
import { loreProgress } from './lore';
import { patternPiece } from './bookgear';
import { leatherOf } from './leatherwork';
import { baseNumbers } from './loot';
import { haulOf, type Find, type Thing } from './spoils';
import { talismanOf } from './talismanry';
import { levelFloor } from './wiki';
import { gold, own, plain, priceOf, times } from './wikikit';
import type { Known } from './wikiknown';
import type { Cell, Col, Row, Table } from './wikitypes';

/** Rows that more than one kind of page has (docs/design/wiki2.md, "Build plan"): a beast's ground, a haul, a piece's figures. DOM-free; reads only. */

/** For a table with a dash in it: the line that says what a dash is. */
export const dashNote = (rows: readonly Row[]): { note?: string } => (rows.some((r) => r.cells.includes(null)) ? { note: NOTES.dash } : {});

// ------------------------------------------------------------------ a beast's ground

/** How well the player knows a kind: 0 to 4. From 2 its ground is noted, from 3 its health and blow, at 4 the page is gilt. */
export const beastRank = (g: Game, id: string): number => loreProgress(g.p.beasts?.[id] ?? 0, beastAt(MONSTER[id])).rank;
/** Its lowest level, once its ground is noted; null (a dash) before. */
export const knownLevel = (g: Game, id: string): number | null => (beastRank(g, id) >= 2 ? levelFloor(MONSTER[id], g.chunked) : null);

// ------------------------------------------------------------------ what a kind, a great one or a resource has left

export const FOUND_COLS: Col[] = [
  { key: 'thing', title: COLS.thing },
  { key: 'came', title: COLS.came },
  { key: 'often', title: COLS.often, p: 2 },
  { key: 'all', title: COLS.inAll, num: true, p: 3 },
  { key: 'price', title: COLS.price, num: true, p: 2 },
];

/** A named piece or a set's has no page: its name alone, on a gilt row. */
const thingCell = (k: Known, t: Thing): Cell => (t.what === 'good' ? own(k, `item.${t.id}`, t.name) : t.what === 'gear' ? own(k, `gear.${t.id}`, t.name) : plain(t.name));
const gilt = (t: Thing) => t.what === 'unique' || t.what === 'set';

function foundRow(g: Game, k: Known, t: Thing, f: Find | null, kills: number): Row {
  const counted = !!f && kills >= RATE.kills && f.times >= RATE.times;
  return {
    id: gilt(t) ? `${t.what}.${t.id}` : t.id,
    cells: [thingCell(k, t), !f ? BEFORE_COUNT : counted ? `${f.times} of ${kills}` : times(f.times), counted ? oddsWords(f.rate) : null, f ? f.qty : null, t.what === 'good' ? priceOf(g, t.id) : null],
    ...(gilt(t) && { gilt: true }),
  };
}

export interface Left {
  /** Kills or harvests on the record. */
  kills: number;
  /** "312 felled, about 7 g each."; '' when none was counted. */
  line: string;
  /** Named pieces first, then goods, the most frequent first; without a row when there was neither. */
  table: Table;
  /** Ordinary gear by base. */
  gear: Row[];
}
/** What a key of the record (`wolf`, `wolf*` for its elites, a great one's, a resource's) has left; null: no such record. */
export function leftBy(g: Game, k: Known, record: string, id: string): Left | null {
  const h = haulOf(g.p, record);
  if (!h) return null;
  const all: [Thing, Find | null][] = [...h.finds.map((f): [Thing, Find] => [f, f]), ...h.before.map((t): [Thing, null] => [t, null])];
  const rows = [...all.filter(([t]) => gilt(t)), ...all.filter(([t]) => t.what === 'good')].map(([t, f]) => foundRow(g, k, t, f, h.kills));
  return {
    kills: h.kills,
    line: h.kills ? FELLED_LINE(h.kills, h.coinEach >= 0.05 ? gold(h.coinEach) : undefined) : '',
    table: { id, cols: FOUND_COLS, rows, sort: '-came', first: 10, ...dashNote(rows) },
    gear: h.finds.filter((f) => f.what === 'gear').map((f) => ({ id: f.id, cells: [thingCell(k, f), f.qty] })),
  };
}

// ------------------------------------------------------------------ gear

/** Item level, damage, armour and health of a Common piece of this recipe, made at the player's level: at the recipe's own while that is not reached. */
export function figures(g: Game, r: Recipe): { ilvl: number; dmg: number; armor: number; hp: number } {
  const ilvl = craftedIlvl(r.outGear!.tier, Math.max(r.level, g.level(r.skill)));
  return { ilvl, ...baseNumbers(r.outGear!.base, ilvl, 0) };
}
/** What a named pattern always carries, in words ("Attack Speed"): the bench tells how much. null for a plain piece. */
export function sureStat(r: Recipe): string | null {
  const stat = talismanOf(r.id)?.virtue ?? leatherOf(r.id)?.grain ?? patternPiece(r.id)?.stat;
  return AFFIXES.find((a) => a.stat === stat)?.name.replace(/^\+\{v\}%? /, '') ?? null;
}
/** What a base is measured by. */
export const mainFigure = (base: string): 'dmg' | 'armor' | 'hp' => (BASE[base].slot === 'weapon' ? 'dmg' : BASE[base].armor ? 'armor' : 'hp');
