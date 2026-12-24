/**
 * For tests whose pins were recorded before the first walks (docs/design/first-lands.md §2d) gave the goals "Breaking It In": it is
 * paid at once to a character who has fought enough, which moves their purse and their list on purpose. Import it FIRST: the goal
 * leaves the list, and the old pins must then hold as recorded.
 */
import { GOALS } from '../src/game/goals';

const at = GOALS.findIndex((q) => q.id === 'steel');
if (at >= 0) GOALS.splice(at, 1);
