import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { countMat, addMat } from '../src/game/inventory';
import { MAT } from '../src/data/items';
import { RNG } from '../src/core/rng';
import { CONTRACT_GOODS, MAX_CONTRACTS, agentHandIn, agentsTakeContracts, makeContract, playerHandIn, tickContracts } from '../src/game/contracts';

/** Seed for the game + sim RNGs so these runs are reproducible. */
const SEED = 1109;

describe('contracts', () => {
  it('has a reachable Contract Board in town', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const st = g.world.station('contracts');
    expect(st).toBeTruthy();
    expect(g.world.walkable(st.x, st.y)).toBe(true);
  });

  it('posts a handful of deterministic, low-tier requests and expires them', () => {
    const s = newGame('T');
    const a = makeContract(s, 7, 0);
    const b = makeContract(s, 7, 0);
    expect(a).toEqual(b);
    for (let t = 0; t < 1500; t += 5) {
      s.time = t;
      tickContracts(s);
    }
    expect(s.contracts.open.length).toBe(MAX_CONTRACTS);
    const allowed = new Set(CONTRACT_GOODS.map((x) => x.mat));
    for (const c of s.contracts.open) {
      if (c.odd) continue; // (the item book's own: tests/itembook.test.ts)
      expect(allowed.has(c.mat)).toBe(true);
      expect(MAT[c.mat].tier).toBeLessThanOrEqual(2);
      expect(c.qty).toBeGreaterThanOrEqual(3);
      // reward is above plain item value but not absurd
      expect(c.gold).toBeGreaterThan(MAT[c.mat].baseValue * c.qty * 0.8);
      expect(c.gold).toBeLessThan(MAT[c.mat].baseValue * c.qty * 2.5);
      expect(c.expiresAt).toBeGreaterThan(s.time);
    }
    s.time += 4000;
    const expired = tickContracts(s);
    expect(expired.length).toBe(MAX_CONTRACTS);
    expect(s.contracts.open.every((c) => c.expiresAt > s.time)).toBe(true);
  });

  it('player hand-in pays gold + xp, removes items and records the ledger', () => {
    const g = new Game(newGame('T', SEED), SEED);
    tickContracts(g.s);
    const c = g.s.contracts.open[0];
    expect(playerHandIn(g, c.id)).toBe('missing');
    addMat(g.p.inv, c.mat, c.qty + 2);
    const gold = g.p.gold;
    const xp = g.p.xp[c.skill];
    expect(playerHandIn(g, c.id)).toBe('ok');
    expect(g.p.gold).toBe(gold + c.gold);
    expect(g.p.xp[c.skill]).toBeGreaterThanOrEqual(xp + c.xp);
    expect(countMat(g.p.inv, c.mat)).toBe(2);
    expect(g.s.ledger.goldIn.contracts).toBe(c.gold);
    expect(g.s.contracts.open.find((x) => x.id === c.id)).toBeUndefined();
    expect(g.s.contracts.byPlayer).toBe(1);
    expect(playerHandIn(g, c.id)).toBe('gone');
  });

  it('simulated adventurers fulfil requests they can cover, with an announcement', () => {
    const g = new Game(newGame('T', SEED), SEED);
    tickContracts(g.s);
    const c = g.s.contracts.open[0];
    const a = g.sim.addAgent(5);
    a.online = true;
    a.bag[c.mat] = c.qty + 1;
    const gold = a.gold;
    const n = agentsTakeContracts(g, new RNG(1), 1, true);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(g.s.contracts.open.find((x) => x.id === c.id)).toBeUndefined();
    expect(a.bag[c.mat]).toBe(1);
    expect(a.gold).toBe(gold + c.gold);
    expect(g.s.ledger.goldIn.contracts).toBeGreaterThanOrEqual(c.gold);
    expect(g.chat.some((m) => m.text.includes(a.name) && m.text.includes('fulfilled'))).toBe(true);
    // can't deliver without goods
    const c2 = g.s.contracts.open[0];
    a.bag[c2.mat] = 0;
    expect(agentHandIn(g, a, c2.id, true)).toBe(false);
  });

  it('loads an old save without the contracts field', () => {
    const raw: any = JSON.parse(JSON.stringify(newGame('Old')));
    delete raw.contracts;
    const s = migrate(raw);
    expect(s.contracts.open).toEqual([]);
    const g = new Game(s);
    for (let i = 0; i < 200; i++) g.update(0.05);
    expect(g.s.contracts.open.length).toBeGreaterThan(0);
  });

  it('keeps running during offline catch-up', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(6 * 3600);
    expect(g.s.contracts.open.length).toBeGreaterThan(0);
    expect(g.s.contracts.nextId).toBeGreaterThan(MAX_CONTRACTS);
  });
});
