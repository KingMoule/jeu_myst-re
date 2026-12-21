// S3.3b the realm's side of places: the cairn's stones, adventurers' visits, the offline stones. docs/design/
// server-s3.md "Build plan S3.3b" §4 "Cairn stones", "Adventurers' visits". Staging: tests/s33b-kit.ts.
import { describe, it } from 'vitest';

describe('S3.3b the cairn and the adventurers\' visits stay the realm\'s', () => {
  it.todo('a and b each lay a stone on the same realm day: "stone" for both, then "done" for both; cairnStones is 2 read as a, as b; g.s.places.stones 2, b.mine.places.stones 0; b\'s toast says "(2 now)"');
  it.todo('an adventurer\'s stone (witness at gw_cairn with task { kind: "idle", ref: PLACE_REF, until: now + 99, tx, ty }, their sim.rt path [], placeVisitAct): stones +1, no player\'s found, seen or d changes');
  it.todo('placesCoarse(g, 3600) lays 6 stones on g.s.places with two players in the game, none in b.mine');
  it.todo('an adventurer at the beacon speaks of it lit when any player in the game lit it: b.mine has ar_beacon at BEACON_LIT, a has not: over 40 visits (rt.done.delete, rt.nextChatAt = 0, g.sim.queueLine replaced by a collector) every line is from BEACON_LINES.lit; after removeActor("bryn") every line is from BEACON_LINES.cold');
  it.todo('the same for the Windharp (HARP_LINES.whole / broken) and the Stilt Lantern (LANTERN_LINES.lit / dark)');
  it.todo('visits go on while one player is below the Stair (b.rt.delve = {} as never): with rt.nextVisitAt = 0 and idle adventurers in town (as tests/firsthours2.test.ts "adventurers at the places"), placesSimTick raises rt.visits; with a and b both below it does not');
});
