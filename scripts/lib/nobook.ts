/**
 * `--old`: the game before the item book: its shelves empty (src/data/book/shelves.ts), its quests gone, and the older rows it
 * changed as they were. Import it FIRST: the game's tables are built from the shelves as they load.
 */
import { SHELVES } from '../../src/data/book/shelves';
import { QUEST_ITEMS } from '../../src/data/questitems';
import { QUEST_ITEMS_2 } from '../../src/data/questitems2';
import { QUEST_ITEMS_3 } from '../../src/data/questitems3';
import { QUEST_ITEMS_4 } from '../../src/data/questitems4';

if (process.argv.includes('--old')) {
  SHELVES.length = 0;
  (QUEST_ITEMS as unknown[]).length = 0;
  (QUEST_ITEMS_2 as unknown[]).length = 0;
  (QUEST_ITEMS_3 as unknown[]).length = 0;
  (QUEST_ITEMS_4 as unknown[]).length = 0;
  // (after the shelves are empty: this loads the tables)
  const { RECIPE } = await import('../../src/data/recipes');
  RECIPE.brew_rootmend.outMat!.qty = 1;
  const relic = RECIPE.forge_relic_gloam;
  relic.outMat!.qty = 1;
  relic.inputs.find((i) => i.id === 'bar_iron')!.qty = 1;
}
