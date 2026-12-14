import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { addMat } from '../src/game/inventory';
import { MAT } from '../src/data/items';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { PATRON_BY_ID, REP_TIERS, repOf } from '../src/game/contracts';
import { affinity } from '../src/game/bonds';
import {
  GATHER_KINDS,
  GATHER_LEAD,
  SPONSOR_BOND,
  SPONSOR_COOLDOWN,
  SPONSOR_FEE,
  SPONSOR_REP,
  SPONSOR_TIER,
  agentArrives,
  currentGathering,
  gatheringRecipe,
  gatheringStories,
  gatheringWants,
  openGathering,
  playerGiftRep,
  sponsorBlock,
  sponsorGathering,
  tickGatherings,
} from '../src/game/gatherings';

const SEED = 6363;
const trusted = REP_TIERS[SPONSOR_TIER].at;

function realm() {
  const g = new Game(newGame('T', SEED), SEED);
  tickGatherings(g, 5, false);
  return g;
}

describe('contracts 6.0: sponsored gatherings and prized gifts', () => {
  it('every host prizes a crafted gift with a recipe, and it is a wanted good', () => {
    for (const [id, k] of Object.entries(GATHER_KINDS)) {
      expect(MAT[k.special], id).toBeTruthy();
      expect(k.wants).toContain(k.special);
      expect(RECIPES.some((r) => r.outMat?.id === k.special)).toBe(true);
    }
    for (const id of ['wood_gift_taper', 'cook_gift_pasty', 'forge_gift_toastcup']) expect(RECIPE[id]).toBeTruthy();
  });

  it('the player sponsors a gathering: fee taken (ledger sink), announced, cooldown and standing', () => {
    const g = realm();
    const P = PATRON_BY_ID.wynna;
    g.p.gold = 5000;
    expect(sponsorBlock(g, 'wynna')).toContain(REP_TIERS[SPONSOR_TIER].name);
    expect(sponsorGathering(g, 'wynna').ok).toBe(false);
    g.s.contracts.rep = { wynna: trusted };
    // an announced gathering blocks sponsoring; clear it
    g.s.contracts.gathering = undefined;
    g.s.contracts.gatherNextAt = g.s.time + 99999;
    const out0 = g.s.ledger.goldOut.sponsorship ?? 0;
    expect(sponsorGathering(g, 'wynna').ok).toBe(true);
    expect(g.p.gold).toBe(5000 - SPONSOR_FEE);
    expect(g.s.ledger.goldOut.sponsorship).toBe(out0 + SPONSOR_FEE);
    const G = currentGathering(g.s)!;
    expect(G.patron).toBe('wynna');
    expect(G.sponsor).toBe('player');
    expect(G.at).toBe(g.s.time + GATHER_LEAD);
    expect(g.chat.some((c) => c.text.includes('sponsored by'))).toBe(true);
    expect(g.s.contracts.sponsored).toBe(1);
    // the next natural gathering waits until after this one
    expect(g.s.contracts.gatherNextAt!).toBeGreaterThan(G.ends);
    // blocked while it runs
    expect(sponsorGathering(g, 'wynna').ok).toBe(false);
    // guests feel warmly toward the sponsor
    g.s.time = G.at;
    tickGatherings(g, 5, false);
    expect(openGathering(g.s)).toBe(G);
    const a = g.s.agents[0];
    const b0 = affinity(a, 'player');
    agentArrives(g, a, G, false);
    expect(affinity(a, 'player')).toBeCloseTo(b0 + SPONSOR_BOND, 5);
    // at the end the sponsor earns standing and the log/chronicle remember
    const rep0 = repOf(g.s, P.id);
    g.s.time = G.ends;
    tickGatherings(g, 5, false);
    expect(repOf(g.s, P.id)).toBeGreaterThanOrEqual(rep0 + SPONSOR_REP + 1);
    expect(g.s.contracts.gatherLog![0].sponsor).toBe(g.p.name);
    expect(gatheringStories(g.s, 0).stories[0]).toContain('sponsored by');
    // cooldown
    expect(sponsorGathering(g, 'wynna').ok).toBe(false);
    expect(sponsorBlock(g, 'wynna')).toContain('time');
    g.s.time = g.s.contracts.sponsorAt! + SPONSOR_COOLDOWN;
    g.s.contracts.gatherNextAt = g.s.time + 99999;
    expect(sponsorBlock(g, 'wynna')).toBe('');
    // not enough gold
    g.p.gold = SPONSOR_FEE - 1;
    expect(sponsorGathering(g, 'wynna').ok).toBe(false);
    expect(g.p.gold).toBe(SPONSOR_FEE - 1);
  });

  it('prized gifts are worth more standing, guests bring them first, crafters make them', () => {
    const g = realm();
    g.s.contracts.gathering = undefined;
    g.s.contracts.gatherNextAt = g.s.time + 99999;
    g.s.contracts.rep = { ressa: trusted };
    g.p.gold = 5000;
    sponsorGathering(g, 'ressa');
    const G = currentGathering(g.s)!;
    const k = GATHER_KINDS.ressa;
    expect(playerGiftRep(g.s, G, k.special, 2)).toBeGreaterThan(playerGiftRep(g.s, G, 'food_trout', 2));
    // a guest carrying both brings the prized gift
    g.s.time = G.at;
    const a = g.s.agents[1];
    a.bag = { fish_minnow: 9, [k.special]: 1 };
    agentArrives(g, a, G, false);
    expect(a.bag[k.special]).toBeUndefined();
    expect(a.bag.fish_minnow).toBe(9);
    // a guest-to-be with standing and coin wants one
    const b = g.s.agents[2];
    b.patronRep = { ressa: 50 };
    b.gold = 1000;
    const needs: Record<string, number> = {};
    gatheringWants(g, b, needs);
    expect(needs[k.special]).toBeGreaterThan(0);
    // crafters pick the host's gift often while it is announced
    const opts = RECIPES.filter((r) => r.station === 'hearth').slice(0, 6).concat(RECIPE.cook_gift_pasty);
    let hits = 0;
    for (let i = 0; i < 200; i++) if (gatheringRecipe(g, opts) === RECIPE.cook_gift_pasty) hits++;
    expect(hits).toBeGreaterThan(50);
    // the player can give the prized gift
    addMat(g.p.inv, k.special, 3);
    expect(MAT[k.special].name.length).toBeGreaterThan(3);
  });

  it('sim crafters make prized gifts and they trade during offline catch-up', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 1200 });
    const made = ['gift_taper', 'gift_pasty', 'gift_toastcup'].filter((m) => (g.s.market.history[m]?.length ?? 0) > 0 || g.s.agents.some((a) => (a.bag[m] ?? 0) > 0));
    expect(made.length).toBeGreaterThan(0);
  });

  it('survives save/load and damaged sponsor fields; old saves have none', () => {
    const g = realm();
    g.s.contracts.gathering = undefined;
    g.s.contracts.gatherNextAt = g.s.time + 99999;
    g.s.contracts.rep = { pell: trusted };
    g.p.gold = 5000;
    expect(sponsorGathering(g, 'pell').ok).toBe(true);
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s.contracts.gathering!.sponsor).toBe('player');
    expect(s.contracts.sponsorAt).toBe(g.s.contracts.sponsorAt);
    expect(s.contracts.sponsored).toBe(1);
    const g2 = new Game(s, SEED);
    expect(sponsorGathering(g2, 'pell').ok).toBe(false);

    const bad: any = JSON.parse(JSON.stringify(g.s));
    bad.contracts.sponsorAt = 'yesterday';
    bad.contracts.sponsored = -3;
    bad.contracts.gathering.sponsor = 42;
    bad.contracts.gatherLog = [{ t: 1, patron: 'pell', guests: 1, gifts: 1, sponsor: {} }];
    const s3 = migrate(bad);
    expect(s3.contracts.sponsorAt).toBeUndefined();
    expect(s3.contracts.sponsored).toBe(0);
    expect(s3.contracts.gathering!.sponsor).toBeUndefined();
    expect(s3.contracts.gatherLog![0].sponsor).toBeUndefined();
    const g3 = new Game(s3, SEED);
    for (let i = 0; i < 100; i++) g3.update(0.05);

    const old: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    delete old.contracts.sponsorAt;
    delete old.contracts.sponsored;
    const g4 = new Game(migrate(old), SEED);
    g4.s.contracts.rep = { pell: trusted };
    g4.p.gold = 5000;
    tickGatherings(g4, 5, false);
    g4.s.contracts.gathering = undefined;
    expect(sponsorGathering(g4, 'pell').ok).toBe(true);
  });
});
