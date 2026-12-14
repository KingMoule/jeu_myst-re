import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { addMat } from '../src/game/inventory';
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';
import { listItem } from '../src/game/market';
import { agentProfile } from '../src/game/profile';
import {
  PATRONS,
  PATRON_BY_ID,
  REP_TIERS,
  TITLE_TIER,
  agentJewelHandIn,
  agentJewelSource,
  agentRep,
  agentTitle,
  coolRival,
  earnedTitles,
  isJewel,
  playerHandIn,
  playerTitle,
  repOf,
  rivalCost,
  setPlayerTitle,
  type Contract,
  type GearContract,
} from '../src/game/contracts';

const SEED = 5151;

function ringOrder(over: Partial<GearContract> = {}): GearContract {
  return { id: 77, patron: 'Archivist Pell', base: 'ring', minIlvl: 1, minRarity: 1, gold: 300, skill: 'combat', xp: 80, postedAt: 0, expiresAt: 99999, ...over };
}

function hideContract(g: Game, patron: string): Contract {
  const c: Contract = { id: 5000 + g.s.contracts.open.length, patron, mat: 'hide', qty: 1, gold: 20, skill: 'combat', xp: 5, postedAt: 0, expiresAt: g.s.time + 9999 };
  g.s.contracts.open.push(c);
  return c;
}

describe('contracts 4.0: titles, jewellery orders, rivalries', () => {
  it('every patron has a distinct title and a rival who is another patron', () => {
    const titles = new Set(PATRONS.map((p) => p.title));
    expect(titles.size).toBe(PATRONS.length);
    for (const p of PATRONS) {
      expect(PATRON_BY_ID[p.rival]).toBeTruthy();
      expect(p.rival).not.toBe(p.id);
    }
    expect(PATRONS.filter((p) => p.gear.some(isJewel)).length).toBeGreaterThanOrEqual(3);
  });

  it('rivalry cools a rival but never below a tier already reached', () => {
    const rep: Record<string, number> = { x: REP_TIERS[2].at + 3 };
    expect(coolRival(rep, 'x', 40)).toBe(3);
    expect(rep.x).toBe(REP_TIERS[2].at);
    expect(coolRival(rep, 'x', 40)).toBe(0);
    const none: Record<string, number> = {};
    expect(coolRival(none, 'x', 40)).toBe(0);
    expect(none.x).toBeUndefined();
  });

  it('player deliveries cool the rival patron, and the board previews it', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const pell = PATRON_BY_ID.pell;
    const wynna = PATRON_BY_ID[pell.rival];
    g.s.contracts.rep = { [wynna.id]: 60 };
    expect(rivalCost(g.s, pell.name, 10)!.pts).toBe(3);
    addMat(g.p.inv, 'hide', 30);
    const c = hideContract(g, pell.name);
    expect(playerHandIn(g, c.id)).toBe('ok');
    expect(repOf(g.s, 'pell')).toBe(10);
    expect(repOf(g.s, wynna.id)).toBeLessThan(60);
    expect(repOf(g.s, wynna.id)).toBeGreaterThanOrEqual(REP_TIERS[1].at);
    expect(g.s.contracts.rivalLost).toBeGreaterThan(0);
    // many more deliveries never drop Wynna below Familiar
    for (let i = 0; i < 20; i++) playerHandIn(g, hideContract(g, pell.name).id);
    expect(repOf(g.s, wynna.id)).toBe(REP_TIERS[1].at);
  });

  it('reaching Honoured grants a wearable title (auto-worn first), shown only when earned', () => {
    const g = new Game(newGame('T', SEED), SEED);
    expect(playerTitle(g.s)).toBeNull();
    expect(setPlayerTitle(g, 'haldric')).toBe(false);
    g.s.contracts.rep = { haldric: REP_TIERS[TITLE_TIER].at - 5 };
    addMat(g.p.inv, 'hide', 2);
    playerHandIn(g, hideContract(g, 'Cooper Haldric').id);
    expect(earnedTitles(g.s).map((p) => p.id)).toEqual(['haldric']);
    expect(playerTitle(g.s)).toBe(PATRON_BY_ID.haldric.title);
    expect(setPlayerTitle(g, '')).toBe(true);
    expect(playerTitle(g.s)).toBeNull();
    expect(setPlayerTitle(g, 'haldric')).toBe(true);
    // a damaged save pointing at an unearned title shows nothing
    g.s.contracts.title = 'pell';
    expect(playerTitle(g.s)).toBeNull();
  });

  it('adventurers earn titles, shown in their profiles', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents[0] ?? g.sim.addAgent(1);
    a.patronRep = { wardens: REP_TIERS[TITLE_TIER].at - 1 };
    expect(agentTitle(a)).toBeNull();
    agentRep(g, a, 'the Wall Wardens', 10, false);
    expect(agentTitle(a)).toBe(PATRON_BY_ID.wardens.title);
    expect(agentProfile(g, a).title).toBe(PATRON_BY_ID.wardens.title);
    expect((a.deeds ?? []).some((d) => d.text.includes(PATRON_BY_ID.wardens.title))).toBe(true);
  });

  it('adventurers fill jewellery orders from their own listing or by buying one', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents[0] ?? g.sim.addAgent(1);
    const b = g.s.agents[1] ?? g.sim.addAgent(2);
    const r = new RNG(9);
    const ring = makeItem(r, 'ring', 0, 10, 1);
    g.s.market.listings = [];
    g.s.contracts.gear = [ringOrder()];
    a.gold = 0;
    expect(agentJewelSource(g.s, a, ringOrder())).toBeNull();
    // the player's ring on the market: a broker with gold buys it for the order
    listItem(g.s.market, g.now, 'player', g.p.name, ring, 100);
    a.gold = 1000;
    const gold0 = g.p.gold;
    const src = agentJewelSource(g.s, a, ringOrder());
    expect(src?.cost).toBe(100);
    expect(agentJewelHandIn(g, a, 77, true)).toBe(true);
    expect(g.p.gold).toBeGreaterThan(gold0);
    expect(a.gold).toBe(1000 - 100 + 300);
    expect(g.s.market.listings.length).toBe(0);
    expect(g.s.contracts.gear!.length).toBe(0);
    expect(a.patronRep?.pell).toBeGreaterThan(0);
    // own listing: free to pull back
    g.s.contracts.gear = [ringOrder({ id: 78 })];
    listItem(g.s.market, g.now, b.id, b.name, makeItem(r, 'ring', 0, 10, 2), 999);
    b.gold = 0;
    expect(agentJewelHandIn(g, b, 78, false)).toBe(true);
    expect(b.gold).toBe(300);
    // a listing too dear for the order is left alone
    g.s.contracts.gear = [ringOrder({ id: 79 })];
    listItem(g.s.market, g.now, 'player', g.p.name, makeItem(r, 'ring', 0, 10, 1), 290);
    expect(agentJewelHandIn(g, a, 79, false)).toBe(false);
  });

  it('runs live and offline, and repairs damaged Contracts 4.0 fields on load', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (let i = 0; i < 300; i++) g.update(0.05);
    g.sim.catchUp(4 * 3600);
    for (const a of g.s.agents) for (const v of Object.values(a.patronRep ?? {})) expect(v).toBeGreaterThanOrEqual(0);

    const raw: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    delete raw.contracts.title;
    delete raw.contracts.rivalLost;
    let s = migrate(raw);
    expect(s.contracts.title).toBeUndefined();
    const bad: any = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad.contracts.title = 'a stranger';
    bad.contracts.rivalLost = -5;
    s = migrate(bad);
    expect(s.contracts.title).toBe('');
    expect(s.contracts.rivalLost).toBe(0);
    const g2 = new Game(s, SEED);
    for (let i = 0; i < 40; i++) g2.update(0.05);
    expect(playerTitle(g2.s)).toBeNull();
  });
});
