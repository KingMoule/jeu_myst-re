import { describe, expect, it } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import type { AgentState } from '../src/game/state';
import { PARTY_SHARE } from '../src/game/partyshare';

/** Party 2.0 rewards (N4): the gold purse, partymates' own rolls, the recap. */
const SEED = 4404;

function realm() {
  const g = new Game(newGame('Tester', SEED), SEED);
  for (const a of g.s.agents) a.online = false;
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
  g.p.xp.combat = xpForLevel(12);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  return g;
}

function party(g: Game, n: number): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    if (a.online) continue;
    a.online = true;
    a.toggleAt = g.now + 9e6;
    a.quitAt = g.now + 9e6;
    a.x = g.p.x + 1 + out.length * 0.5;
    a.y = g.p.y + 1;
    a.task = { kind: 'fight', until: g.now + 9999 };
    a.xp.combat = xpForLevel(12);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
    out.push(a);
  }
  for (const a of out) expect(g.sim.parties.inviteAgent(a.id).ok).toBe(true);
  return out;
}

function mob(g: Game): Monster {
  const m = g.monsters.find((x) => !x.dead && !x.boss && !x.elite && !x.worldBoss)!;
  m.x = g.p.x + 0.5;
  m.y = g.p.y;
  return m;
}

const realmGold = (g: Game) => g.p.gold + g.s.agents.reduce((s, a) => s + a.gold, 0);

describe('Party 2.0 rewards (N4)', () => {
  it('monster gold the player picks up gives partymates close by their cut; no gold is created', () => {
    const g = realm();
    const as = party(g, 2);
    const before = realmGold(g);
    const ledger0 = g.s.ledger.goldIn['monster gold'] ?? 0;
    const p0 = g.p.gold;
    const a0 = as.map((a) => a.gold);
    g.dropLoot(g.p.x, g.p.y, null, 100);
    g.pickUp(g.loot[g.loot.length - 1]);
    const cut = Math.floor(100 * PARTY_SHARE.goldCut);
    expect(g.p.gold - p0).toBe(100 - 2 * cut);
    as.forEach((a, i) => expect(a.gold - a0[i]).toBe(cut));
    expect(realmGold(g) - before).toBe(100);
    expect((g.s.ledger.goldIn['monster gold'] ?? 0) - ledger0).toBe(100);
    expect(g.sim.parties.playerParty!.tally!.goldOut).toBe(2 * cut);
  });

  it('a partymate far away takes no cut, and a solo player keeps it all', () => {
    const g = realm();
    const [a] = party(g, 1);
    a.x = g.p.x + PARTY_SHARE.range + 5;
    const p0 = g.p.gold;
    g.dropLoot(g.p.x, g.p.y, null, 100);
    g.pickUp(g.loot[g.loot.length - 1]);
    expect(g.p.gold - p0).toBe(100);
    g.sim.parties.leave();
    const p1 = g.p.gold;
    g.dropLoot(g.p.x, g.p.y, null, 100);
    g.pickUp(g.loot[g.loot.length - 1]);
    expect(g.p.gold - p1).toBe(100);
  });

  it("a partymate's kill close by passes the player their cut (a transfer)", () => {
    const g = realm();
    const [a] = party(g, 1);
    const m = mob(g);
    m.gold = 50;
    const before = realmGold(g);
    const p0 = g.p.gold;
    g.killMonster(m, a.id);
    const cut = Math.floor(50 * PARTY_SHARE.goldCut);
    expect(g.p.gold - p0).toBe(cut);
    const t = g.sim.parties.playerParty!.tally!;
    expect(t.goldIn).toBe(cut);
    expect(t.kills).toBe(1);
    // only the monster's own gold entered (agent kill gold, guild multiplier aside)
    expect(realmGold(g) - before).toBeCloseTo(50 * g.sim.guilds.goldMult(a.id), 5);
  });

  it("the player's kills give partymates close by gear rolls of their own; the player's drops are as solo", () => {
    const run = (partied: boolean) => {
      const g = realm();
      if (partied) party(g, 3);
      let mateLoot = 0;
      let kills = 0;
      for (let i = 0; i < 200; i++) {
        const m = mob(g);
        m.dead = false;
        g.rewardPlayerKill(m);
        kills++;
      }
      if (partied) mateLoot = g.sim.parties.playerParty!.tally!.mateLoot;
      return { mateLoot, kills, gearDrops: g.loot.filter((l) => l.entry?.kind === 'item').length };
    };
    const solo = run(false);
    const grouped = run(true);
    expect(solo.mateLoot).toBe(0);
    expect(grouped.mateLoot).toBeGreaterThan(20);
    // the player's own gear drops roll first, on the same stream: identical counts at the same seed are not
    // guaranteed after the extra rolls, but they stay in the solo ballpark
    expect(grouped.gearDrops).toBeGreaterThan(solo.gearDrops * 0.6);
  });

  it('leaving the party writes a recap, once', () => {
    const g = realm();
    const [a] = party(g, 1);
    const recaps: string[] = [];
    g.on('partyRecap', (_t: unknown, line: string) => recaps.push(line));
    g.s.time += 120;
    const m = mob(g);
    g.killMonster(m, 'player');
    g.dropLoot(g.p.x, g.p.y, null, 100);
    g.pickUp(g.loot[g.loot.length - 1]);
    expect(g.sim.parties.leave().ok).toBe(true);
    expect(recaps.length).toBe(1);
    expect(recaps[0]).toMatch(/^Party recap \(\d+ min\): 1 kill, \+\d+ combat XP, 0g shared to you, 10g shared out/);
    expect(g.chat.some((c) => c.text === recaps[0])).toBe(true);
    expect(g.sim.parties.partyOf(a.id)).toBe(null);
  });

  it('a party that disbands under the player recaps too; a blink party says nothing', () => {
    const g = realm();
    const [a] = party(g, 1);
    const recaps: string[] = [];
    g.on('partyRecap', (_t: unknown, line: string) => recaps.push(line));
    g.sim.parties.kick(a.id);
    expect(recaps.length).toBe(0);
    party(g, 1);
    g.s.time += 60;
    g.sim.parties.disband(g.sim.parties.playerParty!, true);
    expect(recaps.length).toBe(1);
  });
});
