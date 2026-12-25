import { fmtNum } from '../core/util';
import { BEAST_AT, beastAt, DROP_HINTS } from '../data/beastlore';
import { FIRST_HAUNTS } from '../data/firstlands';
import { LAND, LANDS as NAMED_LANDS } from '../data/lands';
import { MAT, NODE_DEF, NODE_DEFS } from '../data/items';
import { PEATMAW } from '../data/keepingpool';
import { CLAYS, WARES } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { ALL_LORES, LORE_BY_KIND, LORE_RANK_NAMES, SET_NAMES, type FieldLoreDef } from '../data/lore';
import { MARKET_GROUPS } from '../data/marketgroups';
import { BEHAVIOR_HINTS, CAMP_KINDS, MONSTER, NESTS, RIFT_BOSSES, ZONES, type MonsterDef } from '../data/monsters';
import { PLACE, PLACE_LORE, PLACES, placeZone, ROOTGRUBBER } from '../data/places';
import { REALM2_REGIONS } from '../data/realm2';
import { PLAYER_RECIPES } from '../data/recipes';
import { levelForXp, levelProgress, SKILL_BY_ID, type SkillId } from '../data/skills';
import { TRAP_TIER, TRAP_TIERS } from '../data/trapping';
import { WORLD_BOSS } from '../data/worldbosses';
import { BOSSES, isRare, STEPS, type ArticleKind, type Step } from '../data/wikidefs';
import { mine } from './actor';
import { knowsRecipe } from './contracts';
import { DELVE_NAME } from './dungeon';
import type { Game } from './game';
import { loreAt, loreCount, loreProgress, loreSkill, loreUnit, perkLine, setCurios, shelfOf } from './lore';
import { STAIR_FALL, STAIR_TOP } from './realm/firsthaunts';
import { fellFrom, gotCount, haulOf, STAIR_WARDEN, type Haul } from './spoils';
import type { PlayerState } from './state';
import { townWire } from './townkit';

/**
 * The Marchbook (docs/design/wiki.md): which articles are open for the acting player, and what each holds beside its words.
 * Everything is worked out from the game's tables and the player's own record; nothing not yet found is named or counted
 * (a recipe's row, at a level the player has, is the one thing it says of what may not have been made).
 * DOM-free; reads only.
 */

/** A line of a worked-out part: `link` an article id (open ones only), `mark` a kind of beast, for "Mark on map". */
export interface Line {
  text: string;
  link?: string;
  mark?: string;
}

/** A part worked out from data, after the named section. `title` '' has no heading. */
export interface Note {
  after: 'look' | 'life';
  title: string;
  lines: Line[];
}

export interface ArticleHead {
  /** `<kind>.<key>`. */
  id: string;
  kind: ArticleKind;
  key: string;
  name: string;
  /** Its fold in the contents. */
  group: string;
  /** How far the player is, in the unit of `steps`. */
  have: number;
  steps: readonly Step[];
}

export interface ArticleView extends ArticleHead {
  under: string;
  color?: string;
  unit: string;
  rank?: number;
  /** An item's hint. */
  motto?: string;
  /** An item's description, a place's text. */
  opening?: string;
  /** What it has left (or given) the player: the record's table first, and under it a beast's elites' and camp captains' own. */
  spoils?: Haul[];
  notes: Note[];
  /** Up to six other open articles. */
  see: string[];
}

// ------------------------------------------------------------------ the tables

const CRAGS = NODE_DEFS.filter((d) => d.skill === 'stonewright').map((d) => d.id);
const RES_KEYS: readonly string[] = [...ALL_LORES.map((l) => l.node), ...CRAGS, ...Object.keys(CLAYS)];
const PLACE_KEYS: readonly string[] = [...PLACES, ...NAMED_LANDS].map((p) => p.id).filter((id) => Object.hasOwn(PLACE_LORE, id));
const LANDS = ZONES.slice(1);
/** A good's fold: its group on the Trading Post, in that order. */
const GOOD_GROUP = new Map<string, string>(MARKET_GROUPS.flatMap(([title, ids]) => ids.map((id) => [id, title] as const)));
const WARE_ROWS = KILN_OPEN ? WARES : [];

/** The trade each good is a work of, by the tables that make or give it. */
const GOOD_SKILL = new Map<string, SkillId>([
  ...PLAYER_RECIPES.flatMap((r) => (r.outMat ? [[r.outMat.id, r.skill] as const] : [])),
  ...WARE_ROWS.map((w) => [w.id, 'kilncraft'] as const),
  ...NODE_DEFS.map((d) => [d.yields, d.skill] as const),
  ...Object.keys(CLAYS).map((id) => [id, 'kilncraft'] as const),
  ...ALL_LORES.flatMap((l) => {
    const skill = loreSkill(l);
    if (!skill) return [];
    const trap = skill === 'trapping' ? TRAP_TIER[(l as FieldLoreDef).tier] : undefined;
    const goods = trap ? [trap.good, trap.rareGood] : skill === 'cultivation' ? [l.node] : [];
    return [l.curio, ...goods].map((id) => [id, skill] as const);
  }),
]);

const warrenOf = (key: string) => TRAP_TIERS.find((t) => `warren_${t.critter}` === key);
const nodeOf = (key: string) => (Object.hasOwn(NODE_DEF, key) ? NODE_DEF[key] : undefined);
const resSkill = (key: string): SkillId => {
  const l = LORE_BY_KIND[key];
  return (l ? loreSkill(l) : nodeOf(key)?.skill) ?? 'kilncraft';
};
const resName = (key: string): string => nodeOf(key)?.name ?? (LORE_BY_KIND[key] as FieldLoreDef | undefined)?.label ?? MAT[key].name;
/** The plain good of a resource (a crop and a clay are their own). */
const resYield = (key: string): string => nodeOf(key)?.yields ?? warrenOf(key)?.good ?? key;
/** Its land, if it stands in one: a crop grows where it is sown, clay wherever a bank is bare. */
const resZone = (key: string): number | undefined => nodeOf(key)?.tier ?? warrenOf(key)?.zone;

/** A named beast goes by its own name, any other by its kind's. */
const beastName = (def: MonsterDef): string => def.regional?.title ?? def.name;
/** The lowest level of a kind by its table: the order of the contents. */
const lowestLevel = (def: MonsterDef): number => def.band?.[0] ?? ZONES[def.zone].minLevel + def.levelOffset;
const beastSteps = (def: MonsterDef): readonly Step[] => {
  const at = beastAt(def);
  return at === BEAST_AT.quick ? STEPS.quick : at === BEAST_AT.camp ? STEPS.camp : at === BEAST_AT.named ? STEPS.named : STEPS.common;
};

const placeName = (id: string): string => PLACE[id]?.name ?? LAND[id].name;
/** "the Greenwood", inside a sentence. */
const inText = (land: string): string => land.replace(/^The /, 'the ');

// ------------------------------------------------------------------ what is open

function head(kind: ArticleKind, key: string, name: string, group: string, have: number, steps: readonly Step[]): ArticleHead | null {
  return have >= 1 ? { id: `${kind}.${key}`, kind, key, name, group, have, steps } : null;
}

/** The keys a land's article links to, by kind: beasts and bosses, resources, places. */
const metIn = (zone: number) => [
  ...Object.values(MONSTER).filter((d) => d.zone === zone).map((d) => ['beast', d.id] as const),
  ...BOSSES.filter((b) => b.land === zone).map((b) => ['boss', b.key] as const),
];
const gatheredIn = (zone: number) => RES_KEYS.filter((k) => resZone(k) === zone).map((k) => ['res', k] as const);
const foundIn = (zone: number) => PLACE_KEYS.filter((k) => placeZone(PLACE[k]) === zone).map((k) => ['place', k] as const);

/** The head of one article; null when there is no such thing or it is not open for this player. */
function headOf(g: Game, kind: string, key: string): ArticleHead | null {
  const p = g.p;
  switch (kind) {
    case 'beast': {
      if (!Object.hasOwn(MONSTER, key)) return null;
      const def = MONSTER[key];
      return head(kind, key, beastName(def), ZONES[def.zone].name, p.beasts?.[key] ?? 0, beastSteps(def));
    }
    case 'boss': {
      const b = BOSSES.find((x) => x.key === key);
      return b ? head(kind, key, b.name, 'The great ones', p.felled?.[b.record]?.[0] ?? 0, b.once ? STEPS.once : STEPS.boss) : null;
    }
    case 'res': {
      if (!RES_KEYS.includes(key)) return null;
      const skill = resSkill(key);
      // (crags and clays keep no lore: their harvests are the record's alone)
      const have = LORE_BY_KIND[key] ? loreCount(p, key) : (p.felled?.[key]?.[0] ?? 0);
      const steps = !LORE_BY_KIND[key] ? STEPS.plain : skill === 'cultivation' ? STEPS.crop : skill === 'trapping' ? STEPS.warren : STEPS.node;
      return head(kind, key, resName(key), SKILL_BY_ID[skill].name, have, steps);
    }
    case 'skill': {
      if (!Object.hasOwn(SKILL_BY_ID, key)) return null;
      const s = SKILL_BY_ID[key as SkillId];
      const xp = p.xp[s.id] ?? 0;
      return xp > 0 ? head(kind, key, s.name, 'Trades', levelForXp(xp), STEPS.skill) : null;
    }
    case 'item': {
      if (!Object.hasOwn(MAT, key)) return null;
      return head(kind, key, MAT[key].name, GOOD_GROUP.get(key) ?? 'Goods', gotCount(p, key), isRare(key) ? STEPS.rare : STEPS.item);
    }
    case 'land': {
      const z = LANDS.find((l) => String(l.id) === key);
      if (!z) return null;
      let open = 0;
      for (const [k, x] of [...metIn(z.id), ...gatheredIn(z.id), ...foundIn(z.id)]) if (headOf(g, k, x)) open++;
      return head(kind, key, z.name, 'Lands and places', open, STEPS.land);
    }
    case 'place': {
      if (!PLACE_KEYS.includes(key)) return null;
      return head(kind, key, placeName(key), 'Lands and places', mine(g).places?.found?.includes(key) ? 1 : 0, STEPS.place);
    }
    default:
      return null;
  }
}

/** Every open article, in the order of the contents: beasts by land and level, resources by trade, goods by the Trading Post's groups. */
export function openArticles(g: Game): ArticleHead[] {
  const trades = Object.keys(SKILL_BY_ID);
  const goods = [...GOOD_GROUP.keys(), ...Object.keys(MAT).filter((id) => !GOOD_GROUP.has(id))];
  const all: readonly (readonly [ArticleKind, readonly string[]])[] = [
    ['beast', Object.values(MONSTER).sort((a, b) => a.zone - b.zone || lowestLevel(a) - lowestLevel(b)).map((d) => d.id)],
    ['boss', BOSSES.map((b) => b.key)],
    ['res', [...RES_KEYS].sort((a, b) => trades.indexOf(resSkill(a)) - trades.indexOf(resSkill(b)))],
    ['skill', trades],
    ['item', goods],
    ['land', LANDS.map((z) => String(z.id))],
    ['place', PLACE_KEYS],
  ];
  const out: ArticleHead[] = [];
  for (const [kind, keys] of all) {
    for (const key of keys) {
      const h = headOf(g, kind, key);
      if (h) out.push(h);
    }
  }
  return out;
}

// ------------------------------------------------------------------ a beast's ground

/** Do camps muster it, and is it their leader? */
const inCamp = (def: MonsterDef): boolean => CAMP_KINDS.some((c) => c.leader === def.id || c.alt?.id === def.id || c.members.includes(def.id));
const leads = (def: MonsterDef): boolean => CAMP_KINDS.some((c) => c.leader === def.id);
/** The zone whose kinds live round the first town (ZONES). */
const FIRST_ZONE = 1;

/**
 * The level no beast of the kind stands under, on this map: what its page says ("Level 7 and up"). A haunt rolls a level either side of
 * its table, and a camp's leader follows its camp. The shared realm spawns the same kinds from its own lands' floors (realm/content.ts,
 * steps 11 to 15), so a siltcoil of 15 on the solo map is met there from 1.
 */
export function levelFloor(def: MonsterDef, realm: boolean): number {
  const lo = landFloor(def, realm);
  if (!realm || def.band || ZONES[def.zone].id !== FIRST_ZONE) return lo;
  // (the first town's hunting grounds and the Stair's pocket set their own levels: realm/firsthaunts.ts)
  return Math.min(lo, STAIR_TOP - STAIR_FALL, ...FIRST_HAUNTS.filter((h) => h.kind === def.id).map((h) => h.levels[0]));
}

function landFloor(def: MonsterDef, realm: boolean): number {
  if (def.band) return def.band[0];
  const nest = def.nests ? NESTS.find((n) => n.id === def.id) : undefined;
  if (!realm) return nest ? nest.lo : Math.max(1, lowestLevel(def) - (leads(def) ? 2 : 1));
  const lo = Math.min(...REALM2_REGIONS.filter((r) => r.family === def.zone).map((r) => r.band[0]));
  if (nest) {
    // (a land's lowest nesting kind takes every level under its own)
    const first = NESTS.every((n) => MONSTER[n.id].zone !== def.zone || n.lo >= nest.lo);
    return first ? lo : lo + nest.lo - ZONES[def.zone].minLevel;
  }
  // (a camp stands two levels over its ground, its leader two over that; hurlers live out on open ground too)
  if (def.campOnly) return def.behavior === 'hurl' ? lo : lo + 2;
  const wild = lo + Math.max(0, def.levelOffset - 1);
  return leads(def) ? Math.min(wild, lo + 4) : inCamp(def) ? Math.min(wild, lo + 2) : wild;
}

export function levelsOf(def: MonsterDef, realm: boolean): string {
  if (def.band) return def.band[0] === def.band[1] ? `Level ${def.band[0]}` : `Level ${def.band[0]}-${def.band[1]}`;
  const nest = def.nests && !realm ? NESTS.find((n) => n.id === def.id) : undefined;
  return nest ? `Level ${nest.lo}-${nest.hi}` : `Level ${levelFloor(def, realm)} and up`;
}

// ------------------------------------------------------------------ the pages

/** What a view is built with: the open articles, so that a link never leads to a page that is not there. */
interface Book {
  g: Game;
  open: Map<string, ArticleHead>;
}
type Page = Omit<ArticleView, keyof ArticleHead | 'see'> & { see?: string[] };

const line = (b: Book, text: string, id?: string): Line => (id && b.open.has(id) ? { text, link: id } : { text });
/** The open articles of a list, each a line with its link. */
const links = (b: Book, ids: readonly (readonly [string, string])[]): Line[] =>
  ids.flatMap(([kind, key]) => {
    const h = b.open.get(`${kind}.${key}`);
    return h ? [{ text: h.name, link: h.id }] : [];
  });
const note = (after: Note['after'], title: string, lines: Line[]): Note[] => (lines.length ? [{ after, title, lines }] : []);

const empty = (key: string): Haul => ({ key, kills: 0, coin: 0, coinEach: 0, sinceNew: 0, finds: [], gear: 0, before: [] });
function tables(b: Book, key: string, elites = false): Haul[] | undefined {
  const own = haulOf(b.g.p, key);
  const star = elites ? haulOf(b.g.p, `${key}*`) : null;
  return star ? [own ?? empty(key), star] : own ? [own] : undefined;
}

/** The rows that take a material, of a skill whose level the player has: the recipes, and the Kiln's wares. */
function goesInto(b: Book, id: string, after: Note['after']): Note[] {
  const { g } = b;
  const rows = [
    ...PLAYER_RECIPES.filter((r) => r.inputs.some((i) => i.id === id) && knowsRecipe(g, r)).map((r) => ({ level: r.level, skill: r.skill, name: r.name, out: r.outMat?.id })),
    ...WARE_ROWS.filter((w) => w.clay.some((i) => i.id === id)).map((w) => ({ level: w.level, skill: 'kilncraft' as SkillId, name: MAT[w.id].name, out: w.id })),
  ];
  const lines = rows
    .filter((r) => g.level(r.skill) >= r.level)
    .sort((x, y) => x.level - y.level)
    .map((r) => {
      const out = `item.${r.out}`;
      return line(b, `${r.name} (${SKILL_BY_ID[r.skill].name})`, b.open.has(out) ? out : `skill.${r.skill}`);
    });
  return note(after, 'What it goes into', lines);
}

function beastPage(b: Book, h: ArticleHead): Page {
  const { g } = b;
  const def = MONSTER[h.key];
  const rank = loreProgress(h.have, beastAt(def)).rank;
  const region = g.chunked ? REALM2_REGIONS.find((r) => r.id === def.region)?.name : undefined;
  const levels = levelsOf(def, g.chunked);
  const notes = note('look', '', def.behavior ? [{ text: BEHAVIOR_HINTS[def.behavior] }] : []);
  if (rank >= 2) {
    // (a kind of the solo map lives in several lands of the shared realm: its camps and the nearest hunt say the rest)
    const land = g.chunked ? region : ZONES[def.zone].name;
    const lines: Line[] = land ? [line(b, land, `land.${def.zone}`)] : [];
    lines.push({ text: levels });
    for (const c of CAMP_KINDS) if (c.leader === def.id || c.alt?.id === def.id || c.members.includes(def.id)) lines.push({ text: c.name });
    const hunt = townWire(g).hunts?.[def.id]?.[0];
    if (hunt) lines.push({ text: hunt[0], mark: def.id });
    notes.push(...note('life', 'Its ground', lines));
  }
  return {
    under: `A beast of ${inText(region ?? ZONES[def.zone].name)}.${rank >= 2 ? ` ${levels}.` : ''}`,
    color: def.color,
    unit: 'marks',
    rank,
    spoils: tables(b, h.key, true),
    notes,
    see: [`land.${def.zone}`],
  };
}

function bossPage(b: Book, h: ArticleHead): Page {
  const { key } = h;
  const land = BOSSES.find((x) => x.key === key)!.land;
  const where = key === STAIR_WARDEN ? `, of ${inText(DELVE_NAME)}` : land ? `, of ${inText(ZONES[land].name)}` : ', out of a rift';
  return {
    under: `One of the great ones${where}.`,
    color: (WORLD_BOSS[key] ?? RIFT_BOSSES.find((r) => r.id === key) ?? (key === 'gw_den' ? ROOTGRUBBER : key === 'mf_pool' ? PEATMAW : undefined))?.color,
    unit: 'kills',
    spoils: tables(b, key),
    notes: [],
    see: land ? [`land.${land}`] : [],
  };
}

/** "What your hands know": the rank, the perks earned, and the next one. */
function hands(b: Book, key: string): Note[] {
  const l = LORE_BY_KIND[key];
  if (!l) return [];
  const at = loreAt(l);
  const { rank } = loreProgress(loreCount(b.g.p, key), at);
  const lines: Line[] = [];
  for (let r = 1; r <= rank; r++) lines.push({ text: `${LORE_RANK_NAMES[r]}: ${perkLine(l, r)}` });
  if (rank + 1 < at.length) lines.push({ text: `Next, at ${fmtNum(at[rank + 1])} ${loreUnit(l)}: ${perkLine(l, rank + 1)}` });
  return note('look', 'What your hands know', lines);
}

function resPage(b: Book, h: ArticleHead): Page {
  const l = LORE_BY_KIND[h.key];
  const skill = resSkill(h.key);
  const zone = resZone(h.key);
  return {
    under: `${SKILL_BY_ID[skill].name}${zone ? `, in ${inText(ZONES[zone].name)}` : ''}.`,
    color: MAT[resYield(h.key)].color,
    unit: l ? loreUnit(l) : 'harvests',
    rank: l ? loreProgress(h.have, loreAt(l)).rank : undefined,
    spoils: tables(b, h.key),
    notes: [...hands(b, h.key), ...goesInto(b, resYield(h.key), 'life')],
    see: [`skill.${skill}`, ...(zone ? [`land.${zone}`] : []), `item.${resYield(h.key)}`],
  };
}

function skillPage(b: Book, h: ArticleHead): Page {
  const { g } = b;
  const id = h.key as SkillId;
  const { level, cur, need } = levelProgress(g.p.xp[id]);
  const standing: Line[] = [{ text: `Level ${level}` }];
  if (need) standing.push({ text: `${fmtNum(Math.floor(cur))} of ${fmtNum(Math.ceil(need))} xp to level ${level + 1}` });
  // (its own goods, and whatever its resources have turned up beside them)
  const works = new Set(Object.keys(g.p.got ?? {}).filter((x) => GOOD_SKILL.get(x) === id));
  for (const key of RES_KEYS) if (resSkill(key) === id) for (const x of Object.keys(g.p.spoils?.[key] ?? {})) works.add(x);
  const found = g.p.lore?.found ?? [];
  const shelf = shelfOf(mine(g));
  const set = setCurios(id).filter((c) => found.includes(c));
  for (const c of set) works.delete(c); // (named under their own set)
  const curios = set
    .map((c) => line(b, shelf.includes(c) ? `${MAT[c].name}, on the shelf` : MAT[c].name, `item.${c}`));
  return {
    under: SKILL_BY_ID[id].desc,
    unit: 'level',
    notes: [...note('look', 'Your standing', standing), ...note('look', 'Works of your hands', links(b, [...works].map((x) => ['item', x] as const))), ...note('life', SET_NAMES[id] ?? '', curios)],
  };
}

/** The article a record belongs to, and its name; null for a camp's cache, which is nobody's table. */
function sourceOf(record: string): [kind: ArticleKind, key: string, name: string] | null {
  const key = record.endsWith('*') ? record.slice(0, -1) : record;
  if (Object.hasOwn(MONSTER, key)) return ['beast', key, beastName(MONSTER[key])];
  const boss = BOSSES.find((x) => x.record === key);
  if (boss) return ['boss', boss.key, boss.name];
  return RES_KEYS.includes(key) ? ['res', key, resName(key)] : null;
}

/** The names of what has left (or given) this player `id`, a good, a gear base or a unique: "From: ..." on its tip. From their own record alone. */
export const sourcesOf = (p: PlayerState, id: string): string[] => [...new Set(fellFrom(p, id).flatMap((record) => sourceOf(record)?.[2] ?? []))];

/** "Where you had it": the resources whose plain good it is, and every record that holds it. */
function whereHad(b: Book, id: string): Note[] {
  const seen = new Set<string>();
  const lines: Line[] = [];
  const add = (kind: string, key: string, name: string) => {
    const to = `${kind}.${key}`;
    if (!seen.has(to)) (seen.add(to), lines.push(line(b, name, to)));
  };
  for (const key of RES_KEYS) if (resYield(key) === id && b.open.has(`res.${key}`)) add('res', key, resName(key));
  for (const record of fellFrom(b.g.p, id)) {
    const from = sourceOf(record);
    if (from) add(...from);
  }
  return note('look', 'Where you had it', lines);
}

function itemPage(b: Book, h: ArticleHead): Page {
  const m = MAT[h.key];
  return {
    under: h.group,
    color: m.color,
    unit: 'got',
    // (a riddle of who carries it: told once a beast or a great one has left it, never to one who made or gathered it)
    motto: Object.hasOwn(DROP_HINTS, h.key) && fellFrom(b.g.p, h.key).some((r) => (sourceOf(r)?.[0] ?? 'res') !== 'res') ? DROP_HINTS[h.key] : undefined,
    opening: m.desc,
    notes: [...whereHad(b, h.key), ...goesInto(b, h.key, 'look')],
  };
}

function landPage(b: Book, h: ArticleHead): Page {
  const zone = Number(h.key);
  return {
    under: ZONES[zone].desc,
    unit: 'articles',
    notes: [...note('look', 'Met there', links(b, metIn(zone))), ...note('look', 'Gathered there', links(b, gatheredIn(zone))), ...note('look', 'Found there', links(b, foundIn(zone)))],
  };
}

function placePage(b: Book, h: ArticleHead): Page {
  const zone = placeZone(PLACE[h.key]);
  return {
    under: `In ${inText(ZONES[zone].name)}.`,
    unit: '',
    opening: PLACE_LORE[h.key],
    notes: note('look', '', [line(b, ZONES[zone].name, `land.${zone}`)]),
  };
}

const PAGES: Record<ArticleKind, (b: Book, h: ArticleHead) => Page> = { beast: beastPage, boss: bossPage, res: resPage, skill: skillPage, item: itemPage, land: landPage, place: placePage };

/** How many "See also" has. */
const SEE = 6;

/** "See also": what the page is close to, then what its lines and table lead to, then its neighbours in the contents. */
function seeAlso(b: Book, h: ArticleHead, page: Page): string[] {
  const near = [...b.open.values()].filter((x) => x.kind === h.kind && x.group === h.group).map((x) => x.id);
  const told = page.notes.flatMap((n) => n.lines.flatMap((l) => (l.link ? [l.link] : [])));
  const goods = (page.spoils ?? []).flatMap((t) => t.finds.filter((f) => f.what === 'good').map((f) => `item.${f.id}`));
  return [...new Set([...(page.see ?? []), ...told, ...goods, ...near])].filter((id) => id !== h.id && b.open.has(id)).slice(0, SEE);
}

/** null: not open for this player. */
export function article(g: Game, id: string): ArticleView | null {
  const open = new Map(openArticles(g).map((h) => [h.id, h]));
  const h = open.get(id);
  if (!h) return null;
  const b = { g, open };
  const page = PAGES[h.kind](b, h);
  return { ...h, ...page, see: seeAlso(b, h, page) };
}

/** The article of a thing in the world; null too when it is not open. */
export function articleOf(g: Game, what: { mob?: string; boss?: string; node?: string; mat?: string; place?: string; skill?: string }): string | null {
  const asked = [
    ['boss', what.boss],
    ['beast', what.mob],
    ['res', what.node],
    ['place', what.place],
    ['item', what.mat],
    ['skill', what.skill],
  ] as const;
  for (const [kind, key] of asked) {
    const h = key ? headOf(g, kind, key) : null;
    if (h) return h.id;
  }
  return null;
}
