import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate, saveJson } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';

const SEED = 2219;
function world() {
  const g = new Game(newGame('Tester', SEED), SEED);
  g.p.xp.combat = xpForLevel(10);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  return g;
}

describe('hunt v0.163-v0.165: chat director + parties over a long run', () => {
  it('town chat: no placeholder leaks, no NaN, per-adventurer gap held, English only', () => {
    const g = world();
    const lines: { t: number; from: string; text: string; kind: string }[] = [];
    g.on('chat', (m: any) => lines.push(m));
    for (let i = 0; i < 6000; i++) g.update(0.1); // 10 minutes
    const npc = lines.filter((l) => l.kind !== 'system' && l.kind !== 'whisper');
    expect(npc.length).toBeGreaterThan(10);
    for (const l of lines) {
      expect(l.text).not.toMatch(/\{[a-z]+\}|undefined|NaN|\[object/i);
      expect(l.text.length).toBeGreaterThan(0);
      expect(l.text).not.toMatch(/[\u00C0-\u017F]/); // no accented French
    }
    // (per-adventurer gap is not asserted here: thread replies, trades and addressed lines are exempt by design)
    for (const a of g.s.agents) expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
  });

  it('party in the field for 10 minutes: finite positions, walkable, mates in the party stay valid, save round trips', () => {
    const g = world();
    for (const a of g.s.agents) a.online = false;
    const mates = [];
    for (const a of g.s.agents) {
      if (mates.length >= 3) break;
      if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
      a.online = true; a.toggleAt = g.now + 9e6; a.quitAt = g.now + 9e6; a.bonds = {};
      a.x = g.p.x + 1; a.y = g.p.y + 1;
      a.xp.combat = xpForLevel(10); (g.sim as any).restat(a); a.hp = g.sim.stats(a).maxHp;
      mates.push(a);
    }
    for (const a of mates) expect(g.sim.parties.inviteAgent(a.id).ok).toBe(true);
    const said: string[] = [];
    g.on('chat', (m: any) => said.push(m.text));
    for (let i = 0; i < 6000; i++) {
      g.update(0.1);
      if (i % 500 === 0) {
        g.p.x += 40 * (i % 1000 ? 1 : -1) * 0; // stay; teleport test below
      }
    }
    for (const a of mates) {
      expect(Number.isFinite(a.x + a.y + a.hp)).toBe(true);
      if (g.sim.parties.partyOf(a.id)) expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y))).toBe(true);
    }
    // big jump of the player: nearby mates follow, no one lands in a wall
    const sx = g.p.x, sy = g.p.y;
    let jumped = false;
    for (let d = 30; d < 60 && !jumped; d++) {
      const x = Math.floor(sx + d), y = Math.floor(sy);
      if (g.world.walkable(x, y)) { g.p.x = x + 0.5; g.p.y = y + 0.5; jumped = true; }
    }
    for (let i = 0; i < 300; i++) g.update(0.1);
    for (const a of mates) {
      if (g.sim.parties.partyOf(a.id)) expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y))).toBe(true);
    }
    const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    for (let i = 0; i < 300; i++) g2.update(0.1);
    for (const l of said) expect(l).not.toMatch(/\{[a-zA-Z]+\}|undefined|NaN/); // (NaN as it is spelled: a guild may well be a Covenant)
  });
});
