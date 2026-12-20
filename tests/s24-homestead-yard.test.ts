// S2.4 (docs/design/s24-ops.md "Build plan" §1, §5): Thistledown Croft's actions as ops, part 2 (garden, gate stall,
// hive, coop, decorations). Same pattern as tests/s24-homestead-ops.test.ts 'homeClaim' (the worked example).
import { describe, it } from 'vitest';

describe('S2.4 homestead ops: the yard', () => {
  it.todo('homeSow: (idx, mat); a seed that is not a material is bad; sows a bed at the croft, range from town; parity with sowBed');
  it.todo('homeSowAll: (mat); sows every empty bed it can; 0 is said; parity with sowAll');
  it.todo('homeHarvest and homeHarvestAll: (idx) and (); a ripe bed comes in; nothing ripe is said; parity with harvestBed and harvestGarden');
  it.todo('homeStock: (mat); sets produce out; homePrice: (price), 0 and -1 and NaN are bad; parity with stockStall and setStallPrice');
  it.todo('homeUnstall: (); takes the stall back into the bags; nothing on the stall is said; parity with clearStall');
  it.todo('homeHive and homeHoney: (); hive refused without what it needs (said); honey with no combs is said; parity with setupHive and takeHoney');
  it.todo('homeCoop and homeEggs: (); same pattern; parity with buildCoop and collectEggs');
  it.todo('homeDecor: (decor id, idx), an unknown decoration id is bad; homeDecorMove: (idx, idx); parity with placeDecor and moveDecor');
});
