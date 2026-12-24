/**
 * The item book: one entry says everything about an item, and the game's tables are fed from it
 * (docs/design/items2.md, "How items are managed", has the worked example). Pure data, imported by the tables themselves
 * (items, recipes, monsters, aims, kiln, trapping, talismans), so it imports none of them but as types.
 *
 * What an entry feeds: its good (MATERIALS), aims (NODE_AIMS), beasts' rows (MonsterDef.drops), finds, bosses' spoils,
 * the shop, recipes, wares, snares and baits, the Trading Post's list, the board's odd asks, and what
 * adventurers want of it. Everything goes after the old rows of its table, and every chance here is rolled on dice of its
 * own (game/bookdrops.ts), so a new entry moves no old order and no old roll.
 */
import { SHELVES } from './book/shelves';
import { isCurio } from './lore';
import type { BaitDef, SnareKitDef } from './trapping';
import type { MaterialDef, StatId } from './items';
import { KILN_OPEN } from './kilnopen';
import type { Ware } from './kiln';
import type { DropRow } from './monsters';
import type { Recipe, StationId } from './recipes';
import type { SkillId } from './skills';
import type { TalismanDef } from './talismans';

type Goods = Readonly<Record<string, number>>;

/**
 * Where a good comes from. `odds`: the player's chance a roll; `dry`: the roll that is sure in the end (left out: 2.5 / odds);
 * `agents`: an adventurer's chance (left out: a quarter of a beast's or a boss's odds, FIND_ODDS for a find).
 */
export type From =
  /** A part: any kill of the beast (MONSTER id, or a place's own beast) may leave it. Elites and camp leaders: three times the odds. */
  | { beast: string; odds: number; qty?: readonly [number, number]; dry?: number; agents?: number }
  /** A find beside the usual harvest: at a node kind (NODE_DEFS id), a crop's rows (`crop_...`) or a warren (`warren_...`). `level`: the skill level (of that work) under which there is no roll and no count. */
  | { find: string; odds?: number; dry?: number; agents?: number; level?: number }
  /** An aim: what one may be after at a node kind instead of its plain good (data/aims.ts). The surest source: steady work. */
  | { node: string; level: number; xp: number; time: number; gear?: string }
  /** A boss's spoils: a world boss (`wb_...`), 'rift' (any guardian) or 'rift:Its Name' (RIFT_BOSSES), 'warden' (from `depth` down), or 'camp:1' to 'camp:4' (its cache). */
  | { boss: string; odds: number; qty?: readonly [number, number]; dry?: number; agents?: number; depth?: number }
  /** General Goods sells it, at this price: no less than its worth; adventurers buy it there up to a tenth over. */
  | { shop: number };

/** A row that makes a good. The station follows from the skill. */
export interface RowEntry {
  /** Recipe id: a content id. */
  id: string;
  skill: SkillId;
  level: number;
  in: Goods;
  /** What it makes. */
  out: string;
  /** How many (1). */
  n?: number;
  xp: number;
  time: number;
  /** What the station's list calls it ("Forge a paring hook"). */
  name: string;
}

/** A named piece of gear: the base and tier of its row, always with one stat (its `grain`), as strong as its maker is practised. */
export interface PatternEntry {
  id: string;
  name: string;
  skill: SkillId;
  level: number;
  in: Goods;
  /** BASES id. */
  base: string;
  tier: number;
  stat: StatId;
  xp: number;
  time: number;
}

/** Who buys an item to use it, and when. */
export interface Want {
  /** Left out: anybody. Fighters are the hunters, the grinders and the casual; gatherers the gatherers and the casual; makers the crafters and the merchants. */
  who?: readonly ('fighters' | 'hunters' | 'casuals' | 'gatherers' | 'makers')[];
  /** The skill the levels are of ('total': all of them together). */
  skill: SkillId | 'total';
  from: number;
  to?: number;
  /** The gold they have at least. */
  purse: number;
  /** How many they keep (1). */
  keep?: number;
  /** One visit to the post in so many (1). */
  oneIn?: number;
  /** The older good they leave off their list for it. */
  instead?: string;
}

/** The board's odd ask for it (contracts.ts). */
export interface Ask {
  /** PATRONS id. */
  patron: string;
  /** The skill the pay trains. */
  skill: SkillId;
  /** The notice's reason, as it is shown ("for green ink"). */
  why: string;
}

/** Where a finding tool doubles the finds: every water, or every vein and crag. */
export type FindGround = 'water' | 'rock';

export interface ItemEntry extends Pick<MaterialDef, 'id' | 'name' | 'icon' | 'tier' | 'color' | 'desc' | 'heal' | 'buff' | 'verb' | 'mend' | 'edge'> {
  /** Its worth in gold (MaterialDef.baseValue). */
  worth: number;
  /** Its picture, in the icon kit's words (docs/design/look2.md §1). */
  look: string;
  /** The heading it stands under at the Trading Post (ui/marketgroups.ts), or one of BOOK_HEADINGS. */
  group: string;
  /** A line on where it hides, never by its name: the motto of its article once it has been found (docs/design/wiki.md §6). Shown nowhere before. Every part, find and spoil has one; a made good needs none (its row is its story). */
  hint?: string;
  /** A paragraph more for its article, for the few that deserve one. */
  tale?: string;
  from?: readonly From[];
  /** The rows that make it (`out` is this item). */
  made?: readonly Omit<RowEntry, 'out'>[];
  /** Fired at the Kiln (players only). `clay`: what one batch takes. */
  fired?: Omit<Ware, 'id' | 'clay'> & { clay: Goods };
  /** Carried, it doubles the odds of the parts of the beasts of one land family (ZONES id 1 to 4), and wears out. */
  tool?: 1 | 2 | 3 | 4 | { finds: FindGround };
  /** Used outdoors, it turns an ordinary beast of that land family into an elite (game/lures.ts), and is spent. */
  lure?: 1 | 2 | 3 | 4;
  /** A trophy: it can be carved into a finished talisman at the Lodge, and pushes the roll this far (game/talismanry.ts). */
  recarve?: number;
  /** Set at a warren. */
  snare?: Omit<SnareKitDef, 'id'>;
  bait?: Omit<BaitDef, 'id'>;
  wanted?: Want;
  ask?: Ask;
}

export interface Shelf {
  goods?: readonly ItemEntry[];
  patterns?: readonly PatternEntry[];
  /** Rings and amulets of the Trophy Lodge, as data/talismans.ts has them. */
  talismans?: readonly TalismanDef[];
  /** More ways to make a good, old or new. */
  rows?: readonly RowEntry[];
}

// ------------------------------------------------------------------ the feeds (closed with Kilncraft: tests/before-kiln.ts)
const OPEN: readonly Shelf[] = KILN_OPEN ? SHELVES : [];
/** Every entry, in order. */
export const ITEMS: readonly ItemEntry[] = OPEN.flatMap((s) => s.goods ?? []);
export const ITEM: Readonly<Record<string, ItemEntry>> = Object.fromEntries(ITEMS.map((e) => [e.id, e]));
export const BOOK_IDS: readonly string[] = ITEMS.map((e) => e.id);
export const PATTERNS: readonly PatternEntry[] = OPEN.flatMap((s) => s.patterns ?? []);
export const PATTERN: Readonly<Record<string, PatternEntry>> = Object.fromEntries(PATTERNS.map((p) => [p.id, p]));
export const BOOK_TALISMANS: readonly TalismanDef[] = OPEN.flatMap((s) => s.talismans ?? []);

/** After the last of MATERIALS. */
export const BOOK_MATS: readonly MaterialDef[] = ITEMS.map(({ id, name, icon, look, tier, worth, heal, buff, verb, mend, edge, color, desc }) => ({
  id, name, icon, look, tier, baseValue: worth, ...(heal && { heal }), ...(buff && { buff }), ...(verb && { verb }), ...(mend && { mend }), ...(edge && { edge }), color, desc,
}));

const STATION: Partial<Record<SkillId, StationId>> = { smithing: 'forge', woodcraft: 'workbench', cooking: 'hearth', alchemy: 'alembic', talismanry: 'lodge', leatherwork: 'tannery', stonewright: 'yard', enchanting: 'runestone' };
const inputs = (g: Goods) => Object.entries(g).map(([id, qty]) => ({ id, qty }));
const row = (r: RowEntry): Recipe => ({ id: r.id, station: STATION[r.skill]!, skill: r.skill, level: r.level, xp: r.xp, time: r.time, inputs: inputs(r.in), outMat: { id: r.out, qty: r.n ?? 1 }, name: r.name });
/** After the last of RECIPES: the rows, then the patterns, then the talismans. */
export const BOOK_RECIPES: readonly Recipe[] = [
  ...OPEN.flatMap((s) => [...(s.goods ?? []).flatMap((e) => (e.made ?? []).map((m) => row({ ...m, out: e.id }))), ...(s.rows ?? []).map(row)]),
  ...PATTERNS.map((p): Recipe => ({ id: p.id, station: STATION[p.skill]!, skill: p.skill, level: p.level, xp: p.xp, time: p.time, inputs: inputs(p.in), outGear: { base: p.base, tier: p.tier }, name: p.name })),
  ...BOOK_TALISMANS.map((t): Recipe => ({ id: t.id, station: 'lodge', skill: 'talismanry', level: t.level, xp: t.xp, time: 3, inputs: t.inputs, outGear: { base: t.base, tier: t.tier }, name: t.name })),
];

/** After the last of NODE_AIMS. */
export const BOOK_AIMS = ITEMS.flatMap((e) => (e.from ?? []).flatMap((f) => ('node' in f ? [{ id: e.id, ...f }] : [])));

/** A chance of the book: rolled on its own dice, sure at `dry`. */
export interface BookRow extends DropRow {
  /** The seed of its own dice (never 0). */
  late: number;
  dry: number;
  /** An adventurer's chance. */
  agents: number;
  /** A warden's: from this depth down. */
  depth?: number;
  /** A find's: from this level of the skill that works there. */
  level?: number;
}
function salt(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h | 1;
}
/** An adventurer's share of a beast's or a boss's odds. */
const AGENT_PART = 0.25;
/** A find's odds where the entry says nothing: the player's, the sure one, an adventurer's (a node; a crop's row; a warren's catch). */
const FIND_ODDS = { node: [1 / 45, 110, 1 / 160], crop: [1 / 8, 20, 1 / 40], warren: [1 / 12, 30, 1 / 45] } as const;
const sureAt = (odds: number) => (odds >= 1 ? 1 : Math.round(2.5 / odds));

const tables = { beast: new Map<string, BookRow[]>(), find: new Map<string, BookRow[]>(), boss: new Map<string, BookRow[]>() };
for (const e of ITEMS)
  for (const f of e.from ?? []) {
    const put = (kind: keyof typeof tables, at: string, r: Omit<BookRow, 'id' | 'late'>) => {
      const rows = tables[kind].get(at) ?? [];
      rows.push({ id: e.id, late: salt(`${kind} ${at} ${e.id}`), ...r });
      tables[kind].set(at, rows);
    };
    if ('beast' in f || 'boss' in f) {
      const [min, max] = f.qty ?? [1, 1];
      const r = { chance: f.odds, min, max, dry: f.dry ?? sureAt(f.odds), agents: f.agents ?? f.odds * AGENT_PART };
      if ('beast' in f) put('beast', f.beast, r);
      else put('boss', f.boss, { ...r, ...(f.depth && { depth: f.depth }) });
    } else if ('find' in f) {
      const [odds, dry, agents] = FIND_ODDS[f.find.startsWith('crop_') ? 'crop' : f.find.startsWith('warren_') ? 'warren' : 'node'];
      put('find', f.find, { chance: f.odds ?? odds, min: 1, max: 1, dry: f.dry ?? (f.odds ? sureAt(f.odds) : dry), agents: f.agents ?? agents, ...(f.level && { level: f.level }) });
    }
  }
const NONE: readonly BookRow[] = [];
/** What a beast leaves beside its older rows (at the end of its `drops`). */
export const beastRows = (beast: string): readonly BookRow[] => tables.beast.get(beast) ?? NONE;
/** What a harvest at a node kind, a crop's rows or a warren may turn up. */
export const findRows = (at: string): readonly BookRow[] => tables.find.get(at) ?? NONE;
/** The finds that ask a skill level, and where they hide. */
export const GATED: readonly { at: string; level: number }[] = [...tables.find].flatMap(([at, rows]) => rows.flatMap((r) => (r.level ? [{ at, level: r.level }] : [])));
/** A boss's own spoils. */
export const bossRows = (boss: string): readonly BookRow[] => tables.boss.get(boss) ?? NONE;
/** Every place a chance of the book is rolled at (the audit and the tests read them). */
export const BOOK_TABLES: Readonly<Record<keyof typeof tables, ReadonlyMap<string, readonly BookRow[]>>> = tables;

/** General Goods' shelf, after its older goods. */
export const BOOK_SHOP: readonly { id: string; price: number }[] = ITEMS.flatMap((e) => (e.from ?? []).flatMap((f) => ('shop' in f ? [{ id: e.id, price: f.shop }] : [])));
export const BOOK_WARES: readonly Ware[] = ITEMS.flatMap((e) => (e.fired ? [{ id: e.id, ...e.fired, clay: inputs(e.fired.clay) }] : []));
export const BOOK_SNARES: readonly SnareKitDef[] = ITEMS.flatMap((e) => (e.snare ? [{ id: e.id, ...e.snare }] : []));
export const BOOK_BAITS: readonly BaitDef[] = ITEMS.flatMap((e) => (e.bait ? [{ id: e.id, ...e.bait }] : []));
/** Headings of the Trading Post that only the book's goods stand under. */
export const BOOK_HEADINGS: readonly string[] = ['Finds', 'Tools'];
/** The goods of a heading of the Trading Post. */
export const bookGroup = (title: string): string[] => ITEMS.filter((e) => e.group === title).map((e) => e.id);
const POUCHED: ReadonlySet<string> = new Set(ITEMS.filter((e) => e.from?.some((f) => 'beast' in f || 'find' in f || 'boss' in f)).map((e) => e.id));
/** Parts, finds, spoils and curios go in the pouch on the belt, and take no room in the bags. */
export const pouched = (id: string): boolean => POUCHED.has(id) || (ITEMS.length > 0 && isCurio(id));
/** The tools of a land family. */
export const toolsOf = (zone: number): readonly string[] => TOOLS[zone] ?? [];
const TOOLS: Record<number, string[]> = {};
for (const e of ITEMS) if (typeof e.tool === 'number') (TOOLS[e.tool] ??= []).push(e.id);
/** The tools that double the finds of a ground. */
export const FIND_TOOLS: Readonly<Record<FindGround, readonly string[]>> = {
  water: ITEMS.filter((e) => typeof e.tool === 'object' && e.tool.finds === 'water').map((e) => e.id),
  rock: ITEMS.filter((e) => typeof e.tool === 'object' && e.tool.finds === 'rock').map((e) => e.id),
};
/** The land family a lure calls in, by the lure's id. */
export const LURE_ZONE: Readonly<Record<string, number>> = Object.fromEntries(ITEMS.flatMap((e) => (e.lure ? [[e.id, e.lure]] : [])));
/** What each trophy pushes a re-carve by. */
export const BOOK_RECARVE: Readonly<Record<string, number>> = Object.fromEntries(ITEMS.flatMap((e) => (e.recarve ? [[e.id, e.recarve]] : [])));
