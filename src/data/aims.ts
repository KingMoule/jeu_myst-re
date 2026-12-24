/**
 * What one may be after at a node (docs/design/skills-next.md §4): node, charges and lore stay the node's; the good, the
 * xp and the time are the aim's. The plain catch (`NODE_DEFS[..].yields`) is no row here. Read them through game/aims.ts.
 */
import { AIM_MATS, MORE_MATS } from './items';
import { KILN_IDS } from './kiln';
import { KILN_MORE, whenMore } from './kilnopen';
import { BOOK_AIMS, BOOK_IDS } from './itembook';

export interface NodeAim {
  /** The good it yields, and the aim's id. */
  id: string;
  /** The node kind (NODE_DEFS id). */
  node: string;
  /** Level of the node's own skill. */
  level: number;
  xp: number;
  time: number;
  /** Gear it takes: none in the bags, no such catch; one catch in ten (AIM_WEAR) uses one up. */
  gear?: string;
  /** Taken at a shoal over blue clay too, not only at its own node kind (game/aims.ts blueWater). */
  blue?: true;
}

/** How often a catch uses its gear up. */
export const AIM_WEAR = 0.1;

export const NODE_AIMS: readonly NodeAim[] = [
  { id: 'fish_perch', node: 'fish_minnow', level: 6, xp: 15, time: 3.0 },
  { id: 'fish_bream', node: 'fish_trout', level: 19, xp: 38, time: 3.2, ...(KILN_MORE && { blue: true }) },
  { id: 'resin_pine', node: 'tree_pine', level: 6, xp: 17, time: 3.4 },
  { id: 'log_pitch', node: 'tree_pine', level: 11, xp: 24, time: 4.0 },
  { id: 'bark_oak', node: 'tree_oak', level: 19, xp: 42, time: 3.5 },
  { id: 'burl_oak', node: 'tree_oak', level: 24, xp: 52, time: 4.0 },
  ...whenMore<NodeAim>([
    { id: 'fish_eel', node: 'fish_minnow', level: 11, xp: 21, time: 3.5, gear: 'ware_sinker' },
    { id: 'fish_barbel', node: 'fish_trout', level: 24, xp: 49, time: 3.9, gear: 'ware_sinker', blue: true },
  ]),
  ...BOOK_AIMS,
];

/** The aims' goods that want gear: caught only while somebody fires it, so nobody counts on a stock of them. */
export const GEARED: ReadonlySet<string> = new Set(NODE_AIMS.filter((a) => a.gear).map((a) => a.id));

/** What the aims yield, and what is made of it. */
export const AIM_IDS: readonly string[] = AIM_MATS.map((m) => m.id);
/** Kilncraft's second helping (items.ts MORE_MATS). */
export const MORE_IDS: readonly string[] = MORE_MATS.map((m) => m.id);
/** Every good this plan and the item book add: out of the sim's rolls (sim.ts NO_ROLL), and what `simhash --without late` leaves out. */
export const LATE_IDS: readonly string[] = [...KILN_IDS, ...AIM_IDS, ...MORE_IDS, ...BOOK_IDS];
