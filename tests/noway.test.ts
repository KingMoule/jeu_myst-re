import { describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';

describe('a foe no way leads to', () => {
  it('is not searched for again every tick: a failed search is the dearest there is', () => {
    const g = new Game(newGame('Walker'));
    g.sim.catchUp(3600);
    const a = g.s.agents.find((x) => x.online)!;
    const m = g.monsters.find((x) => !x.dead && Math.hypot(x.x - a.x, x.y - a.y) > 12)!;
    const find = vi.spyOn(g.world, 'findPath').mockReturnValue(null);
    const sim = g.sim as unknown as { runtime(a: unknown): { path: unknown[]; target: unknown }; attack(a: unknown, rt: unknown, m: unknown, dt: number): void };
    const rt = sim.runtime(a);
    rt.path = [];
    for (let i = 0; i < 200; i++) {
      g.s.time += 0.05;
      rt.target = m;
      sim.attack(a, rt, m, 0.05);
      expect(rt.target).toBeNull();
    }
    // ten seconds: a look every two, at the foe and at the tile beside it
    expect(find.mock.calls.length).toBeGreaterThan(0);
    expect(find.mock.calls.length).toBeLessThanOrEqual(12);
    // a way opens: found at the next look
    find.mockReturnValue([[Math.floor(m.x), Math.floor(m.y)]]);
    g.s.time += 2;
    rt.target = m;
    sim.attack(a, rt, m, 0.05);
    expect(rt.path).toHaveLength(1);
    expect(rt.target).toBe(m);
  });
});
