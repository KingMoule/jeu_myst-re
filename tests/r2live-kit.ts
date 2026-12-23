// R2-live tests' shared staging: a realm with adventurers, headless. No assertions here.
import { Game } from '../src/game/game';
import { BigWorld } from '../src/game/realm/bigworld';
import { startFolk } from '../src/game/realm/folk';
import { RealmGameWorld, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmPlan } from '../src/game/realm/plan';
import { restore } from '../src/game/repair';
import type { AgentState } from '../src/game/state';

/** The one ground of a test file's `peopled(n, { shared: true })`. */
let ground: BigWorld | undefined;
/** A world on it, as nobody had ever been there: chunks are pure, and one that sleeps keeps nothing of what was done to it. */
function onGround(cfg: ReturnType<typeof harnessRealm>): RealmGameWorld {
  // (no byte budget, as on the server: under a page's every reading of the open lands makes all their chunks again, 2 s)
  ground ??= new BigWorld(new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }), cfg);
  ground.store.setAwake([]);
  return new RealmGameWorld(ground);
}

/**
 * A realm with `n` adventurers, on seed 7 (the world's chunks are made as they are asked for), its clock pinned. `shared`: on
 * the ground the file's others stood on, one realm at a time, none of which weaves or builds; `seed`: other people; `clock`:
 * the wall clock's ms (how many are online goes by its hour).
 */
export function peopled(n: number, { shared = false, seed = 7, clock = 1_800_000_000_000 } = {}): Game {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Probe', seed), seed, cfg, shared ? onGround(cfg) : buildHarnessWorld(cfg));
  g.wallClock = () => clock;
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
