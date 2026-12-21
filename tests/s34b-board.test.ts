// S3.4b: requests, commissions, the Moot's order, gear orders, standing and titles with several players
// (docs/design/server-s3.md "Build plan S3.4b" §3). The first test is the worked example of the step's tests.
import { describe, expect, it } from 'vitest';
import { PATRONS, isFor, noticesSeen, tickContracts, type Contract } from '../src/game/contracts';
import { fresh, second } from './s33b-kit';
import { inRealm } from './s34-kit';
import { standing } from './s34b-kit';

const honoured = Object.fromEntries(PATRONS.map((p) => [p.id, 400]));

describe('S3.4b the board', () => {
  it('a commission is posted to one player by that player\'s own standing, and never takes a notice away from another', () => {
    const g = fresh();
    const a = g.actor; // no standing with anyone
    const b = second(g); // Honoured by every patron
    standing(b, honoured);
    g.s.contracts.open = [];
    const seen = new Map<number, Contract>();
    let least = Infinity;
    for (let i = 0; i < 200; i++) {
      g.s.time += 300;
      inRealm(g, () => tickContracts(g.s, g.roster));
      for (const c of g.s.contracts.open) seen.set(c.id, c);
      for (const x of [a, b]) least = Math.min(least, g.s.contracts.open.filter((c) => isFor(c, x.ref)).length);
      expect(noticesSeen(g.s.contracts.open, g.roster)).toBeLessThanOrEqual(5);
    }
    const mine = [...seen.values()].filter((c) => c.forYou);
    expect(mine.length).toBeGreaterThan(10);
    // the odd ids are b's turn round the roster; a, a stranger to every patron, is never sent one
    expect(mine.every((c) => c.to === b.ref && c.id % 2 === 1)).toBe(true);
    expect(mine.some((c) => isFor(c, a.ref))).toBe(false);
    expect(least).toBeGreaterThanOrEqual(3);
  });

  it.todo('one request, two players: the first hand-in is paid by their own standing (a at 0 points gets c.gold, b Honoured by the patron gets playerReward(b.mine, c), the bonus included), the other gets "gone" and keeps every hide; byPlayer counts on the filler\'s own record only, fulfilled on the realm\'s goes up by one, the ledger\'s contracts by exactly what was paid');
  it.todo('a commission with to = b: a hands in the goods and gets "gone" (goods, gold and the notice untouched); agentsTakeContracts at chance 1 with every adventurer online and holding the goods leaves it; b hands it in and is paid by their standing');
  it.todo('a commission without to (an older save) and the ones tickContracts(g.s) posts in a solo game with every patron Honoured (no key to on any of them) are the player\'s: isFor is true for "player", false for p:Bryn');
  it.todo('b leaves: their commission stays on the board until expiresAt, a still sees at least 3 notices at every tick, and is told "gone" for it; b rejoins before it expires and fills it; a second one that ran out while b was away is off the board');
  it.todo('tickContracts(g.s, []) (nobody in the game) keeps 3 to 5 notices up over 100 ticks of 300 s, none of them forYou, and a gear order made for nobody equals one made for a stranger');
  it.todo('the Moot\'s order: grandOf as a and as b give the same goods and quantities; a delivers everything ("done") while b\'s got stay 0 and done false; b then delivers everything too: each got the gold, the reward goods, gc.rep points with every patron and one grandsDone of their own, and the ledger\'s contracts grew by twice the gold');
  it.todo('the Moot\'s week: b delivers part of a line, the week rolls over (g.s.time to the next WEEK, tickContracts), b\'s order is the new week\'s with got 0; a player who joins now sees the same lines with got 0');
  it.todo('titles: playerRep(…, 400 points) as b names b (the line says "Bryn is named"), sets b\'s own title and leaves a\'s record without one; setPlayerTitle as a for that patron is false; b wearing a quest title (wearTitle) takes b\'s patron title off and leaves a\'s patron title on');
  it.todo('a trade secret (patronSecret) is known to the player who is Trusted by its patron and not to the other: playerKnowsRecipe(b.mine, r) and not (a.mine, r); g.craftStart(r.id, 1) as a, with the skill at the recipe\'s level, ends in the "trade secret" toast, as b in the "stand at the station" one');
  it.todo('work for a patron cools that player\'s rival only: b hands in a request with 60 points with the rival, b\'s rep and rivalLost move, a\'s rep and rivalLost do not; the "cools a little" line was said to p:Bryn');
  it.todo('a gear order\'s band follows the best standing in the game: for ids 1 to 60 makeGearContract(g.s, id, 0, g.roster) with b Honoured equals the solo call after a is given b\'s standing; after b leaves it equals a stranger\'s; one order, two players: the first is paid and counts gearDone, the second gets "gone" and keeps the sword');
  it.todo('a player\'s record travels: leave and rejoin keep b\'s rep, title, rivalLost, byPlayer, gearDone, grandsDone and Moot deliveries; sanitizeContracts3, 4 and 5 on { time: g.now, contracts: <a copy of b\'s record> } change none of them; g.s.contracts holds none of b\'s numbers');
});
