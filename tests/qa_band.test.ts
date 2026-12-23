// QA of company on the shared realm (docs/design/realm-parties.md): the switch off, hostile hands, and what may not be farmed.
// The company is the real one on fake bodies (a map of places), so only its own rules are on trial.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mirrorFor } from '../server/viewer';
import { RNG } from '../src/core/rng';
import { REALM_OPEN } from '../src/data/realmclosed';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import type { Actor } from '../src/game/actor';
import { BOND, affinity } from '../src/game/bonds';
import type { Monster } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { OPS, opArgs, type OpDef, type OpName } from '../src/game/ops';
import { Band } from '../src/game/realm/band';
import { COMPANY_DAY, COMPANY_ROWS } from '../src/game/realm/bandmemory';
import { prepareTown } from '../src/game/realm/townview';
import { newGame, sanitizeTown } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { setTownWire, townWire } from '../src/game/townkit';
import { FakeBodies } from './band-kit';
import { peopled, plain } from './r2live-kit';

const LV = 20;
const STEP = 0.25;

beforeEach(() => {
  REALM_OPEN.party = false;
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
  const r = new RNG(5);
  vi.spyOn(Math, 'random').mockImplementation(() => r.next());
});
afterEach(() => {
  REALM_OPEN.party = false;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** `n` people of the player's level beside them, bound for the ground of the tally that runs. */
function stage(n = 6) {
  const g = peopled(n, { shared: true });
  prepareTown(g);
  const bodies = new FakeBodies();
  const band = (g.sim.band = new Band(g, bodies));
  const [px, py] = [g.p.x, g.p.y];
  const all = g.s.agents.slice(0, n);
  for (const a of g.s.agents.slice(n)) g.sim.setOnline(a, false);
  g.monsters = [];
  g.checkGoals = () => {};
  const hunts = townWire(g).hunts!;
  const serves = (r: readonly unknown[]) => (r[3] as number) <= LV && LV <= (r[4] as number);
  const mob = Object.keys(hunts).sort().find((id) => hunts[id].some(serves))!;
  const row = hunts[mob].find(serves)!;
  setTownWire(g, { ...townWire(g), beasts: [] });
  all.forEach((a, i) => {
    g.sim.setOnline(a, true);
    g.sim.schedule(a, 1e9);
    plain(a);
    a.gold = 5000;
    a.bonds = {};
    a.xp.combat = xpForLevel(LV);
    a.hp = g.sim.runtimeOf(a).stats.maxHp;
    [a.x, a.y] = [px + 1 + i / 4, py];
    bodies.errands.set(a.id, { act: 'fight', at: [row[1], row[2]], yields: '' });
  });
  const ready = (ch: Actor['ch']) => {
    ch.xp.combat = xpForLevel(LV);
    ch.town = { tally: { day: 0, left: 0, run: { mob, lv: LV, n: 0 } } };
  };
  ready(g.p);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  vi.spyOn(g, 'nearSeat').mockImplementation(() => true);
  const errors: unknown[] = [];
  g.sim.onFolkError = (_w, e) => errors.push(e);
  const run = (seconds: number, each: () => void = () => {}) => {
    for (let i = 0; i < seconds / STEP; i++) {
      g.s.time += STEP;
      each();
      band.tick(STEP);
    }
  };
  /** Another player, with the same tally. */
  const player = (i: number): Actor => {
    const ch = newGame(`P${i}`, 9).player;
    Object.assign(ch, { x: px, y: py });
    ready(ch);
    return g.addActor(`x${i}`, `p:${i}`, ch);
  };
  /** As the server takes it: the arguments looked at, then the op. */
  const op = (name: OpName, ...args: unknown[]): unknown => {
    const def = OPS[name] as OpDef;
    const as = opArgs(def, args, g);
    return as ? (def.run as (...x: unknown[]) => unknown)(g, ...as) : 'refused';
  };
  const beast = (): Monster => {
    const m = g.spawnLoose({ ...MONSTER[mob], behavior: undefined }, LV, px + 1, py);
    m.target = null;
    return m;
  };
  const byN = (k: number): AgentState => g.sim.byId(`a${k}`)!;
  return { g, band, bodies, all, mob, errors, run, player, op, beast, byN };
}

describe('company, QA: closed', () => {
  it('nothing shows, no op answers, nothing is saved; and rows written while it was open load all the same', () => {
    const g = peopled(8, { shared: true });
    expect(g.sim.band).toBeNull();
    for (let i = 0; i < 100; i++) g.update(0.05);
    expect('band' in mirrorFor(g)).toBe(false);
    for (const [name, args] of [['bandAsk', ['tally', 1]], ['bandPart', []], ['bandSeen', [1]]] as [OpName, unknown[]][])
      expect((OPS[name] as OpDef).run(g, ...(args as never[]))).toBe('none');
    expect(JSON.stringify(g.s)).not.toMatch(/"company"|"band"/);
    const old = JSON.parse(JSON.stringify(g.s));
    old.player.company = [[3, 2, 'tally', 'bandit', 1, 0], ['constructor', 1, 'tally', 'bandit', 1, 0]];
    sanitizeTown(old);
    expect(old.player.company).toEqual([[3, 2, 'tally', 'bandit', 1, 0]]);
  });
});

describe('company, QA: hostile hands', () => {
  it('no argument reaches anybody who was not named to the one who asks', () => {
    const s = stage();
    s.run(6);
    const named = s.band.view('player').offers.map((o) => o.n);
    expect(named.length).toBe(2);
    const other = s.all.map((a) => Number(a.id.slice(1))).find((n) => !named.includes(n))!;
    const [n] = named;
    const bad: unknown[][] = [
      [], ['tally'], ['constructor', n], ['__proto__', n], ['beast:constructor', n], ['beast:__proto__', n], ['beast:', n], ['beast:toString', n], ['beast:hackthorn', n],
      ['tally', NaN], ['tally', Infinity], ['tally', -1], ['tally', 1.5], ['tally', `${n}`], ['tally', [n]], ['tally', { valueOf: () => n }], ['tally', null], ['tally', other],
      [['tally'], n], [{ toString: () => 'tally' }, n], ['TALLY', n], ['tally ', n], ['tally'.repeat(5000), n],
    ];
    for (const args of bad) {
      s.run(3.25);
      expect(s.op('bandAsk', ...args), JSON.stringify(args).slice(0, 60)).not.toBe('ok');
    }
    for (const id of ['constructor', NaN, -1, 0, 1, 1e9, null, {}]) expect(s.op('bandSeen', id)).not.toBe('ok');
    expect(s.op('bandPart')).toBe('none');
    expect(s.all.some((a) => s.band.has(a))).toBe(false);
    expect(s.errors).toEqual([]);
  });

  it('two players press for the same person in one tick: the one they were named to has them, the other nothing', () => {
    const s = stage(1);
    const p2 = s.player(2);
    s.run(8);
    const [a] = s.all;
    const n = Number(a.id.slice(1));
    const mine = s.band.view('player').offers.length;
    expect(mine + s.band.view('p:2').offers.length).toBe(1);
    const said = [s.op('bandAsk', 'tally', n), s.g.withActor(p2, () => s.op('bandAsk', 'tally', n))];
    expect(said.filter((x) => x === 'ok')).toHaveLength(1);
    expect(said[mine ? 0 : 1]).toBe('ok');
    // nor may the other send them home, or put the card away
    const other = mine ? p2 : s.g.actor;
    s.g.withActor(other, () => {
      expect(s.op('bandPart')).toBe('none');
      expect(s.op('bandSeen', 1)).toBe('none');
    });
    expect(s.band.has(a)).toBe(true);
    // the one they are with goes: they are free in that tick, and the other may be told their name
    s.band.gone(mine ? 'player' : 'p:2');
    expect(s.band.has(a)).toBe(false);
    expect(s.errors).toEqual([]);
  });
});

describe('company, QA: nothing to farm', () => {
  /** Three minutes beside the player with `a` alone, then the parting; what it did to the bond. */
  const outing = (s: ReturnType<typeof stage>, a: AgentState): number => {
    for (const b of s.all) s.bodies.far.add(b.id);
    s.bodies.far.delete(a.id);
    const was = affinity(a, 'player');
    let ok = false;
    for (let i = 0; i < 60 && !ok; i++) {
      s.run(3.25);
      ok = s.op('bandAsk', 'tally', Number(a.id.slice(1))) === 'ok';
    }
    expect(ok).toBe(true);
    s.run(200, () => (s.band.order(a), ([a.x, a.y] = [s.g.p.x + 1, s.g.p.y])));
    expect(s.op('bandPart')).toBe('ok');
    return affinity(a, 'player') - was;
  };

  it('the same person again and again in a day: one step of a bond', () => {
    const s = stage(2);
    expect([1, 2, 3].map(() => outing(s, s.all[0]))).toEqual([BOND.partyPlayer, 0, 0]);
    expect(s.g.p.company!.map((r) => r[1])).toEqual([3]);
  });

  it('twelve others in between do not open the day again', () => {
    const s = stage(COMPANY_ROWS + 1);
    for (const a of s.all) outing(s, a);
    expect(s.g.p.company).toHaveLength(COMPANY_ROWS);
    expect(outing(s, s.all[0])).toBe(0);
    // and it is saved; a damaged one never stops a load, one too long is cut
    const day = s.g.p.companyDay!;
    expect(day.slice(1).sort()).toEqual(s.all.map((a) => Number(a.id.slice(1))).sort());
    const load = (v: unknown) => {
      const raw = JSON.parse(JSON.stringify(s.g.s));
      raw.player.companyDay = v;
      sanitizeTown(raw);
      return raw.player.companyDay;
    };
    expect(load(day)).toEqual(day);
    for (const bad of [null, 7, {}, [], ['x', 1]]) expect(load(bad)).toBeUndefined();
    expect(load([3, 5, 5, -1, 'a', 6])).toEqual([3, 5, 6]);
    expect(load(Array.from({ length: 5000 }, (_, i) => i))).toHaveLength(COMPANY_DAY + 1);
  });

  it('who stands idle by and is struck earns nothing; the mate is paid as alone, and one blow of their own pays them', () => {
    const s = stage(1);
    const [a] = s.all;
    s.run(8);
    expect(s.op('bandAsk', 'tally', Number(a.id.slice(1)))).toBe('ok');
    s.run(1, () => (s.band.order(a), ([a.x, a.y] = [s.g.p.x, s.g.p.y])));
    const player = vi.spyOn(s.g, 'rewardPlayerKill');
    const agent = vi.spyOn(s.g.sim, 'rewardAgentKill');
    const fell = (own: boolean) => {
      const m = s.beast();
      m.maxHp = m.hp = 1000;
      s.g.hurtPlayer(1, 1, m.name);
      if (own) s.g.hitMonster(m, 1, 'player');
      s.g.hitMonster(m, 5000, a.id);
      const paid = [player.mock.calls.map((c) => c[2]), agent.mock.calls.map((c) => c[9])];
      player.mockClear();
      agent.mockClear();
      return paid;
    };
    const { xp, n } = { xp: s.g.p.xp.combat, n: s.g.p.town!.tally!.run!.n };
    for (let i = 0; i < 3; i++) expect(fell(false)).toEqual([[], [1]]);
    expect([s.g.p.xp.combat, s.g.p.town!.tally!.run!.n]).toEqual([xp, n]);
    // (the mate did all of it but a scratch)
    const [[you], [mate]] = fell(true) as number[][];
    expect(you).toBeCloseTo(0.3, 2);
    expect(you + mate).toBeCloseTo(1.3, 9);
    expect(s.errors).toEqual([]);
  });

  /**
   * One beast that `players`, each out with one mate, are at: the first deals it all but `each` (of 1000) from each other. The
   * weights paid, players then mates.
   */
  const scratched = (players: number, each = 1): number[][] => {
    const s = stage(players * 2);
    const who: Actor[] = [s.g.actor, ...Array.from({ length: players - 1 }, (_, i) => s.player(i + 2))];
    const mates: AgentState[] = [];
    for (let i = 0; i < 80 && mates.length < players; i++) {
      s.run(1);
      for (const p of who) {
        const v = s.band.view(p.ref);
        if (!v.run && v.offers.length && s.g.withActor(p, () => s.op('bandAsk', 'tally', v.offers[0].n)) === 'ok') mates.push(s.byN(v.offers[0].n));
      }
    }
    expect(mates).toHaveLength(players);
    s.run(1, () => mates.forEach((a) => (s.band.order(a), ([a.x, a.y] = [s.g.p.x, s.g.p.y]))));
    const m = s.beast();
    m.maxHp = m.hp = 1000;
    // (the mates are at another beast close by)
    for (const a of mates) s.band.blow(a.id);
    for (const p of who.slice(1)) s.g.hitMonster(m, each, p.ref);
    const player = vi.spyOn(s.g, 'rewardPlayerKill');
    const agent = vi.spyOn(s.g.sim, 'rewardAgentKill');
    s.g.hitMonster(m, 5000, who[0].ref);
    expect([m.dead, s.errors]).toEqual([true, []]);
    return [player.mock.calls.map((c) => c[2]!), agent.mock.calls.map((c) => c[2] / m.xp)];
  };

  it('one company on a beast: 1.30 of it in all', () => {
    const [you, mates] = scratched(1);
    expect(you[0] + mates[0]).toBeCloseTo(1.3, 6);
  });

  /**
   * One beast of 1000 health, a player out with one mate (at another beast close by) and a stranger of their own: `outsider`,
   * a player alone, or one out with a mate too (`pair`). The stranger strikes for `scratch` first, the player the rest, or the
   * other way round (`theirs`). What each is paid, by who they are.
   */
  const stranger = (scratch: number, { pair = false, theirs = false } = {}) => {
    const s = stage(4);
    const [me, other] = [s.g.actor, s.player(2)];
    const out: [Actor, AgentState][] = [];
    for (let i = 0; i < 80 && out.length < (pair ? 2 : 1); i++) {
      s.run(1);
      for (const p of pair ? [me, other] : [me]) {
        const v = s.band.view(p.ref);
        if (!v.run && v.offers.length && s.g.withActor(p, () => s.op('bandAsk', 'tally', v.offers[0].n)) === 'ok') out.push([p, s.byN(v.offers[0].n)]);
      }
    }
    expect(out).toHaveLength(pair ? 2 : 1);
    s.run(1, () => out.forEach(([, a]) => (s.band.order(a), ([a.x, a.y] = [s.g.p.x, s.g.p.y]))));
    const m = s.beast();
    m.maxHp = m.hp = 1000;
    m.armor = 0;
    for (const [, a] of out) s.band.blow(a.id);
    const [first, last] = theirs ? [me, other] : [other, me];
    if (scratch) s.g.hitMonster(m, scratch, first.ref);
    const player: Record<string, number> = {};
    const reward = s.g.rewardPlayerKill.bind(s.g);
    s.g.rewardPlayerKill = (x, y, w) => ((player[s.g.actor.ref] = w!), reward(x, y, w));
    const agent = vi.spyOn(s.g.sim, 'rewardAgentKill');
    s.g.hitMonster(m, m.hp, last.ref);
    expect([m.dead, s.errors]).toEqual([true, []]);
    const mate = (p: Actor) => {
      const c = agent.mock.calls.find((x) => x[0] === out.find(([q]) => q === p)?.[1]);
      return c ? c[2] / m.xp : 0;
    };
    const paid = { me: player[me.ref] ?? 0, mate: mate(me), other: player[other.ref] ?? 0, theirMate: mate(other) };
    return { ...paid, all: paid.me + paid.mate + paid.other + paid.theirMate };
  };

  it("a passer-by's token blow, a player's or a whole company's, takes nothing from a pair and is paid nothing", () => {
    for (const pair of [false, true])
      for (const scratch of [1, 20, 49]) {
        const p = stranger(scratch, { pair });
        expect([p.me, p.mate, p.other, p.theirMate], `${scratch} ${pair}`).toEqual([1, 0.3, 0, 0].map((w) => expect.closeTo(w, 9)));
      }
  });

  it('a second account beside a pair earns nothing for them all: whatever it strikes, the beast pays no more than the pair alone would have', () => {
    let was = 1.3;
    for (const scratch of [50, 100, 160, 300, 500, 800, 940]) {
      const p = stranger(scratch);
      expect(p.all, `${scratch}`).toBeLessThanOrEqual(1.3 + 1e-9);
      // a pair is never paid more for a stranger's being there, loses no more than the stranger is paid (till they do most of it), never less than its share
      const pair = p.me + p.mate;
      expect(pair, `${scratch}`).toBeLessThanOrEqual(was + 1e-9);
      expect(pair, `${scratch}`).toBeGreaterThanOrEqual(Math.min(1, 1.2 * (1 - scratch / 1000)) - 1e-6);
      if (scratch <= 160) expect(pair + p.other, `${scratch}`).toBeCloseTo(1.3, 6);
      // the stranger is paid as beside any lone player
      expect(p.other, `${scratch}`).toBeCloseTo(Math.min(1, 1.2 * (scratch / 1000)), 6);
      was = pair;
    }
  });

  it("the other way round: a pair's scratch on a lone player's beast pays the pair nothing and costs the player nothing", () => {
    for (const scratch of [1, 49]) {
      const p = stranger(scratch, { theirs: true });
      expect([p.me, p.mate, p.other], `${scratch}`).toEqual([0, 0, 1]);
    }
    const p = stranger(100, { theirs: true });
    expect(p.other).toBe(1);
    expect(p.me + p.mate).toBeLessThan(0.16);
  });

  it('two parties at one beast: no more for the four than for the best of them alone, and far less each than on two beasts', () => {
    for (const scratch of [50, 250, 500, 750]) {
      const p = stranger(scratch, { pair: true });
      expect(p.all, `${scratch}`).toBeLessThanOrEqual(1.3 + 1e-9);
      expect(p.all, `${scratch}`).toBeGreaterThan(1.2);
    }
    // (each pair has half of what it would have had of a beast of its own)
    const p = stranger(500, { pair: true });
    expect([p.me + p.mate, p.other + p.theirMate]).toEqual([0.65, 0.65].map((w) => expect.closeTo(w, 9)));
  });

  it('a scratch on what others strike down is not paid', () => {
    const [you, mates] = scratched(4);
    expect([you, mates]).toEqual([[expect.closeTo(1, 9)], [expect.closeTo(0.3, 9)]]);
  });

  it('four companies who share a beast are paid no more in all than one of them alone', () => {
    const [you, mates] = scratched(4, 250);
    expect([you.length, mates.length]).toEqual([4, 4]);
    expect([...you, ...mates].reduce((n, w) => n + w, 0)).toBeCloseTo(1.3, 6);
  });

  it('a guild pays its quest to one who is out: new gold, all of it in the ledger', () => {
    const s = stage(4);
    const { guilds } = s.g.sim;
    const [gd] = guilds.list;
    const a = s.all[0];
    if (!gd.members.includes(a.id)) gd.members.push(a.id);
    const purse = () => {
      const { gin, gout } = ledgerTotals(s.g.s);
      return moneySupply(s.g.s, s.g) - gin + gout;
    };
    const [was, gold] = [purse(), a.gold];
    const q = { kind: 'skill', skill: 'mining', need: 10, have: 9, by: { [a.id]: 9 }, state: 'open', ends: s.g.now + 1e5, t: s.g.now } as never;
    (guilds as unknown as { completeQuest(g: unknown, q: unknown): void }).completeQuest(gd, q);
    expect(a.gold).toBeGreaterThan(gold);
    expect(Math.abs(purse() - was)).toBeLessThan(0.01);
  });
});
