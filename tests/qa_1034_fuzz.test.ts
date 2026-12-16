import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { expireOrders, newMarket, placeOrder, cancelOrder, type Settlement } from '../src/game/market';
import { PURSE_CAP, ensurePorts, portSave } from '../src/game/factor';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { SCORCH_ID } from '../src/data/outpost';
import { restMul } from '../src/game/outpost';

describe('QA 1034: merged resting orders conserve gold and goods (fuzz)', () => {
  it('random placements, fills, cancels, expiry: gold in = gold out + escrow + tax; goods likewise', () => {
    const r = new RNG(99);
    const m = newMarket();
    const gold: Record<string, number> = {};
    const mats: Record<string, number> = {};
    const s: Settlement = {
      credit: (o, g) => void (gold[o] = (gold[o] ?? 0) + g),
      giveMat: (o, _m, q) => void (mats[o] = (mats[o] ?? 0) + q),
      giveItem: () => {},
    };
    let goldIn = 0;
    let matsIn = 0;
    const owners = ['a1', 'a2', 'a3', 'player'];
    const MS = ['log_oak', 'ore_iron'];
    for (let i = 0; i < 4000; i++) {
      const o = owners[r.int(0, owners.length - 1)];
      const mat = MS[r.int(0, 1)];
      const side = r.chance(0.5) ? 'buy' : 'sell';
      const price = Math.round(r.range(1, 12) * 100) / 100;
      const qty = r.int(1, 9);
      if (side === 'buy') goldIn += price * qty;
      else matsIn += qty;
      placeOrder(m, s, i, o, side, mat, price, qty, true, o !== 'player');
      if (i % 37 === 0 && m.orders.length) cancelOrder(m, s, m.orders[r.int(0, m.orders.length - 1)].id);
      if (i % 500 === 499) expireOrders(m, s, i + 1e6);
      let g = m.taxCollected;
      for (const k of Object.keys(gold)) g += gold[k];
      for (const x of m.orders) if (x.side === 'buy') g += x.price * x.qty;
      expect(g).toBeCloseTo(goldIn, 3);
      let q = 0;
      for (const k of Object.keys(mats)) q += mats[k];
      for (const x of m.orders) if (x.side === 'sell') q += x.qty;
      expect(q).toBe(matsIn);
    }
  });
});

describe('QA 1034: save repair and well', () => {
  it('garbage ports are repaired on load', () => {
    const g = new Game(newGame('QA', WORLD_SEED), WORLD_SEED);
    g.s.outpost = { seen: [], found: [], tally: 0, ports: { [SCORCH_ID]: { purse: 9e9, m: { cinder: 99, nope: 1, pot_heal_2: NaN }, at: 1e12 }, zzz: {} } } as any;
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    const p = portSave(s)!;
    expect(p.purse).toBe(PURSE_CAP);
    expect(p.m.cinder).toBeLessThanOrEqual(1.5);
    expect(p.m.nope).toBeUndefined();
    expect(p.m.pot_heal_2).toBeUndefined();
    expect(p.at).toBeLessThanOrEqual(s.time);
    expect((s.outpost as any).ports.zzz).toBeUndefined();
    ensurePorts(s);
  });
  it('well rest bonus is 1 away from fire and well', () => {
    const g = new Game(newGame('QA', WORLD_SEED), WORLD_SEED);
    expect(restMul(g)).toBe(1);
  });
});
