// Ticket B2 (docs/design/realm-parties.md §4): src/game/realm/band.ts, with FakeBodies: the bodies are a map of places, moved
// by hand, and only the company's own clock runs. The same on real bodies: band-evening.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { BAND_LINES } from '../src/data/bandlines';
import { MONSTER } from '../src/data/monsters';
import { levelForXp, xpForLevel } from '../src/data/skills';
import type { Actor } from '../src/game/actor';
import { BOND, affinity } from '../src/game/bonds';
import type { Monster } from '../src/game/game';
import { Band, type How } from '../src/game/realm/band';
import type { Key, Order } from '../src/game/realm/bandkit';
import type { Trail } from '../src/game/realm/bandtrail';
import { prepareTown } from '../src/game/realm/townview';
import { spawnRealm2 } from '../src/game/regionals';
import { newGame } from '../src/game/save';
import { killPayees } from '../src/game/shares';
import type { AgentState } from '../src/game/state';
import { TALLY_KILLS, setTownWire, townWire } from '../src/game/townkit';
import { FakeBodies } from './band-kit';
import { peopled, plain } from './r2live-kit';

const LV = 20;
const STEP = 0.25;
/** What a company holds, for the tests of what it lets go. */
type Own = { outs: Map<string, { trail: Trail; kills: number }>; mates: Map<string, unknown>; guests: Map<string, unknown>; ends: Map<string, unknown>; named: Map<string, unknown> };
const own = (b: Band) => b as unknown as Own;

beforeEach(() => {
  // (the Sim's and the guilds' rolls are begun on the clock)
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
  const r = new RNG(5);
  vi.spyOn(Math, 'random').mockImplementation(() => r.next());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** `n` adventurers of the player's level beside them in the town, whole, with no reason to come; a tally runs; Hackthorn is up. */
function stage(n = 6) {
  const g = peopled(n, { shared: true });
  prepareTown(g);
  const bodies = new FakeBodies();
  const band = (g.sim.band = new Band(g, bodies));
  const [px, py] = [g.p.x, g.p.y];
  const all = g.s.agents.slice(0, n);
  // (whoever came in their six quiet hours is nobody here)
  for (const a of g.s.agents.slice(n)) g.sim.setOnline(a, false);
  all.forEach((a, i) => {
    g.sim.setOnline(a, true);
    g.sim.schedule(a, 1e9);
    plain(a);
    a.gold = 5000;
    a.bonds = {};
    a.deeds = [];
    // (what they save or lay up for is a reason too, and which good that is moves with the list of goods)
    a.goal = undefined;
    a.personality = 'casual';
    a.xp.combat = xpForLevel(LV);
    a.hp = g.sim.runtimeOf(a).stats.maxHp;
    [a.x, a.y] = [px + 3 + i / 4, py];
  });
  g.monsters = [];
  g.checkGoals = () => {};
  g.p.xp.combat = xpForLevel(LV);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  const hunts = townWire(g).hunts!;
  const serves = (r: readonly unknown[]) => (r[3] as number) <= LV && LV <= (r[4] as number);
  const mob = Object.keys(hunts).sort().find((id) => hunts[id].some(serves))!;
  const row = hunts[mob].find(serves)!;
  const ground: [number, number] = [row[1], row[2]];
  setTownWire(g, { ...townWire(g), beasts: [['hackthorn', 1]], haunts: { hackthorn: [px + 200, py, LV, 220] } });
  g.p.town = { tally: { day: 0, left: 0, run: { mob, lv: LV, n: 0 } } };
  const at = { card: true };
  vi.spyOn(g, 'nearSeat').mockImplementation(() => at.card);
  const said: string[] = [];
  vi.spyOn(g.sim, 'queueLine').mockImplementation((from, text) => void said.push(`${from}: ${text}`));
  const errors: unknown[] = [];
  g.sim.onFolkError = (_where, e) => errors.push(e);
  /** They were going that way. */
  const willing = (...who: AgentState[]) => who.forEach((a) => bodies.errands.set(a.id, { act: 'fight', at: ground, yields: '' }));
  const run = (seconds: number, each: () => void = () => {}) => {
    for (let i = 0; i < seconds / STEP; i++) {
      g.s.time += STEP;
      each();
      band.tick(STEP);
    }
  };
  const num = (a: AgentState) => Number(a.id.slice(1));
  const names = (key: Key = 'tally') => band.view('player').offers.filter((o) => o.key === key).map((o) => `a${o.n}`);
  /** Out with these, for that: asked, and beside the player. */
  const out = (key: Key, ...who: AgentState[]) => {
    // (nobody else has a reason, now or after)
    bodies.errands.clear();
    for (const a of who) {
      bodies.errands.set(a.id, { act: 'fight', at: key === 'tally' ? ground : [px + 200, py], yields: '' });
      run(6);
      expect(names(key)).toContain(a.id);
      expect(band.ask(key, num(a))).toBe('ok');
      band.order(a);
      bodies.errands.clear();
    }
  };
  return { g, band, bodies, all, mob, at, said, errors, willing, run, num, names, out, px, py };
}
type Stage = ReturnType<typeof stage>;
/** Another player beside the first, with the same tally. */
function join(s: Stage, n: number): Actor {
  const ch = newGame(`P${n}`, 9).player;
  Object.assign(ch, { x: s.px, y: s.py, town: { tally: { day: 0, left: 0, run: { mob: s.mob, lv: LV, n: 0 } } } });
  ch.xp.combat = xpForLevel(LV);
  return s.g.addActor(`x${n}`, `p:${n}`, ch);
}
/** A beast beside the player, after nobody. */
const beast = (s: Stage, id = s.mob): Monster => {
  const m = id === 'hackthorn' ? spawnRealm2(s.g, id, s.px + 2, s.py, LV) : s.g.spawnLoose({ ...MONSTER[id], behavior: undefined }, LV, s.px + 2, s.py);
  m.target = null;
  return m;
};
/** Outings and mates held. */
const held = (b: Band) => [own(b).outs.size, own(b).mates.size];

describe('company: who would come', () => {
  it('two names at most for each thing, with a true reason; nobody without one; six errands drawn a look; kept where they are 35 s', () => {
    const s = stage(14);
    const drawn = () => new Set(s.bodies.log.filter(([w]) => w === 'drawn').map(([, id]) => id)).size;
    s.run(1);
    expect([drawn(), s.names()]).toEqual([6, []]);
    // (the rest at the next looks)
    s.run(11);
    expect(drawn()).toBe(14);

    s.willing(s.all[3], s.all[5], s.all[9]);
    s.run(5);
    expect(s.names()).toEqual([s.all[3].id, s.all[5].id]);
    expect(s.band.view('player').offers[0]).toEqual({ key: 'tally', n: s.num(s.all[3]), name: s.all[3].name, lv: LV, pers: 'casual', why: 'way' });
    expect(s.bodies.stays.get(s.all[3].id)! - s.g.now).toBeGreaterThan(28);
    expect(s.bodies.stays.has(s.all[9].id)).toBe(false);
    // somebody nearer changes nothing while the names are good
    s.willing(s.all[0]);
    s.run(20);
    expect(s.names()).toEqual([s.all[3].id, s.all[5].id]);
    s.run(18);
    expect(s.names()).toEqual([s.all[0].id, s.all[3].id]);
    // away from the card nothing is told
    s.at.card = false;
    s.run(1);
    expect(s.band.view('player')).toEqual({ run: null, offers: [], end: null });
  });

  it('one who stands at the card all day keeps nobody from theirs; two players are not named the same person', () => {
    const s = stage(3);
    s.willing(...s.all);
    s.run(60);
    expect(s.names()).toHaveLength(2);
    let least = 2;
    s.run(150, () => (least = Math.min(least, s.names().length)));
    expect(least).toBeLessThan(2);

    const q = stage(4);
    join(q, 2);
    q.willing(...q.all);
    q.run(6);
    const both = ['player', 'p:2'].map((ref) => q.band.view(ref).offers.filter((o) => o.key === 'tally').map((o) => o.n));
    expect(both.map((x) => x.length)).toEqual([2, 2]);
    expect(new Set(both.flat()).size).toBe(4);
  });

  it('asking: a no is only ever that they have left; nonsense is nothing; once in 3 s; a second only for the same outing, before it is done', () => {
    const s = stage();
    const [a, b, c] = s.all;
    s.willing(a, b);
    s.bodies.errands.set(c.id, { act: 'fight', at: [s.px + 200, s.py], yields: '' });
    s.run(1);
    for (const key of ['', 'x', 'beast:', 'beast:nobody', '__proto__']) expect(s.band.ask(key, 1), key).toBe('none');
    s.g.sim.setOnline(a, false);
    expect(s.band.ask('tally', s.num(a))).toBe('gone');
    expect(s.band.ask('tally', s.num(b))).toBe('blocked');
    s.run(3);
    expect(s.band.ask('tally', s.num(b))).toBe('ok');
    expect(s.said).toHaveLength(1);
    expect(s.bodies.log.filter(([w]) => w === 'join')).toEqual([['join', b.id]]);
    s.run(6);
    // the other thing's names are off the page, and refused
    expect(s.names('beast:hackthorn')).toEqual([]);
    expect(s.band.ask('beast:hackthorn', s.num(c))).toBe('blocked');
    s.run(3);
    expect(s.band.ask('tally', 999)).toBe('gone');
    s.g.p.town!.tally!.run!.n = TALLY_KILLS;
    s.willing(c);
    s.run(6);
    expect([s.names(), s.band.ask('tally', s.num(c))]).toEqual([[], 'blocked']);
  });

  it('the limits: two with one player, one when ten are out, twelve in the realm', () => {
    const s = stage(16);
    s.willing(...s.all);
    const ps = [s.g.actor, ...[2, 3, 4, 5, 6, 7, 8].map((n) => join(s, n))];
    const take = (p: Actor) => {
      s.run(6);
      const n = s.band.view(p.ref).offers.find((o) => o.key === 'tally')?.n ?? 0;
      return s.g.withActor(p, () => s.band.ask('tally', n));
    };
    for (const p of ps.slice(0, 5)) expect([take(p), take(p), take(p)], p.ref).toEqual(['ok', 'ok', 'full']);
    expect(held(s.band)).toEqual([5, 10]);
    expect([take(ps[5]), take(ps[5])]).toEqual(['ok', 'full']);
    expect([take(ps[6]), take(ps[7])]).toEqual(['ok', 'full']);
    expect(held(s.band)).toEqual([7, 12]);
  }, 60_000);
});

describe('company: how an outing ends', () => {
  const ended = (s: Stage) => s.band.count.ended as Partial<Record<How, number>>;
  /** Whoever is let go is their own again by then. */
  const watch = (s: Stage) => {
    const free = s.bodies.free.bind(s.bodies);
    s.bodies.free = (a) => (expect(s.band.has(a)).toBe(false), free(a));
  };
  const freed = (s: Stage) => s.bodies.log.filter(([w]) => w === 'free').map(([, id]) => id);
  /** A player who is never still; their mates are asked for as the bodies do. */
  const pace = (s: Stage) => () => {
    s.g.p.x = s.px + (Math.floor(s.g.now) % 2) / 2;
    for (const a of s.all) if (s.band.has(a)) s.band.order(a);
  };

  it('Part ways: they go at once, the card is told until it is seen; nothing to part from: none', () => {
    const s = stage();
    watch(s);
    expect(s.band.part()).toBe('none');
    s.out('tally', s.all[0], s.all[1]);
    s.run(20, pace(s));
    expect(s.band.part()).toBe('ok');
    expect([held(s.band), freed(s), ended(s)]).toEqual([[0, 0], [s.all[0].id, s.all[1].id], { parted: 1 }]);
    const { run, end } = s.band.view('player');
    expect(run).toBeNull();
    // (too short to be remembered: nothing is promised, nothing written)
    expect(end!.mates.map((m) => [m.name, m.kept, m.fell])).toEqual([[s.all[0].name, 0, 0], [s.all[1].name, 0, 0]]);
    expect(s.g.p.company ?? []).toEqual([]);
    expect(s.band.seen(end!.id + 1)).toBe('none');
    expect(s.band.seen(end!.id)).toBe('ok');
    expect(s.band.view('player').end).toBeNull();
    expect(s.band.part()).toBe('none');

    // one nobody closes is told ten minutes
    s.out('tally', s.all[2]);
    s.run(5, pace(s));
    s.band.part();
    s.run(595);
    expect(s.band.view('player').end).not.toBeNull();
    s.run(16);
    expect([s.band.view('player').end, own(s.band).ends.size]).toEqual([null, 0]);
    // nobody ever got there: no card
    [s.all[3].x, s.all[3].y] = [s.px + 30, s.py];
    s.out('tally', s.all[3]);
    s.band.part();
    expect(s.band.view('player').end).toBeNull();
  });

  it('seen off by whoever stands by; back from it, the mate has something to tell: only when beasts fell (chatter.ts)', () => {
    const s = stage();
    const saw = vi.spyOn(s.g.sim.chatter, 'saw').mockImplementation(() => {});
    const ids = () => saw.mock.calls.map(([id]) => id);
    const [a, b] = s.all;
    s.out('tally', a);
    expect(saw.mock.calls.at(-1)!.slice(0, 4)).toMatchObject(['company.gone', expect.anything(), undefined, { who: a.name, p: s.g.p.name }]);
    expect(saw.mock.calls.at(-1)![1]).not.toBe(a);
    s.run(20, pace(s));
    s.band.part();
    expect(ids()).toEqual(['company.gone']);
    s.out('tally', b);
    s.run(20, pace(s));
    own(s.band).outs.get('player')!.kills = 3;
    s.band.part();
    expect(saw.mock.calls.at(-1)!.slice(0, 4)).toMatchObject(['company.back', b, undefined, { p: s.g.p.name }]);
  });

  it('twelve: said once, two minutes more, then they part and remember; the next day it is told, once a visit', () => {
    const s = stage();
    watch(s);
    const [a] = s.all;
    s.out('tally', a);
    s.run(200, pace(s));
    s.g.p.town!.tally!.run!.n = TALLY_KILLS;
    s.run(2, pace(s));
    expect(s.band.view('player').run!.done).toBe(1);
    const lines = s.said.length;
    s.run(110, pace(s));
    expect([held(s.band), s.said.length]).toEqual([[1, 1], lines]);
    s.run(10, pace(s));
    expect([held(s.band), ended(s), freed(s)]).toEqual([[0, 0], { done: 1 }, [a.id]]);
    expect(affinity(a, 'player')).toBe(BOND.partyPlayer);
    expect(s.g.p.company!.map((r) => [r[0], r[2], r[3], r[5]])).toEqual([[s.num(a), 'tally', s.mob, 0]]);
    expect(s.band.view('player').end!.mates[0]).toMatchObject({ name: a.name, bond: 'Warm', next: 'friend', more: 3, kept: 1 });
    // they leave the town, and come back the day after
    s.at.card = false;
    s.g.p.x = s.px + 400;
    s.g.s.time += 86_400;
    s.run(2);
    s.g.p.x = s.px;
    s.g.sim.grid.move(a);
    s.said.length = 0;
    s.run(4);
    expect(s.said).toEqual([]);
    s.run(5);
    expect(s.said).toHaveLength(1);
    expect(s.said[0]).toContain(a.name);
    s.run(60);
    expect(s.said).toHaveLength(1);
  });

  it('cut short after three minutes: it is remembered, and nothing says it was done, then or ever', () => {
    const s = stage();
    const [a] = s.all;
    s.out('beast:hackthorn', a);
    s.run(186, pace(s));
    s.band.part();
    expect(s.g.p.company!.map((r) => [r[2], r[5]])).toEqual([['beast', 1]]);
    expect([a.deeds, affinity(a, 'player')]).toEqual([[], BOND.partyPlayer]);
    expect(s.band.view('player').end!.mates[0].kept).toBe(1);
  });

  it('left standing: gathering and crafting are not still; 20 s and they sit, five minutes and they leave', () => {
    const s = stage();
    watch(s);
    const [a] = s.all;
    s.out('tally', a);
    const { rt } = s.g.actor;
    const order = () => void s.band.order(a);
    const doing = () => s.band.view('player').run?.mates[0].doing;
    for (const type of ['gather', 'craft'] as const) {
      rt.action = { type } as unknown as typeof rt.action;
      s.run(330, order);
      expect(doing(), type).toBe('with');
    }
    // (an open card is standing)
    rt.action = { type: 'resident', seat: 'gate_wardens', key: 'x', met: true } as unknown as typeof rt.action;
    s.run(17, order);
    expect(doing()).toBe('with');
    s.run(5, order);
    expect([doing(), s.band.order(a)]).toEqual(['sitting', { do: 'sit' }]);
    s.run(270, order);
    expect(held(s.band)).toEqual([1, 1]);
    s.run(12, order);
    expect([held(s.band), ended(s), freed(s)]).toEqual([[0, 0], { bored: 1 }, [a.id]]);
  });

  it('too far apart: they wait, say so after three minutes, part after four; back in time, all goes on', () => {
    const s = stage();
    watch(s);
    const [a] = s.all;
    const order = () => void s.band.order(a);
    s.out('tally', a);
    s.run(3, order);
    s.g.p.x = s.px + 90;
    s.run(170, order);
    expect([s.band.order(a), s.band.view('player').run!.mates[0]]).toMatchObject([{ do: 'stand' }, { doing: 'waiting' }]);
    const lines = s.said.length;
    s.run(15, order);
    expect(s.said).toHaveLength(lines + 1);
    s.g.p.x = s.px;
    s.run(3, order);
    s.g.p.x = s.px + 90;
    s.run(235, order);
    expect(held(s.band)).toEqual([1, 1]);
    s.run(8, order);
    expect([held(s.band), ended(s), freed(s)]).toEqual([[0, 0], { alone: 1 }, [a.id]]);
  });

  it('45 minutes; a named beast nobody strikes for fifteen; one that others fell', () => {
    const s = stage();
    s.out('tally', s.all[0]);
    s.run(2680, pace(s));
    expect(held(s.band)).toEqual([1, 1]);
    s.run(25, pace(s));
    s.out('beast:hackthorn', s.all[1]);
    s.run(890, pace(s));
    expect(held(s.band)).toEqual([1, 1]);
    s.run(15, pace(s));
    expect(ended(s)).toEqual({ long: 1, idle: 1 });

    // (those two would come again: nobody remembers it)
    s.g.p.company = [];
    for (const x of s.all) x.bonds = {};
    s.run(40);
    s.out('beast:hackthorn', s.all[2]);
    s.run(185, pace(s));
    s.g.killMonster(beast(s, 'hackthorn'), 'a999');
    s.run(1, pace(s));
    expect(s.band.view('player').run!.done).toBe(1);
    s.run(121, pace(s));
    expect(ended(s)).toEqual({ long: 1, idle: 1, done: 1 });
    expect(s.all[2].deeds).toEqual([]);
    expect(s.g.p.company!.map((r) => r[5])).toEqual([1]);
  }, 60_000);

  it('one falls, the other logs off: it goes on, then ends; the card has both; who fell is not named again', () => {
    const s = stage();
    watch(s);
    const [a, b] = s.all;
    s.out('tally', a, b);
    s.run(4, pace(s));
    s.band.fell(a.id);
    s.willing(a);
    expect([s.band.has(a), s.band.has(b)]).toEqual([false, true]);
    s.run(6, pace(s));
    expect(s.names()).toEqual([]);
    s.g.sim.setOnline(b, false);
    expect(s.band.has(b)).toBe(false);
    s.run(1.5);
    expect([held(s.band), ended(s)]).toEqual([[0, 0], { alone: 1 }]);
    // (the one woke at home already, the other is gone: neither sets off from here)
    expect(freed(s)).toEqual([]);
    expect(s.band.view('player').end!.mates.map((m) => [m.name, m.fell])).toEqual([[a.name, 1], [b.name, 0]]);
  });

  it('the player falls: they wait there, and go on when the player is back; the player leaves: over at once, and remembered', () => {
    const s = stage();
    watch(s);
    const [a] = s.all;
    s.out('tally', a);
    s.run(186, pace(s));
    s.g.p.x = s.px + 80;
    s.band.fell('player');
    s.run(30, () => s.band.order(a));
    expect([s.band.order(a), held(s.band)]).toEqual([{ do: 'stand' }, [1, 1]]);
    s.run(3, pace(s));
    expect(s.band.view('player').run!.mates[0].doing).toBe('with');
    s.band.gone('player');
    expect([held(s.band), ended(s), freed(s), own(s.band).guests.size]).toEqual([[0, 0], { left: 1 }, [a.id], 0]);
    expect(s.g.p.company).toHaveLength(1);
  });

  it('an error costs its outing, never the tick, nor anybody else\'s parting', () => {
    const s = stage();
    const [a, b] = s.all;
    s.out('tally', a);
    s.bodies.straight = () => {
      throw new Error('no ground');
    };
    s.g.p.x += 6;
    expect(() => s.run(2, () => s.band.order(a))).not.toThrow();
    expect([held(s.band), ended(s), s.errors.length, s.band.has(a)]).toEqual([[0, 0], { error: 1 }, 1, false]);
    s.bodies.straight = () => null;
    s.g.p.x = s.px;
    s.out('tally', b);
    s.bodies.free = () => {
      throw new Error('no way');
    };
    expect(s.band.part()).toBe('ok');
    expect([held(s.band), s.errors.length]).toEqual([[0, 0], 2]);
    // one among the names costs them a minute of names
    s.bodies.idle = () => {
      throw new Error('no town');
    };
    expect(() => s.run(20)).not.toThrow();
    expect(s.errors).toHaveLength(3);
  });

  it('two hundred outings leave nothing', () => {
    const s = stage();
    s.willing(...s.all);
    let done = 0;
    for (let i = 0; done < 200 && i < 1000; i++) {
      s.run(6);
      const n = s.names()[0];
      if (!n) continue;
      const m = s.g.sim.byId(n)!;
      expect(s.band.ask('tally', s.num(m))).toBe('ok');
      s.run(2, () => s.band.order(m));
      if (done % 3 === 0) s.band.part();
      else if (done % 3 === 1) s.band.fell(m.id);
      else (s.g.sim.setOnline(m, false), s.g.sim.setOnline(m, true));
      s.run(1.5);
      expect(held(s.band)).toEqual([0, 0]);
      done++;
    }
    expect(done).toBe(200);
    s.at.card = false;
    s.run(700);
    const b = own(s.band);
    expect([b.outs.size, b.mates.size, b.ends.size, b.named.size, b.guests.size, s.errors]).toEqual([0, 0, 0, 0, 1, []]);
    s.band.gone('player');
    expect(b.guests.size).toBe(0);
  }, 60_000);
});

describe('company: blows, pay and orders', () => {
  it('the card\'s sums are what was paid, a mate\'s kills their last blows; the twelfth ends it', () => {
    const s = stage();
    const [a, b] = s.all;
    s.out('tally', a, b);
    const was = { xp: s.g.p.xp.combat, a: a.gold, b: b.gold };
    s.g.loot = [];
    for (let i = 0; i < TALLY_KILLS; i++) {
      const m = beast(s);
      s.g.hitMonster(m, 1, 'player');
      s.g.hitMonster(m, 1, b.id);
      s.run(STEP);
      s.g.hitMonster(m, 1e6, i % 3 ? 'player' : a.id);
      expect(m.dead).toBe(true);
    }
    expect(s.g.p.town!.tally!.run!.n).toBe(TALLY_KILLS);
    s.run(1);
    expect(s.band.view('player').run!.done).toBe(1);
    s.band.part();
    const { end } = s.band.view('player');
    const lay = s.g.loot.reduce((n, l) => n + l.gold, 0);
    const gear = s.g.loot.filter((l) => l.entry?.kind === 'item').length;
    expect(end).toMatchObject({ kills: TALLY_KILLS, xp: Math.round(s.g.p.xp.combat - was.xp), gold: Math.round(lay), gear });
    expect(end!.mates.map((m) => m.kills)).toEqual([4, 0]);
    // (a piece sold to the store is not the beasts' pay)
    for (const [i, got] of [a.gold - was.a, b.gold - was.b].entries()) {
      expect(end!.mates[i].gold).toBeGreaterThan(0);
      expect(end!.mates[i].gold).toBeLessThanOrEqual(Math.ceil(got));
    }
  });

  it('who is paid: near, alive, and at it or in a fight of the last 10 s; none of them on it, or nobody there: as anybody is', () => {
    const s = stage();
    const [a, b, c] = s.all;
    s.out('tally', a, b);
    const w = (m: Monster) => {
      const p = s.band.pay(m, a.id);
      return p && ['player', a.id, b.id, c.id].map((r) => (p.has(r) ? +p.get(r)!.toFixed(6) : undefined));
    };
    const m = beast(s);
    expect(w(m)).toBeNull();
    s.g.hitMonster(m, 1, c.id);
    expect([w(m), s.band.strikers(m)]).toEqual([null, 0]);
    s.g.hitMonster(m, 1, a.id);
    expect([w(m), s.band.strikers(m)]).toEqual([[0, 1, 0, undefined], 1]);
    s.g.hitMonster(m, 1, 'player');
    expect([w(m), s.band.strikers(m)]).toEqual([[0.65, 0.65, 0, undefined], 2]);
    s.band.blow(b.id);
    // (in all 1.6: who is at another beast close by has their part of it too)
    expect(w(m)).toEqual([0.65, 0.65, 0.3, undefined]);
    s.g.s.time += 11;
    expect(w(m)).toEqual([0.65, 0.65, 0, undefined]);
    s.band.blow(b.id);
    b.x += 20;
    expect(w(m)).toEqual([0.65, 0.65, 0, undefined]);
    // felled by a stranger: only for more than 30% of it, as anybody
    const by = (m: Monster, r: string) => s.band.pay(m, r)!.get('player');
    expect(by(m, c.id)).toBe(0);
    s.g.hitMonster(m, m.maxHp * 0.4, a.id);
    // (they struck once: the mate did nearly all of it)
    expect(by(m, c.id)).toBeGreaterThan(0.3);
    expect(by(m, c.id)).toBeLessThan(0.35);
    a.x += 20;
    s.g.p.x += 40;
    expect(w(m)).toBeNull();
  });

  it('a named beast: whole for each alone on it, by the share when others struck it too; its spoils stay whole', () => {
    const s = stage();
    const [a] = s.all;
    s.out('beast:hackthorn', a);
    const m = beast(s, 'hackthorn');
    const lv = levelForXp(s.g.p.xp.combat);
    m.level = lv + 5;
    m.contrib.set('player', 30).set(a.id, 30);
    const pay = () => [...s.band.pay(m, 'player')!.values()];
    expect(pay()).toEqual([1, 1]);
    m.level = lv + 6;
    expect(pay().map((x) => +x.toFixed(6))).toEqual([0.65, 0.65]);
    m.level = lv + 5;
    const other = s.g.addActor('bryn', 'p:Bryn', newGame('Bryn', 9).player);
    m.contrib.set(other.ref, 60);
    const [you, mate] = pay();
    expect([you, mate].map((w) => +w.toFixed(6))).toEqual([0.6, 0.6]);
    const all = killPayees(s.g, m, 'player', false, s.band.pay(m, 'player'));
    expect(all.map((p) => [p.a.ref, +p.w.toFixed(6), p.part])).toEqual([[other.ref, 0.6, undefined], ['player', 0.6, 1]]);
    // (a scratch: as if nobody had come by)
    m.contrib.set(other.ref, 2);
    expect(pay()).toEqual([1, 1]);
  });

  it('the named beast: never struck before the player has; grown for each mate on it; its fall is a deed for who was there', () => {
    const s = stage();
    const [a, b] = s.all;
    s.out('beast:hackthorn', a, b);
    const m = beast(s, 'hackthorn');
    m.target = a.id;
    const told = () => (s.run(1), s.band.order(a));
    expect(told().do).not.toBe('strike');
    const base = m.maxHp;
    s.g.hitMonster(m, 1, 'player');
    expect(told()).toMatchObject({ do: 'strike', m: { id: m.id } });
    s.g.hitMonster(m, 1, a.id);
    expect(m.maxHp).toBe(Math.round(base * 1.6));
    s.g.hitMonster(m, 1, b.id);
    expect(m.maxHp).toBe(Math.round(base * 2.2));
    for (let i = 0; i < 50 && !m.dead; i++) s.g.hitMonster(m, 1e6, 'player');
    expect(m.dead).toBe(true);
    s.run(1);
    expect(s.band.view('player').run!.done).toBe(1);
    s.band.part();
    expect(s.band.view('player').end!.mates.map((x) => x.kept)).toEqual([1, 1]);
    // (a last blow is no theft between them)
    expect([a, b].map((x) => affinity(x, 'player'))).toEqual([BOND.partyPlayer, BOND.partyPlayer]);
    for (const x of [a, b]) expect(x.deeds!.map((d) => d.text)).toContain(`Brought down Hackthorn with ${s.g.p.name}.`);
    expect(s.g.p.company!.map((r) => r[5])).toEqual([0, 0]);
  });

  it('whom they strike: what is after the other one too; one each; nothing of a stranger\'s; a log-off waits a minute for it', () => {
    const s = stage();
    const [a, b, c] = s.all;
    s.out('tally', a, b);
    const both = () => (s.band.order(a), s.band.order(b));
    const foeOf = (x: AgentState) => {
      s.run(0.75, both);
      const o = s.band.order(x);
      return o.do === 'strike' ? o.m.id : null;
    };
    expect(foeOf(a)).toBeNull();
    // (the player has just fought, so the tally's kind is theirs to take; not one that is after somebody else)
    const [m, m2] = [beast(s), beast(s)];
    s.g.monsters = [m];
    s.band.blow('player', m2);
    m.target = c.id;
    expect(foeOf(a)).toBeNull();
    s.run(11);
    m.target = b.id;
    expect(foeOf(a)).toBe(m.id);
    m2.target = b.id;
    s.g.monsters = [m, m2];
    expect(new Set([foeOf(a), foeOf(b)])).toEqual(new Set([m.id, m2.id]));
    expect([s.band.hold(a), s.band.hold(c)]).toEqual([true, false]);
    s.run(58, both);
    expect(s.band.hold(a)).toBe(true);
    s.run(3, both);
    expect(s.band.hold(a)).toBe(false);
  });

  it('hurt: they eat, and step back when it is bad', () => {
    const s = stage();
    const [a] = s.all;
    s.out('tally', a);
    const { maxHp } = s.g.sim.runtimeOf(a).stats;
    const order = () => void s.band.order(a);
    // (a way behind the player to step back along)
    s.run(9 * STEP, () => ((s.g.p.x += 1), ([a.x, a.y] = [s.g.p.x, s.py]), order()));
    const m = beast(s);
    m.x = a.x + 1;
    m.target = a.id;
    s.run(0.75, order);
    expect(s.band.order(a).do).toBe('strike');
    a.hp = maxHp * 0.3;
    a.bag = { food_trout: 1 };
    s.run(0.5, order);
    expect(s.band.order(a).do).toBe('eat');
    a.hp = maxHp * 0.15;
    s.run(0.5, order);
    const back = s.band.order(a) as Extract<Order, { do: 'walk' }>;
    expect(back.do).toBe('walk');
    expect(back.path.at(-1)![0]).toBe(Math.floor(s.g.p.x) - 6);
    back.path.length = 0;
    s.run(5, order);
    expect(s.band.order(a).do).toBe('eat');
    a.hp = maxHp * 0.5;
    s.run(2, order);
    expect(s.band.order(a).do).toBe('strike');
  });

  /** `a` with nothing to eat, 9 tiles of trail behind the player, a beast of the player's beside them. */
  const hungry = () => {
    const s = stage();
    const [a] = s.all;
    s.out('tally', a);
    const { maxHp } = s.g.sim.runtimeOf(a).stats;
    const order = () => void s.band.order(a);
    s.run(9 * STEP, () => ((s.g.p.x += 1), ([a.x, a.y] = [s.g.p.x, s.py]), order()));
    a.bag = {};
    const m = beast(s);
    m.x = a.x + 1;
    m.target = 'player';
    const row = () => s.band.view('player').run?.mates.find((x) => x.name === a.name)?.doing;
    return { s, a, m, order, row, part: (x: number) => void (a.hp = maxHp * x), out: () => s.band.has(a) };
  };

  it('hurt, with nothing left to eat: they hang back in time, say so once, strike only what comes for them, and are back when sound or fed', () => {
    const { s, a, m, order, row, part, out } = hungry();
    s.run(0.75, order);
    expect(s.band.order(a).do).toBe('strike');
    part(0.45);
    s.run(1.5, order);
    const back = s.band.order(a) as Extract<Order, { do: 'walk' }>;
    expect([back.do, back.path.at(-1)![0], row()]).toEqual(['walk', Math.floor(s.g.p.x) - 6, 'resting']);
    // (what comes for them they fight)
    m.target = a.id;
    s.run(0.75, order);
    expect(s.band.order(a).do).toBe('strike');
    m.target = 'player';
    part(0.75);
    s.run(0.75, order);
    expect(s.band.order(a).do).not.toBe('strike');
    part(0.85);
    s.run(0.75, order);
    expect(s.band.order(a).do).toBe('strike');
    const said = () => s.said.filter((x) => Object.values(BAND_LINES.spent).flat().some((l) => x.includes(l.replace('{p}', s.g.p.name))));
    part(0.45);
    s.run(1, order);
    expect(s.band.order(a).do).not.toBe('strike');
    a.bag = { food_trout: 5 };
    s.run(1, order);
    expect(s.band.order(a).do).toBe('strike');
    expect([said().length, out()]).toEqual([1, true]);
  });

  it('hurt, with nothing left to eat: struck on while they hang back, or no better after a minute and a half, they go home on their feet', () => {
    const one = hungry();
    one.part(0.45);
    one.s.run(1.5, one.order);
    one.part(0.34);
    one.s.run(8, one.order);
    // (badly hurt, and nothing after them: they stay)
    expect(one.out()).toBe(true);
    one.s.band.blow(one.a.id, one.m);
    one.s.run(1.2, one.order);
    expect([one.out(), one.a.online, one.s.band.count.ended, one.s.bodies.log.filter(([w]) => w === 'free')]).toEqual([false, true, { alone: 1 }, [['free', one.a.id]]]);
    expect(one.s.band.view('player').end!.mates.map((x) => x.fell)).toEqual([0]);

    const two = hungry();
    two.s.run(85, () => (two.part(0.45), two.order()));
    expect(two.out()).toBe(true);
    two.s.run(8, () => (two.part(0.45), two.order()));
    expect(two.out()).toBe(false);
  });

  it('the trail: a stride is filled in where it can be walked, cut where it cannot', () => {
    const s = stage();
    s.out('tally', s.all[0]);
    s.g.world.walkable = () => true;
    s.run(STEP);
    const { trail } = [...own(s.band).outs.values()][0];
    const was = trail.n;
    s.g.p.x += 5;
    s.run(STEP);
    expect(trail.n).toBe(was + 5);
    const wall = Math.floor(s.g.p.x) + 2;
    s.g.world.walkable = (x) => x !== wall;
    s.g.p.x += 4;
    s.run(STEP);
    expect(trail.n).toBe(1);
    s.g.world.walkable = () => true;
    s.g.p.x -= 30;
    s.run(STEP);
    expect(trail.n).toBe(1);
  });
});
