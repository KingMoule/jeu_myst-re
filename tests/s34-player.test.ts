// S3.4a what is each player's own: their mailbox and play data; the realm's coin counts every player. Plan:
// docs/design/server-s3.md "Build plan S3.4a" §2, §3. Staging: tests/s33b-kit.ts, tests/s34-kit.ts; pattern: the first test
// of tests/s34-away.test.ts.
import { describe, it } from 'vitest';

describe("S3.4a mailboxes, coin and play data per player", () => {
  it.todo("full bags (fillBags): g.giveMat(b.ref, 'hide', 7) lands in b.mine.mailbox.mats, g.giveItem(b.ref, sword) in b.mine.mailbox.items with the 'Your bags are full' line to b's ref only; g.s.market.mailbox stays empty; the same for a lands in g.s.market.mailbox and b's is unchanged");

  it.todo("claimMailbox as b empties b's mailbox only (both hold 3 hide): a's 3 stay in g.s.market.mailbox; then as a, a gets a's 3");

  it.todo("mailboxOf(g) as a is g.s.market.mailbox itself and as b b.mine.mailbox; a solo game never gets g.s.mailbox nor g.s.market.away (keys absent from JSON.parse(saveJson(g.s)) and its market after 600 updates)");

  it.todo("moneySupply(g.s, g) counts every player whoever acts: with a at 100, b at 40, b.mine.mailbox.gold 11 and away['p:Cara'].gold 7 it is moneySupply(g.s) + 51 as a, and the same number read as b; takeSnapshot(g.s, g).supply is it rounded");

  it.todo("play data: as b g.addXp('mining', 40): b.mine.tele.p.xp.mining is > 0 and g.s.tele?.p.xp.mining is undefined; a kill by b (g.hitMonster(m, 1e6, b.ref)) counts in b's kills and hits only");

  it.todo("play data over 300 g.update(0.1): p.time of a (g.s.tele) and of b (b.mine.tele) each sum to 30 within 1e-6 and each has 1 snap; the adventurers' time (tele.b.time) is on g.s only, b.mine.tele.b.time is {}");

  it.todo("a market sale of b's counts in b's p.gold['market sale'] only, by the net paid; sold while away, it counts the same once b has joined");

  it.todo("a joiner with a saved PlayerWorld (leave, then rejoin) keeps their play data and mailbox: b.mine.tele.p.xp and b.mine.mailbox are deep-equal to before");
});
