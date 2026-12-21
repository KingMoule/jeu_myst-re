// S3.4a away: what the market pays a player who is not in the game waits on the realm and is handed over as they join.
// docs/design/server-s3.md "Build plan S3.4a" §3 "While the owner is away". Solo is pinned by tests/s34-save.test.ts.
import { describe, expect, it } from 'vitest';
import { charOf } from '../src/game/actor';
import { countMat } from '../src/game/inventory';
import { MARKET_TAX } from '../src/game/market';
import { cancelMyOrder, marketBuy, marketSell } from '../src/game/playerops';
import { as, fresh, heard, second } from './s33b-kit';
import { agentOrder, clearBook, drift, leave, purse, rejoin, stock } from './s34-kit';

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
    expect(g.s.market.away?.[b.ref]).toEqual({ gold: expect.closeTo(net, 6), mats: { hide: 25 }, items: [], sales: 2 });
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

  it.todo("b's gear listing (listGear at 100) is bought by an adventurer (buyListing) while b is away: away[b.ref] is { gold: 100 * (1 - LISTING_TAX), mats: {}, items: [], sales: 1 }; as b rejoins, the one toast is 'Your sell orders filled while you were away: +94g', to b's ref");

  it.todo("goods only, five kinds bought for b while away (g.giveMat(b.ref, id, 2) for log_ash, hide, ore_iron, log_pine, ore_copper): the toast says 'Your buy orders filled while you were away: ' + the first three as '2 <MAT name>' + ', 2 more'; all five are in b's bags");

  it.todo("b left with full bags (fillBags before leave) and 7 hide come: after rejoin b.mine.mailbox.mats.hide is 7, g.s.market.mailbox.mats has no hide, g.s.market.away is undefined; purse(g, b, 5) empties the bags, claimMailbox as b brings the 7 hide and leaves b's mailbox empty");

  it.todo("the realm saved and loaded while b is away (new Game(migrate(JSON.parse(saveJson(g.s))), SEED)) keeps g.s.market.away exactly, and b joining the new Game is paid there: purse, bags, one toast");

  it.todo("a damaged entry (away[b.ref] = { gold: NaN, mats: { nope: 3, hide: -2, log_ash: 4 }, items: [null], sales: 1 }) pays 4 log_ash and nothing else: no throw, the purse is unchanged and finite, g.s.market.away is undefined");

  it.todo("past AWAY_GEAR pieces a piece comes as coin: AWAY_GEAR + 1 calls of g.giveItem(b.ref, sword) keep AWAY_GEAR items and vendorPrice(sword) gold; g.s.ledger.goldIn.vendor rose by the same and drift(g) did not move");

  it.todo("b's orders never expire: b's resting sell and an adventurer's resting sell (agentOrder, rest) of the same good; g.s.time += 2 * AGENT_ORDER_TTL and expireOrders: the adventurer's is gone, b's still rests with its quantity, away stays undefined");

  it.todo("offline too: b leaves with 40 log_pine asked at 1 gold; g.sim.catchUp(7200): away[b.ref].gold > 0 and sales > 0, and gold is (40 - what still rests) * (1 - MARKET_TAX) within 1e-6");

  it.todo("an unknown ref is no player: g.credit('a999999', 50, 'market sale'), g.giveMat('~keeper', 'hide', 3) and g.credit('camp', 5, 'x') leave g.s.market.away undefined");
});
