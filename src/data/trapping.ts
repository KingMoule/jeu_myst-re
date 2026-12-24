import { BOOK_BAITS, BOOK_SNARES } from './itembook';

/**
 * Trapping: snares set at warrens in the wilds fill with catches over real time (offline too), up to a cap.
 * One warren tier per zone; the catch is a critter good used by the Hearth and the Alembic.
 */
export interface TrapTierDef {
  tier: number;
  /** Zone the warrens of this tier sit in. */
  zone: number;
  /** Trapping level needed to set a snare here. */
  level: number;
  /** Warren name shown on hover / toasts. */
  name: string;
  /** Critter that wanders into the snare (flavor). */
  critter: string;
  /** Material id of the catch. */
  good: string;
  /** Real seconds per catch. */
  every: number;
  /** Goods per catch [min, max]. */
  yield: [number, number];
  /** Trapping xp per catch. */
  xp: number;
  /** Sprite look: mound and critter colours. */
  mound: string;
  fur: string;
  /** The rare variant that now and then walks into the snare instead, and the good it leaves. */
  rareCritter: string;
  rareGood: string;
}

export const TRAP_TIERS: TrapTierDef[] = [
  { tier: 1, zone: 1, level: 1, name: 'Thistlehog Warren', critter: 'thistlehog', good: 'trap_quill', every: 240, yield: [1, 2], xp: 45, mound: '#6a5232', fur: '#b89a6a', rareCritter: 'silverspine thistlehog', rareGood: 'trap_silverquill' },
  { tier: 2, zone: 2, level: 15, name: 'Mirevole Burrow', critter: 'mirevole', good: 'trap_mirevole', every: 360, yield: [1, 2], xp: 130, mound: '#4a4a30', fur: '#7a6a4a', rareCritter: 'lantern vole', rareGood: 'trap_lanternmusk' },
  { tier: 3, zone: 3, level: 30, name: 'Smoulderfox Den', critter: 'smoulderfox', good: 'trap_emberpelt', every: 540, yield: [1, 2], xp: 320, mound: '#4a3a34', fur: '#e0642a', rareCritter: 'ashveil fox', rareGood: 'trap_ashtail' },
  { tier: 4, zone: 4, level: 45, name: 'Rimeowl Roost', critter: 'rimeowl', good: 'trap_rimedown', every: 720, yield: [1, 2], xp: 760, mound: '#8aa0b0', fur: '#eef6ff', rareCritter: 'hushwing owl', rareGood: 'trap_hushfeather' },
];
export const TRAP_TIER: Record<number, TrapTierDef> = Object.fromEntries(TRAP_TIERS.map((t) => [t.tier, t]));

/** Catches a snare holds before it stops filling (it never loses what it holds). */
export const SNARE_CAP = 10;
/** Snares the player can keep set: 2 at the start, more with Trapping level. */
export const SNARE_UNLOCKS = [1, 1, 10, 25, 40];
export const SNARE_MAX = SNARE_UNLOCKS.length;

/** Chance per catch that the rare variant of the warren's critter is in the snare instead (before kit and bait). */
export const RARE_CATCH = 0.02;

/**
 * Crafted snare kits (stackable goods made at the Workbench). Setting a snare uses the best kit you carry; a kit
 * fills faster, holds more and finds the rare critter a little more often, and wears back to a plain snare after
 * `uses` catches. Lifting a snare returns an unworn kit's leftover wear with it.
 */
export interface SnareKitDef {
  id: string;
  /** Fill-speed multiplier (catches come `speed` times as often). */
  speed: number;
  /** Catches the snare holds. */
  cap: number;
  /** Catches before the kit wears out and the snare becomes plain. */
  uses: number;
  /** Rare-catch chance multiplier. */
  rare: number;
}
export const SNARE_KITS: SnareKitDef[] = [
  { id: 'snare_braided', speed: 1.2, cap: 12, uses: 40, rare: 1 },
  { id: 'snare_sinew', speed: 1.4, cap: 14, uses: 50, rare: 1.25 },
  { id: 'snare_emberwire', speed: 1.6, cap: 16, uses: 60, rare: 1.5 },
  ...BOOK_SNARES, // (last: the older ones are read by their place)
];
/** Weakest first: which one is taken when the bags hold several. */
export const KITS_BY_WORTH: readonly SnareKitDef[] = [...SNARE_KITS].sort((a, b) => a.speed - b.speed);
export const SNARE_KIT: Record<string, SnareKitDef> = Object.fromEntries(SNARE_KITS.map((k) => [k.id, k]));

/**
 * Bait (cooked from Cultivation crops at the Hearth): one portion lures the next `catches` catches of a snare.
 * Baited catches carry `extra` chance of one more good and a `rare`-times rarer-critter chance.
 */
export interface BaitDef {
  id: string;
  catches: number;
  extra: number;
  rare: number;
}
export const BAITS: BaitDef[] = [
  { id: 'bait_rootmash', catches: 4, extra: 0.35, rare: 2.5 },
  { id: 'bait_pepperlure', catches: 6, extra: 0.5, rare: 5 },
  ...BOOK_BAITS,
];
export const BAITS_BY_WORTH: readonly BaitDef[] = [...BAITS].sort((a, b) => a.rare - b.rare);
export const BAIT: Record<string, BaitDef> = Object.fromEntries(BAITS.map((b) => [b.id, b]));

/**
 * Warren raids: now and then a pack from the nearest monster camp tears into a warren. While they dig, the critters
 * go to ground (adventurers' trap lines there come up empty; the player's staked snares are out of reach and keep
 * filling). Whoever drives the pack off picks through the larder the raiders tore open.
 */
export const RAID_GAP: [number, number] = [900, 1500];
/** Seconds a pack stays at the warren before slinking off on its own. */
export const RAID_STAY = 300;
/** Raiders in a pack. */
export const RAID_PACK = 3;
export const RAID_COLOR = '#e8a060';
/** Spoils for each defender who did a fair share: warren goods [min, max] and the chance of the rare critter's good. */
export const RAID_SPOILS: { goods: [number, number]; rare: number } = { goods: [2, 4], rare: 0.3 };
export const RAID_LINES = {
  call: ['{mob}s are digging up the {warren}! anyone close?', 'raiders at the {warren}, my snares are wrecked. help', 'a {mob} pack just hit the {warren} in {zone}, heading over', 'the {warren} is under attack, {mob}s everywhere'],
  clear: ['chased the {mob}s off the {warren}. they left the larder wide open', 'the {warren} is safe again. got some {good} out of the mess', 'raiders gone from the {warren}. critters are peeking out already', 'that {mob} pack will think twice before digging at the {warren} again'],
};
