// S3.3b with a keeper (the server's realm phases): the places' player halves run as each player, the realm halves read
// no player. docs/design/server-s3.md "Build plan S3.3b" §3. Pattern: tests/s33-keeper.test.ts; staging: withKeeper().
import { describe, it } from 'vitest';

describe('S3.3b the keeper and the places', () => {
  it.todo('a by gw_cache, b by gw_cairn, bossNear(g, "gw_cairn"): 300 g.update(0.1): gw_cache seen in g.s.places only, gw_cairn in b.mine.places only; both have a live omen at gw_cairn (as each); the keeper\'s own world stays {}');
  it.todo('no stray read comes from places.ts over 1800 g.update(0.1) (g.onStray collects new Error().stack; none matches /game[\\\\/]places\\.ts/), with b having woken Old Rootgrubber, bossNear(g, "gw_cairn"), and rt.nextVisitAt = rt.nextWildAt = 0 every 60 ticks; rt.visits + rt.wildVisits > 0 and g.strayP > 0 at the end');
  it.todo('Old Rootgrubber killed in a realm phase by an adventurer (g.hitMonster with an agent id inside (g as any).inRealm(() => ..., 0)) tells his waker b, not the keeper: heard() has the line for b\'s ref only');
  it.todo('the same staging twice (withKeeper pins the clock and the rolls) gives the same JSON of [g.s.places, b.mine.places] after 600 updates');
});
