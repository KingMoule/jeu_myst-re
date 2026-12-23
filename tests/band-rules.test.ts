// Ticket B1.1 (docs/design/realm-parties.md §4): src/game/realm/bandrules.ts (§2.1, §2.5, §2.6).
import { describe, expect, it } from 'vitest';
import type { Drawn, Why } from '../src/game/realm/bandkit';
import { isActive, mayCome, nextStep, rank, weightOf, wholeFor, whyCome, type Candidate, type Ground } from '../src/game/realm/bandrules';
import type { Act } from '../src/game/realm/folkkit';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { xpForLevel } from '../src/data/skills';

const TALLY: Ground = { key: 'tally', at: [100, 100], mob: 'bandit', lv: 20 };
const BEAST: Ground = { key: 'beast:hackthorn', at: [100, 100], mob: 'hackthorn', lv: 30 };

/** At the bar of every test of §2.1's first list, and with no reason to come. */
function cand(c: Partial<Candidate> = {}, a: Partial<AgentState> = {}): Candidate {
  const agent = { x: 100, y: 100, online: true, hp: 50, gold: 500, personality: 'casual', ...a } as AgentState;
  return { a: agent, cl: 20, idle: true, near: false, left: 480, worst: 0.25, bond: 0, before: false, drawn: null, ...c };
}
const errand = (act: Act, at: [number, number] | null = null): Drawn => ({ act, at, yields: '' });
const FAR: [number, number] = [161, 100];

describe('company: band-rules', () => {
  it('what they are short of is what they gather for or bid for at the Post, and no more once they have it', () => {
    const g = new Game(newGame('Wick', 5), 5);
    const [a] = g.s.agents;
    a.personality = 'gatherer';
    a.bag = { hide: 5 };
    a.goal = undefined;
    expect(g.sim.shortOf(a, ['hide'])).toBeUndefined();
    a.goal = { kind: 'mat', label: 'a stockpile of 30 Hide', set: 0, mat: 'hide', qty: 30 };
    expect(g.sim.shortOf(a, ['weaver_silk'])).toBeUndefined();
    expect(g.sim.shortOf(a, ['weaver_silk', 'hide'])).toBe('hide');
    a.bag.hide = 30;
    expect(g.sim.shortOf(a, ['hide'])).toBeUndefined();
    // a tanner of any level wants hides; a gatherer of the same skill does not bid for them
    a.goal = undefined;
    a.bag = {};
    a.xp.leatherwork = xpForLevel(12);
    expect(g.sim.shortOf(a, ['hide'])).toBeUndefined();
    a.personality = 'crafter';
    const before = JSON.stringify(g.s);
    expect(g.sim.shortOf(a, ['hide'])).toBe('hide');
    expect(JSON.stringify(g.s)).toBe(before);
    a.bag.hide = 1000;
    expect(g.sim.shortOf(a, ['hide'])).toBeUndefined();
  });

  it('mayCome: each bar of §2.1\'s first list alone keeps them home (offline, fallen, neither idle nor near, Combat 9 away, the beast 5 over them, too little time left, worst piece at 24%, bond -1)', () => {
    expect(mayCome(cand(), TALLY, 20)).toBe(true);
    expect(mayCome(cand({ idle: false, near: true }), TALLY, 20)).toBe(true);
    expect(mayCome(cand({}, { online: false }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({}, { hp: 0 }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({ idle: false }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({ cl: 28 }), TALLY, 20)).toBe(true);
    expect(mayCome(cand({ cl: 29 }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({ cl: 12 }), TALLY, 20)).toBe(true);
    expect(mayCome(cand({ cl: 11 }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({ cl: 26 }), BEAST, 26)).toBe(true);
    expect(mayCome(cand({ cl: 25 }), BEAST, 26)).toBe(false);
    // (the tally's ground has no such bar)
    expect(mayCome(cand({ cl: 20 }), { ...TALLY, lv: 25 }, 20)).toBe(true);
    expect(mayCome(cand({ left: 479 }), TALLY, 20)).toBe(false);
    // (200 tiles off: a minute and a half more on foot; from very far a quarter of an hour is enough)
    expect(mayCome(cand({ left: 579 }, { x: 300 }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({ left: 580 }, { x: 300 }), TALLY, 20)).toBe(true);
    expect(mayCome(cand({ left: 899 }, { x: 2000 }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({ left: 900 }, { x: 2000 }), TALLY, 20)).toBe(true);
    expect(mayCome(cand({ worst: 0.24 }), TALLY, 20)).toBe(false);
    expect(mayCome(cand({ bond: -1 }), TALLY, 20)).toBe(false);
  });

  it('whyCome: each reason alone', () => {
    expect(whyCome(cand({ drawn: errand('gather', [160, 100]) }), TALLY)).toBe('way');
    expect(whyCome(cand({ drawn: errand('fight', [100, 40]) }), TALLY)).toBe('way');
    expect(whyCome(cand({ cl: 38, drawn: errand('craft') }, { personality: 'hunter' }), BEAST)).toBe('beast');
    expect(whyCome(cand({ cl: 26, drawn: errand('craft') }, { personality: 'grinder' }), BEAST)).toBe('beast');
    expect(whyCome(cand({ cl: 39, drawn: errand('craft') }, { personality: 'hunter' }), BEAST)).toBeNull();
    expect(whyCome(cand({ drawn: errand('craft') }, { personality: 'hunter' }), TALLY)).toBeNull();
    expect(whyCome(cand({ bond: 25, drawn: errand('craft') }), TALLY)).toBe('friend');
    expect(whyCome(cand({ bond: 24.9, drawn: errand('craft') }), TALLY)).toBeNull();
    expect(whyCome(cand({ before: true, drawn: errand('craft') }), TALLY)).toBe('before');
    expect(whyCome(cand({ drawn: errand('fight', FAR) }), TALLY)).toBe('fight');
    expect(whyCome(cand({ drawn: errand('gather', FAR) }), TALLY)).toBeNull();
    expect(whyCome(cand({ drawn: errand('trade') }, { gold: 59 }), TALLY)).toBe('coin');
    expect(whyCome(cand({ drawn: errand('idle') }, { gold: 59 }), TALLY)).toBe('coin');
    expect(whyCome(cand({ drawn: errand('craft') }, { gold: 59 }), TALLY)).toBeNull();
    // (an errand to a bench where they have nothing to make earns nothing)
    expect(whyCome(cand({ drawn: errand('craft'), bare: () => true }, { gold: 59 }), TALLY)).toBe('coin');
    expect(whyCome(cand({ drawn: errand('craft'), bare: () => true }, { gold: 60 }), TALLY)).toBeNull();
    expect(whyCome(cand({ drawn: errand('trade') }, { gold: 60 }), TALLY)).toBeNull();
  });

  it('whyCome: what the beast leaves that they need, then what they save for; anything else comes first', () => {
    const lacks = (mob: string) => (mob === 'bandit' ? 'ore_copper' : undefined);
    const saving = (gold: number) => ({ gold, goal: { kind: 'gear', label: 'a fine Copper Helm', set: 0, gold: 300 } }) as Partial<AgentState>;
    const home = { drawn: errand('craft') };
    expect(whyCome(cand({ ...home, lacks }), TALLY)).toBe('goods');
    expect(whyCome(cand({ ...home, lacks }), { ...TALLY, mob: 'wolf' })).toBeNull();
    expect(whyCome(cand(home, saving(299)), TALLY)).toBe('save');
    expect(whyCome(cand(home, saving(300)), TALLY)).toBeNull();
    // (a stockpile is saved up in goods: `lacks` knows)
    expect(whyCome(cand(home, { goal: { kind: 'mat', label: 'a stockpile of 30 Hide', set: 0, mat: 'hide', qty: 30 } }), TALLY)).toBeNull();
    expect(whyCome(cand({ ...home, lacks }, saving(0)), TALLY)).toBe('goods');
    expect(whyCome(cand({ drawn: errand('fight', FAR), lacks }, saving(0)), TALLY)).toBe('fight');
    expect(whyCome(cand({ drawn: errand('idle'), lacks }, saving(59)), TALLY)).toBe('coin');
  });

  it('whyCome: the first true row wins, in the order of the table', () => {
    const all = { bond: 25, before: true };
    const hunter = { personality: 'hunter' } as const;
    expect(whyCome(cand({ ...all, cl: 30, drawn: errand('fight', [100, 100]) }, hunter), BEAST)).toBe('way');
    expect(whyCome(cand({ ...all, cl: 30, drawn: errand('fight', FAR) }, hunter), BEAST)).toBe('beast');
    expect(whyCome(cand({ ...all, drawn: errand('fight', FAR) }), TALLY)).toBe('friend');
    expect(whyCome(cand({ before: true, drawn: errand('fight', FAR) }), TALLY)).toBe('before');
    expect(whyCome(cand({ drawn: errand('fight', FAR) }, { gold: 0 }), TALLY)).toBe('fight');
  });

  it('whyCome: no reason, or an errand not drawn yet: null (a friend needs none)', () => {
    expect(whyCome(cand({ drawn: errand('craft') }), TALLY)).toBeNull();
    expect(whyCome(cand({}, { gold: 0 }), TALLY)).toBeNull();
    expect(whyCome(cand({ bond: 25 }), TALLY)).toBe('friend');
  });

  it('rank: the table first whatever the distance, then the nearest', () => {
    const table: Why[] = ['way', 'beast', 'friend', 'before', 'fight', 'coin', 'goods', 'save'];
    for (let i = 1; i < table.length; i++) expect(rank(table[i - 1], 5000)).toBeLessThan(rank(table[i], 0));
    expect(rank('fight', 3)).toBeLessThan(rank('fight', 4));
  });

  it('isActive: 14 tiles, alive, and a blow at it or one of the last 10 s', () => {
    expect(isActive(false, 100, 90, 14, 1)).toBe(true);
    expect(isActive(false, 100, 90, 14.1, 1)).toBe(false);
    expect(isActive(false, 100, 89.9, 14, 1)).toBe(false);
    expect(isActive(true, 100, 50, 14, 1)).toBe(true);
    expect(isActive(true, 100, 100, 14.1, 1)).toBe(false);
    expect(isActive(true, 100, 100, 0, 0)).toBe(false);
  });

  it('weightOf: who struck it alike; else the whole of their own part, and some of the others\'', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => +weightOf(n).toFixed(3))).toEqual([1, 1, 0.65, 0.533, 0.475, 0.44]);
    expect(weightOf(2, 1)).toBe(1);
    expect(weightOf(2, 0)).toBeCloseTo(0.3, 9);
    expect(weightOf(3, 0)).toBeCloseTo(0.3, 9);
    // (however the blows fall, a beast pays the same in all)
    for (const [a, sum] of [[[0.9, 0.1], 1.3], [[0, 1], 1.3], [[0.2, 0.5, 0.3], 1.6], [[1, 0, 0], 1.6]] as const)
      expect(a.reduce<number>((n, part) => n + weightOf(a.length, part), 0)).toBeCloseTo(sum, 9);
  });

  it('wholeFor: a named beast at 5 levels over, not at 6; a rolled elite never', () => {
    expect(wholeFor({ regional: true, level: 30 }, 25)).toBe(true);
    expect(wholeFor({ regional: true, level: 30 }, 24)).toBe(false);
    expect(wholeFor({ regional: false, level: 30 }, 30)).toBe(false);
    // (one blow is not a fight: under a tenth of the company's blows goes by the weight)
    expect(wholeFor({ regional: true, level: 30 }, 28, 0.04)).toBe(false);
    expect(wholeFor({ regional: true, level: 30 }, 28, 0.1)).toBe(true);
  });

  it('nextStep: at 0, 8, 24.9, 25, 60', () => {
    expect(nextStep(0)).toEqual({ name: 'warm', more: 1 });
    expect(nextStep(8)).toEqual({ name: 'friend', more: 3 });
    expect(nextStep(24.9)).toEqual({ name: 'friend', more: 1 });
    expect(nextStep(25)).toEqual({ name: 'devoted', more: 5 });
    expect(nextStep(60)).toBeNull();
  });
});
