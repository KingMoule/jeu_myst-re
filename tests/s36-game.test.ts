// S3.6a (docs/design/server-s3.md "Build plan S3.6"): what the realm host needs of the Game: a keeper who also acts
// between the ticks, a realm with nobody in it, and a keeper nobody knows.
import { describe, expect, it } from 'vitest';
import { everyBelow } from '../src/game/actor';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';

const SEED = 36;
const hosted = () => {
  const g = new Game(newGame('Keeper', SEED), SEED);
  g.restKeeper(g.s.player);
  return g;
};

describe('S3.6a: the keeper at rest', () => {
  it('nobody is in the game, the keeper acts; players come in by addActor and all of them can leave', () => {
    const g = hosted();
    expect([g.roster.length, g.players.size, g.actor === g.keeper, everyBelow(g)]).toEqual([0, 0, true, false]);
    const a = g.addActor('a', 'p:1', newGame('Ann', SEED).player);
    for (let i = 0; i < 100; i++) g.update(1 / 20);
    expect([g.actor === g.keeper, a.ch.stats.playSeconds > 4, g.p.stats.playSeconds]).toEqual([true, true, 0]);
    g.removeActor('a');
    for (let i = 0; i < 100; i++) g.update(1 / 20);
    expect(g.roster.length).toBe(0);
  });
  it.todo('the keeper leaves no trace: no opinion of them, no offering in their name');
  it.todo("a view holds its player's own loot and free loot, never another player's");
});
