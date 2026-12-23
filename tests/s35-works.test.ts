// S3.5a: the realm's works, each player's own blocks and the plaque (docs/design/server-s3.md "Build plan S3.5" §1, §2). Staging:
// tests/s35-kit.ts. Q10b's case is the first test: a quest or goal counts the blocks of the player it belongs to.
import { describe, expect, it } from 'vitest';
import { COURSE_NAMES, COURSE_SAID, MASON_LAY_SHARE, WORK, WORKS_CHAT, workTotal } from '../src/data/works';
import { SOLO_REF, charOf } from '../src/game/actor';
import { Game } from '../src/game/game';
import { FIRST_COURSE_BLOCKS, GOALS } from '../src/game/goals';
import { migrate, saveJson } from '../src/game/save';
import { MARK_MAX, agentLay, courseProgress, coursesDone, ensureOwnWorks, ensureWorks, laidOn, myShare, plaque, toppedBy, workValue } from '../src/game/works';
import { worksHtml } from '../src/ui/works';
import { SEED, as, fresh, heard, second } from './s33b-kit';
import { inRealm, leave, rejoin, stock } from './s34-kit';
import { WAY, lays, onlyTheWay } from './s35-kit';

describe('S3.5a the works by player', () => {
  // The worked example: both players lay, then each looks at the plaque with their own world and ref.
  it('two players lay blocks on one work: the work counts both, each count and share is their own', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    expect([lays(g, a, 6), lays(g, b, 4)]).toEqual([6, 4]);
    expect(laidOn(g.s, WAY)).toBe(10);
    expect(g.s.works!.mine).toEqual({ [WAY]: 6 });
    expect(b.mine.works).toEqual({ mine: { [WAY]: 4 } });
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', 4, b.ref]]);
    expect([myShare(g.s, WAY), myShare(g.s, WAY, b.mine)]).toEqual([0.6, 0.4]);
    expect(plaque(g.s, WAY, 'Wick')).toEqual([{ name: 'Wick', n: 6, you: true }, { name: 'Bryn', n: 4 }]);
    expect(plaque(g.s, WAY, 'Bryn', 3, b.mine, b.ref)).toEqual([{ name: 'Bryn', n: 4, you: true }]);
    expect(a.ref).toBe(SOLO_REF);
  });

  it('the First Course goal is done by the player who laid its 10 blocks, not by one a block short', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const goal = GOALS.find((q) => q.id === 'firstcourse')!;
    for (const x of [a, b]) charOf(g, x).goalsDone.push(goal.requires!);
    expect(goal.hint).toContain(`lay ${FIRST_COURSE_BLOCKS} blocks`);
    lays(g, a, FIRST_COURSE_BLOCKS - 1);
    expect(lays(g, b, FIRST_COURSE_BLOCKS)).toBe(FIRST_COURSE_BLOCKS);
    expect([as(g, a, () => goal.check(g)), as(g, b, () => goal.check(g))]).toEqual([false, true]);
    for (const x of [a, b]) as(g, x, () => g.checkGoals());
    expect([a, b].map((x) => charOf(g, x).goalsDone.includes(goal.id))).toEqual([false, true]);
  });

  it('a player who leaves keeps their mark on the plaque; back in the game, the next block adds to the same row and the same count', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    lays(g, a, 6);
    lays(g, b, 4);
    const doc = leave(g, b);
    lays(g, a, 2);
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', 4, doc.ref]]);
    expect(plaque(g.s, WAY, 'Wick')).toEqual([{ name: 'Wick', n: 8, you: true }, { name: 'Bryn', n: 4 }]);
    const back = rejoin(g, doc);
    expect(lays(g, back, 1)).toBe(1);
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', 5, back.ref]]);
    expect(back.mine.works).toEqual({ mine: { [WAY]: 5 } });
    expect(laidOn(g.s, WAY)).toBe(13);
    // pushed off a full plaque meanwhile: the next block brings the row back with the whole count
    g.s.works!.marks[WAY] = [];
    lays(g, back, 1);
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', 6, back.ref]]);
  });

  it('a namesake adventurer never shares a row with a player: two rows, two counts', () => {
    const g = onlyTheWay(fresh());
    const b = second(g);
    const def = WORK[WAY];
    const w = g.s.agents[0];
    w.name = charOf(g, b).name;
    lays(g, b, 4);
    stock(w, 0, { [def.block]: 20 });
    const dressed = Math.floor(10 * MASON_LAY_SHARE);
    expect(inRealm(g, () => agentLay(g, w, def.block, 10, null))).toBe(dressed);
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', dressed], ['Bryn', 4, b.ref]]);
    lays(g, b, 3);
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', 7, b.ref], ['Bryn', dressed]]);
    expect(b.mine.works).toEqual({ mine: { [WAY]: 7 } });
    expect(plaque(g.s, WAY, 'Bryn', 3, b.mine, b.ref)).toEqual([{ name: 'Bryn', n: 7, you: true }, { name: 'Bryn', n: dressed }]);
  });

  it('a finished course is told to every player in the game once, and each one\'s stats are made again', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cade');
    const def = WORK[WAY];
    ensureWorks(g.s);
    g.s.works!.laid[WAY] = courseProgress(g.s, def).need - 2;
    const before = [a, b, c].map((x) => x.rt.stats);
    const out = heard(g);
    const told = () => out.filter((l) => l.text === COURSE_SAID(def, 0));
    expect(lays(g, b, 2)).toBe(2);
    expect(coursesDone(g.s, WAY)).toBe(1);
    expect(told().map((l) => l.ref)).toEqual([a.ref, b.ref, c.ref]);
    [a, b, c].forEach((x, i) => expect(x.rt.stats).not.toBe(before[i]));
    lays(g, b, 1);
    expect(told()).toHaveLength(3);
  });

  it('an adventurer finishing a course names the player whose mark beats every adventurer\'s, in the game or away (toppedBy)', () => {
    const g = onlyTheWay(fresh());
    const a = g.actor;
    const b = second(g);
    const def = WORK[WAY];
    const dressed = Math.floor(10 * MASON_LAY_SHARE);
    const forms = (list: string[], vars: Record<string, string>) => list.map((t) => Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), t));
    // adventurer `i` lays the last blocks of course `c`: what they say
    const finishes = (i: number, c: number) => {
      const w = g.s.agents[i];
      stock(w, 0, { [def.block]: 20 });
      g.s.works!.laid[WAY] = def.courses.slice(0, c + 1).reduce((s, n) => s + n, 0) - dressed;
      const said: string[] = [];
      inRealm(g, () => agentLay(g, w, def.block, 10, (t) => said.push(t)));
      expect(coursesDone(g.s, WAY)).toBe(c + 1);
      expect(forms(WORKS_CHAT.course, { work: def.name, course: COURSE_NAMES[c] })).toContain(said[0]);
      return said.slice(1);
    };
    const topped = (name: string) => forms(WORKS_CHAT.topped, { work: def.name, player: name });

    lays(g, a, 8); // the solo player, in the game
    const first = finishes(0, 0);
    expect(toppedBy(g, WAY)).toBe(charOf(g, a).name);
    expect(first).toHaveLength(1);
    expect(topped(charOf(g, a).name)).toContain(first[0]);

    lays(g, b, 10); // another player, who then leaves
    expect(toppedBy(g, WAY)).toBe(charOf(g, b).name);
    leave(g, b);
    const away = finishes(1, 1);
    expect(toppedBy(g, WAY)).toBe('Bryn');
    expect(away).toHaveLength(1);
    expect(topped('Bryn')).toContain(away[0]);

    expect(finishes(0, 2)).toEqual([]); // that adventurer's two lays beat both players
    expect(toppedBy(g, WAY)).toBeUndefined();

    const h = onlyTheWay(fresh()); // the solo player alone, beaten by an adventurer
    lays(h, h.actor, 3);
    expect(toppedBy(h, WAY)).toBe(charOf(h, h.actor).name);
    stock(h.s.agents[0], 0, { [def.block]: 20 });
    inRealm(h, () => agentLay(h, h.s.agents[0], def.block, 10, null));
    expect(toppedBy(h, WAY)).toBeUndefined();
  });

  it('a finished work takes a second player\'s stone for their own mark: never past the work\'s total, the work itself unchanged', () => {
    const g = fresh();
    const b = second(g);
    const def = WORK[WAY];
    const total = workTotal(def);
    ensureWorks(g.s);
    g.s.works!.laid[WAY] = total;
    expect(lays(g, b, MARK_MAX + 5)).toBe(MARK_MAX);
    expect(b.mine.works).toEqual({ mine: { [WAY]: MARK_MAX } });
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', MARK_MAX, b.ref]]);
    for (let i = 0; i < Math.ceil(total / MARK_MAX); i++) lays(g, b, MARK_MAX);
    expect(b.mine.works).toEqual({ mine: { [WAY]: total } });
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', total, b.ref]]);
    expect([laidOn(g.s, WAY), coursesDone(g.s, WAY), workValue(g.s, WAY)]).toEqual([total, def.courses.length, def.values[2]]);
    expect(g.s.works!.mine).toEqual({});
  });

  it('a saved realm with players\' rows loads as it was; a row with the solo ref, a damaged ref or a bad count is repaired', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    lays(g, a, 6);
    lays(g, b, 4);
    const load = () => new Game(migrate(JSON.parse(saveJson(g.s))), SEED).s.works;
    expect(load()).toEqual(g.s.works);
    expect(load()!.marks[WAY]).toEqual([['Bryn', 4, b.ref]]);
    (g.s.works!.marks[WAY] as unknown[]).push(['X', 3, SOLO_REF], ['Y', 2, 5], ['V', 1, 'nobody'], ['Z', 'q', 'p:Z']);
    expect(load()).toEqual({ ...g.s.works, marks: { [WAY]: [['Bryn', 4, b.ref], ['X', 3], ['Y', 2], ['V', 1]] } });
  });

  it('the Yard\'s window shows each player their own share and their own mark once', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    lays(g, a, 6);
    lays(g, b, 4);
    const [forA, forB] = [a, b].map((x) => as(g, x, () => worksHtml(g)));
    expect(forA).toContain('Your share: 60%');
    expect(forB).toContain('Your share: 40%');
    for (const html of [forA, forB]) expect(html.split('Bryn 4')).toHaveLength(2);
    expect(forB).not.toContain(`${charOf(g, a).name} 6`); // (the solo ref has no row for the others to read, until S3.6 gives every character their own)
  });

  it('ensureOwnWorks: unknown works, fractions, negatives and counts past a work\'s total come out in shape; no works stays none', () => {
    const fen = WORK.wk_fen_footing;
    const w = { works: { mine: { [WAY]: 7.9, [fen.id]: workTotal(fen) + 50, wk_nothing: 5 } } } as any;
    ensureOwnWorks(w);
    expect(w.works).toEqual({ mine: { [WAY]: 7, [fen.id]: workTotal(fen) } });
    const low = { works: { mine: { [WAY]: -3, [fen.id]: 0.5 } } } as any;
    ensureOwnWorks(low);
    expect(low.works).toEqual({ mine: {} });
    const none = {} as any;
    ensureOwnWorks(none);
    expect(none).toStrictEqual({});
  });
});
