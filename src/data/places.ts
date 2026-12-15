/**
 * Places (game/places.ts): small spots off the road with a story of their own. First hours 2 put four in the
 * Greenwood near Brindlehollow; First hours 3 adds a landmark to each outer zone (the Mirefen's drowned shrine and
 * ferryman's skiff, the Ashen Reach's banked forge, the Whitewold's sleeper and his scattered pages). Ids are content
 * ids (saved in `GameState.places`): never rename one once released, add new ones instead.
 */
import type { MonsterDef } from './monsters';

/** The decor piece standing at a place (drawn by render/places.ts). */
export type PlaceKind = 'lookout' | 'cairn' | 'stump' | 'den' | 'shrine' | 'skiff' | 'forge' | 'frozen' | 'page';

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
}

export const PLACES: PlaceDef[] = [
  { id: 'gw_lookout', kind: 'lookout', name: 'The Old Lookout', ring: [18, 25], hint: 'Click to climb and look out over the Greenwood' },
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
];

/** The wild zone a place stands in. */
export const placeZone = (def: PlaceDef | undefined) => def?.zone ?? 1;

export const PLACE: Record<string, PlaceDef> = Object.fromEntries(PLACES.map((p) => [p.id, p]));

/** Lines said (system chat) when the player first finds each place. */
export const PLACE_LORE: Record<string, string> = {
  gw_lookout:
    'The Old Lookout: a watch platform from Brindlehollow\'s first winters. Its ladder has been patched more times than anyone remembers, and someone has carved "STILL STANDING" into the top rail.',
  gw_cairn:
    "Wayfarer's Cairn: travellers leaving Brindlehollow add a stone for a safe road. The bottom stones are carved in a looping script nobody in town can read.",
  gw_cache: 'Someone stuffed a sack into this hollow stump and never came back for it. A poacher, by the look of the snare cord.',
  gw_den: 'With a last grunt Old Rootgrubber sinks into the bracken. The wallow is quiet, and the Greenwood feels a little bigger.',
  mf_shrine: 'The Drowned Shrine: a squat stone niche the marsh has nearly swallowed. A bell hangs inside it, green with age, its tongue tied with rush.',
  mf_skiff:
    "Lashed under the thwart, wrapped in waxed cloth: a ferryman's satchel. Tucked in with his provisions, a note in a careful hand: \"Bell-stone choked again. If I'm not back by the thaw, somebody pull the reeds off her. She kept us all dry once.\"",
  ar_forge: 'The Banked Forge: a smithy burnt to its stones long ago. Its hearth was banked so high that the coals never went out, and the ash around it is still warm to stand on.',
  ww_sleeper: 'The Sleeper in the Snow: a traveller sitting against the rock as if resting, frost thick in his beard, a snare-pole across his knees.',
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
  drops: [{ id: 'hide', chance: 1, min: 3, max: 4 }],
  size: 1.5,
};
export const ROOTGRUBBER_LEVEL = 7;
/** Gold and the gear piece's item level when it falls (on top of the ordinary kill rewards). */
export const ROOTGRUBBER_GOLD = 30;
export const ROOTGRUBBER_ILVL = 8;

/** The lookout's view: real things seen from the top ({dir}: a compass word). */
export const LOOKOUT_VIEW = {
  rift: 'Rift light flickers far to the {dir}.',
  boss: '{boss} stirs somewhere to the {dir}.',
  camp: 'Smoke rises over the {camp} to the {dir}.',
  den: 'Something big has flattened the bracken to the {dir}.',
  cache: 'Down to the {dir}, a sack is wedged in a hollow stump.',
  cairn: 'By the road to the {dir}, a cairn of stones.',
  crowd: '{n} adventurers are out in the Greenwood.',
  calm: 'The Greenwood is quiet. Wind in the pines, and the town smoke behind you.',
};

/** Adventurers stopping at a place: each line follows a real visit. */
export const PLACE_LINES: Record<string, string[]> = {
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
    "Laid a stone on the Wayfarer's Cairn. Safe roads, all.",
    '{n} stones on the cairn now. I counted. Twice.',
    'Stopped at the cairn on my way out. Old habit.',
    'Added my stone. The carved ones at the bottom still make no sense to me.',
  ],
  gw_lookout: [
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
