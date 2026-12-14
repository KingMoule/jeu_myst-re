import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { BAIT, SNARE_KIT, TRAP_TIERS } from '../src/data/trapping';
import {
  activeAttunements,
  activeGatherAttunements,
  attuneResetCost,
  gatherResetCost,
  pickAttunement,
  pickGatherAttunement,
  resetAttunements,
  resetGatherAttunements,
} from '../src/game/attune';
import { adjustBond } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { moneySupply } from '../src/game/history';
import { addMat, countMat } from '../src/game/inventory';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { CONTEST_LEN, DUEL_CAP, DUEL_COOLDOWN, LOAN_COOLDOWN, OFFER_TTL, PLAYER_CHALLENGE_GAP } from '../src/game/ties';
import { agentTrapLine, rollCatches, snareCatches, tendWarren, warrenTier } from '../src/game/trapping';
import { TOWN_X, TOWN_Y, type Warren } from '../src/game/world';

const SEED = 9090;
const T0 = 1_800_000_000_000;
const NOW = Date.now() - 3600_000;

function game(seed = SEED): Game {
  const g = new Game(newGame('Questor', seed), seed);
  const r = new RNG(seed);
  g.sim.r = r;
  for (const k of ['ties', 'bonds', 'parties', 'guilds', 'merchants']) (g.sim as any)[k].r = r;
  return g;
}
const roundTrip = (g: Game, mut?: (raw: any) => void) => {
  const raw = JSON.parse(JSON.stringify(g.s));
  mut?.(raw);
  return new Game(migrate(raw), SEED);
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
function pick(g: Game, n: number): AgentState[] {
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.quitAt = g.now + 9e6;
    a.bonds = {};
    a.duels = undefined;
    a.duelAt = undefined;
    a.debt = undefined;
    a.loanAt = undefined;
  }
  return out;
}
const purses = (g: Game) => g.s.agents.reduce((t, a) => t + a.gold, 0) + g.p.gold;
function standAt(g: Game, w: Warren) {
  const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
  g.p.x = ap[0] + 0.5;
  g.p.y = ap[1] + 0.5;
  g.path = [];
}
const nearestWarren = (g: Game) =>
  g.world.warrens.filter((w) => w.tier === 1).sort((a, b) => Math.hypot(a.x - TOWN_X, a.y - TOWN_Y) - Math.hypot(b.x - TOWN_X, b.y - TOWN_Y))[0];

describe('QA9: bonds 2.0 (ties)', () => {
  it('many duels between poor, broke and rich rivals conserve gold and never go negative or fractional', () => {
    const g = game();
    const as = pick(g, 6);
    const golds = [0, 3, 9.5, 180, 4000, 25000];
    as.forEach((a, i) => (a.gold = golds[i]));
    for (const a of as) for (const b of as) if (a !== b) adjustBond(a, b.id, -30);
    const total = purses(g);
    for (let k = 0; k < 120; k++) {
      const a = as[k % 6];
      const b = as[(k * 5 + 1) % 6];
      if (a === b) continue;
      g.sim.ties.duel(a, b, k % 2 ? 'spar' : 'race');
    }
    expect(purses(g)).toBeCloseTo(total, 6);
    for (const a of as) {
      expect(a.gold).toBeGreaterThanOrEqual(0);
      expect(a.duels!.length).toBeLessThanOrEqual(DUEL_CAP);
      for (const d of a.duels!) expect(Number.isInteger(d.wager) && d.wager >= 0 && d.wager <= 200).toBe(true);
    }
    // the fractional purse keeps its fraction: only whole coins are wagered
    expect(as[2].gold % 1).toBeCloseTo(0.5, 6);
  });

  it('loans are conserved through borrow, partial repayment, departure of the lender and write-offs', () => {
    const g = game();
    const [a, f, c] = pick(g, 3);
    a.xp.combat = xpForLevel(12);
    a.gold = 5;
    f.gold = 3000;
    c.gold = 50;
    adjustBond(f, a.id, 60);
    adjustBond(a, f.id, 60);
    const total = purses(g);
    expect(g.sim.ties.maybeBorrow(a, false, true)).toBe(true);
    expect(a.debt!.to).toBe(f.id);
    expect(a.loanAt).toBe(g.now + LOAN_COOLDOWN);
    // cannot borrow twice
    expect(g.sim.ties.maybeBorrow(a, false, true)).toBe(false);
    a.gold += 500; // earnings from elsewhere (accounted below)
    for (let k = 0; k < 4 && a.debt; k++) g.sim.ties.debtTick(a, false, true);
    expect(purses(g)).toBeCloseTo(total + 500, 6);
    expect(a.gold).toBeGreaterThanOrEqual(0);
    // c borrows from f too, then f leaves the realm: the debt is gone and no gold appears or vanishes
    adjustBond(f, c.id, 60);
    adjustBond(c, f.id, 60);
    c.xp.combat = xpForLevel(8);
    c.gold = 3;
    const before = purses(g);
    expect(g.sim.ties.maybeBorrow(c, false, true)).toBe(true);
    expect(purses(g)).toBeCloseTo(before, 6);
    const supply = moneySupply(g.s);
    (g.sim as any).removeAgent(f);
    expect(c.debt).toBeUndefined();
    expect(moneySupply(g.s)).toBeCloseTo(supply - f.gold, 6);
    expect(badNumbers(g.s.agents)).toEqual([]);
  });

  it('a player hunting contest moves exactly the (clamped) wager, even if the player spent gold meanwhile', () => {
    const g = game();
    const [a] = pick(g, 1);
    a.gold = 5000;
    g.p.gold = 1000;
    adjustBond(a, 'player', -40);
    expect(g.sim.ties.offerPlayer(a, true)).toBe(true);
    const c = g.sim.ties.challenge!;
    expect(c.wager).toBeGreaterThan(0);
    expect(c.wager).toBeLessThanOrEqual(100);
    expect(g.sim.ties.acceptChallenge()).toBe(true);
    expect(g.sim.ties.acceptChallenge()).toBe(false); // can't restart a running contest
    g.p.gold = 7; // spent on something else during the contest
    a.kills += 3;
    const total = purses(g);
    g.s.time += CONTEST_LEN + 1;
    g.sim.ties.update();
    expect(g.sim.ties.challenge).toBeUndefined();
    expect(purses(g)).toBe(total);
    expect(g.p.gold).toBe(0);
    expect(a.duels!.at(-1)).toMatchObject({ vs: 'player', kind: 'hunt', res: 1, wager: 7 });
  });

  it('a rival who leaves during a contest calls it off; the player is never charged', () => {
    const g = game();
    const [a] = pick(g, 1);
    a.gold = 2000;
    g.p.gold = 500;
    adjustBond(a, 'player', -40);
    g.sim.ties.offerPlayer(a, true);
    g.sim.ties.acceptChallenge();
    (g.sim as any).removeAgent(a);
    expect(g.sim.ties.challenge).toBeUndefined();
    g.s.time += CONTEST_LEN + 1;
    g.sim.ties.update();
    expect(g.p.gold).toBe(500);
  });

  it('repairs junk ties values on load: far-future timers, fractional wagers, broken purses', () => {
    const g = game();
    const [a, b, c] = pick(g, 3);
    adjustBond(c, 'player', -40);
    g.sim.ties.offerPlayer(c, true);
    g.sim.ties.acceptChallenge();
    const now = g.now;
    const g2 = roundTrip(g, (raw) => {
      const ra = raw.agents.find((x: any) => x.id === a.id);
      const rb = raw.agents.find((x: any) => x.id === b.id);
      ra.duelAt = 1e15;
      ra.loanAt = 1e15;
      ra.gold = null; // JSON of NaN
      rb.gold = -50;
      raw.player.gold = 'lots';
      raw.rivalry.next = 1e15;
      raw.rivalry.cur.wager = 12.5;
      raw.rivalry.cur.until = 1e15;
      raw.rivalry.cur.name = 42;
    });
    const a2 = g2.sim.byId(a.id)!;
    expect(a2.gold).toBe(0);
    expect(g2.sim.byId(b.id)!.gold).toBe(0);
    expect(g2.p.gold).toBe(0);
    expect(a2.duelAt!).toBeLessThanOrEqual(now + DUEL_COOLDOWN * 1.4 + 1);
    expect(a2.loanAt!).toBeLessThanOrEqual(now + LOAN_COOLDOWN + 1);
    const rv = g2.s.rivalry!;
    expect(rv.next).toBeLessThanOrEqual(now + PLAYER_CHALLENGE_GAP);
    expect(Number.isInteger(rv.cur!.wager)).toBe(true);
    expect(rv.cur!.until!).toBeLessThanOrEqual(rv.cur!.start! + CONTEST_LEN);
    expect(rv.cur!.name).toBe(c.name);
    // the contest still ends on time
    g2.s.time += CONTEST_LEN + 1;
    g2.sim.ties.update();
    expect(g2.s.rivalry!.cur).toBeUndefined();
    // a pending offer saved with an absurd expiry lapses within its lifetime
    const g3 = game();
    const [d] = pick(g3, 1);
    adjustBond(d, 'player', -40);
    g3.sim.ties.offerPlayer(d, true);
    const g4 = roundTrip(g3, (raw) => (raw.rivalry.cur.expires = 1e15));
    expect(g4.s.rivalry!.cur!.expires).toBeLessThanOrEqual(g3.now + OFFER_TTL);
  });

  it('a long offline catch-up keeps ties sane: valid debts, capped duels, no NaN, gold conserved by ties', () => {
    const g = game();
    // seed some grudges and friendships so the coarse sim has work to do
    const as = g.s.agents;
    for (let i = 0; i + 1 < as.length; i += 2) {
      adjustBond(as[i], as[i + 1].id, i % 4 ? 40 : -30);
      adjustBond(as[i + 1], as[i].id, i % 4 ? 40 : -30);
    }
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 1800 });
    const g2 = roundTrip(g);
    g2.sim.catchUp(86400, { step: 1800 });
    const ids = new Set(g2.s.agents.map((a) => a.id));
    let duels = 0;
    for (const a of g2.s.agents) {
      if (a.debt) {
        expect(ids.has(a.debt.to)).toBe(true);
        expect(a.debt.gold).toBeGreaterThan(0);
        expect(a.debt.lent).toBeGreaterThanOrEqual(a.debt.gold);
      }
      expect((a.duels ?? []).length).toBeLessThanOrEqual(DUEL_CAP);
      duels += (a.duels ?? []).length;
      expect(a.gold).toBeGreaterThanOrEqual(0);
    }
    expect(duels).toBeGreaterThan(0);
    expect(g2.s.rivalry?.cur).toBeUndefined();
    expect(badNumbers(g2.s)).toEqual([]);
  });
});

describe('QA9: attunements 2.0', () => {
  it('re-attuning costs exactly the listed gold, logged under attune; too poor = no change', () => {
    const g = game();
    g.p.xp.combat = xpForLevel(61);
    g.p.xp.mining = xpForLevel(46);
    g.recalc();
    for (const id of ['edge_deep', 'edge_wide', 'edge_tally', 'edge_headsman', 'edge_titan']) expect(pickAttunement(g, 'sword', id)).toBe('ok');
    for (const id of ['hew_rhythm', 'hew_seam', 'hew_lore']) expect(pickGatherAttunement(g, 'hew', id)).toBe('ok');
    expect(activeAttunements(g.p, 'sword').size).toBe(5);
    expect(activeGatherAttunements(g.p, 'hew').size).toBe(3);
    const cost = attuneResetCost(61);
    const gcost = gatherResetCost(46);
    g.p.gold = cost - 1;
    expect(resetAttunements(g, 'sword')).toBe(false);
    expect(g.p.gold).toBe(cost - 1);
    g.p.gold = cost + gcost + 10;
    const out0 = g.s.ledger.goldOut.attune ?? 0;
    const sup0 = moneySupply(g.s);
    expect(resetAttunements(g, 'sword')).toBe(true);
    expect(resetGatherAttunements(g, 'hew')).toBe(true);
    expect(g.p.gold).toBe(10);
    expect((g.s.ledger.goldOut.attune ?? 0) - out0).toBe(cost + gcost);
    expect(sup0 - moneySupply(g.s)).toBe(cost + gcost);
    // nothing to clear: free and refused
    expect(resetAttunements(g, 'sword')).toBe(false);
    expect(resetGatherAttunements(g, 'hew')).toBe(false);
    // titan's grip is gone from the stats
    const hp = g.stats.maxHp;
    expect(pickAttunement(g, 'sword', 'edge_bulwark')).toBe('ok');
    expect(g.stats.maxHp).toBe(hp);
    // a broken purse can never re-attune for free
    g.p.gold = NaN;
    expect(resetAttunements(g, 'sword')).toBe(false);
  });

  it('junk attunement saves load safely and agents keep deterministic picks across a round trip', () => {
    const g = game();
    const g2 = roundTrip(g, (raw) => {
      raw.player.xp.combat = 'x';
      raw.player.attune = { sword: [null, 'edge_wide'], bow: { 0: 'string_eye' }, __proto__x: ['edge_deep'] };
      raw.player.gattune = null;
    });
    expect(badNumbers(g2.s.player)).toEqual([]);
    expect(g2.p.attune).toEqual({ sword: [], bow: [] });
    expect(g2.p.gattune).toBeUndefined();
    expect(Number.isFinite(g2.stats.maxHp)).toBe(true);
    const prof = (x: Game) => x.s.agents.map((a) => (x.sim as any).runtime(a).attune.size).join();
    expect(prof(roundTrip(g))).toBe(prof(g));
  });
});

describe('QA9: trapping 2.0', () => {
  it('a kit worn out over several collections never yields more uses than it has, bait is never over-spent', () => {
    const g = game();
    const w = nearestWarren(g);
    const tier = warrenTier(w);
    standAt(g, w);
    addMat(g.p.inv, 'snare_braided', 1);
    addMat(g.p.inv, 'bait_rootmash', 2);
    expect(tendWarren(g, w.i, T0)).toBe('set');
    const s = g.p.snares![0];
    expect(s.k).toBe('snare_braided');
    expect(s.u).toBe(SNARE_KIT.snare_braided.uses);
    expect(s.bn).toBe(BAIT.bait_rootmash.catches);
    expect(countMat(g.p.inv, 'bait_rootmash')).toBe(1);
    let t = T0;
    let collected = 0;
    for (let k = 0; k < 6 && s.k; k++) {
      t += 7 * 86400_000;
      const n = snareCatches(s, tier, t);
      expect(tendWarren(g, w.i, t)).toBe('collect');
      collected += n;
    }
    expect(s.k).toBeUndefined();
    expect(s.u).toBeUndefined();
    // 40 uses at cap 12 per collection: wears out on the 4th emptying
    expect(collected).toBe(48);
    expect(countMat(g.p.inv, 'bait_rootmash')).toBe(0);
    expect(s.b).toBeUndefined();
    expect(badNumbers(g.s.player)).toEqual([]);
  });

  it('rollCatches with junk counts stays finite; agent trap lines tolerate empty or negative time', () => {
    const tier = TRAP_TIERS[0];
    const r = new RNG(3);
    const s: any = { w: 0, at: 0, k: 'snare_sinew', u: 3, b: 'bait_pepperlure', bn: 2 };
    const out = rollCatches(s, tier, 10, 1, r);
    expect(out.wornOut).toBe(true);
    expect(s.k).toBeUndefined();
    expect(s.b).toBeUndefined();
    expect(out.qty + out.rare).toBeGreaterThan(0);
    for (const secs of [0, -50, NaN]) {
      const bag: Record<string, number> = { snare_braided: 1, bait_rootmash: 1 };
      const y = agentTrapLine(bag, 20, secs, r);
      expect(y.qty).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(y.xp) && y.xp >= 0).toBe(true);
      expect(Object.values(bag).every((v) => Number.isFinite(v) && v > 0)).toBe(true);
    }
  });

  it('a set snare with junk kit/bait survives save→load→collect without throwing', () => {
    const g = game();
    const w = nearestWarren(g);
    standAt(g, w);
    expect(tendWarren(g, w.i, NOW)).toBe('set');
    const g2 = roundTrip(g, (raw) => {
      raw.player.snares[0].k = 'snare_unobtainium';
      raw.player.snares[0].u = 5;
      raw.player.snares[0].b = 'bait_rootmash';
      raw.player.snares[0].bn = 99;
      raw.player.snares.push({ w: w.i, at: NOW }, { w: -1, at: NOW }, { w: 1.5, at: NOW }, null);
    });
    expect(g2.p.snares).toEqual([{ w: w.i, at: NOW, b: 'bait_rootmash', bn: BAIT.bait_rootmash.catches }]);
    standAt(g2, w);
    expect(tendWarren(g2, w.i, NOW + 86400_000)).toBe('collect');
    expect(badNumbers(g2.s.player)).toEqual([]);
  });
});
