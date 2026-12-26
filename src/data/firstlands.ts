// The first lands (docs/design/first-lands.md): the ground round Brindlehollow on the shared realm. Data only. Every
// `at` is tiles from the town's middle (x east, y south). Not in PLACES: the solo generator walks that list, and the
// solo world has none of this.
import type { LandDef } from './lands';

/**
 * A hunting ground near the first town: the ordinary haunts and nests inside its circle keep their tiles and take this
 * kind; their level climbs from the first of `levels` on the side of the town to the last on the far side. Of a kind
 * that attacks on sight, one haunt in three stays (realm/firsthaunts.ts). Circles never overlap.
 */
export interface FirstHaunt {
  kind: string;
  at: readonly [number, number];
  r: number;
  levels: readonly [lo: number, hi: number];
  /** How many a haunt holds. */
  max: number;
}

export const FIRST_HAUNTS: readonly FirstHaunt[] = [
  { kind: 'moss_slime', at: [0, 82], r: 22, levels: [1, 2], max: 2 },
  { kind: 'boar', at: [-80, -6], r: 20, levels: [3, 4], max: 2 },
  { kind: 'bramblekite', at: [95, -12], r: 22, levels: [3, 5], max: 2 },
  { kind: 'stonebrow_ram', at: [125, -95], r: 26, levels: [5, 7], max: 1 },
  { kind: 'mossweaver', at: [-80, -78], r: 18, levels: [6, 8], max: 2 },
  { kind: 'wolf', at: [48, -130], r: 22, levels: [7, 9], max: 2 },
  // the south, past 120 tiles: the woods above the great water. Snagroots strike nobody who leaves them alone
  { kind: 'snagroot', at: [-56, 142], r: 22, levels: [8, 12], max: 2 },
  { kind: 'snagroot', at: [-10, 142], r: 22, levels: [8, 12], max: 2 },
  { kind: 'snagroot', at: [33, 141], r: 20, levels: [8, 12], max: 2 },
];

// ------------------------------------------------------------------------------------------------ the places (§2)
/** What stands at a first land (drawn by render/firstlands.ts). The first night's seven, and the second's. */
export type FirstKind = 'gauge' | 'weir' | 'sack' | 'bowl' | 'knock' | 'rub' | 'rows' | 'hut' | 'thorn';

export interface FirstLand extends LandDef {
  kind: FirstKind;
  /** The gate one leaves by. */
  gate: 'Bridge Gate' | 'Kindling Gate' | 'Levels Gate' | 'Fell Gate' | 'Croft Gate';
  at: readonly [number, number];
  /** What must be near: a road within 6 tiles, water within 4. */
  by?: 'road' | 'water';
  /** Tiles all round it that must be open. */
  clear: 1 | 2;
  /** Always stands: it may stand in a pocket, and where its spot has no such ground, off the road or farther off. */
  sure?: true;
}

export const FIRST_LANDS: readonly FirstLand[] = [
  { id: 'fl_gauge', kind: 'gauge', name: 'The Back-Load Gauge', gate: 'Kindling Gate', at: [-54, -32], by: 'road', clear: 2, opens: 'card', hint: 'Two posts and a notch. Click to leave a load', spent: 'Your back is light already' },
  { id: 'fl_weir', kind: 'weir', name: 'The Withy Weir', gate: 'Levels Gate', at: [-36, 58], by: 'water', clear: 1, opens: 'card', hint: 'A gap, and the fish know it. Click to close it', spent: 'Shut. Something is already bumping about in there' },
  { id: 'fl_sack', kind: 'sack', name: 'The Swinging Sack', gate: 'Bridge Gate', at: [63, -19], clear: 2, opens: 'act', hint: 'Flour, rope, bad intentions. Click to step up' },
  { id: 'fl_bowl', kind: 'bowl', name: 'The Button Bowl', gate: 'Fell Gate', at: [4, -60], clear: 2, opens: 'act', hint: 'Slime-smooth, and full of silt. Click to wash it', spent: 'Clean, for now', after: { quest: 'q_clean_enough', line: 'A chipped cup hangs on it now. Click to wash it' } },
  { id: 'fl_knock', kind: 'knock', name: 'The Knocking Stone', gate: 'Bridge Gate', at: [56, -45], clear: 2, opens: 'act', hint: 'Rap it, and listen' },
  { id: 'fl_rub', kind: 'rub', name: 'The Boar Rub', gate: 'Kindling Gate', at: [-74, -6], clear: 2, opens: 'act', hint: 'Rubbed smooth to the height of a boar. Click to read it', after: { quest: 'q_shoulder_high', line: 'Somebody has been leaning here. Click to read it', read: 'Smooth to the height of a boar, then bark, then one more bare patch. Nothing in the wallow stands that tall.' } },
  { id: 'fl_rows', kind: 'rows', name: 'The Runaway Rows', gate: 'Croft Gate', at: [6, 60], clear: 2, opens: 'card', hint: "Hearthroot, and nobody's field. Click to pull some", spent: 'Leave it to grow', after: { quest: 'q_nobodys_supper', line: 'Somebody has left a spoon here. Click to pull some' } },
  { id: 'fl_hut', kind: 'hut', name: "The Toll-Keeper's Hut", gate: 'Bridge Gate', at: [124, 34], by: 'road', clear: 2, sure: true, opens: 'card', hint: 'Lv 5-14 past here. Bring food. Click to read the board' },
  { id: 'fl_thorn', kind: 'thorn', name: 'The Lost-and-Found Thorn', gate: 'Levels Gate', at: [-66, 29], by: 'road', clear: 2, sure: true, opens: 'card', hint: 'Six pegs. Hang something worth as much, take one, once a day. Click to look', spent: 'You have had your swap today. Click to look' },
];
// (no prototype: ids come from players and saves, and 'constructor' is no land)
export const FIRST_LAND: Readonly<Record<string, FirstLand>> = Object.assign(Object.create(null), Object.fromEntries(FIRST_LANDS.map((l) => [l.id, l])));

/** Minnow shoals, each on the water nearest its spot beside a reached bank: the lake past Bridge Gate. */
export const FIRST_SHOALS: readonly (readonly [number, number])[] = [[84, -43], [90, -47], [78, -38], [79, -32]];

/** The gauge: a load of either size, and how long the back stays light. */
export const GAUGE_LOADS: readonly { act: string; qty: number; dur: number }[] = [
  { act: 'load10', qty: 10, dur: 900 },
  { act: 'load20', qty: 20, dur: 1800 },
];
export const GAUGE_TAKES = 'log_pine';
export const GAUGE_BOON = 'boon_lightload';
/** The weir: what shuts it, and what waits in it after a Dawn. */
export const WEIR_TAKES = { id: 'st_fieldstone', qty: 1 } as const;
export const WEIR_GIVES = { id: 'fish_minnow', qty: 4 } as const;
/** The sack: seconds between swings, the ring's radius (tiles), how long it shows by the run so far, the server's grace. */
export const SACK = { every: 5, ring: 1.6, shown: [[0, 1.3], [3, 1.0], [7, 0.8]], graceMs: 150, boonAt: 3, boon: 'boon_lightfeet' } as const;
/** The bowl: by a hash of the player and the realm day, out of 100. */
export const BOWL_FINDS: readonly { upTo: number; id?: string; qty: readonly [number, number] }[] = [
  { upTo: 40, id: 'ore_copper', qty: [1, 3] },
  { upTo: 65, qty: [6, 6] }, // gold
  { upTo: 85, id: 'seed_hearthroot', qty: [2, 2] },
  { upTo: 95, id: 'kite_pinion', qty: [1, 1] },
  { upTo: 100, id: 'cur_coin', qty: [1, 1] },
];
/** The knocking stone hears this far. */
export const KNOCK_RANGE = 40;
/** The rows: what is pulled with nothing put back, at most, and the seed that is put back. */
export const ROWS = { crop: 'crop_hearthroot', seed: 'seed_hearthroot', least: 2, most: 5 } as const;
/** Without a mouse: the nearest first land shows its name and hint from this near. */
export const LAND_PLATE_NEAR = 4;
/**
 * The hut: the toll, what counts since OUT and how many of it, what comes with BACK. `chalked`: the marks that were there
 * before anybody asked. `levels`: of what hunts within 45 tiles of it on the live realm (tests/fl-hut.test.ts holds it so).
 */
export const HUT = { toll: 1, kills: 5, hunters: ['wolf', 'bandit', 'snagroot'] as readonly string[], gives: { id: 'pot_heal_1', qty: 2 }, chalked: { out: 14, back: 11 }, levels: [5, 14] } as const;
/**
 * The thorn: a good a peg, one unit of each, and what may hang there (a material of these tiers and base value; the rest
 * of the rule is `thornTakes`, game/firstlands/thorn.ts). `pegs`: what hung there before anybody of this realm came by.
 */
export const THORN = {
  pegs: ['log_pine', 'log_pine', 'hide', 'ore_copper', 'st_fieldstone', 'herb_dawnpetal'] as readonly string[],
  tiers: [1, 2] as const,
  value: [3, 20] as const,
  /** Passers-by: from how near (tiles), and how many swaps of theirs the whole realm sees in a day. */
  near: 12,
  folkADay: 6,
  /** They hang nothing worth more: in a day what hangs never falls in worth, and six pegs at the top would shut the tree to a player's goods. */
  folkMost: 12,
  /** At each turn of the realm's day the dearest so many are claimed, and what hung there at first is back. */
  claimed: 2,
  /** Passers-by hang no more than so many of one good. */
  alike: 2,
} as const;
