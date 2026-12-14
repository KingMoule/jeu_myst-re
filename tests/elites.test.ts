import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { ELITE_BASE, ELITE_MODS } from '../src/data/elites';
import { applyElite, eliteAbsorb, eliteLoot, eliteOnHit, eliteTick, rollEliteMods } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';

/** Seed for the game + sim RNGs so these runs are reproducible. */
const SEED = 1108;

function freshMonster(g: Game): Monster {
  const sp = g.world.spawners.find((s) => s.level >= 5)!;
  const m = g.spawnMonster(sp.idx);
  if (m.elite) {
    // undo a random promotion so tests start from a plain spawn
    g.monsters = g.monsters.filter((x) => x !== m);
    return freshMonster(g);
  }
  return m;
}

describe('elite monsters', () => {
  it('has six distinct modifiers', () => {
    expect(new Set(ELITE_MODS.map((m) => m.id)).size).toBe(6);
  });

  it('generates deterministic titles and 1-2 distinct modifiers from a seeded rng', () => {
    const a = rollEliteMods(new RNG(42));
    const b = rollEliteMods(new RNG(42));
    expect(a).toEqual(b);
    for (let s = 1; s < 200; s++) {
      const e = rollEliteMods(new RNG(s));
      expect(e.mods.length).toBeGreaterThanOrEqual(1);
      expect(e.mods.length).toBeLessThanOrEqual(2);
      expect(new Set(e.mods).size).toBe(e.mods.length);
      expect(e.title).toMatch(/^[A-Z][a-z-]+ the [A-Z][A-Za-z-]+$/);
    }
  });

  it('applies stat modifiers without touching shared monster data', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const m = freshMonster(g);
    const base = { hp: m.maxHp, dmg: m.dmg, armor: m.armor, xp: m.xp, speed: m.def.speed };
    const defRef = m.def;
    applyElite(m, ['hardened', 'swift'], 'Grimtusk the Unyielding');
    expect(m.maxHp).toBeGreaterThan(base.hp * ELITE_BASE.hpMul * 1.4);
    expect(m.hp).toBe(m.maxHp);
    expect(m.armor).toBeGreaterThan(base.armor);
    expect(m.dmg).toBeGreaterThan(base.dmg);
    expect(m.xp).toBeGreaterThanOrEqual(base.xp * ELITE_BASE.xpMul);
    expect(m.def.speed).toBeCloseTo(base.speed * 1.4);
    expect(defRef.speed).toBe(base.speed);
    expect(m.elite!.atkMul).toBeLessThan(1);
    expect(m.name).toBe('Grimtusk the Unyielding');
  });

  it('frenzied elites enrage below 40% HP', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const m = freshMonster(g);
    applyElite(m, ['frenzied'], 'X the Raving');
    const dmg = m.dmg;
    eliteTick(m, 0.1);
    expect(m.elite!.enraged).toBe(false);
    m.hp = m.maxHp * 0.3;
    eliteTick(m, 0.1);
    expect(m.elite!.enraged).toBe(true);
    expect(m.dmg).toBeCloseTo(dmg * 1.5);
    expect(m.elite!.atkMul).toBeLessThan(1);
  });

  it('vampiric elites heal when they hit', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const m = freshMonster(g);
    applyElite(m, ['vampiric'], 'X the Thirsting');
    m.hp = m.maxHp / 2;
    eliteOnHit(m, 100);
    expect(m.hp).toBeCloseTo(m.maxHp / 2 + 35);
  });

  it('warded shield absorbs damage and comes back', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const m = freshMonster(g);
    applyElite(m, ['warded'], 'X the Veiled');
    const sh = m.elite!.shield;
    expect(sh).toBeGreaterThan(0);
    expect(eliteAbsorb(m, sh + 10)).toBe(10);
    expect(m.elite!.shield).toBe(0);
    eliteTick(m, 20);
    expect(m.elite!.shield).toBe(sh);
  });

  it('elite kills by the player give more XP, magic+ loot and an announcement', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const m1 = freshMonster(g);
    const xpBefore = g.p.xp.combat;
    g.loot = [];
    g.killMonster(m1, 'player');
    const normalXp = g.p.xp.combat - xpBefore;
    const normalItems = g.loot.filter((l) => l.entry?.kind === 'item').length;

    const m2 = freshMonster(g);
    m2.level = m1.level;
    applyElite(m2, ['hardened'], 'Bristleback the Unyielding');
    const xp2 = g.p.xp.combat;
    g.loot = [];
    const said: string[] = [];
    g.on('chat', (c: { text: string }) => said.push(c.text));
    g.killMonster(m2, 'player');
    const items = g.loot.filter((l) => l.entry?.kind === 'item').map((l) => (l.entry as any).item);
    expect(g.p.xp.combat - xp2).toBeGreaterThan(normalXp * 3);
    expect(items.length).toBeGreaterThan(normalItems);
    expect(items.some((it) => it.rarity >= 1)).toBe(true);
    expect(said.some((t) => t.includes('Bristleback the Unyielding'))).toBe(true);
    expect(g.p.stats.eliteKills).toBe(1);
  });

  it('elite loot always starts with at least a magic item', () => {
    for (let s = 1; s < 50; s++) {
      const items = eliteLoot(new RNG(s), 20, 0);
      expect(items.length).toBe(2);
      expect(items[0].rarity).toBeGreaterThanOrEqual(1);
    }
  });

  it('spawns some elites across the world', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (let i = 0; i < 30; i++) for (const sp of g.world.spawners) if (sp.level >= 3) g.spawnMonster(sp.idx);
    const elites = g.monsters.filter((m) => m.elite);
    const eligible = g.monsters.filter((m) => m.level >= 3);
    expect(elites.length).toBeGreaterThan(0);
    expect(elites.length / eligible.length).toBeLessThan(0.1);
  });
});

describe('elite kills by simulated adventurers', () => {
  it('produce a chat line from the real kill', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.sim.agents[0];
    a.online = true;
    const m = freshMonster(g);
    applyElite(m, ['swift'], 'Gloamfang the Restless');
    const said: { from: string; text: string }[] = [];
    g.on('chat', (c: { from: string; text: string }) => said.push(c));
    g.killMonster(m, a.id);
    expect(said.some((c) => c.from === a.name && c.text.includes('Gloamfang the Restless'))).toBe(true);
  });
});
