// The wardens' tally (docs/design/town/people.md §8, ticket B2-1). Staged as tests/townops.test.ts does (`peopled`, noon, by
// the wardens), the hunts set by hand: setTownWire(g, { ...townWire(g), hunts: HUNTS }) with
// HUNTS = { boar: [['Vale', 458, 1001, 2, 24, 70]], toad: [['Levels', 416, 1136, 1, 24, 176]], wolf: [['Vale', 676, 747, 6, 31, 293]],
//   husk: [['Levels', 408, 1141, 9, 32, 185]], golem: [['Reach', 835, 921, 31, 54, 317]], imp: [['Reach', 893, 749, 27, 53, 443]], raider: [['Reach', 825, 938, 36, 57, 303]] }.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { repOf } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import { exportSave, importSave, newGame } from '../src/game/save';
import { mobsName, talliesLeft, tallyKill, tallyOffer, tallyPay, tallyTake, tallyView } from '../src/game/tally';
import { setTownWire, townWire, type HuntRow } from '../src/game/townkit';
import { peopled } from './r2live-kit';

const HUNTS: Record<string, HuntRow[]> = {
  boar: [['Vale', 458, 1001, 2, 24, 70]],
  toad: [['Levels', 416, 1136, 1, 24, 176]],
  wolf: [['Vale', 676, 747, 6, 31, 293]],
  husk: [['Levels', 408, 1141, 9, 32, 185]],
  golem: [['Reach', 835, 921, 31, 54, 317]],
  imp: [['Reach', 893, 749, 27, 53, 443]],
  raider: [['Reach', 825, 938, 36, 57, 303]],
};
/** The start of realm day 100. */
const START = 100 * RUIN_DAY;

const level = (g: Game, n: number): void => void (g.p.xp.combat = xpForLevel(n));
const tell = (g: Game): void => setTownWire(g, { ...townWire(g), hunts: HUNTS });

/** The capital, day 100, level 20, the hunts told. */
function town(lv = 20) {
  const g = peopled(3);
  g.monsters.length = 0;
  g.s.time = START;
  level(g, lv);
  tell(g);
  const toasts: string[] = [];
  g.on('toast', (t: string) => void toasts.push(t));
  const run = () => g.p.town!.tally!.run!;
  const beast = (id: string, lvl = 20) => g.spawnLoose(MONSTER[id], lvl, g.p.x, g.p.y);
  /** `n` counted kills of the running kind. */
  const hunt = (n: number) => {
    const m = beast(run().mob, run().lv);
    for (let i = 0; i < n; i++) tallyKill(g, m);
  };
  const paid = () => g.s.ledger.goldIn.tally ?? 0;
  const later = (days: number) => void (g.s.time += days * RUIN_DAY);
  return { g, toasts, run, beast, hunt, paid, later };
}

/** The kinds offered over 40 days, and over 40 names. */
function offered(g: Game) {
  const byDay = new Set<string>();
  const byName = new Set<string>();
  const name = g.p.name;
  for (let i = 0; i < 40; i++) byDay.add(tallyOffer(g, START + i * RUIN_DAY)!.mob);
  for (let i = 0; i < 40; i++) {
    g.p.name = `Probe${i}`;
    byName.add(tallyOffer(g, START)!.mob);
  }
  g.p.name = name;
  return { byDay: [...byDay].sort(), byName: [...byName].sort() };
}

describe('what is offered', () => {
  it('level 20: one of boar, toad, husk, wolf (the four nearest), the same on two Games with the same name, day and count; another day or another name gives each of the four at least once in 40 tries', () => {
    const a = town().g;
    const b = town().g;
    expect(tallyOffer(a, START)).toEqual(tallyOffer(b, START));
    expect(tallyOffer(a, START)).toEqual(tallyOffer(b, START + RUIN_DAY - 1));
    const four = ['boar', 'husk', 'toad', 'wolf'];
    expect(four).toContain(tallyOffer(a, START)!.mob);
    expect(tallyOffer(a, START)!.lv).toBe(20);
    expect(offered(a)).toEqual({ byDay: four, byName: four });
    const shown = tallyView(a, START)!;
    expect(shown).toMatchObject({ ...tallyOffer(a, START), gold: 80, n: -1, left: 1 });
    expect(shown.at).toBe(HUNTS[shown.mob!][0]);
  });

  it('level 25: husk or wolf (no boar, no toad); level 28: husk, wolf or imp; level 60: of level 53, golem, imp or raider, for 212 g', () => {
    for (const [lv, kinds] of [[25, ['husk', 'wolf']], [28, ['husk', 'imp', 'wolf']], [60, ['golem', 'imp', 'raider']]] as const) {
      const { g } = town(lv);
      expect(offered(g), String(lv)).toEqual({ byDay: kinds, byName: kinds });
    }
    const { g } = town(60);
    expect(tallyView(g, START)).toMatchObject({ lv: 53, gold: 212 });
  });

  it('no hunts told: tallyView is { mob: null, lv: 0, gold: 0, n: -1, left: 1 }; the solo game: null', () => {
    const g = peopled(3);
    expect(tallyView(g, g.now)).toEqual({ mob: null, lv: 0, gold: 0, n: -1, left: 1 });
    expect(tallyTake(g)).toBe('none');
    expect(g.p.town?.tally).toBeUndefined();
    const solo = new Game(newGame('Wick', 3), 3);
    expect(tallyView(solo, solo.now)).toBeNull();
    expect([tallyTake(solo), tallyPay(solo)]).toEqual(['none', 'none']);
  });

  it('mobsName: "Hedge Bandits", "Grey Wolves", "Thornback Boars"', () => {
    expect(['bandit', 'wolf', 'boar'].map(mobsName)).toEqual(['Hedge Bandits', 'Grey Wolves', 'Thornback Boars']);
  });
});

describe('taken, counted, paid (level 20)', () => {
  it('never asked: left 1. Taken: { day, left: 0, run: { mob, lv: 20, n: 0 } }; a second take: "blocked"; after it is paid the same day: "none"', () => {
    const { g, hunt, run } = town();
    expect(talliesLeft(g, g.now)).toBe(1);
    const { mob } = tallyOffer(g, g.now)!;
    expect(tallyTake(g)).toBe('ok');
    expect(g.p.town!.tally).toEqual({ day: realmDay(g.now), left: 0, run: { mob, lv: 20, n: 0 } });
    expect(tallyTake(g)).toBe('blocked');
    expect(tallyView(g, g.now)).toMatchObject({ mob, lv: 20, gold: 80, n: 0, left: 0 });
    expect(run().mob).toBe(mob);
    hunt(12);
    expect(tallyPay(g)).toBe('ok');
    expect(tallyTake(g)).toBe('none');
    expect(tallyView(g, g.now)).toEqual({ mob: null, lv: 0, gold: 0, n: -1, left: 0 });
  });

  it('of its kind, level 15 counts and level 14 does not; another kind does not; the thirteenth leaves n at 12; the toast comes once, at the twelfth', () => {
    const { g, toasts, run, beast, hunt } = town();
    tallyTake(g);
    const { mob } = run();
    tallyKill(g, beast(mob, 14));
    tallyKill(g, beast(mob === 'boar' ? 'toad' : 'boar', 20));
    expect(run().n).toBe(0);
    tallyKill(g, beast(mob, 15));
    expect(run().n).toBe(1);
    hunt(10);
    expect(toasts).toEqual([]);
    hunt(1);
    expect(toasts).toEqual(['Twelve. The wardens will want to hear it.']);
    hunt(1);
    expect(run().n).toBe(12);
    expect(toasts).toHaveLength(1);
  });

  it('in a real fight (g.killMonster with a spawned boar) the kill counts once; two players who share one kill each count one', () => {
    const { g } = town();
    const tally = () => ({ day: realmDay(g.now), left: 0, run: { mob: 'boar', lv: 20, n: 0 } });
    g.p.town = { tally: tally() };
    const fight = (contrib: [string, number][]) => {
      const m = g.spawnLoose(MONSTER.boar, 20, g.p.x, g.p.y);
      for (const [ref, share] of contrib) m.contrib.set(ref, m.maxHp * share);
      g.killMonster(m, g.actor.ref);
    };
    fight([[g.actor.ref, 1]]);
    expect(g.p.town.tally!.run!.n).toBe(1);

    const ch = newGame('Bryn', 7).player;
    [ch.x, ch.y] = [g.p.x, g.p.y];
    ch.town = { tally: tally() };
    const b = g.addActor('bryn', 'p:Bryn', ch);
    fight([[g.actor.ref, 0.5], [b.ref, 0.5]]);
    expect(g.p.town.tally!.run!.n).toBe(2);
    expect(ch.town.tally!.run!.n).toBe(1);
  });

  it('paid at 12: 80 gold, ledger goldIn.tally 80, the wardens +10 standing, run gone; at 11: "missing", nothing changes; twice: "none"', () => {
    const { g, hunt, paid } = town();
    tallyTake(g);
    hunt(11);
    const held = () => JSON.stringify([g.p.gold, g.p.town, g.s.ledger, repOf(g.s, 'wardens')]);
    const before = held();
    expect(tallyPay(g)).toBe('missing');
    expect(held()).toBe(before);
    hunt(1);
    const gold = g.p.gold;
    const rep = repOf(g.s, 'wardens');
    expect(tallyPay(g)).toBe('ok');
    expect([g.p.gold - gold, paid(), repOf(g.s, 'wardens') - rep]).toEqual([80, 80, 10]);
    expect(g.p.town!.tally).toEqual({ day: realmDay(g.now), left: 0 });
    expect(tallyPay(g)).toBe('none');
    expect([g.p.gold - gold, paid()]).toEqual([80, 80]);
  });

  it('taken at level 20 and paid at level 30: still 80 g, and level 15 beasts still count', () => {
    const { g, run, beast, paid } = town();
    tallyTake(g);
    level(g, 30);
    const m = beast(run().mob, 15);
    for (let i = 0; i < 12; i++) tallyKill(g, m);
    expect(run().n).toBe(12);
    expect(tallyView(g, g.now)).toMatchObject({ lv: 20, gold: 80 });
    expect(tallyPay(g)).toBe('ok');
    expect(paid()).toBe(80);
  });
});

describe('days', () => {
  it('ten days away: left 2; ten days away with one running: left 1 and the run as it was, 7 of 12', () => {
    const k = town();
    k.g.p.town = { tally: { day: realmDay(START), left: 0 } };
    k.later(10);
    expect(talliesLeft(k.g, k.g.now)).toBe(2);
    expect(k.g.p.town.tally).toEqual({ day: realmDay(START), left: 0 });

    const r = town();
    tallyTake(r.g);
    r.hunt(7);
    const was = { ...r.run() };
    r.later(10);
    expect(talliesLeft(r.g, r.g.now)).toBe(1);
    expect(tallyView(r.g, r.g.now)).toMatchObject({ n: 7, left: 1, mob: was.mob });
    expect(r.run()).toEqual(was);
  });

  it('thirty days at one tally a day, level 20: goldIn.tally is 2400 at most, whatever the order of taking and paying', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { g, hunt, paid } = town();
      const r = new RNG(seed);
      for (let day = 0; day < 30; day++) {
        for (let i = 0; i < 12; i++) {
          // (a clock put back a few days, and forward again, chalks nothing twice)
          g.s.time = START + (day - (r.chance(0.2) ? r.int(1, 5) : 0)) * RUIN_DAY;
          if (r.chance(0.5)) tallyTake(g);
          if (g.p.town?.tally?.run) hunt(r.int(0, 12));
          if (r.chance(0.5)) tallyPay(g);
        }
        expect(paid()).toBeLessThanOrEqual(80 * (day + 1));
      }
      expect(paid(), String(seed)).toBeGreaterThan(80 * 20);
    }
    // one a day, taken and paid: all thirty
    const { g, hunt, paid, later } = town();
    for (let day = 0; day < 30; day++, later(1)) {
      expect(tallyTake(g)).toBe('ok');
      hunt(12);
      expect(tallyPay(g)).toBe('ok');
      expect(tallyTake(g)).toBe('none');
    }
    expect(paid()).toBe(2400);
  });

  it('take and pay across the turn of a day: no tally lost, none paid twice', () => {
    const { g, hunt, paid } = town();
    g.s.time = START + RUIN_DAY - 1;
    expect(tallyTake(g)).toBe('ok');
    hunt(12);
    g.s.time = START + RUIN_DAY;
    expect(tallyPay(g)).toBe('ok');
    expect(tallyPay(g)).toBe('none');
    expect([paid(), talliesLeft(g, g.now)]).toEqual([80, 1]);
    expect(tallyTake(g)).toBe('ok');
    hunt(12);
    expect(tallyPay(g)).toBe('ok');
    expect(tallyTake(g)).toBe('none');
    expect(paid()).toBe(160);
    // a clock put back over midnight: that day was chalked already
    g.s.time = START + RUIN_DAY - 1;
    expect(tallyTake(g)).toBe('none');
    g.s.time = START + RUIN_DAY;
    expect(tallyTake(g)).toBe('none');
  });

  it('exportSave, importSave: the run and the count come back', () => {
    const { g, hunt } = town();
    tallyTake(g);
    hunt(7);
    const back = importSave(exportSave(g.s));
    expect(back.player.town!.tally).toEqual(g.p.town!.tally);
    g.p.town = back.player.town;
    expect(tallyView(g, g.now)).toMatchObject({ n: 7, left: 0 });
    expect(tallyTake(g)).toBe('blocked');
    hunt(5);
    expect(tallyPay(g)).toBe('ok');
  });

  it('a damaged or hostile record never throws nor pays', () => {
    const run = { mob: 'boar', lv: 20, n: 12 };
    const bad: unknown[] = [
      null, 5, 'x', [],
      { day: NaN, left: 2, run },
      { left: 2, run },
      { day: 100, left: NaN, run: { ...run, mob: 'constructor' } },
      { day: 100, left: -3, run: { ...run, lv: 1e9 } },
      { day: 100, left: 0, run: { ...run, lv: NaN } },
      { day: 100, left: 0, run: { ...run, n: '12' } },
      { day: 100, left: 0, run: 'boar' },
      { day: 1e12, left: 'many' },
    ];
    for (const t of bad) {
      const { g, beast, paid } = town();
      g.p.town = { tally: t } as never;
      const gold = g.p.gold;
      tallyKill(g, beast('boar'));
      expect(tallyPay(g), JSON.stringify(t)).toBe('none');
      expect(talliesLeft(g, g.now), JSON.stringify(t)).toBe(0);
      expect(tallyView(g, g.now)!.mob).toBeNull();
      expect(tallyTake(g)).toBe('none');
      expect([g.p.gold, paid()]).toEqual([gold, 0]);
    }
    // more waiting than are ever kept
    const { g } = town();
    g.p.town = { tally: { day: realmDay(START), left: 1e6 } };
    expect(talliesLeft(g, g.now)).toBe(2);
  });
});
