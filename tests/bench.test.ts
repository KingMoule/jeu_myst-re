import { it } from 'vitest';

// Simulation cost report (for performance work). Run with: BENCH=1 npx vitest run tests/bench.test.ts
// Prints the cost of live play (Game.update at the real fixed step) and of the offline catch-up, per adventurer.
const on = !!(globalThis as any).process?.env?.BENCH;
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';

it.skipIf(!on)('simulation cost', () => {
  const g = new Game(newGame('Bench'));
  let t = performance.now();
  g.sim.catchUp(6 * 3600);
  const catchUpMs = performance.now() - t;
  // warm up, then a minute of live play at 30 steps a second
  for (let i = 0; i < 300; i++) g.update(1 / 30);
  t = performance.now();
  const steps = 60 * 30;
  for (let i = 0; i < steps; i++) g.update(1 / 30);
  const liveMs = performance.now() - t;
  const agents = g.s.agents.length;
  const online = g.s.agents.filter((a) => a.online).length;
  console.log(
    [
      `adventurers ${agents} (online ${online}), monsters ${g.monsters.length}`,
      `live: ${(liveMs / steps).toFixed(3)} ms/step, ${((liveMs / steps) * 30).toFixed(2)} ms per real second, ${((liveMs / steps / Math.max(1, online)) * 1000).toFixed(1)} µs/step per online adventurer`,
      `catch-up: ${catchUpMs.toFixed(0)} ms for 6 h away (${(catchUpMs / agents).toFixed(1)} ms per adventurer)`,
    ].join('\n'),
  );
});
