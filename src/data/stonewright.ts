/**
 * Stonewright (docs/design/stonewright.md): crags cut for raw stone, dressed into blocks, and blocks bound into hones
 * that put an edge on a weapon (game/hones.ts). Launch slice: tiers 1 and 2. IDs are immutable once shipped.
 */
export interface StoneTier {
  tier: number;
  level: number;
  node: string;
  raw: string;
  block: string;
  hone: string;
  binder: string;
  /** The hone's edge: +damage % for `dur` seconds (doubled against elites and bosses). */
  edge: number;
}

export const STONE_TIERS: StoneTier[] = [
  { tier: 1, level: 1, node: 'crag_field', raw: 'st_fieldstone', block: 'blk_field', hone: 'hone_field', binder: 'log_pine', edge: 5 },
  { tier: 2, level: 15, node: 'crag_slate', raw: 'st_fenslate', block: 'blk_slate', hone: 'hone_slate', binder: 'hide', edge: 7 },
];

/** How long an edge holds (seconds of world time): 8 minutes. */
export const EDGE_DUR = 480;
/** An edge counts this many times over against elites and bosses (what a whetted blade is for). */
export const EDGE_ELITE_MUL = 2;

/** Every Stonewright good (raw, block, hone): kept out of the sim's random picks until masons arrive. */
export const STONE_IDS: string[] = STONE_TIERS.flatMap((t) => [t.raw, t.block, t.hone]);
