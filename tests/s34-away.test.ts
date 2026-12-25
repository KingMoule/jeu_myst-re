// S3.4a away: what the market pays a player who is not in the game waits on the realm and is handed over as they join.
// docs/design/server-s3.md "Build plan S3.4a" §3 "While the owner is away". Solo is pinned by tests/s34-save.test.ts.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { charOf } from '../src/game/actor';
import { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { AWAY_GEAR, newMailbox } from '../src/game/mail';
import { makeItem, vendorPrice } from '../src/game/loot';
import { AGENT_ORDER_TTL, buyListing, expireOrders, LISTING_TAX, MARKET_TAX } from '../src/game/market';
import { cancelMyOrder, claimMailbox, listGear, marketBuy, marketSell } from '../src/game/playerops';
import { migrate, saveJson } from '../src/game/save';
import type { AwayMail } from '../src/game/state';
import { as, fresh, heard, SEED, second } from './s33b-kit';
import { agentOrder, clearBook, drift, fillBags, inRealm, leave, purse, rejoin, stock } from './s34-kit';

describe('S3.4a the owner is away', () => {
  // the worked example of every two-player test of this plan: stage with the kit, act as each, read each one's own side
  it('b leaves with a sell and a buy order on the book, adventurers fill them: held for b\'s ref on the realm; b joins: paid once, one toast to b', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    clearBook(g, 'log_ash', 'hide');
    purse(g, a, 500);
    purse(g, b, 1000, { log_ash: 20 });
    expect(as(g, b, () => marketSell(g, 'log_ash', 10, 20))).toEqual([0, 20]);
    expect(as(g, b, () => marketBuy(g, 'hide', 4, 25))).toBe(0);
    const away = leave(g, b);
    // the orders stay on the book under b's ref; a cannot take them down
    const mine = g.s.market.orders.filter((o) => o.owner === b.ref);
    expect(mine.length).toBe(2);
    expect(mine.map((o) => cancelMyOrder(g, o.id))).toEqual([false, false]);
    const [w] = g.s.agents;
    stock(w, 1000, { hide: 25 });
    const d0 = drift(g);
    expect(agentOrder(g, w, 'buy', 'log_ash', 10, 5)).toBe(5);
    expect(agentOrder(g, w, 'buy', 'log_ash', 10, 15)).toBe(15);
    expect(agentOrder(g, w, 'sell', 'hide', 4, 25)).toBe(25);
    const net = 200 * (1 - MARKET_TAX);
    expect(g.s.market.away?.[b.ref]).toEqual({ gold: expect.closeTo(net, 6), mats: { hide: 25 }, items: [], sales: 2, fills: [['sell', 'log_ash', 20], ['buy', 'hide', 25]] });
    // no coin made or lost: the realm holds b's, the tax is in the ledger; a got nothing
    expect(drift(g)).toBeCloseTo(d0, 6);
    expect(charOf(g, a).gold).toBe(500);
    // b joins: purse and bags, two sales on their record, nothing left on the realm, one toast, theirs alone
    const said = heard(g);
    const sales = away.ch.stats.sales ?? 0;
    const back = rejoin(g, away);
    expect(charOf(g, back).gold).toBeCloseTo(900 + net, 6);
    expect(countMat(charOf(g, back).inv, 'hide')).toBe(25);
    expect(charOf(g, back).stats.sales).toBe(sales + 2);
    expect(g.s.market.away).toBeUndefined();
    expect(said).toEqual([{ ref: b.ref, text: 'Your orders filled while you were away: +192g, 25 Rough Hide' }]);
    // a second join pays nothing more
    const again = rejoin(g, leave(g, back));
    expect(charOf(g, again).gold).toBeCloseTo(900 + net, 6);
    expect(said.length).toBe(1);
  });

  it("b's gear listing (listGear at 100) is bought by an adventurer (buyListing) while b is away: away[b.ref] is { gold: 100 * (1 - LISTING_TAX), mats: {}, items: [], sales: 1 }; as b rejoins, the one toast is 'Your sell orders filled while you were away: +94g', to b's ref", () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 1000);
    g.giveItem(b.ref, makeItem(new RNG(3), 'sword', 1, 9, 2));
    const l = as(g, b, () => listGear(g, g.p.inv.findIndex((e) => e?.kind === 'item'), 100))!;
    expect(l.seller).toBe(b.ref);
    const away = leave(g, b);
    const [w] = g.s.agents;
    stock(w, 1000);
    const d0 = drift(g);
    // the adventurer pays first, then takes the piece
    w.gold -= l.price;
    expect(inRealm(g, () => buyListing(g.s.market, g.settlement, l.id, w.id))?.id).toBe(l.id);
    const net = 100 * (1 - LISTING_TAX);
    expect(g.s.market.away?.[b.ref]).toEqual({ gold: expect.closeTo(net, 6), mats: {}, items: [], sales: 1 });
    expect(drift(g)).toBeCloseTo(d0, 6);
    const said = heard(g);
    const back = rejoin(g, away);
    expect(charOf(g, back).gold).toBeCloseTo(1000 + net, 6);
    expect(said).toEqual([{ ref: b.ref, text: `Your sell orders filled while you were away: +${Math.round(net)}g` }]);
  });

  it("goods only, five kinds bought for b while away (g.giveMat(b.ref, id, 2) for log_ash, hide, ore_iron, log_pine, ore_copper): the toast says 'Your buy orders filled while you were away: ' + the first three as '2 <MAT name>' + ', 2 more'; all five are in b's bags", () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 100);
    const away = leave(g, b);
    const ids = ['log_ash', 'hide', 'ore_iron', 'log_pine', 'ore_copper'];
    for (const id of ids) g.giveMat(b.ref, id, 2);
    const said = heard(g);
    const back = rejoin(g, away);
    const first = ids.slice(0, 3).map((id) => `2 ${MAT[id].name}`).join(', ');
    expect(said).toEqual([{ ref: b.ref, text: `Your buy orders filled while you were away: ${first}, 2 more` }]);
    expect(ids.map((id) => countMat(charOf(g, back).inv, id))).toEqual([2, 2, 2, 2, 2]);
    expect(charOf(g, back).gold).toBe(100);
    expect(g.s.market.away).toBeUndefined();
  });

  it("b left with full bags (fillBags before leave) and 7 hide come: after rejoin b.mine.mailbox.mats.hide is 7, g.s.market.mailbox.mats has no hide, g.s.market.away is undefined; purse(g, b, 5) empties the bags, claimMailbox as b brings the 7 hide and leaves b's mailbox empty", () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 5);
    fillBags(g, b);
    const away = leave(g, b);
    g.giveMat(b.ref, 'hide', 7);
    const back = rejoin(g, away);
    expect(back.mine.mailbox?.mats.hide).toBe(7);
    expect(countMat(charOf(g, back).inv, 'hide')).toBe(0);
    expect(g.s.market.mailbox.mats.hide).toBeUndefined();
    expect(g.s.market.away).toBeUndefined();
    purse(g, back, 5);
    as(g, back, () => claimMailbox(g));
    expect(countMat(charOf(g, back).inv, 'hide')).toBe(7);
    expect(back.mine.mailbox).toEqual(newMailbox());
  });

  it("the realm saved and loaded while b is away (new Game(migrate(JSON.parse(saveJson(g.s))), SEED)) keeps g.s.market.away exactly, and b joining the new Game is paid there: purse, bags, one toast", () => {
    const g = fresh();
    const b = second(g);
    clearBook(g, 'log_ash', 'hide');
    purse(g, b, 1000, { log_ash: 20 });
    as(g, b, () => marketSell(g, 'log_ash', 10, 20));
    as(g, b, () => marketBuy(g, 'hide', 4, 25));
    const away = leave(g, b);
    const [w] = g.s.agents;
    stock(w, 1000, { hide: 25 });
    expect(agentOrder(g, w, 'buy', 'log_ash', 10, 20)).toBe(20);
    expect(agentOrder(g, w, 'sell', 'hide', 4, 25)).toBe(25);
    const sword = makeItem(new RNG(3), 'sword', 1, 9, 2);
    g.giveItem(b.ref, sword);
    const net = 200 * (1 - MARKET_TAX);
    expect(g.s.market.away?.[b.ref]).toEqual({ gold: expect.closeTo(net, 6), mats: { hide: 25 }, items: [sword], sales: 1, fills: [['sell', 'log_ash', 20], ['buy', 'hide', 25]] });
    const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    expect(g2.s.market.away).toEqual(g.s.market.away);
    const said = heard(g2);
    const back = rejoin(g2, away);
    expect(charOf(g2, back).gold).toBeCloseTo(900 + net, 6);
    expect(countMat(charOf(g2, back).inv, 'hide')).toBe(25);
    expect(charOf(g2, back).inv.flatMap((e) => (e?.kind === 'item' ? [e.item] : []))).toEqual([sword]);
    expect(g2.s.market.away).toBeUndefined();
    const text = `Your orders filled while you were away: +${Math.round(net)}g, 25 ${MAT.hide.name}, 1 piece of gear`;
    expect(said).toEqual([{ ref: b.ref, text }]);
  });

  it("a damaged entry (away[b.ref] = { gold: NaN, mats: { nope: 3, hide: -2, log_ash: 4 }, items: [null], sales: 1 }) pays 4 log_ash, keeps the good this build does not know aside, and nothing else: no throw, the purse is unchanged and finite, g.s.market.away is undefined", () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 50);
    const away = leave(g, b);
    const bad = { gold: NaN, mats: { nope: 3, hide: -2, log_ash: 4 }, items: [null], sales: 1 };
    g.s.market.away = { [b.ref]: bad as unknown as AwayMail };
    const sales = away.ch.stats.sales ?? 0;
    const earned = away.ch.stats.goldEarned;
    const said = heard(g);
    let back!: ReturnType<typeof rejoin>;
    expect(() => (back = rejoin(g, away))).not.toThrow();
    const c = charOf(g, back);
    expect(c.gold).toBe(50);
    expect(c.stats.goldEarned).toBe(earned);
    expect(c.stats.sales ?? 0).toBe(sales);
    expect(c.inv.filter((e) => e)).toEqual([{ kind: 'mat', id: 'log_ash', qty: 4 }]);
    expect(back.mine.mailbox ?? newMailbox()).toEqual(newMailbox());
    expect(g.s.market.away).toBeUndefined();
    // (a sound count of an unknown good may be a newer build's: it waits instead of being dropped, aside.ts)
    expect(c.aside).toEqual([{ kind: 'mat', id: 'nope', qty: 3 }]);
    expect(said.map((x) => x.ref)).toEqual([b.ref, b.ref]);
    expect(said.map((x) => x.text).sort()).toEqual([`Your buy orders filled while you were away: 4 ${MAT.log_ash.name}`, 'One of your things is put by for now. It is safe, and will come back to your bags.'].sort());
  });

  it("past AWAY_GEAR pieces a piece comes as coin: AWAY_GEAR + 1 calls of g.giveItem(b.ref, sword) keep AWAY_GEAR items and vendorPrice(sword) gold; g.s.ledger.goldIn.vendor rose by the same and drift(g) did not move", () => {
    const g = fresh();
    const b = second(g);
    leave(g, b);
    const sword = makeItem(new RNG(3), 'sword', 1, 9, 2);
    const d0 = drift(g);
    const v0 = g.s.ledger.goldIn.vendor ?? 0;
    for (let i = 0; i < AWAY_GEAR + 1; i++) g.giveItem(b.ref, sword);
    const m = g.s.market.away![b.ref];
    expect(m.items.length).toBe(AWAY_GEAR);
    expect(m.gold).toBe(vendorPrice(sword));
    expect((g.s.ledger.goldIn.vendor ?? 0) - v0).toBeCloseTo(vendorPrice(sword), 6);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it("b's orders never expire: b's resting sell and an adventurer's resting sell (agentOrder, rest) of the same good; g.s.time += 2 * AGENT_ORDER_TTL and expireOrders: the adventurer's is gone, b's still rests with its quantity, away stays undefined", () => {
    const g = fresh();
    const b = second(g);
    clearBook(g, 'log_ash');
    purse(g, b, 100, { log_ash: 5 });
    expect(as(g, b, () => marketSell(g, 'log_ash', 10, 5))).toEqual([0, 5]);
    leave(g, b);
    const [w] = g.s.agents;
    stock(w, 100, { log_ash: 7 });
    expect(agentOrder(g, w, 'sell', 'log_ash', 12, 7, true)).toBe(0);
    const book = () => g.s.market.orders.filter((o) => o.mat === 'log_ash').map((o) => [o.owner, o.qty]);
    expect(book()).toEqual([[b.ref, 5], [w.id, 7]]);
    g.s.time += 2 * AGENT_ORDER_TTL;
    inRealm(g, () => expireOrders(g.s.market, g.settlement, g.now));
    expect(book()).toEqual([[b.ref, 5]]);
    expect(w.bag.log_ash).toBe(7);
    expect(g.s.market.away).toBeUndefined();
  });

  it("offline too: b leaves with 40 log_pine asked at 1 gold; g.sim.catchUp(7200): away[b.ref].gold > 0 and sales > 0, and gold is (40 - what still rests) * (1 - MARKET_TAX) within 1e-6", () => {
    const g = fresh();
    const b = second(g);
    clearBook(g, 'log_pine');
    purse(g, b, 0, { log_pine: 40 });
    expect(as(g, b, () => marketSell(g, 'log_pine', 1, 40))).toEqual([0, 40]);
    leave(g, b);
    g.sim.catchUp(7200);
    const m = g.s.market.away![b.ref];
    expect(m.gold).toBeGreaterThan(0);
    expect(m.sales).toBeGreaterThan(0);
    const rests = g.s.market.orders.filter((o) => o.owner === b.ref).reduce((t, o) => t + o.qty, 0);
    expect(Math.abs(m.gold - (40 - rests) * (1 - MARKET_TAX))).toBeLessThan(1e-6);
  });

  it("an unknown ref is no player: g.credit('a999999', 50, 'market sale'), g.giveMat('~keeper', 'hide', 3) and g.credit('camp', 5, 'x') leave g.s.market.away undefined", () => {
    const g = fresh();
    const gold = g.p.gold;
    const inv = structuredClone(g.p.inv);
    g.credit('a999999', 50, 'market sale');
    g.giveMat('~keeper', 'hide', 3);
    g.credit('camp', 5, 'x');
    expect(g.s.market.away).toBeUndefined();
    expect(g.p.gold).toBe(gold);
    expect(g.p.inv).toEqual(inv);
  });
});
