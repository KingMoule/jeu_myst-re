// Q11c H1: the croft's own goods and its stall's sales are the player's deeds (src/game/homestead.ts), live and while away.
// docs/design/quests3c-build.md §3. The kit is tests/questkit.ts.
import { describe, expect, it } from 'vitest';
import { COOP_COST, HIVE_CAP, HIVE_COST, STALL_COARSE_EVERY } from '../src/data/homestead';
import { xpForLevel } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import type { Game } from '../src/game/game';
import { buildCoop, claimCroft, collectEggs, croftOwner, homesteadCoarse, setupHive, sowAll, stallSale, stockStall, takeHoney } from '../src/game/homestead';
import { addMat } from '../src/game/inventory';
import { hero, standAt } from './questkit';
import { as, second } from './s33b-kit';

const COMB = 'honeycomb';
const EGG = 'croft_egg';
const CROP = 'crop_moonbarley';
const SEED_ID = 'seed_moonbarley';
const DAY = 86_400_000;

/** At their own croft with a hive, a coop and every bed sown a day ago: all of it is ripe and full. */
function farmer(): Game {
  const g = hero(30);
  let ms = g.wallClock();
  g.wallClock = () => ms;
  for (const a of g.s.agents) a.online = false;
  const c = g.world.croft!;
  standAt(g, c.bx + 4, c.by + 4);
  g.p.gold = 50_000;
  g.p.xp.cultivation = xpForLevel(30);
  claimCroft(g);
  for (const m of [...HIVE_COST.mats, ...COOP_COST.mats]) addMat(g.p.inv, m.id, m.qty);
  expect([setupHive(g), buildCoop(g)]).toEqual([true, true]);
  addMat(g.p.inv, SEED_ID, 12);
  expect(sowAll(g, SEED_ID)).toBeGreaterThan(0);
  ms += DAY;
  return g;
}
/** Every act sent from now on: `[kind, id, n, extra]`. */
function acts(g: Game): unknown[][] {
  const out: unknown[][] = [];
  g.on('act', (...x: unknown[]) => void out.push(x));
  return out;
}
/** 20 honeycombs on the stall at 10g, and every adventurer with the coin and the wish for them. */
function stocked(g: Game) {
  for (const a of g.s.agents) (a.gold = 1000), (a.beliefs[COMB] = 40);
  addMat(g.p.inv, COMB, 20);
  expect(stockStall(g, COMB, 20, 10)).toBe(20);
}
const sold = (g: Game) => g.s.homestead!.sold?.n ?? 0;

describe('whose croft it is', () => {
  it('the solo player\'s; a player who joins the game owns none, and asking does not change who acts', () => {
    const g = farmer();
    expect(croftOwner(g)).toBe(g.actor);
    const b = second(g, 'Bryn');
    as(g, b, () => {
      expect(croftOwner(g)).not.toBe(g.actor);
      expect(g.actor).toBe(b);
    });
  });
});

describe('the croft\'s goods', () => {
  // (W1.2 removes this skip)
  it.skip('the hive: takeHoney sends one `harvest honeycomb` with the combs that reached the bags, and nothing for a bare hive', () => {
    const g = farmer();
    const out = acts(g);
    expect(takeHoney(g)).toBe(HIVE_CAP);
    expect(out).toEqual([['harvest', COMB, HIVE_CAP, undefined]]);
    expect(takeHoney(g)).toBe(0);
    expect(out).toHaveLength(1);
  });
  it.todo('the coop: collectEggs sends one `harvest croft_egg` with the eggs collected; called again at once it sends nothing; with feathers alone in the straw (coop = { at: g.wallClock(), eggs: 0, feathers: 3 }) it returns 0 and sends nothing');
  it.todo('the garden: harvestBed(g, 0) sends `harvest crop_moonbarley` with what it returned; harvestGarden sends one act for each bed left, and their n add up to what it returned; an empty bed and a bed sown a moment ago send nothing');
  it.todo('away from the croft (standAt 40 tiles west) and with full bags (every slot of g.p.inv an item), none of harvestBed, takeHoney and collectEggs sends an act, and the bed, the combs and the eggs are still there');
  it.todo('a garden pepper counts for Letters for the Kiln: with q_kiln_letters running at its `harvest` step (set its run\'s `s`; Cultivation high enough to sow it), one ripe bed of crop_cinderpepper adds what was harvested to the step\'s count, or finishes it when that is the 4 it asks for');
});

describe('the gate stall', () => {
  it.todo('live: stallSale(g, a, new RNG(1), true) sends one `sell honeycomb` with the n it returned and the extra `stall`; a buyer who cannot pay (gold 0) or finds it dear (belief 1) sends nothing');
  // (W1.2 removes this skip)
  it.skip('while away: homesteadCoarse sends the same act for each sale, and their n add up to what was sold', () => {
    const g = farmer();
    stocked(g);
    const out = acts(g);
    homesteadCoarse(g, STALL_COARSE_EVERY * 3);
    expect(sold(g)).toBeGreaterThan(0);
    for (const x of out) expect([x[0], x[1], x[3]]).toEqual(['sell', COMB, 'stall']);
    expect(out.reduce((n, x) => n + (x[2] as number), 0)).toBe(sold(g));
  });
  it.todo('a swap of seed for produce is no sale: in a homesteadCoarse where a grower swaps (staged as "a grower with saved seed swaps it in stallCoarse" in tests/stallseed.test.ts) no `sell` act is sent for what the swap took');
  it.todo('the sale is its owner\'s deed whoever is acting: with b = second(g), as(g, b, () => stallSale(...)) sends the act with g.actor === the solo player (read g.actor in the act listener), and g.actor is b again afterwards');
  it.todo('the act draws nothing and changes nothing with no quest running: two farmers, one with an act listener and one without, the same live and coarse sales: g.r.state, homeRuntime(g).r.state, g.s.homestead, g.p.gold and every purse are equal');
  it.todo('catch-up: g.sim.catchUp(4 * 3600) over a stocked stall sends only `sell` acts with `stall`, adding up to what g.s.homestead.sold gained; the game does not throw and g.p.gold rose by the gold of `sold`');
});
void [RNG, stallSale, collectEggs, EGG, CROP];
