// S3.2 W1.3: the world boss against every player (worldboss.ts). docs/design/server-s3.md "Build plan S3.2" §5.
import { describe, it } from 'vitest';

describe('S3.2 world boss with two players', () => {
  it.todo("a telegraph's blow hurts every player inside its radius (not one below in the Stair) and no one outside");
  it.todo('two players over contributorMin are each paid as themselves: worldBosses +1, a rare-or-better spoil of their own');
  it.todo('the top damage line names each player by their own name');
  it.todo('a player under contributorMin alone is told "You did not deal enough damage", once; the other is not');
  it.todo('a player who left before the kill is skipped without a throw (their damage still ranks as "a stranger")');
});
