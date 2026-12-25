import { NODE_AIMS } from '../data/aims';
import { CROP } from '../data/crops';
import { BASE, BASES, BUFF_LABELS, MAT, NODE_DEF, NODE_DEFS, SLOT_NAMES, type InvEntry, type Item, type Slot } from '../data/items';
import { CLAYS, WARES } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { ALL_LORES, LORE_BY_KIND, type FieldLoreDef } from '../data/lore';
import { MARKET_GROUPS } from '../data/marketgroups';
import { MONSTER, ZONES } from '../data/monsters';
import { PLACE, placeZone } from '../data/places';
import { REALM2_REGIONS } from '../data/realm2';
import { PLAYER_RECIPES, type Recipe, type StationId } from '../data/recipes';
import { SKILL_BY_ID, SKILLS, type SkillId } from '../data/skills';
import { PERSON, type PersonId } from '../data/townsfolk';
import { TRAP_TIERS } from '../data/trapping';
import { SET, UNIQUE } from '../data/uniques';
import { QUEST_KIND, SHOP } from '../data/wiki/folk';
import { GUIDES } from '../data/wiki/guides';
import { EVERYDAY, LISTS, UNDER, type ResWord } from '../data/wiki/site';
import { BOSSES, isRare } from '../data/wikidefs';
import { shutHere } from './bookfolk';
import type { Game } from './game';
import { GOALS, goalOpen, goalText } from './goals';
import { AHEAD, hasRiddle, recipeLabel, recipeState } from './recipebook';
import { isNotice } from './notices';
import { activeRuns, defOf, offer } from './quests';
import { openArticles } from './wiki';
import type { Alias, Door, Entry, PageKind, Ref } from './wikitypes';

/**
 * What a player may look up in the Marchbook (docs/design/wiki2.md §3): the doors, and nothing else, decide it. Lists,
 * search, navboxes, links, cards and counts read `known`; a page's builder writes a name of the game's tables only through
 * `ref`. DOM-free; reads only. (It carries the site's words: only the lazy Marchbook chunk imports it.)
 */

/** What the reader may see. */
export interface Known {
  /** Every page, those behind the door `named` and the lists too. */
  entries: ReadonlyMap<string, Entry>;
  /** The things without those: what is listed, counted and offered. In reading order. */
  listed: readonly Entry[];
  /** The lists with a page in them, in the order of the navigation column. */
  lists: readonly Entry[];
  /** The pieces of sets the reader has had: `<set>.<base>`. A set's page names no other. */
  had: ReadonlySet<string>;
}

// ------------------------------------------------------------------ the tables

/** A resource by the game's tables: a node, a crop, a warren, a crag or a clay bank. */
export interface Resource {
  key: string;
  name: string;
  word: ResWord;
  skill: SkillId;
  level: number;
  /** Its plain good. */
  yields: string;
  /** For one harvest of it. */
  xp: number;
  /** Seconds one harvest takes before level and gear; none for what grows or fills by itself. */
  time?: number;
  /** The ZONES id it stands in; none for a crop and a clay. */
  zone?: number;
  /** The list it stands in: `list.res.<..>`. */
  list: string;
}

const WORD: Partial<Record<SkillId, ResWord>> = { logging: 'tree', mining: 'vein', fishing: 'water', herbalism: 'herb', cultivation: 'crop', trapping: 'warren', stonewright: 'crag' };

function resource(key: string): Resource {
  const of = (skill: SkillId) => ({ key, skill, word: WORD[skill]!, list: `list.res.${skill === 'stonewright' ? 'stone' : skill}` });
  if (Object.hasOwn(CLAYS, key)) {
    const c = CLAYS[key as keyof typeof CLAYS];
    return { key, name: MAT[key].name, word: 'clay', skill: 'kilncraft', level: c.level, yields: key, xp: c.xp, time: c.time, list: 'list.res.stone' };
  }
  if (Object.hasOwn(NODE_DEF, key)) {
    const d = NODE_DEF[key];
    return { ...of(d.skill), name: d.name, level: d.level, yields: d.yields, xp: d.xp, time: d.time, zone: d.tier };
  }
  const t = TRAP_TIERS.find((x) => `warren_${x.critter}` === key);
  if (t) return { ...of('trapping'), name: t.name, level: t.level, yields: t.good, xp: t.xp, zone: t.zone };
  const c = CROP[key];
  return { ...of('cultivation'), name: (LORE_BY_KIND[key] as FieldLoreDef).label, level: c.level, yields: key, xp: c.xp };
}

const TRADES = SKILLS.map((s) => s.id);
/** Every resource there is, by trade and level. */
export const RESOURCES: readonly Resource[] = [...ALL_LORES.map((l) => l.node), ...NODE_DEFS.filter((d) => d.skill === 'stonewright').map((d) => d.id), ...Object.keys(CLAYS)]
  .map(resource)
  .sort((a, b) => TRADES.indexOf(a.skill) - TRADES.indexOf(b.skill) || a.level - b.level);
export const RESOURCE: Readonly<Record<string, Resource>> = Object.fromEntries(RESOURCES.map((r) => [r.key, r]));
/** What the Kiln fires and what can be worked for at a node, while that is open. */
export const WARE_ROWS = KILN_OPEN ? WARES : [];
export const AIM_ROWS = KILN_OPEN ? NODE_AIMS : [];

/** A good's group at the Trading Post. */
export const GROUP_OF: ReadonlyMap<string, string> = new Map(MARKET_GROUPS.flatMap(([title, ids]) => ids.map((id) => [id, title] as const)));
/** In the order they are read. */
const GOODS: readonly string[] = [...GROUP_OF.keys()];

/** What is eaten; and what is drunk or lit for a while. */
export const isFood = (id: string): boolean => !!MAT[id].heal && GROUP_OF.get(id) !== 'Healing draughts';
export const isDraught = (id: string): boolean => !isFood(id) && !!(MAT[id].heal || MAT[id].buff);

/** The list of a gear slot, without its chip; armour and jewels have a chip for each slot (`#<slot>`). */
export const gearList = (slot: Slot): string =>
  `list.gear.${slot === 'weapon' || slot === 'offhand' ? slot : slot === 'ring' || slot === 'amulet' ? 'jewel' : 'armour'}`;
export const stationList = (station: StationId): string => `list.making.${station}`;

/** Every list, in the order of the navigation column. */
export const LIST_ORDER: readonly string[] = [
  ...['beasts', 'greats', 'food', 'draughts', 'materials', 'finds', 'goods', 'gear.weapon', 'gear.offhand', 'gear.armour', 'gear.jewel', 'named', 'trades'],
  'ready',
  ...['forge', 'hearth', 'workbench', 'alembic', 'lodge', 'tannery', 'yard', 'kiln'].map((s) => `making.${s}`),
  ...['lands', 'places', 'res.logging', 'res.mining', 'res.fishing', 'res.herbalism', 'res.cultivation', 'res.trapping', 'res.stone'],
  ...['quests', 'people'],
  'guides',
].map((id) => `list.${id}`);

/** The levels ahead a catch is told of: as far as the chips at a node go (ui.ts CHIP_AHEAD). */
export const CATCH_AHEAD = 13;
/** What the croft's garden, coop and hives give: every player may have them from the first day. */
export const CROFT_GOODS: readonly string[] = ['croft_egg', 'hen_feather', 'honeycomb', 'beeswax'];

/** A good's name in a sentence, in the singular or the plural. */
const NAMED = GOODS.filter((id) => !isRare(id)).map((id) => [id, new RegExp(`\\b${MAT[id].name.replace(/[^\w ]/g, '.')}s?\\b`)] as const);
const goodsIn = (text: string): string[] => NAMED.filter(([, re]) => re.test(text)).map(([id]) => id);
/** The goods each goal's own words name, in the solo game and in the shared realm. */
const GOAL_GOODS = GOALS.map((goal) => {
  const of = (realm: boolean) => goodsIn(`${goalText(goal, realm).title} ${goalText(goal, realm).hint}`);
  return { goal, solo: of(false), realm: of(true) };
});

// ------------------------------------------------------------------ the doors

const RANK: Record<Door, number> = { named: 0, shown: 1, yours: 2 };

/**
 * How a good is known that a visible recipe takes and nothing else tells of. The one place that decides it: what the item
 * book keeps a riddle for, or a season's own good, is known by name alone; anything else has an ordinary page.
 */
export const takenDoor = (id: string): Door => (hasRiddle(id) || GROUP_OF.get(id) === 'Seasons' ? 'named' : 'shown');

interface Doors {
  door: Map<string, Door>;
  /** The recipes in sight. */
  rows: Recipe[];
  /** What a recipe or a ware in sight takes. */
  taken: Set<string>;
  stations: Set<StationId>;
}

const split = (id: string): [kind: string, key: string] => {
  const at = id.indexOf('.');
  return [id.slice(0, at), id.slice(at + 1)];
};

/** Every door but the record's own (`yours`). `cut`: as if the player stood at that level of that trade. */
function doors(g: Game, seen: readonly string[], cut?: { skill: SkillId; level: number }): Doors {
  const door = new Map<string, Door>();
  const shut = shutHere(g.chunked);
  const put = (id: string, d: Door) => {
    const had = door.get(id);
    if (!had || RANK[d] > RANK[had]) door.set(id, d);
  };
  const good = (id: string, d: Door = 'shown') => {
    if (Object.hasOwn(MAT, id) && !shut.has(id)) put(`item.${id}`, d);
  };
  const gear = (base: string) => {
    if (Object.hasOwn(BASE, base)) put(`gear.${base}`, 'shown');
  };
  const lvl = Object.fromEntries(TRADES.map((s) => [s, cut?.skill === s ? cut.level : g.level(s)])) as Record<SkillId, number>;
  const rows: Recipe[] = [];
  const taken = new Set<string>();
  const stations = new Set<StationId>();

  for (const r of PLAYER_RECIPES) {
    if (recipeState(g, r, lvl[r.skill]) === 'hidden') continue;
    rows.push(r);
    stations.add(r.station);
    if (r.outMat) good(r.outMat.id);
    if (r.outGear) gear(r.outGear.base);
    for (const i of r.inputs) taken.add(i.id);
  }
  for (const w of WARE_ROWS) {
    if (w.level > lvl.kilncraft + AHEAD) continue;
    stations.add('kiln');
    good(w.id);
    for (const i of w.clay) taken.add(i.id);
  }
  for (const id of taken) good(id, takenDoor(id));
  for (const s of g.vendorStock()) good(s.id);
  for (const r of RESOURCES) {
    // (the shade crops grow from cuttings alone: no level tells of them)
    if (r.level > lvl[r.skill] + AHEAD || CROP[r.key]?.shade || (r.word === 'clay' && !KILN_OPEN)) continue;
    put(`res.${r.key}`, 'shown');
    good(r.yields);
  }
  for (const a of AIM_ROWS) if (a.level <= lvl[NODE_DEF[a.node].skill] + CATCH_AHEAD) good(a.id);
  for (const id of CROFT_GOODS) good(id);
  const done = g.p.goalsDone;
  for (const x of GOAL_GOODS) {
    const goods = g.chunked ? x.realm : x.solo;
    if (goods.length && (done.includes(x.goal.id) || goalOpen(x.goal, done, g.chunked))) for (const id of goods) good(id);
  }
  const held = (e: InvEntry | null) => {
    if (e?.kind === 'mat') good(e.id);
    else if (e) gear(e.item.base);
  };
  g.p.inv.forEach(held);
  g.p.stash.forEach(held);
  for (const it of Object.values(g.p.equip)) if (it) gear(it.base);
  for (const s of TRADES) put(`skill.${s}`, 'shown');
  for (const id of seen) {
    const [kind, key] = split(id);
    if (kind === 'item') good(key);
    else if (kind === 'gear') gear(key);
    else if (kind === 'res' && Object.hasOwn(RESOURCE, key)) put(id, 'shown');
  }
  return { door, rows, taken, stations };
}

/** Named gear the reader holds, has a record of, or was seen with: pieces, sets, and of these the pieces had. */
function namedOf(g: Game, seen: readonly string[]): { uniques: Set<string>; sets: Set<string>; had: Set<string> } {
  const uniques = new Set<string>(), sets = new Set<string>(), had = new Set<string>();
  const piece = (set: string, base: string) => {
    if (Object.hasOwn(SET, set) && SET[set].pieces.some((p) => p.base === base)) (sets.add(set), had.add(`${set}.${base}`));
  };
  const item = (it: Item) => {
    if (it.uniqueId && Object.hasOwn(UNIQUE, it.uniqueId)) uniques.add(it.uniqueId);
    if (it.setId) piece(it.setId, it.base);
  };
  for (const e of [...g.p.inv, ...g.p.stash]) if (e && e.kind !== 'mat') item(e.item);
  for (const it of Object.values(g.p.equip)) if (it) item(it);
  for (const from of Object.values(g.p.spoils ?? {})) {
    for (const id of Object.keys(from)) Object.hasOwn(UNIQUE, id) ? uniques.add(id) : Object.hasOwn(SET, id) && sets.add(id);
  }
  for (const id of seen) {
    const [kind, key] = split(id);
    if (kind === 'unique' && Object.hasOwn(UNIQUE, key)) uniques.add(key);
    else if (kind === 'set') piece(...split(key));
  }
  return { uniques, sets, had };
}

/** The quests the reader has a page of: running, done and on offer, in the order of the Questbook. What the board posts for a while has none. */
function questsOf(g: Game): Map<string, Door> {
  const out = new Map<string, Door>();
  for (const [d] of activeRuns(g)) out.set(d.id, 'yours');
  for (const d of offer(g)) if (!out.has(d.id)) out.set(d.id, 'shown');
  for (const id of g.p.quests?.d ?? []) if (defOf(g, id)) out.set(id, 'yours');
  for (const id of out.keys()) if (isNotice(id)) out.delete(id);
  return out;
}

/** Who the reader has met: spoken with, or served. The townsfolk live in the shared realm alone. */
function peopleOf(g: Game, seen: readonly string[], quests: ReadonlyMap<string, Door>): Set<string> {
  const met = new Set<string>();
  if (!g.chunked) return met;
  for (const id of seen) if (id.startsWith('person.') && Object.hasOwn(PERSON, split(id)[1])) met.add(split(id)[1]);
  for (const [id, d] of quests) {
    const { giver } = defOf(g, id)!;
    if (d === 'yours' && 'person' in giver) met.add(giver.person);
  }
  return met;
}

// ------------------------------------------------------------------ other words for it

const ODD: Readonly<Record<string, string>> = { wolf: 'wolves', staff: 'staves', leaf: 'leaves' };
/** The other number of a title, in lower case: "copper bars". */
export function otherNumber(title: string): string {
  const t = title.toLowerCase();
  const last = t.slice(t.lastIndexOf(' ') + 1);
  const rest = t.slice(0, t.length - last.length);
  if (/[^s]s$/.test(last)) return rest + last.slice(0, -1);
  if (/(ss|x|ch|sh)$/.test(last)) return `${t}es`;
  return rest + (ODD[last] ?? (/[^aeiou]y$/.test(last) ? `${last.slice(0, -1)}ies` : `${last}s`));
}

const capital = (s: string): string => s[0].toUpperCase() + s.slice(1);
const texts = (...list: string[]): Alias[] => list.filter(Boolean).map((text) => ({ text }));
/** What a good does, without its numbers: "attack speed". */
const effectWord = (id: string): string => {
  const { buff, heal } = MAT[id];
  return buff ? BUFF_LABELS[buff.stat].replace(/\{v\}|[^\p{L} ]/gu, '').trim().toLowerCase() : heal ? 'heals' : '';
};
const SOURCE = new Map(RESOURCES.map((r) => [r.yields, r]));
const other = (name: string | undefined, title: string): string => (name && name !== title ? name : '');
/** What holds for every reader: the same objects each time. */
const ALIAS = new Map<string, Alias[]>([
  ...GOODS.map((id): [string, Alias[]] => [`item.${id}`, texts(otherNumber(MAT[id].name), effectWord(id))]),
  ...RESOURCES.map((r): [string, Alias[]] => [`res.${r.key}`, texts(otherNumber(r.name), other(MAT[r.yields].name, r.name))]),
  ...(Object.keys(PERSON) as PersonId[]).map((id): [string, Alias[]] => [`person.${id}`, texts(PERSON[id].trade, ...PERSON[id].bodies.map((b) => other(b.name, PERSON[id].name)))]),
  ['shop.counter', texts('shop', 'vendor', 'counter')],
  ...[...LIST_ORDER, ...GUIDES.map((x) => `guide.${x.id}`)].map((id): [string, Alias[]] => [id, texts(...EVERYDAY.filter((e) => e.to === id).flatMap((e) => e.words))]),
]);
/** A good answers to its resource's name too, once that is known. */
const BY_SOURCE = new Map<string, Alias[]>(
  [...SOURCE].flatMap(([id, r]): [string, Alias[]][] => (r.name === MAT[id].name ? [] : [[`item.${id}`, [...ALIAS.get(`item.${id}`)!, { text: r.name }]]])),
);
function aliasOf(id: string, title: string): Alias[] {
  let a = ALIAS.get(id);
  // (a name of one's own has no other number)
  if (!a) ALIAS.set(id, (a = /^(?:quest|person|shop|unique|set)\./.test(id) ? [] : texts(otherNumber(title))));
  return a;
}

// ------------------------------------------------------------------ what is known

/** The land a beast is of: in the shared realm its own region, when it has one. */
export function landOf(key: string): string {
  const def = MONSTER[key];
  return (def.region && REALM2_REGIONS.find((r) => r.id === def.region)?.name) || ZONES[def.zone].name;
}
/** The chip of the list of beasts it stands under: its land's, or its region's by name. */
export const landChip = (key: string): string => (landOf(key) === ZONES[MONSTER[key].zone].name ? `land.${MONSTER[key].zone}` : landOf(key));
/** "Tree, Logging 1". */
export const resUnder = (r: Resource): string => `${r.word[0].toUpperCase()}${r.word.slice(1)}, ${SKILL_BY_ID[r.skill].name} ${r.level}`;

const LIST_ENTRY = new Map(
  LIST_ORDER.map((id): [string, Entry] => {
    const key = id.slice('list.'.length);
    return [id, { id, kind: 'list', key, title: LISTS[key].name, under: key.startsWith('making.') ? UNDER.station : UNDER.list, door: 'shown', cats: [], alias: ALIAS.get(id)! }];
  }),
);

/** What the reader may look up now. `seen`: page ids the browser noted on seeing a thing in a window (never one behind the door `named`). */
export function known(g: Game, seen: readonly string[] = []): Known {
  const { door, rows, taken, stations } = doors(g, seen);
  const heads = openArticles(g);
  for (const h of heads) door.set(h.id, 'yours');
  for (const from of Object.values(g.p.spoils ?? {})) for (const id of Object.keys(from)) if (Object.hasOwn(BASE, id)) door.set(`gear.${id}`, 'yours');

  const named = namedOf(g, seen);
  for (const id of named.uniques) door.set(`unique.${id}`, 'yours');
  for (const id of named.sets) door.set(`set.${id}`, 'yours');
  for (const base of [...[...named.uniques].map((id) => UNIQUE[id].base), ...[...named.had].map((id) => split(id)[1])]) if (!door.has(`gear.${base}`)) door.set(`gear.${base}`, 'shown');
  const quests = questsOf(g);
  for (const [id, d] of quests) door.set(`quest.${id}`, d);
  const people = peopleOf(g, seen, quests);
  for (const id of people) door.set(`person.${id}`, 'yours');

  // the names of the rows that make it: "Iron Sword" leads to its line of the Sword's page
  const rowNames = new Map<string, Alias[]>();
  const say = (id: string, a: Alias) => void (rowNames.get(id)?.push(a) ?? rowNames.set(id, [a]));
  for (const r of rows) {
    if (r.outGear) say(`gear.${r.outGear.base}`, { text: recipeLabel(r), row: r.id });
    else if (r.outMat && r.name !== MAT[r.outMat.id].name && !r.name.includes('_')) say(`item.${r.outMat.id}`, { text: r.name });
  }

  for (const id of named.had) {
    const [set, base] = split(id);
    say(`set.${set}`, { text: SET[set].pieces.find((p) => p.base === base)!.name, row: base });
  }

  const entries = new Map<string, Entry>();
  const listed: Entry[] = [];
  const add = (kind: PageKind, key: string, title: string, under: string, cats: string[]) => {
    const id = `${kind}.${key}`;
    const d = door.get(id)!;
    const more = rowNames.get(id);
    const from = kind === 'item' ? SOURCE.get(key) : undefined;
    const alias = (from && door.has(`res.${from.key}`) && BY_SOURCE.get(id)) || aliasOf(id, title);
    const e: Entry = { id, kind, key, title, under, door: d, cats: d === 'named' ? [] : cats, alias: more ? [...alias, ...more] : alias };
    entries.set(id, e);
    if (d !== 'named') listed.push(e);
  };

  for (const h of heads) {
    if (h.kind === 'beast') add('beast', h.key, h.name, UNDER.beast(landOf(h.key)), ['list.beasts', `list.beasts#${landChip(h.key)}`]);
    else if (h.kind === 'boss') add('boss', h.key, h.name, UNDER.great, ['list.greats']);
  }
  for (const r of RESOURCES) if (door.has(`res.${r.key}`)) add('res', r.key, r.name, resUnder(r), [r.list]);
  for (const id of GOODS) {
    const d = door.get(`item.${id}`);
    if (!d) continue;
    const group = GROUP_OF.get(id)!;
    const cats = ['list.goods', `list.goods#${group}`];
    if (isFood(id)) cats.push('list.food');
    if (isDraught(id)) cats.push('list.draughts');
    if (taken.has(id)) cats.push('list.materials');
    if (d === 'yours' && isRare(id)) cats.push('list.finds');
    add('item', id, MAT[id].name, group, cats);
  }
  for (const b of BASES) {
    if (!door.has(`gear.${b.id}`)) continue;
    const list = gearList(b.slot);
    add('gear', b.id, b.name, SLOT_NAMES[b.slot], list === 'list.gear.armour' || list === 'list.gear.jewel' ? [list, `${list}#${b.slot}`] : [list]);
  }
  for (const id of Object.keys(UNIQUE)) if (named.uniques.has(id)) add('unique', id, UNIQUE[id].name, UNDER.unique, ['list.named']);
  for (const id of Object.keys(SET)) if (named.sets.has(id)) add('set', id, SET[id].name, UNDER.set, ['list.named']);
  for (const s of SKILLS) add('skill', s.id, s.name, UNDER.trade, ['list.trades']);
  for (const h of heads) {
    if (h.kind === 'land') add('land', h.key, h.name, UNDER.land, ['list.lands']);
    else if (h.kind === 'place') add('place', h.key, h.name, UNDER.place(ZONES[placeZone(PLACE[h.key]) ?? 1].name), ['list.places']);
  }

  for (const id of quests.keys()) add('quest', id, defOf(g, id)!.title, QUEST_KIND[defOf(g, id)!.kind], ['list.quests']);
  for (const id of Object.keys(PERSON) as PersonId[]) if (people.has(id)) add('person', id, PERSON[id].name, capital(PERSON[id].trade), ['list.people']);
  if (seen.includes('shop.counter')) {
    door.set('shop.counter', 'yours');
    add('shop', 'counter', SHOP.title, UNDER.shop, ['list.people']);
  }

  // (open from the first day; what a guide says of a thing not yet met, it keeps to itself: wikiguide.ts)
  for (const x of GUIDES) {
    door.set(`guide.${x.id}`, 'shown');
    add('guide', x.id, x.title, UNDER.guide, ['list.guides']);
  }

  const full = new Set<string>([...stations].map(stationList));
  if (full.size) full.add('list.ready');
  for (const e of listed) for (const c of e.cats) full.add(c);
  const lists = LIST_ORDER.filter((id) => full.has(id)).map((id) => LIST_ENTRY.get(id)!);
  for (const e of lists) entries.set(e.id, e);
  return { entries, listed, lists, had: named.had };
}

/** The recipes in sight, in PLAYER_RECIPES order: what the tables of a page and a list are made of. */
export const visibleRows = (g: Game): Recipe[] => PLAYER_RECIPES.filter((r) => recipeState(g, r) !== 'hidden');

/** The page of a thing in the world or in a window; null when it has none. */
export function pageOf(k: Known, what: { mob?: string; boss?: string; node?: string; mat?: string; gear?: string; place?: string; skill?: string; station?: string; quest?: string; person?: string }): string | null {
  const boss = what.boss && BOSSES.find((b) => b.key === what.boss || b.record === what.boss)?.key;
  const ids = [
    boss && `boss.${boss}`,
    what.mob && `beast.${what.mob}`,
    what.node && `res.${what.node}`,
    what.place && `place.${what.place}`,
    what.mat && `item.${what.mat}`,
    what.gear && `gear.${what.gear}`,
    what.skill && `skill.${what.skill}`,
    what.station && `list.making.${what.station}`,
    what.quest && `quest.${what.quest}`,
    what.person && `person.${what.person}`,
  ];
  return ids.find((id) => !!id && k.entries.has(id)) || null;
}

/** A link to a page, its title as the text; null for what is not known: the row that names it is left out. */
export function ref(k: Known, id: string, more: { text?: string; row?: string; chip?: string } = {}): Ref | null {
  const e = k.entries.get(id);
  return e ? { id, text: more.text ?? e.title, ...(more.row && { row: more.row }), ...(more.chip && { chip: more.chip }) } : null;
}

// ------------------------------------------------------------------ what a level brings

/**
 * The pages a trade's level brought, in reading order; `from`: the last level told of before (without it the one below).
 * What the player's own work has opened since is not among them. `k`: what is known, when it is at hand.
 */
export function broughtBy(g: Game, skill: SkillId, level: number = g.level(skill), from: number = level - 1, k?: Known): Entry[] {
  const now = doors(g, [], { skill, level }).door;
  const then = doors(g, [], { skill, level: from }).door;
  const fresh = new Set([...now].filter(([id, d]) => d === 'shown' && then.get(id) !== 'shown').map(([id]) => id));
  return fresh.size ? (k ?? known(g)).listed.filter((e) => e.door === 'shown' && fresh.has(e.id)) : [];
}

/** "Smithing 12: 3 new pages": one line of "New in your copy" for each trade that brought any. */
export interface LevelNews {
  skill: SkillId;
  /** The trade's name. */
  name: string;
  level: number;
  entries: Entry[];
}

/** A row for each trade whose level brought pages, `from` as in `broughtBy`; the rest are left out. */
export function levelNews(g: Game, reached: readonly (readonly [skill: SkillId, level: number, from?: number])[], k?: Known): LevelNews[] {
  return reached.flatMap(([skill, level, from]) => {
    const entries = broughtBy(g, skill, level, from, k);
    return entries.length ? [{ skill, name: SKILL_BY_ID[skill].name, level, entries }] : [];
  });
}
