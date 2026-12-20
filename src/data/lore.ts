import type { SkillId } from './skills';

/**
 * Gathering 2 (game/lore.ts): what the player knows of each kind of gathering node, apart from skill xp.
 * - Every harvest of a node kind adds one to its lore ("Pine lore"); four ranks, each a small perk for that kind only.
 * - Each kind has its curio: a rare find (bad-luck protected) that goes on the curio shelf under the croft's trophy
 *   wall, or to the collector at General Goods, or onto the order book (adventurers find and keep them too).
 * Node ids and curio ids are content ids (saved in `PlayerState.lore` and `HomesteadSave.shelf`): never rename them.
 */

export interface LoreDef {
  /** Gathering node kind (NODE_DEFS id). */
  node: string;
  /** "Pine lore". */
  name: string;
  /** Where the perk applies, in a sentence ("at pines"). */
  at: string;
  /** Where a find came from, in a sentence ("from the pines"). */
  from: string;
  /** The kind's curio (a material id). */
  curio: string;
  /** Gathering 3: the trade, for kinds that are not gathering nodes (crops and warrens; FIELD_LORES). */
  skill?: SkillId;
}

/** In skill order (logging, mining, fishing, herbalism), lowest tier first: the shelf's order too. */
export const LORES: LoreDef[] = [
  { node: 'tree_pine', name: 'Pine lore', at: 'at pines', from: 'the pines', curio: 'cur_sapbeetle' },
  { node: 'tree_oak', name: 'Oak lore', at: 'at oaks', from: 'an old oak', curio: 'cur_gall' },
  { node: 'tree_ash', name: 'Ashwood lore', at: 'at ashwoods', from: 'an ashwood', curio: 'cur_glowring' },
  { node: 'tree_iron', name: 'Ironbark lore', at: 'at ironbarks', from: 'an ironbark', curio: 'cur_bellnut' },
  { node: 'rock_copper', name: 'Copper lore', at: 'at copper veins', from: 'a copper vein', curio: 'cur_coin' },
  { node: 'rock_iron', name: 'Iron lore', at: 'at iron veins', from: 'an iron vein', curio: 'cur_lodestone' },
  { node: 'rock_cobalt', name: 'Cobalt lore', at: 'at cobalt veins', from: 'a cobalt vein', curio: 'cur_geode' },
  { node: 'rock_star', name: 'Starmetal lore', at: 'at starmetal veins', from: 'a starmetal vein', curio: 'cur_skyglass' },
  { node: 'fish_minnow', name: 'Shallows lore', at: 'in the shallows', from: 'the shallows', curio: 'cur_holestone' },
  { node: 'fish_trout', name: 'Trout lore', at: 'at trout runs', from: 'a trout run', curio: 'cur_lure' },
  { node: 'fish_pike', name: 'Deep-pool lore', at: 'at deep pools', from: 'a deep pool', curio: 'cur_signet' },
  { node: 'fish_glow', name: 'Glimmerwater lore', at: 'at glimmering water', from: 'the glimmering water', curio: 'cur_lanternscale' },
  { node: 'herb_dawnpetal', name: 'Dawnpetal lore', at: 'at dawnpetal patches', from: 'a dawnpetal patch', curio: 'cur_twinbloom' },
  { node: 'herb_mirewort', name: 'Mirewort lore', at: 'at mirewort clumps', from: 'a mirewort clump', curio: 'cur_mireshell' },
  { node: 'herb_emberthistle', name: 'Emberthistle lore', at: 'at emberthistles', from: 'an emberthistle', curio: 'cur_smoulderdown' },
  { node: 'herb_rimebell', name: 'Rimebell lore', at: 'at rimebell clusters', from: 'a rimebell cluster', curio: 'cur_glassbell' },
];
export const LORE_BY_NODE: Record<string, LoreDef> = Object.fromEntries(LORES.map((l) => [l.node, l]));

/**
 * Gathering 3: lore of the two slow trades, kept per crop (Cultivation: harvests from the field and the croft's garden)
 * and per kind of warren (Trapping: catches). `node` is the kind's key in `PlayerState.lore` (a crop id, or
 * `warren_<critter>`): content ids like the node ids, never renamed. `label` names the kind.
 */
export interface FieldLoreDef extends LoreDef {
  skill: 'cultivation' | 'trapping';
  label: string;
  /** Crop tier or warren tier (1..4). */
  tier: number;
}
export const FIELD_LORES: FieldLoreDef[] = [
  { node: 'crop_hearthroot', skill: 'cultivation', tier: 1, label: 'Hearthroot', name: 'Hearthroot lore', at: 'in hearthroot rows', from: 'a hearthroot row', curio: 'cur_rootdoll' },
  { node: 'crop_moonbarley', skill: 'cultivation', tier: 2, label: 'Moonbarley', name: 'Moonbarley lore', at: 'in moonbarley rows', from: 'the moonbarley', curio: 'cur_silverear' },
  { node: 'crop_cinderpepper', skill: 'cultivation', tier: 3, label: 'Cinderpepper', name: 'Cinderpepper lore', at: 'in cinderpepper rows', from: 'the cinderpeppers', curio: 'cur_warmpod' },
  { node: 'crop_frostgourd', skill: 'cultivation', tier: 4, label: 'Frostgourd', name: 'Frostgourd lore', at: 'in frostgourd rows', from: 'the frostgourd vines', curio: 'cur_iceheart' },
  { node: 'warren_thistlehog', skill: 'trapping', tier: 1, label: 'Thistlehog Warren', name: 'Thistlehog lore', at: 'at thistlehog warrens', from: 'a thistlehog warren', curio: 'cur_quillcrown' },
  { node: 'warren_mirevole', skill: 'trapping', tier: 2, label: 'Mirevole Burrow', name: 'Mirevole lore', at: 'at mirevole burrows', from: 'a mirevole burrow', curio: 'cur_volehoard' },
  { node: 'warren_smoulderfox', skill: 'trapping', tier: 3, label: 'Smoulderfox Den', name: 'Smoulderfox lore', at: 'at smoulderfox dens', from: 'a smoulderfox den', curio: 'cur_cinderwhisker' },
  { node: 'warren_rimeowl', skill: 'trapping', tier: 4, label: 'Rimeowl Roost', name: 'Rimeowl lore', at: 'at rimeowl roosts', from: 'a rimeowl roost', curio: 'cur_rimeegg' },
];
/** A crop's lore (by crop id) and a warren tier's (by tier). */
export const CROP_LORE: Record<string, FieldLoreDef> = Object.fromEntries(FIELD_LORES.filter((l) => l.skill === 'cultivation').map((l) => [l.node, l]));
export const WARREN_LORE: Record<number, FieldLoreDef> = Object.fromEntries(FIELD_LORES.filter((l) => l.skill === 'trapping').map((l) => [l.tier, l]));
/** Every kind that keeps lore, gathering nodes first: the shelf's order. */
export const ALL_LORES: LoreDef[] = [...LORES, ...FIELD_LORES];
export const LORE_BY_KIND: Record<string, LoreDef> = Object.fromEntries(ALL_LORES.map((l) => [l.node, l]));
export const LORE_BY_CURIO: Record<string, LoreDef> = Object.fromEntries(ALL_LORES.map((l) => [l.curio, l]));
/** Each kind's place in ALL_LORES (salts its curio rolls; the gathering kinds keep their Gathering 2 places). */
export const LORE_INDEX: Record<string, number> = Object.fromEntries(ALL_LORES.map((l, i) => [l.node, i]));
export const CURIO_IDS: string[] = ALL_LORES.map((l) => l.curio);
export const isCurio = (id: string): boolean => !!LORE_BY_CURIO[id];

/** The gathering skills that keep lore, in the shelf's order (one row of four curios each). */
export const LORE_SKILLS: SkillId[] = ['logging', 'mining', 'fishing', 'herbalism'];
/** Gathering 3: the slow trades that keep lore, after them on the shelf. */
export const FIELD_SKILLS: SkillId[] = ['cultivation', 'trapping'];
export const SHELF_SKILLS: SkillId[] = [...LORE_SKILLS, ...FIELD_SKILLS];

/** Harvests of one kind needed for each rank (index = rank) and what each rank is called. */
export const LORE_AT = [0, 30, 150, 500, 1500];
export const LORE_RANK_NAMES = ['Unversed', 'Acquainted', 'Practised', 'Seasoned', 'Steeped'];
export const LORE_MAX = LORE_AT.length - 1;
export const LORE_COLOR = '#d8c890';

/** Rank 1 and up: faster harvests of that kind (percent, added to gathering speed). */
export const LORE_SPEED = 6;
/** Rank 2 and up: chance of a double harvest (percent, added to the double-harvest chance). */
export const LORE_DOUBLE = 5;
/** Rank 3 and up: chance a harvest spends nothing from the node. */
export const LORE_SPARE = 0.1;
/** Rank 4: curios turn up half again as often, and a node of that kind you exhaust comes back a fifth sooner. */
export const LORE_CURIO_MUL = 1.5;
export const LORE_RESPAWN = 0.8;

/** What each rank adds, in a line ({at} where it applies). Index = rank. */
export const LORE_PERKS = [
  '',
  `+${LORE_SPEED}% gathering speed {at}`,
  `+${LORE_DOUBLE}% chance of a double harvest {at}`,
  `${Math.round(LORE_SPARE * 100)}% chance a harvest {at} spends nothing from the node`,
  `Curios turn up half again as often {at}, and what you exhaust there comes back a fifth sooner`,
];

/** The player's chance of the kind's curio per harvest, by lore rank (rank 4 includes LORE_CURIO_MUL). */
export const CURIO_CHANCE = [1 / 320, 1 / 290, 1 / 260, 1 / 230, LORE_CURIO_MUL / 230];
/** Bad-luck protection: this many harvests of a kind without its curio, and the next one turns it up. */
export const CURIO_PITY = 800;
/** An adventurer's chance per harvest (the realm's many gatherers share the woods and the water). */
export const AGENT_CURIO = 1 / 1400;

/** The curio shelf under the trophy wall: curios it holds, by the wall's level (index = level). */
export const SHELF_SLOTS = [0, 8, 16, 24, 24];
/** A trade's four curios all on the shelf: this much faster and this much more xp when gathering that trade (percent). */
export const SET_SPEED = 5;
export const SET_XP = 5;
/** Each trade's row on the shelf. */
export const SET_NAMES: Record<string, string> = {
  logging: 'Grain and Resin',
  mining: 'Stone and Star',
  fishing: 'Reed and Current',
  herbalism: 'Root and Bloom',
  cultivation: 'Furrow and Sheaf',
  trapping: 'Burrow and Roost',
};

// ------------------------------------------------------------------ Gathering 3: the slow trades
/** Harvests (Cultivation) or catches (Trapping) of one kind needed for each rank: a crop ripens in minutes to hours. */
export const FIELD_LORE_AT: Record<string, number[]> = { cultivation: [0, 8, 30, 90, 240], trapping: [0, 25, 100, 300, 800] };
/** What one counts as, in a sentence. */
export const FIELD_UNIT: Record<string, string> = { cultivation: 'harvests', trapping: 'catches' };
/** Cultivation lore: rank 1 a head start for what you plant (the share of its growing time already done; rank 4 doubles it). */
export const CROP_HEAD_START = 0.1;
/** Rank 2: chance of one more crop per harvest. */
export const CROP_EXTRA = 0.2;
/** Rank 3: added to the crop's chance of a seed back. */
export const CROP_SEED_BACK = 0.15;
/** Trapping lore: the rare critter's chance, multiplied (index = rank). */
export const WARREN_RARE = [1, 1.25, 1.25, 1.5, 1.5];
/** Rank 2: chance of one more good per catch. */
export const WARREN_EXTRA = 0.15;
/** Rank 4: Trapping xp from catches there (percent, added). */
export const WARREN_XP = 10;
/** A full row: Cultivation's head start (added), Trapping's rare chance (multiplied); both rows also give SET_XP. */
export const SET_HEAD_START = 0.05;
export const SET_RARE = 1.1;
export const FIELD_PERKS: Record<string, string[]> = {
  cultivation: [
    '',
    `Seeds sown {at} get a head start: ripe ${Math.round(CROP_HEAD_START * 100)}% sooner`,
    `+${Math.round(CROP_EXTRA * 100)}% chance of one more crop per harvest {at}`,
    `+${Math.round(CROP_SEED_BACK * 100)}% chance a harvest {at} gives a seed back`,
    `Curios turn up half again as often {at}, and seeds sown there ripen a further ${Math.round(CROP_HEAD_START * 100)}% sooner`,
  ],
  trapping: [
    '',
    `Rare critters walk into your snares {at} ${Math.round((WARREN_RARE[1] - 1) * 100)}% more often`,
    `+${Math.round(WARREN_EXTRA * 100)}% chance of one more good per catch {at}`,
    `Rare critters turn up ${Math.round((WARREN_RARE[3] - 1) * 100)}% more often {at}`,
    `Curios turn up half again as often {at}, and catches there teach ${WARREN_XP}% more`,
  ],
};
/** The player's curio chance per harvest or catch, by rank (rank 4 includes LORE_CURIO_MUL), and the bad-luck cap. */
export const FIELD_CURIO_CHANCE: Record<string, number[]> = {
  cultivation: [1 / 60, 1 / 54, 1 / 48, 1 / 42, LORE_CURIO_MUL / 42],
  trapping: [1 / 140, 1 / 125, 1 / 110, 1 / 95, LORE_CURIO_MUL / 95],
};
export const FIELD_CURIO_PITY: Record<string, number> = { cultivation: 150, trapping: 350 };
/** An adventurer's chance per harvest of the commons rows, or per catch on a trap line. */
export const AGENT_FIELD_CURIO: Record<string, number> = { cultivation: 1 / 180, trapping: 1 / 400 };
/** Goods an adventurer's harvest of the commons rows, or a catch on their line, comes to (for the curio chance). */
export const AGENT_FIELD_PER: Record<string, number> = { cultivation: 5, trapping: 1.5 };

/** The collector at General Goods pays this share of a curio's worth (the plain vendor pays 35%). */
export const COLLECTOR_SHARE = 0.6;
export const COLLECTOR_NAME = 'Odile Marrow';

/** Adventurers who keep a curio of their own: gatherers with this much gold, and anyone with the second. */
export const CURIO_WANT_GOLD = 600;
export const CURIO_RICH_GOLD = 3000;

/** Realm-wide seconds between two adventurers' lines about a curio (live play only). */
export const CURIO_CHAT_GAP = 150;
/** An adventurer's line on a real find ({curio} its name, {from} where). */
export const CURIO_LINES = [
  "pulled a {curio} out of {from}. it's going on my mantel. or the Trading Post",
  '{curio}! from {from}! weeks of this and finally',
  'anyone collect curios? just found a {curio} at {from}',
  '{from} gave up a {curio} today. my gran always said that means luck',
  "found a {curio}. nobody tell Odile at General Goods, I want to see what it fetches on the book",
];
/** Gathering 3: the same from the rows and the trap lines. */
export const FIELD_CURIO_LINES = [
  'found a {curio} in {from}. the strangest things turn up out there',
  '{curio} out of {from}! shelf or Trading Post, not sure yet',
  'anyone want a {curio}? turned up in {from} this morning',
  "a {curio}, from {from}. Odile at General Goods will want a look at this",
];
