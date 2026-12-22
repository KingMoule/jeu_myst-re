// Q11b: the Long Round, made from the week (src/game/longround.ts, src/data/questround.ts). docs/design/quests3b-build.md §2 and §5.
import { describe, expect, it } from 'vitest';
import { ROUND_HANDS, ROUND_ROADS, type RoundRoad } from '../src/data/questround';
import { ROUND_XP_MIN, roundHand, roundPosted, roundRoad, roundXp } from '../src/game/longround';
import { hero } from './questkit';

/** Four roads that are not the game's: the rule without the data. */
const row = (id: string, since?: number): RoundRoad => ({ id, label: id, skill: 'smithing', clue: '', gloss: [], steps: [], journal: '', since });
const FOUR = ['a', 'b', 'c', 'd'].map((id) => row(id));

describe('the week picks the road and the hand', () => {
  it('is the same for the same seed and week, comes in no fixed order, and never twice the same road running', () => {
    const count: Record<string, number> = {};
    for (let seed = 1; seed <= 50; seed++) {
      let last = '';
      for (let w = 0; w < 104; w++) {
        const r = roundRoad(seed, w, FOUR)!.id;
        expect(roundRoad(seed, w, [...FOUR].reverse())!.id).toBe(r);
        expect(r, `seed ${seed} week ${w}`).not.toBe(last);
        count[(last = r)] = (count[r] ?? 0) + 1;
      }
    }
    // each about a quarter of 5,200 weeks
    for (const id of ['a', 'b', 'c', 'd']) expect(count[id]).toBeGreaterThan(1000);
  });

  it('a road released later (`since`) changes no week before its own, and is drawn after it', () => {
    const later = [...FOUR, row('e', 40)];
    const ids = (rows: RoundRoad[], from: number, to: number) => Array.from({ length: to - from }, (_, i) => roundRoad(7, from + i, rows)!.id);
    expect(ids(later, 0, 40)).toEqual(ids(FOUR, 0, 40));
    expect(ids(later, 40, 90)).toContain('e');
    ids(later, 0, 90).forEach((id, w, all) => expect(id).not.toBe(all[w - 1]));
  });

  it.todo('the hand: the same for the same seed and week whatever the order of the rows; over the 200 seeds 7919, 2 * 7919, ... and 104 weeks each of ROUND_HANDS comes more than 4,500 times, and each of the 16 pairs of a road and a hand more than 800 times');
});

describe('the quest it makes', () => {
  it('pays a tenth of the next level of the road\'s skill, to the hundred, never under the least', () => {
    expect([1, 20, 46, 60].map(roundXp)).toEqual([ROUND_XP_MIN, ROUND_XP_MIN, 5000, 8200]);
    expect(roundXp(500)).toBe(roundXp(120));
  });

  it.todo('all 16 pairs (`roundDef(road, hand, 0)`): kind chain, board giver, no `sites`, no `zones`, no `who`, 3 steps with the hand\'s last, 2 or more systems, clue <= 280, journal <= 220, each gloss <= 100 and shaped "Word: ... .", each step text <= 100, no emoji, no dash (copy the regexes of tests/questtext.test.ts); each label <= 18 characters');
  it.todo('every id a step asks for exists: MAT for craft, cook, brew and buy; `delve` one of DELVE_BIOMES with `from` 10; `camp` campActId(4), the zone of a CAMP_KIND; `search` RUIN_ACT; station marks are ids of g.world.stations');
  it.todo('the factor hand: its step has no id, so every good counts, and a sale is refused for any good off the board. With g standing at `scorch_factor`: for each of FACTOR_GOODS (23), 1 in the bags, `factorSell(g, good, 1)` is 1 and the running step counts 1 more; for `oak_plank` or any 5 MAT ids not in FACTOR_GOODS, it is 0 and nothing is counted. And in ROUND_ROADS and ROUND_HANDS any goal with extra "factor" and an id names one of FACTOR_GOODS');
  it.todo('longRound(g, w) hands back the same object and the same def while the level stands (markerSpec reads it every frame), a new def with the new xp after the level of the road\'s skill changes, and two players of one Game with different levels each read their own xp (g.withActor)');
});

describe('where it is posted', () => {
  it('in every realm with Scorchwell, above and from inside a delve; not in one without', () => {
    const g = hero(60);
    expect(roundPosted(g)).toBe(ROUND_ROADS.length > 0);
    const outposts = g.world.outposts;
    Object.assign(g.world, { outposts: [] });
    expect(roundPosted(g)).toBe(false);
    Object.assign(g.world, { outposts });
    expect(roundHand(g.s.seed, 3)).toBe(roundHand(g.s.seed, 3, [...ROUND_HANDS].reverse()));
  });
  it.todo('still posted while the player is in the Hollow Stair (enterDelve(g, 1, 4242)): roundPosted is true and questStatus(g, ROUND_ID) does not change; leaveDelve after');
});
