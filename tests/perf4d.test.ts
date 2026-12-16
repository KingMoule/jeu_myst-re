import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MATERIALS } from '../src/data/items';
import { BOND_CAP, adjustBond, bondsEdited, fadeBonds } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { avgPrice, bestBid, newMarket, placeOrder, priceView, type Settlement } from '../src/game/market';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

/** adjustBond as it was before perf 4d (the full clean-up pass on every change). */
function oldAdjustBond(a: AgentState, ref: string, d: number) {
  if (ref === a.id || !Number.isFinite(d) || d === 0) return;
  const b = (a.bonds ??= {});
  const cur = b[ref] ?? 0;
  const v0 = (Number.isFinite(cur) ? cur : 0) + d;
  const v = Number.isFinite(v0) ? Math.max(-100, Math.min(100, v0)) : 0;
  if (Math.abs(v) < 0.5) delete b[ref];
  else b[ref] = Math.round(v * 10) / 10;
  let n = 0;
  let weakest: string | undefined;
  let wv = Infinity;
  for (const k of Object.keys(b)) {
    const x = b[k];
    if (!Number.isFinite(x)) delete b[k];
    else {
      n++;
      if (Math.abs(x) < wv) {
        wv = Math.abs(x);
        weakest = k;
      }
    }
  }
  if (n === BOND_CAP + 1) delete b[weakest!];
  else if (n > BOND_CAP) {
    const keys = Object.keys(b);
    keys.sort((x, y) => Math.abs(b[x]) - Math.abs(b[y]));
    for (const k of keys.slice(0, keys.length - BOND_CAP)) delete b[k];
  }
}

/** fadeBonds as it was before perf 4d. */
function oldFadeBonds(a: AgentState, f = 0.97) {
  if (!a.bonds) return;
  for (const k of Object.keys(a.bonds)) {
    const c = a.bonds[k] * f;
    const v = Number.isFinite(c) ? Math.max(-100, Math.min(100, c)) : 0;
    if (Math.abs(v) < 1) delete a.bonds[k];
    else a.bonds[k] = Math.round(v * 10) / 10;
  }
}

/** The buyer's holdings ledger as Merchants.onTrade kept it before perf 4d (HELD_CAP 10), and the seller's resale. */
function oldHeldBuy(h: Record<string, number>, mat: string, q: number) {
  h[mat] = (h[mat] ?? 0) + q;
  let n = 0;
  let low: string | undefined;
  let lv = Infinity;
  let odd = false;
  for (const k of Object.keys(h)) {
    n++;
    const x = h[k];
    if (!Number.isFinite(x)) odd = true;
    else if (x < lv) {
      lv = x;
      low = k;
    }
  }
  if (n === 11 && !odd && low !== undefined) delete h[low];
  else if (n > 10) {
    const keys = Object.keys(h);
    keys.sort((x, y) => h[x] - h[y]);
    for (const k of keys.slice(0, keys.length - 10)) delete h[k];
  }
}
function oldHeldSell(h: Record<string, number>, mat: string, q: number) {
  const resold = Math.min(q, h[mat] ?? 0);
  if (resold > 0) {
    h[mat] -= resold;
    if (h[mat] <= 0) delete h[mat];
  }
}

describe('Perf 4d: cheaper trade bookkeeping, same results', () => {
  it("adjustBond's book gives the very maps the full pass did (fades, leavers and outside edits included)", () => {
    const r = new RNG(41);
    // '7' is an array-index key (it enumerates first): it always takes the full pass
    const refs = [...Array.from({ length: 13 }, (_, i) => `a${i}`), 'player', '7'];
    for (let run = 0; run < 6; run++) {
      const a = { id: 'me', bonds: {} } as AgentState;
      const b = { id: 'me', bonds: {} } as AgentState;
      for (let i = 0; i < 5000; i++) {
        const roll = r.next();
        if (roll < 0.01) {
          const f = 0.5 + r.next() * 0.5;
          fadeBonds(a, f);
          oldFadeBonds(b, f);
          expect(Object.entries(a.bonds!)).toEqual(Object.entries(b.bonds!));
          continue;
        }
        if (roll < 0.02) {
          // a leaver is forgotten by everyone (Sim.removeAgent)
          const k = r.pick(refs);
          delete a.bonds![k];
          delete b.bonds![k];
          bondsEdited(a);
          continue;
        }
        if (roll < 0.025) {
          // a damaged value written from outside bonds.ts
          const k = r.pick(refs);
          const bad = r.pick([NaN, Infinity, null, 'x']) as number;
          a.bonds![k] = bad;
          b.bonds![k] = bad;
          bondsEdited(a);
          continue;
        }
        const ref = r.chance(0.03) ? 'me' : r.pick(refs);
        const d = r.chance(0.15) ? r.pick([0.3, -0.3, 0, NaN, 400]) : r.int(-6, 6) || 1;
        adjustBond(a, ref, d);
        oldAdjustBond(b, ref, d);
        expect(Object.entries(a.bonds!)).toEqual(Object.entries(b.bonds!));
      }
    }
  });

  it('a fade keeps the book in step', () => {
    const r = new RNG(9);
    const refs = Array.from({ length: 12 }, (_, i) => `a${i}`);
    const a = { id: 'me', bonds: {} } as AgentState;
    const b = { id: 'me', bonds: {} } as AgentState;
    for (let i = 0; i < 3000; i++) {
      if (r.chance(0.05)) {
        const f = r.pick([0.97, 0.6, 0.3]);
        fadeBonds(a, f);
        oldFadeBonds(b, f);
      } else {
        const ref = r.pick(refs);
        const d = r.int(-5, 5);
        adjustBond(a, ref, d);
        oldAdjustBond(b, ref, d);
      }
      expect(Object.entries(a.bonds!)).toEqual(Object.entries(b.bonds!));
      expect(Object.keys(a.bonds!).length).toBeLessThanOrEqual(BOND_CAP);
    }
  });

  it("a buyer's holdings ledger takes the same lines as before, resales and full ledgers included", () => {
    const g = new Game(newGame('Perf4dHeld', 4), 4);
    const [x, y] = g.s.agents;
    const r = new RNG(17);
    const mats = MATERIALS.slice(0, 16).map((m) => m.id);
    const ref: Record<string, Record<string, number>> = { [x.id]: {}, [y.id]: {} };
    for (let i = 0; i < 4000; i++) {
      const [b, s] = r.chance(0.5) ? [x, y] : [y, x];
      const mat = r.pick(mats);
      const q = r.int(1, 6);
      g.sim.merchants.onTrade(mat, r.range(1, 30), q, b.id, s.id);
      oldHeldBuy(ref[b.id], mat, q);
      oldHeldSell(ref[s.id], mat, q);
      expect(Object.entries(b.spec?.held ?? {})).toEqual(Object.entries(ref[b.id]));
      expect(Object.entries(s.spec?.held ?? {})).toEqual(Object.entries(ref[s.id]));
    }
  });

  it("the shared price view still equals a fresh computation after each trade in one instant", () => {
    const m = newMarket();
    const s: Settlement = { credit: () => {}, giveMat: () => {}, giveItem: () => {} };
    const mats = MATERIALS.slice(0, 12).map((x) => x.id);
    const withBid = mats.map((_, i) => i % 3 === 0);
    const r = new RNG(5);
    let now = 1000;
    for (let i = 0; i < 1500; i++) {
      if (r.chance(0.05)) now += r.int(1, 200);
      const mat = r.pick(mats);
      placeOrder(m, s, now, `a${r.int(1, 9)}`, r.chance(0.5) ? 'buy' : 'sell', mat, r.range(2, 20), r.int(1, 5), true, r.chance(0.5));
      const v = priceView(m, now, 3600, mats, withBid);
      for (let k = 0; k < mats.length; k++) {
        let want = avgPrice(m, mats[k], now, 3600);
        if (withBid[k]) want = Math.max(want, bestBid(m, mats[k])?.price ?? 0);
        expect(v[k]).toBe(want);
      }
    }
  });
});
