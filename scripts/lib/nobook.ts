/**
 * `--old`: the game before the item book: its shelves empty (src/data/book/shelves.ts), its quests gone, and the older rows it
 * changed as they were. Import it FIRST: the game's tables are built from the shelves as they load.
 */
import { SHELVES } from '../../src/data/book/shelves';
import { QUEST_ITEMS } from '../../src/data/questitems';
import { QUEST_ITEMS_2 } from '../../src/data/questitems2';

if (process.argv.includes('--old')) {
  SHELVES.length = 0;
  for (const q of [QUEST_ITEMS, QUEST_ITEMS_2] as unknown[][]) q.length = 0;
  // (after the shelves are empty: this loads the tables)
  const { RECIPE } = await import('../../src/data/recipes');
  RECIPE.brew_rootmend.outMat!.qty = 1;
}
