// S3.4a with a keeper (the server's realm phases): the adventurers trade with every player's orders, in the game or away,
// and no line of the market reads the acting player. docs/design/server-s3.md "Build plan S3.4a" §4. Pattern:
// tests/s33b-keeper.test.ts; staging: withKeeper() of tests/s33b-kit.ts, tests/s34-kit.ts.
import { describe, it } from 'vitest';

describe("S3.4a the keeper and the market", () => {
  it.todo("1200 g.update(0.1) with an adventurer trading at the post every 10 ticks in a realm phase (tradeAtPost(g, i / 10), bargains of a and of b on the book first), b leaving at 600 and back at 900: no stray whose stack has game/market.ts, game/mail.ts, game/telemetry.ts, onTrade, noteTrade, tellSeller, rivalPrice, onPlayerUndercut, moneySupply or takeSnapshot; g.strayP > 0");

  it.todo("over the same run: drift(g) moves by less than 1e-3, both a's and b's gear listings were sold with 'bought your [' heard once by each seller's ref, k.mine is {}, no adventurer has a bond with '~keeper', g.s.market.away is undefined at the end");

  it.todo("a rival of b's undercuts b, not a: w.bonds = { [b.ref]: -60 }, b's ask at 10: rivalPrice(w, 'log_ash', 11, ask, 1) in a realm phase is 9.7 and for an adventurer without that grudge 11; onPlayerUndercut(x, b.ref) moves affinity(x, b.ref) by BOND.playerUndercut and affinity(x, 'player') by 0; g.strayP unchanged");

  it.todo("a jewel of b's bought for an order in a realm phase (contracts.gear = one ring order, only b's ring listed, agentJewelHandIn): true, b alone hears '... bought your [<ring>] for 120g to fill an order for the Bellfounders.' and 'Sold: ...'; with b away: true, nobody hears it, away[b.ref].gold is 120 * (1 - LISTING_TAX)");

  it.todo("the run of 600 updates (b leaving at 300, back at 450) twice gives the same JSON of [g.s.market, b.mine, b's character without its 'created' stamp]");
});
