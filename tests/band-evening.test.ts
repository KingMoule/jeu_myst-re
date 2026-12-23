// Company on the realm, whole (docs/design/realm-parties.md §1; ticket B3): the switch on, a realm of 320 who live their own
// day, and one evening of a player's played from the wardens' card to the next day's greeting.
// Five seeds of them with DIAG=1, else two. The named beast's evenings, and what comes in the middle of one: band-evening2.test.ts (two files: two machines' work).
import { afterEach, beforeEach, describe } from 'vitest';
import { SEEDS, open, shut } from './band-stage';
import { whole } from './band-whole';

beforeEach(open);
afterEach(shut);

describe('company: a whole evening, for the wardens\' tally', () => {
  for (const seed of SEEDS) whole('tally', seed);
});
