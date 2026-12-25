import { BASE, SLOT_NAMES, SLOTS } from '../data/items';
import type { Recipe } from '../data/recipes';
import { SKILL_BY_ID } from '../data/skills';
import { bold, COLS, FACTS, HOW_QUALITY, isAre, LEAD, LISTS, NOTES, SAY, SLOT_IS, STUB, TITLES } from '../data/wiki/site';
import { patternPiece } from './bookgear';
import type { Game } from './game';
import { recipeLabel } from './recipebook';
import { talismanOf } from './talismanry';
import { catsOf, crumbs, fact, inLead, needs, once, refs, secs, stationRef, tradeRef } from './wikikit';
import { gearList, ref, visibleRows, type Known } from './wikiknown';
import { figures, mainFigure, sureStat } from './wikirows';
import type { Entry, Navbox, Page, Ref, Section } from './wikitypes';

/**
 * The page of a gear base (docs/design/wiki2.md §4.4): one for a base, not for a tier. A row is a recipe in sight that makes
 * it; talismans and patterns stand apart as the named patterns. A piece's figures are a Common one's.
 */
export function gearPage(g: Game, k: Known, e: Entry): Page | null {
  const b = BASE[e.key];
  const list = gearList(b.slot);
  const recipes = visibleRows(g).filter((r) => r.outGear?.base === b.id).sort((a, c) => a.level - c.level);
  // (a tannage carries a grain too, and is still the base's plain row)
  const isNamed = (r: Recipe) => !!(talismanOf(r.id) || patternPiece(r.id));
  const tiers = recipes.filter((r) => !isNamed(r));
  const named = recipes.filter(isNamed);
  const first: Recipe | undefined = recipes[0];

  const sections: Section[] = [];
  if (tiers.length) sections.push(pieces(g, b.id, 'metal', b.wood ? TITLES.byWood : b.leather ? TITLES.byLeather : TITLES.byMetal, tiers));
  if (named.length) sections.push(pieces(g, b.id, 'named', TITLES.named, named, true));
  sections.push({ id: 'quality', title: TITLES.quality, text: HOW_QUALITY.join('\n') });

  const chip = e.cats.includes(`${list}#${b.slot}`) ? b.slot : undefined;
  const stations = once(recipes.map((r) => stationRef(k, r.station)));
  const nav = navOf(k, list);
  const held = Object.values(g.p.equip).some((it) => it?.base === b.id) || [...g.p.inv, ...g.p.stash].some((x) => !!x && x.kind !== 'mat' && x.item.base === b.id);
  const stub = e.door === 'yours' || held ? undefined : first
    ? STUB.gear({ station: `the ${stationRef(k, first.station).text}`, trade: SKILL_BY_ID[first.skill].name, level: first.level, have: g.level(first.skill) })
    : SAY.notHad;
  return {
    entry: e,
    crumbs: crumbs(k, list),
    picture: { kind: 'gear', key: b.id },
    facts: [
      ...fact(FACTS.slot, ref(k, list, { chip, text: SLOT_NAMES[b.slot] }) ?? undefined),
      ...fact(FACTS.reach, b.range ? `${b.range} tiles` : undefined),
      ...fact(FACTS.speed, b.speed ? secs(b.speed) : undefined),
      ...fact(FACTS.madeAt, stations.length > 1 ? stations : stations[0]),
    ],
    lead: first
      ? LEAD.gear({ title: e.title, what: SLOT_IS[b.slot], station: `the ${inLead(stationRef(k, first.station))}`, trade: SKILL_BY_ID[first.skill].name, level: first.level })
      : `${bold(e.title)} ${isAre(e.title)} ${SLOT_IS[b.slot]}.`,
    ...(stub && { stub }),
    sections,
    nav,
    see: seeOf(k, recipes, tiers[0], nav),
    cats: catsOf(k, e),
  };
}

const MAIN = { dmg: COLS.damage, armor: COLS.armour, hp: COLS.health } as const;

/** One table of pieces; `does`: with what each always carries. */
function pieces(g: Game, base: string, id: string, title: string, recipes: readonly Recipe[], does = false): Section {
  const main = mainFigure(base);
  return {
    id, title,
    table: {
      id,
      cols: [
        { key: 'piece', title: COLS.piece },
        { key: 'level', title: COLS.level, num: true },
        { key: 'takes', title: COLS.takes, p: 2 },
        { key: 'ilvl', title: COLS.itemLevel, num: true, p: 3 },
        { key: main, title: MAIN[main], num: true },
        ...(does ? [{ key: 'does', title: COLS.does, p: 2 as const }] : []),
      ],
      rows: recipes.map((r) => {
        const f = figures(g, r);
        return { id: r.id, cells: [recipeLabel(r), r.level, needs(g, r.inputs), f.ilvl, f[main], ...(does ? [sureStat(r)] : [])] };
      }),
      sort: 'level',
      note: NOTES.common,
    },
  };
}

/** The bases of the same list, by slot and name; none for a base alone in it. */
function navOf(k: Known, list: string): Navbox[] {
  const like = k.listed
    .filter((x) => x.kind === 'gear' && gearList(BASE[x.key].slot) === list)
    .sort((a, b) => SLOTS.indexOf(BASE[a.key].slot) - SLOTS.indexOf(BASE[b.key].slot) || a.title.localeCompare(b.title));
  const title = LISTS[list.slice('list.'.length)].name;
  return like.length > 1 ? [{ title, rows: [{ label: '', refs: like.map((x) => ({ id: x.id, text: x.title })) }] }] : [];
}

/** How many of See also. */
const SEE = 6;
/** The trades that make it, what the first plain piece takes first, and the bench. */
function seeOf(k: Known, recipes: readonly Recipe[], plainest: Recipe | undefined, nav: readonly Navbox[]): Ref[] {
  const there = new Set(nav.flatMap((n) => n.rows.flatMap((r) => r.refs.map((x) => x.id))));
  const all = refs(
    ...recipes.map((r) => tradeRef(k, r.skill)),
    plainest ? ref(k, `item.${plainest.inputs[0].id}`) : null,
    ...recipes.slice(0, 1).map((r) => stationRef(k, r.station)),
  );
  return once(all).filter((r) => r.id && !there.has(r.id)).slice(0, SEE);
}
