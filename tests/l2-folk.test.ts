// L2, the realm's first morning (what QA found at the launch gate): a click on a door is the door's, talk of what is
// closed, the goals counted, a first arrival; and the adventurers in the streets of a drawn town. The road to Sallowmere is in qa_launch.test.ts and realm2content.test.ts.
import { describe, expect, it } from 'vitest';
import { THREADS } from '../src/data/chatbank';
import { MATERIALS } from '../src/data/items';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { REALM2_MONSTERS, MONSTERS } from '../src/data/monsters';
import { ChatDirector, type ChatHost } from '../src/game/chatdirector';
import { Game } from '../src/game/game';
import { goalCount, justArrived } from '../src/game/goalmarker';
import { GOALS, REALM_CLOSED_GOALS } from '../src/game/goals';
import { pickAgent } from '../src/game/profile';
import { restore } from '../src/game/repair';
import { startFolk, type Folk } from '../src/game/realm/folk';
import type { Act, Body } from '../src/game/realm/folkkit';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { GROUNDS, townOf } from '../src/game/realm/town';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { newHoverHit, pickHover } from '../src/render/hover';
import { peopled } from './r2live-kit';

describe('a click on a door', () => {
  it('on the realm opens the station whoever stands there, at every station; beside the door, or off it, the adventurer', () => {
    const g = peopled(3);
    g.monsters.length = 0;
    const [a, ...rest] = g.s.agents;
    for (const b of rest) b.online = false;
    a.online = true;
    expect(g.world.stations.length).toBeGreaterThan(8);
    // (the croft's station is an open yard, not a door: S3.5b, below)
    for (const s of g.world.stations.filter((q) => q.id !== 'homestead')) {
      a.x = s.x + 0.5;
      a.y = s.y + 0.5;
      for (const [x, y] of [[a.x, a.y - 0.4], [a.x, a.y + 0.1], [s.bx + s.w / 2, s.by + s.h - 0.5]]) {
        expect(pickAgent(g, x, y), s.id).toBeNull();
        expect(pickHover(g, x, y, newHoverHit()).obj, s.id).toBe(s);
      }
      g.clickWorld(a.x, a.y - 0.4);
      expect(g.action, s.id).toMatchObject({ type: 'station', station: s });
    }
    // two tiles in front of the forge, and beside its door
    const f = g.world.stations.find((s) => s.id === 'forge')!;
    for (const [x, y] of [[f.x + 0.5, f.y + 2.5], [f.x + 1.5, f.y + 0.5]]) {
      a.x = x;
      a.y = y;
      expect(pickAgent(g, x, y - 0.4)).toBe(a);
      expect(pickHover(g, x, y - 0.4, newHoverHit()).obj).toBe(a);
    }
    // and in the croft's yard: open ground; its fence is the croft's
    const c = g.world.croft!;
    a.x = c.gx + 0.5;
    a.y = c.by + 4.5;
    expect(pickAgent(g, a.x, a.y - 0.4)).toBe(a);
    a.x = c.bx + 0.5;
    expect(pickAgent(g, a.x, a.y - 0.4)).toBeNull();
  });

  it('in the solo game it is the adventurer, as before', () => {
    const g = new Game(newGame('Tester', 1));
    g.monsters.length = 0;
    const s = g.world.stations.find((q) => q.id === 'forge')!;
    const a = g.s.agents[0];
    for (const b of g.s.agents) b.online = b === a;
    a.x = s.x + 0.5;
    a.y = s.y + 0.5;
    expect(pickAgent(g, a.x, a.y - 0.4)).toBe(a);
  });
});

describe('talk of what is closed on the realm', () => {
  it('a boss, a colossus, teaming up are closed; no monster met there is, and no good but what the rifts and stairs give', () => {
    for (const t of ['the next boss is mine, you will see', 'that boss was nasty', 'two bosses tonight', 'the colossi wake', 'raiders at my warren', '{p}, still want to team up some day?']) expect(CLOSED_TALK.test(t), t).toBe(true);
    for (const n of [...MATERIALS.map((m) => m.name).filter((n) => !/^(Rift|Colossus) /.test(n)), ...MONSTERS.map((m) => m.name), ...REALM2_MONSTERS.map((m) => m.name)]) expect(CLOSED_TALK.test(`${n} for sale`), n).toBe(false);
    // (S3.5b: the crofts are open there; what the solo wood and roads have is not)
    for (const t of ["{p}'s croft smells of honey", 'picked up some eggs at the croft gate']) expect(CLOSED_TALK.test(t), t).toBe(false);
    expect(CLOSED_TALK.test('You can hear the whole Greenwood from your fence.')).toBe(true);
  });

  it('a talk between two with one closed turn is never begun: no answer is left hanging', () => {
    const said: string[] = [];
    let now = 1e6;
    let k = 0;
    const host: ChatHost = { get now() { return now; }, quiet: false, pick: (x) => x[k++ % x.length], range: (a) => a, chance: () => true, queue: (_f, t) => void said.push(t), closed: (t) => CLOSED_TALK.test(t) };
    const d = new ChatDirector(host);
    const [a, b] = peopled(2).s.agents;
    a.online = b.online = true;
    for (let i = 0; i < 40; i++) {
      a.lastChat = b.lastChat = 0;
      now += 5000;
      d.thread('bond', a, b);
    }
    const shut = THREADS.bond.threads.filter((t) => t.some((l) => CLOSED_TALK.test(l)));
    expect(shut.length).toBe(2);
    expect(said.length).toBeGreaterThan(20);
    for (const l of shut.flat()) expect(said).not.toContain(l.split('{p}').join(b.name));
    expect(said).not.toContain('sure, just whistle');
  });
});

describe('the goals panel and a first arrival', () => {
  it('the realm counts the goals it can give; solo counts them all', () => {
    const open = GOALS.length - REALM_CLOSED_GOALS.size;
    expect(goalCount([], true)).toEqual({ done: 0, of: open });
    expect(goalCount(['chop', 'slime', 'stair'], true)).toEqual({ done: 2, of: open });
    expect(goalCount(GOALS.map((x) => x.id), true)).toEqual({ done: open, of: open });
    expect(goalCount(['chop', 'slime', 'stair'], false)).toEqual({ done: 3, of: GOALS.length });
  });

  it('a character who has done nothing yet has just arrived; one deed later they have not', () => {
    const p = newGame('Wick', 1).player;
    expect(justArrived(p)).toBe(true);
    for (const s of ['gathered', 'kills', 'deaths'] as const) expect(justArrived({ ...p, stats: { ...p.stats, [s]: 1 } })).toBe(false);
    expect(justArrived({ ...p, goalsDone: ['chop'] })).toBe(false);
    // (nor when they come back, having only looked round: the greeting is said once)
    expect(justArrived({ ...p, stats: { ...p.stats, playSeconds: 3 } })).toBe(false);
  });
});

// ------------------------------------------------------------------ a drawn town's adventurers (town ticket 6)

/** The bodies' own private turns. */
type Turns = {
  errand(a: AgentState): Body;
  send(a: AgentState, act: Act, at: [number, number], yields: string): Body;
  stall(a: AgentState): [number, number];
  bound: WeakMap<Body, object>;
  turnOf: WeakMap<Body, number>;
  stalls: [number, number][];
};
const turns = (f: Folk) => f as unknown as Turns;
const DT = 0.05;
/** `n` adventurers of seed 1122, all online and staying so. */
function folk(n: number, seed = 1122) {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Probe', seed), seed, cfg, buildHarnessWorld(cfg));
  g.wallClock = () => 1_800_000_000_000;
  const f = startFolk(g, n);
  g.s.agents.forEach((a, i) => {
    a.quitAt = 1e12;
    g.sim.setOnline(a, i < n);
    g.sim.schedule(a, g.now + 1e9);
  });
  g.s.nextAgentAt = 1e12;
  return { g, f };
}
/** Seconds of the bodies alone; `each` once a second. */
function live(g: Game, f: Folk, seconds: number, each?: () => void) {
  for (let i = 1; i <= seconds / DT; i++) {
    g.s.time += DT;
    f.tick(DT);
    if (each && i % 20 === 0) each();
  }
}
/** At each counter: how many stand at work about its door, and how many are in its line. */
function counters(g: Game, f: Folk) {
  const at = new Map<object, { work: number; line: number }>();
  for (const a of g.sim.online()) {
    const b = f.body(a);
    const c = b && turns(f).bound.get(b);
    if (!c) continue;
    const n = at.get(c) ?? { work: 0, line: 0 };
    at.set(c, n);
    if (turns(f).turnOf.get(b!)) n.line++;
    else if (b!.phase === 'work') n.work++;
  }
  return [...at.values()];
}

describe('the adventurers of a drawn town', () => {
  const town = townOf('brindlehollow')!;
  const PAVED = ['cobble', 'sett', 'earth', 'gravel', 'steps', 'plank'];

  it('come home to the paving by a meeting spot: never a seat, a door or a stand, always reachable, two rolls a time', () => {
    const { g, f } = folk(8);
    const h = f.w.big.plan.hub('brindlehollow')!;
    const { seats, plots, props, meet } = town.plan;
    const kept = [...Object.values(seats).flatMap((s) => [...s.work, s.rain, ...s.dusk, ...(s.night ? [s.night] : [])]), ...plots.flatMap((p) => (p.door ? [p.door] : [])), ...props.flatMap((p) => (p.stand ? [p.stand] : []))];
    const no = new Set(kept.map(([x, y]) => `${x},${y}`));
    let rolls = 0;
    const next = f.r.next.bind(f.r);
    f.r.next = () => (rolls++, next());
    const seen = new Set<string>();
    const a = g.s.agents[0];
    for (let i = 0; i < 200; i++) {
      // (every other time with its bodies all about: the rolls are the same)
      if (i === 100) f.bodies.clear();
      rolls = 0;
      const [x, y] = f.home(a);
      expect(rolls).toBe(2);
      const dx = Math.floor(x) - h.x;
      const dy = Math.floor(y) - h.y;
      expect(PAVED).toContain(GROUNDS[town.cell(dx, dy)]);
      expect(no.has(`${dx},${dy}`), `${dx},${dy}`).toBe(false);
      expect(Object.values(meet).some(([mx, my]) => Math.max(Math.abs(mx - dx), Math.abs(my - dy)) <= 2)).toBe(true);
      expect(g.world.walkable(Math.floor(x), Math.floor(y))).toBe(true);
      seen.add(`${x},${y}`);
    }
    expect(seen.size).toBeGreaterThan(60);
    const from = f.w.startAt;
    for (const k of seen) {
      const [x, y] = k.split(',').map(Number);
      expect(g.world.findPath(from.x, from.y, x, y, 20000), k).not.toBeNull();
    }
  });

  it('three trade at the market door, three wait by the nearest meeting spot and walk up in the order they came, the others trade at a meeting spot', () => {
    const { g, f } = folk(8);
    const t = turns(f);
    const h = f.w.big.plan.hub('brindlehollow')!;
    const [mx, my] = town.plan.meet.cartmarket;
    f.bodies.clear();
    const list = g.sim.online().slice(0, 8);
    // (all eight at the door's ground at once, their errand the market)
    // (their gear sound: who has worn gear goes by the Forge first, townacts.test.ts)
    for (const a of list) {
      for (const it of Object.values(a.gear)) if (it) restore(it);
      const at = t.stall(a);
      [a.x, a.y] = at;
      t.send(a, 'trade', at, '');
    }
    const first = new Map<string, Body>(list.map((a) => [a.id, f.body(a)!]));
    // (each one's number in the line, and the numbers in the order they were called up)
    const number = new Map<string, number>();
    const called: number[] = [];
    const served = new Set<string>();
    let apart = 0;
    live(g, f, 300, () => {
      const up: number[] = [];
      for (const a of list) {
        const b = f.body(a)!;
        if (b !== first.get(a.id)) continue;
        const n = t.turnOf.get(b);
        if (n) {
          number.set(a.id, n);
          expect(b.phase).toBe('go');
          expect(Math.max(Math.abs(Math.floor(b.x) - h.x - mx), Math.abs(Math.floor(b.y) - h.y - my))).toBeLessThanOrEqual(2);
          continue;
        }
        if (n === 0 && number.has(a.id)) {
          up.push(number.get(a.id)!);
          number.delete(a.id);
        }
        if (b.phase === 'work' && !served.has(a.id)) {
          served.add(a.id);
          if (b.apart) apart++;
          expect(t.stalls.some(([x, y]) => x === b.x && y === b.y)).toBe(!b.apart);
          if (b.apart) expect(Object.values(town.plan.meet).some(([x, y]) => Math.max(Math.abs(Math.floor(b.x) - h.x - x), Math.abs(Math.floor(b.y) - h.y - y)) <= 2)).toBe(true);
        }
      }
      called.push(...up.sort((x, y) => x - y));
      for (const c of counters(g, f)) expect(c.work).toBeLessThanOrEqual(3);
    });
    expect(served.size).toBe(8);
    expect(called).toEqual([1, 2, 3]);
    expect(apart).toBe(2);
  });

  it('forty over twenty minutes: never more than three at a counter, none stuck, as many errands as before the plan', () => {
    let errands = 0;
    let waited = 0;
    for (const seed of [1122, 7, 42, 99, 2024, 5]) {
      const { g, f } = folk(40, seed);
      const errand = turns(f).errand.bind(f);
      turns(f).errand = (a) => (errands++, errand(a));
      const still = new Map<string, { b: Body; x: number; y: number; n: number }>();
      const line = new Map<Body, number>();
      live(g, f, 1200, () => {
        for (const c of counters(g, f)) expect(c.work).toBeLessThanOrEqual(3);
        for (const a of g.sim.online()) {
          const b = f.body(a)!;
          if (turns(f).turnOf.get(b)) {
            line.set(b, (line.get(b) ?? 0) + 1);
            waited = Math.max(waited, line.get(b)!);
            continue;
          }
          if (b.phase !== 'go') continue;
          const p = still.get(a.id);
          if (p && p.b === b && Math.abs(p.x - a.x) < 1 && Math.abs(p.y - a.y) < 1) expect(++p.n, `${a.id} stands on its way`).toBeLessThan(15);
          else still.set(a.id, { b, x: a.x, y: a.y, n: 0 });
        }
      });
    }
    // (in line a minute at most, looked at once a second)
    expect(waited).toBeLessThanOrEqual(62);
    // before the plan (v0.214.4) six seeds make 933 errands on average: 48 seeds measured in sets of six, 905 to 975 a set
    // (with the plan 937, 925 to 952). These six gave 905 there, the lowest set of all: too low a mark to measure by.
    expect(Math.abs(errands - 933) / 933, `${errands} errands`).toBeLessThanOrEqual(0.05);
  });

  it('two runs of one seed agree', () => {
    const run = () => {
      const { g, f } = folk(40);
      live(g, f, 300);
      return g.sim.online().map((a) => [a.id, a.x, a.y, f.body(a)!.act, f.body(a)!.until]);
    };
    expect(run()).toEqual(run());
  });
});
