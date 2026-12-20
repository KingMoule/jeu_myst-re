// S3.2 W1.1: monster behaviours against any player (behaviors.ts). docs/design/server-s3.md "Build plan S3.2" §5.
// Two players on the solo map; solo behaviour is pinned by simhash and tests/monsters*.test.ts.
import { describe, it } from 'vitest';

describe('S3.2 behaviours against every player', () => {
  it.todo('victims lists every player standing where the test holds (the second, not the first), then adventurers');
  it.todo("caught floats the catch's text over the caught player (the second one), and tells the sim nothing for a player");
  it.todo('a lurking ambusher springs on the second player within AMBUSH_RANGE while the first is far: target is their ref');
  it.todo('a sleeping root wakes on the second player within WAKE_R (target their ref); an invulnerable one is let be');
  it.todo("a hit's 'Thorns!' / 'Pricked!' floater shows over the player who was struck, wherever the acting player stands");
});
