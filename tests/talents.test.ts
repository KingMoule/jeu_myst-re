import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import {
  ATTUNE_TREES,
  activeAttunements,
  attunePoints,
  attuneResetCost,
  pickAttunement,
  resetAttunements,
} from '../src/game/attune';
import { Game, type Monster } from '../src/game/game';
import { makeItem } from '../src/game/loot';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';

function game(level: number, weapon = 'sword') {
  const s = newGame('T', 5);
  s.player.xp.combat = xpForLevel(level);
  s.player.equip.weapon = makeItem(new RNG(3), weapon, 1, 10, 0);
  const g = new Game(s, 5);
  g.recalc();
  g.p.hp = g.stats.maxHp;
  return g;
}

function plainMonster(g: Game): Monster {
  const sp = g.world.spawners.find((s) => s.def.id === 'boar' && s.level >= 5)!;
  const m = g.spawnMonster(sp.idx);
  m.elite = undefined;
  m.x = g.p.x + 1;
  m.y = g.p.y;
  m.armor = 0;
  m.hp = m.maxHp = 1e9;
  return m;
}

describe('attunements', () => {
  it('has 3 trees of 5 tiers x 2 unique nodes', () => {
    const ids = new Set<string>();
    for (const t of Object.values(ATTUNE_TREES)) {
      expect(t.tiers.length).toBe(5);
      for (const pair of t.tiers) for (const n of pair) ids.add(n.id);
    }
    expect(ids.size).toBe(30);
  });

  it('earns a point at combat 10/20/30 (later tiers: see attune2)', () => {
    expect(attunePoints(1)).toBe(0);
    expect(attunePoints(9)).toBe(0);
    expect(attunePoints(10)).toBe(1);
    expect(attunePoints(25)).toBe(2);
    expect(attunePoints(30)).toBe(3);
    expect(attunePoints(44)).toBe(3);
  });

  it('picks one node per tier, in order, limited by points', () => {
    const g = game(20);
    expect(pickAttunement(g, 'sword', 'edge_wide')).toBe('order');
    expect(pickAttunement(g, 'sword', 'edge_deep')).toBe('ok');
    expect(pickAttunement(g, 'sword', 'edge_bulwark')).toBe('taken');
    expect(pickAttunement(g, 'sword', 'edge_thirst')).toBe('ok');
    expect(pickAttunement(g, 'sword', 'edge_tally')).toBe('locked');
    expect(pickAttunement(g, 'sword', 'nope')).toBe('bad');
    expect(g.p.attune?.sword).toEqual(['edge_deep', 'edge_thirst']);
  });

  it('changes combat numbers (Deep Cut, passive crit, damage taken)', () => {
    const g = game(30);
    g.r.range = (a: number, b: number) => (a + b) / 2; // no damage variance
    g.r.chance = () => false; // no crits
    const m = plainMonster(g);
    g.action = { type: 'attack', monster: m };
    g.useAbility(0);
    const plain = 1e9 - m.hp;
    pickAttunement(g, 'sword', 'edge_deep');
    m.hp = 1e9;
    g.cooldowns = {};
    g.useAbility(0);
    const deep = 1e9 - m.hp;
    expect(deep / plain).toBeCloseTo(3.0 / 2.2, 3);

    const b = game(30, 'bow');
    const crit0 = b.stats.crit;
    pickAttunement(b, 'bow', 'string_eye');
    expect(b.stats.crit).toBeCloseTo(crit0 + 8);

    const w = game(30);
    w.invuln = 0;
    const hp0 = (w.p.hp = 1e6);
    w.hurtPlayer(100, 1, 'x');
    const lost0 = hp0 - w.p.hp;
    pickAttunement(w, 'sword', 'edge_bulwark');
    w.p.hp = hp0;
    w.hurtPlayer(100, 1, 'x');
    expect(hp0 - w.p.hp).toBeCloseTo(lost0 * 0.88, 3);
  });

  it('kills reset Rending Blow with Refilled Quiver', () => {
    const g = game(30, 'bow');
    for (const id of ['string_pin', 'string_quick', 'string_quiver']) expect(pickAttunement(g, 'bow', id)).toBe('ok');
    const m = plainMonster(g);
    g.cooldowns.rend = g.now + 99;
    m.hp = 1;
    g.hitMonster(m, 1e6, 'player');
    expect(m.dead).toBe(true);
    expect(g.cooldowns.rend).toBe(0);
  });

  it('re-attuning costs gold and is tracked in the ledger', () => {
    const g = game(20);
    pickAttunement(g, 'sword', 'edge_deep');
    const cost = attuneResetCost(20);
    g.p.gold = cost - 1;
    expect(resetAttunements(g, 'sword')).toBe(false);
    g.p.gold = cost + 10;
    expect(resetAttunements(g, 'sword')).toBe(true);
    expect(g.p.gold).toBe(10);
    expect(g.s.ledger.goldOut.attune).toBe(cost);
    expect(g.p.attune?.sword).toEqual([]);
    expect(resetAttunements(g, 'sword')).toBe(false); // nothing to clear
  });

  it('switching weapon family uses that family’s picks', () => {
    const g = game(30);
    pickAttunement(g, 'sword', 'edge_bulwark');
    pickAttunement(g, 'staff', 'rod_well');
    expect(activeAttunements(g.p, g.stats.weapon)).toEqual(new Set(['edge_bulwark']));
    g.p.equip.weapon = makeItem(new RNG(3), 'staff', 1, 10, 0);
    g.recalc();
    expect(g.stats.weapon).toBe('staff');
    expect(activeAttunements(g.p, g.stats.weapon)).toEqual(new Set(['rod_well']));
    g.p.hp = 1;
    g.useAbility(2);
    expect(g.p.hp).toBeCloseTo(1 + g.stats.maxHp * 0.55, 0);
  });

  it('old saves without attunements load, and picks round-trip', () => {
    const s = newGame('Old', 5);
    delete (s.player as any).attune;
    const loaded = importSave(exportSave(s));
    expect(loaded.player.attune).toBeUndefined();
    const g = new Game(loaded, 5);
    expect(activeAttunements(g.p, g.stats.weapon).size).toBe(0);
    const bad = JSON.parse(JSON.stringify(s));
    bad.player.attune = 'junk';
    expect(migrate(bad).player.attune).toBeUndefined();
    const g2 = game(10);
    pickAttunement(g2, 'sword', 'edge_deep');
    expect(importSave(exportSave(g2.s)).player.attune?.sword).toEqual(['edge_deep']);
  });
});
