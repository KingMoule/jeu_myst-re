import { BEHAVIOR_HINTS, MONSTER, ZONES } from '../data/monsters';
import { PLACE, PLACE_LORE, placeZone } from '../data/places';
import { COLS, FACTS, LEAD, LISTS, midway, NONE, TITLES, UNDER } from '../data/wiki/site';
import { HEADINGS, type SectionId } from '../data/wikidefs';
import type { Game } from './game';
import { article, openArticles, type ArticleHead } from './wiki';
import { catsOf, crumbs, inLead, nextFact, own, tradeRef } from './wikikit';
import { ref, RESOURCE, type Known } from './wikiknown';
import { knownLevel } from './wikirows';
import type { Col, Entry, Navbox, Page, Ref, Row, Section } from './wikitypes';

/**
 * The page of a land and of a place (docs/design/wiki2.md §4.6). A land holds what the player's own record has met,
 * gathered and found there, as the links of its article do: what a window only names is not on it, nor counted.
 */
export function landPage(g: Game, k: Known, e: Entry): Page | null {
  return e.kind === 'land' ? ofLand(g, k, e) : ofPlace(g, k, e);
}

// ------------------------------------------------------------------ a land

function ofLand(g: Game, k: Known, e: Entry): Page | null {
  const z = ZONES[Number(e.key)];
  const view = article(g, e.id);
  if (!view) return null;
  const heads = new Map(openArticles(g).map((h) => [h.id, h]));
  const met = view.notes.flatMap((n) => n.lines.flatMap((l) => (l.link ? [{ id: l.link, text: l.text }] : [])));
  const of = (...kinds: string[]): [ArticleHead, Ref][] =>
    met.flatMap((m): [ArticleHead, Ref][] => {
      const h = heads.get(m.id);
      return h && kinds.includes(h.kind) ? [[h, own(k, m.id, m.text)]] : [];
    });

  const sections: Section[] = [];
  const add = (id: string, title: string, cols: Col[], rows: Row[], sort?: string) => {
    if (rows.length) sections.push({ id, title, table: { id, cols, rows, ...(sort && { sort }) } });
  };

  const creatures = of('beast', 'boss').map(([h, to]): Row => {
    const beast = h.kind === 'beast' ? MONSTER[h.key] : undefined;
    return { id: h.id, cells: [to, beast ? knownLevel(g, h.key) : null, beast?.behavior ? BEHAVIOR_HINTS[beast.behavior] : '', (beast ? g.p.felled?.[h.key]?.[0] : h.have) ?? null] };
  });
  add('creatures', TITLES.creatures, [
    { key: 'name', title: COLS.creature },
    { key: 'level', title: COLS.level, num: true },
    { key: 'habit', title: COLS.habit, p: 3 },
    { key: 'felled', title: COLS.felled, num: true, none: NONE.yet },
  ], byLevel(creatures, 1), 'level');

  const grows = of('res').map(([h, to]): Row => {
    const r = RESOURCE[h.key];
    return { id: h.id, cells: [to, tradeRef(k, r.skill), r.level, ref(k, `item.${r.yields}`), h.have] };
  });
  add('grows', TITLES.grows, [
    { key: 'name', title: COLS.name },
    { key: 'trade', title: FACTS.trade },
    { key: 'level', title: COLS.level, num: true },
    { key: 'gives', title: COLS.gives, p: 2 },
    { key: 'taken', title: COLS.taken, p: 2, num: true },
  ], byLevel(grows, 2), 'level');

  add('places', TITLES.places, [{ key: 'place', title: UNDER.place() }], of('place').map(([h, to]): Row => ({ id: h.id, cells: [to] })));

  for (const s of view.steps) {
    const what = s.what as SectionId;
    const title = HEADINGS.land[what];
    if (title && view.have >= s.at) sections.push({ id: what, title, words: what });
  }

  return {
    entry: e,
    crumbs: crumbs(k, 'list.lands'),
    picture: { kind: 'land', key: e.key },
    facts: [{ label: FACTS.levels, value: `${z.minLevel} to ${z.maxLevel}` }, { label: FACTS.pages, value: view.have }, ...nextFact(view)],
    lead: LEAD.land({ title: e.title, from: z.minLevel, to: z.maxLevel }),
    desc: z.desc,
    sections,
    nav: navOf(k, 'list.lands', LISTS.lands.name, () => true),
    see: [],
    cats: catsOf(k, e),
  };
}

/** From the lowest up; a level not noted comes last, as under a sorted heading. */
const byLevel = (rows: Row[], cell: number): Row[] => {
  const at = (r: Row) => (r.cells[cell] as number | null) ?? Number.MAX_SAFE_INTEGER;
  return rows.sort((a, b) => at(a) - at(b));
};

// ------------------------------------------------------------------ a place

const zoneOfPlace = (key: string): number => placeZone(PLACE[key]);

function ofPlace(g: Game, k: Known, e: Entry): Page {
  const zone = zoneOfPlace(e.key);
  const land = own(k, `land.${zone}`, ZONES[zone].name);
  const head = openArticles(g).find((h) => h.id === e.id);
  return {
    entry: e,
    crumbs: crumbs(k, 'list.places'),
    picture: { kind: 'place', key: e.key },
    facts: [{ label: FACTS.land, value: land }, ...(head ? nextFact(head) : [])],
    lead: LEAD.place({ title: e.title, land: inLead(land) }),
    desc: PLACE_LORE[e.key],
    sections: [],
    nav: navOf(k, 'list.places', `${LISTS.places.name} of ${midway(land.text)}`, (x) => zoneOfPlace(x.key) === zone),
    see: land.id ? [land] : [],
    cats: catsOf(k, e),
  };
}

// ------------------------------------------------------------------ where to go on

/** The known ones of a list that are `like` this page, itself among them; none for one alone. */
function navOf(k: Known, list: string, title: string, like: (x: Entry) => boolean): Navbox[] {
  const refs = k.listed.filter((x) => x.cats.includes(list) && like(x)).map((x) => ({ id: x.id, text: x.title }));
  return refs.length > 1 ? [{ title, rows: [{ label: '', refs }] }] : [];
}
