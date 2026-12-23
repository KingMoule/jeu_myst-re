/**
 * What one may be after at a node (docs/design/skills-next.md §4): node, charges and lore stay the node's; the good, the
 * xp and the time are the aim's. The plain catch (`NODE_DEFS[..].yields`) is no row here. Read them through game/aims.ts.
 */
import { AIM_MATS } from './items';
import { KILN_IDS } from './kiln';

export interface NodeAim {
  /** The good it yields, and the aim's id. */
  id: string;
  /** The node kind (NODE_DEFS id). */
  node: string;
  /** Level of the node's own skill. */
  level: number;
  xp: number;
  time: number;
}

export const NODE_AIMS: readonly NodeAim[] = [
  { id: 'fish_perch', node: 'fish_minnow', level: 6, xp: 15, time: 3.0 },
  { id: 'fish_bream', node: 'fish_trout', level: 19, xp: 38, time: 3.2 },
  { id: 'resin_pine', node: 'tree_pine', level: 6, xp: 17, time: 3.4 },
  { id: 'log_pitch', node: 'tree_pine', level: 11, xp: 24, time: 4.0 },
  { id: 'bark_oak', node: 'tree_oak', level: 19, xp: 42, time: 3.5 },
  { id: 'burl_oak', node: 'tree_oak', level: 24, xp: 52, time: 4.0 },
];

/** What the aims yield, and what is made of it. */
export const AIM_IDS: readonly string[] = AIM_MATS.map((m) => m.id);
/** Every good this plan adds: out of the sim's rolls (sim.ts NO_ROLL), and what `simhash --without late` leaves out. */
export const LATE_IDS: readonly string[] = [...KILN_IDS, ...AIM_IDS];
