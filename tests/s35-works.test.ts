// S3.5a: the realm's works, each player's own blocks and the plaque (docs/design/server-s3.md "Build plan S3.5" §1, §2). Staging:
// tests/s35-kit.ts. Q10b's case is the first test: a quest or goal counts the blocks of the player it belongs to.
import { describe, expect, it } from 'vitest';
import { SOLO_REF } from '../src/game/actor';
import { laidOn, myShare, plaque } from '../src/game/works';
import { fresh, second } from './s33b-kit';
import { WAY, lays } from './s35-kit';

describe('S3.5a the works by player', () => {
  // The worked example: both players lay, then each looks at the plaque with their own world and ref.
  it('two players lay blocks on one work: the work counts both, each count and share is their own', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    expect([lays(g, a, 6), lays(g, b, 4)]).toEqual([6, 4]);
    expect(laidOn(g.s, WAY)).toBe(10);
    expect(g.s.works!.mine).toEqual({ [WAY]: 6 });
    expect(b.mine.works).toEqual({ mine: { [WAY]: 4 } });
    expect(g.s.works!.marks[WAY]).toEqual([['Bryn', 4, b.ref]]);
    expect([myShare(g.s, WAY), myShare(g.s, WAY, b.mine)]).toEqual([0.6, 0.4]);
    expect(plaque(g.s, WAY, 'Wick')).toEqual([{ name: 'Wick', n: 6, you: true }, { name: 'Bryn', n: 4 }]);
    expect(plaque(g.s, WAY, 'Bryn', 3, b.mine, b.ref)).toEqual([{ name: 'Bryn', n: 4, you: true }]);
    expect(a.ref).toBe(SOLO_REF);
  });

  it.todo('the First Course goal is done by the player who laid its 10 blocks, not by the one who watched');
  it.todo('a player who leaves keeps their mark on the plaque; back in the game, the next block adds to the same row and the same count');
  it.todo('a namesake adventurer never shares a row with a player: two rows, two counts');
  it.todo('a finished course is told to every player in the game once, and each one\'s stats are made again');
  it.todo('an adventurer finishing a course names the player whose mark beats every adventurer\'s, in the game or away (toppedBy)');
  it.todo('a finished work takes a second player\'s stone for their own mark: never past the work\'s total, the work itself unchanged');
  it.todo('a saved realm with players\' rows loads as it was; a row with the solo ref, a damaged ref or a bad count is repaired');
  it.todo('ensureOwnWorks: unknown works, fractions, negatives and counts past a work\'s total come out in shape; no works stays none');
});
