import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';

describe('crit sparks', () => {
  it("a player's critical hit leaves a crit effect tagged with the monster's size; a normal hit does not", () => {
    const g = new Game(newGame('Sparks'));
    const m = g.monsters.find((x) => !x.dead)!;
    m.hp = m.maxHp = 1e6;
    g.fx.length = 0;
    g.hitMonster(m, 1, 'player', false);
    expect(g.fx.some((f) => f.kind === 'crit')).toBe(false);
    g.hitMonster(m, 1, 'player', true);
    const f = g.fx.find((x) => x.kind === 'crit');
    expect(f).toBeTruthy();
    expect(Number(f!.tag)).toBe(m.size);
    expect([f!.x, f!.y]).toEqual([m.x, m.y]);
  });
});
