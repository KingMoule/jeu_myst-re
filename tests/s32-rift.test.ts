// S3.2 W1.4: the rift boss's spoils per player (sim.ts onRiftBossKilled). docs/design/server-s3.md "Build plan S3.2" §5.
import { describe, it } from 'vitest';

describe('S3.2 rift boss with two players', () => {
  it.todo('two players with 3 % or more of the rift damage are each paid as themselves (rifts +1 each, kills +1 each)');
  it.todo('the top damage line names each player by their own name');
  it.todo('a player under 3 % gets nothing; a player who left is skipped without a throw');
});
