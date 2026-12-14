import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { MAT } from '../src/data/items';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame } from '../src/game/save';
import { TRUCE_LEN, WAGER_TAX, WAGER_WINDOW } from '../src/game/feuds';
import { COMP_TUNE } from '../src/game/parties';
import type { Guild } from '../src/game/guilds';
import { INV_SIZE, type AgentState } from '../src/game/state';

const SEED = 1717;

beforeEach(() => {
  const rr = new RNG(17);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = (seed = SEED) => new Game(newGame('Quill', seed), seed);
const roundTrip = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
const out = (g: Game, k: string) => g.s.ledger.goldOut[k] ?? 0;

function badNumbers(v: unknown, path = 's', acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) acc.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, acc, seen);
  }
  return acc;
}
function uids(v: unknown, acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (!v || typeof v !== 'object' || seen.has(v)) return acc;
  seen.add(v);
  const o = v as Record<string, unknown>;
  if (typeof o.uid === 'string') acc.push(o.uid);
  for (const k in o) uids(o[k], acc, seen);
  return acc;
}
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(g.p.inv.length).toBe(INV_SIZE);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  for (const gd of g.s.guilds?.list ?? []) expect(gd.bank, gd.tag).toBeGreaterThanOrEqual(0);
  const ids = uids(g.s);
  expect(new Set(ids).size, 'item uids are unique').toBe(ids.length);
  // the counter is ahead of every sequenced id
  for (const id of ids) {
    const m = /^it_([0-9a-z]+)$/.exec(id);
    if (m) expect(parseInt(m[1], 36), id).toBeLessThan(g.s.idSeq!);
  }
}

function keep(a: AgentState, g: Game) {
  a.online = true;
  a.toggleAt = g.now + 9e6;
  a.quitAt = g.now + 9e6;
  a.bonds = {};
}
function twoGuilds(g: Game, withPlayer: 'a' | 'b' | null = null): { ga: Guild; gb: Guild; A: AgentState[]; B: AgentState[] } {
  const G = g.sim.guilds;
  G.S.list.length = 0;
  (G as any).reindex();
  const ag = g.s.agents.slice(0, 6);
  for (const a of ag) keep(a, g);
  const ga = (G as any).create(ag[0].id, 'warband', 'The Tallow Knot', 'TKN') as Guild;
  const gb = (G as any).create(ag[3].id, 'artisans', 'Brine Circle', 'BRC') as Guild;
  G.join(ga, ag[1]);
  G.join(ga, ag[2]);
  G.join(gb, ag[4]);
  G.join(gb, ag[5]);
  if (withPlayer) {
    const gd = withPlayer === 'a' ? ga : gb;
    gd.members.push('player');
    gd.leader = 'player';
    (G as any).reindex();
  }
  return { ga, gb, A: ag.slice(0, 3), B: ag.slice(3) };
}

// ---------------------------------------------------------------------------------------------------------------
describe('QA17: feud wagers keep the books', () => {
  it('a won wager: the only money that leaves is the ledgered house cut', () => {
    const g = fresh();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.bank = 1800;
    gb.bank = 5000;
    const d0 = drift(g);
    const Fd = g.sim.guilds.feuds;
    const f = Fd.start(ga, gb, A[0], B[0]);
    expect(f.stake).toBe(360);
    expect(Fd.escrow).toBe(720);
    expect(drift(g)).toBeCloseTo(d0, 6);
    g.sim.guilds.xpBoost(B[1].id, 'mining', 900);
    g.s.time = f.ends + 1;
    Fd.tick(20);
    expect(gb.bank).toBe(5000 - 360 + 720 - Math.round(720 * WAGER_TAX));
    expect(ga.bank).toBe(1800 - 360);
    expect(out(g, 'feud wager')).toBe(Math.round(720 * WAGER_TAX));
    expect(Fd.escrow).toBe(0);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it('a feud whose guilds both empty out mid-feud (members leave the realm) loses no gold off the books', () => {
    const g = fresh();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.bank = gb.bank = 3000;
    const d0 = drift(g);
    const Fd = g.sim.guilds.feuds;
    Fd.start(ga, gb, A[0], B[0]);
    for (const a of B) (g.sim as any).removeAgent(a);
    (g.sim.guilds as any).prune();
    expect(g.sim.guilds.list.includes(gb)).toBe(false);
    expect(Fd.cur).toBeNull();
    expect(ga.bank).toBe(3000 + 600);
    expect(drift(g)).toBeCloseTo(d0, 6);
    for (const a of A) (g.sim as any).removeAgent(a);
    (g.sim.guilds as any).prune();
    expect(g.sim.guilds.list.length).toBe(0);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it('save/load mid-feud keeps the escrow; the feud settles after the reload; a damaged escrow is refunded, not lost', () => {
    const g = fresh();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.bank = gb.bank = 2000;
    const Fd = g.sim.guilds.feuds;
    const f = Fd.start(ga, gb, A[0], B[0]);
    g.sim.guilds.xpBoost(A[1].id, 'combat', 1200);
    const supply = moneySupply(g.s);
    const d0 = drift(g);
    const h = roundTrip(g);
    expect(moneySupply(h.s)).toBe(supply);
    expect(h.sim.guilds.feuds.cur!.stake).toBe(400);
    h.s.time = f.ends + 1;
    h.sim.guilds.feuds.tick(20);
    const hga = h.sim.guilds.list.find((x) => x.id === ga.id)!;
    expect(hga.bank).toBe(1600 + 800 - Math.round(800 * WAGER_TAX));
    expect(drift(h)).toBeCloseTo(d0, 6);
    // a damaged feud (bad timestamps) with a stake: both banks get their stake back
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.guilds.feud.start = 'yesterday';
    const k = new Game(migrate(raw), SEED);
    expect(k.sim.guilds.feuds.cur).toBeNull();
    for (const x of k.sim.guilds.list) expect(x.bank).toBe(2000);
    expect(drift(k)).toBeCloseTo(d0, 6);
  });

  it('a player-led challenge: accepted across a reload, lapses when ignored, and a leader who quits mid-offer leaves no stuck wager', () => {
    const g = fresh();
    const { ga, gb, A, B } = twoGuilds(g, 'a');
    ga.bank = gb.bank = 1000;
    const Fd = g.sim.guilds.feuds;
    Fd.start(ga, gb, A[1], B[0]);
    expect(Fd.wagerOffer()!.gold).toBe(200);
    const h = roundTrip(g);
    const Hd = h.sim.guilds.feuds;
    expect(Hd.wagerOffer()!.gold).toBe(200);
    const d0 = drift(h);
    expect(Hd.acceptWager()).toBeNull();
    expect(Hd.escrow).toBe(400);
    expect(drift(h)).toBeCloseTo(d0, 6);
    // ignored: the offer lapses after the window
    const g2 = fresh();
    const t2 = twoGuilds(g2, 'b');
    t2.ga.bank = t2.gb.bank = 1000;
    g2.sim.guilds.feuds.start(t2.ga, t2.gb, t2.A[0], t2.B[0]);
    g2.s.time += WAGER_WINDOW + 1;
    expect(g2.sim.guilds.feuds.wagerOffer()).toBeNull();
    expect(g2.sim.guilds.feuds.acceptWager()).not.toBeNull();
    // the player leaves their guild while the challenge is open: the new (adventurer) leader answers it
    const g3 = fresh();
    const t3 = twoGuilds(g3, 'a');
    t3.ga.bank = t3.gb.bank = 1000;
    const F3 = g3.sim.guilds.feuds;
    const f3 = F3.start(t3.ga, t3.gb, t3.A[1], t3.B[0]);
    expect(f3.offer).toBe(200);
    const d3 = drift(g3);
    g3.sim.guilds.leave();
    expect(t3.ga.leader).not.toBe('player');
    expect(F3.wagerOffer()).toBeNull();
    F3.tick(20);
    expect(F3.cur!.offer).toBeUndefined();
    expect(F3.cur!.stake).toBe(200);
    expect(drift(g3)).toBeCloseTo(d3, 6);
    // ...and a challenge orphaned after the window simply lapses
    const g4 = fresh();
    const t4 = twoGuilds(g4, 'b');
    t4.ga.bank = t4.gb.bank = 1000;
    const F4 = g4.sim.guilds.feuds;
    F4.start(t4.ga, t4.gb, t4.A[0], t4.B[1]);
    g4.s.time += WAGER_WINDOW + 5;
    g4.sim.guilds.leave();
    F4.tick(20);
    expect(F4.cur!.offer).toBeUndefined();
    expect(F4.cur!.stake).toBeUndefined();
    expect(t4.ga.bank + t4.gb.bank).toBe(2000);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA17: truces', () => {
  it('a truce survives a reload, holds off feuds, and expires across an offline catch-up', () => {
    const g = fresh();
    const { ga, gb, A, B } = twoGuilds(g);
    const Fd = g.sim.guilds.feuds;
    (Fd as any).makeTruce(ga, gb, ga);
    const until = Fd.truceOf(ga.id, gb.id)!.until;
    expect(until).toBe(g.now + TRUCE_LEN);
    const h = roundTrip(g);
    const Hd = h.sim.guilds.feuds;
    expect(Hd.truceOf(ga.id, gb.id)!.until).toBe(until);
    // grudges between the two guilds: hottest() ignores the pair while the truce holds
    const hA = A.map((a) => h.sim.byId(a.id)!);
    const hB = B.map((a) => h.sim.byId(a.id)!);
    const grudge = () => {
      for (const x of hA) for (const y of hB) x.bonds = { ...(x.bonds ?? {}), [y.id]: -40 };
    };
    grudge();
    expect(Hd.hottest()).toBeNull();
    for (const a of [...hA, ...hB]) {
      a.toggleAt = h.now + 9e6;
      a.quitAt = h.now + 9e6;
    }
    h.sim.catchUp(TRUCE_LEN + 3600, { step: 900 });
    expect(Hd.truceOf(ga.id, gb.id)).toBeUndefined();
    expect(h.s.guilds!.truces!.every((t) => t.until > h.now)).toBe(true);
    // the rivalry can flare up again once the truce is over (if the guilds are still around)
    const ha = h.sim.guilds.list.find((x) => x.id === ga.id);
    const hb = h.sim.guilds.list.find((x) => x.id === gb.id);
    if (ha && hb && hA.every((a) => ha.members.includes(a.id)) && hB.every((a) => hb.members.includes(a.id))) {
      grudge();
      expect(Hd.hottest()).not.toBeNull();
    }
    sane(h);
  }, 60000);

  it('the third bout between a pair always ends in a truce; truces older than a day on load are dropped', () => {
    const g = fresh();
    const { ga, gb, A, B } = twoGuilds(g);
    const Fd = g.sim.guilds.feuds;
    for (let i = 0; i < 3; i++) {
      g.s.guilds!.truces = [];
      const f = Fd.start(ga, gb, A[0], B[0]);
      g.sim.guilds.xpBoost(A[1].id, 'combat', 500 + i);
      g.s.time = f.ends + 1;
      Fd.tick(20);
    }
    expect(Fd.history.at(-1)!.truce).toBe(true);
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.guilds.truces = [{ a: ga.id, b: gb.id, tagA: ga.tag, tagB: gb.tag, until: g.now + TRUCE_LEN * 5 }, { a: ga.id, b: 'nope', tagA: 'X', tagB: 'Y', until: g.now + 100 }, null];
    const h = new Game(migrate(raw), SEED);
    expect(h.sim.guilds.feuds.truces).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
function fighters(g: Game, n: number): AgentState[] {
  const res: AgentState[] = [];
  for (const a of g.s.agents) {
    if (res.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    keep(a, g);
    a.x = g.p.x + res.length * 0.5;
    a.y = g.p.y + 2;
    a.task = { kind: 'fight', until: g.now + 9999 };
    a.xp.combat = xpForLevel(12);
    a.xp.alchemy = 0;
    a.xp.herbalism = 0;
    delete a.gear.weapon;
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    res.push(a);
  }
  return res;
}
function partyGame() {
  const g = fresh();
  for (const a of g.s.agents) a.online = false;
  // out of town so invites can happen
  const P = g.sim.parties;
  return { g, P };
}

describe('QA17: parties, roles and LFM', () => {
  it('the player joins and leaves: roles and the missing role are recomputed each time; a pair left behind disbands', () => {
    const { g, P } = partyGame();
    const all = fighters(g, 3);
    const p = P.form(all.slice(0, 2))!;
    expect(p.need).toBe('mender');
    // the player is a true healer
    g.s.player.xp.alchemy = xpForLevel(40);
    g.s.player.xp.herbalism = xpForLevel(40);
    const fitsMender = P.fills('player', 'mender');
    expect(fitsMender).toBe(true);
    P.sendInvite(p);
    expect(P.invite).not.toBeNull();
    expect(P.invite!.role).toBe(fitsMender ? 'mender' : null);
    expect(P.acceptInvite()).toBe(true);
    expect(p.members).toContain('player');
    expect(p.roles.get('player')).toBeTruthy();
    if (fitsMender) {
      expect(p.roles.get('player')).toBe('mender');
      expect(p.need).not.toBe('mender');
    }
    P.leave();
    expect(P.playerParty).toBeNull();
    expect(p.roles.has('player')).toBe(false);
    expect(p.need).toBe('mender');
    // leaving a pair disbands it
    const q = P.list.includes(p) ? p : P.form(all.slice(0, 2))!;
    while (q.members.filter((m) => m !== 'player').length > 1) (P as any).removeMember(q, q.members.find((m) => m !== 'player'));
    P.sendInvite(q);
    P.acceptInvite();
    expect(q.members.length).toBe(2);
    P.leave();
    expect(P.list.includes(q)).toBe(false);
    expect(P.partyOf(all[0].id)).toBeNull();
  });

  it('a member who logs off is dropped; a dead member is neither mended nor taunting; roles follow', () => {
    const { g, P } = partyGame();
    const all = fighters(g, 3);
    const p = P.form(all)!;
    const warden = [...p.roles].find(([, r]) => r === 'warden')![0];
    const w = g.sim.byId(warden)!;
    w.hp = 0;
    // a dead warden pulls nothing
    const others = all.filter((a) => a !== w);
    const mob = g.monsters.find((m) => !m.dead && !m.boss)!;
    mob.x = w.x;
    mob.y = w.y;
    mob.target = others[0].id;
    others[0].hp = 1; // hurt: a mender would patch them up
    for (let i = 0; i < 20; i++) {
      P.update(0.5);
      mob.target = mob.target === warden ? warden : others[0].id;
    }
    expect(mob.target).not.toBe(warden);
    expect(w.hp).toBe(0);
    // logging off drops them
    const off = others[0];
    off.online = false;
    P.update(0.1);
    expect(P.partyOf(off.id)).toBeNull();
    if (P.list.includes(p)) {
      expect(p.roles.has(off.id)).toBe(false);
      expect([...p.roles.keys()].every((k) => p.members.includes(k))).toBe(true);
    }
  });

  it('a group short a role calls for it (throttled) and invites a player who fits from further away', () => {
    const { g, P } = partyGame();
    const all = fighters(g, 3);
    const p = P.form(all)!;
    expect(p.need).toBe('mender');
    const lfm: number[] = [];
    g.on('partyLfm', (id: number) => lfm.push(id));
    const l = g.sim.byId(p.members[0])!;
    (P as any).recruit(p);
    (P as any).recruit(p);
    expect(lfm.length).toBe(1);
    g.s.time += COMP_TUNE.seekEvery * 1.4;
    (P as any).recruit(p);
    expect(lfm.length).toBe(2);
    expect(p.members.length).toBe(3); // the last spot is held
    // a fitting player outside the normal range but inside the role range gets a role invite
    g.s.player.xp.alchemy = xpForLevel(40);
    g.s.player.xp.herbalism = xpForLevel(40);
    g.s.player.xp.combat = xpForLevel(10);
    expect(P.fills('player', 'mender')).toBe(true);
    g.p.x = l.x + Math.min(COMP_TUNE.fillInviteRange - 1, 20);
    g.p.y = l.y;
    expect(g.world.inTown(g.p.x, g.p.y)).toBe(false);
    (P as any).inviteTimer = 0;
    P.update(0.01);
    expect(P.invite?.party).toBe(p);
    expect(P.invite?.role).toBe('mender');
  });

  it('save/load mid-party: parties are runtime only, the reloaded realm has no ghost party and stays sane', () => {
    const { g, P } = partyGame();
    const all = fighters(g, 3);
    const p = P.form(all.slice(0, 2))!;
    P.sendInvite(p);
    P.acceptInvite();
    expect(P.playerParty).toBe(p);
    const h = roundTrip(g);
    expect(h.sim.parties.playerParty).toBeNull();
    expect(h.sim.parties.list.length).toBe(0);
    for (let i = 0; i < 200; i++) h.update(0.25);
    sane(h);
    // catch-up while in a party disbands it cleanly
    g.sim.catchUp(3600, { step: 300 });
    expect(P.playerParty).toBeNull();
    expect(P.list.length).toBe(0);
    sane(g);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA17: long realms', () => {
  it('days away with feuding guilds: books balance, no NaN, no negative gold, unique ids, counter ahead', () => {
    const g = fresh(2727);
    const d0 = drift(g);
    // stir bad blood across whatever guilds form, a few times over the run
    const stir = () => {
      const G = g.sim.guilds;
      for (const ga of G.list)
        for (const gb of G.list) {
          if (ga === gb) continue;
          for (const m of ga.members.slice(0, 3)) {
            const x = g.sim.byId(m);
            if (!x) continue;
            for (const n of gb.members.slice(0, 3)) if (n !== 'player') x.bonds = { ...(x.bonds ?? {}), [n]: -30 };
          }
        }
      for (const gd of G.list) gd.bank = Math.max(gd.bank, 0);
    };
    let feuds = 0;
    for (let day = 0; day < 4; day++) {
      g.sim.catchUp(12 * 3600, { step: 600 });
      stir();
      g.sim.catchUp(12 * 3600, { step: 600 });
      feuds = g.sim.guilds.feuds.history.length;
      for (let i = 0; i < 200; i++) g.update(0.25);
      sane(g);
      expect(Math.abs(drift(g) - d0), `day ${day}`).toBeLessThan(1);
    }
    expect(feuds).toBeGreaterThan(0);
    expect(g.sim.guilds.feuds.history.some((h) => (h.pot ?? 0) > 0)).toBe(true);
    const h = roundTrip(g, 2727);
    expect(JSON.stringify(h.s)).toBe(JSON.stringify(g.s));
    sane(h);
  }, 120000);
});
