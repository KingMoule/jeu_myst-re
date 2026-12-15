import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { MAT_ROLL_GAP, ROLE_TUNE } from '../src/game/parties';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 3301;

function pin() {
  const rr = new RNG(SEED);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
}
afterEach(() => vi.restoreAllMocks());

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

function setup(n = 3) {
  pin();
  const g = new Game(newGame('Tester', SEED), SEED);
  const group = fighters(g, n);
  const lines: { from: string; text: string }[] = [];
  g.on('chat', (m: { from: string; text: string }) => lines.push(m));
  const p = g.sim.parties.form(group)!;
  return { g, group, p, P: g.sim.parties, lines };
}

describe('parties 3: roles', () => {
  it('every member gets a role at formation: one warden, one mender in groups of 3+, the rest strike; the leader calls them out', () => {
    const { g, p, P, lines } = setup(3);
    expect(p.roles.size).toBe(3);
    const roles = [...p.roles.values()];
    expect(roles.filter((r) => r === 'warden').length).toBe(1);
    expect(roles.filter((r) => r === 'mender').length).toBe(1);
    expect(roles.filter((r) => r === 'striker').length).toBe(1);
    // the warden is the sturdiest member
    const warden = [...p.roles].find(([, r]) => r === 'warden')![0];
    const guard = (id: string) => {
      const st = g.sim.stats(g.sim.byId(id)!);
      return st.armor + st.maxHp * 0.15 + (st.weapon === 'sword' ? 15 : 0);
    };
    for (const id of p.members) expect(guard(warden)).toBeGreaterThanOrEqual(guard(id));
    expect(lines.some((m) => m.text.includes(P.nameOf(warden)))).toBe(true);
    // numbers are modest and only apply to the right roles
    for (const id of p.members) {
      const r = p.roles.get(id);
      expect(P.dmgMul(id)).toBe(r === 'striker' ? ROLE_TUNE.strikerDmg : 1);
      expect(P.takenMul(id)).toBe(r === 'warden' ? ROLE_TUNE.wardenTaken : 1);
    }
  });

  it('pairs have a warden and a striker; roles follow the roster', () => {
    const { p, P, group } = setup(2);
    // (unless the other one really is a healer: a staff wielder mends even in a pair)
    const other = p.members.find((id) => p.roles.get(id) !== 'warden')!;
    expect([...p.roles.values()].sort()).toEqual(P.roleScores(other).mend >= 20 ? ['mender', 'warden'] : ['striker', 'warden']);
    // the party breaks up: no stale roles
    P.disband(p);
    for (const a of group) expect(P.roleOf(a.id)).toBeNull();
  });

  it('the warden draws a foe off a partymate, and the mender patches up the most hurt one', () => {
    const { g, p, P } = setup(3);
    const warden = [...p.roles].find(([, r]) => r === 'warden')![0];
    const other = p.members.find((id) => p.roles.get(id) !== 'warden')!;
    const m = g.monsters.find((x) => !x.dead && !x.boss)!;
    const w = g.sim.byId(warden)!;
    m.x = w.x + 1;
    m.y = w.y;
    let moved = false;
    for (let i = 0; i < 20 && !moved; i++) {
      m.target = other;
      p.tauntAt = 0;
      (P as any).roleEffects(p);
      moved = m.target === warden;
    }
    expect(moved).toBe(true);
    // mending
    const hurt = g.sim.byId(other)!;
    const max = g.sim.stats(hurt).maxHp;
    hurt.hp = max * 0.4;
    p.mendAt = 0;
    p.tauntAt = 1e9;
    (P as any).roleEffects(p);
    expect(hurt.hp).toBeCloseTo(max * 0.4 + Math.max(1, Math.round(max * ROLE_TUNE.mendPct)), 5);
    // a warden really takes less from the same hit
    const before = w.hp = g.sim.stats(w).maxHp;
    g.sim.hurtAgent(warden, 20, m);
    const wardenTook = before - w.hp;
    const o = g.sim.byId(other)!;
    vi.spyOn(g.sim, 'stats').mockImplementation(() => g.sim.rt.get(warden)!.stats);
    o.hp = before;
    g.sim.hurtAgent(other, 20, m);
    expect(wardenTook).toBeLessThan(before - o.hp);
  });

  it('the player gets a role on joining (with a toast), and it does nothing below ground', () => {
    const { g, p, P } = setup(2);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    const role = P.roleOf('player');
    expect(role).not.toBeNull();
    expect(toasts.some((t) => t.startsWith('Party role:'))).toBe(true);
    (g as any).delve = {};
    expect(P.dmgMul('player')).toBe(1);
    expect(P.takenMul('player')).toBe(1);
    (g as any).delve = null;
    // leaving and disbanding does not toast roles at the player
    toasts.length = 0;
    P.leave();
    expect(toasts.some((t) => t.startsWith('Party role:'))).toBe(false);
  });
});

describe('parties 3: rare material rolls', () => {
  it('only rare stacks are rolled for, at most once per gap; crafters who can use it claim', () => {
    const { g, p, P, group } = setup(3);
    const rolls: [string, string, number, { ref: string; claim: boolean }[]][] = [];
    g.on('partyMatRoll', (w: string, mat: string, q: number, r: { ref: string; claim: boolean }[]) => rolls.push([w, mat, q, r]));
    expect(P.matRoll(group[0], 'hide', 3)).toBe(group[0].id);
    expect(P.matRoll(group[0], 'cinder', 1)).toBe(group[0].id); // 45g: not worth a roll
    expect(rolls.length).toBe(0);
    group[2].xp.alchemy = Math.max(group[2].xp.alchemy, xpForLevel(40));
    expect(P.canUseMat(group[2].id, 'cinder')).toBe(true);
    const win = P.matRoll(group[0], 'cinder', 2);
    expect(p.members).toContain(win);
    expect(rolls.length).toBe(1);
    const rs = rolls[0][3];
    expect(rs.length).toBe(3);
    expect(rs.find((x) => x.ref === group[2].id)!.claim).toBe(true);
    // the gap: the next rare find stays with its finder
    expect(P.matRoll(group[1], 'frost_shard', 1)).toBe(group[1].id);
    expect(rolls.length).toBe(1);
    p.matRollAt -= MAT_ROLL_GAP + 1; // the gap has passed
    P.matRoll(group[1], 'frost_shard', 1);
    expect(rolls.length).toBe(2);
  });

  it('a kill in a party hands the rare stack to exactly one winner (no materials created or lost)', () => {
    const { g, group, P } = setup(3);
    const total = () => group.reduce((s, a) => s + (a.bag.frost_shard ?? 0), 0) + g.p.inv.reduce((s, e) => s + (e && 'id' in e && e.id === 'frost_shard' ? (e as { qty: number }).qty : 0), 0);
    const before = total();
    const spy = vi.spyOn(P, 'matRoll');
    g.sim.rewardAgentKill(group[0], 30, 10, 5, [{ id: 'frost_shard', chance: 1, min: 2, max: 2 }], 'Rime Troll');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(total()).toBe(before + 2);
    // boss spoils are already shared per contributor: the finder keeps them
    spy.mockClear();
    const own = group[1].bag.frost_shard ?? 0;
    g.sim.rewardAgentKill(group[1], 30, 10, 5, [{ id: 'frost_shard', chance: 1, min: 3, max: 3 }], 'Rift Lord', true);
    expect(spy).not.toHaveBeenCalled();
    expect(group[1].bag.frost_shard).toBe(own + 3);
  });

  it('the player rolls for rare materials when in the party, but not from below ground', () => {
    const { g, p, P, group } = setup(2);
    P.sendInvite(p);
    P.acceptInvite();
    const lines: string[] = [];
    g.on('chat', (m: { text: string }) => lines.push(m.text));
    const rolls: { ref: string }[][] = [];
    g.on('partyMatRoll', (_w: string, _m: string, _q: number, r: { ref: string }[]) => rolls.push(r));
    const win = P.matRoll(group[0], 'frost_shard', 1);
    expect(rolls[0].some((x) => x.ref === 'player')).toBe(true);
    expect(lines.some((t) => t.startsWith('Party roll for [Rime Shard]') && t.includes('You '))).toBe(true);
    if (win === 'player') {
      g.giveMat('player', 'frost_shard', 1);
    }
    p.matRollAt -= MAT_ROLL_GAP + 1; // the gap has passed
    (g as any).delve = {};
    P.matRoll(group[0], 'frost_shard', 1);
    (g as any).delve = null;
    expect(rolls[1].some((x) => x.ref === 'player')).toBe(false);
  });

  it('a party realm stays deterministic and sane with roles in play', () => {
    const run = () => {
      pin();
      const g = new Game(newGame('Tester', SEED), SEED);
      for (const a of g.s.agents) if (a.personality === 'grinder' || a.personality === 'hunter') {
        a.online = true;
        a.toggleAt = g.now + 99999;
      }
      let roleSeen = 0;
      for (let t = 0; t < 300; t += 0.1) {
        g.update(0.1);
        for (const p of g.sim.parties.list) {
          expect(p.roles.size).toBe(p.members.length);
          for (const id of p.members) expect(p.roles.has(id)).toBe(true);
          roleSeen++;
        }
      }
      for (const a of g.s.agents) expect(Number.isFinite(a.hp) && Number.isFinite(a.gold)).toBe(true);
      vi.restoreAllMocks();
      return { roleSeen, gold: g.s.agents.reduce((s, a) => s + a.gold, 0) };
    };
    const a = run();
    const b = run();
    expect(a.roleSeen).toBeGreaterThan(0);
    expect(a).toEqual(b);
  }, 60000);
});
