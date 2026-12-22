// QA S3.4a (the economy by player id): attacks beyond the swarm's tests. docs/design/server-s3.md "Build plan S3.4a" §3,
// §9 "QA attacks". Every order of leaving, joining, saving and filling around one ask and one bid; joining twice; refs and
// goods named like an object's own keys; a damaged `away`; the ops' arguments; scripted (not random) attacks on coin and
// goods; a keeper over 10 minutes with three players, twice; damaged solo saves; the S2 realm host over a restart.
// Staging: tests/s33b-kit.ts, tests/s34-kit.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { RNG } from '../src/core/rng';
import { charOf, type Actor } from '../src/game/actor';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply, takeSnapshot } from '../src/game/history';
import { countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { AWAY_GEAR } from '../src/game/mail';
import { LISTING_TAX, MARKET_TAX } from '../src/game/market';
import { act, OPS, opArgs, type OpDef } from '../src/game/ops';
import { buyGearListing, cancelMyOrder, claimMailbox, delistMine, listGear, marketBuy, marketSell } from '../src/game/playerops';
import { migrate, newGame, saveJson } from '../src/game/save';
import { as, fresh, heard, SEED, second, withKeeper } from './s33b-kit';
import { agentOrder, type Away, bargains, clearBook, drift, fillBags, leave, purse, rejoin, stock, tradeAtPost } from './s34-kit';

// the wall clock and Math.random pinned: whole saves are compared
let rnd = 1;
beforeAll(() => {
  vi.useFakeTimers({ now: 1797000000000, toFake: ['Date'] });
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const sword = (seed = 3) => makeItem(new RNG(seed), 'sword', 1, 9, 2);
const gearSlot = (g: Game) => g.p.inv.findIndex((e) => e?.kind === 'item');

/** Every unit of `mat` in the realm: bags, vaults, mailboxes, held mail, asks. */
function goods(g: Game, mat: string): number {
  let n = 0;
  for (const p of g.roster) n += countMat(charOf(g, p).inv, mat) + (p.mine.mailbox?.mats[mat] ?? 0);
  n += g.s.market.mailbox.mats[mat] ?? 0;
  for (const m of Object.values(g.s.market.away ?? {})) n += m.mats[mat] ?? 0;
  for (const w of g.s.agents) n += w.bag[mat] ?? 0;
  for (const o of g.s.market.orders) if (o.side === 'sell' && o.mat === mat) n += o.qty;
  return n;
}
/** Every piece of gear the players, the post and the realm's mail hold (sorted uids: a copy shows as a repeat). */
function gear(g: Game): string[] {
  const out: string[] = [];
  for (const p of g.roster) {
    for (const e of charOf(g, p).inv) if (e?.kind === 'item') out.push(e.item.uid);
    for (const it of p.mine.mailbox?.items ?? []) out.push(it.uid);
  }
  for (const it of g.s.market.mailbox.items) out.push(it.uid);
  for (const m of Object.values(g.s.market.away ?? {})) for (const it of m.items) out.push(it.uid);
  for (const l of g.s.market.listings) out.push(l.item.uid);
  return out.sort();
}

describe('QA S3.4a: every order of leaving, joining, saving and filling', () => {
  // L leave, J join, F one fill of b's ask (5 of 40 at 10) and of b's bid (3 of 40 at 4), S the realm saved and loaded
  const paths: string[] = [];
  const walk = (p: string, inGame: boolean, n: number) => {
    if (n === 0) return void paths.push(p);
    walk(p + 'F', inGame, n - 1);
    walk(p + (inGame ? 'L' : 'J'), !inGame, n - 1);
    if (!inGame && !p.endsWith('S')) walk(p + 'S', inGame, n - 1);
  };
  walk('', true, 6);

  it(`${paths.length} scripts of six steps: whatever the order, b ends with exactly what the fills owe, once, and nothing is left on the realm`, () => {
    let g = fresh();
    for (const path of paths) {
      clearBook(g, 'log_ash', 'hide');
      delete g.s.market.away;
      let b: Actor | null = second(g);
      let doc: Away | null = null;
      purse(g, b, 1000, { log_ash: 40 });
      as(g, b, () => (marketSell(g, 'log_ash', 10, 40), marketBuy(g, 'hide', 4, 40)));
      stock(g.s.agents[0], 5000, { hide: 100, log_ash: 0 });
      const d0 = drift(g) - 0;
      const n0 = [goods(g, 'log_ash'), goods(g, 'hide')];
      let out = 0; // the coin of b while they are out of the game
      let fills = 0;
      for (const c of path) {
        const w = g.s.agents[0];
        if (c === 'L') {
          doc = leave(g, b!);
          out = doc.ch.gold;
          b = null;
        } else if (c === 'J') {
          b = rejoin(g, doc!);
          out = 0;
        } else if (c === 'S') g = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
        else {
          expect([agentOrder(g, w, 'buy', 'log_ash', 10, 5), agentOrder(g, w, 'sell', 'hide', 4, 3)], path).toEqual([5, 3]);
          fills++;
        }
        expect(drift(g) + out, `${path} at ${c}`).toBeCloseTo(d0, 5);
      }
      b ??= rejoin(g, doc!);
      const p = charOf(g, b);
      expect(p.gold, path).toBeCloseTo(1000 - 160 + fills * 50 * (1 - MARKET_TAX), 5);
      expect(countMat(p.inv, 'hide'), path).toBe(3 * fills);
      expect([goods(g, 'log_ash'), goods(g, 'hide')], path).toEqual(n0);
      expect(p.stats.sales ?? 0, path).toBe(fills);
      expect(g.s.market.away, path).toBeUndefined();
      expect(g.s.market.orders.filter((o) => o.owner === b!.ref).map((o) => o.qty), path).toEqual([40 - 5 * fills, 40 - 3 * fills].filter((q) => q > 0));
      g.s.market.orders = g.s.market.orders.filter((o) => o.owner !== b!.ref);
      g.removeActor(b.id);
    }
    expect(paths.length).toBeGreaterThan(80);
  }, 120_000);

  it('the same player joining twice is refused (same id, or another id with the same ref) and neither try takes the mail', () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 10);
    const doc = leave(g, b);
    g.credit(b.ref, 96, 'market sale');
    const b2 = rejoin(g, doc);
    expect(charOf(g, b2).gold).toBe(106);
    // mail put there by hand while they play: a refused join must not touch it
    g.s.market.away = { [b.ref]: { gold: 5, mats: { hide: 1 }, items: [], sales: 1 } };
    const held = JSON.stringify(g.s.market.away);
    expect(() => rejoin(g, doc)).toThrow();
    expect(() => rejoin(g, { ...doc, id: 'other' })).toThrow();
    expect(JSON.stringify(g.s.market.away)).toBe(held);
    expect(g.roster.length).toBe(2);
    expect(charOf(g, b2).gold).toBe(106);
  });

  it('an order half filled in one sweep that b leaves right after: a leave and a rejoin twice in one tick, the rest filled between: each fill paid once', () => {
    const g = fresh();
    const b = second(g);
    const c = second(g, 'Cara');
    clearBook(g, 'log_ash');
    purse(g, b, 0, { log_ash: 30 });
    purse(g, c, 1000);
    as(g, b, () => marketSell(g, 'log_ash', 10, 30));
    const now = g.now;
    const d0 = drift(g);
    let x = b;
    for (let i = 0; i < 2; i++) {
      as(g, c, () => marketBuy(g, 'log_ash', 10, 10));
      const doc = leave(g, x);
      as(g, c, () => marketBuy(g, 'log_ash', 10, 5));
      x = rejoin(g, doc);
    }
    expect(g.now).toBe(now);
    expect(charOf(g, x).gold).toBeCloseTo(300 * (1 - MARKET_TAX), 6);
    expect(countMat(charOf(g, c).inv, 'log_ash')).toBe(30);
    expect(drift(g)).toBeCloseTo(d0, 6);
    expect(g.s.market.orders.some((o) => o.mat === 'log_ash')).toBe(false);
  });

  it('b comes back with full bags to goods, gold and AWAY_GEAR pieces: all of it is theirs, and the news of the full bags is a few lines, not one a piece', () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 5);
    fillBags(g, b);
    const doc = leave(g, b);
    g.giveMat(b.ref, 'hide', 7);
    g.credit(b.ref, 50, 'gear sale');
    for (let i = 0; i < AWAY_GEAR; i++) g.giveItem(b.ref, sword(i + 1));
    const all = gear(g);
    const said = heard(g);
    const x = rejoin(g, doc);
    expect(gear(g)).toEqual(all);
    expect(x.mine.mailbox!.items.length).toBe(AWAY_GEAR);
    expect(x.mine.mailbox!.mats).toEqual({ hide: 7 });
    expect(charOf(g, x).gold).toBe(55);
    expect(g.s.market.mailbox.items.length).toBe(0);
    expect(said.every((l) => l.ref === b.ref)).toBe(true);
    expect(said.length).toBeLessThanOrEqual(3);
  });
});

describe('QA S3.4a: names, damage, arguments', () => {
  it("a ref that is an object's own name is no player's: no join, no mail; behind `p:` it is one like any other", () => {
    const g = fresh();
    for (const ref of ['constructor', '__proto__', 'toString', '']) {
      expect(() => g.addActor('x', ref, newGame('X', SEED).player), ref).toThrow();
      g.credit(ref, 50, 'market sale');
      g.giveItem(ref, sword());
    }
    expect(g.s.market.away).toBeUndefined();
    expect(g.roster.length).toBe(1);
    for (const n of ['constructor', '__proto__', '__defineGetter__']) {
      const b = second(g, n);
      purse(g, b, 1);
      const doc = leave(g, b);
      g.credit(b.ref, 50, 'market sale');
      expect(Object.keys(g.s.market.away!)).toEqual([`p:${n}`]);
      expect(charOf(g, rejoin(g, doc)).gold).toBe(51);
      expect(g.s.market.away).toBeUndefined();
    }
  });

  const damaged: [string, unknown][] = [
    ['null', null], ['a number', 5], ['a string', 'gold'], ['a list', [1]], ['empty', {}], ['gold only', { gold: 5 }],
    ['odd parts', { gold: '7', mats: 'hide', items: {}, sales: 'x' }], ['null parts', { gold: null, mats: null, items: null, sales: null }],
    ["an object's own names for goods", { gold: 1, mats: { constructor: 3, toString: 2, hide: 1 }, items: [{}, 5, null], sales: Infinity }],
  ];
  for (const [what, entry] of damaged)
    it(`a damaged entry (${what}): the supply, a snapshot, more pay on top and the join all go on; what came after the damage is paid`, () => {
      const g = fresh();
      const b = second(g);
      purse(g, b, 10);
      const doc = leave(g, b);
      const put = () => (g.s.market.away = { [b.ref]: JSON.parse(JSON.stringify(entry)) });
      // joining on the damage alone
      put();
      expect(Number.isFinite(moneySupply(g.s, g))).toBe(true);
      expect(() => takeSnapshot(g.s, g)).not.toThrow();
      const x = rejoin(g, doc);
      const bags = () => charOf(g, x).inv.filter(Boolean);
      expect(Number.isFinite(charOf(g, x).gold)).toBe(true);
      expect(Number.isFinite(charOf(g, x).stats.sales ?? 0)).toBe(true);
      expect(bags().every((e) => (e!.kind === 'mat' ? e!.id === 'hide' : !!e!.item.base))).toBe(true);
      expect(g.s.market.away).toBeUndefined();
      // more pay on top of it
      const g0 = charOf(g, x).gold;
      const h0 = countMat(charOf(g, x).inv, 'hide');
      const doc2 = leave(g, x);
      put();
      g.credit(b.ref, 20, 'market sale');
      g.giveMat(b.ref, 'hide', 2);
      g.giveItem(b.ref, sword());
      const y = rejoin(g, doc2);
      expect(charOf(g, y).gold).toBeGreaterThanOrEqual(g0 + 20);
      expect(countMat(charOf(g, y).inv, 'hide')).toBeGreaterThanOrEqual(h0 + 2);
      expect(charOf(g, y).inv.some((e) => e?.kind === 'item' && e.item.base === 'sword')).toBe(true);
    });

  it('`away` itself damaged (a number, a string, a list, null): fills and joins go on', () => {
    for (const bad of [5, 'x', [], null, true]) {
      const g = fresh();
      const b = second(g);
      purse(g, b, 10);
      const doc = leave(g, b);
      (g.s.market as { away?: unknown }).away = bad;
      expect(Number.isFinite(moneySupply(g.s, g))).toBe(true);
      g.credit(b.ref, 20, 'market sale');
      expect(charOf(g, rejoin(g, doc)).gold, String(bad)).toBe(30);
    }
  });

  it("through the ops: another player's order and listing cannot be cancelled, whatever the id's shape; the owner can, once", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    clearBook(g, 'log_ash');
    purse(g, b, 0, { log_ash: 5 });
    as(g, b, () => marketSell(g, 'log_ash', 10, 5));
    g.giveItem(b.ref, sword());
    const l = as(g, b, () => listGear(g, gearSlot(g), 50))!;
    const o = g.s.market.orders.find((x) => x.owner === b.ref)!;
    const op = (n: 'cancelMyOrder' | 'delistMine', id: unknown) => {
      const args = opArgs(OPS[n] as OpDef, [id], g);
      return args ? (act(g, n, args[0] as number) as boolean) : 'bad';
    };
    for (const away of [false, true]) {
      if (away) leave(g, b);
      expect([op('cancelMyOrder', o.id), op('delistMine', l.id)]).toEqual([false, false]);
      for (const id of [String(o.id), [o.id], { id: o.id }, -o.id, NaN, null, 'constructor']) expect(op('cancelMyOrder', id)).toBe('bad');
      expect(g.s.market.orders).toContain(o);
      expect(g.s.market.listings).toContain(l);
    }
    const b2 = second(g);
    purse(g, b2, 0);
    expect(g.actor).toBe(a);
    expect(as(g, b2, () => [op('cancelMyOrder', o.id), op('cancelMyOrder', o.id), op('delistMine', l.id), op('delistMine', l.id)])).toEqual([true, false, true, false]);
    expect(countMat(charOf(g, b2).inv, 'log_ash')).toBe(5);
  });

  it('a bid under the smallest price step (0.01, any price the wire lets through) and its cancel make no coin', () => {
    const g = fresh();
    clearBook(g, 'log_ash');
    purse(g, g.actor, 1000);
    const d0 = drift(g);
    for (const price of [0.01, 0.05, 0.0999, 1e-9]) {
      const args = opArgs(OPS.marketBuy as OpDef, ['log_ash', price, 1000], g)!;
      act(g, 'marketBuy', ...(args as [string, number, number]));
      expect(drift(g), `bid at ${price}`).toBeCloseTo(d0, 6);
      for (const o of [...g.s.market.orders]) if (o.owner === g.actor.ref) cancelMyOrder(g, o.id);
      expect(drift(g), `cancelled at ${price}`).toBeCloseTo(d0, 6);
      expect(g.p.gold).toBeCloseTo(1000, 6);
    }
  });

  it("an order for a good named like an object's own key is no order (the wire takes any id)", () => {
    const g = fresh();
    purse(g, g.actor, 1000);
    const n = g.s.market.orders.length;
    for (const id of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty']) {
      expect(marketBuy(g, id, 1, 5), id).toBe(-1);
      expect(marketSell(g, id, 1, 5), id).toBeNull();
    }
    expect(g.s.market.orders.length).toBe(n);
    expect(g.p.gold).toBe(1000);
  });
});

describe('QA S3.4a: scripted attacks on coin and goods', () => {
  /** Three players with goods and coin on an empty book; `ok` checks coin against the ledger, goods and gear one by one. */
  function table() {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cara');
    clearBook(g, 'log_ash', 'hide');
    g.s.market.listings = [];
    for (const p of [a, b, c]) {
      purse(g, p, 1000, { log_ash: 50, hide: 50 });
      g.giveItem(p.ref, sword(p === a ? 1 : p === b ? 2 : 3));
    }
    const d0 = drift(g);
    const n0 = [goods(g, 'log_ash'), goods(g, 'hide')];
    const i0 = gear(g);
    const t0 = g.s.market.taxCollected;
    const out0 = ledgerTotals(g.s).gout;
    const ok = (what: string, out = 0) => {
      expect(drift(g) + out, what).toBeCloseTo(d0, 5);
      expect([goods(g, 'log_ash'), goods(g, 'hide')], what).toEqual(n0);
      expect(gear(g), what).toEqual(i0);
      // the players' trades write nothing in the ledger but the tax, once
      expect(ledgerTotals(g.s).gout - out0, what).toBeCloseTo(g.s.market.taxCollected - t0, 6);
      for (const p of g.roster) expect(charOf(g, p).gold, what).toBeGreaterThanOrEqual(-1e-9);
    };
    return { g, a, b, c, ok, tax: () => g.s.market.taxCollected - t0 };
  }

  it('two players selling the same goods to each other fifty times lose exactly the tax; one alone cannot trade with themself', () => {
    const { g, a, b, ok, tax } = table();
    for (let i = 0; i < 50; i++) {
      const [s, t] = i % 2 ? [a, b] : [b, a];
      as(g, s, () => marketSell(g, 'log_ash', 7.3, 20));
      expect(as(g, t, () => marketBuy(g, 'log_ash', 7.35, 20))).toBe(20);
      ok(`round ${i}`);
    }
    expect(tax()).toBeCloseTo(50 * 20 * 7.3 * MARKET_TAX, 5);
    expect(charOf(g, a).gold + charOf(g, b).gold).toBeCloseTo(2000 - tax(), 5);
    as(g, a, () => marketSell(g, 'hide', 5, 10));
    expect(as(g, a, () => marketBuy(g, 'hide', 6, 10))).toBe(0);
    ok('both sides of a resting');
    // b's bid passes a's, a's ask is served to b: a's own crossed bid stays
    expect(as(g, b, () => marketBuy(g, 'hide', 6, 10))).toBe(10);
    ok("b buys a's ask");
  });

  it('a buy, a fill and a cancel in the same tick, in every order, and the cancel twice', () => {
    for (const order of ['bsc', 'bcs', 'sbc', 'bscc', 'bccs']) {
      const { g, a, b, ok } = table();
      const mine = () => g.s.market.orders.find((o) => o.owner === a.ref && o.side === 'buy');
      let id = -1;
      for (const ch of order) {
        if (ch === 'b') as(g, a, () => marketBuy(g, 'hide', 9.17, 30)), (id = mine()?.id ?? id);
        if (ch === 's') as(g, b, () => marketSell(g, 'hide', 8.88, 12));
        if (ch === 'c') as(g, a, () => cancelMyOrder(g, id));
        ok(`${order}: ${ch}`);
      }
    }
  });

  it("a listing bought just before, and just after, its owner leaves; delisted and bought at once; the owner buying their own", () => {
    for (const first of ['buy', 'leave']) {
      const { g, b, c, ok } = table();
      const l = as(g, b, () => listGear(g, gearSlot(g), 100))!;
      ok('listed');
      let doc: Away | undefined;
      if (first === 'leave') doc = leave(g, b);
      const gone = doc ? doc.ch : null;
      expect(as(g, c, () => buyGearListing(g, l.id))?.id).toBe(l.id);
      expect(as(g, c, () => buyGearListing(g, l.id))).toBeNull();
      doc ??= leave(g, b);
      const x = rejoin(g, doc);
      ok(`${first} first`);
      expect(charOf(g, x).gold).toBeCloseTo(1000 + 100 * (1 - LISTING_TAX), 6);
      expect(gone === null || gone.gold === 1000 || charOf(g, x) === gone).toBe(true);
    }
    const { g, a, b, ok } = table();
    const l = as(g, a, () => listGear(g, gearSlot(g), 100))!;
    expect(as(g, a, () => delistMine(g, l.id))).toBe(true);
    expect(as(g, b, () => buyGearListing(g, l.id))).toBeNull();
    ok('delisted, then bought');
    const l2 = as(g, a, () => listGear(g, gearSlot(g), 100))!;
    expect(as(g, a, () => buyGearListing(g, l2.id))?.id).toBe(l2.id);
    expect(charOf(g, a).gold).toBeCloseTo(1000 - 100 * LISTING_TAX, 6);
    ok('their own');
  });

  it("one sweep through three owners' asks (in, away, an adventurer) then the mailbox emptied twice with bags half full", () => {
    const { g, a, b, c, ok } = table();
    as(g, a, () => marketSell(g, 'log_ash', 3, 20));
    as(g, b, () => marketSell(g, 'log_ash', 2.5, 20));
    const w = g.s.agents[0];
    const doc = leave(g, b);
    const out = doc.ch.gold;
    const lost = [countMat(doc.ch.inv, 'log_ash'), countMat(doc.ch.inv, 'hide')];
    w.bag.log_ash = (w.bag.log_ash ?? 0) + 0;
    fillBags(g, c);
    expect(as(g, c, () => marketBuy(g, 'log_ash', 3.33, 40))).toBe(40);
    const x = rejoin(g, doc);
    ok('swept');
    expect(out).toBe(1000);
    expect(lost).toEqual([30, 50]);
    expect(charOf(g, x).gold).toBeCloseTo(1000 + 50 * (1 - MARKET_TAX), 6);
    // (their bags hold a stack of ash with room: whatever did not fit is in their own mailbox)
    charOf(g, c).inv[charOf(g, c).inv.findIndex((e) => e?.kind === 'mat' && e.id === 'ore_copper')] = null;
    as(g, c, () => (claimMailbox(g), claimMailbox(g)));
    ok('claimed');
    expect(countMat(charOf(g, c).inv, 'log_ash') + (c.mine.mailbox?.mats.log_ash ?? 0)).toBe(90);
  });
});

describe('QA S3.4a: a keeper over ten minutes', () => {
  const FILES = /game[\\/](market|mail|bonds|telemetry|chronicle|history|playerops)\.ts/;
  const EARLY = 1500;
  /** `ticks` updates (6000: ten minutes) of three players' bargains, adventurers at the post, b and c coming and going at odd moments. */
  function run(ticks: number) {
    rnd = 99;
    const { g, a, b } = withKeeper();
    let c = second(g, 'Cara');
    c.rt.invuln = 1e9;
    let x = b;
    for (const p of [a, x, c]) bargains(g, p);
    const d0 = drift(g);
    const bad = new Set<string>();
    g.onStray = () => {
      // the innermost frame outside game.ts and actor.ts is the reader
      const from = (new Error().stack ?? '').split('\n').find((l) => /src[\\/]/.test(l) && !/game[\\/](game|actor)\.ts/.test(l)) ?? '';
      // (an adventurer's gift to "the player", `maybeGift`, still waits for S3.11: it reads the keeper and gives nothing)
      if (FILES.test(from) && !from.includes('maybeGift')) bad.add(from.trim());
    };
    let docB: Away | null = null;
    let docC: Away | null = null;
    let worst = 0;
    let paid = 0;
    let early = '';
    const state = () => saveJson(g.s) + JSON.stringify([x, c].map((p) => [charOf(g, p), p.mine])).replace(/"created":\d+/g, '');
    for (let i = 0; i < ticks; i++) {
      if (i % 700 === 300) docB = leave(g, x);
      if (i % 700 === 650) {
        if (g.s.market.away?.[x.ref]) paid++;
        x = rejoin(g, docB!);
        x.rt.invuln = 1e9;
        docB = null;
      }
      if (i % 1100 === 500) docC = leave(g, c);
      if (i % 1100 === 501) (c = rejoin(g, docC!)), (docC = null), (c.rt.invuln = 1e9);
      if (i % 900 === 899) for (const p of [a, ...(docB ? [] : [x]), c]) {
        const gold = charOf(g, p).gold;
        // more on the book from what they own (no new coin: goods are bought by nobody here)
        as(g, p, () => (claimMailbox(g), marketBuy(g, 'hide', 9, Math.floor(gold / 90)), marketSell(g, 'hide', 2, 5)));
      }
      if (i % 10 === 0) tradeAtPost(g, i / 10);
      g.update(0.1);
      if (i === EARLY - 1) early = state();
      if (i % 25 === 0) worst = Math.max(worst, Math.abs(drift(g) + (docB?.ch.gold ?? 0) + (docC?.ch.gold ?? 0) - d0));
    }
    g.onStray = null;
    return { bad: [...bad], worst, paid, early, g, k: g.keeper! };
  }
  let first: ReturnType<typeof run>;

  it('no stray read from the economy, coin and ledger agree at every step, b really was paid while away, the keeper owns nothing', () => {
    first = run(6000);
    expect(first.bad).toEqual([]);
    expect(first.worst).toBeLessThan(1e-3);
    expect(first.paid).toBeGreaterThan(0);
    expect(first.k.mine).toEqual({});
    expect(first.g.s.market.orders.some((o) => o.owner === '~keeper')).toBe(false);
  }, 180_000);

  it('the same script again gives the same bytes (its first 1500 updates: leaves, joins and mail among them)', () => {
    expect(first.early.length).toBeGreaterThan(1000);
    expect(run(EARLY).early === first.early).toBe(true);
  }, 180_000);
});

describe('QA S3.4a: the S2 realm host', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-qa-s34-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("still one actor whose `mine` is the realm's; the seat's orders and mailbox and an absent player's mail survive a restart; nobody in the seat can cancel another ref's order; the one it is for is paid once", async () => {
    const errors: unknown[] = [];
    const open = async () => {
      const storage = await openStorage({ dataDir: join(root, 'data'), saveVersionsKeep: 2 });
      const host = await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false, onError: (e) => errors.push(e) });
      host.game.wallClock = () => 1797000000000;
      return { storage, host };
    };
    const one = (h: RealmHost) => {
      expect([h.game.roster.length, h.game.keeper]).toEqual([1, null]);
      expect(h.game.actor.mine).toBe(h.game.s);
    };
    let { storage, host } = await open();
    one(host);
    const p = await host.join('p1', 'Tester');
    const toPost = (c: { x: number; y: number }, h: RealmHost) => {
      for (let i = 0; i < 40; i++) h.tick();
      const post = h.world.stations.find((s) => s.id === 'market')!;
      c.x = post.x + 0.5;
      c.y = post.y + 0.5;
    };
    toPost(p, host);
    p.gold = 500;
    p.inv = p.inv.map(() => null);
    host.game.giveMat('player', 'log_ash', 20);
    expect(host.op('p1', 'marketSell', ['log_ash', 6, 20]).err).toBeNull();
    expect(host.op('p1', 'marketBuy', ['hide', 2, 10]).err).toBeNull();
    const m = host.game.s.market;
    // another player's order and mail (S3.6 will write them), and goods in the seat's mailbox
    m.orders.push({ id: m.nextId++, owner: 'p:7', side: 'sell', mat: 'ore_iron', price: 5, qty: 4, created: host.game.now });
    const theirs = m.orders[m.orders.length - 1].id;
    host.game.credit('p:7', 48, 'market sale');
    host.game.giveMat('p:7', 'hide', 3);
    m.mailbox.mats.bar_iron = 2;
    expect(host.op('p1', 'cancelMyOrder', [theirs]).err).toBe('gone');
    for (let i = 0; i < 40; i++) host.tick();
    await host.leave('p1');
    for (let i = 0; i < 20; i++) host.tick();
    one(host);
    const book = JSON.stringify([m.orders, m.away, m.mailbox, m.nextId]);
    await host.close();
    await storage.close();

    ({ storage, host } = await open());
    try {
      one(host);
      const n = host.game.s.market;
      expect(JSON.stringify([n.orders, n.away, n.mailbox, n.nextId])).toBe(book);
      const q = await host.join('p1');
      one(host);
      expect(n.away).toEqual({ 'p:7': { gold: 48, mats: { hide: 3 }, items: [], sales: 1 } });
      toPost(q, host);
      expect(host.op('p1', 'cancelMyOrder', [theirs]).err).toBe('gone');
      const mineIds = n.orders.filter((o) => o.owner === 'player').map((o) => o.id);
      expect(mineIds.length).toBe(2);
      for (const id of mineIds) expect([host.op('p1', 'cancelMyOrder', [id]).err, host.op('p1', 'cancelMyOrder', [id]).err]).toEqual([null, 'gone']);
      expect([q.gold, countMat(q.inv, 'log_ash')]).toEqual([500, 20]);
      expect(host.op('p1', 'claimMailbox', []).err).toBeNull();
      expect(countMat(q.inv, 'bar_iron')).toBe(2);
      // the absent one arrives on the restarted realm
      const seven = host.game.addActor('seven', 'p:7', newGame('Seven', SEED).player);
      const g0 = newGame('Seven', SEED).player.gold;
      expect([charOf(host.game, seven).gold - g0, countMat(charOf(host.game, seven).inv, 'hide')]).toEqual([48, 3]);
      expect(n.away).toBeUndefined();
      host.game.removeActor('seven');
      expect(errors).toEqual([]);
    } finally {
      await host.close();
      await storage.close();
    }
  }, 120_000);
});
