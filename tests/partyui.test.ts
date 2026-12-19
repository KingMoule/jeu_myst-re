import { describe, expect, it } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { PARTY_CAP, PartyApi, ToastDedupe, countdown, goalText, leaderOf } from '../src/ui/partyapi';

const SEED = 1104;

function twoFighters(g: Game): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= 2) break;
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
    expect(d.allow('Bramrin declined.', 0)).toBe(true);
    expect(d.allow('Bramrin declined.', 900)).toBe(false);
    expect(d.allow('Invite sent to Bramrin.', 1000)).toBe(true);
    expect(d.allow('Invite sent to Bramrin.', 2600)).toBe(true);
  });

  it('reads an invite and the party frame from the core, then leaves', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [a, b] = twoFighters(g);
    const P = g.sim.parties;
    const api = new PartyApi(g);
    expect(api.view()).toBeNull();
    expect(api.invite()).toBeNull();
    const p = P.form([a, b])!;
    expect(api.groupOf(a.id)).toMatchObject({ id: p.id, size: 2, cap: PARTY_CAP, leader: a.name, yours: false, full: false });
    expect(api.groupOf('nobody')).toBeNull();

    P.sendInvite(p);
    const inv = api.invite()!;
    expect(inv.from).toBe(a.name);
    expect(inv.size).toBe(2);
    expect(inv.expires).toBeGreaterThan(g.now);
    // the goal in plain words, never a code like "hunt" or "elite"
    expect(inv.goal).toMatch(/^[A-Z][a-z]+ \w/);

    expect(api.accept()).toEqual({ ok: true });
    expect(api.invite()).toBeNull();
    const v = api.view()!;
    expect(v.members.map((m) => m.ref)).toEqual([a.id, b.id, 'player']);
    expect(v.members.filter((m) => m.leader).map((m) => m.ref)).toEqual([a.id]);
    expect(v.members.find((m) => m.you)!.name).toBe('Tester');
    expect(v.youLead).toBe(false);
    for (const m of v.members) {
      expect(m.maxHp).toBeGreaterThan(0);
      expect(m.hp).toBeLessThanOrEqual(m.maxHp);
    }
    expect(api.groupOf(b.id)!.yours).toBe(true);
    // an invite that is no longer open answers with a reason
    expect(api.accept().ok).toBe(false);

    expect(api.leave().ok).toBe(true);
    expect(api.view()).toBeNull();
  });

  it('goal words name the elite and the place; the leader may be a field', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [a, b] = twoFighters(g);
    const p = g.sim.parties.form([a, b])!;
    // the UI's own words (used while the core has no goalText of its own)
    (g.sim.parties as unknown as Record<string, unknown>).goalText = undefined;
    p.goal = 'elite';
    p.focus = { name: 'Testy the Mighty' } as Monster;
    expect(goalText(g, p)).toMatch(/^Hunt Testy the Mighty in \S/);
    p.goal = 'rift';
    expect(goalText(g, p)).toBe('Fight at the open rift');
    expect(leaderOf(p)).toBe(a.id);
    (p as typeof p & { leader: string }).leader = b.id;
    expect(leaderOf(p)).toBe(b.id);
  });

  it('routes the Party 2.0 calls to the core and passes its answer through', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const core = g.sim.parties as unknown as Record<string, unknown>;
    const calls: string[] = [];
    core.inviteAgent = (id: string) => (calls.push('invite ' + id), { ok: false, reason: 'too rough for me out there' });
    core.askToJoin = (id: number) => (calls.push('ask ' + id), { ok: true });
    core.kick = (ref: string) => (calls.push('kick ' + ref), { ok: true });
    core.setLeader = (ref: string) => (calls.push('lead ' + ref), { ok: false, reason: 'Not in your party.' });
    const api = new PartyApi(g);
    expect(api.can).toEqual({ invite: true, ask: true, kick: true, lead: true });
    expect(api.inviteAgent('a1')).toEqual({ ok: false, reason: 'too rough for me out there' });
    expect(api.askToJoin(7).ok).toBe(true);
    expect(api.kick('a2').ok).toBe(true);
    expect(api.setLeader('a3').reason).toBe('Not in your party.');
    expect(calls).toEqual(['invite a1', 'ask 7', 'kick a2', 'lead a3']);
  });

  it('prefers the core view and a lone adventurer\'s invite (Party 2.0 shapes)', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [a] = twoFighters(g);
    const core = g.sim.parties as unknown as Record<string, unknown>;
    const member = { ref: 'player', name: 'Tester', hp: 5, maxHp: 10, role: null, leader: true, you: true };
    core.view = () => ({ id: 9, color: '#fff', goal: 'Following your lead', leader: 'player', youLead: true, size: 1, max: 5, members: [member] });
    core.invite = { party: null, from: a.id, goal: 'Teaming up to hunt in Mirefen', expires: g.now + 30, role: null };
    const api = new PartyApi(g);
    expect(api.view()).toEqual({ id: 9, color: '#fff', goal: 'Following your lead', cap: 5, members: [member], youLead: true });
    expect(api.invite()).toMatchObject({ from: a.name, size: 1, goal: 'Teaming up to hunt in Mirefen' });
  });
});
