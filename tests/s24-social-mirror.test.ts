// S2.4 (docs/design/s24-ops.md "Build plan" §3, §5): the social view the realm server mirrors (`socialView`), the
// client keeping it (`applySocial`, `socialOf`), and the guild tab's names and levels read through it.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { inviteView, socialOf } from '../src/game/socialview';

const SEED = 1104;

describe('S2.4 social mirror', () => {
  // the worked example (a move: the invite card's view, same answer as PartyApi.invite gave before)
  it('inviteView: null without an offer; the offer as the card shows it', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    expect(inviteView(g)).toBeNull();
    expect(socialOf(g)).toBeUndefined(); // the solo game never has a mirror
    const a = g.s.agents.find((x) => x.personality === 'grinder' || x.personality === 'hunter')!;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.x = g.p.x;
    a.y = g.p.y + 2;
    g.sim.parties.sendInvite(a);
    expect(inviteView(g)).toMatchObject({ from: a.name, fromRef: a.id, partyId: null, size: 1, role: null });
  });

  it.todo('socialView: party null and invite null alone; with a party, the frame view plus need and balanced; with an offer, inviteView');
  it.todo('socialView: names hold every guild leader and the player guild members (never "player"); levels hold each guild total levels as Guilds.totalLevels');
  it.todo('socialView is small: under 4 kB with 8 guilds and a party of 5 (JSON)');
  it.todo('applySocial: keeps a view, null forgets it, a non-object forgets it; emits party once when the party or invite changed, partyInvite for a new offer, nothing when the same view comes again');
  it.todo('Guilds.nameOf and totalLevels: unchanged in solo; on a Game with a mirror and no such adventurer, the mirror names and levels');
});
