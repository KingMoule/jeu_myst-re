import { describe, expect, it } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { applyElite } from '../src/game/elites';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';
import { dist } from '../src/core/util';

/** Seed for the game + sim RNGs so these long runs are reproducible. */
const SEED = 1104;

function onlineFighters(g: Game, n: number): AgentState[] {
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

function sameLevel(as: AgentState[], lvl: number) {
  for (const a of as) a.xp.combat = xpForLevel(lvl);
}

function run(g: Game, seconds: number, dt = 0.1) {
  for (let t = 0; t < seconds; t += dt) g.update(dt);
}

function eliteNear(g: Game, x: number, y: number, level: number): Monster {
  const sp = g.world.spawners.reduce((b, s) => (Math.abs(s.level - level) < Math.abs(b.level - level) ? s : b));
  const m = g.spawnMonster(sp.idx);
  if (!m.elite) applyElite(m, ['hardened'], 'Testy the Mighty');
  return m;
}

describe('agent parties', () => {
  it('form during a sim run with 2-4 members, and stay together', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.sim.catchUp(3600);
    for (const a of g.s.agents) if (a.personality === 'grinder' || a.personality === 'hunter') {
      a.online = true;
      a.toggleAt = g.now + 99999;
    }
    let formed = 0;
    const seen = new Set<number>();
    let spreadOk = 0;
    let spreadTotal = 0;
    for (let t = 0; t < 600; t += 0.1) {
      g.update(0.1);
      for (const p of g.sim.parties.list) {
        if (!seen.has(p.id)) {
          seen.add(p.id);
          formed++;
        }
        expect(p.members.length).toBeGreaterThanOrEqual(2);
        expect(p.members.length).toBeLessThanOrEqual(4);
        const anchor = g.sim.parties.anchorOf(p)!;
        if (Math.round(t * 10) % 50 === 0 && g.now - p.formedAt > 30) {
          for (const id of p.members) {
            const a = g.sim.byId(id)!;
            spreadTotal++;
            if (dist(a.x, a.y, anchor.x, anchor.y) < 10) spreadOk++;
          }
        }
      }
    }
    expect(formed).toBeGreaterThan(0);
    expect(spreadTotal).toBeGreaterThan(0);
    expect(spreadOk / spreadTotal).toBeGreaterThan(0.75);
  }, 30000);

  it('a member logging off leaves; a party of one disbands', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [a, b] = onlineFighters(g, 2);
    const p = g.sim.parties.form([a, b])!;
    expect(p).toBeTruthy();
    expect(g.sim.parties.partyOf(a.id)).toBe(p);
    b.toggleAt = g.now; // logs off on the next update
    run(g, 0.5);
    expect(b.online).toBe(false);
    expect(g.sim.parties.partyOf(b.id)).toBeNull();
    expect(g.sim.parties.partyOf(a.id)).toBeNull();
    expect(g.sim.parties.list.includes(p)).toBe(false);
  });

  it('solo agents avoid elites above their power, a party seeks them out', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const P = g.sim.parties;
    const group = onlineFighters(g, 4);
    const lead = group[0];
    sameLevel(group, 30);
    for (const a of group) {
      a.gear = {};
      (g.sim as any).restat(a);
    }
    const elite = eliteNear(g, lead.x, lead.y, 30);
    elite.level = 30;
    // tune the elite against this group so the test does not depend on random gear:
    // alone it takes 20s to kill and kills the agent in ~12s; four of them win easily
    const Pa = g.sim.parties as any;
    elite.armor = 0;
    if (elite.elite) elite.elite.shield = 0;
    elite.maxHp = elite.hp = Pa.dps(lead, elite) * 20;
    elite.dmg *= Pa.incoming(lead, elite) > 0 ? g.sim.stats(lead).maxHp / 12 / Pa.incoming(lead, elite) : 1;
    // alone: too dangerous
    expect(P.canEngage(lead, elite, 30)).toBe(false);
    // a plain monster of the same level is fine solo
    const plain = { ...elite, elite: undefined, hp: 10, maxHp: 10 } as Monster;
    expect(P.canEngage(lead, plain, 30)).toBe(true);
    // the same four adventurers together can take it, and the party targets it
    for (const a of group) {
      a.x = elite.x + 1;
      a.y = elite.y + 1;
    }
    expect(P.canBeat(group, elite)).toBe(true);
    const p = P.form(group)!;
    expect(P.canEngage(lead, elite, 30)).toBe(true);
    expect(p.focus).toBeTruthy();
    expect(p.focus!.elite).toBeTruthy();
  });

  it('player invite: decline then accept, shared XP, leave', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [a, b] = onlineFighters(g, 2);
    const P = g.sim.parties;
    const p = P.form([a, b])!;
    let invites = 0;
    g.on('partyInvite', () => invites++);
    P.sendInvite(p);
    expect(invites).toBe(1);
    P.declineInvite();
    expect(P.invite).toBeNull();
    expect(P.playerParty).toBeNull();
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    expect(P.playerParty).toBe(p);
    expect(p.members).toContain('player');
    // members follow the player
    expect(P.anchorOf(p)!.ref).toBe('player');
    // a kill by a member near the player shares XP
    const m = g.monsters.find((x) => !x.boss)!;
    m.x = g.p.x;
    m.y = g.p.y;
    const before = g.p.xp.combat;
    g.hitMonster(m, 1e9, a.id);
    expect(g.p.xp.combat).toBeGreaterThan(before);
    P.leave();
    expect(P.playerParty).toBeNull();
    // party of 2 agents remains
    expect(P.list.includes(p)).toBe(true);
  });

  it('long sim with parties produces no NaN and keeps gold sane', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    for (const a of g.s.agents) if (a.personality !== 'gatherer') {
      a.online = true;
      a.toggleAt = g.now + 1500;
    }
    run(g, 1800, 0.2);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold)).toBe(true);
      expect(Number.isFinite(a.hp)).toBe(true);
      expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
      expect(Number.isFinite(a.xp.combat)).toBe(true);
    }
    for (const p of g.sim.parties.list) {
      expect(p.members.length).toBeGreaterThanOrEqual(2);
      expect(p.members.length).toBeLessThanOrEqual(4);
    }
    // catch-up clears parties and still works
    g.sim.catchUp(7200);
    expect(g.sim.parties.list.length).toBe(0);
  }, 30000);
});
