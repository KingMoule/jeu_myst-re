// S3.2 W1.2: elites' death per paid player (elites.ts onEliteDeath). docs/design/server-s3.md "Build plan S3.2" §5.
import { describe, it } from 'vitest';

describe('S3.2 elite deaths with two players', () => {
  it.todo('a volatile burst hurts every player within 2.5 tiles of the elite and no player farther');
  it.todo("two paid players each get the elite's spoils as their own loot, an elite kill on their stats, their own line");
  it.todo('the killer reads "You slew", the other paid player "You helped slay"');
  it.todo('a player under 5 % of the damage gets no spoils and no elite kill');
  it.todo('an elite struck by two players had grown +50 % before it fell (scaled in game.ts), and still pays both');
});
