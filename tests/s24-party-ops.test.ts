// S2.4 (docs/design/s24-ops.md "Build plan" §2, §4, §5): the party frame's, the invite card's and the profile card's
// actions as ops, and `PartyApi` reading the server's social view in the realm (`setSocial`), its own core in solo.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { PartyApi } from '../src/ui/partyapi';
import { parity, serverCheck, verdict } from './s24-opcheck';

const SEED = 1104;

/** Online fighters standing by the player (as tests/partyui.test.ts makes them). */
function fighters(g: Game, n: number): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.x = g.p.x + out.length * 0.5;
    a.y = g.p.y + 2;
    a.task = { kind: 'fight', until: g.now + 9999 };
    out.push(a);
  }
  return out;
}

/** A game where the player joined a party of two fighters (through the core's own offer). */
function partyGame(): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  const [a, b] = fighters(g, 2);
  const p = g.sim.parties.form([a, b])!;
  g.sim.parties.sendInvite(p);
  expect(g.sim.parties.acceptInvite()).toBe(true);
  return g;
}

describe('S2.4 party ops', () => {
  // the worked example: copy its shape for every other op
  it('partyLeave: no arguments; leaves the party; refused with the words outside one; solo PartyApi is the plain call', () => {
    const g = partyGame();
    expect(serverCheck(g, 'partyLeave', [])).toEqual([]);
    expect(serverCheck(g, 'partyLeave', ['x'])).toBe('bad');
    const api = new PartyApi(g);
    expect(api.view()).not.toBeNull();
    const r = api.leave();
    expect(r.ok).toBe(true);
    expect(g.sim.parties.playerParty).toBeNull();
    expect(verdict('partyLeave', r)).toEqual({ err: null });
    const again = api.leave();
    expect(again).toMatchObject({ ok: false, code: 'notMember' });
    expect(verdict('partyLeave', again)).toEqual({ err: 'said', msg: 'You are not in a party.' });
    parity(partyGame, 'partyLeave', [], (x) => x.sim.parties.leave('player'));
  });

  it.todo('partyAccept and partyDecline: (); PartyApi.accept/decline go through act; accept answers the old words when the group moved on; parity with partyAccept/partyDecline');
  it.todo('partyInvite: (id); partyAsk: (idx), a string is bad; partyKick and partyLead: (id); refusals carry the reason as msg; parity with the core calls');
  it.todo('PartyApi reads the mirror when there is one: view(), invite() and comp() come from setSocial; with setSocial(g, null) they come from the core again');
  it.todo('PartyApi.comp(): the core playerParty need/balanced in solo; null and false without a party');
});
