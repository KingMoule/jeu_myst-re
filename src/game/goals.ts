import { FIRST_CLAY, FIRST_LOGS as FIRE_LOGS, inPine } from '../data/kiln';
import { KILN_OPEN, whenKiln } from '../data/kilnopen';
import { mine } from './actor';
import type { Game } from './game';
import { bagSize, countMat } from './inventory';
import { beaconLit, lanternLit, placeFound } from './places';
import { outpostFound } from './outpost';
import { CLAIM_COST } from '../data/homestead';
import { INV_SIZE, totalLevel } from './state';
import { PACK_STEP } from '../data/leather';
import { RECIPES } from '../data/recipes';
import { bestLoreRank } from './lore';

export interface Goal {
  id: string;
  title: string;
  hint: string;
  reward: number;
  requires?: string;
  /**
   * Where the goals panel shows it: right after this goal (the guided path). Saves keep finished goal ids, so new
   * goals are appended to GOALS and slotted into the path here instead of reordering the list. Missing: its own place.
   */
  after?: string;
  check: (g: Game) => boolean;
  /** The goals panel's count ("3/6"), for a goal whose words name a number: how many so far (read-only), and of how many. */
  count?: (g: Game) => number;
  of?: number;
  /** Instead of `count`, for a goal that gathers more than one thing: the count as it is written, or null. */
  tally?: (g: Game) => string | null;
}

/** Blocks a player lays on the Brindle Waystone for the First Course (said in its hint). */
export const FIRST_COURSE_BLOCKS = 10;
const HERBS = ['herb_dawnpetal', 'herb_mirewort', 'herb_emberthistle', 'herb_rimebell'];
const TALISMAN_SLOTS = ['ring', 'amulet'] as const;
const lvl = (g: Game, s: Parameters<Game['level']>[0]) => g.level(s);
const has = (id: string) => (g: Game) => countMat(g.p.inv, id);
/** The first pines: what the planks (two logs each) then take, so nobody walks back for the last log. */
const FIRST_LOGS = 6;
/** The first vein's worth: ten bars, which teach enough Smithing for a Copper Sword and leave the bars for it. */
const FIRST_ORE = 20;
/** Fights won, the first three slimes included, before the woods are asked for: Combat 2, and the habit of eating. */
const FIRST_FIGHTS = 12;
/** Cooking xp of one Grilled Minnow (recipes.ts cook_1): the first meal is counted in fish, not in levels. */
const MINNOW_XP = 10;
/** Gear of the player's own forging, worn or in the bags. */
const FORGED = new Set(RECIPES.filter((r) => r.station === 'forge' && r.outGear).map((r) => r.outGear!.base));
const forged = (g: Game) =>
  [...Object.values(g.p.equip), ...g.p.inv.map((e) => (e?.kind === 'item' ? e.item : null))].some((it) => !!it && it.crafter === g.p.name && FORGED.has(it.base));

/** The first firing: the clay and the logs brought (oak and pitchwood count for the heat in them), until the ware is in the fire. */
function fireTally(g: Game): string {
  if (g.p.kiln?.w || g.p.kiln?.b?.length) return 'in the fire';
  const logs = inPine((id) => countMat(g.p.inv, id));
  return `Logs ${Math.min(FIRE_LOGS, logs)}/${FIRE_LOGS} · Clay ${Math.min(FIRST_CLAY, countMat(g.p.inv, 'clay_red'))}/${FIRST_CLAY}`;
}

/** A light guided path for new players. Each goal unlocks the next in its chain. */
export const GOALS: Goal[] = [
  { id: 'chop', title: 'First Timber', hint: 'Click a Pine Tree outside the town walls to chop it. Get 6 Pine Logs.', reward: 15, check: (g) => countMat(g.p.inv, 'log_pine') >= FIRST_LOGS || g.p.stats.gathered >= 10, count: has('log_pine'), of: FIRST_LOGS },
  { id: 'slime', title: 'Pest Control', hint: 'Click a slime to attack it: they only hit back. Defeat 3 monsters. When hurt, press Q (or click the 🍗 slot) to eat.', reward: 20, requires: 'chop', check: (g) => g.p.stats.kills >= 3, count: (g) => g.p.stats.kills, of: 3 },
  { id: 'post', title: 'The Trading Post', hint: 'Click the Trading Post, the north-west building in town, then pick any good in its list to see its price. Adventurers trade everything there.', reward: 10, requires: 'slime', check: (g) => (g.p.stats.priced ?? 0) >= 1 },
  { id: 'fish', title: 'Gone Fishing', hint: 'Fish at the pond south-west of town. Catch 5 Raw Minnows.', reward: 20, requires: 'post', check: (g) => countMat(g.p.inv, 'fish_minnow') >= 5 || lvl(g, 'fishing') >= 3, count: has('fish_minnow'), of: 5 },
  { id: 'cook', title: 'Hot Meal', hint: 'Cook 5 Raw Minnows at the Hearth (south-west building). Eating them mends you.', reward: 20, requires: 'fish', check: (g) => (g.p.xp.cooking ?? 0) >= 5 * MINNOW_XP, count: (g) => Math.floor((g.p.xp.cooking ?? 0) / MINNOW_XP), of: 5 },
  // side path (alchemy): unlocks after the Hearth goal and runs alongside the main path
  { id: 'herbs', title: 'Green Fingers', hint: 'Pick wild Dawnpetal patches outside town. Gather 5 herbs.', reward: 20, requires: 'cook', check: (g) => HERBS.reduce((s, id) => s + countMat(g.p.inv, id), 0) >= 5 || lvl(g, 'herbalism') >= 3, count: (g) => HERBS.reduce((s, id) => s + countMat(g.p.inv, id), 0), of: 5 },
  { id: 'brew', title: 'First Brew', hint: 'Brew a Mending Tonic from Dawnpetals at the Alembic in town.', reward: 30, requires: 'herbs', check: (g) => (g.p.xp.alchemy ?? 0) > 0 },
  { id: 'quaff', title: 'Bottoms Up', hint: 'Let a slime scratch you. Then press E (or click the 🧪 slot) to drink your tonic.', reward: 25, requires: 'brew', check: (g) => (g.p.stats.quaffs ?? 0) >= 1 },
  { id: 'mine', title: 'Into the Rock', hint: 'Mine Copper Veins outside town. 20 Copper Ore is enough for a first blade.', reward: 30, requires: 'cook', check: (g) => countMat(g.p.inv, 'ore_copper') >= FIRST_ORE || lvl(g, 'mining') >= 3, count: has('ore_copper'), of: FIRST_ORE },
  { id: 'smelt', title: 'Heat and Hammer', hint: 'Smelt your Copper Ore into bars at the Forge (north-east): 8 teach you enough to forge a Copper Sword from 2 more.', reward: 40, requires: 'mine', check: (g) => lvl(g, 'smithing') >= 4 || forged(g) },
  { id: 'gear', title: 'Dressed for Trouble', hint: 'Wear gear in at least 5 equipment slots.', reward: 50, requires: 'smelt', check: (g) => Object.values(g.p.equip).filter(Boolean).length >= 5, count: (g) => Object.values(g.p.equip).filter(Boolean).length, of: 5 },
  { id: 'disenchant', title: 'Unmaking', hint: 'Break an unwanted piece of gear into motes at the Runestone Circle in town.', reward: 40, requires: 'gear', check: (g) => lvl(g, 'enchanting') >= 2 },
  { id: 'repair', title: 'Patched Up', hint: 'Worn gear loses its edge. Repair it at General Goods in town.', reward: 40, requires: 'disenchant', check: (g) => (g.p.stats.repairs ?? 0) >= 1 },
  { id: 'c10', title: 'Seasoned', hint: 'Reach Combat level 10.', reward: 120, requires: 'gear', check: (g) => lvl(g, 'combat') >= 10 },
  { id: 'mire', title: 'Into the Mire', hint: 'The Mirefen lies beyond the Greenwood. Reach Combat 15 and kill something there.', reward: 200, requires: 'c10', check: (g) => lvl(g, 'combat') >= 15 && g.world.zoneAt(g.p.x, g.p.y) === 2 },
  { id: 'rift', title: 'Through the Tear', hint: 'Rifts tear open across the realm. Help defeat a Rift guardian.', reward: 300, requires: 'mire', check: (g) => g.p.stats.rifts >= 1 },
  { id: 'colossus', title: 'Giant Slayer', hint: 'When a colossus wakes somewhere in the realm, join the fight and earn a share of its spoils.', reward: 300, requires: 'mire', check: (g) => (g.p.stats.worldBosses ?? 0) >= 1 },
  { id: 'heartbrew', title: 'A Second Pulse', hint: 'Get a Heartbeat Cordial: brew one from a Colossus Heartstone at the Alembic (Alchemy 48), or buy one at the Trading Post.', reward: 400, requires: 'colossus', check: (g) => countMat(g.p.inv, 'pot_heartbrew') > 0 || (g.p.tonics ?? []).some((t) => t.id === 'pot_heartbrew') },
  { id: 'rich', title: 'Merchant Prince', hint: 'Hold 10,000 gold at once.', reward: 500, requires: 'rift', check: (g) => g.p.gold >= 10000 },
  { id: 'total100', title: 'Jack of All Trades', hint: 'Reach a total level of 100.', reward: 1000, requires: 'rich', check: (g) => totalLevel(g.p.xp) >= 100 },
  // (the order a new character walks: the planks before the sale, which would take their logs; and the Old Lookout with all
  // that lies past it only once they carry a blade of their own: beasts and bandits out there fell whoever comes with less)
  // First hours 2: more of the realm in the first hour (skills, the market, the Greenwood's places), small rewards
  { id: 'sell', title: 'A Little Coin', hint: "Sell something you don't need: General Goods pays at once, the Trading Post pays better when a buyer bites.", reward: 15, requires: 'post', after: 'post', check: (g) => (g.p.stats.sales ?? 0) >= 1 || g.p.stats.goldEarned >= 5000 },
  { id: 'plank', title: 'Plank by Plank', hint: 'Saw Pine Logs into planks at the Workbench (east side of town). Make 3 Pine Planks.', reward: 20, requires: 'chop', after: 'slime', check: (g) => countMat(g.p.inv, 'plank_pine') >= 3 || lvl(g, 'woodcraft') >= 2, count: has('plank_pine'), of: 3 },
  // (a fighting lesson before the woods: at Combat 1 a boar wins, and nobody has yet asked them to use what they forged; whoever has
  // climbed the Lookout already is past it, and keeps their place in the list)
  { id: 'steel', title: 'Breaking It In', hint: `Click your new sword in your bags to wear it, then try it on the slimes outside town. Defeat ${FIRST_FIGHTS} monsters in all, and press Q (or click the 🍗 slot) to eat when hurt.`, reward: 25, requires: 'smelt', after: 'smelt', check: (g) => g.p.stats.kills >= FIRST_FIGHTS || g.p.goalsDone.includes('lookout'), count: (g) => g.p.stats.kills, of: FIRST_FIGHTS },
  // Kilncraft: the first errand that ends at a fire, close to town, between the first blade's lesson and the woods
  ...whenKiln<Goal>([
    { id: 'fire', title: 'By the Colour of It', hint: "Chop 8 Pine Logs, dig 8 Red Clay where the bank is cut open by the water, and fire a flask at the Kiln in the Mason's Yard.", reward: 30, requires: 'brew', after: 'steel', check: (g) => (g.p.kiln?.n ?? 0) >= 1, tally: fireTally },
  ]),
  { id: 'lookout', title: 'A View of the Greenwood', hint: 'Climb the Old Lookout in the woods outside town and see what the forest is hiding. A red rag on a stake means something out there hunts: stay on this side of it.', reward: 25, requires: 'cook', after: 'steel', check: (g) => placeFound(g, 'gw_lookout') },
  { id: 'cache', title: "The Poacher's Sack", hint: 'Someone hid a sack in a hollow stump in the Greenwood. Find it before anyone else does.', reward: 20, requires: 'lookout', after: 'lookout', check: (g) => placeFound(g, 'gw_cache') },
  { id: 'seeds', title: 'Seeds in the Ground', hint: 'Plant Hearthroot Seeds on the Tilled Field north of town (General Goods sells more). Crops grow while you are away.', reward: 20, requires: 'cook', after: 'cache', check: (g) => (g.p.plots ?? []).some(Boolean) || lvl(g, 'cultivation') >= 2 },
  { id: 'snare', title: 'Snares and Warrens', hint: 'Set a snare at a Thistlehog Warren in the Greenwood. It fills with catches even while you are away.', reward: 20, requires: 'cook', after: 'seeds', check: (g) => (g.p.snares ?? []).length > 0 || lvl(g, 'trapping') >= 2 },
  { id: 'cairn', title: 'Stones for the Road', hint: "Lay a stone on the Wayfarer's Cairn by the road. Travellers say it keeps the road safe, once a day.", reward: 15, requires: 'lookout', after: 'quaff', check: (g) => placeFound(g, 'gw_cairn') },
  { id: 'rootgrubber', title: 'The Old Boar', hint: 'Old Rootgrubber sleeps in a wallow in the Greenwood. Reach Combat 6, pack some food, then go and wake him.', reward: 40, requires: 'lookout', after: 'smelt', check: (g) => placeFound(g, 'gw_den') },
  { id: 'stair', title: 'Down the Hollow Stair', hint: 'The Hollow Stair winds down into the dark just east of town. Reach depth 2.', reward: 60, requires: 'gear', after: 'repair', check: (g) => (g.p.deepest ?? 0) >= 2 },
  // Talismanry: Rough Hide drops from the Greenwood's boars, so the Trophy Lodge comes up beside the Old Boar's hunt
  { id: 'talisman', title: 'Trophy Carver', hint: 'Thornback Boars drop Rough Hide. Carve 2 into a Hidebound Band at the Trophy Lodge, outside the west gate.', reward: 40, requires: 'smelt', after: 'rootgrubber', check: (g) => (g.p.xp.talismanry ?? 0) > 0 },
  { id: 'virtue', title: 'Worn Virtue', hint: "Wear a talisman you carved yourself: each one keeps its trophy's virtue. Rings and amulets have their own slots.", reward: 60, requires: 'talisman', after: 'talisman', check: (g) => TALISMAN_SLOTS.some((s) => !!g.p.equip[s]?.virtue && g.p.equip[s]!.crafter === g.p.name) },
  // First hours 3: the outer zones' places, slotted in where a mid-level character first walks into those zones
  { id: 'ferryman', title: "The Ferryman's Satchel", hint: 'A half-sunk skiff lies by the water somewhere in the Mirefen. See what its ferryman left aboard.', reward: 60, requires: 'mire', after: 'mire', check: (g) => placeFound(g, 'mf_skiff') },
  // First hours 5: the Stilt Lantern, out in the fen's far reaches, after the ferryman's satchel
  { id: 'lantern', title: 'A Light in the Fen', hint: 'A dead lantern stands on stilts in the far reaches of the Mirefen. Find it and light it again: it takes three days of work and a few handfuls of Mirewort.', reward: 120, requires: 'mire', after: 'ferryman', check: (g) => lanternLit(g) },
  { id: 'embers', title: 'Reading the Embers', hint: 'Somewhere in the Ashen Reach a smith\'s forge still smoulders. Find it and read its embers (Combat 27+ advised).', reward: 120, requires: 'mire', after: 'colossus', check: (g) => placeFound(g, 'ar_forge') },
  { id: 'beacon', title: 'The Last Beacon', hint: 'A cold signal beacon stands on a hill somewhere in the Ashen Reach. Find it and light it again: it will want Ashwood Logs, and a live Cinder Core from the beasts of the Reach.', reward: 150, requires: 'mire', after: 'embers', check: (g) => beaconLit(g) },
  // Outpost 1: the stockade out in the Mirefen, once the fen is open to the player
  { id: 'outpost', title: 'Stakes in the Fen', hint: 'Adventurers keep a stockade out in the Mirefen, at the end of a road from town. Find Sallowmere Stockade and walk in through its gate.', reward: 80, requires: 'mire', after: 'mire', check: (g) => outpostFound(g) },
  // Caravans 2: the trade caravans also run the stockade's road; walk with one (or fight off its raiders) all the way home
  { id: 'caravan', title: 'Wagon Guard', hint: 'A trade caravan musters at the town gate about every half hour (see chat), some for Sallowmere Stockade. Walk beside it or fight off raiders until it is home safe.', reward: 100, requires: 'outpost', after: 'outpost', check: (g) => (g.p.stats.caravans ?? 0) >= 1 },
  // Caravans 3: call a caravan of your own from the Trading Post's caravan board and see its cargo to the stockade
  { id: 'sponsor', title: 'Caravan Patron', hint: "At the Trading Post's Caravan tab (or the stockade's factor), pay the drovers and pick a cargo the realm wants. Walk with your wagon to Sallowmere Stockade.", reward: 90, requires: 'caravan', after: 'caravan', check: (g) => (g.p.stats.sponsored ?? 0) >= 1 },
  // Homestead 1: a plot of your own outside the walls, once you can saw planks, smelt bars and hold your own (Combat 10)
  { id: 'claim', title: 'A Place of Your Own', hint: `Thistledown Croft, an overgrown plot outside the walls, has no owner. Walk out to it and buy the claim (${CLAIM_COST} gold).`, reward: 60, requires: 'c10', after: 'c10', check: (g) => !!mine(g).homestead },
  // Leatherwork: the hides piling up from the hunt go to the Tannery, after the Lodge's first carvings
  { id: 'tan', title: 'Hides to Leather', hint: 'Rough Hide cures into leather at the Tannery, outside the north wall. Cure some Barktan Leather: 3 Rough Hide and a Pine Log for the bark make 2.', reward: 40, requires: 'smelt', after: 'virtue', check: (g) => (g.p.xp.leatherwork ?? 0) > 0 },
  { id: 'satchel', title: 'Room to Carry', hint: 'Sew a Hide Satchel onto your pack at the Tannery (6 Barktan Leather, 2 Pine Planks, Leatherwork 2): eight more slots in your bags.', reward: 60, requires: 'tan', after: 'tan', check: (g) => bagSize(g.p.inv) >= INV_SIZE + PACK_STEP },
  { id: 'raise', title: 'Raise the Rafters', hint: 'Build something on your croft: planks from the Workbench, bars from the Forge, hides from the hunt. A storehouse, a smokehouse, a cottage or a trophy wall.', reward: 80, requires: 'claim', after: 'claim', check: (g) => Object.values(mine(g).homestead?.lv ?? {}).some((v) => (v ?? 0) > 0) },
  // Monsters 6: the Greenwood's kites teach the dive: a marked ring, then a window to strike while it is grounded
  { id: 'pinion', title: 'Feathers in the Wind', hint: 'Bramblekites nest out in the Greenwood. When one circles you and marks a ring, step out of it, then strike while it is on the ground. Bring home 3 Kite Pinions.', reward: 30, requires: 'slime', after: 'rootgrubber', check: (g) => countMat(g.p.inv, 'kite_pinion') >= 3, count: has('kite_pinion'), of: 3 },
  // Gathering 2: every kind of node keeps its own lore (lore.ts); thirty harvests of one kind earn its first rank
  { id: 'lore', title: 'Knowing the Grain', hint: 'Every kind of tree, vein, water and herb keeps its own lore, apart from your skill. Harvest one kind 30 times (the Pine Trees outside town will do) to earn its first rank. Your Marchbook keeps the count.', reward: 25, requires: 'chop', after: 'seeds', check: (g) => bestLoreRank(g.p) >= 1, count: (g) => Math.max(0, ...Object.values(g.p.lore?.n ?? {})), of: 30 },
  // Homestead 2: the croft's kitchen garden, once something stands on it
  { id: 'kitchen', title: 'Kitchen Garden', hint: 'The old beds in your croft are tilled again. Sow seeds there (General Goods sells them) and harvest when they ripen. Spare produce can go on a stall by the gate.', reward: 60, requires: 'raise', after: 'raise', check: (g) => (mine(g).homestead?.grown ?? 0) >= 1 },
  // Homestead 3: a beehive beside the garden (the garden's blooms speed the bees)
  { id: 'skep', title: 'Keeper of the Skep', hint: 'Set up a beehive in the Garden tab (planks, dawnpetals, gold, Cultivation 8). Bees work while you are away, faster with beds sown. Take the honey once.', reward: 80, requires: 'kitchen', after: 'kitchen', check: (g) => (mine(g).homestead?.honey ?? 0) >= 1 },
  // Stonewright 2: the first shared work, at the Mason's Yard (works.ts)
  { id: 'firstcourse', title: 'First Course', hint: "Cut fieldstone at a crag, dress it at the Mason's Yard east of town and lay 10 blocks on the Brindle Waystone there. Each finished course helps everyone, for good; a finished work still takes stone.", reward: 50, requires: 'mine', after: 'satchel', check: (g) => (mine(g).works?.mine.wk_brindle_way ?? 0) >= FIRST_COURSE_BLOCKS },
  // Homestead 4: a hen coop in the yard's corner (the garden's rows feed the hens)
  { id: 'coop', title: 'Straw and Feathers', hint: 'Build a hen coop in the Garden tab (planks, hearthroot, gold, Cultivation 10). Hens lay while you are away, faster with beds sown. Collect the eggs once.', reward: 90, requires: 'skep', after: 'skep', check: (g) => (mine(g).homestead?.eggs ?? 0) >= 1 },
];

/** GOALS in the order the guided path shows them: each goal, then those slotted in `after` it (in list order). */
export const GOAL_ORDER: Goal[] = (() => {
  const out: Goal[] = [];
  const ids = new Set(GOALS.map((x) => x.id));
  const put = (x: Goal) => {
    if (out.includes(x)) return;
    out.push(x);
    for (const y of GOALS) if (y.after === x.id) put(y);
  };
  for (const x of GOALS) if (!x.after || !ids.has(x.after)) put(x);
  return out;
})();

/**
 * Goals that cannot be done on the server's realm yet (a chunked world): no warren, stockade or caravan there,
 * and the Hollow Stair, the rifts, the colossi and the Last Beacon's fire are not open. Never shown as the next goal
 * there, and what follows one opens without it. Take an id out when its system arrives: nothing is saved.
 */
export const REALM_CLOSED_GOALS: ReadonlySet<string> = new Set([
  'snare', 'stair', 'outpost', 'caravan', 'sponsor', 'rift', 'colossus', 'heartbrew', 'beacon',
]);

/**
 * Hints that name a place of the solo town, as the realm's capital needs them said (data/towns/brindlehollow.ts), and the
 * resident who helps there. The building is always named too: most of them are home at Night.
 */
export const GOAL_TEXT_REALM: Readonly<Record<string, string>> = {
  post: 'Click the Trading Post on the Cartmarket, west of the well, then pick any good in its list to see its price. By day, Sabeth Crane at its door says what sells.',
  plank: 'Saw Pine Logs into 3 Pine Planks at the Workbench, south-east of the well. Each plank takes 2 logs.',
  sell: "Sell something: a plank will do. Click it in your bags at General Goods, which pays at once, or ask Sabeth at the Trading Post what buyers want.",
  lore: 'Harvest one kind 30 times (pines will do). Your Marchbook counts.',
  cook: 'Cook 5 Raw Minnows at the Hearth, south-west of the well. Mother Ressa is at its door.',
  brew: 'Brew a Mending Tonic from Dawnpetals at the Alembic, in the north-east of town. By day, Dorcas Venn is at its door.',
  smelt: 'Smelt your Copper Ore into bars at the Forge in Bell Yard, east of the well: 8 teach you enough to forge a Copper Sword from 2 more. By day, Hilde Toll is at its door.',
  fish: 'Fish the stream outside Levels Gate, south-west of town. Catch 5 Raw Minnows.',
  steel: `Click your new sword in your bags to wear it, then try it on the slimes outside the walls. Defeat ${FIRST_FIGHTS} monsters in all, and press Q (or click the 🍗 slot) to eat when hurt.`,
  lookout: 'Keep food on you and climb the Old Lookout, in the woods south-east of town. A red rag on a stake means something out there hunts: stay on this side of it.',
  cache: "Someone hid a sack in a hollow stump, north-east of town. Bandits camp in those woods, past the red rags: keep to this side, and eat when hurt.",
  seeds: 'Plant Hearthroot Seeds on the Tilled Field by the north street (General Goods sells more). Crops grow while you are away.',
  claim: `Thistledown Croft, an overgrown plot outside the south wall, has no owner yet. Walk out to it and buy the claim (${CLAIM_COST} gold).`,
  talisman: 'Thornback Boars drop Rough Hide. Carve 2 into a Hidebound Band at the Trophy Lodge, up on Highside in the north-west of town.',
  tan: 'Rough Hide cures into leather at the Tannery, at the end of Sawyers\' Way, past the Workbench. Cure some Barktan Leather: 3 Rough Hide and a Pine Log for the bark make 2.',
  firstcourse: "Cut fieldstone at a crag, dress it into blocks at the Mason's Yard on the east side of town, and lay 10 blocks on the Brindle Waystone there. Every finished course helps everyone, for good.",
  ...(KILN_OPEN && { fire: 'Chop 8 Pine Logs, dig 8 Red Clay where the bank is cut open by the water, and fire a flask at the Kiln on Axle Street.' }),
};
const REALM_GOALS: ReadonlyMap<string, Goal> = new Map(GOALS.filter((x) => GOAL_TEXT_REALM[x.id]).map((x) => [x.id, { ...x, hint: GOAL_TEXT_REALM[x.id] }]));
/** A goal as its realm tells it. */
export const goalText = (x: Goal, realm: boolean): Goal => (realm && REALM_GOALS.get(x.id)) || x;

/** How far along, as the goals panel counts it beside the title: "3/6"; null for a goal with nothing to count. */
export function goalTally(g: Game, x: Goal): string | null {
  if (x.tally) return x.tally(g);
  if (!x.count || !x.of) return null;
  return `${Math.min(x.of, Math.max(0, x.count(g)))}/${x.of}`;
}

const BY_ID = new Map(GOALS.map((x) => [x.id, x]));
/** Can this goal be worked on: open on this realm, its prerequisite done (a closed one counts as its own prerequisite)? */
export function goalOpen(x: Goal, done: readonly string[], realm: boolean): boolean {
  if (realm && REALM_CLOSED_GOALS.has(x.id)) return false;
  let need = x.requires;
  while (realm && need && REALM_CLOSED_GOALS.has(need) && !done.includes(need)) need = BY_ID.get(need)?.requires;
  return !need || done.includes(need);
}
