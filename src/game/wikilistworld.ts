import { BASE, SLOT_NAMES } from '../data/items';
import { MONSTER, ZONES } from '../data/monsters';
import { PLACE, placeZone } from '../data/places';
import type { SkillId } from '../data/skills';
import { PERSON, type PersonId } from '../data/townsfolk';
import { UNIQUE } from '../data/uniques';
import { NAMED, QUEST, QUEST_KIND, QUEST_STATE, SHOP, type QuestState } from '../data/wiki/folk';
import { COLS, FACTS, LISTS, NONE, SAY } from '../data/wiki/site';
import { GUIDES } from '../data/wiki/guides';
import { BOSSES } from '../data/wikidefs';
import { DELVE_NAME } from './dungeon';
import type { Game } from './game';
import { defOf, questView } from './quests';
import { fellFrom, haulOf, STAIR_WARDEN, xpEach } from './spoils';
import { killWorth } from './wikicost';
import { HOME, once, own, plain, sourceOf } from './wikikit';
import { landChip, landOf, type Known } from './wikiknown';
import { beastRank, knownLevel } from './wikirows';
import { givenBy, questLevel, questState } from './wikiquest';
import type { Cell, Chip, Col, Entry, ListPage, Ref, Row } from './wikitypes';

/** The lists of beasts, great ones, trades, lands and places (docs/design/wiki2.md §2.5). DOM-free; reads only. */
export function worldList(g: Game, k: Known, e: Entry): ListPage | null {
  const build = BUILD[e.key];
  const members = k.listed.filter((x) => x.cats.includes(e.id));
  if (!build || !members.length) return null;
  const { cols, rows, sort, note, chips = [] } = build(g, k, members);
  return {
    entry: e,
    crumbs: [HOME],
    picture: { kind: 'none', key: '' },
    lead: LISTS[e.key].lead,
    facts: [],
    chips,
    table: { id: e.key, cols, rows, ...(sort && { sort }), ...(note && { note }) },
  };
}

interface Built {
  cols: Col[];
  /** In the order of `sort`. */
  rows: Row[];
  sort?: string;
  chips?: Chip[];
  note?: string[];
}

const col = (key: string, title: string, more: Partial<Col> = {}): Col => ({ key, title, ...more });
const nameCell = (e: Entry): Ref => ({ id: e.id, text: e.title });
/** A land by its ZONES id; a `name` other than the zone's own (a region of the realm) has no page. */
const landCell = (k: Known, zone: number, name: string = ZONES[zone].name): Ref => (name === ZONES[zone].name ? own(k, `land.${zone}`, name) : plain(name));

/** By a column of numbers; a dash stays last either way. */
const byNumber = (i: number, down = false) => (a: Row, b: Row): number => {
  const x = a.cells[i] as number | null, y = b.cells[i] as number | null;
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  return down ? y - x : x - y;
};

function beasts(g: Game, k: Known, members: readonly Entry[]): Built {
  const onLand = new Map<string, { name: string; zone: number; n: number }>();
  const rows = members.map((e): Row => {
    const id = e.key;
    const def = MONSTER[id];
    const chip = landChip(id);
    onLand.set(chip, { name: landOf(id), zone: def.zone, n: (onLand.get(chip)?.n ?? 0) + 1 });
    const cells: Cell[] = [nameCell(e), knownLevel(g, id), landCell(k, def.zone, landOf(id)), g.p.felled?.[id]?.[0] ?? null];
    const xp = xpEach(g.p, id), worth = killWorth(g, id);
    cells.push(xp === null ? null : Math.round(xp), worth?.gold ?? null);
    return { id: e.id, cells, ...(worth?.old && { old: ['worth'] }), ...(beastRank(g, id) === 4 && { gilt: true }), tags: [chip] };
  });
  // (with one level or none to go by, the count says more)
  const byLevel = rows.filter((r) => r.cells[1] !== null).length >= 2;
  return {
    cols: [col('name', COLS.creature), col('level', COLS.level, { num: true }), col('land', COLS.land, { p: 2 }), col('felled', COLS.felled, { num: true, none: NONE.yet }), col('xpEach', COLS.xpEach, { num: true, p: 2, none: NONE.xpEach }), col('worth', COLS.worth, { num: true, p: 2, none: NONE.worth })],
    note: [SAY.xpNote, SAY.worthNote],
    rows: rows.sort(byLevel ? byNumber(1) : byNumber(3, true)),
    sort: byLevel ? 'level' : '-felled',
    // (the lands first, then the regions of the shared realm)
    chips: [...onLand].map(([id, c]) => ({ id, ...c })).sort((a, b) => Number(a.id === a.name) - Number(b.id === b.name) || a.zone - b.zone).map(({ id, name, n }) => ({ id, name, n })),
  };
}

function greats(g: Game, k: Known, members: readonly Entry[]): Built {
  const rows = members.map((e): Row => {
    const b = BOSSES.find((x) => x.key === e.key)!;
    // (no land of its own: the Stair's warden has the Stair, any other comes out of rifts)
    const land = b.land !== undefined ? landCell(k, b.land) : b.key === STAIR_WARDEN ? plain(DELVE_NAME[0].toUpperCase() + DELVE_NAME.slice(1)) : FACTS.anyRift;
    return { id: e.id, cells: [nameCell(e), land, haulOf(g.p, b.record)?.kills || null] };
  });
  return { cols: [col('name', COLS.name), col('land', COLS.where), col('felled', COLS.felled, { num: true, none: NONE.yet })], rows: rows.sort(byNumber(2, true)), sort: '-felled' };
}

function trades(g: Game, _k: Known, members: readonly Entry[]): Built {
  const rows = members.map((e): Row => ({ id: e.id, cells: [nameCell(e), g.level(e.key as SkillId)] }));
  return { cols: [col('name', COLS.name), col('level', COLS.yours, { num: true })], rows: rows.sort(byNumber(1, true)), sort: '-level' };
}

/** In the order of the lands, which no heading says: none sorts. */
function lands(_g: Game, _k: Known, members: readonly Entry[]): Built {
  const rows = members.map((e): Row => {
    const z = ZONES[Number(e.key)];
    return { id: e.id, cells: [nameCell(e), `${z.minLevel} to ${z.maxLevel}`] };
  });
  return { cols: [col('name', COLS.name), col('levels', COLS.levels)], rows };
}

function places(_g: Game, k: Known, members: readonly Entry[]): Built {
  const rows = members.map((e): Row => ({ id: e.id, cells: [nameCell(e), landCell(k, placeZone(PLACE[e.key]))] }));
  const land = (r: Row) => (r.cells[1] as Ref).text;
  return { cols: [col('name', COLS.name), col('land', COLS.land)], rows: rows.sort((a, b) => land(a).localeCompare(land(b), 'en')), sort: 'land' };
}

/** In their own order: none sorts. */
function guides(_g: Game, _k: Known, members: readonly Entry[]): Built {
  const rows = members.map((e): Row => ({ id: e.id, cells: [nameCell(e), GUIDES.find((x) => x.id === e.key)!.lead] }));
  return { cols: [col('name', COLS.name), col('about', COLS.about)], rows };
}

/** Pieces by the slot, then the sets; how often each fell is on its page. */
function named(g: Game, k: Known, members: readonly Entry[]): Built {
  const held = (e: Entry) => [...Object.values(g.p.equip), ...[...g.p.inv, ...g.p.stash].map((x) => (x && x.kind !== 'mat' ? x.item : undefined))].filter((it) => it && (e.kind === 'unique' ? it.uniqueId : it.setId) === e.key).length;
  const rows = members.map((e): Row => {
    const slot = e.kind === 'unique' ? SLOT_NAMES[BASE[UNIQUE[e.key].base].slot] : null;
    const from = once(fellFrom(g.p, e.key).flatMap((r) => { const s = sourceOf(r); return s ? [own(k, s.id, s.name)] : []; }));
    return { id: e.id, gilt: true, cells: [nameCell(e), e.kind === 'unique' ? NAMED.kindUnique : NAMED.kindPiece, slot, from.length ? from : null, held(e)] };
  });
  return { cols: [col('name', COLS.name), col('kind', COLS.kind, { p: 2 }), col('slot', COLS.slot, { p: 2, none: NAMED.manySlots }), col('from', NAMED.from, { none: NAMED.fromDash }), col('held', FACTS.held, { num: true })], rows };
}

/** The running ones first, as in the Questbook. */
function quests(g: Game, k: Known, members: readonly Entry[]): Built {
  const states = Object.keys(QUEST_STATE) as QuestState[];
  const of = new Map(members.map((e) => [e.id, questState(g, e.key)]));
  const rows = [...members].sort((a, b) => states.indexOf(of.get(a.id)!) - states.indexOf(of.get(b.id)!)).map((e): Row => {
    const by = givenBy(g, k, e.key);
    return { id: e.id, cells: [nameCell(e), questLevel(questView(g, e.key)!), QUEST_KIND[defOf(g, e.key)!.kind], by.text ? by : null, QUEST_STATE[of.get(e.id)!]], tags: [of.get(e.id)!] };
  });
  return {
    cols: [col('name', COLS.name), col('level', FACTS.level), col('kind', COLS.kind, { p: 2 }), col('from', QUEST.by, { p: 2 }), col('state', QUEST.state)],
    rows,
    chips: states.map((id) => ({ id, name: QUEST_STATE[id], n: rows.filter((r) => r.tags?.includes(id)).length })).filter((c) => c.n),
  };
}

function people(_g: Game, _k: Known, members: readonly Entry[]): Built {
  const where = (e: Entry) => (e.kind === 'shop' ? SHOP.where : PERSON[e.key as PersonId].place);
  const rows = members.map((e): Row => ({ id: e.id, cells: [nameCell(e), e.under, where(e)[0].toUpperCase() + where(e).slice(1)] }));
  return { cols: [col('name', COLS.name), col('trade', FACTS.trade), col('where', COLS.where)], rows };
}

const BUILD: Readonly<Record<string, (g: Game, k: Known, members: readonly Entry[]) => Built>> = { beasts, greats, trades, lands, places, guides, named, quests, people };
