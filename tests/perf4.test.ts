import { describe, expect, it } from 'vitest';
import { avgPrice, bestBid, expireOrders, newMarket, placeOrder, priceView, takeOrder, type Settlement } from '../src/game/market';
import { RECIPES } from '../src/data/recipes';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { currentSeason, seasonBrew, SEASON_LEN } from '../src/game/seasons';

const S: Settlement = { credit: () => {}, giveMat: () => {}, giveItem: () => {} };

describe('price view kept across clock changes (Gathering 3, perf)', () => {
  it('equals a fresh computation while trades slide in and out of the window', () => {
    const m = newMarket();
    const mats = ['ore_copper', 'log_pine', 'herb_dawnpetal', 'fish_minnow', 'ore_iron', 'bar_bronze'];
    const withBid = [false, true, false, true, false, false];
    const fresh = (now: number) => mats.map((id, i) => (withBid[i] ? Math.max(avgPrice(m, id, now, 3600), bestBid(m, id)?.price ?? 0) : avgPrice(m, id, now, 3600)));
    let seed = 29;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let now = 1000;
    for (let i = 0; i < 2500; i++) {
      // mostly small steps (the view is asked for on every visit), now and then a jump past the whole window
      if (rnd() < 0.3) now += rnd() < 0.05 ? 3600 + Math.floor(rnd() * 4000) : Math.floor(rnd() * 400);
      const mat = mats[Math.floor(rnd() * 3)]; // half the materials never trade: they keep their base worth
      const r = rnd();
      if (r < 0.12 && m.orders.length) takeOrder(m, m.orders[Math.floor(rnd() * m.orders.length)]);
      else if (r < 0.15) expireOrders(m, S, now);
      else if (r < 0.17) m.history[mat]?.shift(); // an outside trim of the oldest bucket
      else placeOrder(m, S, now, ['a', 'b', 'c', 'd'][Math.floor(rnd() * 4)], rnd() < 0.5 ? 'buy' : 'sell', mat, 1 + Math.floor(rnd() * 30), 1 + Math.floor(rnd() * 6));
      if (rnd() < 0.6) expect([...priceView(m, now, 3600, mats, withBid)]).toEqual(fresh(now));
    }
  });
});

describe('season brew (Gathering 3, perf)', () => {
  it('follows the season like a fresh lookup', () => {
    const g = new Game(newGame('Brew'));
    for (let k = 0; k < 9; k++) {
      g.s.time = k * SEASON_LEN + 50;
      const tonic = currentSeason(g).def.tonic;
      expect(seasonBrew(g)).toBe(RECIPES.find((r) => r.outMat?.id === tonic));
      expect(seasonBrew(g)).toBe(seasonBrew(g));
    }
  });
});

describe('offline crafting (Gathering 3, perf)', () => {
  it('two realms caught up turn about end alike (the per-pick caches never leak from one to the other)', () => {
    const a = new Game(newGame('Twin'), 7);
    const b = new Game(newGame('Twin'), 7);
    for (let i = 0; i < 6; i++) {
      a.sim.catchUp(1800);
      b.sim.catchUp(1800);
    }
    expect(JSON.stringify(a.s.agents)).toBe(JSON.stringify(b.s.agents));
    expect(JSON.stringify(a.s.market.orders)).toBe(JSON.stringify(b.s.market.orders));
  });
});
