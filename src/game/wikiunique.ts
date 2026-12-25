import { AFFIXES, BASE, SLOT_NAMES, type Item, type StatId } from '../data/items';
import { SET, UNIQUE } from '../data/uniques';
import { NAMED } from '../data/wiki/folk';
import { COLS, FACTS, linked, SLOT_IS } from '../data/wiki/site';
import type { Game } from './game';
import { powerText, setCounts } from './sets';
import { fellFrom } from './spoils';
import { catsOf, crumbs, fact, own, once, sourceOf } from './wikikit';
import { gearList, ref, type Known } from './wikiknown';
import type { Entry, Navbox, Page, Ref, Row, Section } from './wikitypes';

/**
 * The pages of named gear (docs/design/wiki2.md §4.12): only what the reader has had. A set's page names the pieces they had
 * and no other, nor how many there are. DOM-free; reads only.
 */

/** What an affix says, with its figure when a copy tells one. */
function affixWords(stat: StatId, v?: number): string {
  const said = AFFIXES.find((a) => a.stat === stat)?.name ?? stat;
  if (v !== undefined) return said.replace('{v}', String(Math.round(v * 10) / 10));
  const bare = said.replace(/\+?\{v\}%?\s*/, '').trim();
  return bare[0].toUpperCase() + bare.slice(1);
}

const holds = (g: Game, is: (it: Item) => boolean): Item[] =>
  [...Object.values(g.p.equip), ...[...g.p.inv, ...g.p.stash].map((e) => (e && e.kind !== 'mat' ? e.item : undefined))].filter((it): it is Item => !!it && is(it));

/** Whose fall brought it, as far as the record goes. */
const leftBy = (g: Game, k: Known, id: string): Ref[] => once(fellFrom(g.p, id).flatMap((key) => {
  const s = sourceOf(key);
  return s ? [own(k, s.id, s.name)] : [];
}));

const fromSection = (from: readonly Ref[]): Section =>
  from.length ? { id: 'from', title: NAMED.from, text: from.map(linked).join(', ') } : { id: 'from', title: NAMED.from, stub: NAMED.fromNone };

export function uniquePage(g: Game, k: Known, e: Entry): Page | null {
  const u = UNIQUE[e.key], b = BASE[u.base];
  const copies = holds(g, (it) => it.uniqueId === u.id).sort((a, c) => c.ilvl - a.ilvl);
  const best: Item | undefined = copies[0];
  const worn = Object.values(g.p.equip).some((it) => it?.uniqueId === u.id);
  const base = own(k, `gear.${b.id}`, b.name);
  return {
    entry: e,
    crumbs: crumbs(k, 'list.named'),
    picture: { kind: 'unique', key: u.id },
    gilt: true,
    facts: [
      ...fact(FACTS.slot, own(k, gearList(b.slot), SLOT_NAMES[b.slot])),
      ...fact(NAMED.base, base),
      ...fact(COLS.itemLevel, best?.ilvl),
      ...fact(FACTS.held, copies.length || undefined),
      ...fact(NAMED.wornNow, worn ? NAMED.yes : undefined),
    ],
    lead: NAMED.lead({ title: e.title, what: SLOT_IS[b.slot], base: base.text }),
    sections: [
      { id: 'power', title: NAMED.power, text: `${NAMED.powerAll} ${powerText(u.power, u.value)}.` },
      {
        id: 'carries',
        title: NAMED.carries,
        text: `${best ? NAMED.carriesNow : NAMED.carriesEver} ${(best ? best.affixes.map((a) => affixWords(a.stat, a.value)) : u.affixes.map((a) => affixWords(a.stat))).join(', ')}.`,
      },
      { id: 'tale', title: NAMED.tale, text: u.lore },
      fromSection(leftBy(g, k, u.id)),
    ],
    nav: navOf(k),
    see: [base].filter((r) => r.id),
    cats: catsOf(k, e),
  };
}

export function setPage(g: Game, k: Known, e: Entry): Page | null {
  const s = SET[e.key];
  const pieces = s.pieces.filter((p) => k.had.has(`${s.id}.${p.base}`));
  const worn = setCounts(g.p.equip)[s.id] ?? 0;
  const rows = pieces.map((p): Row => {
    const copies = holds(g, (it) => it.setId === s.id && it.base === p.base).sort((a, c) => c.ilvl - a.ilvl);
    const says = p.affixes.map((a) => affixWords(a.stat, copies[0]?.affixes.find((x) => x.stat === a.stat)?.value));
    return { id: p.base, cells: [own(k, `gear.${p.base}`, p.name), SLOT_NAMES[BASE[p.base].slot], says.join(', '), copies.length] };
  });
  return {
    entry: e,
    crumbs: crumbs(k, 'list.named'),
    // (a piece they had: never another's look)
    picture: pieces.length ? { kind: 'gear', key: pieces[0].base } : { kind: 'set', key: s.id },
    gilt: true,
    facts: fact(NAMED.wornNow, worn || undefined),
    lead: NAMED.setLead({ title: e.title }),
    sections: [
      ...(rows.length
        ? [{
            id: 'pieces',
            title: NAMED.pieces,
            table: { id: 'pieces', cols: [{ key: 'piece', title: COLS.piece }, { key: 'slot', title: COLS.slot, p: 2 as const }, { key: 'carries', title: NAMED.carries }, { key: 'held', title: FACTS.held, num: true }], rows },
          }]
        : []),
      {
        id: 'together',
        title: NAMED.together,
        table: {
          id: 'together',
          cols: [{ key: 'n', title: NAMED.wearing }, { key: 'does', title: NAMED.power }],
          rows: s.bonuses.map((x): Row => ({
            id: String(x.n),
            ...(worn >= x.n && { lit: true }),
            cells: [NAMED.withN(x.n), [...Object.entries(x.stats).map(([stat, v]) => affixWords(stat as StatId, v)), ...(x.power ? [powerText(x.power.id, x.power.value)] : [])].join(', ')],
          })),
        },
      },
      { id: 'tale', title: NAMED.tale, text: s.lore },
      fromSection(leftBy(g, k, s.id)),
    ],
    nav: navOf(k),
    see: [],
    cats: catsOf(k, e),
  };
}

const navOf = (k: Known): Navbox[] => {
  const of = (kind: string): Ref[] => k.listed.filter((x) => x.kind === kind).map((x) => ref(k, x.id)!);
  return [{ title: NAMED.others, rows: [{ label: '', refs: [...of('unique'), ...of('set')] }] }];
};
