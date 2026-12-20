// S3.3a: the explored mask per player on a chunked realm (game.ts worldTick -> exploreHere, realm/explored.ts).
// docs/design/server-s3.md "Build plan S3.3" §3 W1.2. Setup as tests/realm2map.test.ts (harnessState / harnessRealm).
import { describe, it } from 'vitest';

describe('S3.3 explored per player', () => {
  it.todo('two players on the harness realm, far apart: after g.update ticks, each one\'s own chunks are explored in their own mask (a: g.s.realm2, b: b.mine.realm2), not the other\'s');
  it.todo('a joiner with a saved mask (b.mine = { realm2: { explored } }) keeps it and adds to it; the GameState\'s mask never gets b\'s chunks');
  it.todo('the solo map never writes realm2, for any player (two actors, 300 ticks: g.s.realm2 and b.mine.realm2 both undefined)');
  it.todo('a player below the Stair explores nothing (rt.delve set on b: b\'s mask unchanged while a\'s grows)');
});
