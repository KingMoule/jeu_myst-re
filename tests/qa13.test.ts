import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { adjustBond, affinity } from '../src/game/bonds';
import { BOND_LATE, BOND_ON_TIME, FAVOR_DUE, FAVOR_FORGIVE } from '../src/game/favors';
import { FEUD_LEN } from '../src/game/feuds';
import { GATHER_LEAD, GATHER_LEN, currentGathering, tickGatherings } from '../src/game/gatherings';
import { enterDelve, leaveDelve, descend } from '../src/game/dungeon';
import { delveAllies, inviteAlly, invitedAllies } from '../src/game/delveallies';
import type { Guild } from '../src/game/guilds';
import type { AgentState } from '../src/game/state';

const SEED = 1313;

// every realm here is fully pinned: parts of the sim read Math.random and the wall clock
beforeEach(() => {
  const rr = new RNG(13);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const roundTrip = (g: Game, mut?: (raw: any) => void, seed = SEED) => {
  const raw = JSON.parse(JSON.stringify(g.s));
  mut?.(raw);
  return new Game(migrate(raw), seed);
};
function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(0);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(0);
    for (const [k, v] of Object.entries(a.bag)) expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
  }
  for (const it of g.p.inv) if (it && it.kind === 'mat') expect(it.qty).toBeGreaterThan(0);
  expect(new Set(g.s.agents.map((a) => a.id)).size).toBe(g.s.agents.length);
  const L = ledgerTotals(g.s);
  expect(Number.isFinite(moneySupply(g.s) - (L.gin - L.gout))).toBe(true);
}
function pick(g: Game, n: number, from = 0): AgentState[] {
  const out = g.s.agents.slice(from, from + n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.quitAt = g.now + 9e6;
    a.bonds = {};
    a.debt = undefined;
  }
  return out;
}
/** Live time through the favor upkeep only (5s steps). */
function play(g: Game, seconds: number) {
  for (let t = 0; t < seconds; t += 5) {
    g.s.time += 5;
    g.sim.ties.favors.update();
  }
}
function twoGuilds(g: Game): { ga: Guild; gb: Guild; A: AgentState[]; B: AgentState[] } {
  const G = g.sim.guilds;
  G.S.list.length = 0;
  (G as any).reindex();
  const ag = pick(g, 6, 10);
  const ga = (G as any).create(ag[0].id, 'warband', 'The Tallow Oath', 'TLO') as Guild;
  const gb = (G as any).create(ag[3].id, 'artisans', 'Brine Circle', 'BRC') as Guild;
  G.join(ga, ag[1]);
  G.join(ga, ag[2]);
  G.join(gb, ag[4]);
  G.join(gb, ag[5]);
  return { ga, gb, A: ag.slice(0, 3), B: ag.slice(3) };
}
function delveParty() {
  const g = fresh();
  g.p.xp.combat = xpForLevel(20);
  g.recalc();
  const [f1, f2] = pick(g, 2);
  for (const a of [f1, f2]) {
    a.xp.combat = xpForLevel(21);
    a.personality = 'grinder';
    a.task = { kind: 'idle', until: g.now + 999 };
    a.x = g.p.x + 2;
    a.y = g.p.y + 1;
    a.hp = g.sim.stats(a).maxHp;
    adjustBond(a, 'player', 45);
  }
  expect(inviteAlly(g, f1, 1, 0).ok).toBe(true);
  expect(inviteAlly(g, f2, 1, 0).ok).toBe(true);
  return { g, f1, f2 };
}

describe('QA13: friends\' loans across saves', () => {
  it('a loan survives a reload mid-way, offline never counts, then it is repaid late in two parts', () => {
    const g = fresh();
    const [a] = pick(g, 1);
    adjustBond(a, 'player', 40);
    a.gold = 5000;
    g.p.gold = 0;
    const F = g.sim.ties.favors;
    expect(F.maybeOffer(a, true)).toBe(true);
    expect(F.accept()).toBe(true);
    const lent = F.loan!.lent;
    play(g, 1200);
    const left = F.loan!.left!;
    expect(left).toBeCloseTo(FAVOR_DUE - 1200, 0);
    // reload, then a long absence: the due clock does not move
    const h = roundTrip(g);
    const H = h.sim.ties.favors;
    expect(H.loan!.left).toBe(left);
    const lender = h.sim.byId(a.id)!;
    lender.quitAt = h.now + 9e6;
    lender.toggleAt = h.now + 9e6;
    h.sim.catchUp(5 * 3600, { step: 900 });
    expect(H.loan!.left).toBe(left);
    play(h, 5);
    expect(H.loan!.left).toBe(left);
    // play on past the due time: late, a cooler bond
    const b0 = affinity(lender, 'player');
    play(h, left + 30);
    expect(H.loan!.late).toBe(true);
    expect(affinity(lender, 'player')).toBe(b0 + BOND_LATE);
    // late survives another reload and partial repayment keeps it late
    const k = roundTrip(h);
    const K = k.sim.ties.favors;
    expect(K.loan!.late).toBe(true);
    k.p.gold = Math.floor(lent / 2);
    expect(K.repay()).toBe(Math.floor(lent / 2));
    expect(K.loan!.gold).toBe(lent - Math.floor(lent / 2));
    expect(k.p.gold).toBe(0);
    expect(K.repay()).toBe(0); // nothing to pay with: nothing happens
    k.p.gold = 10000;
    const l2 = k.sim.byId(a.id)!;
    const b1 = affinity(l2, 'player');
    const g0 = l2.gold;
    K.repay();
    expect(K.loan).toBeUndefined();
    expect(l2.gold - g0).toBe(lent - Math.floor(lent / 2));
    expect(affinity(l2, 'player')).toBeGreaterThan(b1);
    expect(k.s.favor!.lateCount).toBe(1);
    expect(k.s.favor!.onTime ?? 0).toBe(0);
    sane(k);
  });

  it('an on-time loan, and a lender who quits the realm offline takes the debt with them', () => {
    const g = fresh();
    const [a, b] = pick(g, 2);
    adjustBond(a, 'player', 40);
    a.gold = 5000;
    g.p.gold = 0;
    const F = g.sim.ties.favors;
    F.maybeOffer(a, true);
    F.accept();
    const b0 = affinity(a, 'player');
    play(g, 300);
    F.repay();
    expect(F.loan).toBeUndefined();
    expect(affinity(a, 'player')).toBe(b0 + BOND_ON_TIME);
    // a second friend lends; they quit while the player is away
    adjustBond(b, 'player', 40);
    b.gold = 5000;
    g.p.gold = 0;
    g.s.favor!.next = 0;
    expect(F.maybeOffer(b, true)).toBe(true);
    F.accept();
    const h = roundTrip(g);
    const lb = h.sim.byId(b.id)!;
    lb.quitAt = h.now + 10;
    lb.toggleAt = h.now + 5;
    h.sim.catchUp(4 * 3600, { step: 600 });
    expect(h.sim.byId(b.id)).toBeUndefined();
    expect(h.sim.ties.favors.loan).toBeUndefined();
    // and a forgotten loan is let go after long enough play, never charged
    const [c] = pick(h, 1, 20);
    adjustBond(c, 'player', 40);
    c.gold = 5000;
    h.p.gold = 0;
    h.s.favor!.next = 0;
    h.sim.ties.favors.maybeOffer(c, true);
    h.sim.ties.favors.accept();
    const pg = h.p.gold;
    play(h, FAVOR_DUE + FAVOR_FORGIVE + 60);
    expect(h.sim.ties.favors.loan).toBeUndefined();
    expect(h.p.gold).toBe(pg);
    sane(h);
  });
});

describe('QA13: feuds and gatherings across absences', () => {
  it('a feud spans a save/load and offline catch-up, resolves once, then rests', () => {
    const g = fresh();
    const { ga, gb, A, B } = twoGuilds(g);
    for (const a of g.s.agents) a.quitAt = g.now + 9e6;
    ga.members.push('player');
    (g.sim.guilds as any).reindex();
    const Fd = g.sim.guilds.feuds;
    Fd.start(ga, gb, A[1], B[1]);
    g.addXp('mining', 600);
    g.sim.guilds.xpBoost(B[0].id, 'combat', 300);
    const f = Fd.cur!;
    expect(f.pts[ga.id][1]).toBeGreaterThan(0);
    const h = roundTrip(g);
    const Fh = h.sim.guilds.feuds;
    expect(Fh.cur).toEqual(f);
    // half the feud live-ish, then away past its end
    h.s.time += FEUD_LEN / 2;
    h.sim.guilds.feuds.tick(20);
    expect(Fh.cur).toBeTruthy();
    const n0 = Fh.history.length;
    h.sim.catchUp(3 * 3600, { step: 600 });
    expect(Fh.cur).toBeNull();
    expect(Fh.history.length).toBe(n0 + 1);
    expect(Number.isFinite(h.s.guilds!.feudNext)).toBe(true);
    expect(h.s.guilds!.feudNext!).toBeGreaterThan(h.now - 3 * 3600);
    // the score the player earned before the reload counted
    const res = Fh.history.at(-1)!;
    const mine = res.tagA === ga.tag ? res.ptsA : res.ptsB;
    expect(mine).toBeGreaterThan(0);
    // a resolved feud does not score anything more and does not restart before the gap
    h.addXp('mining', 400);
    if (h.now < h.s.guilds!.feudNext!) {
      Fh.tick(20);
      expect(Fh.cur).toBeNull();
    }
    sane(h);
    const k = roundTrip(h);
    expect(k.sim.guilds.feuds.history.length).toBe(n0 + 1);
  });

  it('a gathering announced, then the player away past its end: closed once, logged, the next one later', () => {
    const g = fresh();
    tickGatherings(g, 5, false);
    g.s.time = Math.max(g.s.time, g.s.contracts.gatherNextAt! - GATHER_LEAD);
    tickGatherings(g, 5, false);
    const G = currentGathering(g.s)!;
    expect(G).toBeTruthy();
    expect(G.at).toBeGreaterThan(g.now);
    const h = roundTrip(g);
    const done0 = h.s.contracts.gatherings ?? 0;
    // away for well past its end (the coarse step is longer than the event)
    h.sim.catchUp(GATHER_LEAD + GATHER_LEN + 1800, { step: 900 });
    const C = h.s.contracts;
    expect(C.gatherings!).toBeGreaterThanOrEqual(done0 + 1);
    expect(C.gatherLog![0]).toBeTruthy();
    const ids = C.gatherLog!.map((l) => l.t);
    expect(new Set(ids).size).toBe(ids.length);
    if (C.gathering && !C.gathering.done) expect(C.gathering.id).toBeGreaterThan(G.id);
    expect(C.gatherNextAt!).toBeGreaterThan(G.ends);
    // nobody stuck walking to a gathering that ended
    for (let i = 0; i < 120; i++) h.update(0.25);
    const cur = currentGathering(h.s);
    if (!cur) for (const a of h.s.agents) expect(a.task.ref === 'gathering' && a.task.until > h.now + 1).toBe(false);
    sane(h);
  });
});

describe('QA13: delve companions', () => {
  it('companions survive an offline catch-up while below, a save mid-delve, and still leave cleanly', () => {
    const { g, f1, f2 } = delveParty();
    enterDelve(g, 1, 3131);
    expect(delveAllies(g).length).toBe(2);
    for (let i = 0; i < 20; i++) g.update(0.05);
    // the tab was hidden for an hour while below
    g.sim.catchUp(3600, { step: 600 });
    expect(g.delve).toBeTruthy();
    expect(g.world).toBe(g.delve!.floor.world);
    for (let i = 0; i < 40; i++) g.update(0.05);
    for (const al of delveAllies(g)) expect(Number.isFinite(al.x) && Number.isFinite(al.y) && Number.isFinite(al.hp)).toBe(true);
    // save mid-delve: no companion state in the save, everyone free after load
    const h = roundTrip(g);
    expect(h.delve).toBeNull();
    expect(JSON.stringify(h.s)).not.toContain('"allies"');
    expect(invitedAllies(h)).toEqual([]);
    for (let i = 0; i < 160; i++) h.update(0.05);
    for (const id of [f1.id, f2.id]) {
      const a = h.sim.byId(id);
      if (a) expect(a.task.kind).not.toBe('return');
    }
    // back in the original: leave by the stairs
    leaveDelve(g);
    expect(delveAllies(g)).toEqual([]);
    for (const id of [f1.id, f2.id]) {
      const a = g.sim.byId(id);
      if (!a) continue;
      expect(a.hp).toBeGreaterThan(0);
      expect(a.task.kind).toBe('idle');
    }
    sane(g);
    sane(h);
  });

  it('an overworld kill by a parked companion is not credited to the player', () => {
    const { g, f1 } = delveParty();
    enterDelve(g, 1, 4141);
    const kills = g.p.stats.kills;
    const xp = g.p.xp.combat;
    // the overworld's upkeep while below runs with the overworld swapped in and the run still set (as delveTick does)
    const run = g.delve!;
    const below = { world: g.world, monsters: g.monsters, loot: g.loot };
    Object.assign(g, { world: run.over.world, monsters: run.over.monsters, loot: run.over.loot });
    try {
      const m = g.monsters.find((x) => !x.dead && !x.boss)!;
      expect(m).toBeTruthy();
      g.hitMonster(m, 1e9, f1.id);
      expect(m.dead).toBe(true);
    } finally {
      Object.assign(g, below);
    }
    expect(g.p.stats.kills).toBe(kills);
    expect(g.p.xp.combat).toBe(xp);
    // below, the same companion's kill does count for the party
    const m = g.monsters.find((x) => !x.dead && x.id !== g.delve!.wardenId)!;
    g.hitMonster(m, 1e9, f1.id);
    expect(g.p.stats.kills).toBe(kills + 1);
  });

  it('a companion falls, then the player dies below: both climb out, nobody is left parked or at 0 hp', () => {
    const { g, f1, f2 } = delveParty();
    enterDelve(g, 1, 5151);
    const [a1, a2] = delveAllies(g);
    const m = g.monsters.find((x) => x.id !== g.delve!.wardenId)!;
    for (let i = 0; i < 400 && !a1.down; i++) {
      m.atkTimer = 0;
      m.x = a1.x + 0.3;
      m.y = a1.y;
      m.homeX = m.x;
      m.homeY = m.y;
      m.target = a1.id;
      m.dmg = 1e5;
      g.updateMonsters(0.05);
    }
    expect(a1.down).toBe(true);
    expect(a2.down).toBe(false);
    // a fallen companion takes no cut
    const fg1 = f1.gold;
    const fg2 = f2.gold;
    g.pickUp({ id: 9, x: g.p.x, y: g.p.y, entry: null, gold: 200, expires: g.now + 100 });
    expect(f1.gold).toBe(fg1);
    expect(f2.gold).toBeGreaterThan(fg2);
    const b1 = affinity(f1, 'player');
    const b2 = affinity(f2, 'player');
    const deaths = g.p.stats.deaths;
    g.invuln = 0;
    g.hurtPlayer(1e9, 99, 'a test');
    expect(g.p.stats.deaths).toBe(deaths + 1);
    expect(g.delve).toBeNull();
    expect(g.p.inDelve).toBeFalsy();
    expect(delveAllies(g)).toEqual([]);
    for (const a of [f1, f2]) {
      expect(a.hp).toBeGreaterThan(0);
      expect(a.task.kind).toBe('idle');
      expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y))).toBe(true);
    }
    expect(affinity(f1, 'player')).toBeGreaterThan(b1);
    expect(affinity(f2, 'player')).toBeGreaterThan(b2);
    for (let i = 0; i < 100; i++) g.update(0.1);
    expect(g.chat.some((c) => c.text.includes('drag themselves back up'))).toBe(true);
    sane(g);
    // a new descent starts with no one in tow
    enterDelve(g, 1, 6161);
    expect(delveAllies(g)).toEqual([]);
    leaveDelve(g);
  });

  it('companions follow down several floors and remember the deepest one', () => {
    const { g, f1 } = delveParty();
    enterDelve(g, 1, 7171);
    for (let d = 0; d < 3; d++) {
      g.delve!.stairsOpen = true;
      expect(descend(g)).toBe(true);
      for (let i = 0; i < 10; i++) g.update(0.05);
      for (const al of delveAllies(g)) {
        if (al.down) continue;
        expect(g.world.walkable(Math.floor(al.x), Math.floor(al.y))).toBe(true);
        expect(al.depth).toBe(g.delve!.depth);
      }
    }
    const deepest = f1.deepest ?? 0;
    leaveDelve(g);
    expect(f1.deepest ?? 0).toBeGreaterThanOrEqual(Math.max(deepest, 4));
  });
});

describe('QA13: long runs and old saves', () => {
  it('old saves without Bonds 3.0 / Contracts 5.0 fields load, play and round-trip', () => {
    const g = fresh();
    g.sim.catchUp(6 * 3600, { step: 900 });
    const h = roundTrip(g, (raw) => {
      delete raw.favor;
      if (raw.guilds) {
        delete raw.guilds.feud;
        delete raw.guilds.feuds;
        delete raw.guilds.feudNext;
        for (const gd of raw.guilds.list ?? []) delete gd.feudsWon;
      }
      for (const f of ['gathering', 'gatherNextAt', 'gatherNextId', 'gatherLog', 'gatherings', 'gatherGifts']) delete raw.contracts[f];
    });
    for (let i = 0; i < 240; i++) h.update(0.5);
    h.sim.catchUp(4 * 3600, { step: 900 });
    for (let i = 0; i < 40; i++) h.update(0.5);
    sane(h);
    expect(h.sim.guilds.feuds.history.every((x) => Number.isFinite(x.ptsA))).toBe(true);
    const k = roundTrip(h);
    sane(k);
    expect(JSON.stringify(k.s)).toBe(JSON.stringify(roundTrip(k).s));
  });

  it('several hours of realm stay sane and two same-seed runs are identical', () => {
    const run = () => {
      const rr = new RNG(77);
      vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
      const g = fresh(2727);
      g.sim.catchUp(8 * 3600, { step: 600 });
      for (let i = 0; i < 600; i++) g.update(0.25);
      g.sim.catchUp(4 * 3600, { step: 600 });
      for (let i = 0; i < 200; i++) g.update(0.25);
      sane(g);
      return JSON.stringify({ s: g.s.agents.map((a) => [a.gold, a.x, a.y, a.task.kind]), f: g.s.favor, gd: g.s.guilds, c: g.s.contracts, m: g.s.market.orders.length, t: g.now });
    };
    expect(run()).toBe(run());
  }, 60000);
});
