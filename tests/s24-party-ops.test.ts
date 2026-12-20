// S2.4 (docs/design/s24-ops.md "Build plan" §2, §4, §5): the party frame's, the invite card's and the profile card's
// actions as ops, and `PartyApi` reading the server's social view in the realm (`setSocial`), its own core in solo.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { PARTY_MAX } from '../src/game/parties';
import { setSocial, type InviteView, type PartyMirror } from '../src/game/socialview';
import { partyAccept, partyDecline } from '../src/game/socialops';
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

/** A game with an offer from a party of two fighters waiting for the player. */
function offerGame(): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  const [a, b] = fighters(g, 2);
  g.sim.parties.sendInvite(g.sim.parties.form([a, b])!);
  expect(g.sim.parties.invite).not.toBeNull();
  return g;
}

/** A party of the player and two fighters, the player leading. */
function ledGame(): Game {
  const g = partyGame();
  const p = g.sim.parties.playerParty!;
  p.members = ['player', ...p.members.filter((m) => m !== 'player')];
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

  it('partyAccept and partyDecline: (); PartyApi.accept/decline go through act; accept answers the old words when the group moved on; parity with partyAccept/partyDecline', () => {
    expect(serverCheck(offerGame(), 'partyAccept', [])).toEqual([]);
    expect(serverCheck(offerGame(), 'partyAccept', ['x'])).toBe('bad');
    expect(serverCheck(offerGame(), 'partyDecline', [])).toEqual([]);
    expect(serverCheck(offerGame(), 'partyDecline', [1])).toBe('bad');

    const g = offerGame();
    const api = new PartyApi(g);
    expect(api.invite()).not.toBeNull();
    const r = api.accept();
    expect(r.ok).toBe(true);
    expect(g.sim.parties.playerParty).not.toBeNull();
    expect(verdict('partyAccept', r)).toEqual({ err: null });
    // nothing on offer any more: the old words
    const moved = api.accept();
    expect(moved).toMatchObject({ ok: false, code: 'none', reason: 'That group has moved on.' });
    expect(verdict('partyAccept', moved)).toEqual({ err: 'said', msg: 'That group has moved on.' });

    const h = offerGame();
    const d = new PartyApi(h).decline();
    expect(d.ok).toBe(true);
    expect(h.sim.parties.invite).toBeNull();
    expect(h.sim.parties.playerParty).toBeNull();
    expect(verdict('partyDecline', d)).toEqual({ err: null });

    parity(offerGame, 'partyAccept', [], (x) => partyAccept(x));
    parity(offerGame, 'partyDecline', [], (x) => partyDecline(x));
    parity(() => new Game(newGame('Tester', SEED), SEED), 'partyAccept', [], (x) => partyAccept(x));
  });

  it('partyInvite: (id); partyAsk: (idx), a string is bad; partyKick and partyLead: (id); refusals carry the reason as msg; parity with the core calls', () => {
    const g = partyGame();
    for (const op of ['partyInvite', 'partyKick', 'partyLead'] as const) {
      expect(serverCheck(g, op, ['bren'])).toEqual(['bren']);
      expect(serverCheck(g, op, [3])).toBe('bad');
      expect(serverCheck(g, op, [])).toBe('bad');
      expect(serverCheck(g, op, ['bren', 'x'])).toBe('bad');
      expect(serverCheck(g, op, ['no good id!'])).toBe('bad');
    }
    expect(serverCheck(g, 'partyAsk', [2])).toEqual([2]);
    expect(serverCheck(g, 'partyAsk', ['2'])).toBe('bad');
    expect(serverCheck(g, 'partyAsk', [-1])).toBe('bad');
    expect(serverCheck(g, 'partyAsk', [1.5])).toBe('bad');
    expect(serverCheck(g, 'partyAsk', [2, 3])).toBe('bad');

    // refused: the reason is the msg
    const api = new PartyApi(g);
    const nobody = api.inviteAgent('nobody');
    expect(nobody).toMatchObject({ ok: false, code: 'none' });
    expect(verdict('partyInvite', nobody)).toEqual({ err: 'said', msg: 'No one by that name is about.' });
    const gone = api.askToJoin(99999);
    expect(verdict('partyAsk', gone)).toEqual({ err: 'said', msg: 'That party has moved on.' });
    // not the leader (a leads the party of partyGame)
    const [lead] = g.sim.parties.playerParty!.members;
    expect(lead).not.toBe('player');
    const kicked = api.kick(lead);
    expect(kicked).toMatchObject({ ok: false, code: 'notLeader' });
    expect(verdict('partyKick', kicked)).toEqual({ err: 'said', msg: 'Only the party leader can do that.' });
    expect(verdict('partyLead', api.setLeader(lead))).toEqual({ err: 'said', msg: 'Only the party leader can do that.' });

    // done: the player leads
    const h = ledGame();
    const members = h.sim.parties.playerParty!.members;
    const [, b, c] = members;
    const hapi = new PartyApi(h);
    const lead2 = hapi.setLeader(b);
    expect(lead2.ok).toBe(true);
    expect(h.sim.parties.playerParty!.members[0]).toBe(b);
    expect(verdict('partyLead', lead2)).toEqual({ err: null });
    expect(hapi.setLeader('player').ok).toBe(false);
    const k = ledGame();
    const kr = new PartyApi(k).kick(c);
    expect(kr.ok).toBe(true);
    expect(k.sim.parties.playerParty?.members ?? []).not.toContain(c);
    expect(verdict('partyKick', kr)).toEqual({ err: null });

    // an adventurer who asked the player: inviting them back is a yes
    const i = offerGame();
    const from = i.sim.parties.invite!.from;
    const ir = new PartyApi(i).inviteAgent(from);
    expect(ir.ok).toBe(true);
    expect(i.sim.parties.playerParty!.members).toContain(from);
    expect(verdict('partyInvite', ir)).toEqual({ err: null });

    parity(ledGame, 'partyKick', [ledGame().sim.parties.playerParty!.members[2]], (x) => x.sim.parties.kick(x.sim.parties.playerParty!.members[2], 'player'));
    parity(ledGame, 'partyLead', [ledGame().sim.parties.playerParty!.members[1]], (x) => x.sim.parties.setLeader(x.sim.parties.playerParty!.members[1], 'player'));
    parity(offerGame, 'partyInvite', [offerGame().sim.parties.invite!.from], (x) => x.sim.parties.inviteAgent(x.sim.parties.invite!.from, 'player'));
    parity(partyGame, 'partyInvite', ['nobody'], (x) => x.sim.parties.inviteAgent('nobody', 'player'));
    parity(partyGame, 'partyAsk', [99999], (x) => x.sim.parties.askToJoin(99999, 'player'));
  });

  it('PartyApi reads the mirror when there is one: view(), invite() and comp() come from setSocial; with setSocial(g, null) they come from the core again', () => {
    const g = partyGame();
    const api = new PartyApi(g);
    const own = api.view()!;
    expect(own.size).toBe(3);
    const mirrored: PartyMirror = {
      id: 77, color: '#abcdef', goal: 'Mirrored goal', leader: 'srv_a', youLead: false, size: 2, max: PARTY_MAX,
      members: [
        { ref: 'srv_a', name: 'Server A', role: 'warden', leader: true, you: false, hp: 10, maxHp: 10, near: true, leaving: false },
        { ref: 'player', name: 'Tester', role: 'striker', leader: false, you: true, hp: 10, maxHp: 10, near: true, leaving: false },
      ] as PartyMirror['members'],
      need: 'mender',
      balanced: false,
    };
    const inv: InviteView = { from: 'Server A', fromRef: 'srv_a', partyId: 77, size: 2, cap: PARTY_MAX, goal: 'Hunting', role: 'mender', expires: g.now + 20 };
    setSocial(g, { party: mirrored, invite: inv, names: {}, levels: {} });
    expect(api.view()).toBe(mirrored);
    expect(api.invite()).toBe(inv);
    expect(api.comp()).toEqual({ need: 'mender', balanced: false });
    setSocial(g, { party: { ...mirrored, need: null, balanced: true }, invite: null, names: {}, levels: {} });
    expect(api.invite()).toBeNull();
    expect(api.comp()).toEqual({ need: null, balanced: true });
    // a mirror without a party hides the core's own
    setSocial(g, { party: null, invite: null, names: {}, levels: {} });
    expect(api.view()).toBeNull();
    expect(api.comp()).toEqual({ need: null, balanced: false });
    setSocial(g, null);
    expect(api.view()!.id).toBe(own.id);
    expect(api.view()!.size).toBe(3);
    expect(api.invite()).toBeNull();
    const withOffer = offerGame();
    expect(new PartyApi(withOffer).invite()).toMatchObject({ fromRef: withOffer.sim.parties.invite!.from });
  });

  it('PartyApi.comp(): the core playerParty need/balanced in solo; null and false without a party', () => {
    const lone = new Game(newGame('Tester', SEED), SEED);
    expect(new PartyApi(lone).comp()).toEqual({ need: null, balanced: false });
    const g = partyGame();
    const p = g.sim.parties.playerParty!;
    const api = new PartyApi(g);
    p.need = 'warden';
    p.balanced = false;
    expect(api.comp()).toEqual({ need: 'warden', balanced: false });
    p.need = null;
    p.balanced = true;
    expect(api.comp()).toEqual({ need: null, balanced: true });
  });
});
