/** Cultivation: seeds planted on the Tilled Field outside town grow over real time into crops. */
export interface CropDef {
  /** Crop material id (also the crop's id). */
  id: string;
  seed: string;
  name: string;
  level: number;
  tier: number;
  /** Real seconds from planting to ripe. */
  grow: number;
  /** Crops per harvest [min, max]. */
  yield: [number, number];
  /** Cultivation xp per harvest. */
  xp: number;
  /** Gold the General Goods asks per seed. */
  seedPrice: number;
  /** Chance a harvest also gives back a seed. */
  seedBack: number;
  /** Sprite look: leaf and fruit colours. */
  leaf: string;
  fruit: string;
  /** ML3: grows only in a shaded croft bed (the Shade Cover upgrade), never on the Tilled Field; not sold, not grown by adventurers. */
  shade?: boolean;
}

export const CROPS: CropDef[] = [
  { id: 'crop_hearthroot', seed: 'seed_hearthroot', name: 'Hearthroot', level: 1, tier: 1, grow: 600, yield: [4, 6], xp: 150, seedPrice: 3, seedBack: 0.3, leaf: '#6fbf4a', fruit: '#c0503a' },
  { id: 'crop_moonbarley', seed: 'seed_moonbarley', name: 'Moonbarley', level: 15, tier: 2, grow: 1800, yield: [4, 6], xp: 620, seedPrice: 9, seedBack: 0.3, leaf: '#9ab86a', fruit: '#e8e0b8' },
  { id: 'crop_cinderpepper', seed: 'seed_cinderpepper', name: 'Cinderpepper', level: 30, tier: 3, grow: 3600, yield: [3, 5], xp: 1650, seedPrice: 24, seedBack: 0.25, leaf: '#4f8a3a', fruit: '#ff6a2a' },
  { id: 'crop_frostgourd', seed: 'seed_frostgourd', name: 'Frostgourd', level: 45, tier: 4, grow: 7200, yield: [3, 4], xp: 4200, seedPrice: 55, seedBack: 0.2, leaf: '#5a8a8a', fruit: '#a8e0ff' },
];
/**
 * ML3 Undercroft cuttings: crops grown from cuttings that deep Hollow Stair wardens drop (game/dungeon.ts), in a shaded
 * croft bed only. Kept out of CROPS on purpose: CROPS is what the Tilled Field, the seed shop and the adventurers' rows
 * range over, so these stay the player's own until adventurers learn to grow them (a follow-up).
 */
export const SHADE_CROPS: CropDef[] = [
  { id: 'crop_undercap', seed: 'seed_undercap', name: 'Undercap', level: 25, tier: 3, grow: 5400, yield: [2, 4], xp: 2400, seedPrice: 0, seedBack: 0.2, leaf: '#6a5a7a', fruit: '#c8b0e8', shade: true },
  { id: 'crop_gloomroot', seed: 'seed_gloomroot', name: 'Gloomroot', level: 40, tier: 4, grow: 9000, yield: [2, 3], xp: 5200, seedPrice: 0, seedBack: 0.15, leaf: '#3a4a5a', fruit: '#4a6a8a', shade: true },
];
export const CROP: Record<string, CropDef> = Object.fromEntries([...CROPS, ...SHADE_CROPS].map((c) => [c.id, c]));
export const CROP_BY_SEED: Record<string, CropDef> = Object.fromEntries([...CROPS, ...SHADE_CROPS].map((c) => [c.seed, c]));

/** ML3: wardens from this depth down may let fall a cutting (one hashed roll per floor, no shared rng drawn). */
export const CUTTING_DEPTH = 8;
/** ...and gloomroot cuttings from this depth down (undercap above it). */
export const GLOOMROOT_DEPTH = 12;
/** Chance a credited warden kill at `depth` drops a cutting: 12% at depth 8, +4% a floor, at most 50%. */
export const cuttingChance = (depth: number): number => (depth < CUTTING_DEPTH ? 0 : Math.min(0.5, 0.12 + (depth - CUTTING_DEPTH) * 0.04));

/** Player plots: 3 at the start, more as Cultivation grows. */
export const PLOT_UNLOCKS = [1, 1, 1, 8, 20, 35];
export const PLOT_COUNT = PLOT_UNLOCKS.length;
