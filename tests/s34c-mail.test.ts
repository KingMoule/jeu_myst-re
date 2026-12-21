// S3.4c: what waits for a player who is away besides gold and goods (lines, counters), and a sponsor's sales and unsold
// crates by owner (docs/design/server-s3.md "Build plan S3.4c" §3, mail.ts, caravans.ts sponsorOf). Pattern: the first test
// of tests/s34c-guards.test.ts.
import { describe, it } from 'vitest';

describe('S3.4c the mail', () => {
  it.todo("b in the game: tellFor(g, b.ref, 'x') is heard at once by b alone (a system line); countFor adds to charOf(g, b).stats at once (caravans 1 and 1 more is 2; sponsorGold 0.26 is 0.3, 0.26 more 0.6: kept to a tenth); a's stats do not move and g.s.market.away stays undefined");
  it.todo("b away: the same calls in a realm phase are heard by nobody and wait in away[b.ref].notes and .stats; at the join b alone hears the lines, in order, once each, without a toast (no gold, no goods), and has the counters added to their own; away is undefined; a second leave and rejoin says and adds nothing");
  it.todo("more than AWAY_NOTES lines for one absent player: the last AWAY_NOTES are kept, in order");
  it.todo("sponsorOf(sponsorOwner(ref)) is ref for 'player', 'p:Bryn', 'p:constructor' and 'p:a:b', and sponsorOwner('player') is SPONSOR_REF; sponsorOf is null for 'a1', CARAVAN_REF, SCORCH_CV_REF, 'sponsor:', 'sponsor:a1', 'p:Bryn' and ''");
  it.todo("a sale at the factor, 100 gold credited in a realm phase to sponsorOwner(b.ref): b here gets 100 * SPONSOR_SHARE in their purse and as much in stats.sponsorGold, the ledger's goldOut 'caravan goods' the rest, a nothing; credited to 'sponsor' a gets it; b away: it waits in away[b.ref].gold and .stats.sponsorGold (sales stays 0) and is theirs at the join, once; each time drift(g) goes up by exactly the 100 no buyer paid");
  it.todo("unsold crates, 7 hide given in a realm phase to sponsorOwner(b.ref): b here has them in b.mine.mailbox.mats, not in their bags, and hears nothing; given to 'sponsor' they are in g.s.market.mailbox.mats; b away: away[b.ref].mats.hide is 7 with the note CARAVAN_SAID.unsold(OUTPOST_SHORT, '7 ' + MAT.hide.name), g.s.market.mailbox is untouched, and at the join b has 7 hide in their bags, that line and one toast that starts 'Waiting for you'");
  it.todo("an absent player's market sale alone still says 'Your sell orders filled while you were away: +100g' at the join; the same with one tellFor line says 'Waiting for you: +100g'");
  it.todo("the realm saved with b's gold, lines and counters waiting, loaded (new Game(migrate(JSON.parse(saveJson(g.s))), SEED)): b joins it and gets all of it once");
  it.todo("damaged entries never throw and pay nothing odd: notes 'x', notes [1, null, 'ok'] (only 'ok' is said), stats [], stats { caravans: -3, sponsored: 'x', sponsorGold: NaN, constructor: 5 } (no counter moves, no key is added to b's stats)");
});
