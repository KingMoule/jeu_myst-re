import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';

/** World bosses and rift guardians are made from the golem, an ambusher: they must not hide like one. */
describe('a great one nobody fights', () => {
  it('stands in the open, before and after a fight', () => {
    const g = new Game(newGame('Boss', 5), 5);
    const m = g.spawnBoss(g.p.x + 40, g.p.y, 20, 'Old Test', '#555555', '#ff7a3d');
    for (let i = 0; i < 20 * 30; i++) g.update(0.05);
    expect(g.monsters).toContain(m);
    expect(!!m.lurk).toBe(false);
    // hurt, then healed and home again: the moment a golem would lie low
    m.hp = m.maxHp;
    m.target = null;
    m.x = m.homeX;
    m.y = m.homeY;
    for (let i = 0; i < 20 * 5; i++) g.update(0.05);
    expect(!!m.lurk).toBe(false);
  });
});
