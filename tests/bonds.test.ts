import { describe, expect, it } from 'vitest';
import { Game, type ChatMsg, type Monster } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { BOND, BOND_CAP, FRIEND, GIFT_COOLDOWN, GIFT_MIN, adjustBond, affinity, goalProgress } from '../src/game/bonds';
import { agentProfile } from '../src/game/profile';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';

const SEED = 2207;
const game = () => new Game(newGame('Tester', SEED));

function fighters(g: Game, n: number): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.hp = g.sim.stats(a).maxHp;
    a.xp.combat = xpForLevel(20);
    a.x = g.p.x + out.length * 0.5;
    a.y = g.p.y + 2;
    a.task = { kind: 'fight', until: g.now + 9999 };
    a.bonds = {};
    out.push(a);
  }
  return out;
}

describe('bonds', () => {
  it('affinity moves with real events: parties, trades, whispers, contested elites', () => {
    const g = game();
    const [a, b, c] = fighters(g, 3);
    g.sim.parties.form([a, b]);
    expect(affinity(a, b.id)).toBe(BOND.party);
    expect(affinity(b, a.id)).toBe(BOND.party);
    // a trade between two adventurers
    g.sim.onTrade('ore_copper', 5, 1, a.id, c.id);
    expect(affinity(a, c.id)).toBe(BOND.trade);
    expect(affinity(c, a.id)).toBe(BOND.trade);
    // kind and rude whispers
    g.sim.whisper(c, 'hello friend');
    expect(affinity(c, 'player')).toBe(BOND.whisperKind);
    g.sim.whisper(c, 'hello again'); // cooldown: spam doesn't buy friendship
    expect(affinity(c, 'player')).toBe(BOND.whisperKind);
    g.sim.whisper(c, 'you noob');
    expect(affinity(c, 'player')).toBe(BOND.whisperKind + BOND.whisperRude);
    // c fought an elite that a (not in c's party) killed: resentment
    const m = g.monsters.find((x) => !x.dead && !x.boss) as Monster;
    (m as any).elite = { atkMul: 1, mods: [], title: 'Test' };
    m.contrib.set(c.id, m.maxHp * 0.5);
    m.contrib.set(a.id, m.maxHp * 0.5);
    g.sim.parties.onKill(a.id, m);
    expect(affinity(c, a.id)).toBe(BOND.trade + BOND.kSteal);
  });

  it('keeps the relationship memory bounded and finite', () => {
    const g = game();
    const a = g.s.agents[0];
    a.bonds = {};
    for (let i = 0; i < 40; i++) adjustBond(a, 'x' + i, i % 2 ? i : -i);
    adjustBond(a, 'x1', NaN);
    expect(Object.keys(a.bonds).length).toBeLessThanOrEqual(BOND_CAP);
    for (const v of Object.values(a.bonds)) expect(Number.isFinite(v) && v >= -100 && v <= 100).toBe(true);
    // strongest are kept
    expect(a.bonds['x39']).toBe(39);
    for (let i = 0; i < 30; i++) adjustBond(a, 'x39', 50);
    expect(a.bonds['x39']).toBe(100);
  });

  it('friends are preferred when a party forms', () => {
    const g = game();
    for (const x of g.s.agents) x.online = false;
    const [leader, stranger, friend] = fighters(g, 3);
    leader.x = 100;
    leader.y = 100;
    stranger.x = 102;
    stranger.y = 100;
    friend.x = 108;
    friend.y = 100;
    let formed = 0;
    for (let i = 0; i < 20; i++) {
      for (const p of [...g.sim.parties.list]) g.sim.parties.disband(p);
      leader.task = { kind: 'fight', until: g.now + 999 };
      stranger.task = { kind: 'idle', until: g.now + 999 };
      friend.task = { kind: 'idle', until: g.now + 999 };
      leader.bonds = { [friend.id]: 40 };
      stranger.bonds = {};
      friend.bonds = {};
      expect(g.sim.bonds.partyBonus(leader, friend)).toBeGreaterThan(g.sim.bonds.partyBonus(leader, stranger));
      (g.sim.parties as any).tryForm();
      const p = g.sim.parties.partyOf(leader.id) ?? g.sim.parties.partyOf(friend.id);
      if (!p) continue;
      formed++;
      expect(p.members).toContain(friend.id);
    }
    expect(formed).toBeGreaterThan(0);
  });

  it('a fond adventurer sends a small gift, then waits a long cooldown', () => {
    const g = game();
    const [a] = fighters(g, 1);
    adjustBond(a, 'player', GIFT_MIN + 5);
    a.bag = { ore_copper: 10 };
    const before = JSON.stringify(g.p.inv) + JSON.stringify(g.s.market.mailbox);
    const got: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => got.push(m));
    expect(g.sim.bonds.maybeGift(a, true)).toBe(true);
    expect(a.bag.ore_copper).toBeLessThan(10);
    expect(JSON.stringify(g.p.inv) + JSON.stringify(g.s.market.mailbox)).not.toBe(before);
    expect(a.giftAt).toBe(g.now + GIFT_COOLDOWN);
    a.bag.ore_copper = 10;
    expect(g.sim.bonds.maybeGift(a, true)).toBe(false);
    g.s.time += GIFT_COOLDOWN + 1;
    expect(g.sim.bonds.maybeGift(a, true)).toBe(true);
    g.s.time += 10;
    g.sim.update(0.01);
    expect(got.some((m) => m.kind === 'whisper' && m.from === a.name)).toBe(true);
    // not fond enough: no gifts
    const [b] = fighters(g, 2).slice(1);
    b.bag = { ore_copper: 10 };
    expect(g.sim.bonds.maybeGift(b, true)).toBe(false);
  });

  it('goals track progress and complete with a deed', () => {
    const g = game();
    const [a] = fighters(g, 1);
    a.gold = 10;
    a.gear = {};
    const gl = g.sim.bonds.pickGoal(a)!;
    expect(gl.kind).toBe('gear');
    expect(gl.gold!).toBeGreaterThan(0);
    a.goal = gl;
    expect(goalProgress(a)).toBeLessThan(1);
    expect(agentProfile(g, a).goal!.text).toContain('Saving for');
    a.gold = gl.gold! + 5;
    const out0 = g.s.ledger.goldOut.commissions ?? 0;
    g.sim.bonds.tick(a);
    expect(a.goal).toBeUndefined();
    expect(a.gold).toBe(5);
    expect(Object.values(a.gear).length).toBe(1);
    expect(a.deeds!.some((d) => d.text.startsWith('Saved up and commissioned'))).toBe(true);
    expect((g.s.ledger.goldOut.commissions ?? 0) - out0).toBe(gl.gold);
    // a stockpile goal
    a.goal = { kind: 'mat', label: 'a stockpile of 5 Copper Ore', set: g.now, mat: 'ore_copper', qty: 5 };
    a.bag.ore_copper = 2;
    expect(goalProgress(a)).toBeCloseTo(0.4);
    a.bag.ore_copper = 5;
    g.sim.bonds.tick(a);
    expect(a.goal).toBeUndefined();
    expect(a.deeds!.some((d) => d.text.includes('stockpile'))).toBe(true);
  });

  it('profile shows friends, rivals and opinion of the player', () => {
    const g = game();
    const [a, b, c] = fighters(g, 3);
    adjustBond(a, b.id, 40);
    adjustBond(a, c.id, -40);
    adjustBond(a, 'player', FRIEND + 1);
    const p = agentProfile(g, a);
    expect(p.friends.map((x) => x.id)).toEqual([b.id]);
    expect(p.rivals.map((x) => x.id)).toEqual([c.id]);
    expect(p.opinion.label).toBe('Friendly');
  });

  it('bonds and goals survive a save round trip; catch-up stays finite', () => {
    const g = game();
    const [a, b] = fighters(g, 2);
    adjustBond(a, b.id, 30);
    adjustBond(a, 'player', -25);
    a.goal = { kind: 'mat', label: 'a stockpile of 40 Copper Ore', set: g.now, mat: 'ore_copper', qty: 40 };
    a.giftAt = 123;
    const bi = g.s.agents.findIndex((x) => x.id !== a.id && x.id !== b.id);
    (g.s.agents[bi] as AgentState).bonds = { bad: NaN } as never;
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    const a2 = s2.agents.find((x) => x.id === a.id)!;
    expect(a2.bonds).toEqual(a.bonds);
    expect(a2.goal).toEqual(a.goal);
    expect(a2.giftAt).toBe(123);
    expect(s2.agents[bi].bonds).toEqual({});
    const g2 = new Game(s2);
    g2.sim.catchUp(86400, { step: 600 });
    let goals = 0;
    for (const x of g2.s.agents) {
      for (const v of Object.values(x.bonds ?? {})) expect(Number.isFinite(v)).toBe(true);
      expect(Object.keys(x.bonds ?? {}).length).toBeLessThanOrEqual(BOND_CAP);
      expect(Number.isFinite(x.gold)).toBe(true);
      if (x.goal) {
        goals++;
        expect(Number.isFinite(goalProgress(x))).toBe(true);
      }
    }
    expect(goals).toBeGreaterThan(0);
    expect(g2.s.agents.some((x) => Object.keys(x.bonds ?? {}).length > 0)).toBe(true);
  });
});
