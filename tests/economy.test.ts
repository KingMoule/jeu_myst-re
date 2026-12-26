import { rest } from './rest';
import { guildBankTotal } from '../src/game/guilds';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { MATERIALS } from '../src/data/items';
import { MORE_IDS } from '../src/data/aims';
import { KILN_IDS } from '../src/data/kiln';
import { BOOK_IDS, ITEM } from '../src/data/itembook';
import { shutHere } from '../src/game/bookfolk';
import { avgPrice } from '../src/game/market';

/** Gold that exists in the realm: agents, the player, buy-order escrow and the mailbox. */
function goldSupply(g: Game) {
  const m = g.s.market;
  const escrow = m.orders.filter((o) => o.side === 'buy').reduce((s, o) => s + o.price * o.qty, 0);
  return g.s.agents.reduce((s, a) => s + a.gold, 0) + g.p.gold + escrow + m.mailbox.gold + guildBankTotal(g.s)
    + Object.values(g.s.outpost?.ports ?? {}).reduce((s, p) => s + (p.purse ?? 0), 0);
}
const sum = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);

// Materials that legitimately never trade during offline catch-up (rifts now also happen coarsely offline).
// seeds are bought from General Goods and planted by the player; adventurers tend the commons rows without them;
// the old-realm ruins' relic (ruins.ts) and its draught are found and brewed live only
// (and Kilncraft's clay and ware: only players dig and fire yet, adventurers buy what they list; tests/kilnmarket.test.ts.
// So too what only a sinker or a crock brings about, but the bream dish, which some realms bake without one.)
const WARE_BORN = [...KILN_IDS, ...MORE_IDS.filter((id) => id !== 'food_breamcrock')];
// (the item book's goods of the open realm do not exist here, and its ware is the player's to fire)
const NOT_HERE = shutHere(false);
const LIVE_ONLY = new Set<string>(MATERIALS.filter((m) => NOT_HERE.has(m.id) || !!ITEM[m.id]?.fired || m.id.startsWith('seed_') || m.id === 'ruin_relic' || m.id === 'pot_graven' || ['honeycomb', 'beeswax', 'food_honeycake', 'croft_egg', 'food_hearthbake', 'hen_feather', 'pot_featherlight'].includes(m.id) || KILN_IDS.includes(m.id) || MORE_IDS.includes(m.id)).map((m) => m.id));
// (and the slate block: a Stonewright 15+ mason dresses it, and the one binding hones from it is often the same hand)
// (and the iron rose: some sixty a day in a young realm, but after a month those who still dig iron are few and use their own)
const SLOW_LEATHER = new Set(['leather_smoke', 'leather_rime', 'blk_slate', 'fd_ironrose']);
// Miretan is mostly used by the hand that cures it: 3 to 48 trades in 30 days over seven of eight realms (v0.223.0 and
// v0.224.0, four seeds each), none in the eighth
// the rift ember: 1 to 141 on the books of fourteen realms before Kilncraft, 0 to 67 since (none in one): luck.
// the stitcher's roll: NOT luck, it trades a third as much since the gathering aims (mean 38 -> 14, none in two of fourteen)
// gourd ice: 0 to 21 trades in 30 days over twelve realms before the wishes for shut goods went, 1 to 12 since (67 and 64 in
// all): luck, one realm in twelve had none before.
const THIN = new Set(['leather_miretan', 'kit_mend_2', 'rift_ember', 'food_gourdice']);

describe('economy balance', () => {
  it('stays bounded and consistent over ~30 simulated days', async () => {
    // Seed the game + sim RNGs so this long run is reproducible (CI flaked on rare top-tier goods that happened not
    // to trade in an unlucky realm). Override with ECON_SEED=<n> to explore other realms.
    const seed = Number((globalThis as any).process?.env?.ECON_SEED ?? 1_765_000_000);
    const g = new Game(newGame('Economist', seed), seed);
    const supply: number[] = [goldSupply(g)];
    let tax0 = g.s.market.taxCollected;
    let ledger0 = sum(g.s.ledger.goldIn) - sum(g.s.ledger.goldOut);
    // 30 days in 3-day chunks, coarse 30-minute steps to keep the test fast
    for (let d = 0; d < 30; d += 3) {
      await rest();
      const before = goldSupply(g);
      g.sim.catchUp(3 * 86400, { maxSeconds: 3 * 86400, step: 1800 });
      const after = goldSupply(g);
      supply.push(after);
      // ledger consistency: every gold change is accounted for (faucets - sinks - market tax)
      const tax = g.s.market.taxCollected - tax0;
      const ledger = sum(g.s.ledger.goldIn) - sum(g.s.ledger.goldOut);
      expect(after - before).toBeCloseTo(ledger - ledger0 - tax, -1);
      tax0 = g.s.market.taxCollected;
      ledger0 = ledger;
      // prices stay positive and finite
      for (const mt of MATERIALS) {
        const p = avgPrice(g.s.market, mt.id, g.now, 86400 * 3);
        expect(Number.isFinite(p) && p > 0, `${mt.id} price ${p}`).toBe(true);
      }
      for (const a of g.s.agents) expect(Number.isFinite(a.gold) && a.gold >= -1e-6).toBe(true);
    }
    // the money supply levels off: the last 15 days grow less than 2x, and wealth per adventurer stays sane
    const mid = supply[5];
    const end = supply[supply.length - 1];
    expect(end).toBeLessThan(mid * 2);
    expect(end / g.s.agents.length).toBeLessThan(500_000);
    // prices don't collapse to the floor or explode for most goods
    for (const mt of MATERIALS) {
      if (LIVE_ONLY.has(mt.id)) continue;
      const p = avgPrice(g.s.market, mt.id, g.now, 86400 * 3);
      expect(p, mt.id).toBeLessThanOrEqual(mt.baseValue * 4);
    }
    // (nothing hides behind the exemption of clay and ware: with no player at the kiln not a piece of them exists)
    expect(WARE_BORN.filter((id) => (g.s.market.history[id]?.length ?? 0) > 0)).toEqual([]);
    // every material changes hands at least once
    // (except the two top leathers: they only trade once a realm happens to raise a Leatherwork 30+ / 45+ adventurer
    // besides the one curing them; v0.134 traded neither in the same 30 days at ECON_SEED=1, and Smokecured only twice
    // at this seed, so any change to the sim's streams could tip it. Their prices are still checked above.)
    const fresh = BOOK_IDS.filter((id) => !LIVE_ONLY.has(id) && !(g.s.market.history[id]?.length > 0));
    if (fresh.length) console.log('book goods never traded:', fresh.join(' '));
    const untraded = MATERIALS.filter((m) => !LIVE_ONLY.has(m.id) && !SLOW_LEATHER.has(m.id) && !(g.s.market.history[m.id]?.length > 0)).map((m) => m.id);
    // a thin good may miss one realm's month, never two: it must have changed hands in a second realm
    expect(untraded.filter((id) => !THIN.has(id))).toEqual([]);
    if (untraded.length) {
      const g2 = new Game(newGame('Economist', seed + 1), seed + 1);
      g2.sim.catchUp(30 * 86400, { maxSeconds: 30 * 86400, step: 1800 });
      expect(untraded.filter((id) => !(g2.s.market.history[id]?.length > 0))).toEqual([]);
    }
  }, 180000);
});
