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
  /** What its own hash is seeded with: never another row's, and never changed (its haunts would move). 0x3a19 is spoken for (wild2.md, release 2). */
  salt: number;
}

/** In order: a haunt is the first row's that claims it. */
export const WILD_HAUNTS: readonly WildHaunt[] = [
  { kind: 'whinhare', share: 24, max: 3, salt: 0x3a17 },
  { kind: 'filchbrock', share: 18, max: 2, salt: 0x3a18 },
  { kind: 'cairnback', share: 20, max: 2, salt: 0x3a1a },
];

/** What stands at each (drawn by render/wildlands.ts, run by game/wildplaces/<kind>.ts). */
export type WildKind = 'reeds' | 'wrecklamp';

export interface WildLand extends LandDef {
  kind: WildKind;
  /** Tiles round it where no beast starts a fight (they strike back all the same): its act asks for all of one's attention. */
  still?: number;
}

/** Where each stands: its row of REALM2_PLACES (realm2.ts), under the same id. */
export const WILD_LANDS: readonly WildLand[] = [
  { id: 'wl_reeds', kind: 'reeds', name: 'The Answering Reeds', zone: 2, still: 6, opens: 'card', hint: 'Three cut reeds in the bank. Click to blow one', spent: 'Quiet. It has sung enough for today' },
  { id: 'wl_lamp', kind: 'wrecklamp', name: "The Wreckers' Lamp", opens: 'card', hint: 'A lamp where no harbour ever was. Click to look at it', spent: 'Burning. Whatever sees it will be in by Dawn' },
];

/** The reeds: how many notes each call has, and what is on the bank after the last (by a hash of the player and the day, out of 100). */
export const REED_CALLS = [3, 4, 5] as const;
export const REED_NOTES = ['low', 'middle', 'high'] as const;
export const REED_FINDS: readonly { upTo: number; id: string; qty: number }[] = [
  { upTo: 45, id: 'fish_minnow', qty: 4 },
  { upTo: 80, id: 'herb_dawnpetal', qty: 3 },
  { upTo: 100, id: 'hide', qty: 2 },
];

/** What a pilferer has in its jaws (docs/design/wild2.md §2.2; by a hash of the beast and the minute, out of 100). */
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
