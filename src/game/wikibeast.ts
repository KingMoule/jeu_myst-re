import { beastAt } from '../data/beastlore';
import { BEHAVIOR_HINTS, CAMP_KINDS, MONSTER, monsterStats, ZONES } from '../data/monsters';
import { PLACE, placeZone } from '../data/places';
import { ACTS, COLS, EMPTY, FACTS, LEAD, LISTS, midway, SAY, TITLES } from '../data/wiki/site';
import { BOSSES, HEADINGS, type SectionId } from '../data/wikidefs';
import { DELVE_NAME } from './dungeon';
import type { Game } from './game';
import { bestOf, STAIR_WARDEN, xpEach } from './spoils';
import { townWire } from './townkit';
import { levelFloor, levelsOf, openArticles, type ArticleHead } from './wiki';
import { killWorth } from './wikicost';
import { catsOf, crumbs, fact, gold, inLead, leftLine, nextFact, once, own, plain, refs } from './wikikit';
import { landChip, landOf, ref, type Known } from './wikiknown';
import { beastRank, leftBy, type Left } from './wikirows';
import type { Entry, Fact, Navbox, Page, Ref, Row, Section } from './wikitypes';

/**
 * The page of a beast and of a great one (docs/design/wiki2.md §4.1): what it has left the player, where it is, and what is
 * written of it. What falls, and how often, is the player's own record alone; level, health and blow are the game's, each
 * opened by the rank that earns it.
 */
export function beastPage(g: Game, k: Known, e: Entry): Page | null {
  const head = openArticles(g).find((h) => h.id === e.id);
  if (!head) return null;
  return e.kind === 'boss' ? greatPage(g, k, e, head) : kindPage(g, k, e, head);
}

/** How many of See also. */
const SEE = 6;

/** One of Pell's sections, once the page has come to its step. */
function words(head: ArticleHead, kind: 'beast' | 'boss', sec: SectionId): Section[] {
  const step = head.steps.find((s) => s.what === sec);
  return step && head.have >= step.at ? [{ id: sec, title: HEADINGS[kind][sec]!, words: sec }] : [];
}

/**
 * What a record has left: the line and the table, or the line that says there is nothing yet; that line is not said
 * beside a table of gear, and with nothing else to say the section is left out.
 */
function leftSection(left: Left | null, gear: readonly Row[], none: string = EMPTY.left): Section[] {
  const table = left?.table.rows.length ? left.table : undefined;
  if (!table && !left?.line && gear.length) return [];
  return [{ id: 'left', title: TITLES.left, ...(left?.line && { text: left.line }), ...(table ? { table } : !gear.length && { stub: none }) }];
}

/** Arms and armour, by base; none when none was left. */
const gearSection = (rows: Row[]): Section[] =>
  rows.length ? [{ id: 'gear', title: TITLES.arms, table: { id: 'gear', cols: [{ key: 'base', title: COLS.base }, { key: 'n', title: COLS.pieces, num: true }], rows } }] : [];

/** The first `n` goods of what it has left that have a page. */
const goodsOf = (left: Left | null, n: number): Ref[] =>
  (left?.table.rows ?? []).flatMap((r) => {
    const c = r.cells[0];
    return c && typeof c === 'object' && 'id' in c && c.id.startsWith('item.') ? [c] : [];
  }).slice(0, n);

const linkTo = (e: Entry): Ref => ({ id: e.id, text: e.title });

// ------------------------------------------------------------------ a beast

function kindPage(g: Game, k: Known, e: Entry, head: ArticleHead): Page {
  const id = e.key;
  const def = MONSTER[id];
  const rank = beastRank(g, id);
  // (a land of the shared realm's own has no page: its name alone)
  const land = landOf(id);
  const zoned = ZONES[def.zone].name === land;
  const landRef = (zoned ? ref(k, `land.${def.zone}`) : null) ?? plain(land);
  const levels = rank >= 2 ? levelsOf(def, g.chunked) : null;
  const haunts = rank >= 2 ? hauntsOf(g, id) : '';
  // (offered only where `pinHunt` has a hunting ground to mark)
  const mark = rank >= 2 && townWire(g).hunts?.[id]?.[0] ? ({ act: 'mark', arg: id, text: ACTS.mark } as const) : null;

  const left = leftBy(g, k, id, 'left');
  const elites = leftBy(g, k, `${id}*`, 'elites');
  const gear = gearOf(left, elites);

  const where: Section = rank >= 2
    ? {
        id: 'where', title: TITLES.where,
        table: {
          id: 'where',
          cols: [{ key: 'land', title: COLS.land }, { key: 'levels', title: COLS.levels }, { key: 'haunts', title: COLS.haunts, p: 2 }, { key: 'mark', title: '' }],
          rows: [{ id: `land.${def.zone}`, cells: [landRef, levels, haunts, mark ?? ''] }],
        },
      }
    : { id: 'where', title: TITLES.where, stub: SAY.notNoted(leftLine(head, beastAt(def)[2] - head.have)) };

  const sections = leftSection(left, gear);
  if (elites) sections.push({ id: 'elites', title: TITLES.elites, ...(elites.line && { text: elites.line }), ...(elites.table.rows.length && { table: elites.table }) });
  sections.push(...gearSection(gear));
  sections.push(...words(head, 'beast', 'signs'), where, ...words(head, 'beast', 'life'), ...words(head, 'beast', 'tale'), ...words(head, 'beast', 'truth'));

  // the beasts of its land the player has felled, the lowest first
  const family = k.listed.filter((x) => x.kind === 'beast' && landOf(x.key) === land).sort((a, b) => levelFloor(MONSTER[a.key], g.chunked) - levelFloor(MONSTER[b.key], g.chunked));
  const nav: Navbox[] = family.length > 1 ? [{ title: `${LISTS.beasts.name} of ${midway(land)}`, rows: [{ label: '', refs: family.map(linkTo) }] }] : [];

  const at = family.findIndex((x) => x.id === e.id);
  const near = [at - 1, at + 1, at - 2, at + 2].flatMap((i) => (family[i] ? [linkTo(family[i])] : [])).slice(0, 2);
  const place = zoned ? k.listed.find((x) => x.kind === 'place' && placeZone(PLACE[x.key]) === def.zone) : undefined;

  return {
    entry: e,
    crumbs: crumbs(k, 'list.beasts', landChip(id)),
    picture: { kind: 'beast', key: id },
    ...(rank === 4 && { gilt: true }),
    facts: [...infobox(g, id, rank, landRef, levels, haunts), ...(mark ? [{ label: '', value: mark }] : []), ...nextFact(head)],
    lead: LEAD.beast({ title: e.title, land: inLead(landRef) }),
    sections,
    nav,
    see: once(refs(landRef, ...goodsOf(left, 3), place ? linkTo(place) : null, ...near)).filter((r) => r.id).slice(0, SEE),
    cats: catsOf(k, e),
  };
}

/** The infobox down to the elites felled; `levels` null: its ground is not noted yet. */
function infobox(g: Game, id: string, rank: number, land: Ref, levels: string | null, haunts: string): Fact[] {
  const def = MONSTER[id];
  const floor = levelFloor(def, g.chunked);
  // (of a plain one of the kind at its lowest level)
  const stats = rank >= 3 ? monsterStats(floor, def) : null;
  const elites = g.p.felled?.[`${id}*`]?.[0] ?? 0;
  return [
    { label: FACTS.land, value: land },
    ...fact(FACTS.habit, def.behavior ? BEHAVIOR_HINTS[def.behavior] : ''),
    { label: FACTS.levels, value: levels },
    ...fact(FACTS.haunts, haunts),
    ...(stats
      ? [
          { label: FACTS.health, value: SAY.health(stats.hp, floor) },
          { label: FACTS.blow, value: SAY.health(Math.round(stats.dmg), floor) },
          ...fact(FACTS.best, bestOf(g.p, id)),
        ]
      : []),
    { label: FACTS.felled, value: g.p.felled?.[id]?.[0] ?? null },
    ...gainFacts(g, id),
    ...(elites > 0 ? [{ label: FACTS.elites, value: elites }] : []),
  ];
}

/** What a kill gives, by the player's own record: its XP and its worth, each once there is something to go by. */
function gainFacts(g: Game, key: string): Fact[] {
  const xp = xpEach(g.p, key), w = killWorth(g, key);
  const worth = w && SAY.worth(gold(w.gold), w.least);
  return [...(xp === null ? [] : [{ label: FACTS.xpEach, value: Math.round(xp) }]), ...(worth ? [{ label: FACTS.worth, value: w.old ? SAY.oldPrice(worth) : worth }] : [])];
}

/** The camps that muster it; with none, where the nearest hunt of it is told ('' when none is). */
function hauntsOf(g: Game, id: string): string {
  const camps = CAMP_KINDS.filter((c) => c.leader === id || c.alt?.id === id || c.members.includes(id)).map((c) => c.name);
  return camps.length ? camps.join(', ') : (townWire(g).hunts?.[id]?.[0]?.[0] ?? '');
}

/** Ordinary gear of one record, or of a kind and its elites together: one row a base, the most first. */
function gearOf(left: Left | null, elites: Left | null): Row[] {
  const rows = new Map<string, Row>();
  for (const r of [...(left?.gear ?? []), ...(elites?.gear ?? [])]) {
    const had = rows.get(r.id!);
    if (had) had.cells[1] = (had.cells[1] as number) + (r.cells[1] as number);
    else rows.set(r.id!, { ...r, cells: [...r.cells] });
  }
  return [...rows.values()].sort((a, b) => (b.cells[1] as number) - (a.cells[1] as number));
}

// ------------------------------------------------------------------ a great one

function greatPage(g: Game, k: Known, e: Entry, head: ArticleHead): Page {
  const b = BOSSES.find((x) => x.key === e.key)!;
  const landRef = b.land === undefined ? null : own(k, `land.${b.land}`, ZONES[b.land].name);
  const stair = b.record === STAIR_WARDEN;
  const left = leftBy(g, k, b.record, 'left');
  const gear = gearOf(left, null);
  // (the old boar always leaves a first taker something: a kill of him with nothing is the credit of an older character, spoils.ts `adoptGoods`)
  const none = b.record === 'gw_den' ? EMPTY.leftBefore : EMPTY.left;
  const greats = k.listed.filter((x) => x.kind === 'boss');
  return {
    entry: e,
    crumbs: crumbs(k, 'list.greats'),
    picture: { kind: 'boss', key: e.key },
    facts: [
      { label: FACTS.land, value: landRef ?? (stair ? DELVE_NAME : FACTS.anyRift) },
      { label: FACTS.felled, value: g.p.felled?.[b.record]?.[0] ?? null },
      ...gainFacts(g, b.record),
      ...nextFact(head),
    ],
    lead: LEAD.great({ title: e.title, land: landRef ? inLead(landRef) : stair ? DELVE_NAME : undefined, rift: !landRef && !stair }),
    sections: [...words(head, 'boss', 'signs'), ...leftSection(left, gear, none), ...gearSection(gear), ...words(head, 'boss', 'life'), ...words(head, 'boss', 'tale'), ...words(head, 'boss', 'truth')],
    nav: greats.length > 1 ? [{ title: LISTS.greats.name, rows: [{ label: '', refs: greats.map(linkTo) }] }] : [],
    see: refs(landRef, ...goodsOf(left, 5)).filter((r) => r.id).slice(0, SEE),
    cats: catsOf(k, e),
  };
}
