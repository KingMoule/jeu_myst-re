// S3.4a the book with two players: who owns an order and a listing, who is paid, who is told. docs/design/server-s3.md
// "Build plan S3.4a" §3. Staging: tests/s33b-kit.ts, tests/s34-kit.ts; pattern: the first test of tests/s34-away.test.ts.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { charOf, type Actor } from '../src/game/actor';
import { affinity, BOND } from '../src/game/bonds';
import { ensureChronicle } from '../src/game/chronicle';
import { playerHandIn, playerReward } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { mailboxOf } from '../src/game/mail';
import { LISTING_TAX, MARKET_TAX } from '../src/game/market';
import { buyGearListing, cancelMyOrder, claimMailbox, delistMine, listGear, listingBlock, marketBuy, marketSell } from '../src/game/playerops';
import { as, fresh, heard, second } from './s33b-kit';
import { type Away, agentOrder, clearBook, drift, fillBags, leave, purse, rejoin, stock } from './s34-kit';

/** Player `a` puts a sword from their bags on the Trading Post at `price` (the bags need room). */
function listSword(g: Game, a: Actor, price: number) {
  g.giveItem(a.ref, makeItem(new RNG(3), 'sword', 1, 9, 2));
  const slot = charOf(g, a).inv.findIndex((e) => e?.kind === 'item');
  return as(g, a, () => listGear(g, slot, price))!;
}

const holds = (g: Game, a: Actor, name: string) => charOf(g, a).inv.filter((e) => e?.kind === 'item' && e.item.name === name).length;
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe("S3.4a two players on one book", () => {
  it("a rests 10 log_ash at 8 (marketSell), b buys 10 at 8 (marketBuy as b): b pays 80 and holds 10, a's purse gains 80 * (1 - MARKET_TAX), market.taxCollected rises by 80 * MARKET_TAX once, drift(g) does not move, g.s.market.away stays undefined", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    clearBook(g, 'log_ash');
    purse(g, a, 500, { log_ash: 10 });
    purse(g, b, 1000);
    const d0 = drift(g);
    const tax0 = g.s.market.taxCollected;
    expect(as(g, a, () => marketSell(g, 'log_ash', 8, 10))).toEqual([0, 10]);
    const goldA = charOf(g, a).gold;
    expect(as(g, b, () => marketBuy(g, 'log_ash', 8, 10))).toBe(10);
    expect(charOf(g, b).gold).toBeCloseTo(1000 - 80, 6);
    expect(countMat(charOf(g, b).inv, 'log_ash')).toBe(10);
    expect(charOf(g, a).gold - goldA).toBeCloseTo(80 * (1 - MARKET_TAX), 6);
    expect(countMat(charOf(g, a).inv, 'log_ash')).toBe(0);
    expect(g.s.market.taxCollected - tax0).toBeCloseTo(80 * MARKET_TAX, 6);
    expect(drift(g)).toBeCloseTo(d0, 6);
    expect(g.s.market.away).toBeUndefined();
  });

  it("the acts of that trade go to each their own: g.on('act') with g.actor.ref collects exactly ['p:Bryn', 'buy', 'log_ash', 10, 'book'] and ['player', 'sell', 'log_ash', 10, 'book']", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    clearBook(g, 'log_ash');
    purse(g, a, 500, { log_ash: 10 });
    purse(g, b, 1000);
    const acts: unknown[][] = [];
    g.on('act', (kind: string, id: string, n: number, extra: string) => acts.push([g.actor.ref, kind, id, n, extra]));
    as(g, a, () => marketSell(g, 'log_ash', 8, 10));
    expect(as(g, b, () => marketBuy(g, 'log_ash', 8, 10))).toBe(10);
    expect(acts).toEqual([
      ['p:Bryn', 'buy', 'log_ash', 10, 'book'],
      ['player', 'sell', 'log_ash', 10, 'book'],
    ]);
  });

  it("no self trading goes by ref: a then b rest 5 log_ash each at 5; a's marketBuy of 10 at 5 fills 5 (b's), a's own ask still rests with 5 and a's bid rests with 5", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    clearBook(g, 'log_ash');
    purse(g, a, 500, { log_ash: 5 });
    purse(g, b, 1000, { log_ash: 5 });
    expect(as(g, a, () => marketSell(g, 'log_ash', 5, 5))).toEqual([0, 5]);
    expect(as(g, b, () => marketSell(g, 'log_ash', 5, 5))).toEqual([0, 5]);
    expect(as(g, a, () => marketBuy(g, 'log_ash', 5, 10))).toBe(5);
    const rest = g.s.market.orders.filter((o) => o.mat === 'log_ash').map((o) => [o.owner, o.side, o.price, o.qty]);
    expect(rest).toEqual([
      [a.ref, 'sell', 5, 5],
      [a.ref, 'buy', 5, 5],
    ]);
    expect(countMat(charOf(g, a).inv, 'log_ash')).toBe(5);
    expect(countMat(charOf(g, b).inv, 'log_ash')).toBe(0);
  });

  it("b cannot touch a's order or listing (cancelMyOrder and delistMine as b: false, book and listings unchanged); as a both are true and the goods, the escrowed gold of a buy order and the gear come back to a only", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    clearBook(g, 'log_ash', 'hide');
    purse(g, a, 500, { log_ash: 10 });
    purse(g, b, 1000);
    const l = listSword(g, a, 50);
    expect(as(g, a, () => marketSell(g, 'log_ash', 20, 10))).toEqual([0, 10]);
    expect(as(g, a, () => marketBuy(g, 'hide', 25, 4))).toBe(0);
    const mine = g.s.market.orders.filter((o) => o.owner === a.ref);
    expect(mine.map((o) => o.side)).toEqual(['sell', 'buy']);
    const goldA = charOf(g, a).gold;
    const book = copy(g.s.market.orders);
    const listings = copy(g.s.market.listings);
    const bagsB = copy(charOf(g, b).inv);
    expect(as(g, b, () => mine.map((o) => cancelMyOrder(g, o.id)))).toEqual([false, false]);
    expect(as(g, b, () => delistMine(g, l.id))).toBe(false);
    expect(g.s.market.orders).toEqual(book);
    expect(g.s.market.listings).toEqual(listings);
    expect(charOf(g, a).gold).toBe(goldA);
    expect(charOf(g, b).gold).toBe(1000);
    expect(charOf(g, b).inv).toEqual(bagsB);
    expect(as(g, a, () => mine.map((o) => cancelMyOrder(g, o.id)))).toEqual([true, true]);
    expect(as(g, a, () => delistMine(g, l.id))).toBe(true);
    expect(g.s.market.orders.filter((o) => o.owner === a.ref)).toEqual([]);
    expect(g.s.market.listings.some((x) => x.id === l.id)).toBe(false);
    expect(countMat(charOf(g, a).inv, 'log_ash')).toBe(10);
    expect(charOf(g, a).gold).toBeCloseTo(goldA + 4 * 25, 6);
    expect(holds(g, a, l.item.name)).toBe(1);
    expect(charOf(g, b).gold).toBe(1000);
    expect(charOf(g, b).inv).toEqual(bagsB);
  });

  it("b buys a's gear listing at 50 (buyGearListing as b): a gains 50 * (1 - LISTING_TAX) and one sale on stats.sales, hears 'Bryn bought your [<item>] for 50g.' and 'Sold: <item> (+47g)'; b hears neither, holds the item, and has no sale", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 500);
    purse(g, b, 1000);
    const l = listSword(g, a, 50);
    const goldA = charOf(g, a).gold;
    const salesA = charOf(g, a).stats.sales ?? 0;
    const salesB = charOf(g, b).stats.sales ?? 0;
    const said = heard(g);
    expect(as(g, b, () => buyGearListing(g, l.id))).not.toBeNull();
    expect(charOf(g, a).gold - goldA).toBeCloseTo(50 * (1 - LISTING_TAX), 6);
    expect(charOf(g, a).stats.sales).toBe(salesA + 1);
    const sale = said.filter((m) => m.text.includes('bought your') || m.text.startsWith('Sold:'));
    expect(sale).toEqual([
      { ref: a.ref, text: `Bryn bought your [${l.item.name}] for 50g.` },
      { ref: a.ref, text: `Sold: ${l.item.name} (+${Math.round(50 * (1 - LISTING_TAX))}g)` },
    ]);
    expect(charOf(g, b).gold).toBeCloseTo(950, 6);
    expect(holds(g, b, l.item.name)).toBe(1);
    expect(holds(g, a, l.item.name)).toBe(0);
    expect(charOf(g, b).stats.sales ?? 0).toBe(salesB);
  });

  it("a buys back a's own listing: it works as in solo (purse down by the price, up by the net) and nobody hears 'bought your'", () => {
    const g = fresh();
    const a = g.actor;
    second(g);
    purse(g, a, 500);
    const l = listSword(g, a, 50);
    const goldA = charOf(g, a).gold;
    const said = heard(g);
    expect(as(g, a, () => buyGearListing(g, l.id))).not.toBeNull();
    expect(charOf(g, a).gold).toBeCloseTo(goldA - 50 + 50 * (1 - LISTING_TAX), 6);
    expect(holds(g, a, l.item.name)).toBe(1);
    expect(g.s.market.listings.some((x) => x.id === l.id)).toBe(false);
    expect(said.filter((m) => m.text.includes('bought your'))).toEqual([]);
  });

  it("one listing, two buyers: a third player's listing bought by a; then as b listingBlock is 'gone', buyGearListing is null and b's purse is unchanged", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cara');
    purse(g, a, 500);
    purse(g, b, 1000);
    purse(g, c, 0);
    const l = listSword(g, c, 50);
    expect(as(g, a, () => buyGearListing(g, l.id))).not.toBeNull();
    expect(as(g, b, () => listingBlock(g, l.id))).toBe('gone');
    expect(as(g, b, () => buyGearListing(g, l.id))).toBeNull();
    expect(charOf(g, b).gold).toBe(1000);
    expect(holds(g, b, l.item.name)).toBe(0);
    expect(holds(g, a, l.item.name)).toBe(1);
  });

  it("an adventurer who fills b's resting ask warms to b, not to a: affinity(w, b.ref) is BOND.trade, affinity(w, 'player') is 0; the same when b is away (leave first)", () => {
    for (const gone of [false, true]) {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      clearBook(g, 'log_ash');
      purse(g, b, 1000, { log_ash: 10 });
      expect(as(g, b, () => marketSell(g, 'log_ash', 8, 10))).toEqual([0, 10]);
      if (gone) leave(g, b);
      const [w] = g.s.agents;
      stock(w, 1000);
      expect(a.ref).toBe('player');
      expect(affinity(w, b.ref)).toBe(0);
      expect(affinity(w, 'player')).toBe(0);
      expect(agentOrder(g, w, 'buy', 'log_ash', 8, 10)).toBe(10);
      expect(affinity(w, b.ref)).toBe(BOND.trade);
      expect(affinity(w, 'player')).toBe(0);
    }
  });

  it("one request, two players holding the goods: playerHandIn as a is 'ok', then as b 'gone' with b's goods and purse untouched; ledger goldIn.contracts rose by a's reward only and contracts.fulfilled by 1", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    if (!g.s.contracts.open.length) g.update(5);
    const c = g.s.contracts.open.find((x) => !x.forYou && x.expiresAt > g.s.time)!;
    expect(c).toBeDefined();
    purse(g, a, 0, { [c.mat]: c.qty });
    purse(g, b, 0, { [c.mat]: c.qty });
    const reward = playerReward(g.s, c);
    const in0 = g.s.ledger.goldIn.contracts ?? 0;
    const done0 = g.s.contracts.fulfilled;
    const bagsB = copy(charOf(g, b).inv);
    expect(as(g, a, () => playerHandIn(g, c.id))).toBe('ok');
    expect(as(g, b, () => playerHandIn(g, c.id))).toBe('gone');
    expect(charOf(g, a).gold).toBe(reward);
    expect(countMat(charOf(g, a).inv, c.mat)).toBe(0);
    expect(charOf(g, b).inv).toEqual(bagsB);
    expect(countMat(charOf(g, b).inv, c.mat)).toBe(c.qty);
    expect(charOf(g, b).gold).toBe(0);
    expect((g.s.ledger.goldIn.contracts ?? 0) - in0).toBe(reward);
    expect(g.s.contracts.fulfilled - done0).toBe(1);
  });

  it("the Chronicle's deal of the day names them (g.s.chronicle.bigTrade = undefined first): a sells to b: seller 'Wick', buyer 'Bryn', whoever acts; after b leaves and a bigger ask of theirs fills: seller 'an absent wayfarer'", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    clearBook(g, 'log_ash');
    purse(g, a, 500, { log_ash: 20 });
    purse(g, b, 1000, { log_ash: 20 });
    const chronicle = ensureChronicle(g.s);
    const aToB = { mat: 'log_ash', p: 8, q: 10, seller: 'Wick', buyer: 'Bryn' };

    // b acts: a's resting ask is bought
    chronicle.bigTrade = undefined;
    as(g, a, () => marketSell(g, 'log_ash', 8, 10));
    expect(as(g, b, () => marketBuy(g, 'log_ash', 8, 10))).toBe(10);
    expect(chronicle.bigTrade).toEqual(aToB);

    // a acts: b's resting bid is filled
    chronicle.bigTrade = undefined;
    expect(as(g, b, () => marketBuy(g, 'log_ash', 8, 10))).toBe(0);
    expect(as(g, a, () => marketSell(g, 'log_ash', 8, 10))).toEqual([10, 10]);
    expect(chronicle.bigTrade).toEqual(aToB);

    // b is gone, their bigger ask still fills
    expect(as(g, b, () => marketSell(g, 'log_ash', 30, 20))).toEqual([0, 20]);
    leave(g, b);
    const [w] = g.s.agents;
    stock(w, 1000);
    expect(agentOrder(g, w, 'buy', 'log_ash', 30, 20)).toBe(20);
    expect(chronicle.bigTrade).toEqual({ mat: 'log_ash', p: 30, q: 20, seller: 'an absent wayfarer', buyer: w.name });
  });

  it("three players and four adventurers trading at random (orders, cancels, gear, full bags, mailboxes, leaving and joining): no coin, good or piece of gear is made or lost", () => {
    const MATS = ['log_ash', 'hide'];
    let filled = 0;
    let moves = 0;
    let mailed = 0;
    let boxed = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const g = fresh();
      const r = new RNG(seed);
      const here: Actor[] = [g.actor, second(g), second(g, 'Cara')];
      const gone: Away[] = [];
      const ws = g.s.agents.slice(0, 4);
      clearBook(g, ...MATS);
      g.s.market.listings = [];
      for (const p of here) {
        purse(g, p, 2000, { log_ash: 40, hide: 40 });
        for (let i = 0; i < 3; i++) g.giveItem(p.ref, makeItem(new RNG(i + 1), 'sword', 1, 9, 2));
      }
      for (const w of ws) stock(w, 2000, { log_ash: 400, hide: 400 });
      /** Everything staged, wherever it is: goods and swords (coin is `drift`'s). */
      const count = () => {
        const m = g.s.market;
        const chars = [...here.map((p) => charOf(g, p)), ...gone.map((x) => x.ch)];
        const boxes = [m.mailbox, ...here.map((p) => p.mine.mailbox), ...gone.map((x) => x.mine.mailbox), ...Object.values(m.away ?? {})];
        const goods = MATS.map((id) =>
          chars.reduce((t, c) => t + countMat(c.inv, id), 0) +
          boxes.reduce((t, x) => t + (x?.mats[id] ?? 0), 0) +
          m.orders.reduce((t, o) => t + (o.mat === id && o.side === 'sell' ? o.qty : 0), 0) +
          ws.reduce((t, w) => t + (w.bag[id] ?? 0), 0));
        const swords = chars.reduce((t, c) => t + c.inv.filter((e) => e?.kind === 'item').length, 0) + boxes.reduce((t, x) => t + (x?.items.length ?? 0), 0) + m.listings.length;
        return [...goods, swords];
      };
      // (a purse outside the game is not in the supply: counted here)
      const coin = () => drift(g) + gone.reduce((t, x) => t + x.ch.gold + (x.mine.mailbox?.gold ?? 0), 0);
      const c0 = coin();
      const n0 = count();
      for (let i = 0; i < 600; i++) {
        const p = r.pick(here);
        const mat = r.pick(MATS);
        const price = r.int(2, 9);
        const qty = r.int(1, 40);
        const k = r.int(0, 11);
        if (k <= 1) filled += Math.max(0, as(g, p, () => marketBuy(g, mat, price, qty)));
        else if (k <= 3) filled += as(g, p, () => marketSell(g, mat, price, qty))?.[0] ?? 0;
        else if (k === 4) {
          const w = r.pick(ws);
          if (w.gold >= price * qty) filled += agentOrder(g, w, 'buy', mat, price, qty, r.chance(0.5));
        } else if (k === 5) {
          const w = r.pick(ws);
          if ((w.bag[mat] ?? 0) >= qty) filled += agentOrder(g, w, 'sell', mat, price, qty, r.chance(0.5));
        } else if (k === 6 && g.s.market.orders.length) as(g, p, () => cancelMyOrder(g, r.pick(g.s.market.orders).id));
        else if (k === 7) as(g, p, () => listGear(g, g.p.inv.findIndex((e) => e?.kind === 'item'), price * 10));
        else if (k === 8 && g.s.market.listings.length) as(g, p, () => (r.chance(0.7) ? buyGearListing(g, r.pick(g.s.market.listings).id) : delistMine(g, r.pick(g.s.market.listings).id)));
        else if (k === 9) {
          if (r.chance(0.6)) fillBags(g, p);
          else charOf(g, p).inv = charOf(g, p).inv.map((e) => (e?.kind === 'mat' && e.id === 'ore_copper' ? null : e));
          if (Object.keys(as(g, p, () => mailboxOf(g)).mats).length) boxed++;
          as(g, p, () => claimMailbox(g));
        } else if (k === 10 && p !== g.actor) {
          moves++;
          here.splice(here.indexOf(p), 1);
          gone.push(leave(g, p));
        } else if (k === 11 && gone.length) {
          const x = gone.shift()!;
          if (g.s.market.away?.[x.ref]) mailed++;
          here.push(rejoin(g, x));
        }
        expect(count(), `seed ${seed} step ${i} kind ${k}`).toEqual(n0);
        expect(Math.abs(coin() - c0), `seed ${seed} step ${i} kind ${k}`).toBeLessThan(1e-6);
      }
    }
    // (it did trade, leave and pay)
    expect(filled).toBeGreaterThan(500);
    expect(moves).toBeGreaterThan(10);
    expect(mailed).toBeGreaterThan(5);
    expect(boxed).toBeGreaterThan(5);
  });
});
