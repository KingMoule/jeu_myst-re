import { LORE_BY_KIND } from '../data/lore';
import { ZONES } from '../data/monsters';
import { SKILL_BY_ID } from '../data/skills';
import { COLS, FACTS, LEAD, linked, LISTS, NOTES, RES_DO, STUB, TITLES } from '../data/wiki/site';
import { HEADINGS } from '../data/wikidefs';
import type { Game } from './game';
import { loreAt, loreCount, loreProgress, perkLine } from './lore';
import { openArticles } from './wiki';
import { usesOf } from './wikigood';
import { catsOf, crumbs, nextFact, once, perMinute, priceOf, refs, SAY, secs, tradeRef, wayTo, workSecs, xpText } from './wikikit';
import { AIM_ROWS, CATCH_AHEAD, ref, RESOURCE, type Known, type Resource } from './wikiknown';
import { dashNote, FOUND_COLS, leftBy } from './wikirows';
import type { Cell, Entry, Navbox, Page, Ref, Row, Section } from './wikitypes';

/** The page of a resource (docs/design/wiki2.md §4.2): what it gives, what it can be worked for, what the hands know of it. */
export function resPage(g: Game, k: Known, e: Entry): Page | null {
  const r = RESOURCE[e.key];
  const head = openArticles(g).find((h) => h.id === e.id);
  const good = ref(k, `item.${r.yields}`);
  const trade = tradeRef(k, r.skill);
  // (Pell's, each once its step is reached)
  const words = (what: 'signs' | 'life' | 'tale' | 'truth'): Section[] =>
    head?.steps.some((s) => s.what === what && head.have >= s.at) ? [{ id: what, title: HEADINGS.res[what]!, words: what }] : [];

  const nav = navOf(k, r);
  return {
    entry: e,
    crumbs: crumbs(k, r.list),
    picture: { kind: 'res', key: r.key },
    facts: [
      { label: FACTS.trade, value: trade },
      { label: FACTS.level, value: r.level },
      ...(good ? [{ label: FACTS.gives, value: good }] : []),
      { label: FACTS.xp, value: xpText(g, r.skill, r.level, r.xp) },
      // (a land without a page of its own yet is named all the same)
      ...(r.zone === undefined ? [] : [{ label: FACTS.land, value: ref(k, `land.${r.zone}`) ?? ZONES[r.zone].name }]),
      { label: FACTS.taken, value: head?.have ?? 0 },
      // (a crop grows where it is sown: there is no way to show)
      ...(r.word === 'crop' ? [] : [{ label: '', value: wayTo({ node: r.key }) }]),
      ...(head ? nextFact(head) : []),
    ],
    lead: LEAD.res({ title: e.title, word: r.word, trade: linked(trade), level: r.level, gives: good && good.text !== e.title ? linked(good) : undefined }),
    ...(e.door !== 'yours' && { stub: STUB.res({ do: RES_DO[r.word], trade: SKILL_BY_ID[r.skill].name, level: r.level, have: g.level(r.skill) }) }),
    sections: [...givesSection(g, k, r), ...aimsSection(g, k, r), ...words('signs'), ...handsSection(g, r), ...words('life'), ...words('tale'), ...words('truth')],
    nav,
    see: seeOf(g, k, e, r, nav),
    cats: catsOf(k, e),
  };
}

/** The plain good first, whose pieces the record does not count, then what else has turned up. */
function givesSection(g: Game, k: Known, r: Resource): Section[] {
  const good = ref(k, `item.${r.yields}`);
  const first: Row[] = good ? [{ id: r.yields, cells: [good, SAY.everyTime, null, null, priceOf(g, r.yields)] }] : [];
  const rows = [...first, ...(leftBy(g, k, r.key, 'gives')?.table.rows ?? [])];
  return rows.length ? [{ id: 'gives', title: TITLES.gives, table: { id: 'gives', cols: FOUND_COLS, rows, first: 10, ...dashNote(rows) } }] : [];
}

/** The catches to choose from at a node, as far ahead as its chips tell, and any it has already given. */
function aimsSection(g: Game, k: Known, r: Resource): Section[] {
  const reach = g.level(r.skill) + CATCH_AHEAD;
  const row = (id: string, level: number, xp: number, gear: Cell, what?: { level: number; time: number }): Row[] => {
    const to = ref(k, `item.${id}`);
    if (!to) return [];
    const sec = workSecs(g, r, what);
    return [{ id, cells: [to, level, perMinute(g, r.skill, level, xp, sec), xp, sec === null ? null : secs(sec), gear] }];
  };
  const caught = AIM_ROWS.filter((a) => a.node === r.key && (a.level <= reach || !!g.p.spoils?.[r.key]?.[a.id]))
    .sort((a, b) => a.level - b.level)
    .flatMap((a) => {
      const gear = a.gear ? ref(k, `item.${a.gear}`) : '';
      return gear === null ? [] : row(a.id, a.level, a.xp, gear, a);
    });
  // (a table of the plain good alone would tell that there is more)
  if (!caught.length) return [];
  const rows = [...row(r.yields, r.level, r.xp, ''), ...caught];
  const num = (key: string, title: string, p?: 3) => ({ key, title, num: true, ...(p && { p }) });
  const cols = [{ key: 'good', title: COLS.good }, num('level', COLS.level), num('rate', SAY.perMinute), num('xp', COLS.xp, 3), num('time', SAY.time, 3), { key: 'gear', title: SAY.gear, p: 2 as const }];
  const note = rows.some((x) => x.cells.includes(null)) ? `${SAY.rateNote} ${NOTES.dash}` : SAY.rateNote;
  return [{ id: 'aims', title: SAY.aims, table: { id: 'aims', cols, rows, sort: 'level', note } }];
}

/** The perks earned at this kind, and the next one. A crag and a clay keep no lore. */
function handsSection(g: Game, r: Resource): Section[] {
  const l = LORE_BY_KIND[r.key];
  if (!l) return [];
  const at = loreAt(l);
  const { rank } = loreProgress(loreCount(g.p, r.key), at);
  const rows: Row[] = [];
  for (let n = 1; n <= rank; n++) rows.push({ id: String(n), cells: [at[n], perkLine(l, n)] });
  if (rank + 1 < at.length) rows.push({ id: String(rank + 1), cells: [at[rank + 1], SAY.next(perkLine(l, rank + 1))] });
  return [{ id: 'hands', title: TITLES.hands, table: { id: 'hands', cols: [{ key: 'at', title: COLS.harvests, num: true }, { key: 'what', title: COLS.does }], rows } }];
}

/** The resources of the same list, by level. */
function navOf(k: Known, r: Resource): Navbox[] {
  const like = k.listed.filter((x) => x.cats.includes(r.list)).sort((a, b) => RESOURCE[a.key].level - RESOURCE[b.key].level);
  return like.length > 1 ? [{ title: LISTS[r.list.slice('list.'.length)].name, rows: [{ label: '', refs: like.map((x) => ({ id: x.id, text: x.title })) }] }] : [];
}

/** How many of the things its good is made into are under See also. */
const MADE_OF = 4;
/** The trade, the first things made of the plain good, the land. */
function seeOf(g: Game, k: Known, e: Entry, r: Resource, nav: readonly Navbox[]): Ref[] {
  const there = new Set([e.id, ...nav.flatMap((n) => n.rows.flatMap((x) => x.refs.map((y) => y.id)))]);
  const made = usesOf(g, k, r.yields)
    .sort((a, b) => a.level - b.level)
    .flatMap((u) => (u.out.id ? [{ id: u.out.id, text: k.entries.get(u.out.id)!.title }] : []));
  return refs(tradeRef(k, r.skill), ...once(made).slice(0, MADE_OF), r.zone === undefined ? null : ref(k, `land.${r.zone}`)).filter((x) => x.id && !there.has(x.id));
}
