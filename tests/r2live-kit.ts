// R2-live tests' shared staging: a realm with adventurers, headless. No assertions here.
import { Game } from '../src/game/game';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { restore } from '../src/game/repair';
import type { AgentState } from '../src/game/state';

/** A realm with `n` adventurers, on seed 7 (the world's chunks are made as they are asked for), its clock pinned. */
export function peopled(n: number): Game {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
  g.wallClock = () => 1_800_000_000_000;
  startFolk(g, n);
  return g;
}

/**
 * Sound gear and nothing to give: on an errand in town they go straight to its counter (worn gear goes by the Forge first,
 * one with goods or a full purse may take a gift to its counter: townacts.test.ts). What they carry at the start is chance.
 */
export function plain(a: AgentState): void {
  for (const it of Object.values(a.gear)) if (it) restore(it);
  a.bag = {};
  a.gold = 100;
}
