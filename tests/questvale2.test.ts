// Round the walls, release B (docs/design/quests5.md, data/questvale2.ts), in the manner of tests/questvale.test.ts, whose
// first quest is the example. Played whole in questvale2-road, -wardens and -solo.
import { expect, it } from 'vitest';
import { VALE2_QUESTS } from '../src/data/questvale2';
import { QUEST } from '../src/data/quests';

it('the four rows are in the Questbook, each waiting for quests that exist', () => {
  const ids = VALE2_QUESTS.map((d) => d.id);
  expect(ids).toEqual(['q_second_sack', 'q_slow_to_let_go', 'q_mended_twice', 'q_next_boots']);
  for (const d of VALE2_QUESTS) {
    expect(QUEST[d.id], d.id).toBe(d);
    for (const q of d.needs?.quests ?? []) expect(!!QUEST[q], `${d.id}: ${q}`).toBe(true);
  }
});
