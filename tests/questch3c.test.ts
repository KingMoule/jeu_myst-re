// Q11c: slice C played headless, in Game (docs/design/quests3c-build.md §6): The Door Below the Door and A Table Laid for
// Strangers, by their real deeds. The kit is tests/questkit.ts; the chapter's other quests: tests/questch3a.test.ts, tests/questch3b.test.ts.
import { describe, expect, it } from 'vitest';
import { QUEST, type Cond } from '../src/data/quests';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { accept, claim, questStatus } from '../src/game/quests';
import { clickPlace, hear, hero, setPart } from './questkit';

const DOOR = 'q_door_below';
const TABLE = 'q_laid_table';
const FORGE = 'ar_forge';
const CORE = 'cinder';
const FED = 4;
const SPENT = /^The coals have shown you all they will today\./;
const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);
const run = (g: Game, id: string) => g.p.quests!.a[id];
/** Bare acts up to step `s` (from 0), each step by its `k`-th deed. */
function skipTo(g: Game, id: string, s: number, k = 0) {
  while (run(g, id).s < s) {
    const ls = leaves(QUEST[id].steps[run(g, id).s].goal);
    const c = ls[k % ls.length];
    if ('act' in c) g.act(c.act, c.id, c.n, c.extra);
  }
}

describe('The Door Below the Door', () => {
  // (W3.1 removes this skip)
  it.skip('the fire is fed at Night, embers already read today: the coals\' "come back" is not said, the 4 cores are taken, and it pays', () => {
    const g = hero(45);
    expect(accept(g, DOOR)).toBe(true);
    skipTo(g, DOOR, QUEST[DOOR].steps.length - 1);
    clickPlace(g, FORGE);
    setPart(g, 'Night');
    const heard = hear(g);
    addMat(g.p.inv, CORE, FED + 1);
    clickPlace(g, FORGE);
    expect(heard.filter((l) => SPENT.test(l))).toEqual([]);
    expect([questStatus(g, DOOR), countMat(g.p.inv, CORE)]).toEqual(['ready', 1]);
    const gold = g.p.gold;
    expect(claim(g, DOOR)).toBe(true);
    expect(g.p.gold).toBe(gold + QUEST[DOOR].reward.gold!);
    expect(g.p.quests!.titles).toContain(QUEST[DOOR].reward.title);
  });
  it.todo('the coals speak as before in every other case, embers read today: without the quest, by Day with 4 cores (then miss.time follows), and at Night with 3 (then miss.items follows): SPENT is said each time and nothing is taken');
  it.todo('the first click of the day at Night with 4 cores does both: the embers are read (PLACE_USE "read": the FORGE tale and the boon Forgewarmth) and the quest is ready');
  it.todo('step 1 by real searches (searchRuin, as clickRuin in tests/questch3b.test.ts): two ruins on one day finish it; one ruin searched twice on a day counts once, and again the next realm day');
  it.todo('step 2 at the real counter (atCounter in tests/outpost2_trade.test.ts, factorSell): 6 goods of FACTOR_GOODS in two sales finish it; the stockade\'s market and the order book (extra "book") do not count');
  it.todo('step 3 by either deed: `craft sigil_gloam` (the Forge\'s recipe, as `make` in tests/qa_q11b.test.ts) and `buy sigil_gloam` with the extra "book"; bought with the extra "barter" it does not count');
  it.todo('step 4 on the real Stair: beginDelve with a Gloam Sigil and three floors entered finish it; three floors of the Stair without a sigil (another biome) count nothing; leaving after 2 floors keeps the 2');
  it.todo('its chest: with q_palisade claimed, some claim over accept times 0, 1, 2... pays u_bramblecoat and ends its loot line ". The realm pays what it owed you."; with nothing owed a claim pays one piece and leaves quests.pity as it was');
});

describe('A Table Laid for Strangers', () => {
  it.todo('played by its real deeds at the player\'s own croft, in order: garden beds, the hive, the Hearth\'s recipe, a live stallSale, an adventurer\'s Need (as tests/questch3b.test.ts fills one), the guest\'s Need: ready, then claim pays 420g, both xp, the keepsake and the title');
  it.todo('step 5 by a gift to a gathering instead (`give` with the extra "gathering"), and step 6 by the cook instead (nobody about, handOverTo at the Hearth)');
  it.todo('step 4 counts a barter over the gate stall in any goods (`sell` with the extra "stall"), and not a sale on the book or to the vendor');
  it.todo('away at step 4 with 20 combs on the stall and 1 sold a visit (a.gold = the price): after homesteadCoarse sells fewer than 4 and homesteadSimTick, the away line is followed by POST_AWAY_QUEST with the title and "2 of 4" (the numbers sold); told once');
  it.todo('away at step 4 and the sales finish it: "... done." is said, the quest is at step 5, and POST_AWAY_QUEST is not said; with no quest running, or the quest at another step, it is not said either');
});

describe('both, saved and loaded', () => {
  it.todo('reload(g) at the start of every step of both keeps the run ({ s, c, t }, and p) byte for byte, and the quest can still be finished');
  it.todo('a book of slice B (every quest of QUESTS but these two claimed) loads and is offered exactly these two, with a "!" badge; no save field is new: the keys of g.p.quests are those of newQuestSave()');
});
void [TABLE];
