/**
 * Kilncraft and the gathering aims (docs/design/skills-next.md) are open. Everything they add to a shared list, a screen
 * or the ground asks this one constant, so a test whose pins are older can play the realm without them:
 * tests/before-kiln.ts puts a closed copy of this module in its place. The game itself never closes it.
 */
export const KILN_OPEN: boolean = true;

/** Rows of a shared list that came with Kilncraft: `[...rows, ...whenKiln([...])]`. */
export const whenKiln = <T>(rows: readonly T[]): readonly T[] => (KILN_OPEN ? rows : []);

/**
 * Its second helping (§6: the sinker and its two fish, the seedpot, the two pots of Cooking). Only data lists ask, through
 * `whenMore`: with this false they are the lists of the first, and the realm plays as it did (scripts/simhash.ts shows it).
 */
export const KILN_MORE: boolean = KILN_OPEN;
export const whenMore = <T>(rows: readonly T[]): readonly T[] => (KILN_MORE ? rows : []);
