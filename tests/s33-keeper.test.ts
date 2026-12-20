// S3.3a: with a keeper (the server's realm phases), the S3.3a systems' per-player halves run as each player and read
// nothing of the keeper. docs/design/server-s3.md "Build plan S3.3" §3 W2.1. Keeper setup as tests/s31b-tick.test.ts.
import { describe, it } from 'vitest';

describe('S3.3 the keeper and the per-player halves', () => {
  it.todo('keeper + two players (a in Sallowmere, b in a ring on a full-moon night): 300 g.update(0.1) ticks; a has the outpost found in g.s, b the moon boon in b.mine; the keeper\'s own PlayerWorld stays {}');
  it.todo('no stray read comes from ruins.ts, outpost.ts or realm/explored.ts over those ticks (g.onStray collects new Error().stack; none matches /ruins\\.ts|outpost\\.ts|explored\\.ts/)');
  it.todo('mine(g) read while a realm phase runs is a stray: with (g as unknown as { realmPhase: boolean }).realmPhase = true, one mine(g) read adds 1 to g.strayP; someMine(g, ...) adds 0 (reset realmPhase to false after)');
});
