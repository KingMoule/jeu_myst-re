import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';
import { PARTY_MAX, PARTY_TUNE } from '../src/game/parties';
import { inviteOdds } from '../src/game/delveallies';

/** Party 2.0 core (N1): the player's own party, by refs, with honest answers. */
const SEED = 2218;

function realm() {
  const g = new Game(newGame('Tester', SEED), SEED);
  for (const a of g.s.agents) a.online = false;
  // out in the wilds (not safe ground), so adventurers may invite
  out: for (const s of g.world.spawners) {
    for (let d = 5; d < 12; d++) {
      const x = s.x + d;
      if (g.world.walkable(Math.floor(x), Math.floor(s.y)) && !g.world.safeAt(x, s.y)) {
        g.p.x = Math.floor(x) + 0.5;
        g.p.y = Math.floor(s.y) + 0.5;
        break out;
      }
    }
  }
  expect(g.world.safeAt(g.p.x, g.p.y)).toBe(false);
  g.p.xp.combat = xpForLevel(12);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  for (const m of g.monsters) m.target = null;
  const events: { ev: string; a: any[] }[] = [];
  for (const ev of ['partyInvite', 'partyAnswer', 'partyJoined', 'partyLeft', 'partyLeader']) g.on(ev, (...a: any[]) => events.push({ ev, a }));
  return { g, P: g.sim.parties, events };
}

/** `n` free fighters of level `lvl` standing by the player, online for a long while, with no opinions yet. */
function fighters(g: Game, n: number, lvl = 12): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    if (a.online || g.sim.parties.partyOf(a.id)) continue;
    a.online = true;
    a.toggleAt = g.now + 9e6;
    a.quitAt = g.now + 9e6;
    a.bonds = {};
    a.x = g.p.x + 1 + out.length * 0.5;
    a.y = g.p.y + 1;
    a.task = { kind: 'fight', until: g.now + 9999 };
    a.xp.combat = xpForLevel(lvl);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    out.push(a);
  }
  expect(out.length).toBe(n);
  return out;
}

const whispers = (g: Game, name: string) => g.chat.filter((m) => m.kind === 'whisper' && m.from === name);

describe('Party 2.0 (N1)', () => {
  it('invite accepted: the player leads a new party, the frame shows it, the adventurer follows', () => {
    const { g, P, events } = realm();
    const [a] = fighters(g, 1);
    const r = P.inviteAgent(a.id);
    expect(r).toMatchObject({ ok: true, code: 'ok' });
    const p = P.playerParty!;
    expect(p.members).toEqual(['player', a.id]);
    expect(a.task.kind).toBe('fight');
    expect(events.find((e) => e.ev === 'partyAnswer')!.a[0]).toMatchObject({ kind: 'invite', ok: true, ref: a.id, name: a.name });
    expect(events.some((e) => e.ev === 'partyJoined' && e.a[0].ref === a.id)).toBe(true);
    // the frame
    const v = P.view()!;
    expect(v.youLead).toBe(true);
    expect(v.max).toBe(PARTY_MAX);
    expect(v.goal).toBe('Following your lead');
    expect(v.members.map((m) => [m.ref, m.leader, m.you])).toEqual([['player', true, true], [a.id, false, false]]);
    expect(v.members[1].maxHp).toBeGreaterThan(0);
    expect(v.members[1].hp).toBeLessThanOrEqual(v.members[1].maxHp);
    // the answer is said in party chat
    expect(g.chat.some((m) => m.kind === 'party' && m.from === a.name)).toBe(true);
    // walk away: they follow
    g.p.x += 6;
    for (let i = 0; i < 80; i++) g.update(0.1);
    expect(P.partyOf(a.id)).toBe(p);
    expect(Math.hypot(a.x - g.p.x, a.y - g.p.y)).toBeLessThan(5);
  });

  it('invite refused: the real reason comes back, is whispered, and a re-ask waits', () => {
    const { g, P, events } = realm();
    const [a, b] = fighters(g, 2);
    a.task = { kind: 'craft', until: g.now + 999 };
    const r = P.inviteAgent(a.id);
    expect(r.ok).toBe(false);
    expect(r.code).toBe('busy');
    expect(r.reason).toBe(`${a.name} is busy crafting.`);
    expect(whispers(g, a.name).length).toBe(1);
    expect(events.find((e) => e.ev === 'partyAnswer')!.a[0]).toMatchObject({ ok: false, code: 'busy', reason: r.reason });
    expect(P.playerParty).toBeNull();
    // asked again at once: the same no, without a new utility roll
    expect(P.inviteAgent(a.id).code).toBe('asked');
    g.s.time += PARTY_TUNE.askCooldown + 1;
    expect(P.inviteAgent(a.id).code).toBe('busy');
    // hard noes carry their own reasons: a big level gap, logging off, too far
    b.xp.combat = xpForLevel(30);
    expect(P.inviteAgent(b.id)).toMatchObject({ ok: false, code: 'level' });
    const [c] = fighters(g, 1);
    c.toggleAt = g.now + 60;
    expect(P.inviteAgent(c.id).code).toBe('leaving');
    const [d] = fighters(g, 1);
    d.x = g.p.x + PARTY_TUNE.reach + 5;
    expect(P.inviteAgent(d.id).code).toBe('far');
    expect(P.inviteAgent('nobody').code).toBe('none');
  });

  it('ask to join: the leader lets the player in; only the leader may kick', () => {
    const { g, P, events } = realm();
    const [a, b, c] = fighters(g, 3);
    const p = P.form([a, b])!;
    p.focus = null;
    const r = P.askToJoin(p.id);
    expect(r).toMatchObject({ ok: true, code: 'ok' });
    expect(P.playerParty).toBe(p);
    expect(p.members[0]).toBe(a.id);
    expect(events.find((e) => e.ev === 'partyAnswer')!.a[0]).toMatchObject({ kind: 'ask', ok: true, ref: a.id });
    const v = P.view()!;
    expect(v.youLead).toBe(false);
    expect(v.leader).toBe(a.id);
    expect(v.goal.startsWith('Hunting')).toBe(true);
    // a member, not the leader
    expect(P.kick(b.id).code).toBe('notLeader');
    expect(P.setLeader('player').code).toBe('notLeader');
    expect(P.inviteAgent(c.id).code).toBe('notLeader');
    // already in a party: leave first
    const q = P.form([c, ...fighters(g, 1)])!;
    expect(P.askToJoin(q.id)).toMatchObject({ ok: false, code: 'inParty' });
    expect(P.askToJoin(9999).code).toBe('none');
  });

  it('kick: the leader sends a member away; the last one out ends the party', () => {
    const { g, P, events } = realm();
    const [a, b] = fighters(g, 2);
    expect(P.inviteAgent(a.id).ok).toBe(true);
    expect(P.inviteAgent(b.id).ok).toBe(true);
    const p = P.playerParty!;
    expect(p.members).toEqual(['player', a.id, b.id]);
    expect(P.kick('player').code).toBe('self');
    const r = P.kick(a.id);
    expect(r.ok).toBe(true);
    expect(P.partyOf(a.id)).toBeNull();
    expect(a.task.kind).toBe('idle');
    expect(events.find((e) => e.ev === 'partyLeft')!.a[0]).toMatchObject({ ref: a.id, how: 'kicked', partyId: p.id });
    expect(P.kick(a.id).code).toBe('notMember');
    // sent away: they do not come straight back
    expect(P.inviteAgent(a.id).code).toBe('asked');
    P.kick(b.id);
    expect(P.playerParty).toBeNull();
    expect(P.list.includes(p)).toBe(false);
  });

  it('set leader: the lead passes to a member, who then calls the shots', () => {
    const { g, P, events } = realm();
    const [a, b] = fighters(g, 2);
    P.inviteAgent(a.id);
    P.inviteAgent(b.id);
    const p = P.playerParty!;
    expect(P.setLeader('nobody').code).toBe('notMember');
    const r = P.setLeader(b.id);
    expect(r.ok).toBe(true);
    expect(p.members[0]).toBe(b.id);
    expect(events.find((e) => e.ev === 'partyLeader')!.a[0]).toMatchObject({ ref: b.id, name: b.name, partyId: p.id });
    expect(P.view()!.youLead).toBe(false);
    expect(P.view()!.members.find((m) => m.leader)!.ref).toBe(b.id);
    // the new leader rallies the group in party chat
    expect(g.chat.some((m) => m.kind === 'party' && m.from === b.name)).toBe(true);
    expect(P.kick(a.id).code).toBe('notLeader');
  });

  it('leave: the next member leads, the party carries on; a pair left behind disbands', () => {
    const { g, P, events } = realm();
    const [a, b, c] = fighters(g, 3);
    P.inviteAgent(a.id);
    P.inviteAgent(b.id);
    const p = P.playerParty!;
    const r = P.leave();
    expect(r.ok).toBe(true);
    expect(P.playerParty).toBeNull();
    expect(p.members).toEqual([a.id, b.id]);
    expect(P.list.includes(p)).toBe(true);
    expect(events.find((e) => e.ev === 'partyLeft')!.a[0]).toMatchObject({ ref: 'player', how: 'left' });
    expect(P.leave().code).toBe('notMember');
    expect(P.view()).toBeNull();
    // a pair: leaving ends it
    P.inviteAgent(c.id);
    const q = P.playerParty!;
    P.leave();
    expect(P.list.includes(q)).toBe(false);
    expect(P.partyOf(c.id)).toBeNull();
  });

  it('full party: five is the cap, for invites and for asks', () => {
    const { g, P } = realm();
    const all = fighters(g, PARTY_MAX);
    // a crowd puts some off: these are friends of the player
    for (const a of all) a.bonds = { player: 30 };
    for (const a of all.slice(0, PARTY_MAX - 1)) expect(P.inviteAgent(a.id).ok).toBe(true);
    expect(P.playerParty!.members.length).toBe(PARTY_MAX);
    expect(P.view()!.size).toBe(PARTY_MAX);
    expect(P.inviteAgent(all[PARTY_MAX - 1].id)).toMatchObject({ ok: false, code: 'full' });
    // an adventurer group of five turns an ask down, and says so
    P.leave();
    const g2 = realm();
    const five = fighters(g2.g, PARTY_MAX);
    const p = g2.P.form(five.slice(0, 4))!;
    (g2.P as any).join(p, five[4].id);
    expect(p.members.length).toBe(PARTY_MAX);
    const r = g2.P.askToJoin(p.id);
    expect(r).toMatchObject({ ok: false, code: 'full' });
    expect(whispers(g2.g, g2.g.sim.byId(p.members[0])!.name).length).toBe(1);
  });

  it('an adventurer invites the player, only when it makes sense; accepting makes a pair they lead', () => {
    const { g, P, events } = realm();
    const [a] = fighters(g, 1);
    const ask = () => {
      (P as any).inviteTimer = 0;
      P.update(0.01);
    };
    // not while the player is busy gathering, nor at a big level gap
    g.action = { type: 'gather', node: g.world.nodes[0], timer: 0 } as any;
    for (let i = 0; i < 10; i++) ask();
    expect(P.invite).toBeNull();
    g.action = null;
    a.xp.combat = xpForLevel(40);
    for (let i = 0; i < 10; i++) ask();
    expect(P.invite).toBeNull();
    a.xp.combat = xpForLevel(13);
    for (let i = 0; i < 20 && !P.invite; i++) ask();
    expect(P.invite).not.toBeNull();
    expect(P.invite!.party).toBeNull();
    expect(P.invite!.from).toBe(a.id);
    const inv = events.find((e) => e.ev === 'partyInvite')!.a;
    // (leader name, size, role, goal, from, expires)
    expect(inv[0]).toBe(a.name);
    expect(inv[1]).toBe(1);
    expect(inv[3]).toMatch(/^Teaming up to hunt in /);
    expect(inv[4]).toBe(a.id);
    expect(inv[5]).toBe(g.now + PARTY_TUNE.inviteFor);
    expect(whispers(g, a.name).length).toBe(1);
    expect(P.acceptInvite()).toBe(true);
    const p = P.playerParty!;
    expect(p.members).toEqual([a.id, 'player']);
    expect(P.view()!.youLead).toBe(false);
    // a declined invite is not repeated by the same adventurer for a while
    P.leave();
    for (let i = 0; i < 20 && !P.invite; i++) ask();
    expect(P.invite?.from).toBe(a.id);
    P.declineInvite();
    for (let i = 0; i < 20; i++) ask();
    expect(P.invite).toBeNull();
  });

  it('a member says they must go before their session ends; the Stair counts partymates as with the player', () => {
    const { g, P, events } = realm();
    const [a, b] = fighters(g, 2);
    P.inviteAgent(a.id);
    P.inviteAgent(b.id);
    // a partymate is not "busy in another group" for the Hollow Stair
    expect(inviteOdds(g, a).why).not.toBe('busy');
    a.toggleAt = g.now + PARTY_TUNE.leaveWarn - 5;
    const before = g.chat.length;
    P.update(0.1);
    expect(g.chat.slice(before).some((m) => m.kind === 'party' && m.from === a.name)).toBe(true);
    expect(P.view()!.members.find((m) => m.ref === a.id)!.leaving).toBe(true);
    a.online = false;
    P.update(0.1);
    expect(events.some((e) => e.ev === 'partyLeft' && e.a[0].ref === a.id && e.a[0].how === 'logoff')).toBe(true);
    expect(P.playerParty!.members).toEqual(['player', b.id]);
  });
});
