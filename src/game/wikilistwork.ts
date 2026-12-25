import { KILN_BATCH } from '../data/kiln';
import { MAT } from '../data/items';
import { ZONES } from '../data/monsters';
import { PLAYER_RECIPES, type Recipe, type StationId } from '../data/recipes';
import { CHIPS, COLS, FACTS, LEAD, linked, LISTS, NONE, SAY, STATION_WHERE, STATION_WHERE_REALM } from '../data/wiki/site';
import type { Game } from './game';
import { AHEAD, craftKind, recipesAt, recipeState } from './recipebook';
import { openArticles } from './wiki';
import { batchOf, craftSecs, harvestXp, HOME, needs, outRef, perMinute, plain, stationRef, tradeRef, wayTo, workSecs } from './wikikit';
import { GROUP_OF, ref, RESOURCE, stationList, WARE_ROWS, type Known } from './wikiknown';
import type { Chip, Col, Entry, ListPage, Row } from './wikitypes';

/** The lists of what a trade gathers and of what a station makes (docs/design/wiki2.md §2.5). */
export function workList(g: Game, k: Known, e: Entry): ListPage {
  if (e.key === 'ready') return readyList(g, k, e);
  return e.key.startsWith('res.') ? resList(g, k, e) : makingList(g, k, e, e.key.slice('making.'.length) as StationId);
}

/** Each chip with the rows it lets through; one that lets none through is left out. */
function chipsOf(rows: readonly Row[], list: readonly (readonly [id: string, name: string])[]): Chip[] {
  return list.map(([id, name]) => ({ id, name, n: rows.filter((r) => r.tags?.includes(id)).length })).filter((c) => c.n > 0);
}

// ------------------------------------------------------------------ what a trade gathers

const RES_COLS: Col[] = [
  { key: 'name', title: COLS.name },
  { key: 'level', title: COLS.level, num: true },
  { key: 'gives', title: COLS.gives },
  { key: 'rate', title: SAY.perMinute, num: true, p: 2, none: NONE.above },
  { key: 'xp', title: COLS.xp, num: true, p: 3 },
  { key: 'land', title: COLS.land, p: 2, none: NONE.land },
  { key: 'taken', title: COLS.taken, num: true, p: 3 },
];

function resList(g: Game, k: Known, e: Entry): ListPage {
  const taken = new Map(openArticles(g).map((h) => [h.id, h.have]));
  const rows = k.listed
    .filter((x) => x.cats.includes(e.id))
    .map((x) => ({ x, r: RESOURCE[x.key] }))
    // (crags and clays are two trades: by level across both)
    .sort((a, b) => a.r.level - b.r.level)
    .map(({ x, r }): Row => {
      const rate = perMinute(g, r.skill, r.level, harvestXp(g, r), workSecs(g, r));
      const land = r.zone === undefined ? null : ref(k, `land.${r.zone}`) ?? plain(ZONES[r.zone].name);
      return {
        id: x.id,
        cells: [{ id: x.id, text: x.title }, r.level, ref(k, `item.${r.yields}`), rate, r.xp, land, taken.get(x.id) ?? 0],
        ...(r.level <= g.level(r.skill) && { tags: ['can'] }),
      };
    });
  return {
    entry: e,
    crumbs: [HOME],
    picture: { kind: 'none', key: '' },
    lead: LISTS[e.key].lead,
    facts: [],
    chips: chipsOf(rows, [['can', CHIPS.work]]),
    table: { id: e.key, cols: RES_COLS, rows, sort: 'level', ...(rows.some((x) => x.cells[3] !== null) && { note: SAY.rateNote }) },
  };
}

// ------------------------------------------------------------------ what a station makes

const MAKE_COLS: Col[] = [
  { key: 'makes', title: COLS.makes },
  { key: 'level', title: COLS.level, num: true },
  { key: 'takes', title: COLS.takes, p: 2 },
  { key: 'rate', title: SAY.atBench, num: true, p: 2, none: NONE.above },
  { key: 'xp', title: COLS.xp, num: true, p: 3 },
];

const isReady = (g: Game, r: Recipe): boolean => recipeState(g, r) === 'open' && g.maxCraftable(r) > 0;

/** The crafting window's rows, and at the Kiln the wares within reach, by level. The first tag of a row is its group. */
function makingRows(g: Game, k: Known, st: StationId): Row[] {
  const rows: Row[] = [];
  for (const r of recipesAt(g, st)) {
    const makes = outRef(k, r);
    if (!makes) continue;
    const ready = isReady(g, r);
    // (a secret not told yet has no pace: the cell says why)
    const shut = recipeState(g, r) === 'secret' && (r.quest ? SAY.taught : SAY.secret);
    rows.push({
      id: r.id,
      cells: [makes, r.level, needs(g, r.inputs), shut || perMinute(g, r.skill, r.level, r.xp, craftSecs(g, r)), r.xp],
      tags: ready ? [craftKind(r), 'ready'] : [craftKind(r)],
    });
  }
  if (st !== 'kiln') return rows;
  for (const w of WARE_ROWS) {
    const makes = w.level <= g.level('kilncraft') + AHEAD ? ref(k, `item.${w.id}`, { text: batchOf(MAT[w.id].name, KILN_BATCH) }) : null;
    // (a ware is fired, not made at a stroke: no rate, and never "Ready")
    if (makes) rows.push({ id: w.id, cells: [makes, w.level, needs(g, w.clay), null, w.xp * KILN_BATCH], tags: [GROUP_OF.get(w.id)!] });
  }
  return rows.sort((a, b) => (a.cells[1] as number) - (b.cells[1] as number));
}

function makingList(g: Game, k: Known, e: Entry, st: StationId): ListPage {
  const rows = makingRows(g, k, st);
  // (the Kiln has wares and no recipe of its own)
  const trade = tradeRef(k, PLAYER_RECIPES.find((r) => r.station === st)?.skill ?? 'kilncraft');
  const where = (g.chunked ? STATION_WHERE_REALM : STATION_WHERE)[st];
  // (the rows go by level, so the groups come in the order of their lowest)
  const groups = [...new Set(rows.map((r) => r.tags![0]))];
  return {
    entry: e,
    crumbs: [HOME],
    picture: { kind: 'station', key: st },
    lead: LEAD.station({ title: e.title, trade: linked(trade), where }),
    facts: [
      { label: FACTS.trade, value: trade },
      { label: SAY.stands, value: where },
      { label: '', value: wayTo({ station: st }) },
    ],
    chips: chipsOf(rows, [['ready', CHIPS.ready], ...groups.map((id) => [id, id] as const)]),
    table: { id: e.key, cols: MAKE_COLS, rows, sort: 'level', note: SAY.makeNote },
  };
}

// ------------------------------------------------------------------ what can be made now, at any bench

const READY_COLS: Col[] = [
  { key: 'makes', title: COLS.makes },
  { key: 'where', title: COLS.where },
  { key: 'takes', title: COLS.takes, p: 2 },
  { key: 'enough', title: COLS.enough, num: true, p: 3, none: NONE.parts },
  { key: 'rate', title: SAY.atBench, num: true, p: 2, none: NONE.above },
  { key: 'level', title: COLS.level, num: true, p: 3 },
];
/** So many of the closest, when nothing can be made. */
const CLOSEST = 10;

/** The share of a recipe's parts at hand, 0 to 1. */
const shareOf = (g: Game, r: Recipe): number => r.inputs.reduce((n, i) => n + Math.min(1, g.craftHave(i.id) / i.qty), 0) / r.inputs.length;

/** Every recipe that is ready, the most XP a minute first; when none is, those that lack the least, of equals the ones nearest to the reader's level. A bench's name leads to its whole list. */
function readyList(g: Game, k: Known, e: Entry): ListPage {
  const open = k.lists.flatMap((l) => (l.key.startsWith('making.') ? recipesAt(g, l.key.slice('making.'.length) as StationId) : [])).filter((r) => recipeState(g, r) === 'open');
  const ready = open.filter((r) => isReady(g, r));
  const rate = (r: Recipe) => perMinute(g, r.skill, r.level, r.xp, craftSecs(g, r));
  const row = (r: Recipe): Row[] => {
    const makes = outRef(k, r);
    if (!makes) return [];
    const at = stationRef(k, r.station);
    return [{ id: r.id, cells: [makes, at.id === stationList(r.station) ? { ...at, row: r.id } : at, needs(g, r.inputs), g.maxCraftable(r) || null, rate(r), r.level] }];
  };
  const page = { entry: e, crumbs: [HOME], picture: { kind: 'none', key: '' } as const, facts: [], chips: [] };
  if (ready.length) {
    ready.sort((a, b) => (rate(b) ?? 0) - (rate(a) ?? 0) || b.level - a.level);
    return { ...page, lead: LISTS.ready.lead, table: { id: e.key, cols: READY_COLS, rows: ready.flatMap(row), sort: '-rate', note: SAY.readyNote } };
  }
  const share = new Map(open.map((r) => [r, shareOf(g, r)]));
  const near = open.sort((a, b) => share.get(b)! - share.get(a)! || b.level - a.level).slice(0, CLOSEST);
  return { ...page, lead: SAY.readyNone, table: { id: e.key, cols: READY_COLS, rows: near.flatMap(row), note: SAY.readyNote } };
}
