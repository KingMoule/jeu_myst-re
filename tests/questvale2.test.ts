// Round the walls, release B (docs/design/quests5.md, data/questvale2.ts), in the manner of tests/questvale.test.ts, whose
// first quest is the example. The rows are not in QUESTS until ticket B1 joins them: until then only their shape is read.
import { describe, expect, it } from 'vitest';
import { VALE2_QUESTS } from '../src/data/questvale2';
import { QUEST } from '../src/data/quests';

it('the four rows wait outside the Questbook until they are joined, each waiting for quests that exist', () => {
  const ids = VALE2_QUESTS.map((d) => d.id);
  expect(ids).toEqual(['q_second_sack', 'q_slow_to_let_go', 'q_mended_twice', 'q_next_boots']);
  for (const d of VALE2_QUESTS) for (const q of d.needs?.quests ?? []) expect(!!QUEST[q] || ids.includes(q), `${d.id}: ${q}`).toBe(true);
});

describe('played whole, by two', () => {
  it.todo('The Second Sack: 4 leather without the 6 hides are refused; the second sack hangs from step 4 on, for this player alone; a hit costs the count');
  it.todo('Slow to Let Go: the realm’s step 1 names Levels Gate; the wrap without the 6 planks is refused, and the wrap’s own plank is not one of them');
  it.todo('Mended Twice: 6 silk is enough for the salve and the net; 4 silk without the salve are refused');
  it.todo('The Next Pair of Boots: with an adventurer in the role, who eats and thanks; with the cook when nobody is there; half the bag has its own miss line');
});
describe('in the solo game', () => {
  it.todo('Slow to Let Go, by its buttons, with a save and a reload in the middle; its step 1 names the Greenwood');
  it.todo('The Next Pair of Boots, by its buttons; the recipe it teaches is refused before and works after, and after a reload');
  it.todo('The Second Sack and Mended Twice are never offered');
});
