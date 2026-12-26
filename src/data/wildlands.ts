// The wild between the towns (docs/design/wild2.md), in the server realm only: its beasts' haunts and its small places.
import type { LandDef } from './lands';

/**
 * Which haunts of a land its wild beasts take over. Read by realm/wildhaunts.ts once per chunk; nothing here is saved, so
 * a row may be tuned at any release.
 */
export interface WildHaunt {
  /** A kind of REALM2_MONSTERS with `wild`; its `region` and `band` say where. */
  kind: string;
  /** Of a hundred ordinary haunts of that land within its band, how many are its own. */
  share: number;
  /** How many live there together. */
  max: number;
  /** What its own hash is seeded with: never another row's, and never changed (its haunts would move). */
  salt: number;
}

/** In order: a haunt is the first row's that claims it. */
export const WILD_HAUNTS: readonly WildHaunt[] = [
  { kind: 'whinhare', share: 24, max: 3, salt: 0x3a17 },
  { kind: 'filchbrock', share: 18, max: 2, salt: 0x3a18 },
  { kind: 'cairnback', share: 20, max: 2, salt: 0x3a1a },
  // (always for two: they are a pair; until the second has come, the first is an ordinary beast)
  { kind: 'slagyoke', share: 14, max: 2, salt: 0x3a19 },
];

/** What stands at each (drawn by render/wildlands.ts, run by game/wildplaces/<kind>.ts). */
export type WildKind = 'reeds' | 'wrecklamp' | 'sett' | 'cairnrow';

export interface WildLand extends LandDef {
  kind: WildKind;
  /** Tiles round it where no beast starts a fight (they strike back all the same): its act asks for all of one's attention. */
  still?: number;
}

/** Where each stands: its row of REALM2_PLACES (realm2.ts), under the same id. */
export const WILD_LANDS: readonly WildLand[] = [
  { id: 'wl_reeds', kind: 'reeds', name: 'The Answering Reeds', zone: 2, still: 6, opens: 'card', hint: 'Three cut reeds in the bank. Click to blow one', spent: 'Quiet. It has sung enough for today' },
  { id: 'wl_lamp', kind: 'wrecklamp', name: "The Wreckers' Lamp", opens: 'card', hint: 'A lamp where no harbour ever was. Click to look at it', spent: 'Burning. Whatever sees it will be in by Dawn' },
  { id: 'wl_sett', kind: 'sett', name: 'The Three-Door Sett', zone: 2, opens: 'card', hint: 'Three holes in one bank. Click to look them over', spent: 'Stopped up from inside, all three' },
  { id: 'wl_row', kind: 'cairnrow', name: 'The Miscounted Row', zone: 3, opens: 'card', hint: 'Seven cairns in a row. Click to count them again', spent: 'Six cairns in a row' },
];

/** The reeds: how many notes each call has, and what is on the bank after the last (by a hash of the player and the day, out of 100). */
export const REED_CALLS = [3, 4, 5] as const;
export const REED_NOTES = ['low', 'middle', 'high'] as const;
export const REED_FINDS: readonly { upTo: number; id: string; qty: number }[] = [
  { upTo: 45, id: 'fish_minnow', qty: 4 },
  { upTo: 80, id: 'herb_dawnpetal', qty: 3 },
  { upTo: 100, id: 'hide', qty: 2 },
];

/** What a pilferer has in its jaws (docs/design/wild2.md §2.2; by a hash of the beast and the minute it found it, out of 100). */
export const PILFER_FINDS: readonly { upTo: number; id: string; qty: number }[] = [
  { upTo: 45, id: 'honeycomb', qty: 1 },
  { upTo: 80, id: 'fish_bream', qty: 1 },
  { upTo: 100, id: 'burl_oak', qty: 1 },
];
/** What the Wreckers' Lamp burns in a night, and what is in on the shingle after it (§4.2; by a hash of the player and the day). */
export const LAMP_BURNS = { id: 'log_pitch', qty: 2 };
export const LAMP_FINDS: readonly { upTo: number; id: string; qty: number }[] = [
  { upTo: 50, id: 'plank_pine', qty: 4 },
  { upTo: 80, id: 'fish_eel', qty: 4 },
  { upTo: 100, id: 'cur_coin', qty: 2 },
];

/** What the Three-Door Sett's owner keeps behind its third door ("Release 2" there; by a hash of the player and the day). */
export const SETT_FINDS: readonly { upTo: number; id: string; qty: number }[] = [
  { upTo: 10, id: 'pt_pilferclaw', qty: 1 },
  { upTo: 45, id: 'ware_crock', qty: 3 },
  { upTo: 75, id: 'leather_miretan', qty: 1 },
  { upTo: 100, id: 'hone_flint', qty: 1 },
];
/** The levels of what is called up at each (`least` and how many above it), and how much of its life the odd cairn gets up without. */
export const SETT_LEVELS = { least: 18, span: 7 };
export const ROW_LEVELS = { least: 46, span: 5 };
export const ROW_WORN = 0.3;
/** How many cairns stand in the row. */
export const ROW_COUNT = 7;

// ---- the posted hunt (docs/design/wild2.md, "Release 2, slice 1"): one named wild beast at a time, on the Contract Boards.

/** A road one kind may be hunted along: its two ends (REALM2_HUBS), and the road nodes it goes by where the short way misses the kind's land. */
export interface HuntWay {
  kind: string;
  ends: readonly [string, string];
  via?: readonly string[];
}
/** Never read back from a save (a posting keeps what it says), so a row may be tuned at any release. */
export const HUNT_WAYS: readonly HuntWay[] = [
  // (the two are neighbours: the way goes round by the heath, whose far side is a hare's)
  { kind: 'whinhare', ends: ['gullwick', 'beaconhold'], via: ['C2'] },
  { kind: 'whinhare', ends: ['gullwick', 'beaconhold'], via: ['C3'] },
  { kind: 'filchbrock', ends: ['hollin_cross', 'scorchwell'] },
  { kind: 'filchbrock', ends: ['brindlehollow', 'scorchwell'] },
  { kind: 'filchbrock', ends: ['hollin_cross', 'lampwrights_landing'] },
  // (along the ridge itself: the shore road is shorter and meets none)
  { kind: 'cairnback', ends: ['scorchwell', 'beaconhold'], via: ['H1', 'H2', 'H3', 'H4', 'H5'] },
];
/** Seconds of the realm's clock a posting stays up. Each of the kinds has one of any three. */
export const HUNT_SLOT = 8 * 3600;
/** No adventurer sets out for one before it has been up this long, or while a player who is on has taken it. */
export const HUNT_HEAD_START = 2 * 3600;
/** The pay: gold for each of the beast's levels (as a bounty's), and more by this share of it for each 1000 tiles of road, up to a half. */
export const HUNT_GOLD_PER_LEVEL = 22;
export const HUNT_ROAD_SHARE = 0.4;
export const HUNT_ROAD_CAP = 0.5;
/** Affixes it may have: none that makes it faster (nobody would catch a hare) or that makes the fight twice as long. */
export const HUNT_MODS = ['frenzied', 'vampiric'] as const;
export const HUNT_COLOR = '#e8c46a';
/** Pays a player may be owed at once: at this many they take no other before they have collected. */
export const HUNT_DUE_MAX = 4;
/** What an adventurer says who really slew it. {mob} its name, {spot} where. */
export const HUNT_LINES = [
  '{mob} is down, {spot}. The board can take its paper off.',
  'Found {mob} {spot}. It found me first, but I finished it.',
  "That's {mob} dealt with, {spot}. I'm walking the rest of the road slowly.",
] as const;

/** Is a wild beast posted on a realm's Contract Boards (game/realm/wildhunt.ts)? Off only for pins older than it (tests/before-hunt.ts). */
export const WILD_HUNT = { on: true };
