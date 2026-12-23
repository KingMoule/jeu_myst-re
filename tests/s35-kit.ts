// S3.5a tests' shared staging (docs/design/server-s3.md "Build plan S3.5" §3), on top of tests/s33b-kit.ts (fresh, second, as,
// heard, withKeeper) and tests/s34-kit.ts (purse, leave, rejoin, drift, inRealm): blocks laid at the Yard, an adventurer who
// likes or loathes given players, the clock of a festival. No assertions here.
import { MAT } from '../src/data/items';
import { WORK, WORKS, workTotal } from '../src/data/works';
import { charOf, type Actor } from '../src/game/actor';
import { adjustBond, affinity } from '../src/game/bonds';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { FEST_LEN, SEASON_LEN, ensureSeason, festivalCoarse, festivalGoods, offerValue, playerOffer, seasonCoarse, seasonDef, seasonIndex, seasonTick } from '../src/game/seasons';
import type { AgentState } from '../src/game/state';
import { deliverBlocks, ensureWorks } from '../src/game/works';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { inRealm } from './s34-kit';

export const WAY = 'wk_brindle_way';

/** ML4: every other work that takes the Way's stone has all its blocks, so an adventurer's fieldstone goes to the Way. */
export function onlyTheWay(g: Game): Game {
  for (const w of WORKS) if (w.id !== WAY && w.block === WORK[WAY].block) ensureWorks(g.s).laid[w.id] = workTotal(w);
  return g;
}

/** Player `a` carries `n` of a work's blocks to the Yard and lays them. The number laid. */
export function lays(g: Game, a: Actor, n: number, id = WAY): number {
  const yard = g.world.station('yard');
  const c = charOf(g, a);
  c.x = yard.x + 0.5;
  c.y = yard.y + 0.5;
  c.inv = c.inv.map(() => null);
  addMat(c.inv, WORK[id].block, n);
  return g.withActor(a, () => deliverBlocks(g, id, n));
}

/** Adventurer `i`, online for good, with this purse and exactly this opinion of each of these players (by ref). */
export function feels(g: Game, i: number, gold: number, bonds: Record<string, number>): AgentState {
  const w = g.s.agents[i];
  Object.assign(w, { online: true, hp: Math.max(1, w.hp), toggleAt: g.now + 9e7, quitAt: g.now + 9e8, gold, duelAt: undefined, debt: undefined });
  for (const [ref, v] of Object.entries(bonds)) {
    adjustBond(w, ref, -affinity(w, ref));
    adjustBond(w, ref, v);
  }
  return w;
}

/** `seconds` of the two upkeeps alone (contests and loans, every five seconds), in realm phases. */
export function upkeep(g: Game, seconds: number) {
  for (let t = 0; t < seconds; t += 5) {
    g.s.time += 5;
    inRealm(g, () => g.sim.ties.update());
  }
}

/** Turns the clock to the next season (the realm has seen this one, so the turn is announced): its festival opens. Its definition. */
export function openFest(g: Game) {
  ensureSeason(g.s);
  const idx = seasonIndex(g.now) + 1;
  g.s.time = idx * SEASON_LEN + 1;
  inRealm(g, () => seasonTick(g));
  return seasonDef(idx);
}

/** Player `a` offers goods worth at least `pts` at the board in town. The points they were given for it. */
export function offers(g: Game, a: Actor, pts: number): number {
  const mat = festivalGoods(seasonDef(g.s.season!.idx))[0];
  const c = charOf(g, a);
  c.x = TOWN_X + 0.5;
  c.y = TOWN_Y + 0.5;
  c.inv = c.inv.map(() => null);
  addMat(c.inv, mat, Math.ceil(pts / offerValue(mat)));
  return g.withActor(a, () => playerOffer(g, mat)).pts;
}

/** The festival's hours are over: it closes, live or (`quiet`) in a catch-up step. */
export function closeFest(g: Game, quiet = false) {
  g.s.time = g.s.season!.fest!.idx * SEASON_LEN + FEST_LEN + 1;
  inRealm(g, () => (quiet ? (seasonCoarse(g), festivalCoarse(g)) : seasonTick(g)));
}

export const nameOf = (mat: string) => MAT[mat].name;
