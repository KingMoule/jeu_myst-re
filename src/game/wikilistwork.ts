import { KILN_BATCH } from '../data/kiln';
import { ZONES } from '../data/monsters';
import { PLAYER_RECIPES, type StationId } from '../data/recipes';
import { CHIPS, COLS, FACTS, LEAD, linked, LISTS, NOTES, SAY, STATION_WHERE, STATION_WHERE_REALM } from '../data/wiki/site';
import type { Game } from './game';
import { AHEAD, craftKind, recipesAt, recipeState } from './recipebook';
import { openArticles } from './wiki';
import { craftSecs, HOME, needs, outRef, perMinute, plain, tradeRef, wayTo, workSecs } from './wikikit';
import { GROUP_OF, ref, RESOURCE, WARE_ROWS, type Known } from './wikiknown';
import type { Chip, Col, Entry, ListPage, Row } from './wikitypes';

/** The lists of what a trade gathers and of what a station makes (docs/design/wiki2.md §2.5). */
export function workList(g: Game, k: Known, e: Entry): ListPage {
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
  { key: 'rate', title: SAY.perMinute, num: true, p: 2 },
  { key: 'xp', title: COLS.xp, num: true, p: 3 },
  { key: 'land', title: COLS.land, p: 2 },
  { key: 'taken', title: COLS.taken, num: true, p: 3 },
];

function resList(g: Game, k: Known, e: Entry): ListPage {
  const taken = new Map(openArticles(g).map((h) => [h.id, h.have]));
  let dash = false;
  const rows = k.listed
    .filter((x) => x.cats.includes(e.id))
    .map((x) => ({ x, r: RESOURCE[x.key] }))
    // (crags and clays are two trades: by level across both)
    .sort((a, b) => a.r.level - b.r.level)
    .map(({ x, r }): Row => {
      const rate = perMinute(g, r.skill, r.level, r.xp, workSecs(g, r));
      if (rate === null) dash = true;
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
    table: { id: e.key, cols: RES_COLS, rows, sort: 'level', ...(rows.some((x) => x.cells[3] !== null) && { note: dash ? `${SAY.rateNote} ${NOTES.dash}` : SAY.rateNote }) },
  };
}

// ------------------------------------------------------------------ what a station makes

const MAKE_COLS: Col[] = [
  { key: 'makes', title: COLS.makes },
  { key: 'level', title: COLS.level, num: true },
  { key: 'takes', title: COLS.takes, p: 2 },
  { key: 'rate', title: SAY.perMinute, num: true, p: 2 },
  { key: 'xp', title: COLS.xp, num: true, p: 3 },
];

/** The crafting window's rows, and at the Kiln the wares within reach, by level. The first tag of a row is its group. */
function makingRows(g: Game, k: Known, st: StationId): Row[] {
  const rows: Row[] = [];
  for (const r of recipesAt(g, st)) {
    const makes = outRef(k, r);
    if (!makes) continue;
    const ready = recipeState(g, r) === 'open' && g.maxCraftable(r) > 0;
    rows.push({
      id: r.id,
      cells: [makes, r.level, needs(g, r.inputs), perMinute(g, r.skill, r.level, r.xp, craftSecs(g, r)), r.xp],
      tags: ready ? [craftKind(r), 'ready'] : [craftKind(r)],
    });
  }
  if (st !== 'kiln') return rows;
  for (const w of WARE_ROWS) {
    const makes = w.level <= g.level('kilncraft') + AHEAD ? ref(k, `item.${w.id}`) : null;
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
