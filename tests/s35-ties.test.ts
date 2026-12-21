// S3.5a: a rival's contest and a friend's loan, one of each per player (docs/design/server-s3.md "Build plan S3.5" §1, §2). Staging:
// tests/s35-kit.ts. Texts come from src/data/bonds.ts, numbers from ties.ts and favors.ts: type neither.
import { describe, expect, it } from 'vitest';
import { CONTEST_OFF } from '../src/data/bonds';
import { charOf } from '../src/game/actor';
import { CONTEST_LEN } from '../src/game/ties';
import { fresh, heard, second } from './s33b-kit';
import { drift, leave, purse, rejoin } from './s34-kit';
import { feels } from './s35-kit';

describe('S3.5a rival contests by player', () => {
  // The worked example: stage, leave, let the clock pass, rejoin, and look at both the document and what was said.
  it('a contest whose end passed while its player was away is called off as they join: told once, no gold moves', () => {
    const g = fresh();
    const b = second(g);
    purse(g, b, 500);
    const w = feels(g, 2, 4000, { [b.ref]: -30 });
    b.mine.rivalry = { next: 0, cur: { from: w.id, name: w.name, wager: 50, expires: g.now + 1, start: g.now, until: g.now + CONTEST_LEN, baseP: 0, baseA: w.kills } };
    const d0 = drift(g);
    const gone = leave(g, b);
    g.s.time += CONTEST_LEN + 5;
    const said = heard(g);
    const back = rejoin(g, gone);
    expect(back.mine.rivalry!.cur).toBeUndefined();
    expect(said.filter((m) => m.text === CONTEST_OFF(w.name))).toEqual([{ ref: back.ref, text: CONTEST_OFF(w.name) }]);
    expect([charOf(g, back).gold, w.gold]).toEqual([500, 4000]);
    expect(drift(g)).toBeCloseTo(d0, 6);
    const again = heard(g);
    rejoin(g, leave(g, back));
    expect(again.filter((m) => m.text === CONTEST_OFF(w.name))).toEqual([]);
  });

  it.todo('a contest still running when its player comes back goes on with the same score, and pays its wager at its end');
  it.todo('an offer that lapsed while its player was away is gone at the join, without a word');
  it.todo('two players each run a contest with a rival of their own: each score counts its own kills, each wager moves between its own two purses');
  it.todo('an adventurer who loathes two players challenges the one it holds the coldest grudge against; at a tie, the one who joined first');
  it.todo('a player with a contest already, or whose own rest is not over, is passed over for the next coldest grudge');
  it.todo('the rival leaving the realm calls off the contest of every player in the game, and moves no gold');
  it.todo('the whisper of a challenge is said to the challenged player only, and to nobody when they leave before it is spoken');
});

describe('S3.5a loans by player', () => {
  it.todo('two players short of gold each get a loan of their own; repaying one leaves the other untouched');
  it.todo('the due clock stands still while the borrower is out of the game: the time left at the join is the time left when they left');
  it.todo('a lender who left the realm while the borrower was away: at the first upkeep after the join the debt is forgotten, told once');
  it.todo('an adventurer fond of the second player only makes the offer to them, never to the first');
  it.todo('accepting and repaying as either player keeps the realm\'s coin against its ledger');
});
