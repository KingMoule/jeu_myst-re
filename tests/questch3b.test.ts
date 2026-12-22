// Q11b: slice B played headless, in Game (docs/design/quests3b-build.md §5). The kit is tests/questkit.ts, the worked examples of the
// chapter before are tests/questch3a.test.ts.
import { describe, expect, it } from 'vitest';
import type { Cond } from '../src/data/quests';
import type { Game } from '../src/game/game';
import { WEEK_LEN, postedNotices } from '../src/game/notices';
import { ROUND_ID, longRound } from '../src/game/longround';
import { accept, claim, defOf, questStatus } from '../src/game/quests';
import { hero, reload } from './questkit';

const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);
/** The clock at the start of this week (plus `s` seconds). */
const toWeek = (g: Game, w: number, s = 0) => void (g.s.time = w * WEEK_LEN + s);
/** The current step's `k`-th deed, as bare acts. */
function deed(g: Game, id: string, k = 0) {
  const ls = leaves(defOf(g, id)!.steps[g.p.quests!.a[id].s].goal);
  const c = ls[k % ls.length];
  if ('act' in c) g.act(c.act, c.id, c.n, c.from !== undefined ? String(c.from) : c.extra);
}
const play = (g: Game, id: string, k = 0) => {
  for (let i = 0; questStatus(g, id) === 'active' && i < 20; i++) deed(g, id, k);
};

describe('the Long Round', () => {
  // (worked example: ticket W3.2 removes this skip)
  it.skip('twelve weeks: taken, walked by either deed, paid once a week, and never the same road twice running', () => {
    const g = hero(60);
    let last = '';
    for (let w = 0; w < 12; w++) {
      toWeek(g, w, 60);
      const r = longRound(g, w)!;
      expect(r.road.id).not.toBe(last);
      last = r.road.id;
      expect(questStatus(g, ROUND_ID), `week ${w}`).toBe('available');
      expect(accept(g, ROUND_ID)).toBe(true);
      play(g, ROUND_ID, w % 2);
      expect(questStatus(g, ROUND_ID)).toBe('ready');
      const xp = g.p.xp[r.road.skill];
      const pays = longRound(g, w)!.def.reward.xp![0].n;
      expect(claim(g, ROUND_ID)).toBe(true);
      expect(g.p.xp[r.road.skill]).toBe(xp + pays);
      expect([claim(g, ROUND_ID), accept(g, ROUND_ID) === true, questStatus(g, ROUND_ID)]).toEqual([false, false, 'done']);
      expect(g.p.quests!.rc[ROUND_ID]).toBe(w);
    }
    expect(g.p.quests!.d).not.toContain(ROUND_ID);
  });

  it.todo('offered from Combat 46 with the goal `stair` done, not at 45, not without the goal; last in postedNotices(g)');
  it.todo('away for the week: taken in week 3, back in week 5 (reload between): still week 3\'s road and hand, still claimable, and week 5\'s own can then be taken; week 4\'s is not owed');
  it.todo('claimed in week 5 after being taken in week 3: rc is 3, week 5\'s is available at once; claimed again never pays');
  it.todo('set aside in week 3 (abandon) after one step: taken up again the same week it resumes at that step (questView().resumes is 1); in week 4 it is offered with no `resumes` and starts at step 0 on week 4\'s road');
  it.todo('two players of one Game: the same road and hand in the same week, each their own run, rc, xp and chest; one\'s acts never count for the other');
  it.todo('the four hands by the real deeds: a Need filled (fillNeed, extra "need") counts and a contract does not; ruins by searchRuin at two ruins; a sale to the factor by factorSell; a caravan by g.act("caravan","far")');
  it.todo('the lines: accept and claim speak through the slice A reader from QUEST_BY_ID.rq_round only, over 40 weeks (as tests/qa_q11a.test.ts hears them), and no line names a road, a hand or who walks it');
});

describe('The Looping Hand', () => {
  it.todo('from the shrine\'s stone to the pay by real clicks: offered at gw_cairn past the goals cairn and embers, at Combat 25 (28 - 3), not at 24; accepted; searches until a shard (at most four), the click at Dusk, 460 gold, the title Reader of Stones, an offhand');
  it.todo('set aside with the shard in hand, saved, loaded, taken up again: the same step; claimed: never offered again');
});

describe('old saves', () => {
  // (worked example: ticket W3.2 removes this skip)
  it.skip('a book of slice A loads to the same bytes, and is offered the round with no `rc` of its own', () => {
    const g = hero(60);
    g.p.quests = { v: 1, a: { q_twice_lost: { s: 0, c: 0, t: 5 } }, d: ['q_bread_bristles', 'q_smoke_first'], j: [], titles: [], seen: [], rc: { rq_week: 0 }, pity: 2, w: 1 };
    const was = JSON.stringify(g.p.quests);
    const b = reload(g);
    expect(JSON.stringify(b.p.quests)).toBe(was);
    expect(questStatus(b, ROUND_ID)).toBe('available');
    expect(postedNotices(b).map((d) => d.id)).toContain(ROUND_ID);
  });
  it.todo('a damaged round (run s 99, c -4, t "x"; rc { rq_round: "x" } or 1e9) is repaired, dropped or simply not offered this week, never a crash; the panel renders');
});
