/**
 * Stonewright works (docs/design/stonewright.md section 3): fixed public sites the realm builds together, course by
 * course, from dressed blocks laid at the Mason's Yard. A finished course never decays and turns its effect on for
 * everyone. Stonewright 2 ships the first one, the Brindle Waystone; the rest follow. IDs are immutable once shipped.
 */
export interface WorkDef {
  id: string;
  name: string;
  tier: number;
  /** The block it is built from. */
  block: string;
  /** Blocks per course (footing, wall, crown). */
  courses: number[];
  /** Course names, in order. */
  stages: string[];
  /** The effect once 1, 2, 3 courses stand (here: % move speed on the Greenwood's roads). */
  effect: number[];
  desc: string;
}

export const WORKS: WorkDef[] = [
  {
    id: 'wk_brindle_way',
    name: 'Brindle Waystone',
    tier: 1,
    block: 'blk_field',
    courses: [40, 80, 140],
    stages: ['footing', 'wall', 'crown'],
    effect: [4, 7, 10],
    desc: 'A waystone on the town road and its paved shoulders. Every course laid makes the Greenwood roads quicker underfoot, for everyone who walks them.',
  },
];

export const WORK_BY_ID: Record<string, WorkDef> = Object.fromEntries(WORKS.map((w) => [w.id, w]));
/** How many names a course's plaque keeps. */
export const PLAQUE_TOP = 3;
/** Of the blocks a mason dresses, the share they lay on a work (the rest go to the book). */
export const MASON_LAY_SHARE = 0.6;
