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
/** What every player in the game is told as course `c` of a work is finished. */
export const COURSE_SAID = (def: WorkDef, c: number) => `The ${def.name}'s ${COURSE_NAMES[c]} is finished: ${def.effect.replace('{v}', String(def.values[c]))}.`;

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

/**
 * ML5 Benefactors (docs/design/loops.md): a gold-rich adventurer who is not a mason, or a guild bank as a grant, buys
 * blocks off the order book and lays them on the lowest open course. Capped per realm day (the Chronicle's 2 h day).
 */
export const BENEFACTOR_DAY = 2 * 3600;
/** Blocks bought for the works per realm day, the whole realm together. */
export const BENEFACTOR_DAILY = 12;
/** Most blocks in one gift. */
export const BENEFACTOR_MAX = 6;
/** Purse an adventurer needs before giving (gold), and the share of it one gift may spend. */
export const BENEFACTOR_GOLD = 1500;
export const BENEFACTOR_SPEND = 0.08;
/** Guild bank a grant needs, and the share of it one grant may spend. */
export const BENEFACTOR_BANK = 2000;
/** An ask dearer than this many times the block's base value is left alone (no bidding a glut's tail up). */
export const BENEFACTOR_PRICE_CAP = 3;
/** Chance a rich adventurer at the post thinks of the works (when a course is open and blocks are on the book). */
export const BENEFACTOR_CHANCE = 0.05;

/** Chat lines (said only on real deliveries and finished courses). {work} {course} {n} {player}. */
export const WORKS_CHAT = {
  laid: ['laid {n} blocks on the {work}. it is going up', 'hauled {n} blocks to the {work} today, my back says so', '{n} more blocks on the {work}. who else is carrying?', 'the {work} took {n} of my blocks. good stone, that'],
  course: ['the {work} has its {course}. my mark is on the plaque!', '{course} of the {work} is done. we built that', 'go look at the {work}, the {course} is finished', 'last block on the {work}\'s {course}. proud of this one'],
  gift: ['bought {n} blocks off the book for the {work}. my name goes on that plaque', '{n} blocks for the {work}, paid in gold. somebody has to', 'paid a mason\'s price for {n} blocks and laid them on the {work}', 'the {work} looked bare. {n} blocks from me'],
  grant: ['<{tag}> paid for {n} blocks on the {work}. the bank can afford it', 'our guild bank bought {n} blocks for the {work}. <{tag}> builds', '{n} blocks on the {work}, a grant from <{tag}>'],
  topped: ['{player} hauled the most stone on the {work}. respect', 'whose mark is that on top of the {work}\'s plaque? {player}, of course'],
};
