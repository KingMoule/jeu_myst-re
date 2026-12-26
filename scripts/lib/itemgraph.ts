/**
 * Where every good comes from and what it is for, read off the game's own tables: the audit (scripts/items.ts) prints it,
 * tests/itemrules.test.ts holds every item to it. Nothing here is a second list to keep up: a new row in a table that is
 * read below shows by itself, and a new *table* that names goods and is not read shows as `unread` (which fails the test).
 */
import { BASES, MATERIALS, MAT, NODE_DEFS, NODE_DEF } from '../../src/data/items';
import { PLAYER_RECIPES, type Recipe } from '../../src/data/recipes';
import { CAMP_KINDS, HURLER_HAUNTS, MONSTERS, NESTS, REALM2_MONSTERS, ZONES, monsterStats, type DropRow, type MonsterDef } from '../../src/data/monsters';
import { NODE_AIMS, AIM_WEAR } from '../../src/data/aims';
import { BOOK_SHOP, BOOK_TABLES, ITEMS } from '../../src/data/itembook';
import { CROPS, SHADE_CROPS, CUTTING_DEPTH } from '../../src/data/crops';
import { BAITS, SNARE_KITS, TRAP_TIERS } from '../../src/data/trapping';
import { CLAYS, FUELS, KILN_BATCH, WARES, WARE_ROWS } from '../../src/data/kiln';
import { ALL_LORES, FIELD_LORES } from '../../src/data/lore';
import { ELITE_FANG, FANG_CHANCE, HORN_DROP } from '../../src/data/talismans';
import { WB_TROPHY, WORLD_BOSSES } from '../../src/data/worldbosses';
import { SEASONS } from '../../src/data/seasons';
import { UNIQUES } from '../../src/data/uniques';
import { SKILLS, type SkillId } from '../../src/data/skills';
import { DROP_HINTS } from '../../src/data/beastlore';
import { CONTRACT_GOODS, PATRONS } from '../../src/game/contracts';
import { GATHER_KINDS } from '../../src/game/gatherings';
import { GRANARY_GOODS, SEASONAL_CALLS } from '../../src/game/granary';
import { RECARVE_TROPHIES } from '../../src/game/talismanry';
import { MOTES } from '../../src/game/enchanting';
import { SIGILS } from '../../src/game/dungeon';
import { RUIN_GOODS } from '../../src/game/ruins';
import { seedStock } from '../../src/game/farming';
import { ROOTGRUBBER, ROOTGRUBBER_LEVEL } from '../../src/data/places';
import { PEATMAW, PEATMAW_LEVEL } from '../../src/data/keepingpool';

const ODD = 'an odd ask';
const bossName = (b: string): string =>
  WORLD_BOSSES.find((w) => w.id === b)?.name ?? (b.startsWith('rift:') ? b.slice(5) : b === 'rift' ? 'any rift boss' : b.startsWith('camp:') ? `${CAMP_KINDS.find((k) => `${k.zone}` === b.slice(5))?.name}'s cache` : 'Hollow Stair wardens');
const bossLevelOf = (b: string): number => ZONES[WORLD_BOSSES.find((w) => w.id === b)?.zone ?? Number(b.split(':')[1])]?.minLevel ?? 15;

export type SourceKind = 'node' | 'crop' | 'trap' | 'dig' | 'monster' | 'boss' | 'recipe' | 'vendor' | 'find' | 'season' | 'disenchant' | 'croft';
export type UseKind = 'recipe' | 'quest' | 'upgrade' | 'contract' | 'eat' | 'gear' | 'talk' | 'shelf' | 'sale';
export interface Source {
  kind: SourceKind;
  /** In words, for the audit. */
  what: string;
  /** The skill that brings it (none: a find, a shop). */
  skill?: SkillId;
  /** The level it opens at (a skill's level or a monster's). */
  level?: number;
  /** Seconds of work for one, when the table says so. */
  secs?: number;
  /** Only on the shared realm. */
  realm?: true;
}
export interface Use {
  kind: UseKind;
  what: string;
  skill?: SkillId;
  level?: number;
}
export interface Links {
  sources: Source[];
  uses: Use[];
}

/** Levels in play: 1-14, 15-29, 30-44, 45 and up (a tier each). */
export const BANDS = [[1, 14], [15, 29], [30, 44], [45, 62]] as const;
export const bandOf = (level: number): number => (level < 15 ? 0 : level < 30 ? 1 : level < 45 ? 2 : 3);

export const levelOfKind = (d: MonsterDef): number => (d.band ? (d.regional ? d.band[1] : d.band[0]) : (ZONES[d.zone]?.minLevel ?? 1) + d.levelOffset);
export const ALL_KINDS: readonly MonsterDef[] = [...MONSTERS, ...REALM2_MONSTERS];
/** The named beasts of places (never in MONSTERS), with their levels. */
export const PLACE_BEASTS: readonly (readonly [MonsterDef, number])[] = [
  [ROOTGRUBBER, ROOTGRUBBER_LEVEL],
  [PEATMAW as unknown as MonsterDef, PEATMAW_LEVEL],
];

/** Every exported table of src/data and src/game, by file. */
const MODULES = import.meta.glob(['../../src/data/**/*.ts', '../../src/game/**/*.ts'], { eager: true }) as Record<string, Record<string, unknown>>;

/** Calls `hit` for every good named in `v` (values and keys). */
function eachGood(v: unknown, hit: (id: string, path: string) => void, path = '', seen = new Set<unknown>()): void {
  if (typeof v === 'string') {
    if (MAT[v]) hit(v, path);
    return;
  }
  if (!v || typeof v !== 'object' || seen.has(v)) return;
  seen.add(v);
  if (v instanceof Map) for (const [k, x] of v) (eachGood(k, hit, path, seen), eachGood(x, hit, path, seen));
  else if (v instanceof Set || Array.isArray(v)) for (const x of v) eachGood(x, hit, path, seen);
  else
    for (const [k, x] of Object.entries(v)) {
      if (MAT[k]) hit(k, path);
      eachGood(x, hit, `${path}.${k}`, seen);
    }
}

/**
 * Tables that are read by walking them: `file export` -> what naming a good there means. `s:` a source, `u:` a use, `-` an
 * index, an alias or words (nothing by itself). A table that names goods and stands neither here nor in READ is `unread`.
 */
const WALKED: Record<string, string> = {
  'game/bookfolk BOOK_ROWS': '-', 'game/bookfolk AIM_FED': '-', 'game/bookfolk BOOK_HUNT_TONICS': '-', 'game/bookfolk BOOK_DISHES': '-', 'game/aims GEAR_SKILLS': '-', // (the item book's: read through its entries)
  'data/marketgroups MARKET_GROUPS': '-', // (a list for the eye)
  'data/quests QUESTS': '-', 'data/quests QUEST': '-', 'data/quests REALM_QUEST': '-', // (questUses)
  'data/questitems2 QUEST_ITEMS_2': '-',
  'data/questtown TOWN_QUESTS': '-', 'data/questweb WEB_QUESTS': '-', 'data/questitems QUEST_ITEMS': '-','data/questlands LAND_QUESTS': '-', 'data/questwild WILD_QUESTS': '-', 'data/questvale VALE_QUESTS': '-', 'data/questvale2 VALE2_QUESTS': '-', 'data/questfar FAR_QUESTS': '-',
  'data/questrites RITES': 'u:quest:a season\'s rite', 'data/questrites RITE': '-', 'data/questrites RITE_BY_SEASON': '-',
  'data/questrites RIDDLE_SITES': 'u:quest:the week\'s riddle', 'data/questround ROUND_ROADS': 'u:quest:the Long Round', 'data/questround ROUND_HANDS': 'u:quest:the Long Round',
  'data/seasonwork SEASON_GOODS': 'u:contract:a season\'s work', 'data/seasonwork SEASON_WORKS': '-', 'data/seasonwork LINE_GOODS': '-', 'data/seasonworktext LINE_HINT': '-',
  'data/aftermath AFTERMATH': 'u:contract:aftermath call',
  'data/homestead HIVE_COST': 'u:upgrade:croft hive', 'data/homestead COOP_COST': 'u:upgrade:croft coop',
  'data/homestead STRUCTS': 'u:upgrade:croft building', 'data/homestead STRUCT': '-', 'data/homestead UPGRADES': 'u:upgrade:croft upgrade', 'data/homestead UPGRADE': '-',
  'data/homestead DECORS': 'u:upgrade:croft decoration', 'data/homestead DECOR': '-', 'data/homestead STALL_EXTRA': '-', 'data/homestead SMOKE_BY_RAW': '-', 'data/homestead SMOKE_BY_OUT': '-',
  'data/firstlands GAUGE_TAKES': 'u:quest:the gauge', 'data/firstlands WEIR_TAKES': 'u:quest:the weir', 'data/firstlands WEIR_GIVES': 's:find:the weir', 'data/firstlands HUT': 's:find:the toll hut', 'data/firstlands THORN': 's:find:the thorn', 'data/firstlands BOWL_FINDS': 's:find:the knocking stone\'s bowl', 'data/firstlands ROWS': 's:find:the first rows',
  'game/wild/wary STALK_FIND': 's:find:a Whinhare struck grazing',
  'data/wildlands REED_FINDS': 's:find:the Answering Reeds', 'data/wildlands SETT_FINDS': 's:find:the Three-Door Sett', 'data/wildlands PILFER_FINDS': 's:find:a Filchbrock\'s jaws', 'data/wildlands LAMP_BURNS': 'u:quest:the Wreckers\' Lamp', 'data/wildlands LAMP_FINDS': 's:find:the Wreckers\' Lamp',
  'data/keepingpool POOL_KNOT_GOODS': 's:find:the Keeping Pool',
  'data/places LANTERN_OIL': 'u:quest:the Stilt Lantern', 'data/places LANTERN_GOODS': 's:find:the Stilt Lantern', 'data/places BEE_SMOKE': 'u:quest:the Bee Tree', 'data/places BEE_SMOKED': 's:find:the Bee Tree', 'data/places BEE_BARE': 's:find:the Bee Tree',
  'data/places BEE_FIRST_GOODS': 's:find:the Bee Tree', 'data/places SKIFF_GOODS': 's:find:the ferryman\'s skiff', 'data/places SHRINE_HERBS': 's:find:the Drowned Shrine', 'data/places SHRINE_GOODS': 's:find:the Drowned Shrine',
  'data/places FORGE_GOODS': 's:find:the Banked Forge', 'data/places SLEEPER_GOODS': 's:find:the Sleeper in the Snow', 'data/places CACHE_GOODS': 's:find:the hollow stump', 'data/places BEACON_FUEL': 'u:quest:the Old Beacon', 'data/places BEACON_FLAME': 'u:quest:the Old Beacon',
  'data/places HARP_STRING': 'u:quest:the Windharp', 'data/places HARP_GOODS': 's:find:the Windharp', 'data/places SEASON_GIFTS': 's:find:a place\'s season gift', 'data/places PLACES': '-', 'data/places PLACE': '-',
  'data/realm2 REALM2_WORKS': 'u:upgrade:a realm work', 'data/realm2 REALM2_HUBS': '-', 'data/works WORKS': 'u:upgrade:a town work', 'data/works WORK': '-',
  'data/townsfolk MARKS': 'u:upgrade:a mark of the town', 'data/townsfolk POT_TAKES': 'u:contract:the common pot', 'data/townsfolk BELT_DRAUGHTS': '-', 'data/townsfolk BELT_MEALS': '-', 'data/townsfolk FAIR_MATS': '-',
  'data/towns/brindlehollow BRINDLEHOLLOW': '-', 'data/towns/index TOWN_PLANS': '-', 'data/outpost SCORCH_ASH_GOODS': '-', 'data/outpost SCORCH_TOWN_GOODS': '-', 'data/chattalk TRADE_WORDS': '-',
  'data/beastlore DROP_HINTS': '-', 'data/beastlore SHED_BEFORE': '-', 'data/leather LEATHER_TIERS': '-', 'data/leather LEATHER_PATTERNS': '-', 'data/leather LEATHER_PATTERN': '-', 'data/leather PACKS': '-', 'data/leather PACK': '-',
  'data/stonewright STONE_TIERS': '-', 'data/stonewright STONE_IDS': '-', 'data/talismans TALISMANS': '-', 'data/talismans TALISMAN': '-',
  'game/factor FACTOR_GOODS': '-', 'game/homestead STALL_GOODS': '-', 'game/kilnfolk OUTING_DISHES': '-', 'game/kilnfolk AIM_ROWS': '-', 'game/goalmarker GOAL_TARGETS': '-', 'game/goalmarker GOAL_FEEDS': '-',
  'game/cuttings UNDERCROFT_IDS': '-', 'game/cuttings STAIR_TONIC': '-', 'game/cuttings STAIR_STEW': '-', 'game/repair KIT_IDS': '-', 'game/roundseen SIGIL_ROAD': '-', 'game/townkit WEIGH_MAT': 'u:quest:Pell\'s scales',
  'game/realm/chunk LOOKS': '-', 'game/realm/lands LAND_BIOMES_EXTRA': '-',
  // (the Marchbook's: indexes over tables read here)
  'game/recipebook MADE': '-', 'game/recipebook USED': '-', // (PLAYER_RECIPES, by what they make and what they take)
  'game/wikiknown RESOURCES': '-', 'game/wikiknown RESOURCE': '-', // (nodes, crops, warrens and clays, with what each yields)
  'game/wikiknown WARE_ROWS': '-', 'game/wikiknown AIM_ROWS': '-', // (WARES and NODE_AIMS, while the Kiln is open)
  'game/wikiknown GROUP_OF': '-', // (MARKET_GROUPS, by good)
  'game/wikiknown CROFT_GOODS': '-', // (the hive's and the coop's: their sources are written in `build`)
  'data/wiki/site SITE': '-', // (words of the page's frame: its "hide" is a button)
};
/** Tables read by name in `build` below. */
const READ = new Set([
  ...['ITEMS', 'ITEM', 'BOOK_IDS', 'BOOK_MATS', 'BOOK_RECIPES', 'BOOK_AIMS', 'BOOK_TABLES', 'BOOK_SHOP', 'BOOK_WARES', 'BOOK_SNARES', 'BOOK_BAITS', 'BOOK_TALISMANS', 'PATTERNS', 'PATTERN', 'GATED'].map((n) => `data/itembook ${n}`),
  'data/trapping KITS_BY_WORTH', 'data/trapping BAITS_BY_WORTH',
  'data/items MATERIALS', 'data/items MAT', 'data/items UNDERCROFT_MATS', 'data/items KILN_MATS', 'data/items AIM_MATS', 'data/items MORE_MATS', 'data/items NODE_DEFS', 'data/items NODE_DEF',
  'data/recipes RECIPES', 'data/recipes RECIPE', 'data/recipes KILN_RECIPES', 'data/recipes AIM_RECIPES', 'data/recipes UNDERCROFT_RECIPES', 'data/recipes QUEST_RECIPES', 'data/recipes PLAYER_RECIPES', 'game/dungeon SIGIL_RECIPES',
  'data/monsters MONSTERS', 'data/monsters REALM2_MONSTERS', 'data/monsters MONSTER', 'data/monsters CAMP_KINDS', 'data/monsters CAMP_KIND', 'data/places ROOTGRUBBER', 'data/keepingpool PEATMAW',
  'data/aims NODE_AIMS', 'data/aims GEARED', 'data/aims AIM_IDS', 'data/aims MORE_IDS', 'data/aims LATE_IDS', 'data/crops CROPS', 'data/crops SHADE_CROPS', 'data/crops CROP', 'data/crops CROP_BY_SEED',
  'data/trapping TRAP_TIERS', 'data/trapping TRAP_TIER', 'data/trapping SNARE_KITS', 'data/trapping SNARE_KIT', 'data/trapping BAITS', 'data/trapping BAIT',
  'data/kiln WARES', 'data/kiln WARE', 'data/kiln FUELS', 'data/kiln BANK_LOG', 'data/kiln CLAYS', 'data/kiln WARE_ROWS', 'data/kiln KILN_IDS', 'data/keepingpool POOL_BUNDLES', 'data/homestead SMOKE_RECIPES',
  'data/lore LORES', 'data/lore LORE_BY_NODE', 'data/lore FIELD_LORES', 'data/lore CROP_LORE', 'data/lore WARREN_LORE', 'data/lore ALL_LORES', 'data/lore LORE_BY_KIND', 'data/lore LORE_BY_CURIO', 'data/lore LORE_INDEX', 'data/lore CURIO_IDS',
  'data/seasons SEASONS', 'data/seasons SEASON', 'data/talismans ELITE_FANG', 'data/talismans BOSS_HORN', 'data/talismans HORN_DROP', 'data/worldbosses WB_TROPHY',
  'game/contracts CONTRACT_GOODS', 'game/contracts PATRONS', 'game/contracts PATRON_BY_NAME', 'game/contracts PATRON_BY_ID', 'game/gatherings GATHER_KINDS', 'game/granary GRANARY_GOODS', 'game/granary SEASONAL_CALLS',
  'game/talismanry RECARVE_TROPHIES', 'game/enchanting MOTES', 'game/dungeon SIGILS', 'game/dungeon SIGIL', 'game/ruins RUIN_GOODS',
]);

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

interface QuestLike {
  id: string;
  title: string;
  band?: readonly [number, number];
}

/** The whole graph. `unread`: tables that name goods and that nothing here reads. */
export function build(): { links: Record<string, Links>; unread: string[] } {
  const links: Record<string, Links> = Object.fromEntries(MATERIALS.map((m) => [m.id, { sources: [], uses: [] }]));
  const src = (id: string, s: Source) => links[id]?.sources.push(s);
  const use = (id: string, u: Use) => links[id]?.uses.push(u);

  // ---- sources
  for (const n of NODE_DEFS) src(n.yields, { kind: 'node', what: n.name, skill: n.skill, level: n.level, secs: n.time });
  for (const a of NODE_AIMS) {
    const n = NODE_DEF[a.node];
    src(a.id, { kind: 'node', what: `${n.name} (aimed for)`, skill: n.skill, level: a.level, secs: a.time });
    if (a.gear) use(a.gear, { kind: 'gear', what: `the catch of ${MAT[a.id].name} (1 in ${Math.round(1 / AIM_WEAR)} uses one up)`, skill: n.skill, level: a.level });
  }
  for (const c of [...CROPS, ...SHADE_CROPS]) {
    src(c.id, { kind: 'crop', what: c.shade ? 'a shaded croft bed' : 'the rows', skill: 'cultivation', level: c.level });
    use(c.seed, { kind: 'recipe', what: `sown: ${c.name}`, skill: 'cultivation', level: c.level });
    if (c.shade) src(c.seed, { kind: 'boss', what: `Hollow Stair wardens, depth ${CUTTING_DEPTH}+`, level: c.level });
  }
  for (const t of TRAP_TIERS) {
    src(t.good, { kind: 'trap', what: t.name, skill: 'trapping', level: t.level, secs: t.every });
    src(t.rareGood, { kind: 'trap', what: `${t.name} (rare)`, skill: 'trapping', level: t.level });
  }
  for (const [id, c] of Object.entries(CLAYS)) src(id, { kind: 'dig', what: 'a clay cut', skill: 'kilncraft', level: c.level, secs: c.time });
  for (const w of WARES) {
    src(w.id, { kind: 'recipe', what: 'fired at the Kiln', skill: 'kilncraft', level: w.level });
    for (const c of w.clay) use(c.id, { kind: 'recipe', what: `Kiln: ${KILN_BATCH} ${MAT[w.id].name}`, skill: 'kilncraft', level: w.level });
  }
  const kill = (d: MonsterDef, level: number, rows: readonly DropRow[], boss: boolean) => {
    for (const r of rows)
      src(r.id, {
        kind: boss ? 'boss' : 'monster',
        what: `${d.regional?.title ?? d.name} ${pct(r.chance)}${r.max > 1 ? ` x${r.min}-${r.max}` : ''}${r.own ? ' (players)' : ''}`,
        skill: 'combat',
        level,
        ...(d.realm && { realm: true as const }),
      });
  };
  for (const d of ALL_KINDS) kill(d, levelOfKind(d), d.drops, !!d.regional);
  for (const [d, level] of PLACE_BEASTS) kill(d, level, d.drops, true);
  for (const k of CAMP_KINDS) src(k.cache.mat, { kind: 'find', what: `${k.name}'s cache`, level: ZONES[k.zone].minLevel });
  src(ELITE_FANG, { kind: 'monster', what: `any elite ${pct(FANG_CHANCE)}`, skill: 'combat', level: 3 });
  src(HORN_DROP.id, { kind: 'boss', what: `rift and world bosses ${pct(HORN_DROP.chance)}`, skill: 'combat', level: 15 });
  src('rift_ember', { kind: 'boss', what: 'rift bosses 100% x1-3', skill: 'combat', level: 15 });
  src(WB_TROPHY, { kind: 'boss', what: `the ${WORLD_BOSSES.length} world bosses`, skill: 'combat', level: 10 });
  src('warden_shard', { kind: 'boss', what: 'Hollow Stair wardens', skill: 'combat', level: 10 });
  // the item book's own chances (its beasts' parts are in their `drops`)
  for (const [at, rows] of BOOK_TABLES.find) {
    const n = NODE_DEF[at];
    const f = FIELD_LORES.find((x) => x.node === at);
    const field = f && (CROPS.find((c) => c.id === at) ?? TRAP_TIERS.find((t) => t.tier === f.tier));
    for (const r of rows) src(r.id, { kind: 'find', what: `${n?.name ?? f?.label ?? at}, 1 in ${Math.round(1 / r.chance)}`, skill: n?.skill ?? f?.skill, level: r.level ?? n?.level ?? field?.level });
  }
  for (const [boss, rows] of BOOK_TABLES.boss) for (const r of rows) src(r.id, { kind: 'boss', what: `${bossName(boss)} ${pct(r.chance)}${r.depth ? `, depth ${r.depth}+` : ''}`, skill: 'combat', level: bossLevelOf(boss) });
  for (const e of ITEMS) {
    if (e.ask) use(e.id, { kind: 'contract', what: `${ODD} ${e.ask.why}`, skill: e.ask.skill });
    if (e.tool) use(e.id, { kind: 'gear', what: `doubles the parts of ${ZONES[e.tool].name}`, skill: 'combat' });
  }
  for (const m of MOTES) src(m, { kind: 'disenchant', what: 'broken gear', skill: 'enchanting', level: 1 });
  src('ruin_relic', { kind: 'find', what: 'old-realm ruins (rare)', level: 20 });
  for (const [tier, rows] of Object.entries(RUIN_GOODS)) for (const r of rows) src(r.id, { kind: 'find', what: `old-realm ruins, tier ${tier}`, level: BANDS[Number(tier) - 1][0] });
  for (const l of ALL_LORES) src(l.curio, { kind: 'find', what: `a rare find, ${l.name}`, ...(NODE_DEF[l.node] && { skill: NODE_DEF[l.node].skill, level: NODE_DEF[l.node].level }) });
  for (const s of SEASONS) {
    src(s.mat, { kind: 'season', what: `${s.name} harvests` });
    src(s.tonic, { kind: 'season', what: `${s.name} festival prize` });
    for (const id of s.demand) use(id, { kind: 'contract', what: `${s.name} demand` });
  }
  for (const [id, what] of [['honeycomb', 'the croft hive'], ['beeswax', 'the croft hive'], ['croft_egg', 'the croft coop'], ['hen_feather', 'the croft coop']]) src(id, { kind: 'croft', what });
  for (const s of [{ id: 'food_minnow', price: 14 }, { id: 'food_trout', price: 38 }, ...seedStock(), ...BOOK_SHOP]) src(s.id, { kind: 'vendor', what: `General Goods, ${s.price}g` });

  // ---- recipes: both ends
  for (const r of PLAYER_RECIPES) {
    if (r.outMat) src(r.outMat.id, { kind: 'recipe', what: `${r.id}${r.patron ? ' (secret)' : ''}`, skill: r.skill, level: r.level, secs: r.time / r.outMat.qty });
    for (const i of r.inputs) use(i.id, { kind: 'recipe', what: r.id, skill: r.skill, level: r.level });
  }
  const pool = MODULES['../../src/data/keepingpool.ts'].POOL_BUNDLES as { put: { id: string }; out: { id: string }; skill: SkillId }[];
  for (const b of pool) (src(b.out.id, { kind: 'find', what: 'the Keeping Pool' }), use(b.put.id, { kind: 'recipe', what: 'sunk in the Keeping Pool', skill: b.skill }));
  const smoke = MODULES['../../src/data/homestead.ts'].SMOKE_RECIPES as { raw: string; out: string; cook: number }[];
  for (const s of smoke) (src(s.out, { kind: 'croft', what: 'the croft smokehouse', skill: 'cooking', level: s.cook }), use(s.raw, { kind: 'recipe', what: 'the croft smokehouse', skill: 'cooking', level: s.cook }));

  // ---- uses
  for (const m of MATERIALS) {
    if (m.heal) use(m.id, { kind: 'eat', what: `heals ${m.heal}` });
    if (m.buff) use(m.id, { kind: 'eat', what: `${m.buff.stat} +${m.buff.value} for ${m.buff.dur}s` });
    if (m.mend) use(m.id, { kind: 'eat', what: `mends ${m.mend.pct}%` });
    if (m.edge) use(m.id, { kind: 'eat', what: `edge +${m.edge.value}%` });
  }
  for (const s of SNARE_KITS) use(s.id, { kind: 'gear', what: 'set at a warren', skill: 'trapping' });
  for (const b of BAITS) use(b.id, { kind: 'gear', what: 'baits a snare', skill: 'trapping' });
  for (const f of FUELS) use(f.id, { kind: 'gear', what: 'kiln fuel', skill: 'kilncraft' });
  if (MAT.ware_seedpot) use('ware_seedpot', { kind: 'gear', what: 'a seed sown in it has a head start', skill: 'cultivation' });
  for (const w of WARE_ROWS) if (!links[w.ware].uses.some((u) => u.what === w.row)) use(w.ware, { kind: 'recipe', what: w.row });
  for (const id of Object.keys(RECARVE_TROPHIES)) use(id, { kind: 'upgrade', what: 're-carves a talisman', skill: 'talismanry' });
  for (const id of [...MOTES, 'rift_ember']) use(id, { kind: 'upgrade', what: 'the Runestone Circle', skill: 'enchanting' });
  for (const s of SIGILS) use(s.id, { kind: 'gear', what: 'opens a stranger descent of the Hollow Stair', skill: 'combat' });
  for (const l of ALL_LORES) use(l.curio, { kind: 'shelf', what: 'the croft\'s curio shelf, the collector' });
  const asked = new Set<string>();
  for (const p of PATRONS) {
    for (const id of p.wants) (use(id, { kind: 'contract', what: `requests of ${p.name}` }), asked.add(id));
    for (const id of p.special) (use(id, { kind: 'contract', what: `commissions of ${p.name}` }), asked.add(id));
  }
  for (const c of CONTRACT_GOODS) if (!asked.has(c.mat)) use(c.mat, { kind: 'contract', what: 'contract board', skill: c.skill });
  for (const k of Object.values(GATHER_KINDS)) for (const id of k.wants) use(id, { kind: 'contract', what: `given at a ${k.name}` });
  for (const g of GRANARY_GOODS) use(g.mat, { kind: 'contract', what: 'the granary' });
  void SEASONAL_CALLS;

  // ---- quests: each asks once for each good it names
  const quests = MODULES['../../src/data/quests.ts'].QUESTS as QuestLike[];
  for (const q of quests) {
    const names = new Set<string>();
    // (the mark's node kind and a carry of motes name no good)
    eachGood(q, (id, path) => !/\.mark\.node$/.test(path) && names.add(id));
    for (const id of names) use(id, { kind: 'quest', what: `quest "${q.title}"`, level: q.band?.[0] });
  }

  // ---- the walked tables, and what nobody reads
  const unread: string[] = [];
  for (const [file, mod] of Object.entries(MODULES)) {
    const f = file.replace('../../src/', '').replace(/\.ts$/, '');
    for (const [name, v] of Object.entries(mod)) {
      if (!v || typeof v === 'function' || f.startsWith('data/book/')) continue; // (the shelves: read as the item book)
      const key = `${f} ${name}`;
      if (READ.has(key)) continue;
      const names = new Set<string>();
      eachGood(v, (id) => names.add(id));
      if (!names.size) continue;
      const how = WALKED[key];
      if (!how) unread.push(`${key}: ${[...names].slice(0, 5).join(', ')}`);
      else if (how !== '-') {
        const [end, kind, ...what] = how.split(':');
        for (const id of names) {
          if (end === 's') src(id, { kind: kind as SourceKind, what: what.join(':') });
          else use(id, { kind: kind as UseKind, what: what.join(':') });
        }
      }
    }
  }
  return { links, unread };
}

/** Uses that take a good out of the realm or turn it into something; selling and being asked for on a board do not count. */
export const realUses = (l: Links): Use[] => l.uses.filter((u) => (u.kind !== 'contract' || u.what.startsWith(ODD)) && u.kind !== 'sale');

/** The level a good is met at: the lowest of its sources that name one, else its tier's. */
export function levelOf(id: string, l: Links): number {
  const levels = l.sources.flatMap((s) => (s.level === undefined || s.kind === 'find' ? [] : [s.level]));
  return levels.length ? Math.min(...levels) : BANDS[Math.min(3, MAT[id].tier - 1)][0];
}

/** Where a good mainly comes from, first that has any: a node before a pocketful off a beast. */
const MAIN: readonly SourceKind[] = ['node', 'crop', 'trap', 'dig', 'recipe', 'season', 'monster', 'boss', 'disenchant', 'croft', 'vendor', 'find'];
export const mainSource = (l: Links): Source | undefined => MAIN.map((k) => l.sources.find((s) => s.kind === k)).find(Boolean);
/** The skill a good belongs to: its main source's. */
export function skillOf(l: Links): string {
  const s = mainSource(l);
  return s?.skill ?? (s?.kind === 'croft' ? 'croft' : s?.kind === 'season' ? 'seasons' : s?.kind === 'vendor' ? 'shop' : s?.kind === 'boss' ? 'combat' : 'finds');
}

/**
 * What is a kind's own: goods got from no other kind and by no other work (`own`), uniques only it carries (`own` too), and
 * goods no other beast leaves though a node, a bench or a shop gives them (`alone`).
 */
export function ownThings(d: MonsterDef, links: Record<string, Links>, among: readonly MonsterDef[] = ALL_KINDS): { own: string[]; alone: string[] } {
  const goods = d.drops.map((r) => r.id).filter((id) => !among.some((o) => o.id !== d.id && o.drops.some((r) => r.id === id)));
  const made = (id: string) => links[id].sources.some((s) => !['monster', 'boss', 'find'].includes(s.kind));
  const only = new Set(UNIQUES.filter((u) => u.regional === d.id).map((u) => u.id));
  if (d.carry && !among.some((o) => o.id !== d.id && o.carry === d.carry)) only.add(d.carry);
  return { own: [...goods.filter((id) => !made(id)), ...only], alone: goods.filter(made) };
}

/** The skills, other than the recipe's own, that its inputs mainly come through. */
export function skillsTouched(r: Pick<Recipe, 'inputs' | 'skill'>, links: Record<string, Links>): Set<string> {
  const out = new Set(r.inputs.map((i) => skillOf(links[i.id])));
  out.delete(r.skill);
  return out;
}

/** What the General Goods asks for what it sells. */
export const SHOP: Readonly<Record<string, number>> = Object.fromEntries([['food_minnow', 14], ['food_trout', 38], ...seedStock().map((s) => [s.id, s.price] as const), ...BOOK_SHOP.map((s) => [s.id, s.price] as const)]);
/** What it pays for a good over the counter (Game.matVendorPrice). */
export const counterPrice = (id: string): number => Math.max(1, Math.floor(MAT[id].baseValue * 0.35));

/**
 * The least coin one of each good can be had for with nothing but coin and a bench: the shop's price, or a recipe's inputs
 * all had that way (Infinity: it takes somebody's work out in the realm). Good for finding a loop that prints gold.
 */
export function coinCost(recipes: readonly Pick<Recipe, 'inputs' | 'outMat'>[] = PLAYER_RECIPES): Record<string, number> {
  const cost: Record<string, number> = Object.fromEntries(MATERIALS.map((m) => [m.id, SHOP[m.id] ?? Infinity]));
  for (let again = true, n = 0; again && n < 50; n++) {
    again = false;
    for (const r of recipes) {
      if (!r.outMat) continue;
      const c = r.inputs.reduce((s, i) => s + i.qty * cost[i.id], 0) / r.outMat.qty;
      if (c < cost[r.outMat.id] - 1e-9) (cost[r.outMat.id] = c), (again = true);
    }
  }
  return cost;
}

/** Goods from which, going round recipes, more of the same comes out than went in (byproducts of nothing). */
export function breeders(recipes: readonly Pick<Recipe, 'id' | 'inputs' | 'outMat'>[] = PLAYER_RECIPES): string[] {
  // the most of `to` one `from` can make when the rest of a recipe's inputs is free: a generous bound, so a clean pass is sure
  const edges = recipes.flatMap((r) => (r.outMat ? r.inputs.map((i) => ({ from: i.id, to: r.outMat!.id, k: r.outMat!.qty / i.qty })) : []));
  const out: string[] = [];
  for (const start of new Set(edges.map((e) => e.from))) {
    const best = new Map<string, number>([[start, 1]]);
    for (let n = 0; n < 12; n++) for (const e of edges) if (best.has(e.from)) {
      const v = best.get(e.from)! * e.k;
      if (e.to === start) {
        if (v > 1 + 1e-9 && !out.includes(start)) out.push(start);
      } else if (v > (best.get(e.to) ?? 0)) best.set(e.to, v);
    }
  }
  return out;
}

export { BASES, CROPS, DROP_HINTS, HURLER_HAUNTS, NESTS, SKILLS, UNIQUES, WARES, monsterStats };
