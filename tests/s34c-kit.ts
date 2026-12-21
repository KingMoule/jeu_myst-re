// S3.4c tests' shared staging (docs/design/server-s3.md "Build plan S3.4c" §6), on top of tests/s33b-kit.ts (fresh, second, as,
// put, heard, withKeeper) and tests/s34-kit.ts (purse, leave, rejoin, drift, inRealm): a wagon called now, players walking
// beside it, its raiders, a wagon a player pays for, its cargo on the book. No assertions here.
import { MATERIALS, MAT } from '../src/data/items';
import { OUTPOST_ID, SCORCH_ID } from '../src/data/outpost';
import { SOLO_REF, charOf, type Actor } from '../src/game/actor';
import {
  CV_SLOT, activeCaravan, caravanRuntime, caravanTick, cargoChoices, slotStart, slotZone, sponsorCaravan, sponsorFee, sponsorOwner, startCaravan, type Caravan,
} from '../src/game/caravans';
import type { Game, Monster } from '../src/game/game';
import { placeOrder } from '../src/game/market';
import { ensureOutpost } from '../src/game/outpost';
import { as, put } from './s33b-kit';
import { inRealm } from './s34-kit';

/** No adventurer about: no guard, and nobody trades. (Sellers of `stockPost` are offline too: their asks stay.) */
export function noAgents(g: Game) {
  for (const a of g.s.agents) (a.online = false), (a.toggleAt = Infinity);
}

/** Player `a` has found both outposts (a sponsor needs the stockade; the Reach's wagons need Scorchwell). */
export function found(...players: Actor[]) {
  for (const a of players) ensureOutpost(a.mine).found.push(OUTPOST_ID, SCORCH_ID);
}

/** The wagon cannot fall, and nothing waits for it on the road. */
export function calm(cv: Caravan): Caravan {
  cv.hp = cv.maxHp = 1e9;
  cv.sprung = cv.ambushes.length;
  cv.axle = null;
  return cv;
}

/** The realm's own wagon for zone `z` (1, 4: a far road; 2: the stockade; 3: Scorchwell once found), mustering now, calm. */
export function wagon(g: Game, z = 1): Caravan {
  const rt = caravanRuntime(g);
  let slot = Math.max(rt.done, Math.floor(g.now / CV_SLOT)) + 1;
  while (slotZone(slot) !== z) slot++;
  g.s.time = slotStart(g.s.seed, slot);
  rt.done = slot;
  return calm(inRealm(g, () => startCaravan(g, slot))!);
}

/** The caravans' tick alone, in a realm phase (nobody else moves, no monster strikes). */
export function tick(g: Game, dt = 0.25) {
  g.s.time += dt;
  inRealm(g, () => caravanTick(g, dt));
}

/** Player `a` stands `d` tiles from the wagon (default: beside it). */
export const beside = (g: Game, a: Actor, cv: Caravan, d = 0.6) => put(g, a, cv.x + d, cv.y);
/** Player `a` stands far from every road. */
export const off = (g: Game, a: Actor) => put(g, a, 1.5, 1.5);

/** Ticks until `until` holds or the trip ends, these players walking beside the wagon (the others stay where they are). */
export function roll(g: Game, cv: Caravan, near: Actor[], until: (cv: Caravan) => boolean = () => false) {
  for (let i = 0; i < 8000 && activeCaravan(g) === cv && !until(cv); i++) {
    for (const a of near) beside(g, a, cv);
    tick(g);
  }
}

/** The wagon is `n` tiles from the gate on its way home; every second on the road so far is forgotten. */
export function nearHome(cv: Caravan, n = 1) {
  Object.assign(cv, { phase: 'back', i: n - 1, x: cv.route[n][0] + 0.5, y: cv.route[n][1] + 0.5, rolled: 0, pNear: {}, pDmg: {}, raidDmg: 0 });
}
/** The wagon is one tile short of the far end of its road, on the way out. */
export function nearEnd(cv: Caravan) {
  const n = cv.route.length;
  Object.assign(cv, { phase: 'out', i: n - 1, x: cv.route[n - 2][0] + 0.5, y: cv.route[n - 2][1] + 0.5 });
}
/** The trip so far, set by hand: 1,000 s on the road, each player's part of them (0..1). */
export function walked(cv: Caravan, parts: [Actor, number][]) {
  cv.rolled = 1000;
  cv.pNear = Object.fromEntries(parts.map(([a, k]) => [a.ref, k * 1000]));
}

/** A raider on the wagon with this damage taken from each (a player's or an adventurer's ref), alive. */
export function raider(g: Game, cv: Caravan, by: Record<string, number>): Monster {
  const m = g.spawnLoose(g.world.spawners[0].def, 5, cv.x + 2, cv.y);
  for (const [ref, v] of Object.entries(by)) m.contrib.set(ref, v);
  cv.raiders.push(m);
  return m;
}

/** Cheap asks of the Greenwood's goods by the first adventurer (30 each at 0.4x worth), no muster due soon, no wait. */
export function stockPost(g: Game) {
  const rt = caravanRuntime(g);
  const slot = Math.max(rt.done, Math.floor(g.now / CV_SLOT)) + 1;
  g.s.time = slot * CV_SLOT + 2;
  rt.done = slot;
  rt.sponsorAt = -1e9;
  for (const m of MATERIALS) if (m.tier === 1 && m.baseValue > 0) placeOrder(g.s.market, g.settlement, g.now, g.s.agents[0].id, 'sell', m.id, Math.max(0.1, m.baseValue * 0.4), 30);
}

/**
 * Player `a` pays for a wagon to the stockade (`found` and `stockPost` first; they get the gold for it), calm. `price`: what
 * its cargo goes up at (default 2.5x its worth: it rests on the book until a test's own buyer comes).
 */
export function send(g: Game, a: Actor, price?: number): Caravan {
  charOf(g, a).gold += 5000;
  const cv = as(g, a, () => sponsorCaravan(g, cargoChoices(g)[0].mat));
  if (typeof cv === 'string') throw new Error(cv);
  cv.sponsor!.price = price ?? Math.round(MAT[cv.sponsor!.mat].baseValue * 25) / 10;
  return calm(cv);
}
/** What `send` took from the player's purse. */
export const sentFor = (cv: Caravan) => sponsorFee() + cv.sponsor!.cost;

/** An adventurer buys `n` units of this wagon's cargo off the book at its price (10,000 gold of new coin; units filled). */
export function buyCargo(g: Game, cv: Caravan, n: number): number {
  const { mat, price, by } = cv.sponsor!;
  const m = g.s.market;
  // (only that sponsor's crates are up while they buy, whatever else is cheaper)
  const own = (o: { owner: string }) => o.owner === sponsorOwner(by ?? SOLO_REF);
  const others = m.orders.filter((o) => !own(o));
  m.orders = m.orders.filter(own);
  const w = g.s.agents[1];
  w.gold += 1e4 - price * n;
  const got = inRealm(g, () => placeOrder(m, g.settlement, g.now, w.id, 'buy', mat, price, n, false));
  m.orders = [...others, ...m.orders];
  return got;
}
