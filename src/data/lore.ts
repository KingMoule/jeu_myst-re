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
export const LORE_BY_CURIO: Record<string, LoreDef> = Object.fromEntries(LORES.map((l) => [l.curio, l]));
/** Each node kind's place in LORES (salts its curio rolls). */
export const LORE_INDEX: Record<string, number> = Object.fromEntries(LORES.map((l, i) => [l.node, i]));
export const CURIO_IDS: string[] = LORES.map((l) => l.curio);
export const isCurio = (id: string): boolean => !!LORE_BY_CURIO[id];

/** The gathering skills that keep lore, in the shelf's order (one row of four curios each). */
export const LORE_SKILLS: SkillId[] = ['logging', 'mining', 'fishing', 'herbalism'];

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
export const SHELF_SLOTS = [0, 8, 12, 16];
/** A trade's four curios all on the shelf: this much faster and this much more xp when gathering that trade (percent). */
export const SET_SPEED = 5;
export const SET_XP = 5;
/** Each trade's row on the shelf. */
export const SET_NAMES: Record<string, string> = {
  logging: 'Grain and Resin',
  mining: 'Stone and Star',
  fishing: 'Reed and Current',
  herbalism: 'Root and Bloom',
};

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
