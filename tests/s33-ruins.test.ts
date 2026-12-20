// S3.3a: ruin searches and the full moon's boon per player (ruins.ts). docs/design/server-s3.md "Build plan S3.3" §3 W1.1.
// Two players on the solo map: follow the worked example in tests/s33-outpost.test.ts (fresh / second / put / as).
import { describe, it } from 'vitest';

describe('S3.3 ruins per player', () => {
  it.todo('two players search the same ruin on the same realm day: both find (gold, goods), each once; a second search by either is "done"');
  it.todo('solo storage: a\'s search writes g.s.ruins (d, n, dry); b\'s writes b.mine.ruins only; g.s.ruins.n unchanged by b');
  it.todo('the dry streak is the searcher\'s own: after b\'s plain find b.mine.ruins.dry is 1 and g.s.ruins.dry unchanged');
  it.todo('an adventurer\'s pick (agentSearchRuin) blocks the first player (solo rule: "picked over today by" toast) but never a joiner: b searches the same ruin and finds; g.s.ruins.by keeps the name');
  it.todo('embersView as b lists a zone-3 ruin b has not searched even though a searched it (ruinSearched per acting player)');
  it.todo('the full moon: a in a ring gets the Moonlit Vigil (tonic, g.s.ruins.moon = moonIndex), b elsewhere nothing; b walks in: b gets it (b.mine.ruins.moon), a not twice; moonTick returns true on each grant');
  it.todo('the moonrise line ("The moon rises full") is said once per moon for the realm, not once per player (g.system spied: one call with two players in rings)');
  it.todo('with every player below the Stair (rt.delve set on each actor) moonTick returns false and announces nothing; with one of two below, the other still gets the boon');
  it.todo('ringQuestTick still runs per player: a player whose quest step seeks `use ring`, standing in a ring with a talisman, fires `act use ring` for themselves only (g.act spied with g.actor.id)');
});
