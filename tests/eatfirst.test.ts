// The Eat key takes food, the Drink key draughts, and each slot counts its own. Solo and on the realm's map.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import { healCount } from '../src/ui/hotbarhints';

const solo = () => new Game(newGame('Eater', 77), 77);
const realm = () => {
  const cfg = harnessRealm();
  return new Game(harnessState('Eater', 77), 7, cfg, buildHarnessWorld(cfg));
};

describe.each([['solo', solo], ['realm', realm]] as const)('Eat and Drink (%s)', (_, make) => {
  const hurt = () => {
    const g = make();
    g.update(0.1);
    g.p.inv.fill(null);
    g.p.hp = 5;
    return g;
  };
  const have = (g: Game) => [countMat(g.p.inv, 'pot_heal_1'), countMat(g.p.inv, 'food_minnow')];

  it('food goes first though the draught heals more, whatever the order in the bags', () => {
    expect(MAT.pot_heal_1.heal!).toBeGreaterThan(MAT.food_minnow.heal!);
    for (const ids of [['pot_heal_1', 'food_minnow'], ['food_minnow', 'pot_heal_1']]) {
      const g = hurt();
      for (const id of ids) addMat(g.p.inv, id, 2);
      g.quickEat();
      expect(have(g), ids.join()).toEqual([2, 1]);
      g.quickDrink();
      expect(have(g), ids.join()).toEqual([1, 1]);
    }
  });

  it('with no food left the draught is still there in a pinch, and empty bags say so', () => {
    const g = hurt();
    addMat(g.p.inv, 'pot_heal_1', 1);
    g.quickEat();
    expect(have(g)).toEqual([0, 0]);
    let said = '';
    g.on('toast', (t: string) => (said = t));
    g.quickEat();
    expect(said).toBe('You have no food.');
  });

  it('each slot counts its own', () => {
    const g = hurt();
    addMat(g.p.inv, 'pot_heal_1', 3);
    addMat(g.p.inv, 'food_minnow', 4);
    addMat(g.p.inv, 'log_pine', 9);
    expect([healCount(g.p.inv, false), healCount(g.p.inv, true)]).toEqual([4, 3]);
  });
});
