import { BOSSES } from '../data/wikidefs';
import { ZONES } from '../data/monsters';
import { PLACE, placeZone } from '../data/places';
import { PLAYER_RECIPES } from '../data/recipes';
import type { SkillId } from '../data/skills';
import { NAV_ROWS } from '../data/wiki/folk';
import { LISTS } from '../data/wiki/site';
import type { Game } from './game';
import { MADE, recipeState, USED } from './recipebook';
import { outRef, tradeRef } from './wikikit';
import { landOf, RESOURCE, RESOURCES, WARE_ROWS, type Known } from './wikiknown';
import type { Entry, Navbox, Page, Ref } from './wikitypes';

/**
 * The second box at the foot of a page (docs/design/wiki2.md §2.6). The first holds the page's own family; this one what else
 * is of its land, or what else its trade gathers and makes. Known pages only. DOM-free; reads only.
 */
export function secondNav(g: Game, k: Known, p: Page): Navbox | null {
  const box = boxOf(g, k, p.entry);
  if (!box) return null;
  // (what the first box has already is not said twice)
  const said = new Set([p.entry.id, ...p.nav.flatMap((n) => n.rows.flatMap((r) => r.refs.map((x) => x.id)))]);
  const rows = box.rows.filter((r) => r.refs.some((x) => !said.has(x.id)));
  return rows.length ? { title: box.title, rows } : null;
}

function boxOf(g: Game, k: Known, e: Entry): Navbox | null {
  if (e.door === 'named') return null;
  switch (e.kind) {
    case 'land': return landBox(k, ZONES[Number(e.key)].name);
    case 'beast': return landBox(k, landOf(e.key));
    case 'place': return landBox(k, ZONES[placeZone(PLACE[e.key])].name);
    case 'boss': return landBox(k, greatLand(e.key));
    case 'res': {
      const r = RESOURCE[e.key];
      return r.zone === undefined ? tradeBox(g, k, r.skill) : landBox(k, ZONES[r.zone].name);
    }
    case 'skill': return tradeBox(g, k, e.key as SkillId);
    case 'gear': return tradeBox(g, k, PLAYER_RECIPES.find((r) => r.outGear?.base === e.key)?.skill);
    case 'item': return tradeBox(g, k, tradeOf(g, e.key));
    case 'guide': return familyBox(k, 'guide', LISTS.guides.name);
    default: return null;
  }
}

/** The land a great one keeps to, by name; none for one met in more than one. */
function greatLand(key: string): string | undefined {
  const land = BOSSES.find((b) => b.key === key)?.land;
  return land === undefined ? undefined : ZONES[land]?.name;
}

/** The trade a good is of: the one that makes it, else the one that gathers it, else the first that takes it. */
function tradeOf(g: Game, id: string): SkillId | undefined {
  const inSight = (r: Parameters<typeof recipeState>[1]) => recipeState(g, r) !== 'hidden';
  return MADE.get(id)?.find(inSight)?.skill
    ?? (WARE_ROWS.some((w) => w.id === id) ? 'kilncraft' : undefined)
    ?? RESOURCES.find((r) => r.yields === id)?.skill
    ?? USED.get(id)?.find(inSight)?.skill;
}

const linkTo = (x: Entry): Ref => ({ id: x.id, text: x.title });

/** All of one kind in a row. */
function familyBox(k: Known, kind: Entry['kind'], title: string): Navbox {
  return { title, rows: [{ label: '', refs: k.listed.filter((x) => x.kind === kind).map(linkTo) }] };
}

/** What the reader knows of a land, a region of the realm by its own name: its creatures, what grows and lies there, its places. */
function landBox(k: Known, name: string | undefined): Navbox | null {
  if (!name) return null;
  const row = (label: string, kind: Entry['kind'], land: (key: string) => string | undefined) =>
    ({ label, refs: k.listed.filter((x) => x.kind === kind && land(x.key) === name).map(linkTo) });
  return {
    title: name,
    rows: [
      row(LISTS.beasts.name, 'beast', landOf),
      row(LISTS.greats.name, 'boss', greatLand),
      row(NAV_ROWS.work, 'res', (key) => ZONES[RESOURCE[key].zone ?? -1]?.name),
      row(LISTS.places.name, 'place', (key) => ZONES[placeZone(PLACE[key])].name),
    ].filter((r) => r.refs.length),
  };
}

/** What a trade works in the wild and what it makes, as far as the reader sees it. */
function tradeBox(g: Game, k: Known, skill: SkillId | undefined): Navbox | null {
  if (!skill) return null;
  const listed = new Map(k.listed.map((x) => [x.id, x]));
  const pages = (ids: Iterable<string | undefined>): Ref[] => [...new Set(ids)].flatMap((id) => (id && listed.has(id) ? [linkTo(listed.get(id)!)] : []));
  const made = PLAYER_RECIPES.filter((r) => r.skill === skill && recipeState(g, r) !== 'hidden').sort((a, b) => a.level - b.level);
  const ids = made.map((r) => outRef(k, r)?.id);
  const rows = [
    { label: NAV_ROWS.work, refs: pages(RESOURCES.filter((r) => r.skill === skill).map((r) => `res.${r.key}`)) },
    { label: NAV_ROWS.goods, refs: pages([...ids.filter((id) => id?.startsWith('item.')), ...(skill === 'kilncraft' ? WARE_ROWS.map((w) => `item.${w.id}`) : [])]) },
    { label: NAV_ROWS.gear, refs: pages(ids.filter((id) => id?.startsWith('gear.'))) },
  ].filter((r) => r.refs.length);
  return { title: tradeRef(k, skill).text, rows };
}
