import { BASE, BUFF_LABELS, MAT, SLOT_NAMES, SLOTS } from '../data/items';
import type { SkillId } from '../data/skills';
import { CHIPS, COLS, FACTS, LISTS, NONE, NOTES, OR_MORE } from '../data/wiki/site';
import { isRare, STEPS } from '../data/wikidefs';
import type { Game } from './game';
import { countMat } from './inventory';
import { MADE, recipeState } from './recipebook';
import { gotCount } from './spoils';
import { sourcesOfGood, usesOf } from './wikigood';
import { atLevel, crumbs, HOME, lasting, outRef, priceOf, secs, stationRef } from './wikikit';
import { gearList, GROUP_OF, ref, visibleRows, type Known } from './wikiknown';
import { figures } from './wikirows';
import type { Cell, Chip, Col, Entry, ListPage, Ref, Row } from './wikitypes';

/** The lists of goods and of gear (docs/design/wiki2.md §2.5): one table with its chips. DOM-free; reads only. */
export function goodsList(g: Game, k: Known, e: Entry): ListPage | null {
  if (!k.lists.some((l) => l.id === e.id)) return null;
  if (e.key === 'food') return food(g, k, e);
  if (e.key === 'draughts') return draughts(g, k, e);
  return e.key.startsWith('gear.') ? gear(g, k, e) : goods(g, k, e);
}

const listPageOf = (e: Entry, path: Ref[], cols: Col[], rows: Row[], sort: string, chips: Chip[], more: { note?: string } = {}): ListPage => ({
  entry: e,
  crumbs: path,
  picture: { kind: 'none', key: '' },
  lead: LISTS[e.key].lead,
  facts: [],
  chips,
  table: { id: e.key, cols, rows, sort, ...more },
});

/** Those that let a row through, in the order given. */
const chipsOf = (rows: readonly Row[], all: readonly (readonly [id: string, name: string])[]): Chip[] =>
  all.flatMap(([id, name]) => {
    const n = rows.filter((r) => r.tags?.includes(id)).length;
    return n ? [{ id, name, n }] : [];
  });

const listed = (k: Known, e: Entry): Entry[] => k.listed.filter((x) => x.cats.includes(e.id));

// ------------------------------------------------------------------ all goods, materials, finds

/** The Trading Post's groups, in its order. */
const GROUPS: readonly (readonly [string, string])[] = [...new Set(GROUP_OF.values())].map((t) => [t, t] as const);

/** What came by the reader's own hands; none is a dash. An older character was credited no further than the last step. */
function had(g: Game, id: string): number | string | null {
  const got = gotCount(g.p, id);
  const steps = isRare(id) ? STEPS.rare : STEPS.item;
  return !got ? null : got === steps[steps.length - 1].at ? OR_MORE(got) : got;
}

function goods(g: Game, k: Known, e: Entry): ListPage {
  const cols: Col[] = [
    { key: 'name', title: COLS.good },
    { key: 'kind', title: COLS.kind },
    { key: 'from', title: COLS.comesFrom, p: 2, none: NONE.from },
    { key: 'uses', title: COLS.usedFor, num: true, p: 3 },
    { key: 'price', title: COLS.price, num: true, none: NONE.price },
    { key: 'had', title: COLS.had, num: true, p: 3, none: NONE.yet },
  ];
  const rows = listed(k, e)
    .map((x): Row => {
      const src = sourcesOfGood(g, k, x.key);
      const group = GROUP_OF.get(x.key)!;
      const from: Cell = src.known ? src.rows[0].cells[0] : null;
      return { id: x.id, cells: [ref(k, x.id), group, from, usesOf(g, k, x.key).length, priceOf(g, x.key), had(g, x.key)], tags: [group] };
    })
    // (by the word in the column; within a group in the Trading Post's own order)
    .sort((a, b) => (a.cells[1] as string).localeCompare(b.cells[1] as string, 'en'));
  return listPageOf(e, [HOME], cols, rows, 'kind', chipsOf(rows, GROUPS));
}

// ------------------------------------------------------------------ food and draughts

/** Of the recipes in sight that make it, the one that asks the least (none: null), and the chips of its row. */
function bench(g: Game, id: string): { made: { skill: SkillId; level: number } | null; tags: string[] } {
  let made: { skill: SkillId; level: number } | null = null;
  let can = false;
  for (const r of MADE.get(id) ?? []) {
    const state = recipeState(g, r);
    if (state === 'hidden') continue;
    if (!made || r.level < made.level) made = r;
    can ||= state === 'open';
  }
  return { made, tags: [...(can ? ['can'] : []), ...(countMat(g.p.inv, id) > 0 ? ['carried'] : [])] };
}

const dish = (x: Entry, cells: Cell[], tags: string[]): Row => ({ id: x.id, cells, ...(tags.length && { tags }) });

const eaten = (rows: readonly Row[]): Chip[] => chipsOf(rows, [['can', CHIPS.can], ['carried', CHIPS.carried]]);

/** "+10% Damage"; '' for what lends nothing. */
const buffOf = (id: string): string => {
  const { buff } = MAT[id];
  return buff ? BUFF_LABELS[buff.stat].replace('{v}', String(buff.value)) : '';
};

function food(g: Game, k: Known, e: Entry): ListPage {
  const cols: Col[] = [
    { key: 'name', title: COLS.food },
    { key: 'heals', title: COLS.heals, num: true },
    { key: 'gives', title: COLS.gives, p: 3 },
    { key: 'level', title: COLS.toMake, p: 2, none: NONE.made },
    { key: 'price', title: COLS.price, num: true, none: NONE.price },
  ];
  const rows = listed(k, e)
    .sort((a, b) => MAT[b.key].heal! - MAT[a.key].heal!)
    .map((x) => {
      const { made, tags } = bench(g, x.key);
      return dish(x, [ref(k, x.id), MAT[x.key].heal!, buffOf(x.key), made && atLevel(made.skill, made.level), priceOf(g, x.key)], tags);
    });
  return listPageOf(e, crumbs(k, 'list.goods'), cols, rows, '-heals', eaten(rows));
}

function draughts(g: Game, k: Known, e: Entry): ListPage {
  const cols: Col[] = [
    { key: 'name', title: COLS.draught },
    { key: 'does', title: COLS.effect },
    { key: 'lasts', title: COLS.lasts, p: 3 },
    { key: 'level', title: COLS.toMake, num: true, p: 2, none: NONE.made },
    { key: 'price', title: COLS.price, num: true, none: NONE.price },
  ];
  const rows = listed(k, e)
    .map((x) => {
      const { heal, buff } = MAT[x.key];
      const { made, tags } = bench(g, x.key);
      return dish(x, [ref(k, x.id), buffOf(x.key) || `${COLS.heals} ${heal}`, buff ? lasting(buff.dur) : '', made?.level ?? null, priceOf(g, x.key)], tags);
    })
    // (what no recipe in sight makes comes last)
    .sort((a, b) => ((a.cells[3] as number | null) ?? Number.MAX_SAFE_INTEGER) - ((b.cells[3] as number | null) ?? Number.MAX_SAFE_INTEGER));
  return listPageOf(e, [HOME], cols, rows, 'level', eaten(rows));
}

// ------------------------------------------------------------------ gear

type Figure = 'dmg' | 'armor' | 'hp';
const FIGURE: Readonly<Record<Figure, string>> = { dmg: COLS.damage, armor: COLS.armour, hp: COLS.health };
const SLOT_CHIPS: readonly (readonly [string, string])[] = SLOTS.map((s) => [s, SLOT_NAMES[s]] as const);

function gear(g: Game, k: Known, e: Entry): ListPage {
  // (a ring or an amulet has health alone: then it is no side figure)
  const measures: Figure[] = e.key === 'gear.weapon' ? ['dmg', 'hp'] : e.key === 'gear.jewel' ? ['hp'] : ['armor', 'hp'];
  const arms = e.key === 'gear.weapon';
  // (weapons all go in one hand: no column for that)
  const oneSlot = arms || e.key === 'gear.offhand';
  const cols: Col[] = [
    { key: 'name', title: COLS.piece },
    { key: 'slot', title: oneSlot ? '' : COLS.slot, p: 3 },
    { key: 'level', title: COLS.toMake, num: true },
    { key: 'at', title: COLS.madeAt, p: 2 },
    ...measures.map((key, i): Col => ({ key, title: FIGURE[key], num: true, ...(i > 0 && { p: 3 as const }) })),
    ...(arms ? [{ key: 'speed', title: FACTS.speed, num: true }, { key: 'dps', title: COLS.perSecond, num: true, p: 2 as const }] : []),
  ];
  const rows = visibleRows(g)
    .filter((r) => r.outGear && gearList(BASE[r.outGear.base].slot) === e.id)
    .sort((a, b) => a.level - b.level)
    .flatMap((r): Row[] => {
      const name = outRef(k, r);
      if (!name) return [];
      const { slot, speed } = BASE[r.outGear!.base];
      const f = figures(g, r);
      const tags = recipeState(g, r) === 'open' ? [slot, 'can'] : [slot];
      return [{ id: r.id, cells: [name, oneSlot ? '' : SLOT_NAMES[slot], r.level, stationRef(k, r.station), ...measures.map((m) => f[m] || ''), ...(arms ? (speed ? [secs(speed), Math.round((f.dmg / speed) * 10) / 10] : ['', '']) : [])], tags }];
    });
  const slots = chipsOf(rows, SLOT_CHIPS);
  const chips = [...(slots.length > 1 ? slots : []), ...chipsOf(rows, [['can', CHIPS.can]])];
  return listPageOf(e, [HOME], cols, rows, 'level', chips, { note: NOTES.common });
}
