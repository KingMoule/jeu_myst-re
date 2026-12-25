import { COLLECTOR_NAME, COLLECTOR_SHARE } from '../data/lore';
import { MAT } from '../data/items';
import { BELT_DRAUGHTS, BELT_MEALS, MARKS, PERSON, POT_TAKES, TOWNSFOLK, type PersonId, type SeatId } from '../data/townsfolk';
import { isWayside } from '../data/waysiders';
import { ASKED, PERSON_WORDS as P, QUEST, QUEST_STATE, SHOP } from '../data/wiki/folk';
import { COLS, FACTS, linked, NONE, NOTES } from '../data/wiki/site';
import { PATRON_BY_ID, REP_TIERS, repOf, repTier } from './contracts';
import type { Game } from './game';
import { defOf } from './quests';
import { catsOf, crumbs, fact, own, priceOf, refs, stationRef, stockOf } from './wikikit';
import { ref, type Known } from './wikiknown';
import { questState } from './wikiquest';
import type { StationId } from '../data/recipes';
import type { Entry, Navbox, Page, Ref, Row, Section } from './wikitypes';

/**
 * The pages of those the reader has met and of the counter in town (docs/design/wiki2.md §4.9, 4.10). A good is named only
 * when it has a page of its own. DOM-free; reads only.
 */

/** The benches a person may work at, of the stations that have a page. */
const BENCHES: readonly string[] = ['forge', 'hearth', 'workbench', 'alembic', 'lodge', 'tannery', 'yard', 'kiln'];

export function personPage(g: Game, k: Known, e: Entry): Page | null {
  const id = e.key as PersonId;
  const p = PERSON[id];
  const patron = isWayside(id) ? undefined : TOWNSFOLK[id as SeatId].patron;
  const sections: Section[] = [{ id: 'ask', title: P.ask, text: `**${P.question(p.question)}**\n${ASKED[id]}` }];
  const known = (ids: readonly string[]): Ref[] => refs(...ids.map((m) => ref(k, `item.${m}`)));
  if (id === 'apothecary') {
    const goods = known([...BELT_DRAUGHTS, ...BELT_MEALS]);
    if (goods.length) sections.push({ id: 'fetches', title: P.fetches, table: goodsTable(g, 'fetches', goods) });
  }
  if (id === 'innkeeper') {
    const goods = known(POT_TAKES);
    if (goods.length) sections.push({ id: 'takes', title: P.takes, text: P.takesLine, table: goodsTable(g, 'takes', goods) });
  }
  const mark = Object.values(MARKS).find((m) => m.seat === id);
  const good = mark && ref(k, `item.${mark.mat}`);
  if (mark && good) sections.push({ id: 'mends', title: P.mends, text: P.mendsLine(mark.label.replace("'", '’'), linked(good)) });
  const quests = k.listed.filter((x) => x.kind === 'quest' && x.door === 'yours').filter((x) => {
    const { giver } = defOf(g, x.key)!;
    return 'person' in giver && giver.person === id;
  });
  if (quests.length) {
    sections.push({
      id: 'quests',
      title: P.quests,
      table: { id: 'quests', cols: [{ key: 'name', title: COLS.name }, { key: 'state', title: QUEST.state }], rows: quests.map((x) => ({ id: x.id, cells: [ref(k, x.id), QUEST_STATE[questState(g, x.key)]] })) },
    });
  }
  const bench = p.station && BENCHES.includes(p.station) ? stationRef(k, p.station as StationId) : undefined;
  return {
    entry: e,
    crumbs: crumbs(k, 'list.people'),
    picture: { kind: 'person', key: id },
    facts: [
      ...fact(FACTS.trade, e.under),
      ...fact(FACTS.where, p.place[0].toUpperCase() + p.place.slice(1)),
      ...fact('', p.dusk && P.dusk(p.dusk)),
      ...fact(P.station, bench),
      ...fact(P.standing, patron && `${REP_TIERS[repTier(repOf(g.s, patron))].name}, with ${PATRON_BY_ID[patron].name}`),
    ],
    lead: P.lead({ title: e.title, trade: p.trade, place: p.place, many: !isWayside(id) && TOWNSFOLK[id as SeatId].bodies.length > 1, wayside: isWayside(id) }),
    sections,
    nav: peopleNav(k),
    see: refs(ref(k, 'list.quests')),
    cats: catsOf(k, e),
  };
}

const goodsTable = (g: Game, id: string, goods: readonly Ref[]) => ({
  id,
  cols: [
    { key: 'thing', title: COLS.thing },
    { key: 'heals', title: COLS.heals, num: true },
    { key: 'hold', title: SHOP.hold, num: true },
    { key: 'price', title: COLS.price, num: true, none: NONE.price },
  ],
  rows: goods.map((r): Row => {
    const m = r.id.slice('item.'.length);
    return { id: m, cells: [r, MAT[m].heal ?? '', stockOf(g, m), priceOf(g, m)] };
  }),
  note: NOTES.dash(COLS.price, NONE.price),
});

const peopleNav = (k: Known): Navbox[] => [{ title: P.others, rows: [{ label: '', refs: refs(...k.listed.filter((x) => x.kind === 'person' || x.kind === 'shop').map((x) => ref(k, x.id))) }] }];

/** The counter in town: what it sells, what it pays for what the reader holds, what else is done there. */
export function shopPage(g: Game, k: Known, e: Entry): Page | null {
  const stock = g.vendorStock();
  const held = Object.keys(MAT)
    .filter((m) => k.entries.has(`item.${m}`) && stockOf(g, m) > 0)
    .sort((a, b) => g.matVendorPrice(b) * stockOf(g, b) - g.matVendorPrice(a) * stockOf(g, a));
  return {
    entry: e,
    crumbs: crumbs(k, 'list.people'),
    picture: { kind: 'shop', key: e.key },
    facts: [
      ...fact(FACTS.where, SHOP.where),
      ...fact(SHOP.sellsFact, stock.length),
      ...fact(SHOP.buysFact, SHOP.buys),
    ],
    lead: SHOP.lead,
    sections: [
      {
        id: 'sells',
        title: SHOP.sells,
        table: {
          id: 'sells',
          cols: [
            { key: 'thing', title: COLS.thing },
            { key: 'price', title: COLS.price, num: true },
            { key: 'post', title: SHOP.post, num: true, p: 2, none: NONE.price },
            { key: 'hold', title: SHOP.hold, num: true },
          ],
          rows: stock.map((s): Row => ({ id: s.id, cells: [own(k, `item.${s.id}`, MAT[s.id].name), s.price, priceOf(g, s.id), stockOf(g, s.id)] })),
          sort: 'price',
          note: SHOP.sellsNote,
        },
      },
      {
        id: 'pays',
        title: SHOP.pays,
        ...(!held.length
          ? { stub: SHOP.paysNone }
          : {
              text: SHOP.paysLine,
              table: {
                id: 'pays',
                cols: [
                  { key: 'thing', title: COLS.thing },
                  { key: 'hold', title: SHOP.hold, num: true },
                  { key: 'pays', title: SHOP.counter, num: true },
                  { key: 'post', title: SHOP.post, num: true, none: NONE.price },
                ],
                rows: held.map((m): Row => ({ id: m, cells: [ref(k, `item.${m}`), stockOf(g, m), g.matVendorPrice(m), priceOf(g, m)] })),
                first: 15,
              },
            }),
      },
      { id: 'gear', title: SHOP.mends, text: SHOP.mendsLine },
      { id: 'oddments', title: SHOP.oddments, text: SHOP.oddmentsLine(COLLECTOR_NAME, Math.round(COLLECTOR_SHARE * 100)) },
    ],
    nav: peopleNav(k),
    see: refs(ref(k, 'guide.trading'), ref(k, 'guide.mending')),
    cats: catsOf(k, e),
  };
}
