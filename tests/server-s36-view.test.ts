// S3.6a (docs/design/server-s3.md "Build plan S3.6"): what a player's client is sent, with two players in the realm
// (`maxPlayers: 2`): their own half of the world and the realm's in the solo shape, themselves as `player`, and never
// another player's mail, standing, commissions, loot or words. (One player's whole wire: tests/server-s36-pins.test.ts.)
import { describe, expect, it } from 'vitest';
import { asPlayer } from '../server/viewer';

describe("S3.6a: a player's view", () => {
  it('asPlayer: their ref, alone in a string or a key, reads `player`; inside other words, and other refs, it stays', () => {
    const v = { by: { 'p:2': 3, 'p:21': 1 }, own: ['p:2', 'sponsor:p:2', 'sponsor:p:21'], said: 'a p:2 b' };
    expect(asPlayer(v, 'p:2')).toEqual({ by: { player: 3, 'p:21': 1 }, own: ['player', 'sponsor', 'sponsor:p:21'], said: 'a p:2 b' });
    expect(asPlayer(v, 'p:3')).toBe(v); // (nothing of theirs: the same object)
  });
  it.todo('the board, the book and the works: each sees the realm with their own part in it');
  it.todo("nothing of another player's own is in any message: marked words stay out");
  it.todo('a view changes nothing: the realm and both characters are the same after every kind of look');
});
