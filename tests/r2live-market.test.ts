// R2-live W1.2 (docs/design/r2-live.md §6): the market by parts. A whole one is ~460 kB and changes every other second.
import { describe, expect, it } from 'vitest';
import { marketParts } from '../server/marketwire';
import { mirrorFor } from '../server/viewer';
import { RNG } from '../src/core/rng';
import { sponsorOwner } from '../src/game/caravans';
import type { Game } from '../src/game/game';
import { makeItem } from '../src/game/loot';
import { avgPrice, bestAsk, bestBid, bookDepth, listItem, ordersFor, placeOrder, takeOrder } from '../src/game/market';
import { ViewEncoder, partChange, takeGs } from '../src/game/realm/wire';
import { newGame } from '../src/game/save';
import { totalLevel, type GameState, type MarketState } from '../src/game/state';
import { isMarketPart, joinMarket } from '../src/net/marketview';
import { peopled } from './r2live-kit';

/** GitHub's runners are slower than the PC the budget was set on (as in pop2scale). */
const CI_SLACK = process.env.CI ? 3 : 1;

type Gs = Record<string, any>;
const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** One client of `g`: the view's messages as they cross the wire, into a state as net/realmview.ts `mirror` does it. */
function client(g: Game, as = g.actor) {
  const enc = new ViewEncoder(g, () => ({}), {}, { mirror: () => mirrorFor(g) });
  const s: GameState = newGame('Page', 3);
  const gs: Gs = {};
  const take = (sent: Gs | undefined): Gs => {
    if (!sent) return {};
    const got = wire(sent);
    takeGs(gs, wire(got)); // (the page writes into what it keeps: `got` stays as it came)
    if (got.market) s.market = gs.market;
    joinMarket(s, gs);
    return got;
  };
  return {
    s,
    gs,
    enc,
    snap: () => take(g.withActor(as, () => enc.snap()).gs as Gs),
    /** The next mirror the view sends (one delta in ten looks at it): the keys that changed. */
    next(): Gs {
      for (let i = 0; i < 10; i++) {
        const d = g.withActor(as, () => enc.delta());
        if (d.gs) return take(d.gs as Gs);
      }
      return {};
    },
  };
}

/** Past the second (or the minute) what everyone shares was made in. */
const later = (g: Game, s = 1) => (g.s.time += s);
const marketKeys = (gs: Gs) => Object.keys(gs).filter(isMarketPart).sort();
const sword = (i: number) => makeItem(new RNG(100 + i), 'sword', 3, 1, 1);

let some: Game | null = null;
/** A realm of 60 and the trade of their first six hours, shared by the tests that only need a market. */
const small = () => (some ??= peopled(60));
let many: Game | null = null;
const crowd = () => (many ??= peopled(320));

describe('R2-live: the market by parts', () => {
  it('a mirror without parts leaves the market as it is (a realm with no adventurers)', () => {
    const s = newGame('Probe', 7);
    const before = JSON.stringify(s.market);
    joinMarket(s, { market: s.market });
    expect(JSON.stringify(s.market)).toBe(before);
    expect(isMarketPart('mo.log_oak')).toBe(true);
    expect(isMarketPart('market')).toBe(false);
  });

  it('parts joined give the book the server has: per material the same orders in the same order, bestAsk, bestBid, bookDepth equal', () => {
    const g = small();
    const m = g.s.market;
    later(g);
    const c = client(g);
    const sent = c.snap();
    // the whole book went by parts, none of it in `market`
    expect([sent.market.orders, sent.market.listings, sent.market.history]).toEqual([[], [], {}]);
    const mats = [...new Set(m.orders.map((o) => o.mat))];
    expect(mats.length).toBeGreaterThan(5);
    expect(c.s.market.orders.length).toBe(m.orders.length);
    for (const mat of mats) {
      expect(ordersFor(c.s.market, mat)).toEqual(ordersFor(m, mat));
      expect(bestAsk(c.s.market, mat)).toEqual(bestAsk(m, mat));
      expect(bestBid(c.s.market, mat)).toEqual(bestBid(m, mat));
      for (const side of ['buy', 'sell'] as const) expect(bookDepth(c.s.market, mat, side)).toBe(bookDepth(m, mat, side));
    }
    expect([c.s.market.nextId, c.s.market.taxCollected]).toEqual([m.nextId, m.taxCollected]);
    // the same `market` object coming round again (realmview's mirror) keeps the book; a fresh one is filled again
    const book = c.s.market.orders;
    joinMarket(c.s, c.gs);
    expect(c.s.market.orders).toBe(book);
    c.s.market = { ...c.gs.market, orders: [], listings: [], history: {} };
    joinMarket(c.s, c.gs);
    expect(c.s.market.orders).toEqual(book);
  });

  it("the listings joined are the server's, in the order of their ids", () => {
    const g = small();
    const m = g.s.market;
    // enough of them that the sixteen buckets, one after the other, are not in id order
    for (let i = 0; i < 40; i++) listItem(m, g.now, 'a1', 'Odo', sword(i), 50 + i);
    later(g);
    const c = client(g);
    c.snap();
    const ids = c.s.market.listings.map((l) => l.id);
    expect(ids.length).toBeGreaterThanOrEqual(40);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(c.s.market.listings).toEqual(wire([...m.listings].sort((a, b) => a.id - b.id)));
  });

  it("the last 60 trades of a material come over; avgPrice over the last hour equals the server's when an hour holds fewer", () => {
    const g = small();
    const m = g.s.market;
    // a hundred buckets, two minutes apart: thirty in the last hour, prices rising (an older one kept or a newer lost shows)
    m.history.log_oak = Array.from({ length: 100 }, (_, i) => ({ t: g.now - (99 - i) * 120, p: 1 + i, q: 1 + (i % 3) }));
    later(g);
    const c = client(g);
    c.snap();
    expect(c.s.market.history.log_oak).toEqual(m.history.log_oak.slice(-60));
    expect(Object.keys(c.s.market.history).sort()).toEqual(Object.keys(m.history).filter((k) => m.history[k].length).sort());
    let checked = 0;
    for (const [mat, h] of Object.entries(m.history)) {
      expect(c.s.market.history[mat] ?? []).toEqual(h.slice(-60));
      if (h.filter((t) => t.t >= g.now - 3600).length >= 60) continue;
      expect(avgPrice(c.s.market, mat, g.now)).toBe(avgPrice(m, mat, g.now));
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('one order placed changes one part: every other part is the same frozen object as before', () => {
    const g = small();
    const mat = g.s.market.orders[0].mat;
    later(g);
    const c = client(g);
    c.snap();
    const before = marketParts(g, 'player');
    expect(Object.keys(before).length).toBeGreaterThan(20);
    expect(Object.values(before).every((p) => Object.isFrozen(p))).toBe(true);
    expect(placeOrder(g.s.market, g.settlement, g.now, 'a1', 'buy', mat, 0.1, 7)).toBe(0);
    later(g);
    const after = marketParts(g, 'player');
    expect(Object.keys(after)).toEqual(Object.keys(before));
    expect(Object.keys(after).filter((k) => after[k] !== before[k])).toEqual([`mo.${mat}`]);
    expect(Object.isFrozen(after[`mo.${mat}`])).toBe(true);
    // and on the wire: that part alone
    expect(marketKeys(c.next())).toEqual([`mo.${mat}`]);
    later(g);
    expect(marketKeys(c.next())).toEqual([]);
  });

  it("my own orders and listings are owned by player, another player's by their ref; nobody is sent the away mail", () => {
    const g = peopled(40);
    const m = g.s.market;
    const wick = g.addActor('p_w', 'p:1', newGame('Wick', 1).player);
    const bryn = g.addActor('p_b', 'p:2', newGame('Bryn', 2).player);
    const box = (mark: string) => ({ gold: 5, mats: {}, items: [Object.assign(sword(9), { uid: mark })] });
    wick.mine.mailbox = box('SECRET_WICK');
    bryn.mine.mailbox = box('SECRET_BRYN');
    m.mailbox = box('SECRET_SOLO');
    m.away = { 'p:9': { gold: 1, mats: {}, items: [], sales: 0, notes: ['SECRET_AWAY'] } };
    const both = m.orders[0].mat;
    placeOrder(m, g.settlement, g.now, 'p:1', 'sell', both, 9999, 3);
    placeOrder(m, g.settlement, g.now, 'p:2', 'sell', both, 9998, 3);
    // (a part that holds only the cargo of a wagon someone paid for, and no plain ref of theirs)
    placeOrder(m, g.settlement, g.now, sponsorOwner('p:1'), 'sell', 'probe_cargo', 9997, 3);
    listItem(m, g.now, 'p:1', 'Wick', sword(1), 100);
    listItem(m, g.now, 'p:2', 'Bryn', sword(2), 100);
    later(g);

    /** What today's mirror (no adventurers) would send them of the market. */
    const today = (a: typeof wick) => {
      const folk = g.sim.folk;
      g.sim.folk = null;
      const v = wire(g.withActor(a, () => mirrorFor(g)));
      g.sim.folk = folk;
      expect([...marketKeys(v), ...('folk' in v ? ['folk'] : [])]).toEqual([]);
      return v.market as MarketState;
    };
    const sent: string[] = [];
    const see = (a: typeof wick) => {
      const c = client(g, a);
      sent.push(JSON.stringify(c.snap()));
      const t = today(a);
      expect(c.gs.market.away).toBeUndefined();
      expect(c.s.market.mailbox).toEqual(t.mailbox);
      expect(c.s.market.orders).toEqual(t.orders);
      expect(c.s.market.listings).toEqual(t.listings);
      for (const [mat, h] of Object.entries(t.history)) expect(c.s.market.history[mat] ?? []).toEqual(h.slice(-60));
      return {
        owners: c.s.market.orders.filter((o) => o.price > 9000).map((o) => o.owner),
        sellers: c.s.market.listings.slice(-2).map((l) => l.seller),
      };
    };
    // Wick, then Bryn on the parts just made for Wick, then Wick again
    expect(see(wick)).toEqual({ owners: ['player', 'p:2', 'sponsor'], sellers: ['player', 'p:2'] });
    expect(see(bryn)).toEqual({ owners: ['p:1', 'player', 'sponsor:p:1'], sellers: ['p:1', 'player'] });
    expect(see(wick)).toEqual({ owners: ['player', 'p:2', 'sponsor'], sellers: ['player', 'p:2'] });
    expect(sent.map((t) => [...new Set(t.match(/SECRET_[A-Z]+/g) ?? [])])).toEqual([['SECRET_WICK'], ['SECRET_BRYN'], ['SECRET_WICK']]);
    // one copy each, kept for them alone
    const w = marketParts(g, 'p:1');
    const b = marketParts(g, 'p:2');
    expect(w[`mo.${both}`]).not.toBe(b[`mo.${both}`]);
    expect(marketParts(g, 'p:1')[`mo.${both}`]).toBe(w[`mo.${both}`]);
    expect(Object.isFrozen(w[`mo.${both}`])).toBe(true);
    // the book itself is as it was
    expect(m.orders.filter((o) => o.price > 9000).map((o) => o.owner)).toEqual(['p:1', 'p:2', 'sponsor:p:1']);
  });

  it("a material whose last order goes sends an empty part, and the page's book loses it", () => {
    const g = small();
    const m = g.s.market;
    const mat = m.orders[0].mat;
    const listed = listItem(m, g.now, 'a1', 'Odo', sword(50), 60);
    const bucket = `ml.${listed.id & 15}`;
    later(g);
    const c = client(g);
    c.snap();
    expect(bookDepth(c.s.market, mat, 'buy') + bookDepth(c.s.market, mat, 'sell')).toBeGreaterThan(0);
    for (const o of [...ordersFor(m, mat)]) takeOrder(m, o);
    m.listings = m.listings.filter((l) => (l.id & 15) !== (listed.id & 15));
    later(g);
    const got = c.next();
    expect([got[`mo.${mat}`], got[bucket]]).toEqual([[], []]);
    expect(c.s.market.orders.filter((o) => o.mat === mat)).toEqual([]);
    expect(c.s.market.listings.some((l) => (l.id & 15) === (listed.id & 15))).toBe(false);
    expect(c.s.market.orders.length).toBe(m.orders.length);
    // still empty a second later: the same frozen array, not sent again
    const empty = marketParts(g, 'player')[`mo.${mat}`];
    expect([Object.isFrozen(empty), empty.length]).toEqual([true, 0]);
    later(g);
    expect(marketParts(g, 'player')[`mo.${mat}`]).toBe(empty);
    expect(marketKeys(c.next())).not.toContain(`mo.${mat}`);
  });

  it('a list goes by its rows: those gone, those new or changed; whole when its keys are out of order or it is no shorter', () => {
    const was = [[1, 'a'], [2, 'b'], [3, 'c'], [4, 'd']];
    const to = (now: any[]) => {
      const c = partChange(was, now);
      const gs: Gs = { k: wire(was) };
      takeGs(gs, wire({ k: c ?? now }));
      expect(gs.k).toEqual(now);
      return c;
    };
    expect(to([[1, 'a'], [3, 'C'], [4, 'd'], [5, 'e']])).toEqual({ d: [2], u: [[3, 'C'], [5, 'e']] });
    expect(to(wire(was))).toEqual({ d: [], u: [] });
    expect(to([[2, 'b'], [1, 'a'], [3, 'c'], [4, 'd']])).toBeNull();
    expect(to([[8, 'x'], [9, 'y']])).toBeNull();
    expect(to([])).toBeNull();
    // anything else in `gs` is taken as it is
    const gs: Gs = { rift: { d: 1 }, market: { a: 1 } };
    takeGs(gs, { rift: null, market: { b: 2 }, new: [1] });
    expect(gs).toEqual({ rift: null, market: { b: 2 }, new: [1] });
  });

  it("minutes of trade, two players: each page that misses nothing ends with exactly the server's book, their own orders read player", () => {
    const g = peopled(120);
    const m = g.s.market;
    const wick = g.addActor('p_w', 'p:1', newGame('Wick', 1).player);
    const bryn = g.addActor('p_b', 'p:2', newGame('Bryn', 2).player);
    const pages = [client(g, wick), client(g, bryn)];
    for (const c of pages) c.snap();
    const mats = [...new Set(m.orders.map((o) => o.mat))];
    let patches = 0;
    for (let s = 1; s <= 180; s++) {
      for (let i = 0; i < 20; i++) g.update(0.05);
      // their own come and go among the adventurers'
      const [ref, mat] = [s % 2 ? 'p:1' : 'p:2', mats[s % mats.length]];
      if (s % 3 === 0) placeOrder(m, g.settlement, g.now, ref, 'sell', mat, 9000 + s, 2);
      if (s % 7 === 0) for (const o of m.orders.filter((x) => x.owner === ref).slice(0, 1)) takeOrder(m, o);
      if (s % 10 === 0) listItem(m, g.now, ref, 'Wick', sword(s), 100 + s);
      // (written in place, as a mark-down is)
      if (s % 11 === 0 && m.listings.length) m.listings[m.listings.length - 1].price += 1;
      later(g);
      pages.forEach((c, i) => {
        const got = c.next();
        patches += marketKeys(got).filter((k) => !Array.isArray(got[k])).length;
        if (s % 20) return;
        const me = i ? 'p:2' : 'p:1';
        const mine = <T>(v: T): T => JSON.parse(JSON.stringify(v).replaceAll(`"${me}"`, '"player"')) as T;
        expect(c.s.market.orders).toEqual(mine([...m.orders].sort((a, b) => a.id - b.id)));
        expect(c.s.market.listings).toEqual(mine([...m.listings].sort((a, b) => a.id - b.id)));
        for (const [mat, h] of Object.entries(m.history)) expect(c.s.market.history[mat] ?? []).toEqual(h.slice(-60));
        expect(JSON.stringify(c.gs)).not.toContain(`"${me}"`);
        const rows = g.s.agents.length;
        expect((c.gs.folk as unknown[]).length).toBeLessThanOrEqual(rows);
      });
    }
    expect(patches).toBeGreaterThan(50);
  });

  it("budget: 320 adventurers, 60 s: under 6 kB/s a player after the snapshot; the snapshot's market under 350 kB", () => {
    const g = crowd();
    const c = client(g);
    const snap = c.snap();
    const isMarket = (k: string) => k === 'market' || isMarketPart(k);
    const sizeOf = (gs: Gs, keep: (k: string) => boolean) => Object.entries(gs).reduce((n, [k, v]) => (keep(k) ? n + JSON.stringify({ [k]: v }).length : n), 0);
    const first = sizeOf(snap, isMarket);
    let all = 0;
    let market = 0;
    let parts = 0;
    for (let i = 1; i <= 1200; i++) {
      g.update(0.05);
      if (i % 2) continue;
      const d = c.enc.delta();
      if (!d.gs) continue;
      const gs = d.gs as Gs;
      all += JSON.stringify(gs).length;
      market += sizeOf(gs, isMarket);
      parts += marketKeys(gs).length;
    }
    console.log(`r2live market: snapshot ${first} B; mirror ${all} B a minute (market ${market} B, ${parts} parts)`);
    expect(first).toBeLessThan(350_000);
    expect(parts).toBeGreaterThan(20); // (they did trade)
    expect(all / 60).toBeLessThan(6000);
  });

  it('budget: marketParts under 4 ms at 320 adventurers, once a second for everyone together, not once a player', () => {
    const g = crowd();
    const took: number[] = [];
    for (let n = 0; n < 15; n++) {
      for (let i = 0; i < 20; i++) g.update(0.05);
      later(g);
      const t0 = performance.now();
      marketParts(g, 'player');
      took.push(performance.now() - t0);
    }
    took.sort((a, b) => a - b);
    console.log(`r2live marketParts: best ${took[0].toFixed(2)} ms, median ${took[7].toFixed(2)} ms, max ${took[14].toFixed(2)} ms`);
    // the fastest run is what it costs: the median also counts whatever else the machine is doing
    expect(took[0]).toBeLessThan(4 * CI_SLACK);
    g.s.time = Math.floor(g.now) + 1.1;
    const one = marketParts(g, 'p:1');
    const mat = g.s.market.orders[0].mat;
    placeOrder(g.s.market, g.settlement, g.now, 'a1', 'buy', mat, 0.1, 7);
    // another player within the same second: what was made for the first, not the book read again
    later(g, 0.5);
    const two = marketParts(g, 'p:2');
    expect(Object.keys(two).filter((k) => two[k] !== one[k])).toEqual([]);
    later(g, 0.5);
    expect(marketParts(g, 'p:2')[`mo.${mat}`]).not.toBe(one[`mo.${mat}`]);
  });

  it("the realm's list goes with them: a row each in realm order, frozen, made once a minute for everyone", () => {
    const g = small();
    g.s.time = (Math.floor(g.now / 60) + 1) * 60 + 1;
    const list = () => mirrorFor(g).folk as unknown[][];
    const rows = list();
    expect(Object.isFrozen(rows)).toBe(true);
    expect(rows.map((r) => `a${r[0]}`)).toEqual(g.s.agents.map((a) => a.id));
    const a = g.s.agents[0];
    const folk = g.sim.folk!;
    expect(rows[0]).toEqual([
      Number(a.id.slice(1)), a.name, a.personality, g.sim.combatLevel(a), totalLevel(a.xp), Math.round(a.gold), a.kills, a.deepest ?? 0, a.online ? 1 : 0, folk.body(a)?.act ?? 'idle', folk.where(a),
    ]);
    a.kills += 1000;
    later(g, 30);
    expect(list()).toBe(rows);
    later(g, 30);
    expect(list()[0][6]).toBe(a.kills);
    g.sim.folk = null;
    expect('folk' in mirrorFor(g)).toBe(false);
    g.sim.folk = folk;
  });
});
