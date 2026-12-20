// S2.4 (docs/design/s24-ops.md "Build plan" §2, §5): the guild tab's actions as ops. For each op: the server's shape
// checks, its reading of the answers, solo parity. Founding and joining are `solo` in the realm until S3.2.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { PLAYER_FOUND_FEE } from '../src/game/guilds';
import { act } from '../src/game/ops';
import { parity, serverCheck, verdict } from './s24-opcheck';

const SEED = 2404;

/** A fresh game with plenty of gold; the player founded 'Lantern Hall' when asked. */
function guildGame(o: { founded?: boolean } = {}): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  g.p.gold = PLAYER_FOUND_FEE + 50_000;
  if (o.founded) expect(g.sim.guilds.found('Lantern Hall')).toBeNull();
  return g;
}

describe('S2.4 guild ops', () => {
  // the worked example: copy its shape for every other op
  it('guildDonate: a positive whole amount; into the bank; refused outside a guild; solo act is the plain call', () => {
    const g = guildGame({ founded: true });
    expect(serverCheck(g, 'guildDonate', [100])).toEqual([100]);
    for (const bad of [[0], [-5], [1.5], ['100'], [], [100, 1]]) expect(serverCheck(g, 'guildDonate', bad)).toBe('bad');
    const gd = g.sim.guilds.playerGuild!;
    const bank = gd.bank;
    const gold = g.p.gold;
    expect(act(g, 'guildDonate', 100)).toBe(true);
    expect(gd.bank).toBe(bank + 100);
    expect(g.p.gold).toBe(gold - 100);
    expect(verdict('guildDonate', true)).toEqual({ err: null });
    expect(act(guildGame(), 'guildDonate', 100)).toBe(false); // in no guild
    expect(verdict('guildDonate', false)).toEqual({ err: 'refused' });
    parity(() => guildGame({ founded: true }), 'guildDonate', [1000], (x) => x.sim.guilds.donate(1000));
  });

  it.todo('guildFound: (text); solo in the realm (serverCheck says solo); in the solo game founds, and a taken name answers the words; parity with found');
  it.todo('guildAccept and guildDecline: (); accept is solo in the realm; decline answers false without an invite; parity with acceptInvite / declineInvite (Guilds.invite set by hand)');
  it.todo('guildLeave: (); true when in a guild and then in none; false (refused) when in none; parity with leave');
  it.todo('guildBuild: only ring|loft|bench|coffer; a leader with the bank builds; the words come back as msg when refused; parity with playerBuild');
  it.todo('guildDeliver and guildWager: (); nothing to deliver is refused; no wager answers its words as msg; parity with charters.deliver / feuds.acceptWager');
});
