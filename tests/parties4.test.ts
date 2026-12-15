import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { COMP_TUNE, ROLE_TUNE } from '../src/game/parties';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 4404;

function pin() {
  const rr = new RNG(SEED);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
}
afterEach(() => vi.restoreAllMocks());

/** n plain fighters (swords, no brewing) standing near the player. */
function fighters(g: Game, n: number): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.x = g.p.x + out.length * 0.5;
    a.y = g.p.y + 2;
    a.hp = 99999;
    a.task = { kind: 'fight', until: g.now + 9999 };
    a.xp.combat = xpForLevel(12);
    a.xp.alchemy = 0;
    a.xp.herbalism = 0;
    delete a.gear.weapon;
    (g.sim as any).restat(a);
    out.push(a);
  }
  return out;
}

function setup(n: number, extra = 0) {
  pin();
  const g = new Game(newGame('Tester', SEED), SEED);
  // keep everyone else out of the way of recruiting
  for (const a of g.s.agents) a.online = false;
  const all = fighters(g, n + extra);
  for (const a of all) a.hp = g.sim.stats(a).maxHp;
  const lines: { from: string; text: string; kind: string }[] = [];
  g.on('chat', (m: { from: string; text: string; kind: string }) => lines.push(m));
  const p = g.sim.parties.form(all.slice(0, n))!;
  return { g, p, P: g.sim.parties, lines, free: all.slice(n) };
}

describe('parties 4: role-aware groups', () => {
  it('a group without a real healer knows it lacks a Mender; a brewer fixes that and balances it', () => {
    const { g, p, P } = setup(3);
    expect(p.need).toBe('mender');
    expect(p.balanced).toBe(false);
    const m = p.members.find((id) => p.roles.get(id) !== 'warden')!;
    g.sim.byId(m)!.xp.alchemy = xpForLevel(30);
    P.assignRoles(p);
    expect(p.need).toBeNull();
    expect(p.roles.get(m)).toBe('mender');
    expect(p.balanced).toBe(true);
  });

  it('recruiting prefers the candidate who fills the gap and says so', () => {
    const { g, p, P, lines, free } = setup(3, 2);
    // the nearer one is a plain fighter, the farther one brews
    free[0].x = g.sim.byId(p.members[0])!.x + 1;
    free[1].x = g.sim.byId(p.members[0])!.x + 8;
    free[1].xp.alchemy = xpForLevel(30);
    // ...and has no armour to speak of (the group's warden stays the warden)
    free[1].gear = {};
    (g.sim as any).restat(free[1]);
    const filled: string[] = [];
    g.on('partyFilled', (_id: number, who: string, role: string) => filled.push(`${who}:${role}`));
    (P as any).recruit(p);
    expect(p.members).toContain(free[1].id);
    expect(p.members).not.toContain(free[0].id);
    expect(p.roles.get(free[1].id)).toBe('mender');
    expect(filled).toEqual([`${free[1].id}:mender`]);
    expect(p.balanced).toBe(true);
    expect(lines.some((l) => l.kind === 'party' && l.text.includes('Mender') && l.text.includes(free[1].name))).toBe(true);
  });

  it('with no healer around the leader calls for one in world chat (throttled) and keeps the last spot', () => {
    const { g, p, P, lines, free } = setup(3, 1);
    const lfm: string[] = [];
    g.on('partyLfm', (_id: number, role: string) => lfm.push(role));
    (P as any).recruit(p);
    expect(lfm).toEqual(['mender']);
    const call = lines.filter((l) => l.kind === 'world' && l.text.includes('Mender'));
    expect(call.length).toBe(1);
    expect(call[0].from).toBe(P.nameOf(p.members[0]));
    // the fourth spot stays open for a Mender
    expect(p.members).not.toContain(free[0].id);
    expect(p.members.length).toBe(3);
    (P as any).recruit(p);
    expect(lfm.length).toBe(1);
    g.s.time = p.seekAt + 1;
    (P as any).recruit(p);
    expect(lfm.length).toBe(2);
  });

  it('a pair short a Mender still picks up a plain fighter', () => {
    const { p, P, free } = setup(2, 1);
    expect(p.need).toBe('mender');
    (P as any).recruit(p);
    expect(p.members).toContain(free[0].id);
  });

  it('the player who fits the gap is invited for that role', () => {
    const { g, p, P, lines } = setup(3);
    g.p.xp.alchemy = xpForLevel(30);
    const seen: (string | null)[] = [];
    g.on('partyInvite', (_l: string, _n: number, role: string | null) => seen.push(role));
    P.sendInvite(p);
    expect(P.invite?.role).toBe('mender');
    expect(seen).toEqual(['mender']);
    expect(lines.some((l) => l.kind === 'party' && l.text.includes('Mender'))).toBe(true);
    expect(P.acceptInvite()).toBe(true);
    expect(P.roleOf('player')).toBe('mender');
    expect(p.need).toBeNull();
    expect(p.balanced).toBe(true);
  });

  it('a player who does not fit gets a plain invite', () => {
    const { g, p, P } = setup(3);
    g.p.xp.alchemy = 0;
    g.p.xp.herbalism = 0;
    P.sendInvite(p);
    expect(P.invite?.role ?? null).toBeNull();
  });

  it('a balanced group hits its hunted elite a little harder, and cheers the kill', () => {
    const { g, p, P } = setup(3);
    g.sim.byId(p.members.find((id) => p.roles.get(id) !== 'warden')!)!.xp.alchemy = xpForLevel(30);
    P.assignRoles(p);
    expect(p.balanced).toBe(true);
    const striker = [...p.roles].find(([, r]) => r === 'striker')![0];
    const [focus, other] = g.monsters.filter((m) => !m.dead && !m.boss);
    p.focus = focus;
    expect(P.dmgMul(striker, focus)).toBeCloseTo(ROLE_TUNE.strikerDmg * COMP_TUNE.balancedFocusDmg, 9);
    expect(P.dmgMul(striker, other)).toBe(ROLE_TUNE.strikerDmg);
    expect(P.dmgMul(striker)).toBe(ROLE_TUNE.strikerDmg);
    // an unbalanced group gets nothing extra
    p.balanced = false;
    expect(P.dmgMul(striker, focus)).toBe(ROLE_TUNE.strikerDmg);
    p.balanced = true;
    const kills: string[] = [];
    g.on('partyBalancedKill', (_id: number, name: string) => kills.push(name));
    P.onKill(p.members[0], focus);
    expect(kills).toEqual([focus.name]);
    expect(p.focus).toBeNull();
  });

  it('roles and needs are runtime only: a full sim run stays healthy', () => {
    const { g } = setup(3, 2);
    for (const a of g.s.agents) a.online = true;
    for (let i = 0; i < 600; i++) g.update(0.5);
    for (const p of g.sim.parties.list) {
      expect(p.roles.size).toBe(p.members.length);
      if (p.balanced) expect(p.need).toBeNull();
    }
    expect(JSON.stringify(g.s)).not.toContain('"balanced"');
  });
});
