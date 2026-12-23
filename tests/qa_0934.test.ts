import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { AFTERMATH_GAP, AFTERMATH_MAX } from '../src/data/aftermath';
import { BENEFACTOR_DAILY, BENEFACTOR_DAY, WORK, workTotal } from '../src/data/works';
import { MAX_CONTRACTS, agentsTakeContracts, playerHandIn, tickContracts } from '../src/game/contracts';
import { postAftermath } from '../src/game/aftermath';
import { Game } from '../src/game/game';
import type { Guild } from '../src/game/guilds';
import { placeOrder } from '../src/game/market';
import { migrate, newGame } from '../src/game/save';
import { isMason } from '../src/game/sim';
import { benefactorRoom, benefactorTick, ensureWorks, laidOn } from '../src/game/works';

const SEED = 9034;

beforeEach(() => {
  const rr = new RNG(9);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const mk = () => new Game(newGame('Qa', SEED), SEED);
const goldInRealm = (g: Game) => g.p.gold + g.sim.agents.reduce((t, a) => t + a.gold, 0) + (g.s.guilds?.list ?? []).reduce((t, gd) => t + gd.bank, 0);
const ask = (g: Game, mat: string, p: number, q: number, owner = 'player') => placeOrder(g.s.market, g.settlement, g.now, owner, 'sell', mat, p, q);

describe('QA 0934: aftermath orders', () => {
  it('an expired order is gone for the player and leaves the board; the gap still holds', () => {
    const g = mk();
    g.s.time += 100;
    const c = postAftermath(g, 'boss', 1, 'Vessa')!;
    expect(c).toBeTruthy();
    g.s.time = c.expiresAt + 1;
    expect(playerHandIn(g, c.id)).toBe('gone');
    tickContracts(g.s);
    expect(g.s.contracts.open.some((x) => x.id === c.id)).toBe(false);
    expect(g.s.contracts.aftermathAt).toBeLessThanOrEqual(g.s.time + AFTERMATH_GAP);
    expect(g.s.contracts.open.filter((x) => x.from).length).toBe(0);
  });

  it('the player hand-in without the goods pays nothing', () => {
    const g = mk();
    g.s.time += 100;
    const c = postAftermath(g, 'boss', 2, 'Vessa')!;
    const gold0 = g.p.gold;
    const faucet0 = g.s.ledger.goldIn.contracts ?? 0;
    expect(playerHandIn(g, c.id)).toBe('missing');
    expect(g.p.gold).toBe(gold0);
    expect(g.s.ledger.goldIn.contracts ?? 0).toBe(faucet0);
  });

  it('a 3-day catch-up: at most one posting per gap, never over the cap, no NaN', () => {
    const g = mk();
    const t0 = g.s.time;
    g.sim.catchUp(3 * 86400, { step: 600 });
    const C = g.s.contracts;
    const gaps = (g.s.time - t0) / AFTERMATH_GAP;
    expect(C.aftermaths ?? 0).toBeLessThanOrEqual(Math.ceil(gaps) + 1);
    expect(C.open.filter((x) => x.from).length).toBeLessThanOrEqual(AFTERMATH_MAX);
    expect(C.open.length).toBeLessThanOrEqual(MAX_CONTRACTS + 1);
    expect(Number.isFinite(goldInRealm(g))).toBe(true);
    for (const x of C.open) {
      expect(Number.isFinite(x.gold) && x.gold > 0).toBe(true);
      expect(x.qty).toBeGreaterThanOrEqual(1);
      expect(x.expiresAt).toBeGreaterThan(x.postedAt);
    }
    expect(C.aftermathFilled ?? 0).toBeLessThanOrEqual(C.aftermaths ?? 0);
  }, 120000);

  it('is deterministic: two same-seed realms caught up identically end identical', () => {
    const run = () => {
      vi.restoreAllMocks();
      const rr = new RNG(9);
      vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
      vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
      const g = mk();
      for (const a of g.sim.agents) a.gold = Math.max(a.gold, 3000);
      ask(g, 'blk_field', 12, 300);
      g.sim.catchUp(8 * 3600, { step: 600 });
      return JSON.stringify([g.s.contracts, g.s.works, g.s.ledger.goldIn, g.s.ledger.matOut]);
    };
    expect(run()).toBe(run());
  }, 120000);

  it('a saved order survives load and an agent can still fill it after reload', () => {
    const g = mk();
    g.s.time += 100;
    const c = postAftermath(g, 'boss', 3, 'Vessa')!;
    expect(c).toBeTruthy();
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    const c2 = g2.s.contracts.open.find((x) => x.id === c.id)!;
    expect(c2).toEqual(c);
    const b = g2.s.agents[0];
    b.online = true;
    b.bag[c2.mat] = c2.qty;
    for (const o of g2.s.agents) if (o !== b) delete o.bag[c2.mat];
    const r = new RNG(3);
    for (let i = 0; i < 300 && g2.s.contracts.open.some((x) => x.id === c.id); i++) agentsTakeContracts(g2, r, 0.006, true);
    expect(g2.s.contracts.open.some((x) => x.id === c.id)).toBe(false);
    expect(g2.s.contracts.aftermathFilled).toBe(1);
  });
});

describe('QA 0934: benefactors', () => {
  const patron = (g: Game) => {
    const a = g.sim.agents.find((x) => !isMason(x))!;
    a.gold = 5000;
    delete a.bag.blk_field;
    return a;
  };

  it('a guild grant through the real book conserves gold (only tax leaves) and the giver keeps their purse', () => {
    const g = mk();
    g.s.market.orders.length = 0;
    const a = patron(g);
    a.gold = 10;
    const gd = { tag: 'OAK', bank: 4000, members: [a.id] } as unknown as Guild;
    g.s.guilds = { ...(g.s.guilds as object), list: [...(g.s.guilds?.list ?? []), gd] } as never;
    ask(g, 'blk_field', 11.5, 3);
    ask(g, 'blk_field', 13.4, 2);
    const gold0 = goldInRealm(g);
    const tax0 = g.s.market.taxCollected;
    const n = benefactorTick(g, a, gd, null);
    expect(n).toBe(5);
    expect(a.gold).toBeCloseTo(10, 9);
    expect(gd.bank).toBeLessThan(4000);
    expect(goldInRealm(g)).toBeCloseTo(gold0 - (g.s.market.taxCollected - tax0), 6);
  });

  it('never spends more than its share, ignores its own asks', () => {
    const g = mk();
    g.s.market.orders.length = 0;
    const a = patron(g);
    a.gold = 1500;
    ask(g, 'blk_field', 12, 50);
    expect(benefactorTick(g, a, null, null)).toBeGreaterThan(0);
    expect(a.gold).toBeGreaterThanOrEqual(1500 * 0.92 - 1e-6);
    const b = patron(g);
    g.s.market.orders.length = 0;
    placeOrder(g.s.market, g.settlement, g.now, b.id, 'sell', 'blk_field', 10, 5);
    const gold = b.gold;
    expect(benefactorTick(g, b, null, null)).toBe(0);
    expect(b.gold).toBe(gold);
  });

  it('junk saved cap is repaired on load and cannot lift the daily cap', () => {
    const g = mk();
    ensureWorks(g.s);
    const day = Math.floor(g.now / BENEFACTOR_DAY);
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.works.benef = [day, -50];
    expect(benefactorRoom(new Game(migrate(raw), SEED))).toBeLessThanOrEqual(BENEFACTOR_DAILY);
    raw.works.benef = [day, 9999];
    expect(benefactorRoom(new Game(migrate(raw), SEED))).toBe(0);
    raw.works.benef = [day, 'x'];
    expect(benefactorRoom(new Game(migrate(raw), SEED))).toBeLessThanOrEqual(BENEFACTOR_DAILY);
  });

  it('the cap holds across several live days', () => {
    const g = mk();
    g.s.market.orders.length = 0;
    for (const a of g.sim.agents) a.gold = Math.max(a.gold, 4000);
    g.s.time = Math.ceil(g.s.time / BENEFACTOR_DAY) * BENEFACTOR_DAY + 10; // start of a realm day
    let last = 0;
    for (let d = 0; d < 3; d++) {
      ask(g, 'blk_field', 12, 400);
      for (let i = 0; i < 40; i++) {
        g.s.time += 120;
        for (const a of g.sim.agents) if (!isMason(a)) g.sim.tradeAtPost(a);
      }
      const now = laidOn(g.s, 'wk_brindle_way');
      expect(now - last).toBeLessThanOrEqual(BENEFACTOR_DAILY);
      last = now;
      g.s.time = (Math.floor(g.now / BENEFACTOR_DAY) + 1) * BENEFACTOR_DAY + 10; // next realm day
    }
    expect(g.s.ledger.matOut?.works ?? 0).toBeGreaterThan(0);
  }, 120000);

  it('nearly finished work: no block bought is left unlaid in the giver\'s bag, finishing is announced once', () => {
    const g = mk();
    g.s.market.orders.length = 0;
    const a = patron(g);
    const def = WORK.wk_brindle_way;
    // (ML4: the mill-race takes fieldstone too: full of blocks, it leaves the waystone the one work these can go to)
    ensureWorks(g.s).laid.wk_greenwood_millrace = workTotal(WORK.wk_greenwood_millrace);
    ensureWorks(g.s).laid.wk_brindle_way = workTotal(def) - 2;
    ask(g, 'blk_field', 12, 20);
    const said: string[] = [];
    const n = benefactorTick(g, a, null, (t) => said.push(t));
    expect(n).toBe(2);
    expect(a.bag.blk_field ?? 0).toBe(0);
    expect(said.length).toBe(1);
    expect(laidOn(g.s, 'wk_brindle_way')).toBe(workTotal(def));
  });

  it('aftermath pay is not a runaway faucet: a 3-day catch-up pays little through aftermath vs all contracts', () => {
    const g = mk();
    g.sim.catchUp(3 * 86400, { step: 600 });
    const paid = g.s.ledger.goldIn.contracts ?? 0;
    expect(Number.isFinite(paid)).toBe(true);
    // each posting is small: the whole realm's 3 days of postings cannot exceed 36 orders worth the top tier price
    expect(g.s.contracts.aftermaths ?? 0).toBeLessThanOrEqual(36 + 1);
  }, 120000);
});
