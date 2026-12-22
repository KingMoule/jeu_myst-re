// Q11b H2: a click on old-realm ruins is a `use` first, then a search (src/game/ruins.ts searchRuin). docs/design/quests3b-build.md §1 and §5.
import { describe, expect, it } from 'vitest';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { accept, questStatus } from '../src/game/quests';
import { ruinSearched, searchRuin } from '../src/game/ruins';
import { hear, hero, setPart, standAt } from './questkit';

const Q = 'q_looping_hand';
const DONE_TODAY = /searched these ruins today|picked over today/;
/** The riddle taken, standing at ruin 0 at this hour. */
function atRuin(part: 'Day' | 'Dusk' = 'Dusk', i = 0): Game {
  const g = hero(40);
  expect(accept(g, Q)).toBe(true);
  setPart(g, part);
  standAt(g, g.world.ruins[i].x, g.world.ruins[i].y);
  return g;
}

describe('the riddle at the ruins', () => {
  // (worked example: the row and ruins.ts land first; ticket W2.3 removes this skip)
  it.skip('ruins already searched today still take the answer, and the click is not told it came for nothing', () => {
    const g = atRuin('Day');
    searchRuin(g, 0);
    expect(ruinSearched(g, 0)).toBe(true);
    addMat(g.p.inv, 'ruin_relic', 1);
    setPart(g, 'Dusk');
    const n = countMat(g.p.inv, 'ruin_relic');
    const heard = hear(g);
    expect(searchRuin(g, 0)).toBe('done');
    expect(questStatus(g, Q)).toBe('ready');
    expect(countMat(g.p.inv, 'ruin_relic')).toBe(n - 1);
    expect(heard.filter((l) => DONE_TODAY.test(l))).toEqual([]);
    // the next click is an ordinary one again
    searchRuin(g, 0);
    expect(heard.filter((l) => DONE_TODAY.test(l))).toHaveLength(1);
  });

  it.todo('a first search with no shard in the bags answers miss.items, then searches; even when that very search finds a shard (dry SHARD_SURE) the step is not done; a second click at the same ruins is, and gives nothing else (gold and goods unchanged)');
  it.todo('by Day with a shard: miss.time, the shard is kept, the search goes on as ever; from too far (standAt 5 tiles off): "far", no act, no toast');
  it.todo('ruins someone else picked over today (rs.today, as tests/landmarks4.test.ts stages it) answer too');
  it.todo('the Drowned Shrine and the Stilt Lantern at Dusk with a shard: miss.place, nothing is taken');
});

describe('the shard comes at the latest on the fourth search', () => {
  it.todo('with the riddle running and no shard, a search at dry === SHARD_SURE finds one ("relic") where rollRuin says none, at every ruin of the realm; gold, goods and quantities are the roll\'s own; dry goes back to 0');
  it.todo('at dry SHARD_SURE - 1, or without the riddle, or with it set aside (abandon), or with a shard already carried, the search gives exactly what rollRuin says');
});

describe('nobody else notices', () => {
  it.todo('without the riddle a search gives the same toasts, chat, bags, gold, save.dry and `search` act as before: for 8 ruins on one day, the result is rollRuin\'s, and the acts heard by a spy on g.act are ["use","ruin"] then ["search","ruin",1,<i>] (only the `use` when the ruins were done today)');
  it.todo('with q_twice_lost running (a `guess` riddle) a click on ruins says nothing about the riddle: the ruins are no named place (PLACE["ruin"] is undefined)');
  it.todo('two players, one Game: one answers the riddle at ruins the other searched today; each has their own run, shard and dry count (g.withActor, as tests/s33-ruins.test.ts)');
});
