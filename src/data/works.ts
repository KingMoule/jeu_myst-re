/**
 * Stonewright works (docs/design/stonewright.md §2-3): public stonework the whole realm builds together, block by block,
 * at the Mason's Yard. Each work has three courses (footing, wall, crown); a finished course turns its effect on for
 * everyone, for good. Launch slice: the first two works (tiers 1 and 2). IDs are immutable once shipped.
 */
export interface WorkDef {
  id: string;
  name: string;
  tier: number;
  /** The block it takes (data/stonewright.ts). */
  block: string;
  /** Where it stands (panel text). */
  where: string;
  /** Blocks per course: footing, wall, crown. */
  courses: [number, number, number];
  /** The effect's value once 1, 2 and 3 courses are laid. */
  values: [number, number, number];
  /** What the effect does, with `{v}` for the current value. */
  effect: string;
}

export const COURSE_NAMES = ['footing', 'wall', 'crown'] as const;

/** Blocks per course before the tier factor (1, 0.8, 0.6, 0.5 for tiers 1-4). */
const BASE_COURSES = [40, 80, 140];
const TIER_FACTOR = [0, 1, 0.8, 0.6, 0.5];
const courses = (tier: number) => BASE_COURSES.map((n) => Math.round(n * TIER_FACTOR[tier])) as [number, number, number];

export const WORKS: WorkDef[] = [
  {
    id: 'wk_brindle_way',
    name: 'Brindle Waystone',
    tier: 1,
    block: 'blk_field',
    where: 'the town road, by the Mason\'s Yard',
    courses: courses(1),
    values: [4, 7, 10],
    effect: '+{v}% move speed on the Greenwood\'s roads',
  },
  {
    id: 'wk_fen_footing',
    name: 'Fen Footing',
    tier: 2,
    block: 'blk_slate',
    where: 'under the Sallowmere Stockade',
    courses: courses(2),
    values: [2.2, 2.4, 2.6],
    effect: 'resting by the Sallowmere watchfire heals ×{v} (×2 before)',
  },
];

export const WORK: Record<string, WorkDef> = Object.fromEntries(WORKS.map((w) => [w.id, w]));

/** All blocks a work takes, its three courses together. */
export const workTotal = (w: WorkDef) => w.courses[0] + w.courses[1] + w.courses[2];

/** Of the blocks a mason dresses, the share they carry to a work (the rest goes to the book and to hones). */
export const MASON_LAY_SHARE = 0.6;

/** Chat lines (said only on real deliveries and finished courses). {work} {course} {n} {player}. */
export const WORKS_CHAT = {
  laid: ['laid {n} blocks on the {work}. it is going up', 'hauled {n} blocks to the {work} today, my back says so', '{n} more blocks on the {work}. who else is carrying?', 'the {work} took {n} of my blocks. good stone, that'],
  course: ['the {work} has its {course}. my mark is on the plaque!', '{course} of the {work} is done. we built that', 'go look at the {work}, the {course} is finished', 'last block on the {work}\'s {course}. proud of this one'],
  topped: ['{player} hauled the most stone on the {work}. respect', 'whose mark is that on top of the {work}\'s plaque? {player}, of course'],
};
