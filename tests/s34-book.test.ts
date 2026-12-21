// S3.4a the book with two players: who owns an order and a listing, who is paid, who is told. docs/design/server-s3.md
// "Build plan S3.4a" §3. Staging: tests/s33b-kit.ts, tests/s34-kit.ts; pattern: the first test of tests/s34-away.test.ts.
import { describe, it } from 'vitest';

describe("S3.4a two players on one book", () => {
  it.todo("a rests 10 log_ash at 8 (marketSell), b buys 10 at 8 (marketBuy as b): b pays 80 and holds 10, a's purse gains 80 * (1 - MARKET_TAX), market.taxCollected rises by 80 * MARKET_TAX once, drift(g) does not move, g.s.market.away stays undefined");

  it.todo("the acts of that trade go to each their own: g.on('act') with g.actor.ref collects exactly ['p:Bryn', 'buy', 'log_ash', 10, 'book'] and ['player', 'sell', 'log_ash', 10, 'book']");

  it.todo("no self trading goes by ref: a then b rest 5 log_ash each at 5; a's marketBuy of 10 at 5 fills 5 (b's), a's own ask still rests with 5 and a's bid rests with 5");

  it.todo("b cannot touch a's order or listing (cancelMyOrder and delistMine as b: false, book and listings unchanged); as a both are true and the goods, the escrowed gold of a buy order and the gear come back to a only");

  it.todo("b buys a's gear listing at 50 (buyGearListing as b): a gains 50 * (1 - LISTING_TAX) and one sale on stats.sales, hears 'Bryn bought your [<item>] for 50g.' and 'Sold: <item> (+47g)'; b hears neither, holds the item, and has no sale");

  it.todo("a buys back a's own listing: it works as in solo (purse down by the price, up by the net) and nobody hears 'bought your'");

  it.todo("one listing, two buyers: a third player's listing bought by a; then as b listingBlock is 'gone', buyGearListing is null and b's purse is unchanged");

  it.todo("an adventurer who fills b's resting ask warms to b, not to a: affinity(w, b.ref) is BOND.trade, affinity(w, 'player') is 0; the same when b is away (leave first)");

  it.todo("one request, two players holding the goods: playerHandIn as a is 'ok', then as b 'gone' with b's goods and purse untouched; ledger goldIn.contracts rose by a's reward only and contracts.fulfilled by 1");

  it.todo("the Chronicle's deal of the day names them (g.s.chronicle.bigTrade = undefined first): a sells to b: seller 'Wick', buyer 'Bryn', whoever acts; after b leaves and a bigger ask of theirs fills: seller 'an absent wayfarer'");
});
