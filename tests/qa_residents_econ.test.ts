// QA, residents of the starting town, part 3: the town's life and economy on the whole (docs/design/town/people.md §3, §5, §6).
import { describe, expect, it } from 'vitest';
import { MARK_IDS, MARKS } from '../src/data/townsfolk';
import type { Game } from '../src/game/game';
import type { Folk } from '../src/game/realm/folk';
import type { Act, Body } from '../src/game/realm/folkkit';
import { KIT_IDS, kitFor, lowestDurFrac, maxDurability } from '../src/game/repair';
import type { AgentState } from '../src/game/state';
import { markGive, markWear, newTown, stageOf } from '../src/game/townwork';
import type { Station } from '../src/game/world';
import { peopled } from './r2live-kit';

const DT = 0.05;
type Own = {
  coarseStep(a: AgentState, step: number): void;
  send(a: AgentState, act: Act, at: [number, number], yields: string): Body;
  benches: ReadonlyMap<Station['id'], [number, number][]>;
  payOwed(a: AgentState, kind: string, n: number, aloud?: boolean): void;
  guilds: { list: { bank?: number }[] };
};
const own = (x: unknown) => x as Own;

/** One adventurer alone in the realm, twenty tiles from the well; the player by the well, or far from everybody. */
function one(near: boolean) {
  const g = peopled(4);
  const f = g.sim.folk as Folk;
  const h = f.w.big.plan.hub('brindlehollow')!;
  const [a, ...rest] = g.s.agents;
  for (const x of g.s.agents) {
    x.quitAt = 1e12;
    g.sim.setOnline(x, x === a);
    g.sim.schedule(x, g.now + 1e9);
  }
  g.s.nextAgentAt = 1e12;
  expect(rest.every((x) => !x.online)).toBe(true);
  [g.p.x, g.p.y] = near ? [h.x + 0.5, h.y + 6.5] : [8.5, 8.5];
  f.bodies.clear();
  [a.x, a.y] = [h.x + 0.5, h.y + 20.5];
  a.bag = {};
  a.gold = 5000;
  g.sim.grid.move(a);
  f.bodies.set(a.id, { act: 'idle', phase: 'go', x: a.x, y: a.y, way: [], until: 0, live: near, wait: 0, stuck: 0, yields: '', deaths: a.deaths });
  return { g, f, h, a };
}
function live(g: Game, seconds: number, done: () => boolean) {
  for (let i = 0; i < seconds / DT && !done(); i++) {
    g.s.time += DT;
    g.sim.folk!.tick(DT);
  }
}

describe('mending kits', () => {
  // people.md §3: "Upkeep, mending kits, ties, sessions, guilds | as today | as today". Before P8 every step tried the kit in
  // the pack before the smith; now the arrival in town asks the smith alone, at 75%, so the kits stay in the pack
  // (used 41 and 47% less over hours 7 to 36, two seeds, unwatched).
  for (const near of [false, true])
    it(`one who comes into town with worn gear and a kit worth using uses the kit first (${near ? 'watched' : 'unwatched'})`, () => {
      const { g, f, a } = one(near);
      for (const it of Object.values(a.gear)) if (it) it.dur = maxDurability(it) * 0.55;
      expect(lowestDurFrac(a.gear)).toBeLessThan(0.6);
      const kit = kitFor(a.gear);
      a.bag[kit] = 1;
      for (const k of KIT_IDS) a.beliefs[k] = 0.1;
      own(f).send(a, 'craft', own(f).benches.get('forge')![0], '');
      live(g, 90, () => f.body(a)!.phase === 'work');
      expect(lowestDurFrac(a.gear)).toBeGreaterThan(0.55);
      expect(a.bag[kit] ?? 0).toBe(0);
    });
});

describe('what held', () => {
  it('killed on the way to a counter: what was owed is booked within a second or so, once', () => {
    const { g, f, a } = one(true);
    const got: string[] = [];
    const sim = own(g.sim);
    const pay = sim.payOwed.bind(g.sim);
    sim.payOwed = (x, kind, n, aloud) => {
      if (n > 0 && !aloud) got.push(`${kind} ${n}`);
      if (aloud) return pay(x, kind, n, aloud);
    };
    own(f).send(a, 'craft', own(f).benches.get('workbench')![0], '');
    f.owe(a, 'craft');
    f.owe(a, 'trade');
    f.owe(a, 'self', 0.5);
    a.deaths++;
    live(g, 1.2, () => false);
    f.payAll();
    f.leave(a);
    expect(got).toEqual(['craft 1', 'trade 1', 'self 0.5']);
  });

  it('ten minutes watched, the whole population: every coin is in a purse, a bid, a guild chest or the ledger', () => {
    const g = peopled(320);
    const h = (g.sim.folk as Folk).w.big.plan.hub('brindlehollow')!;
    [g.p.x, g.p.y] = [h.x + 0.5, h.y + 6.5];
    const m = g.s.market;
    const sum = (o: Record<string, number>) => Object.values(o).reduce((s, v) => s + v, 0);
    const rest = () =>
      g.p.gold +
      g.s.agents.reduce((s, a) => s + a.gold, 0) +
      m.orders.reduce((s, o) => s + (o.side === 'buy' ? o.price * o.qty : 0), 0) +
      own(g.sim).guilds.list.reduce((s, x) => s + (x.bank ?? 0), 0) +
      m.taxCollected -
      sum(g.s.ledger.goldIn) +
      sum(g.s.ledger.goldOut);
    const before = rest();
    for (let i = 0; i < 600 / DT; i++) {
      g.p.hp = 1e9;
      g.update(DT);
    }
    expect(Math.abs(rest() - before)).toBeLessThan(0.01);
    for (const a of g.s.agents) {
      expect(a.gold).toBeGreaterThanOrEqual(-1e-6);
      for (const k in a.bag) expect(a.bag[k], k).toBeGreaterThan(0);
    }
  }, 60_000);

  it('marks: whole to worn in ten played days and to the floor in twenty; adventurers give half of each day back at most', () => {
    for (const id of MARK_IDS) {
      const alone = newTown();
      markWear(alone, 0);
      const { whole } = MARKS[id];
      expect(markGive(alone, id, 999, 'folk', true, 0)).toBe(whole / 3);
      markGive(alone, id, 999, 'Player', false, 0);
      const both = structuredClone(alone);
      for (let day = 1; day <= 20; day++) {
        markWear(alone, day);
        markWear(both, day);
        markGive(both, id, 999, 'folk', true, day);
        if (day === 9) expect(stageOf(id, alone.marks[id].pts)).toBe(2);
        if (day === 10) expect(stageOf(id, alone.marks[id].pts)).toBe(1);
      }
      expect(alone.marks[id].pts).toBeCloseTo(whole / 3, 6);
      expect(both.marks[id].pts).toBeLessThanOrEqual(whole - (20 * whole) / 60 + 1 + 1e-6);
      expect(both.marks[id].pts).toBeGreaterThanOrEqual((whole * 2) / 3 - 1 - 1e-6);
    }
  });
});
