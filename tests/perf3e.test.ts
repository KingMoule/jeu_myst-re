import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT, MATERIALS, type Item, type Slot } from '../src/data/items';
import { COLLECTOR_SHARE, isCurio } from '../src/data/lore';
import { levelForXp, xpForLevel } from '../src/data/skills';
import { BOND_CAP, adjustBond, affinity, bondsEdited } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { avgPrice, bestAsk, bestBid, newMarket, placeOrder, takeOrder, type Settlement } from '../src/game/market';
import { durability, lowestDurFrac, maxDurability, wearItem, wearRandom } from '../src/game/repair';
import { newGame } from '../src/game/save';
import { knownRecipes, vendorFloor } from '../src/game/sim';
import type { AgentState, MarketState, Order } from '../src/game/state';

// Perf 3e rewrote hot helpers without allocations; each must behave exactly like the version it replaced (kept here).

function oldAdjustBond(a: AgentState, ref: string, d: number) {
  if (ref === a.id || !Number.isFinite(d) || d === 0) return;
  const b = (a.bonds ??= {});
  const v0 = affinity(a, ref) + d;
  const v = Number.isFinite(v0) ? Math.max(-100, Math.min(100, v0)) : 0;
  if (Math.abs(v) < 0.5) delete b[ref];
  else b[ref] = Math.round(v * 10) / 10;
  let n = 0;
  for (const k in b) {
    if (!Number.isFinite(b[k])) delete b[k];
    else n++;
  }
  if (n > BOND_CAP) {
    const keys = Object.keys(b);
    keys.sort((x, y) => Math.abs(b[x]) - Math.abs(b[y]));
    for (const k of keys.slice(0, keys.length - BOND_CAP)) delete b[k];
  }
}

const SLOTS: Slot[] = ['weapon', 'head', 'chest', 'legs', 'hands', 'feet', 'ring', 'amulet'] as Slot[];
function randomGear(r: RNG): Partial<Record<Slot, Item>> {
  const g: Partial<Record<Slot, Item>> = {};
  for (const s of SLOTS) {
    if (r.chance(0.3)) continue;
    const roll = r.next();
    const dur = roll < 0.3 ? undefined : roll < 0.4 ? NaN : roll < 0.5 ? -4 : roll < 0.6 ? 1e9 : r.range(0, 0.5);
    g[s] = { ilvl: r.int(1, 70), tier: r.int(0, 4), dur } as Item;
  }
  return g;
}

describe('perf 3e: same results as before', () => {
  it('adjustBond forgets the same weakest bonds as the stable sort did, ties and damaged values included', () => {
    const r = new RNG(3);
    const refs = Array.from({ length: 14 }, (_, i) => `a${i}`);
    const a = { id: 'me', bonds: {} } as AgentState;
    const b = { id: 'me', bonds: {} } as AgentState;
    for (let i = 0; i < 4000; i++) {
      const ref = r.chance(0.05) ? 'me' : r.chance(0.1) ? 'player' : r.pick(refs);
      // whole steps make ties common; tiny ones drop bonds near zero
      const d = r.chance(0.2) ? r.pick([0.3, -0.3, 0, NaN]) : r.int(-6, 6);
      if (r.chance(0.02)) {
        const k = r.pick(refs);
        const bad = r.pick([NaN, null, 'x', Infinity]) as number;
        a.bonds![k] = bad;
        b.bonds![k] = bad;
        // (perf 4d: an edit from outside bonds.ts says so, as the game's own writers do)
        bondsEdited(a);
      }
      adjustBond(a, ref, d);
      oldAdjustBond(b, ref, d);
      expect(Object.entries(a.bonds!)).toEqual(Object.entries(b.bonds!));
    }
  });

  it('wearRandom wears the piece r.pick over the worn list would, with the same dice', () => {
    const r = new RNG(5);
    const slotOf = (g: Partial<Record<Slot, Item>>, it: Item | null) => (it ? (Object.keys(g) as Slot[]).find((k) => g[k] === it) : null);
    for (let t = 0; t < 400; t++) {
      const gear = randomGear(r);
      const copy = structuredClone(gear);
      const amount = r.range(0.1, 40);
      const ra = new RNG(t);
      const rb = new RNG(t);
      const got = wearRandom(ra, gear, amount);
      const worn = Object.values(copy).filter((x): x is Item => !!x);
      let want: Item | null = null;
      if (worn.length) {
        const it = rb.pick(worn);
        want = wearItem(it, amount) ? it : null;
      }
      expect(gear).toEqual(copy);
      expect(ra.state).toBe(rb.state);
      expect(slotOf(gear, got)).toBe(slotOf(copy, want));
    }
  });

  it('the price-average memo and the cached best bid/ask equal fresh scans as the clock moves both ways', () => {
    const r = new RNG(21);
    const m: MarketState = newMarket();
    const S: Settlement = { credit: () => {}, giveMat: () => {}, giveItem: () => {} };
    const mats = ['ore_copper', 'log_pine', 'herb_dawnpetal'];
    const owners = ['a', 'b', 'c', 'player'];
    const avg = (mat: string, now: number, w: number) => {
      const h = m.history[mat];
      if (!h || !h.length) return MAT[mat]?.baseValue ?? 1;
      let pq = 0;
      let q = 0;
      for (let i = h.length - 1; i >= 0 && h[i].t >= now - w; i--) {
        pq += h[i].p * h[i].q;
        q += h[i].q;
      }
      return q ? pq / q : h[h.length - 1].p;
    };
    const best = (mat: string, side: 'buy' | 'sell', skip?: string) => {
      let b: Order | undefined;
      for (const o of m.orders) if (o.mat === mat && o.side === side && o.owner !== skip && (!b || (side === 'buy' ? o.price > b.price : o.price < b.price))) b = o;
      return b;
    };
    let now = 0;
    for (let i = 0; i < 3000; i++) {
      if (r.chance(0.3)) now += r.int(0, 400);
      const mat = r.pick(mats);
      if (r.chance(0.1) && m.orders.length) takeOrder(m, r.pick(m.orders));
      else if (r.chance(0.5)) placeOrder(m, S, now, r.pick(owners), r.chance(0.5) ? 'buy' : 'sell', mat, r.int(10, 40) / 2, r.int(1, 5));
      // asks at other times, earlier ones too (marketChatter looks an hour back)
      const at = now + r.pick([0, 0, -3600, -r.int(0, 900), r.int(0, 2000)]);
      for (const w of [1800, 3600, 7200]) expect(avgPrice(m, mat, at, w)).toBe(avg(mat, at, w));
      for (const skip of [undefined, ...owners]) {
        expect(bestBid(m, mat, skip)).toBe(best(mat, 'buy', skip));
        expect(bestAsk(m, mat, skip)).toBe(best(mat, 'sell', skip));
      }
    }
  });

  it('lowestDurFrac equals the lowest durability(it) / maxDurability(it), damaged values included', () => {
    const r = new RNG(9);
    for (let t = 0; t < 400; t++) {
      const gear = randomGear(r);
      let m = 1;
      for (const it of Object.values(gear)) if (it) m = Math.min(m, durability(it) / maxDurability(it));
      expect(lowestDurFrac(gear)).toBe(m);
    }
  });

  it('vendorFloor equals the formula for every material', () => {
    // (Gathering 2: a curio's floor is the collector's price)
    for (const m of MATERIALS)
      expect(vendorFloor(m.id)).toBe(Math.max(1, isCurio(m.id) ? Math.round(MAT[m.id].baseValue * COLLECTOR_SHARE) : Math.floor(MAT[m.id].baseValue * 0.35)));
    expect(() => vendorFloor('no_such_material')).toThrow();
  });

  it('known recipes: the best-first order is the stable sort, kept while levels stay inside their xp band', () => {
    const g = new Game(newGame('Known3e'));
    const a = g.s.agents[0];
    const k = knownRecipes(a);
    expect(k.sorted).toEqual(k.order.map((i) => k.list[i]));
    expect(k.sorted).toEqual([...k.list].sort((x, y) => y.level - x.level));
    const sk = k.list[0]?.skill ?? 'smithing';
    const l = levelForXp(a.xp[sk]);
    // a little xp inside the same level: the same entry
    a.xp[sk] = Math.min(xpForLevel(l + 1) - 1, a.xp[sk] + 1);
    expect(knownRecipes(a)).toBe(k);
    // a damaged xp value reads as level 1, as levelForXp says
    a.xp[sk] = NaN;
    const k2 = knownRecipes(a);
    expect(k2.list.every((r) => r.skill !== sk || r.level <= 1)).toBe(true);
  });
});
