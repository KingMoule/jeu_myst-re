// Q11c H1: the croft's own goods and its stall's sales are the player's deeds (src/game/homestead.ts), live and while away.
// docs/design/quests3c-build.md §3. The kit is tests/questkit.ts.
import { describe, expect, it } from 'vitest';
import { COOP_COST, GARDEN_BEDS, HIVE_CAP, HIVE_COST, STALL_COARSE_EVERY, STRUCT } from '../src/data/homestead';
import { QUEST } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import type { Game } from '../src/game/game';
import { build, buildCoop, claimCroft, collectEggs, coopView, croftOwner, harvestBed, harvestGarden, hiveView, homeRuntime, homesteadCoarse, homesteadSimTick, setupHive, sowAll, sowBed, stallSale, stockStall, takeHoney } from '../src/game/homestead';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { accept } from '../src/game/quests';
import type { AgentState } from '../src/game/state';
import { hero, standAt } from './questkit';
import { as, second } from './s33b-kit';

const COMB = 'honeycomb';
const EGG = 'croft_egg';
const CROP = 'crop_moonbarley';
const SEED_ID = 'seed_moonbarley';
const DAY = 86_400_000;

/** At their own croft with a hive, a coop and every bed sown a day ago: all of it is ripe and full. */
function farmer(seedId = SEED_ID): Game {
  const g = hero(30);
  g.r = new RNG(7); // (Game.r starts from the clock)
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
  addMat(g.p.inv, seedId, 12);
  expect(sowAll(g, seedId)).toBeGreaterThan(0);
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
/** An adventurer with saved seed, no coin and warm to the player, in town (as in tests/stallseed.test.ts). */
function grower(g: Game): AgentState {
  const a = g.s.agents.filter((x) => x.task.ref === undefined)[1];
  a.online = true;
  a.quitAt = Infinity;
  a.toggleAt = g.now + 1e9;
  a.xp.cultivation = xpForLevel(20);
  (g.sim as any).runtime(a);
  (g.sim as any).restat(a);
  a.hp = g.sim.stats(a).maxHp;
  a.task = { kind: 'idle', until: g.now + 999 };
  a.bonds = { player: 60 };
  a.gold = 0; // no coin: the seed is all they can pay with
  g.sim.rt.get(a.id)!.path = [];
  for (const m of Object.keys(a.bag)) delete a.bag[m];
  return a;
}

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
  it('the hive: takeHoney sends one `harvest honeycomb` with the combs that reached the bags, and nothing for a bare hive', () => {
    const g = farmer();
    const out = acts(g);
    expect(takeHoney(g)).toBe(HIVE_CAP);
    expect(out).toEqual([['harvest', COMB, HIVE_CAP, undefined]]);
    expect(takeHoney(g)).toBe(0);
    expect(out).toHaveLength(1);
  });
  it('the coop: collectEggs sends one `harvest croft_egg` with the eggs collected; called again at once it sends nothing; with feathers alone in the straw (coop = { at: g.wallClock(), eggs: 0, feathers: 3 }) it returns 0 and sends nothing', () => {
    const g = farmer();
    const out = acts(g);
    const n = collectEggs(g);
    expect(n).toBeGreaterThan(0);
    expect(out).toEqual([['harvest', EGG, n, undefined]]);
    expect(collectEggs(g)).toBe(0);
    expect(out).toHaveLength(1);
    g.s.homestead!.coop = { at: g.wallClock(), eggs: 0, feathers: 3 };
    expect(collectEggs(g)).toBe(0);
    expect(countMat(g.p.inv, 'hen_feather')).toBeGreaterThanOrEqual(3); // the feathers did come out of the straw
    expect(g.s.homestead!.coop!.feathers).toBeUndefined();
    expect(out).toHaveLength(1);
  });
  it('the garden: harvestBed(g, 0) sends `harvest crop_moonbarley` with what it returned; harvestGarden sends one act for each bed left, and their n add up to what it returned; an empty bed and a bed sown a moment ago send nothing', () => {
    const g = farmer();
    const out = acts(g);
    const first = harvestBed(g, 0);
    expect(first).toBeGreaterThan(0);
    expect(out).toEqual([['harvest', CROP, first, undefined]]);
    expect(harvestBed(g, 0)).toBe(0); // an empty bed
    expect(out).toHaveLength(1);
    const left = g.s.homestead!.garden!.filter(Boolean).length;
    expect(left).toBe(GARDEN_BEDS.length - 1);
    out.length = 0;
    const rest = harvestGarden(g);
    expect(out).toHaveLength(left);
    for (const x of out) expect([x[0], x[1], x[3]]).toEqual(['harvest', CROP, undefined]);
    expect(out.reduce((n, x) => n + (x[2] as number), 0)).toBe(rest);
    out.length = 0;
    addMat(g.p.inv, SEED_ID, 1);
    expect(sowBed(g, 0, SEED_ID)).toBe(true);
    expect(harvestBed(g, 0)).toBe(0); // sown a moment ago
    expect(harvestGarden(g)).toBe(0);
    expect(out).toEqual([]);
  });
  it('away from the croft (standAt 40 tiles west) and with full bags (every slot of g.p.inv an item), none of harvestBed, takeHoney and collectEggs sends an act, and the bed, the combs and the eggs are still there', () => {
    const away = (g: Game) => standAt(g, g.world.croft!.bx - 40, g.world.croft!.by + 4);
    const full = (g: Game) => {
      g.p.inv.fill(null);
      const r = new RNG(5);
      for (let i = 0; i < g.p.inv.length; i++) if (!addItem(g.p.inv, makeItem(r, 'sword', 1, 5, 0))) break;
      expect(g.p.inv.every((e) => !!e)).toBe(true);
    };
    for (const stage of [[away], [full], [away, full]]) {
      const g = farmer();
      hiveView(g); // settle what is ripe by now, to compare after
      coopView(g);
      const h = g.s.homestead!;
      const bed = { ...h.garden![0]! };
      const combs = h.hive!.combs;
      const eggs = h.coop!.eggs;
      expect([combs > 0, eggs > 0]).toEqual([true, true]);
      for (const f of stage) f(g);
      const out = acts(g);
      expect([harvestBed(g, 0), takeHoney(g), collectEggs(g)]).toEqual([0, 0, 0]);
      expect(out).toEqual([]);
      expect(h.garden![0]).toEqual(bed);
      expect(h.hive!.combs).toBe(combs);
      expect(h.coop!.eggs).toBe(eggs);
    }
  });
  it('a garden pepper counts for Letters for the Kiln: with q_kiln_letters running at its `harvest` step (set its run\'s `s`; Cultivation high enough to sow it), one ripe bed of crop_cinderpepper adds what was harvested to the step\'s count, or finishes it when that is the 4 it asks for', () => {
    const g = farmer('seed_cinderpepper');
    const def = QUEST.q_kiln_letters;
    const at = def.steps.findIndex((st) => 'act' in st.goal && st.goal.act === 'harvest' && st.goal.id === 'crop_cinderpepper');
    expect(at).toBeGreaterThanOrEqual(0);
    const need = (def.steps[at].goal as { n: number }).n;
    expect(accept(g, def.id)).toBe(true);
    const run = g.p.quests!.a[def.id];
    const seen = new Set<boolean>();
    for (let i = 0; i < GARDEN_BEDS.length; i++) {
      run.s = at;
      run.c = 0;
      const q = harvestBed(g, i);
      expect(q).toBeGreaterThan(0);
      seen.add(q >= need);
      expect([run.s, run.c]).toEqual(q >= need ? [at + 1, 0] : [at, q]);
    }
    expect(seen.size).toBe(2); // both a count short of the step and a harvest that finishes it
  });
});

describe('the gate stall', () => {
  it('live: stallSale(g, a, new RNG(1), true) sends one `sell honeycomb` with the n it returned and the extra `stall`; a buyer who cannot pay (gold 0) or finds it dear (belief 1) sends nothing', () => {
    const g = farmer();
    stocked(g);
    const a = g.s.agents[0];
    a.hp = Math.max(1, a.hp);
    const out = acts(g);
    a.gold = 0; // cannot pay
    expect(stallSale(g, a, new RNG(1), true)).toBe(0);
    a.gold = 1000;
    a.beliefs[COMB] = 1; // finds it dear
    expect(stallSale(g, a, new RNG(1), true)).toBe(0);
    expect(out).toEqual([]);
    a.beliefs[COMB] = 40;
    const n = stallSale(g, a, new RNG(1), true);
    expect(n).toBeGreaterThan(0);
    expect(out).toEqual([['sell', COMB, n, 'stall']]);
  });
  it('while away: homesteadCoarse sends the same act for each sale, and their n add up to what was sold', () => {
    const g = farmer();
    stocked(g);
    const out = acts(g);
    homesteadCoarse(g, STALL_COARSE_EVERY * 3);
    expect(sold(g)).toBeGreaterThan(0);
    for (const x of out) expect([x[0], x[1], x[3]]).toEqual(['sell', COMB, 'stall']);
    expect(out.reduce((n, x) => n + (x[2] as number), 0)).toBe(sold(g));
  });
  it('a swap of seed for produce is no sale: in a homesteadCoarse where a grower swaps (staged as "a grower with saved seed swaps it in stallCoarse" in tests/stallseed.test.ts) no `sell` act is sent for what the swap took', () => {
    const g = farmer();
    for (const m of STRUCT.storehouse.levels[0].mats) addMat(g.p.inv, m.id, m.qty);
    expect(build(g, 'storehouse')).toBe(true);
    addMat(g.p.inv, CROP, 10);
    expect(stockStall(g, CROP, 10, 2)).toBe(10);
    for (const x of g.s.agents) x.gold = 0; // nobody can buy: only swaps move the stall
    const a = grower(g);
    a.bag.seed_hearthroot = 4;
    a.beliefs.seed_hearthroot = 3;
    a.beliefs[CROP] = 8;
    const out = acts(g);
    for (let i = 0; !g.s.homestead!.swapped && i < 400; i++) homesteadCoarse(g, STALL_COARSE_EVERY);
    expect(g.s.homestead!.swapped?.n).toBeGreaterThan(0);
    expect(out.filter((x) => x[0] === 'sell')).toEqual([]);
  });
  it('the sale is its owner\'s deed whoever is acting as the crofts\' part runs (S3.5b): with b = second(g), who has no croft, as(g, b, () => stallSale(...)) sells nothing of the solo player\'s; as(g, b, () => homesteadSimTick(g)) sells from the solo player\'s stall, the act sent with g.actor === the solo player, and g.actor is b again afterwards', () => {
    const g = farmer();
    stocked(g);
    const solo = g.actor;
    const a = g.s.agents[0];
    a.hp = Math.max(1, a.hp);
    const b = second(g, 'Bryn');
    const who: unknown[] = [];
    g.on('act', (kind: string) => void (kind === 'sell' && who.push(g.actor)));
    as(g, b, () => {
      expect(stallSale(g, a, new RNG(1), true)).toBe(0);
      a.online = true;
      a.x = g.world.croft!.gx + 0.5;
      a.y = g.world.croft!.gy + 3;
      for (let i = 0; i < 40 && !who.length; i++) {
        g.withActor(solo, () => (homeRuntime(g).stallAt = 0));
        homesteadSimTick(g);
        expect(g.actor).toBe(b);
      }
    });
    expect(who).toHaveLength(1);
    expect(who[0]).toBe(solo);
  });
  it('the act draws nothing and changes nothing with no quest running: two farmers, one with an act listener and one without, the same live and coarse sales: g.r.state, homeRuntime(g).r.state, g.s.homestead, g.p.gold and every purse are equal', () => {
    const run = (listen: boolean) => {
      const g = farmer();
      stocked(g);
      const out = listen ? acts(g) : [];
      const a = g.s.agents[0];
      a.hp = Math.max(1, a.hp);
      expect(stallSale(g, a, new RNG(1), true)).toBeGreaterThan(0);
      homesteadCoarse(g, STALL_COARSE_EVERY * 3);
      return { g, out };
    };
    const x = run(true);
    const y = run(false);
    expect(x.out.length).toBeGreaterThan(1); // the live sale and the coarse ones
    expect(x.g.r.state).toBe(y.g.r.state);
    expect(homeRuntime(x.g).r.state).toBe(homeRuntime(y.g).r.state);
    expect(x.g.s.homestead).toEqual(y.g.s.homestead);
    expect(x.g.p.gold).toBe(y.g.p.gold);
    expect(x.g.s.agents.map((a) => a.gold)).toEqual(y.g.s.agents.map((a) => a.gold));
  });
  it('catch-up: g.sim.catchUp(4 * 3600) over a stocked stall sends only `sell` acts with `stall`, adding up to what g.s.homestead.sold gained; the game does not throw and g.p.gold rose by the gold of `sold`', () => {
    const g = farmer();
    stocked(g);
    const before = { n: sold(g), gold: g.s.homestead!.sold?.gold ?? 0, purse: g.p.gold };
    const out = acts(g);
    expect(() => g.sim.catchUp(4 * 3600)).not.toThrow();
    const n = sold(g) - before.n;
    expect(n).toBeGreaterThan(0);
    for (const x of out) expect([x[0], x[1], x[3]]).toEqual(['sell', COMB, 'stall']);
    expect(out.reduce((t, x) => t + (x[2] as number), 0)).toBe(n);
    expect(g.p.gold - before.purse).toBe(g.s.homestead!.sold!.gold - before.gold);
  });
});
