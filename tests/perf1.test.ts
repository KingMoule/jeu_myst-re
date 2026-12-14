import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { RNG } from '../src/core/rng';

/**
 * Perf 1: a headless frame-cost benchmark. Budgets are generous (several times what a dev machine measures) so the
 * test only fails on a real regression, never on a slow CI runner. Measurements are printed for the devlog.
 */
const SEED = 4242;

beforeEach(() => {
  const rr = new RNG(77);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

describe('perf1 benchmark', () => {
  it('ticks the live realm within budget', () => {
    const g = new Game(newGame('Bench', SEED), SEED);
    // warm-up: let agents log in and spread out
    for (let i = 0; i < 2000; i++) g.update(0.05);
    const N = 4000;
    let worst = 0;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      const a = performance.now();
      g.update(0.05);
      const d = performance.now() - a;
      if (d > worst) worst = d;
    }
    const avg = (performance.now() - t0) / N;
    const online = g.s.agents.filter((a) => a.online).length;
    console.log(`[perf1] tick avg ${avg.toFixed(3)} ms, worst ${worst.toFixed(1)} ms (${online} online, ${g.monsters.length} monsters)`);
    expect(avg).toBeLessThan(8); // a 60 fps frame runs ~1 tick at 20 Hz; 8 ms would already be a visible hitch
  });

  it('catches up 12 offline hours within budget', () => {
    const g = new Game(newGame('Bench', SEED), SEED);
    const t0 = performance.now();
    const { steps } = g.sim.catchUp(12 * 3600);
    const ms = performance.now() - t0;
    console.log(`[perf1] catchUp 12h: ${ms.toFixed(0)} ms over ${steps} steps (${(ms / Math.max(1, steps)).toFixed(3)} ms/step)`);
    expect(ms).toBeLessThan(20000);
  });
});
