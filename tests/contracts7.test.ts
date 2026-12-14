import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame } from '../src/game/save';
import { REP_TIERS, agentRepOf } from '../src/game/contracts';
import { affinity } from '../src/game/bonds';
import type { AgentState } from '../src/game/state';
import {
  AGENT_SPONSOR_GOLD,
  AGENT_SPONSOR_SINK,
  SPONSOR_COOLDOWN,
  SPONSOR_FEE,
  SPONSOR_REP,
  SPONSOR_TIER,
  agentArrives,
  agentSponsor,
  currentGathering,
  maybeAgentSponsor,
  sponsorBlock,
  sponsorGathering,
  sponsorName,
  sponsorWait,
  tickGatherings,
} from '../src/game/gatherings';

const SEED = 7171;
const TRUSTED = REP_TIERS[SPONSOR_TIER].at;

beforeEach(() => {
  const rr = new RNG(71);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = () => {
  const g = new Game(newGame('Wick', SEED), SEED);
  tickGatherings(g, 5, false);
  return g;
};
const roundTrip = (g: Game) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function clearGathering(g: Game) {
  g.s.contracts.gathering = undefined;
  g.s.contracts.gatherNextAt = g.s.time + 99999;
}
/** Make `n` adventurers rich, online and Trusted with a patron. */
function patrons(g: Game, n: number, patron = 'wynna'): AgentState[] {
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 9e6;
    a.quitAt = g.now + 9e6;
    a.gold = AGENT_SPONSOR_GOLD + 1000;
    a.patronRep = { ...(a.patronRep ?? {}), [patron]: TRUSTED + 20 };
  }
  return out;
}

describe('contracts 7.0: adventurers sponsor gatherings', () => {
  it('a rich, Trusted adventurer pays the fee: ledger sink, announcement, shared cooldown', () => {
    const g = fresh();
    clearGathering(g);
    const [a] = patrons(g, 1);
    const gold0 = a.gold;
    const d0 = drift(g);
    agentSponsor(g, a, 'wynna', false);
    expect(a.gold).toBe(gold0 - SPONSOR_FEE);
    expect(g.s.ledger.goldOut[AGENT_SPONSOR_SINK]).toBe(SPONSOR_FEE);
    expect(g.s.ledger.goldOut.sponsorship ?? 0).toBe(0);
    expect(drift(g)).toBeCloseTo(d0, 6);
    const G = currentGathering(g.s)!;
    expect(G.sponsor).toBe(a.id);
    expect(sponsorName(g, G)).toBe(a.name);
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes(`sponsored by ${a.name}`))).toBe(true);
    expect(g.s.contracts.agentSponsored).toBe(1);
    // the player cannot sponsor on top of it, nor right after it (shared cooldown)
    g.s.contracts.rep = { pell: TRUSTED };
    g.p.gold = 5000;
    expect(sponsorGathering(g, 'pell').ok).toBe(false);
    clearGathering(g);
    expect(sponsorWait(g.s)).toBeGreaterThan(0);
    expect(sponsorBlock(g, 'pell')).not.toBe('');
    g.s.time += SPONSOR_COOLDOWN;
    expect(sponsorBlock(g, 'pell')).toBe('');
  });

  it('a player sponsorship blocks adventurers for the whole cooldown', () => {
    const g = fresh();
    clearGathering(g);
    patrons(g, 4);
    g.s.contracts.rep = { pell: TRUSTED };
    g.p.gold = 5000;
    expect(sponsorGathering(g, 'pell').ok).toBe(true);
    clearGathering(g);
    expect(maybeAgentSponsor(g, 1e9, true)).toBeNull();
    g.s.time += SPONSOR_COOLDOWN - 1;
    expect(maybeAgentSponsor(g, 1e9, true)).toBeNull();
    g.s.time += 1;
    expect(maybeAgentSponsor(g, 1e9, true)).not.toBeNull();
    // and nobody poor or below Trusted ever sponsors
    const h = fresh();
    clearGathering(h);
    for (const a of patrons(h, 4)) a.gold = AGENT_SPONSOR_GOLD - 1;
    expect(maybeAgentSponsor(h, 1e9, true)).toBeNull();
    for (const a of patrons(h, 4)) a.patronRep = { wynna: TRUSTED - 1 };
    expect(maybeAgentSponsor(h, 1e9, true)).toBeNull();
  });

  it('when it ends, the sponsor gains standing and guests think better of them', () => {
    const g = fresh();
    clearGathering(g);
    const [a, b, c] = patrons(g, 3);
    agentSponsor(g, a, 'wynna', false);
    const G = currentGathering(g.s)!;
    const rep0 = agentRepOf(a, 'wynna');
    g.s.time = G.at;
    const bond0 = affinity(b, a.id);
    agentArrives(g, b, G, false);
    agentArrives(g, c, G, false);
    expect(affinity(b, a.id)).toBeGreaterThan(bond0);
    g.s.time = G.ends;
    tickGatherings(g, 5, false);
    expect(G.done).toBe(true);
    expect(agentRepOf(a, 'wynna')).toBeGreaterThanOrEqual(rep0 + SPONSOR_REP + 2);
    expect(g.s.contracts.gatherLog![0].sponsor).toBe(a.name);
    expect(g.chat.some((m) => m.text.includes(`Raise a cup to ${a.name}`))).toBe(true);
  });

  it('over two offline days a few adventurers sponsor; gold leaves only through the ledger', () => {
    const g = fresh();
    patrons(g, 6, 'wynna');
    patrons(g, 3, 'haldric').forEach((x) => (x.patronRep!.wynna = 0));
    const d0 = drift(g);
    g.sim.catchUp(2 * 86400, { step: 600 });
    const n = g.s.contracts.agentSponsored ?? 0;
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(12); // shared 4h cooldown and a modest rate
    expect(g.s.ledger.goldOut[AGENT_SPONSOR_SINK]).toBe(n * SPONSOR_FEE);
    expect(g.s.contracts.sponsored ?? 0).toBe(0);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1);
    const names = new Set(g.s.agents.map((x) => x.name));
    for (const l of g.s.contracts.gatherLog!) if (l.sponsor) expect(names.has(l.sponsor) || l.sponsor === g.p.name).toBe(true);
  });

  it('an adventurer-sponsored gathering survives save/load and closes once in catch-up', () => {
    const g = fresh();
    clearGathering(g);
    const [a] = patrons(g, 1);
    agentSponsor(g, a, 'wynna', false);
    const h = roundTrip(g);
    const H = currentGathering(h.s)!;
    expect(H.sponsor).toBe(a.id);
    expect(H.sponsorName).toBe(a.name);
    expect(h.s.contracts.agentSponsorAt).toBe(g.s.contracts.agentSponsorAt);
    expect(sponsorWait(h.s)).toBeGreaterThan(0);
    const rep0 = agentRepOf(h.sim.byId(a.id)!, 'wynna');
    h.sim.catchUp(3600, { step: 300 });
    expect(H.done).toBe(true);
    expect(h.s.contracts.gatherLog!.filter((l) => l.sponsor === a.name).length).toBe(1);
    expect(agentRepOf(h.sim.byId(a.id)!, 'wynna')).toBeGreaterThanOrEqual(rep0 + SPONSOR_REP);
    // a damaged save field is repaired, not fatal
    const raw = JSON.parse(JSON.stringify(h.s));
    raw.contracts.agentSponsorAt = 'soon';
    raw.contracts.agentSponsored = -3;
    const k = new Game(migrate(raw), SEED);
    expect(k.s.contracts.agentSponsorAt).toBeUndefined();
    expect(k.s.contracts.agentSponsored).toBe(0);
  });
});
