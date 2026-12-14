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
}

export const TRAP_TIERS: TrapTierDef[] = [
  { tier: 1, zone: 1, level: 1, name: 'Thistlehog Warren', critter: 'thistlehog', good: 'trap_quill', every: 240, yield: [1, 2], xp: 45, mound: '#6a5232', fur: '#b89a6a' },
  { tier: 2, zone: 2, level: 15, name: 'Mirevole Burrow', critter: 'mirevole', good: 'trap_mirevole', every: 360, yield: [1, 2], xp: 130, mound: '#4a4a30', fur: '#7a6a4a' },
  { tier: 3, zone: 3, level: 30, name: 'Smoulderfox Den', critter: 'smoulderfox', good: 'trap_emberpelt', every: 540, yield: [1, 2], xp: 320, mound: '#4a3a34', fur: '#e0642a' },
  { tier: 4, zone: 4, level: 45, name: 'Rimeowl Roost', critter: 'rimeowl', good: 'trap_rimedown', every: 720, yield: [1, 2], xp: 760, mound: '#8aa0b0', fur: '#eef6ff' },
];
export const TRAP_TIER: Record<number, TrapTierDef> = Object.fromEntries(TRAP_TIERS.map((t) => [t.tier, t]));

/** Catches a snare holds before it stops filling (it never loses what it holds). */
export const SNARE_CAP = 10;
/** Snares the player can keep set: 2 at the start, more with Trapping level. */
export const SNARE_UNLOCKS = [1, 1, 10, 25, 40];
export const SNARE_MAX = SNARE_UNLOCKS.length;
