import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { PARTY_MAX } from '../src/game/parties';
import { PartyApi, ToastDedupe, countdown, leaderOf } from '../src/ui/partyapi';

const SEED = 1104;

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

describe('party UI adapter (N2)', () => {
  it('countdown: whole seconds left and the share of the offer still to run', () => {
    expect(countdown(0, 30, 30)).toEqual({ secs: 30, frac: 1 });
    const mid = countdown(10.2, 30, 30);
    expect(mid.secs).toBe(20);
    expect(mid.frac).toBeCloseTo(19.8 / 30, 5);
    expect(countdown(31, 30, 30)).toEqual({ secs: 0, frac: 0 });
    expect(countdown(5, 30, 0).frac).toBe(0);
  });

  it('toast dedupe drops the same text inside its window only', () => {
    const d = new ToastDedupe(1500);
    expect(d.allow('Bramrin is busy.', 0)).toBe(true);
    expect(d.allow('Bramrin is busy.', 900)).toBe(false);
    expect(d.allow('Bramrin left the party.', 1000)).toBe(true);
    expect(d.allow('Bramrin left the party.', 2600)).toBe(true);
  });

  it("reads a group's invite and the party frame from the core, then leaves", () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [a, b] = fighters(g, 2);
    const P = g.sim.parties;
    const api = new PartyApi(g);
    expect(api.view()).toBeNull();
    expect(api.invite()).toBeNull();
    const p = P.form([a, b])!;
    expect(leaderOf(p)).toBe(a.id);
    expect(api.groupOf(a.id)).toMatchObject({ id: p.id, size: 2, cap: PARTY_MAX, leader: a.name, yours: false, full: false });
    expect(api.groupOf('nobody')).toBeNull();

    P.sendInvite(p);
    const inv = api.invite()!;
    expect(inv).toMatchObject({ from: a.name, fromRef: a.id, partyId: p.id, size: 2, cap: PARTY_MAX });
    // a 30 s offer, and the goal in plain words, never a code like "hunt" or "elite"
    expect(inv.expires - g.now).toBeCloseTo(30, 5);
    expect(inv.goal).toMatch(/^[A-Z][a-z]+ \w/);

    expect(api.accept().ok).toBe(true);
    expect(api.invite()).toBeNull();
    const v = api.view()!;
    expect(v.max).toBe(PARTY_MAX);
    expect(v.size).toBe(3);
    expect(v.members.filter((m) => m.leader).map((m) => m.ref)).toEqual([a.id]);
    expect(v.members.find((m) => m.you)!.name).toBe('Tester');
    expect(v.youLead).toBe(false);
    for (const m of v.members) expect(m.hp).toBeLessThanOrEqual(m.maxHp);
    expect(api.groupOf(b.id)!.yours).toBe(true);
    // an invite that is no longer open answers with a reason
    expect(api.accept()).toMatchObject({ ok: false, reason: expect.stringMatching(/\w/) });
    // only the leader hands over the lead: the core's reason comes through
    expect(api.setLeader(b.id)).toMatchObject({ ok: false, code: 'notLeader' });

    expect(api.leave().ok).toBe(true);
    expect(api.view()).toBeNull();
    expect(api.kick(a.id)).toMatchObject({ ok: false, reason: expect.stringMatching(/\w/) });
  });

  it("a lone adventurer's invite reads as a pair", () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [a] = fighters(g, 1);
    const api = new PartyApi(g);
    g.sim.parties.sendInvite(a);
    expect(api.invite()).toMatchObject({ from: a.name, fromRef: a.id, partyId: null, size: 1 });
    expect(api.accept().ok).toBe(true);
    const v = api.view()!;
    expect(v.size).toBe(2);
    expect(v.members.find((m) => m.leader)!.ref).toBe(a.id);
  });
});

// polish-ui1 §1 (docs/design/polish-ui1.md): filled by swarm ticket polish-ui1-W1.1
describe('PendingConfirm (party ops on the home server)', () => {
  it.todo('lead: confirmed once the view shows the new leader, returned once');
  it.todo('kick: confirmed once the ref leaves the members, or the party is gone');
  it.todo('a wait for the same kind and ref replaces the old one');
  it.todo('drops a wait after timeoutS without returning it');
});
