/**
 * Places (game/places.ts): small spots off the road with a story of their own. First hours 2 put four in the
 * Greenwood near Brindlehollow; First hours 3 adds a landmark to each outer zone (the Mirefen's drowned shrine and
 * ferryman's skiff, the Ashen Reach's banked forge, the Whitewold's sleeper and his scattered pages); First hours 4 a
 * second in the Ashen Reach (the old beacon) and the Whitewold (the windharp), seasons and omens. Ids are content
 * ids (saved in `GameState.places`): never rename one once released, add new ones instead.
 */
import { LANDS, LAND, type LandKind } from './lands';
import { beastRows } from './itembook';
import type { MonsterDef } from './monsters';

/** The decor piece standing at a place (drawn by render/places.ts). */
export type PlaceKind = 'lookout' | 'cairn' | 'stump' | 'den' | 'shrine' | 'skiff' | 'forge' | 'frozen' | 'page' | 'beacon' | 'harp' | 'lantern' | 'hive' | 'pool' | LandKind;

export interface PlaceDef {
  id: string;
  kind: PlaceKind;
  name: string;
  /** Distance band from the town centre, in tiles (from the `near` place instead, when it has one). */
  ring: [number, number];
  /** The wild zone it stands in (absent: 1, the Greenwood). */
  zone?: number;
  /** Stands around this other place (a journal page near its owner). */
  near?: string;
  /** Must stand within this many tiles of open water (a boat drawn up on the bank). */
  water?: number;
  /** Must stand within this many tiles of a road (the cairn keeps to the roadside). */
  road?: number;
  /** What the hover badge says while the place still has something to give, and once it is spent. */
  hint: string;
  spent?: string;
  /**
   * Placed by world gen's last step (20, its own stream) instead of step 14, so that nothing placed in between (the
   * lodge, the stockade, the croft, the tannery, the haunts, the road campsites) moves for it.
   */
  late?: boolean;
  /**
   * First hours 5: placed by world gen step 22 (its own stream, after the outer haunts), by the same rules as the late
   * places, so that nothing before it moves.
   */
  last?: boolean;
  /**
   * First hours 6: placed by world gen step 28 (its own stream, after everything) anywhere on open ground of its zone,
   * by what is around it rather than by distance from town (`ring` is unused): a gathering node of this kind within
   * `grove[1]` tiles (and no closer than `grove[0]`), by the late places' clearances. Region-agnostic: any zone that
   * has the node can host it. `step: 30`: placed by that later step instead, on its own stream (the Keeping Pool), so
   * that nothing before it moves.
   */
  grove?: { node: string; r: [number, number]; step?: 30 };
}

export const PLACES: PlaceDef[] = [
  { id: 'gw_lookout', kind: 'lookout', name: 'The Old Lookout', ring: [18, 25], hint: 'Click to climb and look out over the woods' },
  { id: 'gw_cairn', kind: 'cairn', name: "Wayfarer's Cairn", ring: [15, 24], road: 3, hint: 'Click to lay a stone (once a day)', spent: 'Your stone is laid today' },
  { id: 'gw_cache', kind: 'stump', name: 'Hollow Stump', ring: [18, 25], hint: 'Something is wedged inside. Click to search', spent: 'Empty now' },
  { id: 'gw_den', kind: 'den', name: "Rootgrubber's Wallow", ring: [23, 31], hint: 'Something big is snoring in there. Click to wake it', spent: 'Flattened bracken and grey bristles: empty now' },
  // First hours 3: one landmark (or two) per outer zone, each with its own small story
  { id: 'mf_shrine', kind: 'shrine', name: 'The Drowned Shrine', zone: 2, ring: [47, 64], hint: 'Choked with reeds. Click to clear some (once a day)', spent: 'The water has crept back. Come again tomorrow' },
  { id: 'mf_skiff', kind: 'skiff', name: "The Ferryman's Skiff", zone: 2, ring: [47, 64], water: 2, hint: 'A satchel is lashed under the thwart. Click to search', spent: 'Bare boards and black water' },
  { id: 'ar_forge', kind: 'forge', name: 'The Banked Forge', zone: 3, ring: [69, 84], hint: 'The embers still glow. Click to read them (once a day)', spent: 'The coals have shown all they will today' },
  { id: 'ww_sleeper', kind: 'frozen', name: 'The Sleeper in the Snow', zone: 4, ring: [89, 116], hint: 'A traveller, frozen where he sat. Click to look closer', spent: 'He rests under his own cloak now' },
  { id: 'ww_page_a', kind: 'page', name: 'A Weighted Page', zone: 4, near: 'ww_sleeper', ring: [6, 13], hint: 'A page flutters under a stone. Click to read it', spent: 'Only the stone is left' },
  { id: 'ww_page_b', kind: 'page', name: 'A Weighted Page', zone: 4, near: 'ww_sleeper', ring: [6, 13], hint: 'A page flutters under a stone. Click to read it', spent: 'Only the stone is left' },
  { id: 'ww_page_c', kind: 'page', name: 'A Weighted Page', zone: 4, near: 'ww_sleeper', ring: [6, 13], hint: 'A page flutters under a stone. Click to read it', spent: 'Only the stone is left' },
  // First hours 4: a second landmark in the Ashen Reach, another in the Whitewold (placed last: world gen step 20)
  { id: 'ar_beacon', kind: 'beacon', name: 'The Old Beacon', zone: 3, ring: [68, 85], late: true, hint: 'A cold signal beacon, choked with ash. Click to look closer', spent: 'The beacon burns. Tend it again tomorrow' },
  { id: 'ww_harp', kind: 'harp', name: 'The Windharp', zone: 4, ring: [90, 120], late: true, hint: 'Snapped strings rattle in the wind. Click to look closer', spent: 'The strings hum on without you. Listen again tomorrow' },
  // First hours 5: a landmark in the Mirefen's far reaches (placed after everything: world gen step 22)
  { id: 'mf_lantern', kind: 'lantern', name: 'The Stilt Lantern', zone: 2, ring: [58, 72], last: true, hint: 'A dark lantern on a stilted pole. Click to look closer', spent: 'It burns Mirewort, low and steady. Trim it again tomorrow' },
  // First hours 6: a wild bee tree in a stand of pines (placed by what grows around it: world gen step 28)
  { id: 'gw_beetree', kind: 'hive', name: 'The Bee Tree', ring: [0, 0], grove: { node: 'tree_pine', r: [2, 6] }, hint: 'Wild bees hum in a split oak. Click to take some comb (once a day)', spent: 'The bees are still cross with you' },
  // The middle levels: the Mirefen's bog larder (data/keepingpool.ts, docs/design/keeping-pool.md)
  { id: 'mf_pool', kind: 'pool', name: 'The Keeping Pool', zone: 2, ring: [0, 0], grove: { node: 'herb_mirewort', r: [2, 6], step: 30 }, hint: 'A rope hangs over black peat water. Click to look closer', spent: 'The peat is still at work on your bundle' },
];

/** The wild zone a place stands in. */
export const placeZone = (def: PlaceDef | undefined) => def?.zone ?? 1;
/** The same by id, for the realm's small places too (lands.ts). */
export const zoneOfPlaceId = (id: string) => PLACE[id]?.zone ?? LAND[id]?.zone ?? 1;

export const PLACE: Record<string, PlaceDef> = Object.fromEntries(PLACES.map((p) => [p.id, p]));

/**
 * Realm 2.0 (map2 R1.9): a repeated site of the big map that stands as a place (a land's cairn, a beacon site, a
 * threshold) has an id of its own under this prefix (`realm.A_cairn_2`, `realm.notch_beacon`): a save keeps it, and
 * it never meets a solo place id.
 */
export const REALM_PLACE_PREFIX = 'realm.';
/** Can a saved place id be kept (a solo place, or a realm site's)? */
export const placeIdOk = (id: string) => !!PLACE[id] || !!LAND[id] || id.startsWith(REALM_PLACE_PREFIX);
/** What a place is: its own def, or (a realm site) the solo place it looks and acts like, under its own name. */
const AS_DEFS = new Map<string, PlaceDef>();
/** The realm's small places (lands.ts) as places: named, pinned and hovered like them. Not in PLACES: the solo generator walks that list. */
const LAND_DEFS: Record<string, PlaceDef> = Object.fromEntries(LANDS.map(({ id, kind, name, hint, spent }) => [id, { id, kind, name, hint, spent, ring: [0, 0] }]));
export function placeDef(site: { id: string; as?: string; name?: string }): PlaceDef | undefined {
  const own = PLACE[site.id] ?? LAND_DEFS[site.id];
  if (own || !site.as) return own;
  const base = PLACE[site.as];
  if (!base || !site.name) return base;
  const key = `${site.as}|${site.name}`;
  let d = AS_DEFS.get(key);
  if (!d) AS_DEFS.set(key, (d = { ...base, name: site.name }));
  return d;
}

/** Lines said (system chat) when the player first finds each place. */
export const PLACE_LORE: Record<string, string> = {
  gw_lookout:
    'The Old Lookout: a watch platform from Brindlehollow\'s first winters. Its ladder has been patched more times than anyone remembers, and someone has carved "STILL STANDING" into the top rail.',
  gw_cairn:
    "Wayfarer's Cairn: travellers leaving Brindlehollow add a stone for a safe road. The bottom stones are carved in a looping script nobody in town can read.",
  gw_cache: 'Someone stuffed a sack into this hollow stump and never came back for it. A poacher, by the look of the snare cord.',
  gw_den: 'With a last grunt Old Rootgrubber sinks into the bracken. The wallow is quiet, and the woods feel a little bigger.',
  mf_shrine: 'The Drowned Shrine: a squat stone niche the marsh has nearly swallowed. A bell hangs inside it, green with age, its tongue tied with rush.',
  mf_skiff:
    "Lashed under the thwart, wrapped in waxed cloth: a ferryman's satchel. Tucked in with his provisions, a note in a careful hand: \"Bell-stone choked again. If I'm not back by the thaw, somebody pull the reeds off her. She kept us all dry once.\"",
  ar_forge: 'The Banked Forge: a smithy burnt to its stones long ago. Its hearth was banked so high that the coals never went out, and the ash around it is still warm to stand on.',
  ww_sleeper: 'The Sleeper in the Snow: a traveller sitting against the rock as if resting, frost thick in his beard, a snare-pole across his knees.',
  ar_beacon:
    'The Old Beacon: an iron fire-basket on a stone plinth, the last of a chain that once ran hill to hill across the Reach. When raiders came down from the ridges, each warden lit the next, and the valleys had an hour of warning.',
  ww_harp:
    'The Windharp: two antler-crowned posts on a bare ridge with a sounding-board between them, strung with hide. The herders of the Whitewold built it so that anyone lost in a whiteout could walk toward its note. Three of its six strings hang snapped.',
  gw_beetree:
    'The Bee Tree: an old oak split by lightning, still in leaf on one side. Wild bees have built in the heart of the split for longer than anyone in Brindlehollow has been taking their honey.',
  mf_pool:
    'The Keeping Pool: a round eye of peat water, black as a kettle, with a hauling frame leaning over it. Nothing rots down there. The fen folk sank what they could not eat, tan or sell in time, and hauled it up better than it went in.',
  mf_lantern:
    "The Stilt Lantern: a tin lantern hung from a crooked pole, the pole sunk on three stilts into the far mud of the fen. The reed-cutters' lampwright set it here so that anyone caught out in the fog could find the dry path home. Its panes are green with moss, its well long dry.",
  // the lands' own places: said by their handlers in their own words on the first find (game/firstlands.ts), read here on the page
  fl_gauge:
    'The Back-Load Gauge: two posts outside Kindling Gate with a notch cut at ten logs. Whoever goes out empty-handed can bring a load back this far, and the town pays for the walk.',
  fl_weir:
    'The Withy Weir: two rows of woven rods across the stream below Brindlehollow, older than the road beside it. With its gap stopped it fills by itself, and first light is when to look.',
  fl_sack:
    'The Swinging Sack: a flour sack on a rope outside Bridge Gate, heavy enough to put a grown warden on the grass. It swings by the same rule as most things with teeth: be elsewhere when it lands.',
  fl_bowl:
    'The Button Bowl: a hollow stone outside Fell Gate, slime-smooth and full of silt. Slimes carry off anything small that shines, and this is where they tire of it.',
  fl_knock:
    'The Knocking Stone: strike it and the ground answers, near or far, full or hollow. The miners of Brindlehollow ask it where to dig. Nobody has asked it why it knows.',
  fl_rub:
    'The Boar Rub: a post outside Kindling Gate, worn smooth to the height of a boar and hung with bristle. Trappers read it the way others read a signboard.',
  fl_rows:
    "The Runaway Rows: hearthroot outside Croft Gate, in lines too straight to be wild, on land that is nobody's field. It seeded itself over a wall one summer and has kept its rows ever since.",
  fl_hut:
    "The Toll-Keeper's Hut: three walls and a board, off Bridge Gate by the trail. The toll was one gold and the hut has had no keeper for years. People still pay it, and still chalk their marks. The two columns have never agreed.",
  fl_thorn:
    'The Lost-and-Found Thorn: a blackthorn by the Levels road, trimmed back to six pegs. What turns up on the road is hung there for whoever dropped it. Whoever takes a thing hangs another as good. Overnight somebody always comes by for the best of it.',
  wl_reeds:
    "The Answering Reeds: three reeds on the shore north-east of Sallowmere, cut to three lengths. Something out in the mere calls, and it knows its own tune when it hears it. What it pushes up on the bank is mostly fish.",
  wl_lamp:
    "The Wreckers' Lamp: a lamp on the shore north-east of Gullwick, hung high to look like a harbour. The wreckers are gone and no ship has believed it for years. The sea is slower to learn.",
  wl_sett:
    "The Three-Door Sett: three holes in one bank, east of Hollin Cross, and a single animal's work. It lives behind one, keeps its goods behind another, and dug the third for visitors. The doorsteps tell them apart, to anybody who reads doorsteps.",
  wl_row:
    'The Miscounted Row: cairns in a line on the high ground north of Beaconhold. The old maps have six, and so does anybody who counts them from far enough off. Travellers who count them close to have mostly made it seven.',
};

/**
 * The Stilt Lantern (First hours 5): scraped, filled and lit on three different realm days (the fen's damp must
 * leave the wick between each). Lit, it gives up the lampwright's tin and points across the water at the Drowned
 * Shrine; from then on its wick may be trimmed once a day for Lampwright's Path, and its light shows what is really
 * abroad in the Mirefen.
 */
export const LANTERN_STAGES = 3;
/** What the second day's work wants: Mirewort burns slow and smokeless once dried. */
export const LANTERN_OIL = { id: 'herb_mirewort', qty: 4 };
export const LANTERN_GOLD = 110;
export const LANTERN_GOODS: { id: string; qty: number }[] = [
  { id: 'essence', qty: 2 },
  { id: 'pot_heal_2', qty: 2 },
];
export const LANTERN_BOON = 'boon_lantern';
/** Each day's work ({dir}: toward the Drowned Shrine, on the last). */
export const LANTERN_TALE = [
  "You scrape the moss off the panes with your thumbnail. Scratched into the tin frame, in a cramped hand: 'HESK MADE ME. HESK KEEPS ME. IF HESK IS LATE, KEEP ME YOURSELF.' The wick is black and sodden; it will want a day to dry before it takes oil.",
  "You pack the well with dried Mirewort the way the cutters did, leaf over leaf. Wedged under the well you find a tally of notches, one for every cutter the lantern brought home. The last notch is only half cut. The wick must drink the oil overnight.",
  "The wick takes the flame on the first try and the panes throw a green-gold light over the water. Far off, the fog thins in a line, as if the light were laying a path, and at the end of it something answers: the old shrine's bell, {dir}. Under the lantern's foot, where Hesk's tally ends, a little tin box has waited for whoever finished the count.",
];
/** What the lit lantern shows when trimmed (real things only; {dir} a compass word from the lantern). */
export const LANTERN_VIEW = {
  rift: 'The flame leans hard and burns violet at the edges: a rift is open, to the {dir}.',
  boss: 'The panes rattle in their frame. {boss} is abroad, to the {dir}.',
  camp: 'The light catches on spear-tips in the reeds: the {camp} still holds the fen, to the {dir}.',
  calm: "The light lies flat and steady on the water. Nobody is lost out there tonight.",
};

/**
 * The Bee Tree (First hours 6): a lightning-split oak with a wild hive in its heart. Once a realm day its comb may be
 * taken. With SMOKE (green pine, smouldered) the bees doze and give up comb and wax; bare-handed the player still gets
 * a comb, and a faceful of stings (STING of max health, never below 1). Its wax melts into an early salve (alchemy).
 */
export const BEE_SMOKE = { id: 'log_pine', qty: 3 };
export const BEE_SMOKED: { id: string; qty: number }[] = [
  { id: 'honeycomb', qty: 1 },
  { id: 'beeswax', qty: 2 },
];
export const BEE_BARE: { id: string; qty: number }[] = [{ id: 'honeycomb', qty: 1 }];
export const BEE_STING = 0.12;
/** The one-off the first smoking turns up: a forgotten honey-hunter's things in the hollow. */
export const BEE_FIRST_GOLD = 20;
export const BEE_FIRST_GOODS: { id: string; qty: number }[] = [{ id: 'herb_dawnpetal', qty: 2 }];
export const BEE_TALE = {
  smoke: 'You smoulder the green pine under the split. The hum drops to a drowsy drone, and the bees let you lift a comb and scrape the wax.',
  bare: 'You reach into the hollow bare-handed. The hum becomes a roar. You come away with a dripping comb and a dozen stings.',
  first:
    "Behind the comb, wedged in the split, a honey-hunter's pouch gone stiff with old wax: a few coins and two dried Dawnpetal heads. Scratched into the bark beside it: 'SMOKE FIRST. GREEN PINE. ASK ME HOW I KNOW.'",
};

/** The Ferryman's Skiff: a one-off per character (Mirefen goods, and his note points out the shrine). */
export const SKIFF_GOLD = 50;
export const SKIFF_GOODS: { id: string; qty: number }[] = [
  { id: 'food_fenjerky', qty: 2 },
  { id: 'pot_heal_2', qty: 1 },
  { id: 'snare_sinew', qty: 1 },
];

/**
 * The Drowned Shrine: cleared of reeds on SHRINE_STAGES different realm days, it shows its inscription. Each of the
 * first clearings shakes a few herbs out of the reed roots; the last finds the keeper's offering box (the makings of
 * a Fenlight Locket) and from then on the bell may be rung once a day for the Keeper's Blessing.
 */
export const SHRINE_STAGES = 3;
export const SHRINE_HERBS = { id: 'herb_mirewort', qty: 2 };
export const SHRINE_GOLD = 90;
export const SHRINE_GOODS: { id: string; qty: number }[] = [
  { id: 'essence', qty: 3 },
  { id: 'ore_iron', qty: 2 },
];
export const SHRINE_BOON = 'boon_keeper';
/** What each clearing uncovers ({dir}: where the Mirefen's standing stones are, seen in the still basin). */
export const SHRINE_TALE = [
  'You haul armfuls of reed off the stone. Under the black mud: a basin, and the first carved letters of a line that runs on below the water. The marsh closes over the rest before you can read it.',
  "More reed, more mud. The line goes on: '...KEPT THE CROSSING, AND THE CROSSING KEPT HER...' The bell shifts as you work, and a little silt runs out of it like sand from a glass.",
  "The last reeds come away and the basin goes still as glass. The whole line reads: 'OSSA OF THE REEDS KEPT THE CROSSING, AND THE CROSSING KEPT HER. RING ONCE FOR THE LIVING, TWICE FOR THE LOST.' You untie the bell's tongue and ring it once. Far off in the fen, something rings back.",
];
export const SHRINE_REFLECT = 'In the still water you see no sky, only six standing stones, far to the {dir}.';

/**
 * The Banked Forge: its embers can be read once a realm day. Each reading shows a little of the smith's tale (in
 * order) and what is really stirring in the Ashen Reach; the last part of the tale gives up her final blade.
 */
export const FORGE_TALE = [
  "The coals settle into a picture: a broad woman in a leather apron, working alone while the hills burn around her. Edda Coalhand would not leave her fire. 'Walk away from a fire,' she says, 'and it goes looking for you.'",
  'In the embers Edda folds a bar of cobalt over and over, quenching it in ash instead of water. Raiders watch from the ridge and never come down. Nobody knows what she promised them, or what they were afraid of.',
  'The last picture: Edda banks the fire high, lays her final blade in the coals for keeping, and walks into the smoke toward the ridge. The embers part under your hand. The blade is still there, warm as a handshake.',
];
export const FORGE_GOLD = 120;
export const FORGE_GOODS: { id: string; qty: number }[] = [
  { id: 'cinder', qty: 3 },
  { id: 'ore_cobalt', qty: 1 },
];
/** The item level of Edda's blade (always magic or better). */
export const FORGE_ILVL = 36;
export const FORGE_BOON = 'boon_forge';
/** What the embers show ({dir}: a compass word from the forge). Real things only. */
export const EMBER_VIEW = {
  rift: 'The coals flare violet: a rift is open to the {dir}.',
  soon: 'The coals spit and crackle. Somewhere a rift is gathering: it will tear open within the hour.',
  boss: 'A great shape moves through the smoke: {boss}, to the {dir}.',
  camp: 'Red banners in the embers: the {camp} still holds its ground to the {dir}.',
  cleared: 'The embers show the {camp} trampled and cold. Someone has cleared it.',
  ruin: 'Broken pillars glow in the ash to the {dir}. Nobody has searched them today.',
  vein: 'A blue glint in the coals: cobalt runs close under the ash to the {dir}.',
  calm: 'The coals glow and say nothing. The Reach is quiet tonight.',
};

/**
 * The Sleeper in the Snow: a trapper frozen where he sat. A page is still in his hand; three more lie under stones
 * around him (their text follows the order they are found in). With all of them read, the pages go back to him and
 * his pouch (the makings of a Featherhand Band) to the one who brought them.
 */
export const SLEEPER_PAGES = ['ww_page_a', 'ww_page_b', 'ww_page_c'];
export const SLEEPER_FIRST =
  "One mitten still grips a page: 'Day 31. Lost the sledge in the white. Going on to the ridge. If you are reading this, I am not as far ahead of you as I hoped.' It is signed A. Fenn.";
export const SLEEPER_TRACKS = 'Wind-filled tracks lead off to the {dir}. Pages of his still out in the snow: {n}.';
export const PAGE_TALE = [
  "'Day 28. Nine snares set by the black ice, two rimeowls by dusk. Their down floats upward if you breathe on it. I have stopped breathing on it.'",
  "'Day 29. Something huge walks the ridge at night, and the owls go quiet for it. The others call it {leader}. I will not set snares by its lair again.' A corner of the page is scratched with an arrow: {dir}.",
  "'Day 30. Cold enough that the knife sticks to my hand. I have hidden the down where I will always find it: on me. Mother said I would carry my fortune on my back. She did not say how heavy.'",
];
export const SLEEPER_END =
  'You fold the four pages and tuck them inside his coat. Against his chest, a sealed pouch: rimeowl down, a rime shard, a nugget of starmetal and a little coin. You draw his cloak over his face. For a moment the wind drops.';
/**
 * The Sleeper's count (quest "The Sleeper's Count", data/quests.ts q_sleepers_count): two more things his weighted pages
 * say, to be read with the others (the world-builder wires them in Q9 part 2). Four days and three dogs make floor 12.
 */
export const SLEEPER_TALLY = [
  "'Day four. Door to stair, and my brother gone down it. I buried his ring below the town where the stone moves, and I have counted every day since so I cannot lose the way.'",
  "'Six dogs went out with us. Three of the dogs came home. I tie a knot in my sleeve for each, and a knot for each day, and I will tell no one the sum. It is only for family.'",
];
export const SLEEPER_GOLD = 200;
export const SLEEPER_GOODS: { id: string; qty: number }[] = [
  { id: 'trap_rimedown', qty: 2 },
  { id: 'frost_shard', qty: 1 },
  { id: 'ore_star', qty: 1 },
];

/** The cache's contents (a one-off per character): a push toward the Tilled Field and the warrens. */
export const CACHE_GOLD = 25;
export const CACHE_GOODS: { id: string; qty: number }[] = [
  { id: 'seed_hearthroot', qty: 5 },
  { id: 'snare_braided', qty: 1 },
  { id: 'bait_rootmash', qty: 2 },
];

/** Old Rootgrubber: a huge grey boar that sleeps in the wallow until someone wakes it (one-off per character). */
export const ROOTGRUBBER: MonsterDef = {
  id: 'gw_rootgrubber',
  name: 'Old Rootgrubber',
  shape: 'beast',
  color: '#8d8a80',
  accent: '#efe6c8',
  zone: 1,
  levelOffset: 0,
  hpMul: 2.4,
  dmgMul: 1.15,
  speed: 2.2,
  aggro: 9,
  drops: [{ id: 'hide', chance: 1, min: 3, max: 4 }, ...beastRows('gw_rootgrubber')],
  size: 1.5,
};
export const ROOTGRUBBER_LEVEL = 7;
/** Gold and the gear piece's item level when it falls (on top of the ordinary kill rewards). */
export const ROOTGRUBBER_GOLD = 30;
export const ROOTGRUBBER_ILVL = 8;
/** Its rarity at the least: rare. */
export const ROOTGRUBBER_RARITY = 2;

/** The lookout's view: real things seen from the top ({dir}: a compass word). */
export const LOOKOUT_VIEW = {
  rift: 'Rift light flickers far to the {dir}.',
  boss: '{boss} stirs somewhere to the {dir}.',
  camp: 'Smoke rises over the {camp} to the {dir}.',
  den: 'Something big has flattened the bracken to the {dir}.',
  cache: 'Down to the {dir}, a sack is wedged in a hollow stump.',
  cairn: 'By the road to the {dir}, a cairn of stones.',
  crowd: '{n} adventurers are out in the woods.',
  north: 'Far north, past the edge of the map, a small light answers yours.',
  third: 'Far north, a small light answers yours. Past it a smaller one answers that, and never looks your way.',
  calm: 'The woods are quiet. Wind in the pines, and the town smoke behind you.',
};

/** An adventurer who has just swapped a good at the Lost-and-Found Thorn (game/firstlands/thorn.ts): what went up, what came down. */
export const THORN_LINES: readonly string[] = [
  '{hung} up on the thorn by the Levels road, {took} down. Done before the rain.',
  '{took} off the thorn, {hung} on it. I call that even.',
  '{took}, lost by Levels Gate. Found now. They can have my {hung}.',
  'One {hung} for one {took} at the thorn. No talk, no tax.',
  'The thorn had {took}. It has {hung} now. Do not tell Sabeth what I gave.',
];
/** The same, of a good whose peg still says who hung it. */
export const THORN_FROM: readonly string[] = [
  '{took} off the thorn. {by} hung it. I owe {by} a nod.',
  'Whoever {by} is, they left {took} on the thorn. It is mine now, and my {hung} is up.',
  'Hung {hung} on the thorn, took what {by} left. {took}. Fair.',
];

/** Adventurers stopping at a place: each line follows a real visit. */
export const PLACE_LINES: Record<string, string[]> = {
  gw_beetree: [
    'Smoked out the bee tree in the woods. Came back sticky and only stung twice.',
    'Took a comb from the wild bees. Green pine, low smoke. They never woke up.',
    "Somebody went at the bee tree without smoke. You can hear the bees from the road.",
  ],
  mf_shrine: [
    'Pulled reeds off the drowned shrine in the Mirefen. The water was back over the basin before I left.',
    'Rang the bell at the drowned shrine. Once, for the living.',
    'Somebody keeps that old shrine in the fen clear. Did my share today.',
  ],
  ar_forge: [
    'Warmed my hands at the banked forge in the Ashen Reach. Still hot after who knows how long.',
    'Sat by the banked forge a while. You could swear the coals were trying to show you something.',
  ],
  ww_sleeper: [
    'Passed the sleeper in the snow again. Left a candle by him.',
    'Somebody should carry that poor trapper in the Whitewold home one day.',
    'Stopped by the frozen trapper. The wind is always quieter there.',
  ],
  gw_cairn: [
    'One more stone on the cairn. It was the flattest one I had.',
    'I do not know who started that cairn. I know who balanced the last stone.',
    'A stone for the road out. I owe it one for the road back.',
    'The cairn is {n} stones now, and not one has fallen on me.',
    "Laid a stone on the Wayfarer's Cairn. Safe roads, all.",
    '{n} stones on the cairn now. I counted. Twice.',
    'Stopped at the cairn on my way out. Old habit.',
    'Added my stone. The carved ones at the bottom still make no sense to me.',
  ],
  gw_lookout: [
    'Up the old lookout and down again. The down is the hard part.',
    'You can see how small the town is from the old lookout. Nice, all the same.',
    'Climbed the old lookout. You can see the Mirefen haze from up there.',
    'That lookout ladder creaks worse every week.',
    'Nice view from the old lookout. Quiet out there today.',
  ],
};
/** What an adventurer on a visit is up to (profile, hover). */
export const PLACE_VISIT: Record<string, string> = {
  gw_cairn: "Laying a stone on the Wayfarer's Cairn",
  gw_lookout: 'Climbing the Old Lookout',
  mf_shrine: 'Clearing reeds at the Drowned Shrine',
  ar_forge: 'Reading the embers at the Banked Forge',
  ww_sleeper: 'Paying respects to the Sleeper in the Snow',
  ar_beacon: 'Keeping watch by the Old Beacon',
  ww_harp: 'Listening to the Windharp',
  mf_lantern: 'Trimming the Stilt Lantern',
};
/** Said from the lookout when there is something real to see. */
export const LOOKOUT_LINES = {
  rift: ['From the old lookout: rift light to the {dir}. Anyone going?', 'Saw a rift glowing to the {dir} from the lookout. Big one.'],
  camp: ['Smoke over the {camp} again, seen from the lookout.', 'The {camp} is still held. You can see their fire from the lookout.'],
};
/** Said after reading the banked forge's embers, when they showed something real. */
export const EMBER_LINES = {
  rift: ["The banked forge's coals went violet. Rift's open, {dir} of the forge.", 'Read the embers at the old forge: rift light to the {dir}. Anyone near?'],
  camp: ['The embers at the banked forge showed red banners. The {camp} still holds, {dir} of it.', 'Forge embers say the {camp} is still standing. Who is with me?'],
};

/** The cairn's daily gift (BOONS id in data/items.ts). */
export const CAIRN_BOON = 'boon_cairn';

// ------------------------------------------------------------------ First hours 4

/**
 * The Old Beacon (Ashen Reach): the last beacon of a chain that once ran hill to hill. Rake out its ash, fill it with
 * Ashwood, then put a live Cinder Core to it: lit again, it gives up its warden's ember (a keepsake unique), and from
 * then on it may be tended once a realm day for Beaconwatch, and its smoke tells when the next colossus wakes.
 */
export const BEACON_FUEL = { id: 'log_ash', qty: 6 };
export const BEACON_FLAME = { id: 'cinder', qty: 1 };
/** The beacon's story stages: 1 raked, 2 fuelled, 3 lit. */
export const BEACON_LIT = 3;
export const BEACON_TALE = [
  "You rake the cold ash out of the basket, and an old nest with it. Scratched into the plinth under the soot: a warden's tally, rows of little flames, one for every lighting. The last row stops halfway.",
  "You stack the Ashwood criss-cross in the basket, the way the tally's drawings show it. A name is scratched inside the rim: WENNA THRALE, WARDEN. Under it, smaller: 'Kept it dry. Kept it ready. Nobody came to light the next one.'",
  'You crack the Cinder Core against the iron and the Ashwood catches with a roar. Smoke stands up off the hill like a tower. In a niche under the basket, wrapped in oilcloth, lies the warden\'s own ember in its little iron cage, still warm.',
];
/** What the beacon wants next ({qty}, {mat}). */
export const BEACON_NEED = ['It will want fuel before it burns again: {qty} {mat}.', "Now it wants a live flame. A {mat} from the Reach's own beasts would take."];
/** When it is lit: another light seems to answer ({dir}: the Banked Forge, from the beacon). */
export const BEACON_ANSWER = 'For a heartbeat another light seems to answer, far to the {dir}: the coals of the Banked Forge, brightening.';
export const BEACON_GOLD = 140;
export const BEACON_UNIQUE = 'u_last_beacon';
export const BEACON_ILVL = 38;
export const BEACON_BOON = 'boon_beacon';
/** What the tended beacon's smoke shows: real things only ({dir}, {zone}, {boss}, {m}: "1 minute", "12 minutes"). */
export const BEACON_VIEW = {
  live: 'The smoke leans hard to the {dir}: {boss} is abroad in {zone}.',
  soon: 'The smoke curls toward {zone}: something enormous will wake there within {m}.',
  later: 'The smoke stands straight. The next colossus will not wake for about {m}, in {zone}.',
  rift: 'Violet sparks spit from the coals: a rift is open in {zone}, to the {dir}.',
};

/**
 * The Windharp (Whitewold): the herders' harp on a bare ridge, three strings snapped. Twist a new one from hide on
 * three different realm days; with all six strung it sings the home-call, gives up a herder's ring (a keepsake unique),
 * and from then on plays its season's tune once a day, with a boon of that season.
 */
export const HARP_STAGES = 3;
export const HARP_STRING = { id: 'hide', qty: 2 };
export const HARP_TALE = [
  "You twist a new string from hide and pull it taut. The harp gives one low note, and the wind carries it down the ridge. Carved on the post: 'STRUNG BY SEFA LOWRIE, WHO LOST TWO FLOCKS AND NO HERDERS.'",
  "The second string. Two notes now, a step apart, and the snow seems to fall slower. Scratched under the carving: 'When you cannot see your feet, walk toward the low string.'",
  "The last string. The wind finds all six at once and the harp sings the herders' home-call, a falling three-note phrase you feel you have always known.",
];
/** The home-call carries: the wind goes quiet around the Sleeper in the Snow ({dir}, from the harp). */
export const HARP_ECHO = 'Far down the ridge to the {dir}, the wind goes quiet around a shape sitting in the snow.';
export const HARP_FOUND = "Behind the post, under a cap of snow, a hollow in the rock: someone left a ring there, tied on with an old harp-string, and a herder's purse.";
export const HARP_GOLD = 180;
export const HARP_GOODS: { id: string; qty: number }[] = [
  { id: 'trap_rimedown', qty: 1 },
  { id: 'frost_shard', qty: 1 },
];
export const HARP_UNIQUE = 'u_homeward_note';
export const HARP_ILVL = 48;
/** The harp's boon in each season (season id -> BOONS id). */
export const HARP_BOON: Record<string, string> = { sapwake: 'boon_harp_sap', cinderwane: 'boon_harp_cinder', greyrun: 'boon_harp_grey', stillwhite: 'boon_harp_still' };

/** How the places read in each season (place id -> season id -> a line, said when the place is used). */
export const SEASON_LORE: Record<string, Record<string, string>> = {
  gw_cairn: {
    sapwake: 'Someone has tucked a green sprig between the top stones. It is already putting out a leaf.',
    cinderwane: 'The stones are warm to the touch, though the day is not. Somebody has left a lump of coal on top, for luck.',
    greyrun: 'Mist beads on the carved stones at the bottom, and for a moment the looping script reads like running water.',
    stillwhite: 'Frost picks out the carved script at the foot of the cairn in white. It is still no language anyone in town can read.',
  },
  gw_lookout: {
    sapwake: 'Every crown in the woods is in new leaf. The whole forest hums like a hive below you.',
    cinderwane: 'Far past the Mirefen, a brown haze sits over the Ashen Reach: the old fires breathing under the hills.',
    greyrun: 'A low mist fills the river valleys. Only the treetops and the town smoke stand above it.',
    stillwhite: 'Frost on every bough and no wind at all. You can hear an axe in the woods from a mile off.',
  },
  mf_shrine: {
    sapwake: 'Spring water runs clear through the basin, and the reeds are already sprouting back, greener than before.',
    cinderwane: "The marsh is low and warm. Old offerings show in the dried mud around the basin: buttons, a bent spoon, a child's whistle.",
    greyrun: 'The Greyrun mist stands over the fen like a wall. The bell sounds muffled, as if it rang from much further away.',
    stillwhite: 'A skin of ice lies over the basin. The bell is rimed white, and its note rings higher and thinner in the cold.',
  },
  ar_forge: {
    sapwake: 'Green shoots have pushed up through the ash around the hearth. Edda would have pulled them out.',
    cinderwane: 'The Cinderwane wakes the old fires under the hills: the banked coals roar up on their own, hotter than you have ever felt them.',
    greyrun: 'Mist hisses where it touches the coals. The forge sits in a ring of its own steam.',
    stillwhite: 'Snow is falling all over the Reach, but none of it settles within ten strides of the hearth.',
  },
  ar_beacon: {
    sapwake: "Ash-grass has crept up the plinth. You pull it away from the warden's tally so the marks stay clear.",
    cinderwane: 'The hills themselves are smoking this season. The beacon burns as if it means to be seen over them.',
    greyrun: 'The Greyrun mist rolls up the hill, and the beacon lights it from inside like a lantern in a paper shade.',
    stillwhite: 'Frost silvers the iron basket. Snowflakes vanish a whole stride above the flames.',
  },
  ww_harp: {
    sapwake: 'In the Sapwake the harp plays quick and light, a rising phrase like birds coming back over the ridge.',
    cinderwane: 'In the Cinderwane the wind off the Reach blows warm, and the harp drones low and steady, like a bellows.',
    greyrun: 'In the Greyrun the mist dampens the strings, and the harp plays a slow, falling lament for the herders it did not bring home.',
    stillwhite: 'In the Stillwhite there is hardly any wind, and the harp only whispers. You have to stand very close to hear it.',
  },
  ww_sleeper: {
    sapwake: 'Meltwater has opened a little channel past his boots. Someone has set a sprig of green in it.',
    cinderwane: 'A warm wind from the Reach has bared the rock behind him. His cloak is dusted with fine grey ash.',
    greyrun: 'Mist settles on his cloak and freezes there, so that he seems to wear a coat of tiny pearls.',
    stillwhite: 'The snow lies perfectly still around him. Not one track but yours.',
  },
};

/** Seasonal offerings: once in each turn of that season, a place gives a little of the season's own material. */
export const SEASON_GIFTS: Record<string, { season: string; id: string; qty: number; text: string }> = {
  gw_cairn: { season: 'stillwhite', id: 'sn_frostcap', qty: 1, text: 'Between the top stones someone has tucked a Frostcap Bloom for the long cold. Under it, a scrap of bark: "for the next one along".' },
  mf_shrine: { season: 'greyrun', id: 'sn_mistpearl', qty: 1, text: "On the basin's lip someone has left a Mistpearl, an old Greyrun offering for the crossing. The bell seems to want you to have it." },
  ar_beacon: { season: 'cinderwane', id: 'sn_kilnglass', qty: 1, text: "The Cinderwane heat has fused a shard of Kilnglass out of the plinth's mortar. It comes away warm in your hand." },
};
/** The forge's embers in the Cinderwane: a hotter Forgewarmth. */
export const FORGE_SEASON_BOON = { season: 'cinderwane', boon: 'boon_forge_cw' };

/**
 * Omens: the landmarks feel the world. When a rift opens within OMEN_RANGE tiles of one, or a colossus walks that
 * close, it reacts (a glow, a line of lore); once the threat has passed it can be read once for a boon, a stronger
 * one if you helped beat it.
 */
export const OMEN_SITES = ['gw_cairn', 'mf_shrine', 'ar_forge', 'ar_beacon', 'ww_sleeper', 'ww_harp', 'mf_lantern'];
export const OMEN_RANGE = 24;
/** How long (world seconds) a passed omen can still be read. */
export const OMEN_AFTER = 1200;
export const OMEN_BOON = 'boon_omen';
export const OMEN_BOON_KEPT = 'boon_omen_kept';
/** What each landmark does when a rift opens or a colossus ({boss}) comes near it. */
export const OMEN_LORE: Record<string, { rift: string; boss: string }> = {
  gw_cairn: {
    rift: "The carved stones at the foot of Wayfarer's Cairn glow violet, the looping script lit from inside. A rift has opened close by.",
    boss: "Wayfarer's Cairn chatters, stone against stone, as {boss} passes near. Someone's stone rolls off the top.",
  },
  mf_shrine: {
    rift: 'The bell in the Drowned Shrine rings twice on its own: for the lost. Violet light moves under the water of its basin.',
    boss: "The Drowned Shrine's basin shivers in rings. {boss} is walking the fen nearby, and the bell will not stop.",
  },
  ar_forge: {
    rift: "The Banked Forge's coals flare violet and spit. A rift has torn the air nearby.",
    boss: "The Banked Forge roars up white as {boss} passes. Edda's fire does not like being looked at.",
  },
  ar_beacon: {
    rift: 'The Old Beacon catches on its own and burns violet: the old warning, for a rift torn open nearby.',
    boss: 'The Old Beacon flares red on its own as {boss} comes near. For the first time in an age, the Reach has its warning.',
  },
  ww_sleeper: {
    rift: "Frost blooms violet over the Sleeper's cloak. Something has torn the air near where he sits.",
    boss: "Snow slides off the Sleeper's rock as {boss} walks by. He does not stir. The wind does.",
  },
  ww_harp: {
    rift: 'The Windharp shrieks on all its strings at once, violet light running up them like frost: a rift, near.',
    boss: 'The Windharp booms, low and long, as {boss} crosses the ridge near it.',
  },
  mf_lantern: {
    rift: 'The Stilt Lantern swings on its pole with no wind to move it, and its panes go violet: a rift has opened nearby.',
    boss: 'The Stilt Lantern gutters and flares as {boss} wades the fen nearby. The water around its stilts shivers in rings.',
  },
};
/** Reading a passed omen ({place}, {threat}). */
export const OMEN_READ = {
  kept: '{place} quiets. It was warning of {threat}, and you were there when it fell. Something of its old watchfulness stays with you.',
  heeded: '{place} is settling, still warm with its warning of {threat}. You read what it left behind, and take the lesson.',
};
/** Adventurers who saw a landmark react ({place}, {boss}). */
export const OMEN_LINES = {
  rift: ['{place} just lit up on its own. There is a rift right by it.', 'Anyone else see {place} flare violet? Rift, close.'],
  boss: ['{place} is going wild. {boss} must be right by it.', '{boss} walked right past {place}. The whole thing shook.'],
};

/** Adventurers at the Old Beacon and the Windharp: what they say depends on whether you lit it / restrung it. */
export const BEACON_LINES = {
  lit: ['Fed the old beacon in the Ashen Reach a log. Somebody lit it again!', 'Sat by the old beacon a while. You can see it from half the Reach now.', 'The old beacon is burning. First time in an age, they say.'],
  cold: ['Walked past that cold beacon in the Reach. Somebody ought to light it.', 'There is an old beacon out in the Ashen Reach, stone cold. Tally marks all over the plinth.'],
};
export const HARP_LINES = {
  whole: ['Stood by the windharp in the Whitewold. You can hear it halfway down the ridge.', 'Somebody restrung the old windharp. Never thought I would hear it play.', 'The windharp sounds different every season. Went up to hear it again.'],
  broken: ['That windharp up in the Whitewold is missing strings. It sounds like a wolf with a cough.', 'Tied a rag on the windharp post for luck. Herders used to do that.'],
};
export const LANTERN_LINES = {
  lit: ['Somebody lit the stilt lantern out at the far end of the fen. You can see it from the stockade.', 'Trimmed the old stilt lantern. Green light, smells of mirewort.', 'Walked out to the stilt lantern. There is a path through the fog where it shines.'],
  dark: ['There is a dead lantern on stilts way out in the Mirefen. Moss on every pane.', "Found a lantern on a pole out past the reeds. Someone called Hesk scratched their name on it."],
};
/** An adventurer's deed after a visit to an outer place (profile; the Chronicle counts them). */
export const PLACE_DEEDS: Record<string, string> = {
  mf_shrine: 'Cleared reeds at the Drowned Shrine.',
  ar_forge: 'Read the embers at the Banked Forge.',
  ww_sleeper: 'Paid respects to the Sleeper in the Snow.',
  ar_beacon: 'Kept watch by the Old Beacon.',
  ww_harp: 'Listened to the Windharp.',
  mf_lantern: 'Trimmed the Stilt Lantern.',
};

/**
 * Quests Q4: hidden things. Not places: nothing in the realm shows them, and they are not listed with the places
 * (World.places), so nothing that walks the places (adventurers' visits, road campsites, the maps, the chat) meets
 * them. Each lies by its host place's piece, on open ground (it stands on no tile: the ground stays walkable and no
 * path changes), and only a player whose quest step searches for it (a `search` act on its id) sees it and can search
 * it. Solo world gen places them last (step 29, no stream); a Realm 2.0 chunk after its places (content.ts step 21).
 * Ids are content ids: never rename one once released.
 */
export interface HiddenDef {
  id: string;
  /** What it is called once it shows (the hover, the Questbook's words). */
  name: string;
  /** The place whose piece it lies by (a PLACES id); absent for one below ground (`depth`). */
  host?: string;
  /**
   * Quests Q9: the Hollow Stair floor it lies on instead (DELVE_HIDDEN). Every run's floor of that depth has it, placed
   * after the floor is built and with no rng (game/dungeon.ts delveHiddenSpot): the floors are as without it.
   */
  depth?: number;
  /** The hover by day (`dark`, while it keeps out of sight) and once it shows (`shown`): [title, line]. */
  dark: [string, string];
  shown: [string, string];
  /** When it shows (the wall-clock day parts); always when absent. */
  parts?: readonly ('Dawn' | 'Day' | 'Dusk' | 'Night')[];
  /** Said once it is opened (system chat). */
  opened: string;
}

export const HIDDEN: (HiddenDef & { host: string })[] = [
  {
    id: 'mf_sunkchest',
    name: 'The Sunk Chest',
    host: 'mf_lantern',
    dark: ['Dark mud', 'Bubbles rise under the stilts. Click to feel about'],
    shown: ['The Sunk Chest', 'A lid shows in the mud. Click to haul it up'],
    parts: ['Night'],
    opened:
      "You haul the chest up out of the mud by its rope handle. The lid gives with a sigh of black water. Inside, wrapped in oilcloth, lies a square iron nail as long as your hand, the old palisade's brand struck into its head.",
  },
];
/**
 * Quests Q9: hidden things below ground, on a Hollow Stair floor of their depth (R5's loose flagstone, quest "The
 * Sleeper's Count"). Not in HIDDEN: the solo world and the realm chunks never place them.
 */
export const DELVE_HIDDEN: (HiddenDef & { depth: number })[] = [
  {
    id: 'dg_flagstone',
    name: 'The Loose Flagstone',
    depth: 12,
    dark: ['A loose flagstone', 'It rocks underfoot. Click to lift it'],
    shown: ['A loose flagstone', 'It rocks underfoot. Click to lift it'],
    opened:
      "You work your fingers under the flagstone and heave. Beneath it, wrapped in a strip of sledge canvas, lies a plain iron ring. Someone has scratched knots into it: four on one side, three on the other.",
  },
];
export const HIDDEN_DEF: Record<string, HiddenDef> = Object.fromEntries([...HIDDEN, ...DELVE_HIDDEN].map((h) => [h.id, h]));

/** Where a hidden thing lies by its host's piece, in order: the first open tile is its spot (at the foot, then aside). */
export const HIDDEN_AT: readonly (readonly [number, number])[] = [
  [0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, 2], [1, 2], [-1, 2],
];
/** The spot of a hidden thing by its host at (hx, hy): the first of HIDDEN_AT where `open` holds, or null. No rng. */
export function hiddenSpot(hx: number, hy: number, open: (x: number, y: number) => boolean): [number, number] | null {
  for (const [dx, dy] of HIDDEN_AT) if (open(hx + dx, hy + dy)) return [hx + dx, hy + dy];
  return null;
}
