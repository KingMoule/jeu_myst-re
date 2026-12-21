// S3.4b: gatherings with several players (docs/design/server-s3.md "Build plan S3.4b" §3 "Gatherings", "A player who is
// away"). Worked example: tests/s34b-board.test.ts, first test.
import { describe, it } from 'vitest';

describe('S3.4b gatherings', () => {
  it.todo('the realm\'s tick greets every player who stands there: a and b near, both in came once (two ticks), GATHER_ATTEND_REP standing on each one\'s own record, each hears their own "You join"; a third player far off and a fourth near but below the Stair (rt.delve set) are not in came');
  it.todo('gifts: a and b each give 12 trout at the same gathering: each has their own room (GATHER_PLAYER_CAP), their own cap (GATHER_REP_CAP: playerGiftRep is 0 for both after it), their own thanks in gold and gatherGifts; repGiven holds a\'s, repBy["p:Bryn"] b\'s; the ledger\'s contracts grew by both thanks');
  it.todo('the host\'s perk is the holder\'s: at ressa\'s table with b Honoured by ressa and a a stranger, b\'s gift of 2 trout earns twice a\'s standing, each is paid playerGiftThanks of their own record, and b\'s is the larger');
  it.todo('honours: b gave the most: b\'s record gains GATHER_HONOUR_REP, a\'s nothing, the closing line says "to Bryn" once and b alone gets the "A toast to you" toast; the log has top "Bryn", you true (a came) and who ["p:Bryn"]');
  it.todo('an adventurer gave the most: no player\'s standing moves at the end, the adventurer has GATHER_HONOUR_REP more with the host and the deed, and no "A toast to you" is heard');
  it.todo('b sponsors: the fee leaves b\'s purse (ledger sponsorship), sponsorAt and sponsored are on b\'s record and not on a\'s, both players hear the "soon" toast; as a, sponsorBlock says "already announced"; at the end b alone is thanked, with SPONSOR_REP plus one per guest but b (up to 10)');
  it.todo('the wait after b\'s gathering: sponsorWait(g.s, b.mine) > 0 and sponsorWait(g.s, a.mine) is 0; a sponsors the next at once; maybeAgentSponsor with dt 1e9 and a rich Trusted adventurer pays nobody while b\'s wait runs, and pays once it is over; after an adventurer\'s both players wait');
  it.todo('b sponsors, gives the most and leaves before the end: the closing line says "Raise a cup to Bryn" and "to Bryn", market.away["p:Bryn"].rep has SPONSOR_REP + guests + GATHER_HONOUR_REP for the host; b rejoins: that much standing once, the line "did not forget your part", away gone; a second leave and rejoin gives nothing');
  it.todo('b gave the most, did not sponsor and left: the line and the log say "an absent wayfarer"');
  it.todo('standing that waits can name you: b left with 355 points with the host: the join says the "did not forget" line and then names b (title set on b\'s record); damaged entries in away.rep (an unknown patron, NaN, -5, a string) are left out and the join does not throw');
  it.todo('offline (endIt quiet): with b the sponsor and a the most generous, the same standing as live reaches each one\'s own record and the log is the same; the closing line, the thanks and "A toast to you" are not heard');
  it.todo('sanitizeContracts5: repBy that is an array or null is dropped, a NaN or negative entry in it too, a good one stays; in a solo game, after a gift at a gathering the player sponsored and its end, JSON.stringify(g.s.contracts) has no key repBy, who, to or sponsorName');
});
