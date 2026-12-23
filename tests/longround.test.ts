// Q11b: the Long Round, made from the week (src/game/longround.ts, src/data/questround.ts). docs/design/quests3b-build.md §2 and §5.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { CAMP_KIND } from '../src/data/monsters';
import { SCORCH_ASH_GOODS, SCORCH_TOWN_GOODS } from '../src/data/outpost';
import { campActId, type Cond } from '../src/data/quests';
import { ROUND_HANDS, ROUND_ROADS, type RoundRoad } from '../src/data/questround';
import { xpForLevel } from '../src/data/skills';
import { SIGILS, enterDelve, leaveDelve } from '../src/game/dungeon';
import { FACTOR_GOODS, factorSell } from '../src/game/factor';
import { addMat } from '../src/game/inventory';
import { ROUND_ID, ROUND_XP_MIN, longRound, roundDef, roundHand, roundPosted, roundRoad, roundXp } from '../src/game/longround';
import { WEEK_LEN, weekIndex } from '../src/game/notices';
import { accept, questStatus } from '../src/game/quests';
import { RUIN_ACT } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { SEED, hero, standAt } from './questkit';

/** The card's limits, as tests/questtext.test.ts has them (a round label has its own). */
const MAX = { step: 100, clue: 280, journal: 220, gloss: 100, label: 18 };
const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);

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
    // the odd week just before it included, whatever the seed (an odd week looks at the next)
    for (let seed = 1; seed <= 200; seed++) expect(roundRoad(seed, 39, later)!.id, `seed ${seed}`).toBe(roundRoad(seed, 39, FOUR)!.id);
  });

  it('the hand: the same for the same seed and week whatever the order of the rows; over the 200 seeds 7919, 2 * 7919, ... and 104 weeks from week 4 each of ROUND_HANDS comes about a fifth of the time, and so does each pair of a road and a hand of its share: the road says nothing of the hand', () => {
    const hands: Record<string, number> = {};
    const pairs: Record<string, number> = {};
    for (let n = 1; n <= 200; n++) {
      const seed = n * 7919;
      for (let w = 4; w < 108; w++) {
        const hand = roundHand(seed, w)!.id;
        expect(roundHand(seed, w, [...ROUND_HANDS].reverse())!.id, `seed ${seed} week ${w}`).toBe(hand);
        const pair = `${roundRoad(seed, w)!.id}+${hand}`;
        hands[hand] = (hands[hand] ?? 0) + 1;
        pairs[pair] = (pairs[pair] ?? 0) + 1;
      }
    }
    // 20,800 draws from week 4 on (every row is in by then): five hands, about a fifth each (4,160); 25 pairs, about
    // a twenty-fifth each (832)
    for (const h of ROUND_HANDS) expect(hands[h.id], h.id).toBeGreaterThan(3600);
    expect(Object.keys(pairs)).toHaveLength(ROUND_ROADS.length * ROUND_HANDS.length);
    for (const [pair, n] of Object.entries(pairs)) expect(n, pair).toBeGreaterThan(700);
  });
});

describe('the quest it makes', () => {
  it('pays a tenth of the next level of the road\'s skill, to the hundred, never under the least', () => {
    expect([1, 20, 46, 60].map(roundXp)).toEqual([ROUND_XP_MIN, ROUND_XP_MIN, 5000, 8200]);
    expect(roundXp(500)).toBe(roundXp(120));
  });

  it('all 25 pairs (`roundDef(road, hand, 0)`): kind chain, board giver, no `sites`, no `zones`, no `who`, 3 steps with the hand\'s last, 2 or more systems, clue <= 280, journal <= 220, each gloss <= 100 and shaped "Word: ... .", each step text <= 100, no emoji, no dash (copy the regexes of tests/questtext.test.ts); each label <= 18 characters', () => {
    const emoji = /[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}]/u;
    const dash = /\u2014|\u2013/;
    let pairs = 0;
    for (const road of ROUND_ROADS)
      for (const hand of ROUND_HANDS) {
        const at = `${road.id}+${hand.id}`;
        const d = roundDef(road, hand, 0);
        expect(d.kind, at).toBe('chain');
        expect(d.giver, at).toEqual({ board: true });
        for (const key of ['sites', 'zones', 'who']) expect(d, at).not.toHaveProperty(key);
        expect(d.steps, at).toHaveLength(3);
        expect(d.steps[d.steps.length - 1], at).toBe(hand.steps[hand.steps.length - 1]);
        expect(new Set(d.steps.map((st) => st.sys)).size, at).toBeGreaterThanOrEqual(2);
        expect(d.clue!.length, at).toBeLessThanOrEqual(MAX.clue);
        expect(d.journal.length, at).toBeLessThanOrEqual(MAX.journal);
        for (const l of d.gloss!) {
          expect(l.length, l).toBeLessThanOrEqual(MAX.gloss);
          expect(l).toMatch(/^[A-Z][A-Za-z ]+: .+\.$/);
        }
        for (const st of d.steps) expect(st.text.length, st.text).toBeLessThanOrEqual(MAX.step);
        for (const l of [d.title, d.found!, d.clue!, d.journal, road.label, hand.label, ...d.gloss!, ...d.steps.map((st) => st.text)]) {
          expect(emoji.test(l), l).toBe(false);
          expect(dash.test(l), l).toBe(false);
        }
        for (const r of [road, hand]) expect(r.label.length, r.label).toBeLessThanOrEqual(MAX.label);
        pairs++;
      }
    expect(pairs).toBe(ROUND_ROADS.length * ROUND_HANDS.length);
    expect(pairs).toBe(25);
  });
  it('every id a step asks for exists: MAT for craft, cook, brew and buy; `delve` the biome of one of SIGILS with `from` 10, after a step that asks for that very sigil, carved or bought; `camp` campActId(4), the zone of a CAMP_KIND; `search` RUIN_ACT; station marks are ids of g.world.stations', () => {
    const g = hero(60);
    const stations = new Set<string>(g.world.stations.map((st) => st.id));
    const seen = new Set<string>();
    for (const row of [...ROUND_ROADS, ...ROUND_HANDS])
      for (const [i, st] of row.steps.entries()) {
        for (const c of leaves(st.goal)) {
          if (!('act' in c)) continue;
          seen.add(c.act);
          const at = `${row.id} ${c.act} ${c.id}`;
          if (c.act === 'craft' || c.act === 'cook' || c.act === 'brew' || c.act === 'buy') expect(MAT[c.id!], at).toBeTruthy();
          if (c.act === 'delve') {
            // a sigil opens its own biome, found nowhere else on the Stair: the road hands the player its key first
            const sigil = SIGILS.find((s) => s.biome.id === c.id)?.id;
            expect(sigil, at).toBeTruthy();
            const before = row.steps.slice(0, i).flatMap((s) => leaves(s.goal));
            for (const act of ['craft', 'buy']) expect(before.some((b) => 'act' in b && b.act === act && b.id === sigil), `${at}: ${act} ${sigil} first`).toBe(true);
            expect(c.from, at).toBe(10);
          }
          if (c.act === 'camp') {
            expect(c.id, at).toBe(campActId(4));
            expect(Object.values(CAMP_KIND).map((k) => campActId(k.zone)), at).toContain(c.id);
          }
          if (c.act === 'search') expect(c.id, at).toBe(RUIN_ACT);
        }
        if (typeof st.mark === 'object' && 'station' in st.mark) expect(stations.has(st.mark.station), `${row.id} ${st.mark.station}`).toBe(true);
      }
    for (const act of ['craft', 'cook', 'brew', 'buy', 'delve', 'camp', 'search']) expect([...seen]).toContain(act);
  });
  it('the factor hand: its step has no id, so every good counts, and a sale is refused for any good off the board. With g standing at `scorch_factor`: for each of FACTOR_GOODS (23), 1 in the bags, `factorSell(g, good, 1)` is 1 and the running step counts 1 more; for `plank_oak` and 4 more MAT ids not in FACTOR_GOODS, it is 0 and nothing is counted. And in ROUND_ROADS and ROUND_HANDS any goal with extra "factor" and an id names one of FACTOR_GOODS', () => {
    const g = hero(60);
    const counter = g.world.stations.find((st) => st.id === 'scorch_factor')!;
    standAt(g, counter.x, counter.y);
    let w = 0;
    while (longRound(g, w)!.hand.id !== 'factor') w++;
    g.s.time = w * WEEK_LEN;
    expect(accept(g, ROUND_ID)).toBe(true);
    const def = longRound(g, w)!.def;
    const run = g.p.quests!.a[ROUND_ID];
    const step = def.steps.length - 1;
    const goal = def.steps[step].goal;
    expect(goal).toMatchObject({ act: 'sell', extra: 'factor' });
    expect(goal).not.toHaveProperty('id');
    const sellOne = (good: string) => {
      addMat(g.p.inv, good, 1);
      run.s = step;
      run.c = 0;
      return factorSell(g, good, 1);
    };
    expect(FACTOR_GOODS.length).toBe(SCORCH_ASH_GOODS.length + SCORCH_TOWN_GOODS.length);
    for (const good of FACTOR_GOODS) {
      expect(sellOne(good), good).toBe(1);
      expect([run.s, run.c], good).toEqual([step, 1]);
    }
    const off = ['plank_oak', ...Object.keys(MAT).filter((id) => id !== 'plank_oak')].filter((id) => !FACTOR_GOODS.includes(id)).slice(0, 5);
    expect(off).toHaveLength(5);
    for (const good of off) {
      expect(sellOne(good), good).toBe(0);
      expect([run.s, run.c], good).toEqual([step, 0]);
    }
    for (const row of [...ROUND_ROADS, ...ROUND_HANDS])
      for (const st of row.steps)
        for (const c of leaves(st.goal)) if ('act' in c && c.extra === 'factor' && c.id) expect(FACTOR_GOODS, row.id).toContain(c.id);
  });
  it('longRound(g, w) hands back the same object and the same def while the level stands (markerSpec reads it every frame), a new def with the new xp after the level of the road\'s skill changes, and two players of one Game with different levels each read their own xp (g.withActor)', () => {
    const g = hero(60);
    const w = weekIndex(g.now);
    const { skill } = longRound(g, w)!.road;
    const xpOf = () => longRound(g, w)!.def.reward.xp![0].n;
    g.p.xp[skill] = xpForLevel(50);
    const r = longRound(g, w)!;
    const def = r.def;
    expect(longRound(g, w)).toBe(r);
    expect(longRound(g, w)!.def).toBe(def);
    expect(xpOf()).toBe(roundXp(50));
    const ch = newGame('Bryn', SEED).player;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    b.ch.xp[skill] = xpForLevel(70);
    expect(roundXp(70)).not.toBe(roundXp(50));
    expect(g.withActor(b, xpOf)).toBe(roundXp(70));
    expect(xpOf()).toBe(roundXp(50));
    g.p.xp[skill] = xpForLevel(70);
    expect(longRound(g, w)!.def).not.toBe(def);
    expect(xpOf()).toBe(roundXp(70));
  });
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
  it('still posted while the player is in the Hollow Stair (enterDelve(g, 1, 4242)): roundPosted is true and questStatus(g, ROUND_ID) does not change; leaveDelve after', () => {
    const g = hero(60);
    const before = questStatus(g, ROUND_ID);
    expect(before).toBe('available');
    enterDelve(g, 1, 4242);
    expect(g.delve).toBeTruthy();
    expect(roundPosted(g)).toBe(true);
    expect(questStatus(g, ROUND_ID)).toBe(before);
    leaveDelve(g);
  });
});
