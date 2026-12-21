// S3.5a: a festival with several players (docs/design/server-s3.md "Build plan S3.5" §1, §2). Staging: tests/s35-kit.ts. Texts come from
// `FEST_SAID` (src/data/seasons.ts), numbers from seasons.ts: type neither.
import { describe, expect, it } from 'vitest';
import { FEST_SAID } from '../src/data/seasons';
import { keepsakesFree, ownSeason } from '../src/game/seasons';
import { as, fresh, heard, second } from './s33b-kit';
import { leave, rejoin } from './s34-kit';
import { nameOf, openFest } from './s35-kit';

describe('S3.5a festivals by player', () => {
  // The worked example: what the realm holds for an absent player, then their join, then a second join.
  it('a keepsake given to a player who is away waits on the realm and is theirs, told once, as they join', () => {
    const g = fresh();
    const b = second(g);
    const def = openFest(g);
    const line = FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, nameOf(def.tonic));
    const gone = leave(g, b);
    g.giveKeepsake(gone.ref, line);
    expect(g.s.market.away![gone.ref]).toMatchObject({ keepsakes: 1, notes: [line] });
    const said = heard(g);
    const back = rejoin(g, gone);
    expect(g.s.market.away).toBeUndefined();
    expect([keepsakesFree(back.mine), keepsakesFree(g.s)]).toEqual([1, 0]);
    expect(as(g, back, () => ownSeason(g))).toEqual({ keepsakes: 1 });
    const again = rejoin(g, leave(g, back));
    expect(keepsakesFree(again.mine)).toBe(1);
    expect(said.filter((m) => m.text === line)).toEqual([{ ref: gone.ref, text: line }]);
  });

  it.todo('two players and an absent one gave enough and the goal is met: each gets FEST_TONICS tonics and one keepsake, the absent one at the join');
  it.todo('a player who gave less than FEST_MIN, or any player when the goal is not met, gets nothing and hears nothing of thanks');
  it.todo('with two players in the game the realm\'s closing line is said once, without "You receive", and each giver hears FEST_SAID.thanked alone');
  it.todo('alone in the game, the giver hears it inside the realm\'s closing line, as in solo; an absent giver\'s thanks are never in that line');
  it.todo('the most generous hand is a player who is away: the toast and the Chronicle name them, and nothing throws');
  it.todo('each player\'s offerings warm the town FEST_WARM_MAX times a festival: one player at the cap takes nothing from the other');
  it.todo('the Chronicle tells the thanks of the three most generous players at most');
  it.todo('the turn of the season, the festival\'s opening and the goal met are toasted once to every player');
  it.todo('a flourish is woven from one\'s own keepsake and worn by its owner only');
  it.todo('a festival that closes in a catch-up pays the players in the game and the absent ones alike; only the absent are told, at the join');
});
