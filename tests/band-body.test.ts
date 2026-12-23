// Ticket B1.5 (docs/design/realm-parties.md §4): src/game/realm/folk.ts: `errand` split in draw and go, BandBodies, orders at
// the top of `liveStep`, `second`, `company` (§2.2, §2.3), with FakeBand.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import type { Game, Monster } from '../src/game/game';
import type { Order } from '../src/game/realm/bandkit';
import type { Folk } from '../src/game/realm/folk';
import { COMPANY, type Act, type Body } from '../src/game/realm/folkkit';
import { spawnRealm2 } from '../src/game/regionals';
import { maxDurability } from '../src/game/repair';
import type { AgentState } from '../src/game/state';
import type { Station } from '../src/game/world';
import { FakeBand, audit, goods } from './band-kit';
import { peopled, plain } from './r2live-kit';

const DT = 0.05;
type XY = [number, number];
/** The bodies' and the Sim's own turns. */
type Own = {
  send(a: AgentState, act: Act, at: XY, yields: string): Body;
  company(): void;
  crowd(x: number, y: number): number;
  sendOne(on: readonly AgentState[], x: number, y: number): void;
  coarseStep(a: AgentState, step: number): void;
  benches: ReadonlyMap<Station['id'], XY[]>;
  stalls: XY[];
  held(c: unknown): number;
  desks: ReadonlyMap<Station['id'], unknown>;
  calls: ReadonlyMap<string, unknown>;
};
const own = (x: unknown) => x as Own;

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

/** `n` adventurers, all online and staying so; the player by the well; a company with nobody in it yet. */
function stage(n: number) {
  const g = peopled(n, { shared: true });
  const f = g.sim.folk as Folk;
  for (const a of g.s.agents) {
    a.quitAt = 1e12;
    g.sim.setOnline(a, true);
    g.sim.schedule(a, g.now + 1e9);
  }
  g.s.nextAgentAt = 1e12;
  const h = f.w.big.plan.hub('brindlehollow')!;
  [g.p.x, g.p.y] = [h.x + 0.5, h.y + 6.5];
  const band = (g.sim.band = new FakeBand());
  const [a] = g.s.agents;
  return { g, f, h, band, a };
}
type Stage = ReturnType<typeof stage>;

/** At a spot, live, sent on that errand. */
function put(s: Stage, a: AgentState, at: XY, act: Act, to: XY) {
  [a.x, a.y] = at;
  s.g.sim.grid.move(a);
  s.f.bodies.set(a.id, { act: 'idle', phase: 'go', x: a.x, y: a.y, way: [], until: 0, live: true, wait: 0, stuck: 0, yields: '', deaths: a.deaths });
  own(s.f).send(a, act, to, '');
}
/** As band.ts does at a yes, and at the parting. */
function join(s: Stage, a: AgentState) {
  s.f.join(a);
  s.band.mates.add(a.id);
}
function part(s: Stage, a: AgentState) {
  s.band.mates.delete(a.id);
  s.f.free(a);
}
/** Seconds of the bodies alone, until `done`; `each` before every tick. */
function live(s: Stage, seconds: number, done: () => boolean = () => false, each: () => void = () => {}) {
  for (let i = 0; i < seconds / DT && !done(); i++) {
    each();
    s.g.s.time += DT;
    s.f.tick(DT);
  }
}
const near = (a: { x: number; y: number }, [x, y]: readonly [number, number]) => Math.hypot(a.x - x, a.y - y);
/** Ground with common beasts, out of the town. */
function haunt(s: Stage): XY {
  const { x, y } = s.h;
  const sp = s.f.w.big.spawnersIn(x - 400, y - 400, x + 400, y + 400).filter((p) => p.kind !== 'elite' && near(p, [x, y]) > 120);
  sp.sort((p, q) => near(p, [x, y]) - near(q, [x, y]));
  const at = s.f.w.big.findPathLocal(sp[0].x, sp[0].y, sp[0].x + 1, sp[0].y, 50, 4) ? sp[0] : sp[1];
  return [at.x + 0.5, at.y + 0.5];
}

/** The step of the long runs (the whole realm ticks in them: at the bodies' own step they took over a minute). */
const LONG = 0.2;
/** Ten minutes of the whole realm with `a` out with the player: nothing is booked, whatever they are told. */
function tenMinutes(s: Stage, a: AgentState, each: () => void) {
  // rich, laden, their gear worn, a loan open: whatever could move would
  a.gold = 5000;
  a.bag = { ...a.bag, ore_copper: 40, kit_mend_1: 3, food_trout: 30 };
  for (const it of Object.values(a.gear)) if (it) it.dur = maxDurability(it) * 0.3;
  const friend = s.g.s.agents.at(-1)!;
  a.debt = { to: friend.id, gold: 400, lent: 400, t: s.g.now };
  join(s, a);
  const loan = vi.spyOn(s.g.sim.ties, 'debtTick');
  const seen = audit(s.g, a);
  for (let i = 0; i < 600 / LONG; i++) {
    each();
    s.g.invuln = 1e9;
    s.g.update(LONG);
    seen.check();
  }
  expect(seen.loose).toEqual([]);
  expect(Math.abs(seen.off())).toBeLessThan(0.01);
  expect(seen.books).toEqual([]);
  // (the others' lives went on, and the doors were tried: the rich pay their upkeep; the loan is looked at each step, paid back three times in ten)
  expect(seen.others()).toBeGreaterThan(20);
  expect(seen.through.upkeep).toBeGreaterThan(0);
  expect(loan.mock.calls.filter(([x]) => x === a).length).toBeGreaterThan(3);
  expect(s.band.has(a) && a.online).toBe(true);
  return seen;
}

describe('company: ten minutes of each phase, nothing booked (§2.2)', () => {
  it('coming: gold and goods move only by pay, upkeep, kit, food, ties and bonds', () => {
    const s = stage(12);
    put(s, s.a, [s.h.x + 0.5, s.h.y + 20.5], 'craft', own(s.f).benches.get('forge')![0]);
    // the player goes about the town: they are never done coming
    const spots = [own(s.f).stalls[0], own(s.f).benches.get('hearth')![0], own(s.f).benches.get('workbench')![0]];
    const o: Order = { do: 'to', at: [s.g.p.x, s.g.p.y], pace: 4 };
    s.band.orders.set(s.a.id, o);
    let met = 0;
    let i = 0;
    const seen = tenMinutes(s, s.a, () => {
      if (i++ % 200 === 0) [s.g.p.x, s.g.p.y] = spots[Math.floor(i / 200) % 3];
      o.at = [s.g.p.x, s.g.p.y];
      if (i % 200 === 199 && near(s.a, o.at) < 1.5) met++;
    });
    expect(met).toBeGreaterThan(12);
    expect(seen.through.killMonster).toBeUndefined();
  }, 240_000);

  it('walking: the same', () => {
    const s = stage(12);
    put(s, s.a, [s.g.p.x, s.g.p.y], 'trade', own(s.f).stalls[0]);
    const ends = [own(s.f).benches.get('forge')![0], own(s.f).stalls[0]];
    const o: Order = { do: 'walk', path: [], pace: 4 };
    s.band.orders.set(s.a.id, o);
    let legs = 0;
    tenMinutes(s, s.a, () => {
      [s.g.p.x, s.g.p.y] = [s.a.x, s.a.y];
      if (o.path.length) return;
      const [x, y] = ends[legs++ % 2];
      o.path = s.f.w.big.findPathLocal(s.a.x, s.a.y, Math.floor(x), Math.floor(y), 6000, 24)!;
    });
    expect(legs).toBeGreaterThan(20);
  }, 240_000);

  it('fighting: the same, and what they win is by their blows', () => {
    const s = stage(12);
    const at = haunt(s);
    s.a.xp.combat = xpForLevel(30);
    [s.g.p.x, s.g.p.y] = at;
    put(s, s.a, at, 'fight', at);
    const rt = s.g.sim.runtimeOf(s.a);
    let foe: Monster | null = null;
    let i = 0;
    const seen = tenMinutes(s, s.a, () => {
      if (s.a.hp < rt.stats.maxHp * 0.2) s.a.hp = rt.stats.maxHp;
      if (i++ % 5 || (foe && !foe.dead)) return;
      foe = null;
      for (const m of s.g.monsters) if (!m.dead && !m.elite && !m.boss && near(m, at) < 40 && (!foe || near(m, [s.a.x, s.a.y]) < near(foe, [s.a.x, s.a.y]))) foe = m;
      s.band.orders.set(s.a.id, foe ? { do: 'strike', m: foe } : { do: 'to', at, pace: 4 });
    });
    expect(seen.through.killMonster).toBeGreaterThan(5);
  }, 240_000);

  it('sitting at the Post\'s own door: the same', () => {
    const s = stage(12);
    const at = own(s.f).stalls[0];
    put(s, s.a, at, 'trade', at);
    s.band.orders.set(s.a.id, { do: 'sit' });
    tenMinutes(s, s.a, () => {});
    expect(near(s.a, at)).toBeLessThan(1);
  }, 240_000);

  it('waiting with nobody near: the same, and they stand still', () => {
    const s = stage(12);
    const at = haunt(s);
    put(s, s.a, at, 'fight', at);
    // (in the town, more than 100 tiles off)
    s.band.orders.set(s.a.id, { do: 'to', at: [s.g.p.x, s.g.p.y], pace: 4 });
    const far = new Set<string>();
    let i = 0;
    tenMinutes(s, s.a, () => {
      if (i++ > 20) far.add(`${s.a.x},${s.a.y},${s.f.live(s.a)}`);
    });
    expect([...far]).toHaveLength(1);
    expect([...far][0]).toContain('false');
  }, 240_000);
});

describe('company: the bodies\' side', () => {
  it('joining from a counter, its line, a stop: what they owe is booked once, unheard; their place is free, `paid` is cleared', () => {
    const s = stage(12);
    const forge = own(s.f).benches.get('forge')!;
    const desk = own(s.f).desks.get('forge')!;
    const five = s.g.s.agents.slice(0, 5);
    for (const a of s.g.s.agents.slice(5)) s.g.sim.setOnline(a, false);
    s.f.bodies.clear();
    five.forEach((a, i) => {
      plain(a);
      put(s, a, [s.h.x + 0.5, s.h.y + 12.5 + i], 'craft', forge[i]);
    });
    live(s, 40);
    expect(own(s.f).held(desk)).toBe(3);
    const atIt = five.filter((a) => s.f.body(a)!.at === 'forge');
    const inLine = five.filter((a) => s.f.body(a)!.phase === 'go');
    expect([atIt.length, inLine.length]).toEqual([3, 2]);
    const paid: [string, string, number, boolean][] = [];
    s.g.sim.payOwed = (a, kind, n, aloud) => void paid.push([a.id, kind, n, !!aloud]);
    // one at it, one in its line
    for (const a of [atIt[0], inLine[1]]) {
      paid.length = 0;
      s.f.owe(a, 'craft');
      s.f.owe(a, 'trade', 2);
      (s.f as unknown as { done: WeakMap<AgentState, number> }).done.set(a, 30);
      join(s, a);
      expect(paid).toEqual([[a.id, 'craft', 1, false], [a.id, 'trade', 2, false]]);
      expect(s.f.paid(a)).toBe(0);
      expect(s.f.body(a)).toMatchObject({ live: true, way: [] });
      expect([s.f.body(a)!.at, s.f.body(a)!.owed]).toEqual([undefined, undefined]);
      s.f.leave(a);
      expect(paid).toHaveLength(2);
      join(s, a);
    }
    expect(own(s.f).held(desk)).toBe(2);
    // the other in line walks up to the free place
    live(s, 20, () => s.f.body(inLine[0])!.at === 'forge');
    expect(s.f.body(inLine[0])!.at).toBe('forge');
    // at a stop on the way to the Post
    const b = atIt[1];
    for (const it of Object.values(b.gear)) if (it) it.dur = maxDurability(it) * 0.6;
    put(s, b, [s.h.x + 0.5, s.h.y + 12.5], 'trade', own(s.f).stalls[0]);
    live(s, 40, () => s.f.body(b)!.at === 'forge');
    expect(s.f.body(b)!.at).toBe('forge');
    paid.length = 0;
    s.f.owe(b, 'trade');
    join(s, b);
    expect(paid).toEqual([[b.id, 'trade', 1, false]]);
    const at: XY = [b.x, b.y];
    live(s, 30);
    expect(paid).toHaveLength(1);
    expect(near(b, at)).toBeLessThan(1);
  });

  it('each order is obeyed: walk at its pace, to, strike, eat, sit, stand', () => {
    const s = stage(4);
    const { a, band } = s;
    for (const o of s.g.s.agents.slice(1)) s.g.sim.setOnline(o, false);
    const at = haunt(s);
    [s.g.p.x, s.g.p.y] = at;
    // (the ground's beasts wake)
    for (let i = 0; i < 40; i++) ((s.g.invuln = 1e9), s.g.update(DT));
    put(s, a, at, 'fight', at);
    join(s, a);
    const rt = s.g.sim.runtimeOf(a);
    // walk: at its pace, whatever they wear
    let end: XY | null = null;
    for (let k = 0; k < 16 && !end; k++) {
      const t: XY = [Math.floor(at[0] + 10 * Math.cos(k)), Math.floor(at[1] + 10 * Math.sin(k))];
      if (s.f.straight(a, t)) end = t;
    }
    const path = s.f.straight(a, end!)!;
    let long = 0;
    let [px, py] = at;
    for (const [x, y] of path) ((long += Math.hypot(x + 0.5 - px, y + 0.5 - py)), ([px, py] = [x + 0.5, y + 0.5]));
    for (const pace of [4, 6]) {
      [a.x, a.y] = at;
      band.orders.set(a.id, { do: 'walk', path: path.map((t) => [...t] as XY), pace });
      const t0 = s.g.now;
      live(s, 20, () => near(a, [px, py]) < 0.01);
      expect((s.g.now - t0) / (long / pace), `${pace}`).toBeGreaterThan(0.95);
      expect((s.g.now - t0) / (long / pace), `${pace}`).toBeLessThan(1.35);
    }
    // stand, sit: where they are
    for (const o of ['stand', 'sit'] as const) {
      band.orders.set(a.id, { do: o });
      live(s, 5);
      expect(near(a, [px, py])).toBeLessThan(0.01);
    }
    // to: back, and after it when it moves
    band.orders.set(a.id, { do: 'to', at, pace: 4 });
    live(s, 20, () => near(a, at) < 0.8);
    expect(near(a, at)).toBeLessThan(0.8);
    band.orders.set(a.id, { do: 'to', at: [px, py], pace: 4 });
    live(s, 20, () => near(a, [px, py]) < 0.8);
    expect(near(a, [px, py])).toBeLessThan(0.8);
    // strike: that one, nobody else, until it is down
    const m = s.g.monsters.filter((x) => !x.dead && !x.elite && !x.boss).sort((x, y) => near(x, [a.x, a.y]) - near(y, [a.x, a.y]))[0];
    expect(m).toBeTruthy();
    a.xp.combat = xpForLevel(60);
    rt.stats.dmg = m.hp / 2.5;
    band.orders.set(a.id, { do: 'strike', m });
    const kills = a.kills;
    live(s, 60, () => m.dead, () => (a.hp = rt.stats.maxHp));
    expect(m.dead).toBe(true);
    expect([...m.contrib.keys()]).toEqual([a.id]);
    expect(a.kills).toBe(kills + 1);
    live(s, 1);
    expect(rt.target).toBeNull();
    // eat: only when hurt, and no more than they need
    a.bag = { food_trout: 50 };
    a.hp = rt.stats.maxHp;
    band.orders.set(a.id, { do: 'eat' });
    live(s, 1);
    expect(a.bag.food_trout).toBe(50);
    a.hp = rt.stats.maxHp * 0.3;
    live(s, 1);
    expect(a.bag.food_trout).toBeLessThan(50);
    expect(a.bag.food_trout).toBeGreaterThan(20);
    expect(a.hp).toBeGreaterThan(rt.stats.maxHp * 0.44);
  });

  it('a mark on the ground: whatever they were told but to fight, they step off it and go back after; one who does not fight leaves a banner be', () => {
    const s = stage(4);
    const { a, band, g } = s;
    for (const o of g.s.agents.slice(1)) g.sim.setOnline(o, false);
    const at = haunt(s);
    [g.p.x, g.p.y] = at;
    const { stats } = g.sim.runtimeOf(a);
    /** `seconds` beside the player, whom one of that kind is after; `each` tick. */
    const facing = (id: string, seconds: number, o: Order, each: (m: Monster) => void) => {
      put(s, a, at, 'fight', at);
      join(s, a);
      g.sim.runtimeOf(a).path = [];
      band.orders.set(a.id, o);
      const m = spawnRealm2(g, id, at[0] + 3, at[1]);
      for (let i = 0; i < seconds / DT; i++) {
        [g.p.x, g.p.y] = at;
        g.invuln = 1e9;
        m.target = g.actor.ref;
        m.hp = m.maxHp;
        a.hp = stats.maxHp;
        g.monsters = [m];
        g.update(DT);
        each(m);
      }
      // (what it laid goes with it)
      m.dead = true;
      part(s, a);
    };
    for (const o of [{ do: 'eat' }, { do: 'to', at, pace: 4 }] as Order[]) {
      // [deep inside, out of it or at its line, where the runner trips over them] as each circle is over
      const burnt = [0, 0];
      let ring: Monster['ring'];
      let back = 0;
      facing('ashrunner', 60, o, (m) => {
        if (ring && !m.ring) burnt[near(a, [ring.x, ring.y]) <= ring.r - 0.7 ? 0 : 1]++;
        ring = m.ring;
        if (!ring && near(a, at) < 1.5) back++;
      });
      // (three in four are noticed)
      expect(burnt[1], o.do).toBeGreaterThan(burnt[0]);
      if (o.do === 'to') expect(back).toBeGreaterThan(100);
    }
    let up = 0;
    facing('ashbanner_vell', 30, { do: 'stand' }, (m) => {
      if (!m.banner || g.now < m.banner.up) return;
      up++;
      expect(near(a, at)).toBeLessThan(0.1);
    });
    expect(up).toBeGreaterThan(100);
  });

  it('what a mate fought does not forget them when they turn away', () => {
    const s = stage(4);
    const at = haunt(s);
    [s.g.p.x, s.g.p.y] = at;
    for (let i = 0; i < 40; i++) ((s.g.invuln = 1e9), s.g.update(DT));
    put(s, s.a, at, 'fight', at);
    join(s, s.a);
    const m = s.g.monsters.find((x) => !x.dead && !x.elite && !x.boss)!;
    s.band.orders.set(s.a.id, { do: 'strike', m });
    live(s, 0.1);
    m.target = s.a.id;
    s.band.orders.set(s.a.id, { do: 'to', at, pace: 4 });
    live(s, 1);
    expect(s.g.sim.runtimeOf(s.a).target).toBeNull();
    expect(m.target).toBe(s.a.id);
    part(s, s.a);
    // (at the parting nothing is left in hand)
    expect(s.f.body(s.a)!.act).toBe('trade');
  });

  it('drawn: the same errand until they set out for it; stay: they set out for nothing; idle: §2.1\'s bars of the body', () => {
    const s = stage(24);
    const { f } = s;
    // each to a counter's work that is just over
    const folk = s.g.s.agents;
    folk.forEach((a, i) => {
      plain(a);
      put(s, a, [s.h.x + 0.5 + (i % 6) - 3, s.h.y + 8.5 + Math.floor(i / 6)], 'idle', [s.h.x + 0.5 + (i % 6) - 3, s.h.y + 8.5 + Math.floor(i / 6)]);
    });
    live(s, 5);
    const drawn = new Map(folk.map((a) => [a, f.drawn(a)]));
    const spots = new Map(folk.map((a) => [a, f.body(a)!]));
    for (const a of folk) {
      expect(f.drawn(a)).toBe(drawn.get(a));
      expect(!!f.drawn(a).at).toBe(['fight', 'gather'].includes(f.drawn(a).act));
      expect(f.idle(a), a.name).toBe(true);
      f.stay(a, s.g.now + 35);
      f.body(a)!.until = s.g.now + 1;
    }
    live(s, 34);
    // (nobody has set out, not even for company)
    own(f).sendOne(folk, s.g.p.x + 300, s.g.p.y);
    for (const a of folk) expect([f.body(a), f.drawn(a)], a.name).toEqual([spots.get(a), drawn.get(a)]);
    live(s, 4);
    for (const a of folk) {
      const d = drawn.get(a)!;
      expect(f.body(a), a.name).not.toBe(spots.get(a));
      expect(f.body(a)!.act, a.name).toBe(d.act);
      if (d.at) expect([f.body(a)!.x, f.body(a)!.y]).toEqual(d.at);
      expect(f.body(a)!.yields).toBe(d.yields);
    }
    // one who had set out for a ground stands in the street while a player is told of them, then goes on
    const out = folk.find((a) => f.body(a)!.act === 'fight' || f.body(a)!.act === 'gather')!;
    expect(out).toBeTruthy();
    expect(f.idle(out)).toBe(true);
    f.stay(out, s.g.now + 10);
    live(s, 1);
    const at: XY = [out.x, out.y];
    const body = f.body(out);
    live(s, 8.5);
    expect(near(out, at)).toBe(0);
    live(s, 5);
    expect(near(out, at)).toBeGreaterThan(5);
    expect(f.body(out)).toBe(body);
    // not idle: at work on a ground, out of the town, called to the supper, with somebody, logged off
    const [a, b, c, d] = folk.filter((x) => x !== out);
    for (const x of [a, b, c, d]) put(s, x, [s.h.x + 0.5, s.h.y + 8.5], 'idle', [s.h.x + 0.5, s.h.y + 8.5]);
    expect([a, b, c, d].every((x) => f.idle(x))).toBe(true);
    f.body(a)!.act = 'gather';
    f.body(a)!.phase = 'work';
    [b.x, b.y] = haunt(s);
    f.sup([c.id], s.g.now + 300);
    join(s, d);
    expect([a, b, c, d].map((x) => f.idle(x))).toEqual([false, false, false, false]);
    s.g.sim.setOnline(out, false);
    expect(f.idle(out)).toBe(false);
  });

  it('parting: a trade, on foot from where they stand, then the stored errand', () => {
    for (const act of ['gather', 'trade'] as const) {
      const s = stage(4);
      const { a, f } = s;
      for (const o of s.g.s.agents.slice(1)) s.g.sim.setOnline(o, false);
      plain(a);
      put(s, a, [s.h.x + 0.5, s.h.y + 8.5], 'idle', [s.h.x + 0.5, s.h.y + 8.5]);
      const d = f.drawn(a);
      Object.assign(d, act === 'gather' ? { act, at: haunt(s), yields: 'ore_copper' } : { act, at: null, yields: '' });
      join(s, a);
      const from: XY = [s.h.x + 0.5, s.h.y + 30.5];
      [a.x, a.y] = from;
      live(s, 2);
      expect(f.drawn(a)).toBe(d);
      let visits = 0;
      s.g.sim.tradeAtPost = () => void visits++;
      part(s, a);
      expect(f.body(a)).toMatchObject({ act: 'trade', phase: 'go' });
      expect(near(a, from)).toBeLessThan(1);
      let most = 0;
      let last: XY = [a.x, a.y];
      live(s, 90, () => f.body(a)!.phase === 'work', () => {
        most = Math.max(most, near(a, last));
        last = [a.x, a.y];
        expect(visits).toBe(0);
      });
      // (a step a tick: nobody is moved there)
      expect(most).toBeLessThan(0.5);
      expect(f.body(a)!.at).toBe('market');
      expect(visits).toBe(1);
      const sold = f.body(a);
      live(s, 90, () => f.body(a) !== sold);
      if (act === 'gather') expect(f.body(a)).toMatchObject({ act, x: d.at![0], y: d.at![1], yields: 'ore_copper' });
      // (a trade was stored: that was it, the next is a new one)
      else expect(f.drawn(a)).not.toBe(d);
    }
  });

  it('logging off: they just log off, and come back to a new life', () => {
    const s = stage(4);
    const { a, f } = s;
    put(s, a, [s.h.x + 0.5, s.h.y + 8.5], 'idle', [s.h.x + 0.5, s.h.y + 8.5]);
    const d = f.drawn(a);
    join(s, a);
    const had = goods(a);
    s.g.sim.setOnline(a, false);
    expect(s.band.log).toContainEqual(['gone', a.id]);
    expect([f.body(a), goods(a)]).toEqual([undefined, had]);
    // (told of a parting after it: nothing)
    part(s, a);
    expect(f.body(a)).toBeUndefined();
    s.g.sim.setOnline(a, true);
    live(s, 2);
    expect(f.body(a)).toBeTruthy();
    expect(f.drawn(a)).not.toBe(d);
  });

  it('one who fell wakes at home and does nothing else while they are still counted; a body lost is made again', () => {
    const s = stage(4);
    const { a, f } = s;
    const at = haunt(s);
    [s.g.p.x, s.g.p.y] = at;
    put(s, a, at, 'fight', at);
    join(s, a);
    s.band.orders.set(a.id, { do: 'to', at, pace: 4 });
    a.deaths++;
    live(s, 1.1);
    expect(near(a, [s.h.x, s.h.y])).toBeLessThan(60);
    const home: XY = [a.x, a.y];
    f.bodies.delete(a.id);
    live(s, 5);
    expect(f.body(a)).toMatchObject({ live: false, deaths: a.deaths });
    expect(near(a, home)).toBe(0);
  });

  it('a mate is never called to the supper, nor sent as company, nor counted among the 4 and the 14', () => {
    const s = stage(20);
    const { f, g } = s;
    const at = haunt(s);
    [g.p.x, g.p.y] = at;
    const folk = g.s.agents;
    // everybody stands by the player; the rest of the realm is nobody
    for (const a of folk) put(s, a, at, 'idle', at);
    const sent: string[] = [];
    own(f).sendOne = (_on, x) => void sent.push(`${x}`);
    own(f).company();
    expect([sent.length, own(f).crowd(...at)]).toEqual([0, folk.length]);
    // all but three are out with players
    for (const a of folk.slice(COMPANY - 1)) join(s, a);
    own(f).company();
    expect([sent.length, own(f).crowd(...at)]).toEqual([1, COMPANY - 1]);
    // (one far away and fit for it is not sent, being out)
    delete (f as unknown as Record<string, unknown>).sendOne;
    const [a] = folk.slice(-1);
    for (const o of folk) if (o !== a) g.sim.setOnline(o, false);
    a.xp.combat = xpForLevel(Math.max(1, f.w.bandAt(...at)[0]));
    [a.x, a.y] = [s.h.x + 0.5, s.h.y + 8.5];
    f.body(a)!.live = false;
    const body = f.body(a);
    own(f).sendOne([a], ...at);
    expect(f.body(a)).toBe(body);
    s.band.mates.delete(a.id);
    body!.x = a.x;
    body!.y = a.y;
    own(f).sendOne([a], ...at);
    expect(f.body(a)).not.toBe(body);
    // the supper
    join(s, a);
    f.sup([a.id], g.now + 300);
    expect(own(f).calls.size).toBe(0);
  });

  it('without a company, or with nobody in one, a seed\'s hour is the same', () => {
    const hour = (band: FakeBand | null) => {
      const g: Game = peopled(8, { shared: true });
      g.sim.band = band;
      for (let i = 0; i < 3600 / 0.5; i++) g.update(0.5);
      return JSON.stringify(g.s, (k, v) => (k === 'tele' ? undefined : v));
    };
    expect(hour(new FakeBand())).toBe(hour(null));
  }, 300_000);
});
