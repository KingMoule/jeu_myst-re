import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { AFFIXES, BASES, MAT, MATERIALS, SLOTS, type Item } from '../src/data/items';
import { RECIPES, type Recipe } from '../src/data/recipes';
import { MAX_LEVEL, SKILLS, levelForXp, xpForLevel, xpToNext, type SkillId } from '../src/data/skills';
import { PATRONS, REP_TIERS, SECRET_TIER, agentKnowsRecipe, agentRepOf, repTier } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { gatheringRecipe } from '../src/game/gatherings';
import { CONTEST_PER_LEVEL, contestPoints } from '../src/game/guilds';
import { AIM_ROWS, aimRow } from '../src/game/kilnfolk';
import { affixPool } from '../src/game/loot';
import { avgPrice, bestAsk, bestBid, cancelOrder, expireOrders, newMarket, ordersBy, placeOrder, takeOrder, type Settlement } from '../src/game/market';
import { durability, maxDurability, restore, wearItem } from '../src/game/repair';
import { newGame } from '../src/game/save';
import { seasonBrew } from '../src/game/seasons';
import { craftInputWants, inLevelBand, isMason } from '../src/game/sim';
import { totalLevel, type AgentState, type MarketState } from '../src/game/state';

// Perf 3f rewrote more of the offline catch-up's hot paths; each must behave exactly like the version it replaced
// (kept here, or rebuilt from scratch).

// (a Tannery pack for the player's bags, added later, was never the adventurers' to sew: agentKnowsRecipe)
const oldKnows = (a: AgentState, r: Recipe) => !r.outBags && (!r.patron || repTier(agentRepOf(a, r.patron)) >= SECRET_TIER);
// (and the aims' rows, made through kilnfolk.ts aimRow only, stand outside the list)
const LISTED = RECIPES.filter((r) => !AIM_ROWS.has(r));
const oldLv = (a: AgentState, s: SkillId) => levelForXp(a.xp[s]);

/** pickRecipe as it was before perf 3e/3f: every check on every known recipe, then filter-then-sort. */
function oldPickRecipe(g: Game, a: AgentState): Recipe | null {
  const sim = g.sim as unknown as { r: RNG; baitGlut(a: AgentState, r: Recipe): boolean; lossDish(r: Recipe): boolean };
  const list = LISTED.filter((r) => oldLv(a, r.skill) >= r.level && oldKnows(a, r));
  const ok = list.filter((r) => r.inputs.every((i) => (a.bag[i.id] ?? 0) >= i.qty) && !sim.baitGlut(a, r) && !sim.lossDish(r));
  if (!ok.length) return null;
  const opts = ok.sort((x, y) => y.level - x.level);
  const sb = seasonBrew(g);
  if (sb && opts.includes(sb) && sim.r.chance(0.5)) return sb;
  const gr = gatheringRecipe(g, opts);
  if (gr) return gr;
  return opts[Math.min(opts.length - 1, sim.r.int(0, 2))];
}

/** tradeAtPost's crafter shopping list as it was before perf 3f. */
function oldCraftInputWants(a: AgentState, m: MarketState, now: number, sb: Recipe | undefined, needs: Record<string, number>, maxPay: Record<string, number>, priceCap: Record<string, number>) {
  const opts = LISTED.filter((r) => oldLv(a, r.skill) >= r.level && oldKnows(a, r)).sort((x, y) => y.level - x.level);
  const bySkill = new Map<string, Recipe[]>();
  for (const r of opts) {
    if (r.inputs.some((i) => ['ruin_relic', 'honeycomb', 'beeswax', 'croft_egg', 'hen_feather'].includes(i.id))) continue; // (and Homestead 3's honey and wax, Homestead 4's eggs, Homestead 5's feathers) // Landmarks 4: finds nobody can stock for stay off the list
    const l = bySkill.get(r.skill) ?? [];
    if (l.length < 2 || r.outMat) l.push(r);
    bySkill.set(r.skill, l);
  }
  if (sb && oldLv(a, sb.skill) >= sb.level) {
    const l = bySkill.get(sb.skill) ?? [];
    if (!l.includes(sb)) l.unshift(sb);
    bySkill.set(sb.skill, l);
  }
  for (const [skill, list] of bySkill) {
    if (oldLv(a, skill as SkillId) < 5 && a.personality !== 'crafter') continue;
    if (skill === 'stonewright' && !isMason(a)) continue; // (Stonewright: the masons' own stock list)
    for (const r of list.slice(0, 4)) {
      const totalBase = r.inputs.reduce((s, i) => s + i.qty * MAT[i.id].baseValue, 0);
      const outVal = r.outMat ? avgPrice(m, r.outMat.id, now, 7200) * r.outMat.qty : totalBase * 1.8;
      for (const i of r.inputs) {
        needs[i.id] = Math.max(needs[i.id] ?? 0, i.qty * (r === sb ? 4 : r.outMat ? (MAT[i.id].tier >= 5 ? 2 : 10) : 4));
        const share = (i.qty * MAT[i.id].baseValue) / totalBase;
        maxPay[i.id] = Math.max(maxPay[i.id] ?? 0, (outVal * 0.8 * share) / i.qty);
        if (r === sb && MAT[i.id].tier >= 5) priceCap[i.id] = (outVal * 0.8 * share) / i.qty;
      }
    }
  }
}

const RECIPE_MATS = [...new Set(RECIPES.flatMap((r) => r.inputs.map((i) => i.id)))];
const CRAFT_SKILLS = [...new Set(RECIPES.map((r) => r.skill))];

/** Shuffle an adventurer's crafting levels, patron standing and bag (same dice for every copy). */
function scramble(r: RNG, a: AgentState) {
  for (const s of CRAFT_SKILLS) if (r.chance(0.5)) a.xp[s] = r.chance(0.05) ? NaN : xpForLevel(r.int(1, 90)) + r.int(0, 50);
  if (r.chance(0.3)) a.patronRep = Object.fromEntries(PATRONS.map((p) => [p.id, r.pick([0, 39, 40, 139, 140, 141, 360, NaN])]));
  const bag: Record<string, number> = {};
  for (const id of RECIPE_MATS) if (r.chance(0.35)) bag[id] = r.chance(0.05) ? NaN : r.int(0, 12);
  a.bag = bag;
}

describe('perf 3f: same results as before', () => {
  it('a repaired item saves byte for byte as before and reads at full durability', () => {
    const r = new RNG(11);
    for (let t = 0; t < 300; t++) {
      const base = r.pick(BASES);
      const it = { uid: `u${t}`, base: base.id, tier: r.int(1, 4), ilvl: r.int(1, 70), rarity: 0, affixes: [], dmg: 1, armor: 1, hp: 1, name: 'x' } as unknown as Item;
      if (r.chance(0.3)) it.crafter = 'c';
      const old = structuredClone(it);
      for (let k = 0; k < 6; k++) {
        if (r.chance(0.6)) {
          const amount = r.range(0, maxDurability(it) * 0.7);
          expect(wearItem(it, amount)).toBe(wearItem(old, amount));
        } else {
          restore(it);
          delete old.dur; // the old restore
        }
        expect(JSON.stringify(it)).toBe(JSON.stringify(old));
        expect(durability(it)).toBe(durability(old));
      }
    }
  });

  it('inLevelBand says yes only where levelForXp gives that level, so addXp keeps the right level', () => {
    const r = new RNG(12);
    const xs: number[] = [NaN, -5, 0, 1, Infinity, -Infinity];
    for (let l = 1; l <= MAX_LEVEL + 1; l++) xs.push(xpForLevel(l) - 1, xpForLevel(l), xpForLevel(l) + 0.5);
    for (let i = 0; i < 2000; i++) xs.push(r.range(-10, xpForLevel(MAX_LEVEL) * 1.2));
    const bad: [number, number][] = [];
    for (const x of xs) {
      const want = levelForXp(x);
      // addXp: the old level if still in its band, else the search
      for (let l = 1; l <= MAX_LEVEL; l++) if ((inLevelBand(x, l) ? l : levelForXp(x)) !== want) bad.push([x, l]);
    }
    expect(bad).toEqual([]);
  });

  it('contest points and secret recipes read their tables the way the old formulas did', () => {
    const r = new RNG(13);
    const levels = [NaN, -3, 0, 0.5, 1, 1.5, 2, MAX_LEVEL - 1, MAX_LEVEL, MAX_LEVEL + 1, 500, Infinity];
    for (let i = 0; i < 300; i++) levels.push(r.int(-5, MAX_LEVEL + 5), r.range(0, 130));
    for (const l of levels) {
      const amount = r.range(0, 5000);
      expect(contestPoints(amount, l)).toBe((amount * CONTEST_PER_LEVEL) / Math.max(1, xpToNext(Math.max(1, l))));
    }
    const patronRecipes = RECIPES.filter((x) => x.patron);
    expect(patronRecipes.length).toBeGreaterThan(0);
    const points = [NaN, -1, 0, Infinity, ...REP_TIERS.flatMap((t) => [t.at - 0.01, t.at, t.at + 0.01])];
    for (let i = 0; i < 200; i++) points.push(r.range(-50, 800));
    for (const p of points)
      for (const rc of patronRecipes) {
        const a = { patronRep: { [rc.patron!]: p } } as unknown as AgentState;
        expect(agentKnowsRecipe(a, rc)).toBe(oldKnows(a, rc));
      }
  });

  it('totalLevel (cached per xp record) equals the sum of levels as xp moves both ways', () => {
    const r = new RNG(14);
    const xp = Object.fromEntries(SKILLS.map((s) => [s.id, 0])) as Record<SkillId, number>;
    // (Kilncraft counts once it has some xp)
    const sum = () => SKILLS.reduce((s, k) => s + (k.id === 'kilncraft' && !(xp.kilncraft > 0) ? 0 : levelForXp(xp[k.id])), 0);
    for (let i = 0; i < 5000; i++) {
      const s = r.pick(SKILLS).id;
      const roll = r.next();
      if (roll < 0.5) xp[s] += r.range(0, 4000);
      else if (roll < 0.7) xp[s] = xpForLevel(r.int(1, MAX_LEVEL + 1)) - r.int(0, 1);
      else if (roll < 0.8) xp[s] -= r.range(0, 5000);
      else if (roll < 0.85) xp[s] = r.pick([NaN, Infinity, -Infinity, undefined, null, '12' as unknown]) as number;
      else if (roll < 0.9) xp[s] = 0;
      expect(totalLevel(xp)).toBe(sum());
    }
  });

  it('affix pools per slot are the old filter, in AFFIXES order', () => {
    for (const s of SLOTS) {
      expect(affixPool(s)).toEqual(AFFIXES.filter((a) => !a.slots || a.slots.includes(s)));
      expect(affixPool(s)).toBe(affixPool(s));
    }
  });

  it('the order book index kept through trades, takes and expiries equals a fresh one (two markets in turn)', () => {
    const r = new RNG(15);
    const mats = ['ore_copper', 'log_pine', 'fish_minnow', 'herb_sage'].filter((id) => MAT[id]);
    expect(mats.length).toBeGreaterThan(1);
    const owners = ['player', 'a1', 'a2', 'a3', 'a4'];
    const markets = [newMarket(), newMarket()];
    let now = 1000;
    let busy: MarketState | undefined;
    const S: Settlement = {
      // a refund that trades again (the expiry must then let the index rebuild)
      credit: () => {
        if (busy && r.chance(0.05)) placeOrder(busy, S, now, r.pick(owners), 'buy', r.pick(mats), r.int(1, 30), 1);
      },
      giveMat: () => {},
      giveItem: () => {},
    };
    const check = (m: MarketState) => {
      const ref = structuredClone(m); // a new object: its index is built from scratch
      for (const mat of mats) {
        expect(bestBid(m, mat)?.id).toBe(bestBid(ref, mat)?.id);
        expect(bestAsk(m, mat)?.id).toBe(bestAsk(ref, mat)?.id);
        const skip = r.pick(owners);
        expect(bestBid(m, mat, skip)?.id).toBe(bestBid(ref, mat, skip)?.id);
        expect(bestAsk(m, mat, skip)?.id).toBe(bestAsk(ref, mat, skip)?.id);
      }
      for (const o of owners) expect(ordersBy(m, o).map((x) => x.id)).toEqual(ordersBy(ref, o).map((x) => x.id));
    };
    for (let i = 0; i < 3000; i++) {
      const m = r.chance(0.8) ? markets[0] : markets[1];
      now += r.int(0, 120);
      const roll = r.next();
      if (roll < 0.55) placeOrder(m, S, now, r.pick(owners), r.chance(0.5) ? 'buy' : 'sell', r.pick(mats), r.int(1, 30), r.int(1, 6));
      else if (roll < 0.65 && m.orders.length) takeOrder(m, r.pick(m.orders));
      else if (roll < 0.72 && m.orders.length) cancelOrder(m, S, r.pick(m.orders).id);
      else if (roll < 0.95) {
        busy = r.chance(0.3) ? m : undefined;
        expireOrders(m, S, now);
        busy = undefined;
      } else if (roll < 0.97) m.orders = m.orders.filter(() => r.chance(0.9)); // replaced from outside (a load)
      // ask now and then, so the index is often fresh when the book changes
      if (r.chance(0.5)) check(m);
    }
    check(markets[0]);
    check(markets[1]);
  });

  it('pickRecipe picks what the full scan did, with the same dice', () => {
    const save = JSON.stringify(newGame('Pick3f'));
    // (the same seed: the same adventurers, rolled when the realm is first built)
    const gNew = new Game(JSON.parse(save), 7);
    const gOld = new Game(JSON.parse(save), 7);
    expect(JSON.stringify(gOld.s.agents)).toBe(JSON.stringify(gNew.s.agents));
    const r = new RNG(16);
    const pick = (gNew.sim as unknown as { pickRecipe(a: AgentState): Recipe | null }).pickRecipe.bind(gNew.sim);
    let picked = 0;
    for (let t = 0; t < 2500; t++) {
      const i = r.int(0, gNew.s.agents.length - 1);
      const a = gNew.s.agents[i];
      const b = gOld.s.agents[i];
      const seed = r.int(0, 1e9);
      scramble(new RNG(seed), a);
      scramble(new RNG(seed), b);
      const state = r.int(0, 2 ** 31);
      gNew.sim.r.state = state;
      gOld.sim.r.state = state;
      const got = pick(a);
      const want = aimRow(b, oldPickRecipe(gOld, b)); // (an aim's row in its place when that pays better)
      expect(got?.id).toBe(want?.id);
      expect(gNew.sim.r.state).toBe(gOld.sim.r.state);
      if (got) picked++;
    }
    expect(picked).toBeGreaterThan(500);
  });

  it("a crafter's shopping list for their recipes is the old one, key order included", () => {
    const g = new Game(newGame('Stock3f'));
    const m = g.s.market;
    const r = new RNG(17);
    const brews = RECIPES.filter((x) => x.skill === 'alchemy' && x.outMat).slice(0, 3);
    for (let t = 0; t < 600; t++) {
      const a = r.pick(g.s.agents);
      scramble(r, a);
      a.personality = r.pick(['crafter', 'merchant', 'hunter'] as const);
      const sb = r.chance(0.3) ? undefined : r.chance(0.6) ? seasonBrew(g) : r.pick(brews);
      const got = [{}, {}, {}] as Record<string, number>[];
      const want = [{}, {}, {}] as Record<string, number>[];
      if (r.chance(0.3)) {
        const id = r.pick(MATERIALS).id; // something already wanted
        got[0][id] = want[0][id] = 3;
      }
      craftInputWants(a, m, g.now, sb, got[0], got[1], got[2]);
      oldCraftInputWants(a, m, g.now, sb, want[0], want[1], want[2]);
      expect(got.map((x) => Object.entries(x))).toEqual(want.map((x) => Object.entries(x)));
    }
  });
});
