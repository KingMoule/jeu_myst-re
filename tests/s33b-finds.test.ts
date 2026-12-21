// S3.3b finds, days, story stages, offerings: each player's own. docs/design/server-s3.md "Build plan S3.3b" §3-§4.
// Staging: tests/s33b-kit.ts; worked example: tests/s33b-omens.test.ts (first test).
import { describe, it } from 'vitest';

describe('S3.3b places found, used and told per player', () => {
  it.todo('the Old Lookout climbed by a: found and the four gw_ corners seen for a only (g.s.places); b has nothing (b.mine.places undefined); b climbs later: theirs too, in b.mine.places, g.s.places.found unchanged');
  it.todo('walking close pins a place for the walker only: b 3 tiles from gw_cache, placesTick(g, true): placeSeen for b, not a; "places" emitted once with b acting; a second tick emits nothing');
  it.todo('the hollow stump gives each player their own sack: a "found" then "done", b "found"; each gains CACHE_GOLD (charOf gold) and CACHE_GOODS once');
  it.todo('the shrine on one realm day: a "clear" then "done", b "clear" the same day; placeStage 1 for each; the next day a clears again: a 2, b still 1');
  it.todo('the beacon lit by a (ensurePlaces(g.s).n = { ar_beacon: BEACON_LIT }): beaconLit for a, not b; b\'s first click is "rake" and a\'s stage does not move');
  it.todo('the sleeper\'s pages count per player: a reads ww_page_a and ww_page_b, b reads ww_page_a: pagesFound 2 and 1; b at ww_page_b still reads "page"');
  it.todo('a seasonal offering is given to each player once a turn: in the Stillwhite (inSeason as in tests/firsthours4.test.ts) a and b lay a stone: one sn_frostcap each; the next day of the same turn none');
  it.todo('goals read the acting player\'s finds: after a climbs the lookout, GOALS "lookout" check is true as a and false as b');
  it.todo('the quest journal keeps the player\'s own places: b with an empty Questbook ({ v: 1, a: {}, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0 }) and gw_cache found, a with gw_lookout found: tickQuests as b fills j with gw_cache only');
  it.todo('a player who joins with a saved world (second(g, name, { places: { found: ["gw_cache"], seen: ["gw_cache"], d: {}, stones: 0 } })) keeps it: the stump is "done" for them, "found" for a');
  it.todo('solo storage: a.mine.places is g.s.places; after both use the cairn b.mine.places has its own arrays and stones 0');
});
