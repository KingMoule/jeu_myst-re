// Realm 2.0, Map 2.0 R1.1 (docs/design/map2.md §2, §4.2): the server realm's lands, places and topology as data. Pure
// data; the geography (src/game/realm/geo.ts) and the lands (lands.ts) grow the realm's ground from the seed, and the
// plan (plan.ts) lays its roads and route graph over them.
// The solo game never reads this file. Ids here are content ids from the realm's launch on: add, never rename.
// Names of districts, residents and the new roads are working names (the narrative designer may reword names, not ids).
import type { Band } from '../game/worldlike';
import { whenKiln } from './kilnopen';

/**
 * The sketch: 32 x 32 macro cells of 64 x 64 tiles, north up (map2 §2.2). Topology only since R1.1c: it says which lands
 * exist, which touch and over what (barriers), where crossings, hubs, pockets and beacons roughly belong, and which way
 * each land lies from the others. Coasts, borders, heights and roads are grown organically from the seed (geo.ts,
 * lands.ts, plan.ts): no line of this grid is ever drawn on the map. `~` sea; `=` the Sallowrun; `^` ridges (the Fell,
 * the Kilnback Ridges); `!` the Scald (cliffs); `#` the Ravel (chasm); `+` open crossing; `x` closed crossing; `*` beacon
 * site; digits and `w n t` hubs (REALM2_HUBS); `h q k g b u v` pockets (REALM2_POCKETS). A marker cell belongs to the
 * region of most of its four land neighbours.
 */
export const REALM2_SKETCH: readonly string[] = [
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~JJJJJJJJJJ=KKKKKKKLLLLLL#MMMM~',
  '~~JJJJJJJJJJ=KKKKKvKLLLL*L#MMMM~',
  '~~JJJJJJJJJJ=KKKKKKKLLLLLL#MMMM~',
  '~~JJJJwJJJJJ=KKKnKKKLLLLLLxMMMM~',
  '~~JJJJJJJJJJ+KKKKKKKLLLLLL#MMMM~',
  '~~JJJJJJJJJJ=KKKKKKKLL*LLL#MMMM~',
  '~~JJJJJJJJJJ=KKKKKKKLLLLLL#MMMM~',
  '~~JJJJJJJJJJ=KKKKKKKLLLLLL#####~',
  '~~IIIIIIIIII=^^^+^^^^^^^+^^^^^^~',
  '~~IIIIIIIIII=H*H*HHH*HH*HHHH*HH~',
  '~~IIII8IIIII=^^^+^^^^^^^^+^^^^^~',
  '~~IIIIIIIIII+GGGGGGGGGG!C9CCCCC~',
  '~~IIIIIIIIII=GGGGG7GGGG!CCCCCCC~',
  '~~^^^^^+^^^^=GGGGGGGGGGxCCCCCCC~',
  '~~AAAAAAAAAA=GGGGGGGGGG!CCCCCCC~',
  '~~AAAAAAAAAA=EEEEEEEEEEECCCCCCC~',
  '~~AAAAAAAAAA=EEEEEEEEEEECCCC3CC~',
  '~~AAAAA1AAAA+EEEE4EEEEEECCCCCCC~',
  '~~AAAhAAAAAA=EEEEEEEEEEECCCCCCC~',
  '~~AAAAAAAAqA=EEEEEEEkEEECCCCCgC~',
  '~~AAAAAAAAAA+EEEEEEEEEEECCCCCCC~',
  '~~BBBBBBBBB=DDDDDDDDFFFFFFFFFFF~',
  '~~BBBBBBBBB=DtDDDDDDFFFFFFFFFFF~',
  '~~BBBBBBBBB+DDDDDDDDFFFFFFFFFFF~',
  '~~BBB2BBBBB=DDDDDDDDFFFFFFFFFFF~',
  '~~BBBBBBBBB=DDDD5DDDFFFFFFFFFFF~',
  '~~BBBBBBBBB=DDDDDDDDFFFFF6FFFFF~',
  '~~BBBBBBbBB=DDDDDDDDFFFFFFFFFuF~',
  '~~~BBBBBBBB=DDDDDDDDFFFFFFFFFF~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
];

export type RegionId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M';
/** Today's zone key as a family (map2 §2.3): 1 forest, 2 fen, 3 ash, 4 snow. */
export type Family = 1 | 2 | 3 | 4;
export type RegionRole = 'start' | 'band' | 'frontier' | 'sealed';
/** How a route edge is travelled (population2 maps stair and ladder to pass, trail to road). */
export type RouteKind = 'road' | 'trail' | 'bridge' | 'ferry' | 'ford' | 'stair' | 'pass' | 'ladder';

/** An unwoven land (map2 §2.7): opens `order`-th (0: not in the queue, a later realm event), never before its day. */
export interface SealDef {
  order: number;
  notBefore: number;
  /** Crossings and land roads into it: the haze stands there until the land is woven. */
  thresholds: readonly string[];
  /** The threshold work that weaves it in (REALM2_WORKS), if any. */
  work?: string;
  deed: string;
}

export interface RegionDef {
  id: RegionId;
  name: string;
  family: Family;
  band: Band;
  role: RegionRole;
  ground: string;
  /** Sub-bands of the districts in road order from `entry` (pockets are separate). Never decreasing. */
  districts: readonly Band[];
  /**
   * Where road order starts: the start hub's id, or the crossing or land road it is entered by from a lower or equal
   * tier (the Wrackline from Gullwick's shore: its causeway from the Mirefen meets its deep end).
   */
  entry: string;
  /** Absent: woven at launch. */
  seal?: SealDef;
}

// Launch: A B C D E G H woven (Producer answer 2026-12-19: C opens at launch, seven lands); F I K J L open in that
// order; M is sealed for a later realm event.
export const REALM2_REGIONS: readonly RegionDef[] = [
  { id: 'A', name: 'Brindle Vale', family: 1, band: [1, 12], role: 'start', ground: 'meadows and old woods', districts: [[1, 4], [3, 6], [4, 8], [6, 10], [8, 12]], entry: 'brindlehollow' },
  { id: 'B', name: 'Sallowmere Levels', family: 2, band: [1, 12], role: 'start', ground: 'low wet fen, the delta', districts: [[1, 4], [4, 8], [6, 10], [8, 12]], entry: 'sallowmere' },
  { id: 'C', name: 'Gullwick Shore', family: 1, band: [1, 12], role: 'start', ground: 'heath and sea cliffs', districts: [[1, 4], [4, 8], [6, 10], [8, 12]], entry: 'gullwick' },
  { id: 'D', name: 'Mirefen', family: 2, band: [13, 28], role: 'band', ground: 'fen', districts: [[13, 17], [16, 20], [19, 24], [23, 28]], entry: 'ferrymans_bell' },
  { id: 'E', name: 'Briarholt', family: 1, band: [13, 28], role: 'band', ground: 'deep tangled forest', districts: [[13, 17], [15, 19], [18, 22], [21, 25], [24, 28]], entry: 'brindle_bridge' },
  {
    id: 'F', name: 'Wrackline', family: 1, band: [13, 28], role: 'band', ground: 'coast and salt flats', districts: [[13, 17], [17, 22], [21, 25], [24, 28]], entry: 'salt_road',
    seal: { order: 1, notBefore: 7, thresholds: ['causeway', 'salt_road'], work: 'weave_F', deed: 'drain a Gulper Wallow on the causeway' },
  },
  { id: 'G', name: 'Ashen Reach', family: 3, band: [27, 44], role: 'band', ground: 'smouldering ash hills', districts: [[27, 31], [30, 34], [33, 37], [36, 40], [40, 44]], entry: 'cinder_road' },
  { id: 'H', name: 'Kilnback Ridges', family: 3, band: [40, 52], role: 'frontier', ground: 'one long ridge valley, ash and snow', districts: [[40, 43], [41, 45], [43, 47], [45, 49], [47, 52]], entry: 'cinder_notch_s' },
  {
    id: 'I', name: 'Greyfell', family: 4, band: [27, 44], role: 'band', ground: 'upland moor, light snow', districts: [[27, 31], [31, 35], [35, 39], [39, 44]], entry: 'fellstair',
    seal: { order: 2, notBefore: 12, thresholds: ['fellstair', 'heronford'], work: 'weave_I', deed: 'break the camp holding the far bank of the Heronford' },
  },
  {
    id: 'J', name: 'Whitewold', family: 4, band: [43, 62], role: 'band', ground: 'deep snow', districts: [[43, 47], [47, 51], [51, 55], [54, 58], [58, 62]], entry: 'moor_road',
    seal: { order: 4, notBefore: 24, thresholds: ['moor_road', 'hoarbridge'], work: 'weave_J', deed: 'break the Rime Lair at the Hoarbridge' },
  },
  {
    id: 'K', name: 'Clinkerlands', family: 3, band: [43, 62], role: 'band', ground: 'slag fields', districts: [[43, 47], [47, 52], [51, 56], [56, 62]], entry: 'cinder_notch_n',
    seal: { order: 3, notBefore: 18, thresholds: ['cinder_notch_n', 'slag_road'], work: 'weave_K', deed: 'hold the Notch beacon linked for two hours' },
  },
  {
    id: 'L', name: 'The Unwatched', family: 4, band: [50, 62], role: 'frontier', ground: 'snow and ash over ruins', districts: [[50, 53], [52, 56], [55, 59], [58, 62]], entry: 'smokestair_n',
    seal: { order: 5, notBefore: 30, thresholds: ['smokestair_n'], work: 'weave_L', deed: 'every Kilnback beacon linked at once' },
  },
  {
    id: 'M', name: 'The Hushlands', family: 3, band: [60, 90], role: 'sealed', ground: 'terrain only until opened', districts: [[60, 70], [70, 80], [80, 90]], entry: 'threadbridge',
    seal: { order: 0, notBefore: 0, thresholds: ['threadbridge'], deed: 'a later realm event: the cairn sentence read, the Threadbridge mended' },
  },
];

export type ResidentArchetype = 'grinder' | 'hunter' | 'gatherer' | 'crafter' | 'merchant' | 'casual' | 'mason' | 'grower' | 'hauler';

/** An authored adventurer living at a hub (map2 §2.8, population2 R2.5): their trade and recurring need there. */
export interface ResidentDef {
  name: string;
  archetype: ResidentArchetype;
  trade: string;
  /** An item id they keep asking for at this hub. */
  need?: string;
  /** A hub they haul to. */
  haulTo?: string;
  /** A district or pocket id they want an escort to. */
  escort?: string;
}

export type HubKind = 'capital' | 'village' | 'outpost' | 'fort';

export interface HubDef {
  id: string;
  name: string;
  /** Its marker in the sketch. */
  mark: string;
  kind: HubKind;
  /** A start hub (the start picker's cards, map2 §7). */
  start?: true;
  /** Side of the stamp in tiles (capital 128, villages ~32); the safe ground is the stamp. */
  size: number;
  /** Stations and services (non-capital hubs also get the outpost kit: factor, board, watchfire). */
  services: readonly string[];
  residents: readonly ResidentDef[];
  /** A donation slot (a work in REALM2_WORKS). */
  donation?: string;
}

export const REALM2_HUBS: readonly HubDef[] = [
  {
    id: 'brindlehollow', name: 'Brindlehollow', mark: '1', kind: 'capital', start: true, size: 128,
    services: ['forge', 'workbench', 'hearth', 'alembic', 'market', 'bank', 'guild_hall', 'lodge', 'tannery', 'mason_yard', 'field', 'croft', 'board', 'vendor', 'runestone', 'ledger', ...whenKiln(['kiln'])],
    residents: [
      { name: 'Pellmund', archetype: 'mason', trade: 'mason', need: 'st_fenslate' },
      { name: 'SaltyKettle', archetype: 'crafter', trade: 'cook', need: 'fish_pike' },
      { name: 'Ivewyn', archetype: 'merchant', trade: 'merchant', need: 'food_pike', haulTo: 'scorchwell' },
    ],
  },
  {
    id: 'sallowmere', name: 'Sallowmere', mark: '2', kind: 'village', start: true, size: 32,
    services: ['hearth', 'workbench', 'field', 'ferry', 'vendor'],
    residents: [
      { name: 'Fenric', archetype: 'gatherer', trade: 'fisher', need: 'bar_copper' },
      { name: 'LilPebble', archetype: 'casual', trade: 'newcomer', escort: 'drowned_barrow' },
    ],
  },
  {
    id: 'gullwick', name: 'Gullwick', mark: '3', kind: 'village', start: true, size: 32,
    services: ['hearth', 'forge', 'jetty', 'vendor'],
    residents: [
      { name: 'Morwenna', archetype: 'crafter', trade: 'cook', need: 'herb_dawnpetal' },
      { name: 'TideTinker', archetype: 'gatherer', trade: 'cliff miner', need: 'food_minnow' },
    ],
  },
  {
    id: 'hollin_cross', name: 'Hollin Cross', mark: '4', kind: 'village', size: 32, donation: 'hollin_alembic',
    services: ['forge', 'workbench'],
    residents: [
      { name: 'Corvash', archetype: 'crafter', trade: 'smith', need: 'ore_iron' },
      { name: 'SneakyBadger', archetype: 'hunter', trade: 'trapper', need: 'pot_heal_2' },
    ],
  },
  {
    id: 'lampwrights_landing', name: "Lampwright's Landing", mark: '5', kind: 'village', size: 32,
    services: ['alembic', 'hearth'],
    residents: [
      { name: 'Syliel', archetype: 'crafter', trade: 'alchemist', need: 'herb_dawnpetal' },
      { name: 'Dunthas', archetype: 'gatherer', trade: 'pike fisher', need: 'bait_rootmash' },
    ],
  },
  {
    id: 'saltcote', name: 'Saltcote', mark: '6', kind: 'village', size: 32,
    services: ['hearth', 'quartermaster'],
    residents: [
      { name: 'Merrit', archetype: 'merchant', trade: 'salter', need: 'plank_oak' },
      { name: 'Kelda', archetype: 'grinder', trade: 'fighter', need: 'food_trout' },
    ],
  },
  {
    id: 'scorchwell', name: 'Scorchwell Redoubt', mark: '7', kind: 'outpost', size: 24,
    services: ['quartermaster', 'well'],
    residents: [
      { name: 'Torgar', archetype: 'grinder', trade: 'fighter', need: 'food_pike' },
      { name: 'Quinelle', archetype: 'hauler', trade: 'beacon-keeper', need: 'log_ash' },
      { name: 'GrimSpoon', archetype: 'crafter', trade: 'cook', need: 'fish_pike' },
    ],
  },
  {
    id: 'harpstead', name: 'Harpstead', mark: '8', kind: 'village', size: 32,
    services: ['tannery', 'lodge'],
    residents: [
      { name: 'Ardwen', archetype: 'crafter', trade: 'tanner', need: 'ore_iron' },
      { name: 'WoolyRook', archetype: 'hunter', trade: 'herder', need: 'food_trout' },
    ],
  },
  {
    id: 'beaconhold', name: 'Beaconhold', mark: '9', kind: 'fort', size: 32,
    services: ['forge'],
    residents: [
      { name: 'Osk', archetype: 'hauler', trade: 'warden', need: 'log_ash' },
      { name: 'Hesk', archetype: 'crafter', trade: 'smith', need: 'ore_cobalt' },
    ],
  },
  {
    id: 'rimegarth', name: 'Rimegarth', mark: 'w', kind: 'village', size: 32,
    services: ['hearth', 'alembic'],
    residents: [
      { name: 'Isgerd', archetype: 'crafter', trade: 'alchemist', need: 'herb_emberthistle' },
      { name: 'FrostNib', archetype: 'gatherer', trade: 'miner', need: 'food_pike' },
    ],
  },
  {
    id: 'slagwatch', name: 'Slagwatch', mark: 'n', kind: 'fort', size: 32,
    services: ['forge', 'quartermaster'],
    residents: [
      { name: 'Kobben', archetype: 'crafter', trade: 'smith', need: 'log_ash' },
      { name: 'Vashti', archetype: 'grinder', trade: 'fighter', need: 'food_pike' },
    ],
  },
  {
    id: 'sallowmere_stockade', name: 'Sallowmere Stockade', mark: 't', kind: 'outpost', size: 24,
    services: [],
    residents: [
      { name: 'IronGoose', archetype: 'grinder', trade: 'fighter', need: 'food_trout' },
      { name: 'Halka', archetype: 'gatherer', trade: 'gatherer', escort: 'D4' },
    ],
  },
];

/** Every non-capital hub carries the outpost kit (map2 §2.8). */
export const HUB_KIT: readonly string[] = ['factor', 'board', 'watchfire'];

/** A pocket (map2 §2.3): a disc that breaks its land's band rule. */
export interface PocketDef {
  id: string;
  name: string;
  mark: string;
  band: Band;
  /** Disc radius in tiles. */
  radius: number;
  /**
   * Its heart (R1.9): `stair` the Hollow Stair's entrance; `lair` a camp at band top; `calm` a warm hollow where no
   * monster haunts and rare herbs grow (map2 §2.3).
   */
  heart: 'stair' | 'lair' | 'calm';
}

export const REALM2_POCKETS: readonly PocketDef[] = [
  { id: 'hollow_stair', name: 'The Hollow Stair', mark: 'h', band: [5, 17], radius: 32, heart: 'stair' },
  { id: 'old_quarry', name: 'The Old Quarry', mark: 'q', band: [16, 22], radius: 40, heart: 'lair' },
  { id: 'drowned_barrow', name: 'The Drowned Barrow', mark: 'b', band: [14, 20], radius: 40, heart: 'lair' },
  { id: 'gull_caves', name: 'The Gull Caves', mark: 'g', band: [15, 20], radius: 36, heart: 'lair' },
  { id: 'hollin_keep', name: 'Hollin Keep', mark: 'k', band: [30, 36], radius: 40, heart: 'lair' },
  { id: 'sunken_steps', name: 'The Sunken Steps', mark: 'u', band: [32, 40], radius: 36, heart: 'lair' },
  { id: 'stillwater_hollow', name: 'Stillwater Hollow', mark: 'v', band: [20, 26], radius: 48, heart: 'calm' },
];

/**
 * A crossing (map2 §2.4): a `+` or `x` on a barrier, or a land road over a land border (`to` set; the gates that
 * thresholds and roads between lands go through). Which lands it joins is read from the sketch.
 */
export interface CrossingDef {
  id: string;
  name: string;
  /** The barrier cell (its marker), or for a land road the cell on its first side. */
  at: readonly [number, number];
  /** A land road: the cell across the border from `at`. */
  to?: readonly [number, number];
  kind: RouteKind;
  guard?: { band: Band; note: string };
  /** A dangerous shortcut on purpose (it skips a tier): left out of the band-rise rule. */
  shortcut?: true;
  /** Closed until this work is built. */
  work?: string;
}

export const REALM2_CROSSINGS: readonly CrossingDef[] = [
  { id: 'brindle_bridge', name: 'Brindle Bridge', at: [12, 18], kind: 'bridge' },
  { id: 'old_span', name: 'the Old Span', at: [12, 21], kind: 'bridge' },
  { id: 'ferrymans_bell', name: "Ferryman's Bell", at: [11, 24], kind: 'ferry' },
  { id: 'heronford', name: 'the Heronford', at: [12, 12], kind: 'ford', guard: { band: [30, 30], note: 'a camp holds the far bank' } },
  { id: 'hoarbridge', name: 'the Hoarbridge', at: [12, 5], kind: 'bridge', guard: { band: [50, 50], note: 'a Rime Lair at its west end' } },
  { id: 'fellstair', name: 'the Fellstair', at: [7, 14], kind: 'stair', shortcut: true, guard: { band: [24, 24], note: 'the moor is hard ground' } },
  { id: 'cinder_notch_s', name: 'the Cinder Notch', at: [16, 11], kind: 'pass', guard: { band: [40, 40], note: 'a Cinder Den in the notch' } },
  { id: 'cinder_notch_n', name: 'the Cinder Notch, north', at: [16, 9], kind: 'pass' },
  { id: 'smokestair_s', name: 'the Smokestair', at: [25, 11], kind: 'stair', shortcut: true, guard: { band: [40, 40], note: "Beaconhold's wardens" } },
  { id: 'smokestair_n', name: 'the Smokestair, north', at: [24, 9], kind: 'stair' },
  { id: 'scald_ladder', name: 'the Scald Ladder', at: [23, 14], kind: 'ladder', work: 'scald_ladder' },
  { id: 'threadbridge', name: 'the Threadbridge', at: [26, 4], kind: 'bridge' },
  // land roads over land borders
  { id: 'levels_road', name: 'the Levels Road', at: [6, 21], to: [6, 22], kind: 'road' },
  { id: 'fen_road', name: 'the Fen Road', at: [16, 21], to: [16, 22], kind: 'road' },
  { id: 'cinder_road', name: 'the Cinder Road', at: [18, 16], to: [18, 15], kind: 'road' },
  { id: 'shore_road', name: 'the Shore Road', at: [23, 17], to: [24, 17], kind: 'road' },
  // C at launch: a second road from Gullwick's shore to the Briarholt, so the third start also touches T2 two ways
  { id: 'strand_path', name: 'the Strand Path', at: [23, 20], to: [24, 20], kind: 'road' },
  { id: 'causeway', name: 'the Causeway', at: [19, 25], to: [20, 25], kind: 'road' },
  { id: 'salt_road', name: 'the Salt Road', at: [27, 21], to: [27, 22], kind: 'road' },
  { id: 'moor_road', name: 'the Moor Road', at: [6, 9], to: [6, 8], kind: 'road' },
  { id: 'slag_road', name: 'the Slag Road', at: [19, 4], to: [20, 4], kind: 'road' },
];

/** A beacon site of the Beacon Line (map2 §2.6): it counts while lit and linked (the site `after` it is lit). */
export interface BeaconDef {
  id: string;
  name: string;
  at: readonly [number, number];
  /** The site before it in the chain; absent: a root. */
  after?: string;
  /** A root only once this land is woven (Beaconhold becomes the second root with the Unwatched). */
  rootWhen?: RegionId;
  /** The solo place it stands for, if any. */
  place?: string;
}

export const REALM2_BEACONS: readonly BeaconDef[] = [
  { id: 'old_beacon', name: 'the Old Beacon', at: [14, 12], place: 'ar_beacon' },
  { id: 'notch_beacon', name: 'the Notch Beacon', at: [16, 10], after: 'old_beacon' },
  { id: 'west_spur', name: 'the West Spur', at: [14, 10], after: 'notch_beacon' },
  { id: 'miners_cut', name: "the Miners' Cut", at: [20, 10], after: 'notch_beacon' },
  { id: 'tally_stone', name: 'the Tally Stone', at: [23, 10], after: 'miners_cut' },
  { id: 'east_watch', name: 'the East Watch', at: [28, 10], after: 'tally_stone' },
  { id: 'beaconhold_lamp', name: 'the Beaconhold Lamp', at: [25, 12], rootWhen: 'L' },
  { id: 'hush_ward', name: 'the Hush Ward', at: [22, 6], after: 'beaconhold_lamp' },
  { id: 'far_light', name: 'the Far Light', at: [24, 2], after: 'hush_ward' },
];

export type WorkKind = 'threshold' | 'crossing' | 'donation';

/**
 * A work the realm fills together (map2 §2.7, §3.3): authored goods (item ids; real transfers, never minted) and one
 * deed. Quantities are provisional: the game designer sizes them so adventurers alone would fill one by about twice
 * its land's notBefore day.
 */
export interface WorkDef {
  id: string;
  name: string;
  kind: WorkKind;
  /** The crossing or hub it stands at. */
  at: string;
  /** A threshold work weaves this land in. */
  weaves?: RegionId;
  /** Open for donations once this land is woven. */
  after?: RegionId;
  goods: readonly { id: string; qty: number }[];
  gold?: number;
  deed?: string;
}

export const REALM2_WORKS: readonly WorkDef[] = [
  { id: 'weave_F', name: 'Raise the Causeway', kind: 'threshold', at: 'causeway', weaves: 'F', goods: [{ id: 'blk_slate', qty: 400 }, { id: 'plank_oak', qty: 300 }, { id: 'fish_pike', qty: 150 }], deed: 'drain a Gulper Wallow' },
  { id: 'weave_I', name: 'Recut the Fellstair', kind: 'threshold', at: 'fellstair', weaves: 'I', goods: [{ id: 'blk_field', qty: 600 }], deed: 'break the far-bank camp' },
  { id: 'weave_K', name: 'Gate the Notch', kind: 'threshold', at: 'cinder_notch_n', weaves: 'K', goods: [{ id: 'bar_iron', qty: 300 }, { id: 'bar_cobalt', qty: 200 }], deed: 'hold the Notch beacon linked for two hours' },
  { id: 'weave_J', name: 'Clear the Hoarbridge', kind: 'threshold', at: 'hoarbridge', weaves: 'J', goods: [{ id: 'plank_ash', qty: 300 }, { id: 'bar_cobalt', qty: 200 }], deed: 'break the Rime Lair' },
  { id: 'weave_L', name: 'Light the Ridges', kind: 'threshold', at: 'smokestair_n', weaves: 'L', goods: [], deed: 'every Kilnback beacon linked at once' },
  { id: 'scald_ladder', name: 'The Scald Ladder', kind: 'crossing', at: 'scald_ladder', after: 'C', goods: [{ id: 'blk_field', qty: 300 }, { id: 'plank_oak', qty: 200 }] },
  { id: 'heronford_bridge', name: 'The Heronford Bridge', kind: 'crossing', at: 'heronford', after: 'I', goods: [{ id: 'blk_field', qty: 200 }, { id: 'plank_ash', qty: 100 }] },
  { id: 'hollin_alembic', name: 'An Alembic for Hollin Cross', kind: 'donation', at: 'hollin_cross', after: 'E', gold: 5000, goods: [{ id: 'bar_copper', qty: 40 }, { id: 'herb_mirewort', qty: 60 }] },
];

/**
 * A unique place of the server realm (map2 §2.11, §4.3 "one-off places keep their ids"): placed once, in its land.
 * A solo place keeps its id, its story and its words (data/places.ts); the Old Beacon is the root beacon site instead.
 */
export interface RealmPlaceDef {
  /** The place's content id (data/places.ts PLACES). */
  id: string;
  land: RegionId;
  /** Straight-line tiles from a hub, or from a place placed before it in this list. */
  from: { hub?: string; place?: string; ring: readonly [number, number] };
  /**
   * Its own spot, from that hub's middle, when that is dry ground of the land, 24 tiles off the other places; else the ring's pick. Old Rootgrubber's: near enough for the goal that sends new players to him.
   */
  at?: readonly [number, number];
  /** In a district whose band reaches this level (Old Rootgrubber's wallow: his level). */
  level?: number;
  /** By water (the skiff). */
  shore?: true;
  /** Near trees of this node kind (the Bee Tree), when there are some. */
  grove?: string;
}

export const REALM2_PLACES: readonly RealmPlaceDef[] = [
  { id: 'gw_lookout', land: 'A', from: { hub: 'brindlehollow', ring: [50, 110] } },
  { id: 'gw_cairn', land: 'A', from: { hub: 'brindlehollow', ring: [40, 90] } },
  { id: 'gw_cache', land: 'A', from: { hub: 'brindlehollow', ring: [50, 130] } },
  { id: 'gw_den', land: 'A', from: { hub: 'brindlehollow', ring: [80, 220] }, level: 7, at: [-112, 4] },
  { id: 'gw_beetree', land: 'A', from: { hub: 'brindlehollow', ring: [40, 140] }, grove: 'tree_pine' },
  { id: 'mf_skiff', land: 'B', from: { hub: 'sallowmere', ring: [40, 180] }, shore: true },
  { id: 'mf_shrine', land: 'D', from: { hub: 'lampwrights_landing', ring: [60, 220] } },
  { id: 'mf_lantern', land: 'D', from: { hub: 'lampwrights_landing', ring: [90, 260] } },
  { id: 'ar_forge', land: 'G', from: { hub: 'scorchwell', ring: [60, 220] } },
  { id: 'ww_sleeper', land: 'J', from: { hub: 'rimegarth', ring: [100, 280] } },
  { id: 'ww_page_a', land: 'J', from: { place: 'ww_sleeper', ring: [8, 16] } },
  { id: 'ww_page_b', land: 'J', from: { place: 'ww_sleeper', ring: [8, 16] } },
  { id: 'ww_page_c', land: 'J', from: { place: 'ww_sleeper', ring: [8, 16] } },
  { id: 'ww_harp', land: 'J', from: { hub: 'rimegarth', ring: [80, 260] } },
  // the wild between the towns (wildlands.ts WILD_LANDS): last, so that none before them moves
  { id: 'wl_reeds', land: 'B', from: { hub: 'sallowmere', ring: [90, 260] }, shore: true },
  { id: 'wl_lamp', land: 'C', from: { hub: 'gullwick', ring: [70, 240] }, shore: true },
  { id: 'wl_sett', land: 'E', from: { hub: 'hollin_cross', ring: [80, 260] }, level: 21 },
  { id: 'wl_row', land: 'H', from: { hub: 'beaconhold', ring: [80, 220] } },
];

/** The world bosses' lairs (map2 §4.3): where each wakes on the big map, in its land's deepest district. */
export const REALM2_LAIRS: readonly { boss: string; land: RegionId }[] = [
  { boss: 'wb_mossback', land: 'E' },
  { boss: 'wb_murkmother', land: 'D' },
  { boss: 'wb_kilnheart', land: 'G' },
  { boss: 'wb_shepherd', land: 'J' },
];

/**
 * Camps that hold a guarded crossing (map2 §2.4): on the given land's side, this far along its road, at this level (the
 * crossing's guard band). The Fellstair's guard is a warden's mark on its signpost; the Smokestair's, Beaconhold.
 */
export const REALM2_GUARDS: readonly { crossing: string; land: RegionId; dist: number }[] = [
  { crossing: 'heronford', land: 'G', dist: 26 },
  { crossing: 'hoarbridge', land: 'J', dist: 24 },
  { crossing: 'cinder_notch_s', land: 'H', dist: 26 },
];

/** Map2 §2.1: the size of the server realm. */
export const REALM2_CELLS = 32;
export const REALM2_CELL = 64;
export const REALM2_SIZE = REALM2_CELLS * REALM2_CELL;

/**
 * The server realm's seed (map2 R1.1b): one realm, so one pinned seed, picked offline by scripts/realm2seed.ts as the
 * geography whose lands best fit the sketch's topology (every hard constraint of game/realm/lands.ts).
 */
export const REALM2_SEED = 1122;
