/**
 * For tests whose pins were recorded before the item book (docs/design/items2.md), which moves the sim, the loot and a recipe on
 * purpose. Import it before every other `before-*` file: the tables are built from the shelves as they load, and some of those
 * load them. The shelves are empty, the book's quests are in no list and the Mending Tonic is brewed one at a time, as it
 * was. The old pins must then hold as recorded: they still catch every other change, and nobody has to record them again.
 */
import { vi } from 'vitest';

vi.mock('../src/data/book/shelves', () => ({ SHELVES: [] }));
vi.mock('../src/data/questitems', () => ({ QUEST_ITEMS: [] }));
vi.mock('../src/data/questitems2', () => ({ QUEST_ITEMS_2: [] }));
vi.mock('../src/data/recipes', async (original) => {
  const m = await original<typeof import('../src/data/recipes')>();
  m.RECIPE.brew_rootmend.outMat!.qty = 1;
  return m;
});
