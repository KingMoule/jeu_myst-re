import { describe, expect, it } from 'vitest';
import { avgPrice, bestBid, expireOrders, newMarket, placeOrder, priceView, takeOrder, type Settlement } from '../src/game/market';
import { RECIPES } from '../src/data/recipes';
import { AIM_ROWS } from '../src/game/kilnfolk';
import { levelForXp, xpForLevel } from '../src/data/skills';
import { agentKnowsRecipe } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { knownRecipes } from '../src/game/sim';

const S: Settlement = { credit: () => {}, giveMat: () => {}, giveItem: () => {} };

describe('shared price view (perf 3c)', () => {
  it('always equals a fresh computation through trades, takes, expiries and clock changes', () => {
    const m = newMarket();
    const mats = ['ore_copper', 'log_pine', 'herb_dawnpetal', 'fish_minnow'];
    const withBid = [false, true, false, true];
    const fresh = (now: number) => mats.map((id, i) => (withBid[i] ? Math.max(avgPrice(m, id, now, 3600), bestBid(m, id)?.price ?? 0) : avgPrice(m, id, now, 3600)));
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let now = 0;
    for (let i = 0; i < 600; i++) {
      if (rnd() < 0.1) now += Math.floor(rnd() * 900);
      const mat = mats[Math.floor(rnd() * mats.length)];
      const r = rnd();
      if (r < 0.15 && m.orders.length) takeOrder(m, m.orders[Math.floor(rnd() * m.orders.length)]);
      else if (r < 0.18) expireOrders(m, S, now);
      else placeOrder(m, S, now, ['a', 'b', 'c'][Math.floor(rnd() * 3)], rnd() < 0.5 ? 'buy' : 'sell', mat, 1 + Math.floor(rnd() * 20), 1 + Math.floor(rnd() * 5));
      if (rnd() < 0.5) expect([...priceView(m, now, 3600, mats, withBid)]).toEqual(fresh(now));
    }
  });
});

describe('cached known recipes (perf 3c)', () => {
  it('follows level-ups and patron standing like a full scan', () => {
    const g = new Game(newGame('Known'));
    const a = g.s.agents[0];
    const scan = () => RECIPES.filter((r) => levelForXp(a.xp[r.skill]) >= r.level && agentKnowsRecipe(a, r) && !AIM_ROWS.has(r)); // (the aims' rows are made through kilnfolk.ts aimRow only)
    expect(knownRecipes(a).list).toEqual(scan());
    for (const sk of [...new Set(RECIPES.map((r) => r.skill))]) {
      a.xp[sk] = xpForLevel(Math.min(60, levelForXp(a.xp[sk]) + 25));
      expect(knownRecipes(a).list).toEqual(scan());
    }
    const patron = RECIPES.find((r) => r.patron)!.patron!;
    a.patronRep = { ...(a.patronRep ?? {}), [patron]: 1e6 };
    const k = knownRecipes(a);
    expect(k.list).toEqual(scan());
    expect(k.list.some((r) => r.patron === patron)).toBe(true);
    expect(k.sorted).toEqual([...scan()].sort((x, y) => y.level - x.level));
  });
});
