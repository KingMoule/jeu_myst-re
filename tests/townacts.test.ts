// Acts at the counter (docs/design/town/people.md §3, ticket P8). `peopled(n)` of r2live-kit.ts stages the realm.
import { describe, expect, it, vi } from 'vitest';
import { RECIPE, type Recipe } from '../src/data/recipes';
import { durability, lowestDurFrac, maxDurability } from '../src/game/repair';
import { Game } from '../src/game/game';
import type { Folk } from '../src/game/realm/folk';
import type { Act, Body } from '../src/game/realm/folkkit';
import { insideTown, townOf } from '../src/game/realm/town';
import { addMat, countMat } from '../src/game/inventory';
import { OPS } from '../src/game/ops';
import { newsFacts } from '../src/game/townvoice';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import type { Station } from '../src/game/world';
import { giveToTown } from '../src/game/townnews';
import { newTown } from '../src/game/townwork';
import { sendParcel } from '../src/game/parcels';
import { holdSupper } from '../src/game/supper';
import { PARCELS_MOST, parcelFee, setTownWire, townWire, type PostRow } from '../src/game/townkit';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { peopled } from './r2live-kit';

vi.mock('../src/game/parcels', async (real) => {
  const m = await real<typeof import('../src/game/parcels')>();
  return { ...m, sendParcel: vi.fn(m.sendParcel) };
});

const DT = 0.05;
const town = townOf('brindlehollow')!;
/** The Sim's and the bodies' own turns. */
type Own = {
  coarseStep(a: AgentState, step: number): void;
  craftOnce(a: AgentState, rcp: Recipe): void;
  abstractAct(a: AgentState, dt: number, force?: Act): void;
  quiet: boolean;
  send(a: AgentState, act: Act, at: [number, number], yields: string): Body;
  benches: ReadonlyMap<Station['id'], [number, number][]>;
  stalls: [number, number][];
  bound: WeakMap<Body, { id: Station['id'] }>;
  drop(a: AgentState, e: unknown): void;
};
const own = (x: unknown) => x as Own;

/** `n` adventurers, all online and staying so, nobody with a body yet; the player by the well (or in the far corner). */
function stage(n: number, near = true) {
  const g = peopled(n);
  const f = g.sim.folk as Folk;
  g.s.agents.forEach((a) => {
    a.quitAt = 1e12;
    g.sim.setOnline(a, true);
    g.sim.schedule(a, g.now + 1e9);
  });
  g.s.nextAgentAt = 1e12;
  const h = f.w.big.plan.hub('brindlehollow')!;
  [g.p.x, g.p.y] = near ? [h.x + 0.5, h.y + 6.5] : [8.5, 8.5];
  f.bodies.clear();
  return { g, f, h, ...count(g) };
}
/** What is booked for each: the seconds of coarse acts, the visits to the Post, the gold of repairs. */
function count(g: Game) {
  const n = { act: 0, crafts: 0, visits: 0, repairs: 0 };
  const sim = own(g.sim);
  const act = sim.abstractAct.bind(g.sim);
  sim.abstractAct = (a, dt, force) => ((n.act += dt), force === 'craft' && n.crafts++, act(a, dt, force));
  const trade = g.sim.tradeAtPost.bind(g.sim);
  g.sim.tradeAtPost = (a) => (n.visits++, trade(a));
  const ledger = g.ledger.bind(g);
  g.ledger = (dir, why, gold) => (why === 'repair' && n.repairs++, ledger(dir, why, gold));
  return { n };
}
/** Seconds of the bodies alone, until `done`. */
function live(g: Game, seconds: number, done: () => boolean = () => false) {
  for (let i = 0; i < seconds / DT && !done(); i++) {
    g.s.time += DT;
    g.sim.folk!.tick(DT);
  }
}
/** One coarse step, said as `farTick` says it. */
function step(g: Game, a: AgentState) {
  own(g.sim).quiet = !g.sim.folk!.live(a);
  own(g.sim).coarseStep(a, 120);
  own(g.sim).quiet = false;
}
/** Everybody else goes offline, and this one stands `away` tiles south of the well on the way to that counter, in sight. */
function alone(s: ReturnType<typeof stage>, act: Act, at: [number, number], away = 20): AgentState {
  const [a, ...rest] = s.g.s.agents;
  for (const b of rest) s.g.sim.setOnline(b, false);
  [a.x, a.y] = [s.h.x + 0.5, s.h.y + away + 0.5];
  a.gold = 100;
  a.bag = {}; // (nothing to give either)
  for (const it of Object.values(a.gear)) if (it) it.dur = maxDurability(it);
  s.g.sim.grid.move(a);
  s.f.bodies.set(a.id, { act: 'idle', phase: 'go', x: a.x, y: a.y, way: [], until: 0, live: true, wait: 0, stuck: 0, yields: '', deaths: a.deaths });
  own(s.f).send(a, act, at, '');
  return a;
}
const bench = (s: ReturnType<typeof stage>, id: Station['id']) => own(s.f).benches.get(id)![0];
const wear = (a: AgentState, frac: number) => {
  for (const it of Object.values(a.gear)) if (it) it.dur = maxDurability(it) * frac;
};
const inTown = (s: ReturnType<typeof stage>, x: number, y: number) => insideTown(town, Math.floor(x) - s.h.x, Math.floor(y) - s.h.y);

describe('what a town body owes', () => {
  it('on the way to a bench: no craft, no trade, no repair; on arrival what is owed is booked, one step at a time', () => {
    const s = stage(4);
    const a = alone(s, 'craft', bench(s, 'workbench'));
    s.g.sim.r.chance = () => true; // (the Post on every step)
    step(s.g, a);
    step(s.g, a);
    expect(s.n).toEqual({ act: 0, crafts: 0, visits: 0, repairs: 0 });
    expect(s.f.body(a)!.owed).toEqual({ craft: 2, trade: 2, self: 0 });
    live(s.g, 60, () => s.f.body(a)!.phase === 'work');
    expect(s.f.body(a)!.at).toBe('workbench');
    expect(s.n).toMatchObject({ act: 240, crafts: 2, visits: 0 });
    expect(s.f.body(a)!.owed).toEqual({ craft: 0, trade: 2, self: 0 });
    // at the bench the next one is booked as it falls; the Post is owed still, and on their way out they pass by it
    step(s.g, a);
    expect(s.n).toMatchObject({ act: 360, crafts: 3, visits: 0 });
    live(s.g, 500, () => s.f.body(a)!.at === 'market');
    expect(s.n.visits).toBe(3);
    expect(s.f.body(a)!.act).toBe('craft');
  });

  it('a trader pays at the Post, once at least and three times at most', () => {
    for (const [steps, visits] of [[0, 1], [2, 2], [5, 3]]) {
      const s = stage(4);
      const a = alone(s, 'trade', own(s.f).stalls[0]);
      s.g.sim.r.chance = () => true;
      for (let i = 0; i < steps; i++) step(s.g, a);
      expect(s.n.visits).toBe(0);
      live(s.g, 60, () => s.f.body(a)!.phase === 'work');
      expect(s.n.visits).toBe(visits);
      // (a hunt of their own waits until they are out of the gate)
      expect(s.n.act).toBe(0);
    }
  });

  it('worn gear takes them by the Forge first, and it is mended there; far from everybody it is on arrival', () => {
    const s = stage(4);
    const a = alone(s, 'trade', own(s.f).stalls[0]);
    wear(a, 0.7);
    a.gold = 5000;
    own(s.f).send(a, 'trade', own(s.f).stalls[0], '');
    step(s.g, a);
    expect(s.n.repairs).toBe(0);
    live(s.g, 60, () => s.f.body(a)!.phase === 'work');
    expect(s.f.body(a)!.at).toBe('forge');
    expect(s.n).toMatchObject({ repairs: 1, visits: 0 });
    expect(lowestDurFrac(a.gear)).toBeGreaterThan(0.99);
    live(s.g, 120, () => s.f.body(a)!.at === 'market');
    expect(s.n.visits).toBeGreaterThan(0);

    const t = stage(4, false);
    const b = alone(t, 'trade', own(t.f).stalls[0]);
    t.f.bodies.get(b.id)!.live = false;
    wear(b, 0.7);
    b.gold = 5000;
    // (nobody is struck down on the way: a death in this very step is one realm in many, and which one moves with the list of goods)
    t.g.sim.r.chance = () => false;
    step(t.g, b);
    expect(t.n.repairs).toBe(0);
    live(t.g, 60, () => t.f.body(b)!.phase === 'work');
    expect(t.n.repairs).toBe(1);
    expect(t.f.news).toEqual([]);
    // (but nobody out there is left with gear in pieces)
    own(t.f).send(b, 'fight', [30.5, 30.5], '');
    wear(b, 0.3);
    step(t.g, b);
    expect(t.n.repairs).toBe(2);
  });

  it('a body with no room at the counter (`apart`) pays all the same, tells nothing and has no `at`; it goes up when a place is free', () => {
    const s = stage(12);
    const f = s.f;
    const list = s.g.s.agents.slice(0, 8);
    for (const a of s.g.s.agents.slice(8)) s.g.sim.setOnline(a, false);
    const spots = own(f).benches.get('forge')!;
    for (const [i, a] of list.entries()) {
      wear(a, 1);
      [a.x, a.y] = [spots[i][0], spots[i][1]];
      f.bodies.set(a.id, { act: 'idle', phase: 'go', x: a.x, y: a.y, way: [], until: 0, live: true, wait: 0, stuck: 0, yields: '', deaths: a.deaths });
      own(f).send(a, 'craft', spots[i], '');
      f.owe(a, 'craft');
    }
    live(s.g, 40, () => list.some((a) => f.body(a)!.apart && f.body(a)!.phase === 'work'));
    const a = list.find((x) => f.body(x)!.apart && f.body(x)!.phase === 'work')!;
    const b = f.body(a)!;
    expect(b.at).toBeUndefined();
    expect(b.owed!.craft).toBe(0);
    f.news = [];
    f.made(a, 'forge', '', 'A Fine Blade');
    expect(f.news).toEqual([]);
    // three at the counter, never more; once those before them are gone, they work at the bench itself
    b.until = s.g.now + 1000;
    let most = 0;
    live(s.g, 900, () => {
      most = Math.max(most, list.filter((x) => f.body(x)?.at === 'forge').length);
      return b.at === 'forge';
    });
    expect(b.at).toBe('forge');
    expect(b.apart).toBeUndefined();
    expect(most).toBeLessThanOrEqual(3);
  });

  it('log-off, an error, walking away, no longer in sight, a stop of the realm: what is owed is paid, once, silent', () => {
    const ways: [string, (s: ReturnType<typeof stage>, a: AgentState) => void][] = [
      ['log-off', (s, a) => s.g.sim.setOnline(a, false)],
      ['error', (s, a) => own(s.f).drop(a, new Error('staged'))],
      ['out of sight', (s) => ([s.g.p.x, s.g.p.y] = [8.5, 8.5])],
      ['out of the gate', (s, a) => {
        own(s.f).send(a, 'fight', [s.h.x + 0.5, s.h.y + 100.5], '');
        [a.x, a.y] = [s.h.x + 0.5, s.h.y + 62.5];
        s.f.body(a)!.wait = 99;
      }],
      ['the realm stops', (s) => s.f.payAll()],
    ];
    for (const [why, end] of ways) {
      const s = stage(4);
      const a = alone(s, 'craft', bench(s, 'workbench'));
      s.f.owe(a, 'craft');
      s.f.owe(a, 'trade');
      s.f.owe(a, 'self', 0.5);
      end(s, a);
      live(s.g, 1.1);
      expect(s.n, why).toMatchObject({ act: 180, crafts: 1, visits: 1 });
      s.f.leave(a);
      live(s.g, 1.1);
      expect(s.n, why).toMatchObject({ act: 180, crafts: 1, visits: 1 });
      expect(s.f.news, why).toEqual([]);
    }
  });

  it('half an hour of forty in the streets: nobody dies, wears or gains fight xp in town, and every second of every step is booked', () => {
    const s = stage(40);
    const paid = s.f.paid.bind(s.f);
    let steps = 0;
    let real = 0;
    let owed = 0;
    const sim = own(s.g.sim);
    const coarse = sim.coarseStep.bind(s.g.sim);
    s.f.paid = (a) => {
      const p = paid(a);
      real += Math.min(120, p);
      return p;
    };
    sim.coarseStep = (a, dt) => {
      const b = s.f.body(a);
      const street = !!b?.live && inTown(s, a.x, a.y);
      const before = [a.deaths, a.xp.combat, Object.values(a.gear).reduce((t, it) => t + (it ? durability(it) : 0), 0)];
      if (!s.f.working(a)) steps++;
      coarse(a, dt);
      if (!street) return;
      expect(a.deaths).toBe(before[0]);
      expect(a.xp.combat).toBe(before[1]);
      expect(Object.values(a.gear).reduce((t, it) => t + (it ? durability(it) : 0), 0)).toBeGreaterThanOrEqual(before[2] - 1e-6);
    };
    for (let i = 0; i < 1800 / DT; i++) {
      s.g.p.hp = 1e9;
      s.g.update(DT);
    }
    s.f.payAll();
    for (const b of s.f.bodies.values()) if (b.owed) owed += b.owed.craft + b.owed.self + b.owed.trade;
    expect(owed).toBe(0);
    expect(steps).toBeGreaterThan(400);
    // (the seconds real blows and nodes paid are taken off a step that is not itself at work; a cap may drop a little)
    expect(s.n.act).toBeLessThanOrEqual(steps * 120 + 1e-6);
    expect(s.n.act).toBeGreaterThan((steps * 120 - real) * 0.98);
  }, 60_000);
});

describe('what is told', () => {
  it('a forced coarse death, craft and repair of a far body leave the news empty', () => {
    const s = stage(4, false);
    const a = alone(s, 'craft', bench(s, 'forge'));
    s.f.body(a)!.live = false;
    s.f.body(a)!.at = 'forge';
    a.gold = 1e5;
    wear(a, 0.2);
    s.g.sim.r.chance = () => true;
    for (const act of ['fight', 'craft'] as const) own(s.g.sim).abstractAct(a, 120, act);
    expect(a.deaths).toBeGreaterThan(0);
    s.g.sim.r.next = () => 0; // (an epic)
    own(s.g.sim).craftOnce(a, RECIPE[Object.keys(RECIPE).find((k) => RECIPE[k].station === 'forge' && RECIPE[k].outGear)!]);
    s.g.sim.mendAt(a);
    s.f.fell(a, 'Hollow Boar');
    expect(s.f.news).toEqual([]);
  });

  it('a rare piece made at the Forge is told by one who stands there; one from the Workbench tells nothing; one a minute', () => {
    const s = stage(4);
    const a = alone(s, 'craft', bench(s, 'forge'));
    live(s.g, 60, () => s.f.body(a)!.at === 'forge');
    s.f.news = [];
    const gear = (station: string) => RECIPE[Object.keys(RECIPE).find((k) => RECIPE[k].station === station && RECIPE[k].outGear)!];
    s.g.sim.r.next = () => 0;
    own(s.g.sim).craftOnce(a, gear('workbench'));
    expect(s.f.news).toEqual([]);
    own(s.g.sim).craftOnce(a, gear('forge'));
    expect(s.f.news).toHaveLength(1);
    expect(s.f.news[0]).toMatchObject({ kind: 'craft', at: 'forge', who: [a.name] });
    own(s.g.sim).craftOnce(a, gear('forge'));
    expect(s.f.news).toHaveLength(1);
  });

  it('the caps: one craft and one gift a minute, one fall per kind of beast in ten minutes; eight rows of ten minutes', () => {
    const { g, f } = stage(4);
    expect([f.tell('gave', 'pot', 'fish_trout', ['A'], 2), f.tell('gave', 'lamps', 'gift_taper', ['B'], 1), f.tell('craft', 'forge', 'X', ['A'])]).toEqual([true, false, true]);
    expect([f.tell('fall', '', 'Boar', ['A']), f.tell('fall', '', 'Boar', ['B']), f.tell('fall', '', 'Wraith', ['B'])]).toEqual([true, false, true]);
    g.s.time += 61;
    expect([f.tell('gave', 'pot', 'fish_trout', ['B'], 2), f.tell('fall', '', 'Boar', ['B'])]).toEqual([true, false]);
    for (let i = 0; i < 9; i++) f.tell('mark', 'gate', 'whole', [`${i}`]);
    expect(f.news.map((x) => x.id)).toEqual([...f.news.map((x) => x.id)].sort((x, y) => x - y));
    expect(f.news).toHaveLength(8);
    g.s.time += 601;
    live(g, 11);
    expect(f.news).toEqual([]);
  });

  it('a named beast slain by players is told once, with everyone who had a part', () => {
    const { g, f } = stage(2);
    g.act('kill', 'wat_coppersmile', 1, 'regional');
    g.act('kill', 'wat_coppersmile', 1, 'regional');
    g.act('kill', 'wat_coppersmile', 1, 'elite');
    expect(f.news).toHaveLength(1);
    expect(f.news[0]).toMatchObject({ kind: 'beast', at: 'wat_coppersmile', what: 'Wat Coppersmile', who: [g.p.name, g.p.name] });
  });
});

describe('gifts', () => {
  it('one with plenty puts two in the pot, at the Hearth, and is not asked again for two hours; nothing with nobody in town', () => {
    for (const near of [true, false]) {
      const s = stage(4);
      const a = alone(s, 'idle', [s.h.x + 0.5, s.h.y + 16.5]);
      a.bag = { fish_trout: 20 };
      s.g.s.town = newTown();
      s.f.r.chance = () => true;
      // (the player just outside the wall sees them all the same)
      if (!near) s.g.p.y = s.h.y + 62.5;
      own(s.f).send(a, 'idle', [s.h.x + 0.5, s.h.y + 16.5], '');
      live(s.g, 200, () => s.f.body(a)!.act !== 'idle');
      expect(a.bag.fish_trout).toBe(near ? 18 : 20);
      expect(s.g.s.town.pot.by).toEqual(near ? [a.name] : []);
      expect(s.f.news.map((x) => [x.kind, x.at, x.n])).toEqual(near ? [['gave', 'pot', 2]] : []);
      if (near) expect(s.g.s.ledger.matOut!.pot).toBeGreaterThan(0);
    }
  });

  it('a trader takes the gift to the Hearth before they sell what they carry; worn gear, then the gift: the Forge, the Hearth, the Post', () => {
    const s = stage(4);
    const a = alone(s, 'trade', own(s.f).stalls[0]);
    a.bag = { fish_trout: 20 };
    a.gold = 5000;
    wear(a, 0.7);
    s.f.r.chance = () => true;
    own(s.f).send(a, 'trade', own(s.f).stalls[0], '');
    const went: string[] = [];
    live(s.g, 200, () => {
      const at = s.f.body(a)!.at;
      if (at && went[went.length - 1] !== at) went.push(at);
      if (at === 'hearth') expect([a.bag.fish_trout, s.n.visits]).toEqual([18, 0]);
      return s.f.body(a)!.act !== 'trade';
    });
    expect(went).toEqual(['forge', 'hearth', 'market']);
    expect(s.n).toMatchObject({ repairs: 1, visits: 1 });
  });

  it('hides go to the awnings from the Post, bars bought off the book to the gate at the Forge, a third of the whole at most', () => {
    const s = stage(4);
    const a = alone(s, 'trade', own(s.f).stalls[0]);
    a.bag = { hide: 9 };
    s.g.sim.tradeAtPost = () => {};
    s.f.r.chance = () => true;
    own(s.f).send(a, 'trade', own(s.f).stalls[0], '');
    live(s.g, 60, () => s.f.body(a)!.at === 'market');
    expect(s.g.s.town!.marks.awnings).toMatchObject({ pts: 42, npc: 38 });
    expect(a.bag.hide).toBe(7);

    const t = stage(4);
    const b = alone(t, 'craft', bench(t, 'forge'));
    b.gold = 5000;
    b.bag = {};
    t.f.r.chance = () => true;
    own(t.g.sim).abstractAct = () => {};
    own(t.f).send(b, 'craft', bench(t, 'forge'), '');
    live(t.g, 60, () => t.f.body(b)!.at === 'forge');
    const bars = t.g.s.town!.marks.gate.pts;
    expect([0, 2]).toContain(bars);
    if (bars) expect(b.gold).toBeLessThan(5000);
    expect(b.bag.bar_iron ?? 0).toBe(0);
  });

  it("a player's gift is told like an adventurer's: a resident can tell it, one a minute; the realm hears once of a mark that turns, whoever gave last", () => {
    const s = stage(4);
    const { g, f } = s;
    const says = () => g.chat.filter((m) => m.text.includes('Bridge Gate')).map((m) => m.text);
    const forge = g.world.stations.find((x) => x.id === 'forge')!;
    addMat(g.p.inv, 'fish_trout', 5);
    addMat(g.p.inv, 'bar_iron', 60);
    expect(OPS.potGive.run(g, 'fish_trout', 2)).toBe('ok');
    expect(f.news).toHaveLength(1);
    expect(f.news[0]).toMatchObject({ kind: 'gave', at: 'pot', what: 'fish_trout', who: [g.p.name], n: 2 });
    expect(newsFacts(f.news[0])).toMatchObject({ seat: 'innkeeper' });
    expect(OPS.potGive.run(g, 'fish_trout', 2)).toBe('ok');
    expect(f.news).toHaveLength(1);
    // the gate: 46 of 48 by the player, the last two by an adventurer who buys them off the book
    [g.p.x, g.p.y] = [forge.x + 0.5, forge.y + 0.5];
    g.s.time += 61;
    expect(OPS.markGive.run(g, 'gate', 46)).toBe('ok');
    expect(f.news.map((x) => [x.kind, x.at])).toEqual([['gave', 'pot'], ['gave', 'gate']]);
    expect(says()).toEqual([]);
    const a = g.s.agents[0];
    expect(giveToTown(g, 'gate', 'bar_iron', 2, a.name, true)).toBe(2);
    expect(f.news[f.news.length - 1]).toMatchObject({ kind: 'mark', at: 'gate', what: 'whole', who: [g.p.name, a.name] });
    expect(says()).toEqual([`The Bridge Gate hangs straight again. The iron came from ${g.p.name} and ${a.name}.`]);
    // worn, then sound again: only who mended it now is named
    g.s.town!.marks.gate.pts = 32;
    expect(OPS.markGive.run(g, 'gate', 1)).toBe('ok');
    expect(says()[1]).toBe(`The Bridge Gate hangs straight again. The iron came from ${g.p.name}.`);
    expect(OPS.markGive.run(g, 'gate', 1)).toBe('ok');
    expect(says()).toHaveLength(2);
    expect(countMat(g.p.inv, 'bar_iron')).toBe(12);
  });

  it('the solo game has none of it', () => {
    const g = new Game(newGame('Tester', 1));
    addMat(g.p.inv, 'bar_iron', 5);
    expect(OPS.markGive.run(g, 'gate', 1)).toBe('range');
    expect(g.sim.folk).toBeNull();
    for (let i = 0; i < 200; i++) g.update(DT);
    expect(g.s.town).toBeUndefined();
  });
});

describe('parcels and the supper, the bodies\' side (slice B2, ticket B2-12)', () => {
  const POSTS: PostRow[] = [['sallowmere', 'Sallowmere', 700, 900, 675, 8], ['hollin_cross', 'Hollin Cross', 816, 1164, 388, 13], ['scorchwell', 'Scorchwell', 1200, 500, 900, 30], ['gullwick', 'Gullwick', 400, 400, 1700, 40]];
  const sent = vi.mocked(sendParcel);
  /** The day's hour (0 to 1): Kit is by the Post early in the day, at the Hearth at dusk, indoors at night. */
  const hour = (g: Game, part: number) => void (g.wallClock = () => DAY_CYCLE_MS * (1000 + part));
  /** Kit stands at the Post, or not at any counter of these. */
  const kitAt = (s: ReturnType<typeof stage>, x: number, y: number) => {
    for (let p = 0; p < 1; p += 0.005) {
      hour(s.g, p);
      const k = s.g.residentAt('courier');
      if (k && !k.moving && Math.hypot(k.x - s.h.x - 0.5 - x, k.y - s.h.y - 0.5 - y) < 0.1) return;
    }
    throw new Error(`Kit never stands at ${x},${y}`);
  };
  /** They come to that counter, on foot from a few steps away. */
  const come = (s: ReturnType<typeof stage>, a: AgentState, act: Act, at: [number, number]) => {
    [a.x, a.y] = at;
    own(s.f).send(a, act, at, '');
    live(s.g, 5, () => s.f.body(a)!.phase === 'work');
    expect(s.f.body(a)!.phase).toBe('work');
  };
  const held = (g: Game) => (g.s.town?.parcels ?? []).reduce((n, p) => n + p.gold, 0);

  it('one arrival at Kit\'s counter is one call, whatever they came for; a third of those with 600 g send, the fee is in one place, three wait at most', () => {
    const s = stage(4);
    const a = alone(s, 'trade', own(s.f).stalls[0]);
    s.g.sim.tradeAtPost = () => {};
    setTownWire(s.g, { ...townWire(s.g), posts: POSTS });
    kitAt(s, -18, -1);
    const near = own(s.f).stalls.reduce((x, y) => (Math.hypot(y[0] - s.h.x + 18, y[1] - s.h.y + 1) < Math.hypot(x[0] - s.h.x + 18, x[1] - s.h.y + 1) ? y : x));
    a.gold = 700;
    let some = 0;
    const N = 240;
    for (let i = 0; i < N; i++) {
      s.g.s.town = undefined;
      s.g.s.time += 60;
      a.gold = 700;
      sent.mockClear();
      come(s, a, 'trade', near);
      expect(sent).toHaveBeenCalledTimes(1);
      live(s.g, 3);
      expect(sent).toHaveBeenCalledTimes(1);
      expect(a.gold + held(s.g)).toBe(700);
      if (held(s.g)) some++, expect(s.g.s.town!.parcels).toMatchObject([{ by: a.id, name: a.name, to: 'sallowmere', gold: parcelFee(675) }]);
    }
    expect(some / N).toBeGreaterThan(0.24);
    expect(some / N).toBeLessThan(0.43);
    // (one who owns less, and one who has a parcel waiting: they come and go as ever)
    s.g.s.town = undefined;
    for (let i = 0; i < 20; i++) (s.g.s.time += 60), (a.gold = 599), come(s, a, 'trade', near);
    expect(held(s.g)).toBe(0);
    // the board is his at every hour; a bench he is not beside is not, nor is any while he is indoors
    const crafts = () => (own(s.f).send(a, 'craft', bench(s, 'workbench'), ''), come(s, a, 'craft', bench(s, 'workbench')));
    sent.mockClear();
    crafts();
    // (he is out at Night too since the first hour's changes: nobody in his place stands for a rain that keeps him in)
    const found = s.g.residentAt.bind(s.g);
    s.g.residentAt = (key) => (key === 'courier' ? null : found(key));
    come(s, a, 'trade', near);
    expect(sent).not.toHaveBeenCalled();
    s.g.residentAt = found;
    const board = (s.f as unknown as { desks: Map<string, { tiles: [number, number][] }> }).desks.get('contracts')!.tiles[0];
    come(s, a, 'idle', board);
    expect(sent).toHaveBeenCalledTimes(1);
    // at dusk he is by the Hearth: a cook may send
    kitAt(s, -3, 16);
    come(s, a, 'craft', bench(s, 'hearth'));
    expect(sent).toHaveBeenCalledTimes(2);
    // far from everybody nothing is handed over, nor by one with no place at the counter
    kitAt(s, -18, -1);
    s.f.body(a)!.live = false;
    [s.g.p.x, s.g.p.y] = [8.5, 8.5];
    come(s, a, 'trade', near);
    expect(sent).toHaveBeenCalledTimes(2);
  }, 60_000);

  it('a crowd of the rich: never more than three wait, and no gold is made or lost', () => {
    const s = stage(40);
    s.g.sim.tradeAtPost = () => {};
    own(s.g.sim).abstractAct = () => {};
    setTownWire(s.g, { ...townWire(s.g), posts: POSTS });
    kitAt(s, -18, -1);
    for (const a of s.g.s.agents) {
      [a.x, a.y] = own(s.f).stalls[0];
      a.gold = 2000;
      a.bag = {};
      wear(a, 1);
      s.g.sim.grid.move(a);
      own(s.f).send(a, 'trade', own(s.f).stalls[0], '');
    }
    // (nobody goes out to hunt: a beast's gold is new)
    (s.f as unknown as { errand(a: AgentState): Body }).errand = (a) => own(s.f).send(a, 'trade', own(s.f).stalls[Math.floor(s.f.r.range(0, 60))], '');
    // (one who buys bars off the book for the gate leaves the market its tax: counted, so every coin is still somewhere)
    const all = () => s.g.s.agents.reduce((n, a) => n + a.gold, 0) + held(s.g) + s.g.s.market.taxCollected;
    const was = all();
    live(s.g, 1200, () => (expect(s.g.s.town?.parcels?.length ?? 0).toBeLessThanOrEqual(PARCELS_MOST), false));
    expect(s.g.s.town!.parcels).toHaveLength(3);
    expect(new Set(s.g.s.town!.parcels!.map((p) => p.by)).size).toBe(3);
    expect(all()).toBeCloseTo(was, 6);
  }, 60_000);

  /** Fourteen about the town: at a bench, at the Post, on their way, at rest. */
  function evening() {
    const s = stage(14);
    s.g.sim.tradeAtPost = () => {};
    const door = [s.h.x - 6.5, s.h.y + 17.1];
    const of = s.g.s.agents.slice(0, 14);
    const work: [Act, [number, number]][] = [['craft', bench(s, 'forge')], ['trade', own(s.f).stalls[9]], ['craft', bench(s, 'workbench')], ['idle', [s.h.x + 7.5, s.h.y + 24.5]]];
    of.forEach((a, i) => {
      a.bag = {};
      a.gold = 100;
      wear(a, 1);
      const [act, at] = work[i % 4];
      [a.x, a.y] = i % 3 ? at : [s.h.x + 0.5, s.h.y + 6.5];
      s.g.sim.grid.move(a);
      own(s.f).send(a, act, at, '');
    });
    live(s.g, 3);
    const table = (s.f as unknown as { table: [number, number][] }).table;
    const guests = (s.f as unknown as { guest: WeakMap<Body, unknown> }).guest;
    const sits = (a: AgentState) => guests.has(s.f.body(a)!);
    return { ...s, of, table, sits, door };
  }

  it('twelve called to the Hearth stand there 40 s later, each on a tile of their own; the 13th is not moved; within a minute of its end all are gone, the crafters to their bench', () => {
    const s = evening();
    // (room for everybody and for the cooks; none a door, a stand or a resident's seat)
    expect(s.table.length).toBeGreaterThanOrEqual(12);
    for (const [x, y] of s.table) {
      const at = `${Math.floor(x) - s.h.x},${Math.floor(y) - s.h.y}`;
      expect(['-5,15', '-5,16', '-3,16', '-11,16']).not.toContain(at);
    }
    const until = s.g.now + 300;
    const crafts = s.of.slice(0, 12).filter((a) => s.f.body(a)!.act === 'craft');
    s.f.sup(s.of.slice(0, 13).map((a) => a.id), until);
    live(s.g, 40);
    const at = s.of.slice(0, 12).map((a) => `${Math.floor(a.x)},${Math.floor(a.y)}`);
    expect(new Set(at).size).toBe(12);
    for (const a of s.of.slice(0, 12)) {
      expect(s.table.some(([x, y]) => Math.hypot(a.x - x, a.y - y) < 0.6), `${a.name} ${s.f.body(a)!.act}`).toBe(true);
      // (nothing in their hands, no place at a counter kept)
      expect(s.f.body(a)).toMatchObject({ phase: 'work', apart: true, at: undefined });
    }
    expect(s.sits(s.of[12])).toBe(false);
    live(s.g, until - s.g.now - 1);
    expect(s.of.slice(0, 12).every(s.sits)).toBe(true);
    live(s.g, 60);
    expect(s.g.s.agents.filter((a) => s.f.body(a) && s.sits(a))).toEqual([]);
    expect(crafts.length).toBeGreaterThan(3);
    const back = crafts.filter((a) => s.f.body(a)!.act === 'craft');
    expect(back.length).toBeGreaterThan(crafts.length / 2);
    for (const a of back) expect(s.table.some(([x, y]) => a.x === x && a.y === y && s.f.body(a)!.phase === 'work' && !s.f.body(a)!.at && !s.f.body(a)!.apart)).toBe(false);
  }, 60_000);

  it('one out for a hunt, or logged out, is not pulled; one back in time comes; one who dies or leaves in the evening keeps no place', () => {
    const s = evening();
    const [hunt, off, dies, leaves, late, stays] = s.of;
    own(s.f).send(hunt, 'fight', [s.h.x + 0.5, s.h.y + 100.5], '');
    own(s.f).send(late, 'gather', [s.h.x + 0.5, s.h.y + 100.5], '');
    s.g.sim.setOnline(off, false);
    s.f.sup([hunt, off, dies, leaves, late, stays].map((a) => a.id), s.g.now + 300);
    live(s.g, 30);
    expect([hunt, late].map(s.sits)).toEqual([false, false]);
    expect(s.f.body(hunt)!.act).toBe('fight');
    expect([dies, leaves, stays].map(s.sits)).toEqual([true, true, true]);
    // (home early: the meal still stands)
    [late.x, late.y] = [s.h.x + 0.5, s.h.y + 6.5];
    own(s.f).send(late, 'idle', [s.h.x + 0.5, s.h.y + 6.5], '');
    dies.deaths++;
    s.g.sim.setOnline(leaves, false);
    live(s.g, 2);
    expect(s.sits(late)).toBe(true);
    expect(s.sits(dies)).toBe(false);
    expect(s.f.body(leaves)).toBeUndefined();
    s.g.sim.setOnline(leaves, true);
    s.g.sim.setOnline(off, true);
    live(s.g, 5);
    expect([dies, leaves, off].map((a) => !!s.f.body(a) && s.sits(a))).toEqual([false, false, false]);
    // an evening that is over, or has no end, calls nobody
    live(s.g, 330);
    s.f.sup([stays.id], s.g.now - 5);
    s.f.sup([stays.id], NaN);
    live(s.g, 5);
    expect(s.sits(stays)).toBe(false);
    s.f.sup([stays.id], Infinity);
    own(s.f).send(stays, 'idle', [s.h.x + 0.5, s.h.y + 6.5], '');
    live(s.g, 680);
    expect(s.sits(stays)).toBe(false);
  }, 60_000);

  it('at the table nothing is made, sold or spent; what falls due is owed, and paid later', () => {
    const s = evening();
    // (the counts are everybody's: a stranger whose own gear is worn would be mended at the Forge meanwhile)
    for (const x of s.g.s.agents) if (!s.of.includes(x)) s.g.sim.setOnline(x, false);
    const a = s.of[2];
    expect(s.f.body(a)!.act).toBe('craft');
    s.f.sup(s.of.slice(0, 12).map((x) => x.id), s.g.now + 300);
    live(s.g, 40);
    expect(s.sits(a)).toBe(true);
    const goods = () => JSON.stringify(s.of.slice(0, 12).map((x) => [x.gold, x.bag]));
    const was = goods();
    const booked = { ...s.n };
    step(s.g, a);
    live(s.g, 200);
    expect(goods()).toBe(was);
    expect(s.n).toEqual(booked);
    expect(s.f.body(a)!.owed!.craft).toBe(1);
    // (at the bench; or, when three are at it and the line is long, beside it like anybody else)
    live(s.g, 200, () => !s.f.body(a)!.owed!.craft);
    expect(s.f.body(a)!.owed!.craft).toBe(0);
    const atBench = s.g.s.agents.filter((x) => x !== a && s.f.body(x)?.at === 'workbench').length;
    if (s.f.body(a)!.at !== 'workbench') expect([s.f.body(a)!.apart, atBench]).toEqual([true, 3]);
    expect(s.n.crafts).toBe(booked.crafts + 1);
  }, 60_000);

  it('a gift to the pot is a place at the next supper, for an adventurer too', () => {
    const s = stage(4);
    const a = alone(s, 'idle', own(s.f).stalls[0]);
    a.bag = { fish_trout: 20 };
    s.f.r.chance = () => true;
    own(s.f).send(a, 'craft', bench(s, 'hearth'), '');
    own(s.g.sim).abstractAct = () => {};
    live(s.g, 60, () => (a.bag.fish_trout ?? 0) < 20);
    expect(s.g.s.town!.supper!.givers).toEqual([[a.id, a.name]]);
    const held = holdSupper(s.g, 5, s.g.now)!;
    expect(held.names).toEqual([a.name]);
    live(s.g, 40);
    const table = (s.f as unknown as { table: [number, number][] }).table;
    expect(table.some(([x, y]) => Math.hypot(a.x - x, a.y - y) < 0.6)).toBe(true);
  });
});
