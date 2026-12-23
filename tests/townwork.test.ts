// The pot, the marks, the fair price (docs/design/town/people.md §5, §6, ticket P5): src/game/townwork.ts.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { FAIR_MATS, MARK_IDS, POT_TAKES, type MarkId } from '../src/data/townsfolk';
import type { Game } from '../src/game/game';
import { realmDay } from '../src/game/ruins';
import { BOWL, POT_FULL, POT_KEPT, bowlsIn, type PlayerTown, type TownSave } from '../src/game/townkit';
import { giveToTown } from '../src/game/townnews';
import { FOLK_GIFT, NAMES_KEPT, NAMES_WHILE, fairStep, folkPot, markGive, markWear, newTown, potEat, potGive, potWorth, slateOf, stageOf } from '../src/game/townwork';

describe('a new town', () => {
  it('starts as people.md says: an empty pot, the gate at 0, the awnings and the lamps at a third', () => {
    const t = newTown();
    expect(t.pot).toEqual({ pts: 0, by: [] });
    expect([t.marks.gate, t.marks.awnings, t.marks.lamps]).toEqual([
      { pts: 0, names: [], npc: 16 },
      { pts: 40, names: [], npc: 40 },
      { pts: 20, names: [], npc: 20 },
    ]);
    expect(JSON.parse(JSON.stringify(t))).toEqual(t);
  });
});
describe('the pot', () => {
  it('takes raw fish, crops and plain meals at base value, nothing else', () => {
    for (const mat of POT_TAKES) expect(potWorth(mat)).toBe(MAT[mat].baseValue);
    const t = newTown();
    for (const mat of ['bar_iron', 'pot_heal_1', 'food_honeycake', 'no_such_thing', 'toString']) {
      expect(potWorth(mat)).toBe(0);
      expect(potGive(t, mat, 5, 'Ada')).toBe(0);
    }
    expect(t).toEqual(newTown());
    expect(potGive(t, 'fish_minnow', 3.9, 'Ada')).toBe(3);
    expect(t.pot.pts).toBe(3 * MAT.fish_minnow.baseValue);
    for (const n of [0, -2, 0.5, NaN]) expect(potGive(t, 'fish_minnow', n, 'Ada')).toBe(0);
  });
  it('full: takes 0; nearly full: only as many as fit, and stops at POT_FULL', () => {
    const t = newTown();
    const worth = MAT.fish_glow.baseValue;
    t.pot.pts = POT_FULL - worth - 1;
    expect(potGive(t, 'fish_glow', 50, 'Ada')).toBe(2);
    expect(t.pot.pts).toBe(POT_FULL);
    expect(potGive(t, 'fish_glow', 1, 'Bo')).toBe(0);
    expect(t.pot.by).toEqual(['Ada']);
  });
  it('the last eight givers, newest first, each once', () => {
    const t = newTown();
    for (const who of ['x', 'y', 'z', 'a', 'b', 'c', 'd', 'e', 'f', 'c']) potGive(t, 'fish_minnow', 1, who);
    expect(t.pot.by).toEqual(['c', 'f', 'e', 'd', 'b', 'a', 'z', 'y']);
  });
  it('two bowls in one day: the second is refused, the next day it is given', () => {
    const t = newTown();
    const mine: PlayerTown = {};
    t.pot.pts = 5 * BOWL;
    expect(potEat(t, mine, 7)).toBe('ok');
    expect(potEat(t, mine, 7)).toBe('had');
    expect(t.pot.pts).toBe(4 * BOWL);
    expect(potEat(t, mine, 8)).toBe('ok');
    expect([t.pot.pts, mine.bowl]).toEqual([3 * BOWL, 8]);
  });
  it('one bowl left: the first eats, the second finds it empty and keeps the day', () => {
    const t = newTown();
    t.pot.pts = 2 * BOWL - 1;
    const second: PlayerTown = { bowl: 3 };
    expect(potEat(t, {}, 4)).toBe('ok');
    expect(potEat(t, second, 4)).toBe('empty');
    expect([t.pot.pts, second.bowl]).toEqual([BOWL - 1, 3]);
  });
  it('adventurers giving 1000 times: the pot never goes under POT_KEPT bowls by their eating; no gift, no bowl', () => {
    const t = newTown();
    let ate = 0;
    for (let i = 0; i < 1000; i++) {
      const before = t.pot.pts;
      const r = folkPot(t, POT_TAKES[i % POT_TAKES.length], FOLK_GIFT.pot, `a${i % 9}`);
      if (!r.took) expect(r.ate).toBe(false);
      if (r.ate) {
        ate++;
        expect(bowlsIn(t.pot.pts)).toBeGreaterThanOrEqual(POT_KEPT);
      } else expect(t.pot.pts).toBeGreaterThanOrEqual(before);
      // a player now and then, so the pot goes down to the adventurers' line again
      if (i % 3 === 0) potEat(t, {}, i);
    }
    expect(ate).toBeGreaterThan(0);
    t.pot.pts = POT_FULL;
    expect(folkPot(t, 'fish_minnow', 2, 'Ada')).toEqual({ took: 0, ate: false });
    expect(folkPot(t, 'bar_iron', 2, 'Ada')).toEqual({ took: 0, ate: false });
    expect(t.pot.pts).toBe(POT_FULL);
  });
});

/** A mark made whole by one player on day 1, the realm's first day of wear already counted. */
function whole(...ids: MarkId[]): TownSave {
  const t = newTown();
  for (const id of ids) markGive(t, id, 1000, 'Ada', false, 1);
  markWear(t, 1);
  return t;
}

describe('the marks', () => {
  it('stageOf at the floor, at two thirds, just over it', () => {
    expect([15, 16, 32, 32 + 1e-9, 32.01, 48].map((p) => stageOf('gate', p))).toEqual([0, 1, 1, 1, 2, 2]);
    expect(stageOf('gate', 16 - 1e-9)).toBe(1);
    expect([39, 40, 80, 81].map((p) => stageOf('awnings', p))).toEqual([0, 1, 1, 2]);
    expect(stageOf('gate', NaN)).toBe(0);
  });
  it('the gate from 0 to 48 with adventurers trying all the time: 16 theirs at most', () => {
    const t = newTown();
    let theirs = 0;
    for (let i = 0; i < 48; i++) {
      theirs += markGive(t, 'gate', FOLK_GIFT.gate, `a${i}`, true, 2);
      markGive(t, 'gate', 1, 'Ada', false, 2);
    }
    expect(theirs).toBe(16);
    expect(t.marks.gate.pts).toBe(48);
    expect(t.marks.gate.first).toBe(2);
  });
  it('names: most given first, cut to eight as it turns whole; later gifts name nobody', () => {
    const t = newTown();
    markGive(t, 'awnings', 1, 'a', false, 1);
    markGive(t, 'awnings', 3, 'b', false, 1);
    markGive(t, 'awnings', 1, 'c', false, 1);
    expect(t.marks.awnings.names).toEqual([['b', 3], ['a', 1], ['c', 1]]);
    markGive(t, 'awnings', 2, 'c', false, 1);
    expect(t.marks.awnings.names).toEqual([['b', 3], ['c', 3], ['a', 1]]);
    for (let i = 0; i < 30; i++) markGive(t, 'awnings', 1, `n${i}`, false, 1);
    expect(t.marks.awnings.names).toHaveLength(NAMES_WHILE);
    expect(markGive(t, 'awnings', 1000, 'z', false, 5)).toBe(120 - 40 - 37);
    expect(t.marks.awnings.names).toHaveLength(NAMES_KEPT);
    expect(t.marks.awnings.names[0][0]).toBe('z');
    expect([t.marks.awnings.first, t.marks.awnings.npc]).toEqual([5, 0]);
    const names = structuredClone(t.marks.awnings.names);
    markWear(t, 5);
    markWear(t, 6);
    expect(markGive(t, 'awnings', 10, 'late', false, 6)).toBe(4);
    expect(t.marks.awnings.names).toEqual(names);
    expect(t.marks.awnings.first).toBe(5);
  });
  it('whole: takes 0, whoever gives', () => {
    const t = whole(...MARK_IDS);
    const before = structuredClone(t);
    for (const id of MARK_IDS) {
      expect(markGive(t, id, 5, 'Bo', false, 2)).toBe(0);
      expect(markGive(t, id, 5, 'Bo', true, 2)).toBe(0);
    }
    expect(t).toEqual(before);
    expect(markGive(t, 'toString' as MarkId, 5, 'Bo', false, 2)).toBe(0);
  });
  it('from whole, 10 days called: worn; 40: still a third; the very first call wears nothing', () => {
    const t = newTown();
    markGive(t, 'gate', 48, 'Ada', false, 1);
    expect(markWear(t, 1)).toEqual([]);
    expect([t.day, t.marks.gate.pts]).toEqual([1, 48]);
    const turned: MarkId[] = [];
    for (let day = 2; day <= 11; day++) {
      turned.push(...markWear(t, day));
      expect(markWear(t, day)).toEqual([]);
    }
    expect(t.marks.gate.pts).toBeCloseTo(32);
    expect(stageOf('gate', t.marks.gate.pts)).toBe(1);
    expect(turned).toEqual(['gate']);
    for (let day = 12; day <= 41; day++) expect(markWear(t, day)).toEqual([]);
    expect(t.marks.gate.pts).toBeCloseTo(16);
    expect(t.marks.gate.pts).toBeGreaterThanOrEqual(16);
    expect(stageOf('gate', t.marks.gate.pts)).toBe(1);
  });
  it('40 days nobody called, then one call: one step', () => {
    const t = whole('gate');
    const before = structuredClone(t);
    markWear(t, 1);
    expect(t).toEqual(before);
    markWear(t, 41);
    expect(t.marks.gate.pts).toBeCloseTo(48 - 1.6);
    expect(t.marks.gate.npc).toBeCloseTo(0.8);
  });
  it('never mended once: no wear', () => {
    const t = newTown();
    markGive(t, 'gate', 40, 'Ada', false, 1);
    const marks = structuredClone(t.marks);
    for (let day = 1; day <= 30; day++) expect(markWear(t, day)).toEqual([]);
    expect(t.marks).toEqual(marks);
  });
  it("after the first mending adventurers give half of a day's wear a day, a sixth of whole saved up at most", () => {
    const t = whole('gate');
    markWear(t, 2);
    expect(markGive(t, 'gate', 2, 'a', true, 2)).toBe(0);
    for (let day = 3; day <= 6; day++) markWear(t, day);
    expect(markGive(t, 'gate', 100, 'a', true, 6)).toBe(4);
    for (let day = 7; day <= 60; day++) markWear(t, day);
    // at the floor nothing is lost, so nothing more is saved up
    expect(t.marks.gate.npc).toBe(8);
    expect(markGive(t, 'gate', 100, 'a', true, 60)).toBe(8);
    markWear(t, 61);
    expect(markGive(t, 'gate', 100, 'a', true, 61)).toBe(0);
  });
});

describe('the fair price', () => {
  const mat = FAIR_MATS[0];
  const base = MAT[mat].baseValue;
  const at = (price: number) => (m: string) => (m === mat ? price : undefined);
  it('an hour of minutes at 10 x the price moves it by about 4 % of the gap', () => {
    const t = newTown();
    fairStep(t, at(base));
    for (let i = 0; i < 60; i++) fairStep(t, at(10 * base));
    expect((t.fair[mat] - base) / (9 * base)).toBeCloseTo(0.04, 2);
  });
  it('the first price is taken whole, within half and 3 x base; no trade in the hour: it stays', () => {
    for (const [price, kept] of [[1.1 * base, 1.1 * base], [100 * base, 3 * base], [0.01 * base, base / 2]]) {
      const t = newTown();
      fairStep(t, at(price));
      expect(t.fair).toEqual({ [mat]: kept });
      fairStep(t, () => undefined);
      expect(t.fair).toEqual({ [mat]: kept });
    }
  });
});

describe('a damaged record', () => {
  const run = (t: TownSave) => {
    const got = [
      potEat(t, {}, 3),
      potGive(t, 'bar_iron', 2, 'Bo'),
      ...MARK_IDS.map((id) => markGive(t, id, 0, 'Bo', true, 3)),
    ];
    markWear(t, 3);
    fairStep(t, () => undefined);
    return got;
  };
  const bad: unknown[] = [undefined, null, NaN, Infinity, -5, 'lots', 7, [], {}];
  it('never throws, and hands out no bowl', () => {
    for (const v of bad) {
      for (const t of [{ pot: v, marks: v, day: v, fair: v }, { pot: { pts: v, by: v }, marks: { gate: v, awnings: { pts: v, names: v, npc: v }, lamps: { names: [v] } }, day: v, fair: { [FAIR_MATS[0]]: v } }]) {
        const save = structuredClone(t) as unknown as TownSave;
        expect(run(save)[0]).toBe('empty');
        for (const id of MARK_IDS) {
          expect(() => markGive(save, id, 1, 'Bo', false, 3)).not.toThrow();
          expect(Number.isFinite(save.marks[id].pts)).toBe(true);
        }
        expect(() => folkPot(save, 'fish_minnow', 1, 'Bo')).not.toThrow();
        // (7 is a sound count of points and stays; everything else is read as an empty pot)
        expect([0, 7]).toContain(save.pot.pts - MAT.fish_minnow.baseValue);
      }
    }
    expect(potEat(newTown(), undefined as unknown as PlayerTown, 3)).toBe('had');
    expect(potEat(newTown(), {}, NaN)).toBe('had');
  });
  it('adventurers get no allowance out of it, and a mark that was whole once still wears', () => {
    const t = whole('gate');
    t.marks.gate.npc = NaN;
    expect(markGive(t, 'awnings', 0, 'Bo', true, 3)).toBe(0);
    t.marks.gate.pts = 20;
    expect(markGive(t, 'gate', 5, 'Bo', true, 3)).toBe(0);
    t.marks.gate.first = null as unknown as number;
    markWear(t, 9);
    expect(t.marks.gate.pts).toBeCloseTo(18.4);
    t.marks.gate.pts = NaN;
    markWear(t, 10);
    expect(t.marks.gate.pts).toBe(16);
  });
});

describe('the slate and the last mender (slice B2, ticket B2-2)', () => {
  it('a player gives, then 30 adventurers: the slate is the player, then the seven newest: 8 names, each once', () => {
    const t = newTown();
    potGive(t, 'fish_minnow', 1, 'p', 4);
    for (let i = 1; i <= 30; i++) folkPot(t, 'fish_minnow', 1, `a${i}`);
    expect(slateOf(t, 4)).toEqual(['p', 'a30', 'a29', 'a28', 'a27', 'a26', 'a25', 'a24']);
  });
  it('seven players in a day: the six newest are kept, two places stay for adventurers; the next realm day the first gift starts a new list, and with no gift today no player goes first', () => {
    const t = newTown();
    for (const who of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']) potGive(t, 'fish_minnow', 1, who, 4);
    for (const who of ['a1', 'a2', 'a3', 'a4', 'a5']) folkPot(t, 'fish_minnow', 1, who);
    const kept = ['p7', 'p6', 'p5', 'p4', 'p3', 'p2'];
    expect([t.pot.players, t.pot.day]).toEqual([kept, 4]);
    expect(slateOf(t, 4)).toEqual([...kept, 'a5', 'a4']);
    expect(slateOf(t, 5)).toEqual(['a5', 'a4', 'a3', 'a2', 'a1', 'p7', 'p6', 'p5']);
    potGive(t, 'fish_minnow', 1, 'p8', 5);
    expect([t.pot.players, t.pot.day]).toEqual([['p8'], 5]);
    expect(slateOf(t, 5)).toEqual(['p8', 'a5', 'a4', 'a3', 'a2', 'a1', 'p7', 'p6']);
  });
  it('a player among the players is not said again among `by`', () => {
    const t = newTown();
    potGive(t, 'fish_minnow', 1, 'Ada', 4);
    folkPot(t, 'fish_minnow', 1, 'Bo');
    potGive(t, 'fish_minnow', 1, 'Cy', 4);
    potGive(t, 'fish_minnow', 1, 'Ada', 4);
    expect(t.pot.players).toEqual(['Ada', 'Cy']);
    expect(slateOf(t, 4)).toEqual(['Ada', 'Cy', 'Bo']);
    // a gift the pot does not take names nobody
    expect(potGive(t, 'bar_iron', 1, 'Dee', 4)).toBe(0);
    expect(slateOf(t, 4)).toEqual(['Ada', 'Cy', 'Bo']);
  });
  it('a damaged slate is read for the names it has, and a gift puts it right', () => {
    const bad: unknown[] = [undefined, null, NaN, -5, 'lots', 7, [], {}, [1, null, {}]];
    for (const v of bad) {
      const t = { ...newTown(), pot: { pts: 0, by: v, players: v, day: 4 } } as unknown as TownSave;
      expect(slateOf(t, 4)).toEqual([]);
      potGive(t, 'fish_minnow', 1, 'Ada', 4);
      expect(slateOf(t, 4)).toEqual(['Ada']);
      expect(slateOf({ ...newTown(), pot: v } as unknown as TownSave, 4)).toEqual([]);
    }
  });
  it('markGive writes `last` at every gift that is taken, before and after the first mending, a player\'s or an adventurer\'s; one refused (whole) does not', () => {
    const t = newTown();
    markGive(t, 'gate', 1, 'Ada', false, 1);
    expect(t.marks.gate.last).toBe('Ada');
    markGive(t, 'gate', 2, 'Bo', true, 1);
    expect(t.marks.gate.last).toBe('Bo');
    markGive(t, 'gate', 100, 'Cy', false, 1);
    expect(t.marks.gate.last).toBe('Cy');
    expect(markGive(t, 'gate', 1, 'Dee', false, 1)).toBe(0);
    expect(markGive(t, 'gate', 0, 'Dee', false, 1)).toBe(0);
    expect(t.marks.gate.last).toBe('Cy');
    for (let day = 1; day <= 6; day++) markWear(t, day);
    expect(markGive(t, 'gate', 1, 'Eve', false, 6)).toBe(1);
    expect(t.marks.gate.last).toBe('Eve');
    expect(markGive(t, 'gate', 1, 'Fay', true, 6)).toBe(1);
    expect(t.marks.gate.last).toBe('Fay');
  });
  it('giveToTown to the pot notes the giver for the supper with their ref, an adventurer with their id; to a mark it does not', () => {
    const g = { s: {}, now: 3 * 86400 + 5, sim: { folk: null } } as unknown as Game;
    expect(giveToTown(g, 'gate', 'bar_iron', 1, 'Ada', false, 'p1')).toBe(1);
    expect(g.s.town!.supper).toBeUndefined();
    expect(giveToTown(g, 'pot', 'fish_minnow', 1, 'Ada', false, 'p1')).toBe(1);
    expect(giveToTown(g, 'pot', 'fish_minnow', 1, 'Bo', true, 'a7')).toBe(1);
    expect(giveToTown(g, 'pot', 'fish_minnow', 1, 'Cy', true)).toBe(1);
    expect(giveToTown(g, 'pot', 'bar_iron', 1, 'Dee', false, 'p2')).toBe(0);
    expect(g.s.town!.supper!.givers).toEqual([['p1', 'Ada'], ['a7', 'Bo']]);
    // only a player's gift is on the day's list
    expect([g.s.town!.pot.players, g.s.town!.pot.day]).toEqual([['Ada'], realmDay(g.now)]);
  });
});
