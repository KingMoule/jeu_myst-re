import { describe, expect, it } from 'vitest';
import { Game, pickDraught, POTION_CD } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { GOALS } from '../src/game/goals';
import { addMat, countMat } from '../src/game/inventory';
import { applyTonics, computeStats } from '../src/game/state';

const SEED = 4242;

describe('alchemy goals, potion slot and heartstone use', () => {
  it('keeps old goal ids and chains new ones to existing goals', () => {
    const ids = GOALS.map((g) => g.id);
    for (const old of ['chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear', 'c10', 'mire', 'rift', 'rich', 'total100']) expect(ids).toContain(old);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GOALS) if (g.requires) expect(ids).toContain(g.requires);
    for (const id of ['herbs', 'brew', 'quaff', 'disenchant', 'repair', 'colossus', 'heartbrew']) expect(ids).toContain(id);
  });

  it('old saves without the new stat counters still load and check goals', () => {
    const s = newGame('Old', SEED) as any;
    delete s.stats?.quaffs;
    const g = new Game(migrate(JSON.parse(JSON.stringify(s))), SEED);
    g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook');
    expect(() => g.checkGoals()).not.toThrow();
    expect(g.p.goalsDone).not.toContain('quaff');
  });

  it('potion slot picks the fitting draught, heals, and has a cooldown', () => {
    const g = new Game(newGame('P', SEED), SEED);
    addMat(g.p.inv, 'pot_heal_1', 2);
    addMat(g.p.inv, 'pot_heal_3', 1);
    addMat(g.p.inv, 'food_minnow', 3);
    const food = countMat(g.p.inv, 'food_minnow');
    const slot = pickDraught(g.p.inv, 50);
    expect((g.p.inv[slot] as any).id).toBe('pot_heal_1');
    expect((g.p.inv[pickDraught(g.p.inv, 9999)] as any).id).toBe('pot_heal_3');
    g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'herbs', 'brew');
    g.p.hp = 10;
    g.quickDrink();
    expect(g.p.hp).toBeGreaterThan(10);
    expect(countMat(g.p.inv, 'food_minnow')).toBe(food);
    expect(g.p.stats.quaffs).toBe(1);
    expect(g.p.goalsDone).toContain('quaff');
    expect(g.potionCdUntil - g.now).toBeCloseTo(POTION_CD);
    const before = countMat(g.p.inv, 'pot_heal_1') + countMat(g.p.inv, 'pot_heal_3');
    g.p.hp = 10;
    g.quickDrink();
    expect(countMat(g.p.inv, 'pot_heal_1') + countMat(g.p.inv, 'pot_heal_3')).toBe(before);
  });

  it('new tonics: ward and regen recipes and effects', () => {
    expect(RECIPE.brew_ward.inputs.map((i) => i.id)).toEqual(['herb_mirewort', 'herb_emberthistle']);
    expect(RECIPE.brew_heartbrew.inputs.some((i) => i.id === 'wb_heartstone')).toBe(true);
    expect(MAT.pot_ward.buff!.stat).toBe('ward');
    expect(MAT.pot_heartbrew.buff!.stat).toBe('regen');
    const g = new Game(newGame('T', SEED), SEED);
    const base = computeStats(g.p.xp, g.p.equip);
    const st = applyTonics(computeStats(g.p.xp, g.p.equip), [{ id: 'pot_ward', until: 999 }, { id: 'pot_heartbrew', until: 999 }], 0);
    expect(st.ward).toBe(12);
    expect(st.regen).toBe(base.regen + 30);
    // ward reduces damage taken
    g.p.hp = 1e6;
    g.hurtPlayer(100, 1, 'test');
    const plain = 1e6 - g.p.hp;
    g.p.tonics = [{ id: 'pot_ward', until: g.now + 300 }];
    g.recalc();
    g.p.hp = 1e6;
    g.hurtPlayer(100, 1, 'test');
    expect(1e6 - g.p.hp).toBeCloseTo(plain * 0.88, 3);
  });

  it('drinking a tonic from the bag applies ward', () => {
    const g = new Game(newGame('W', SEED), SEED);
    addMat(g.p.inv, 'pot_ward', 1);
    const slot = g.p.inv.findIndex((e) => e && e.kind === 'mat' && e.id === 'pot_ward');
    g.drink(slot);
    expect(g.stats.ward).toBe(12);
  });
});
