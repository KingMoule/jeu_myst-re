// Round the walls, release A (docs/design/quests5.md, data/questvale.ts): the counters' lane, 2, 3 and 6, each from its offer
// to its claim by two players on the server's realm (tests/landkit.ts), with the page of names each leaves on its door.
// The worked example of the manner is tests/questvale.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { QUEST } from '../src/data/quests';
import { RECIPE } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { TOWN_CARDS, type CardId } from '../src/data/towncards';
import { removeMat } from '../src/game/inventory';
import { startFolk } from '../src/game/realm/folk';
import { cancelOrder, ordersFor, placeOrder } from '../src/game/market';
import { setTownReads } from '../src/game/townpick';
import { questFor } from '../src/game/townanswers/quests';
import { TownCard, cardPages, liveOf } from '../src/ui/towncard';
import type { UI } from '../src/ui/ui';
import { type Hand, begin, both, bryn, claims, fit, hour, o, realm, steps, tick, wick } from './landkit';

// (one drawn world for every host of this file: making its chunks is most of a boot's time)
vi.mock('../src/game/realm/bigworld', async (load) => {
  const real = await load<typeof import('../src/game/realm/bigworld')>();
  const made = new Map<string, InstanceType<typeof real.BigWorld>>();
  const BigWorld = new Proxy(real.BigWorld, {
    construct(T, [plan, cfg]: ConstructorParameters<typeof real.BigWorld>) {
      const key = JSON.stringify([plan.state(), cfg?.seed]);
      if (!made.has(key)) made.set(key, new T(plan, cfg));
      return made.get(key)!;
    },
  });
  return { ...real, BigWorld };
});
realm('hm-qvc-');

/** Ticks past the quests' once-a-second look at the bags. */
const look = () => tick(40);

/** The cards a door's window has a button for, as this player's page would list them. */
function doorCards(h: Hand, kind: string): string[] {
  const el = () => ({ addEventListener: () => {}, setAttribute: () => {} });
  vi.stubGlobal('document', { createElement: el, getElementById: () => null });
  const html = h.me((g) => new TownCard({ root: { appendChild: () => {} } } as unknown as UI, g, () => {}).doorHtml(kind));
  setTownReads(null);
  vi.unstubAllGlobals();
  return [...html.matchAll(/data-read="(\w+)"/g)].map((m) => m[1]);
}

/** `claims`; after it the door of `kind` has one button more, the card of names, and it holds both players. */
function claimsNamed(id: string, card: CardId, kind: string) {
  const { giver } = QUEST[id];
  const doors = () => both.map((h) => (h.by((giver as { person: 'smith' }).person), doorCards(h, kind)));
  const before = doors();
  // (market tax leaves fractions in a purse, and `claims` reads the pay to the last digit)
  for (const h of both) h.me((g) => (g.p.gold = Math.floor(g.p.gold)));
  claims(id);
  look(); // (the town's wire is made anew once a second)
  expect(doors()).toEqual(before.map((cards) => [...cards, card]));
  expect(TOWN_CARDS[card].thanks?.quest).toBe(id);
  for (const h of both) expect(h.me((g) => cardPages(card, liveOf(g)).at(-1))).toMatchObject({ key: 'names', names: expect.arrayContaining(['Wick', 'Bryn']) });
}

/** Beside the town's station of this kind, for the ops that ask for one. */
function atStation(h: Hand, kind: string) {
  h.by('trader');
  const t = o.host.game.world.towns![0];
  const s = o.host.game.world.stations.find((x) => x.id === kind && Math.hypot(x.x - t.x, x.y - t.y) < 60)!;
  h.put(s.x + 0.5, s.y + 0.5);
  tick();
}

/** The book of `mat` emptied, then one adventurer's standing order on it (no tick runs: nobody else gets there first). */
function standing(side: 'buy' | 'sell', mat: string, price: number, qty: number) {
  wick.me((g) => {
    for (const x of [...ordersFor(g.s.market, mat)]) cancelOrder(g.s.market, g.settlement, x.id);
    const a = g.s.agents[0];
    if (side === 'buy') a.gold -= price * qty;
    placeOrder(g.s.market, g.settlement, g.now, a.id, side, mat, price, qty);
  });
}

describe('played whole, by two: the counters', () => {
  it('Listen First: 8 ore in the bags at the start count at once; bars without the 4 blocks are refused with the miss line and nothing is taken; the forge has the page of names after', () => {
    const id = 'q_listen_first';
    const give = QUEST[id].steps[3];
    const taught = RECIPE[QUEST[id].reward.teaches!];
    expect(taught.id).toBe('quest_two_heat');
    hour('Day');
    for (const [h, ore] of [[wick, 8], [bryn, 7]] as const) {
      h.me((g) => {
        fit(g, id);
        g.p.inv.fill(null);
      });
      h.give('ore_copper', ore);
      expect([h.status(id), h.press('smith', id)]).toEqual(['available', null]);
    }
    look();
    steps(id, 1, 0);
    bryn.give('ore_copper', 1);
    look();
    steps(id, 1, 1);
    for (const h of both) {
      h.give('st_fieldstone', 8);
      h.craft('blk_field', 4);
      h.craft('bar_copper', 4);
      expect([h.has('bar_copper'), h.has('blk_field'), h.has('ore_copper'), h.s(id)]).toEqual([4, 4, 0, 3]);
      // the blocks put away
      h.me((g) => void removeMat(g.p.inv, 'blk_field', 4));
      h.by('smith');
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: give.miss!.items });
      expect([h.has('bar_copper'), h.has('blk_field'), h.s(id)]).toEqual([4, 0, 3]);
      h.give('blk_field', 4);
      expect([h.press('smith', id), h.has('bar_copper'), h.has('blk_field')]).toEqual([null, 2, 0]);
    }
    claimsNamed(id, 'anvil_blocks', 'forge');
    // what Hilde taught: 3 ore make 2 bars, from the recipe's level up
    const heard: string[] = [];
    wick.me((g) => g.on('toast', (t: string) => heard.push(t)));
    for (const h of both) {
      h.me((g) => {
        g.p.inv.fill(null);
        g.p.xp[taught.skill] = xpForLevel(taught.level);
      });
      h.give('ore_copper', 3);
      h.craft('bar_copper', 1, taught.id);
      expect([h.has('bar_copper'), h.has('ore_copper')]).toEqual([2, 0]);
      // one level short
      h.me((g) => (g.p.xp[taught.skill] = xpForLevel(taught.level - 1)));
      h.give('ore_copper', 3);
      heard.length = 0;
      expect(h.op('craftStart', taught.id, 1)).toMatchObject({ err: 'said' });
      expect(heard).toEqual([`Requires ${SKILL_BY_ID[taught.skill].name} ${taught.level}`]);
      expect([h.has('bar_copper'), h.has('ore_copper')]).toEqual([2, 3]);
    }
  }, 60_000);

  it('Priced to Go: planks sold to a standing order and by a listing both count, a sale to General Goods does not; any one thing bought on the Trading Post counts; a bought snare counts', () => {
    const id = 'q_priced_to_go';
    const count = (h: Hand) => h.me((g) => g.p.quests!.a[id].c);
    const sell = (h: Hand, price: number, n: number) => expect(h.op('marketSell', 'plank_pine', price, n).err).toBeNull();
    const buy = (h: Hand, mat: string, price: number, n: number) => expect(h.op('marketBuy', mat, price, n).err).toBeNull();
    begin(id);
    for (const h of both) {
      h.give('log_pine', 12);
      h.craft('plank_pine', 6);
    }
    steps(id, 1, 1);
    // one adventurer moves in, to have standing orders of their own
    startFolk(o.host.game, 1);
    for (const h of both) atStation(h, 'market');

    standing('buy', 'plank_pine', 12, 2);
    sell(wick, 12, 2);
    expect([wick.s(id), count(wick), wick.has('plank_pine')]).toEqual([1, 2, 4]);
    // two over General Goods' counter count for nothing
    atStation(wick, 'vendor');
    const gold = wick.me((g) => g.p.gold);
    wick.me((g) => void removeMat(g.p.inv, 'plank_pine', 2));
    const slot = wick.me((g) => g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'plank_pine'));
    expect(wick.op('sellToVendor', slot).err).toBeNull();
    wick.give('plank_pine', 2);
    expect(wick.me((g) => g.p.gold)).toBeGreaterThan(gold);
    expect([wick.s(id), count(wick), wick.has('plank_pine')]).toEqual([1, 2, 2]);
    atStation(wick, 'market');

    standing('buy', 'plank_pine', 12, 4);
    sell(bryn, 12, 4);
    // the order is full: Wick's last two rest on the book until Bryn buys them
    sell(wick, 13, 2);
    expect([wick.s(id), count(wick), bryn.s(id)]).toEqual([1, 2, 2]);
    buy(bryn, 'plank_pine', 13, 2);
    steps(id, 2, 3);
    // (any good: not the one they sold)
    standing('sell', 'hide', 5, 1);
    buy(wick, 'hide', 5, 1);
    steps(id, 3, 3);

    wick.give('kite_pinion', 3);
    wick.give('log_pine', 2);
    wick.craft('plank_pine', 1);
    wick.craft('snare_braided', 1, 'wood_snare_pinion');
    bryn.give('snare_braided', 1);
    look();
    steps(id, 4, 4);
    for (const h of both) expect([h.press('trader', id), h.has('snare_braided')]).toEqual([null, 0]);
    claimsNamed(id, 'stall_snare', 'market');
  }, 60_000);

  it('One Too Many: each of the five trophies fills step 1 and is the one taken at step 3, and the button names it; the vault has a second page of names after', () => {
    const id = 'q_one_too_many';
    const TROPHIES = ['pt_slimepip', 'pt_milktooth', 'pt_boartusk', 'pt_hedgetoken', 'pt_walkingknot'];
    const take = (h: Hand) => {
      h.me((g) => {
        fit(g, id);
        g.p.inv.fill(null);
      });
      expect([h.status(id), h.press('vault_clerk', id), h.s(id)]).toEqual(['available', null, 0]);
    };
    const planks = (h: Hand) => {
      h.give('plank_pine', 3);
      expect([h.press('vault_clerk', id), h.has('plank_pine'), h.s(id)]).toEqual([null, 0, 2]);
    };
    /** The words of the hand-over button on Linus's card. */
    const button = (h: Hand) => {
      h.by('vault_clerk');
      return h.me((g) => questFor(g, 'vault_clerk')!.acts.find((a) => a.op === 'questHandOver')!.label);
    };
    hour('Day');
    for (const trophy of TROPHIES) {
      take(wick);
      wick.give(trophy, 1);
      look();
      expect(wick.s(id), trophy).toBe(1);
      planks(wick);
      expect(button(wick), trophy).toContain(MAT[trophy].name);
      expect([wick.op('questHandOver', id).err, wick.has(trophy), wick.s(id)], trophy).toEqual([null, 0, 3]);
    }
    // two in the bags: the button says which one goes, and that one goes
    const two = ['pt_boartusk', 'pt_slimepip'];
    take(bryn);
    for (const trophy of two) bryn.give(trophy, 1);
    look();
    planks(bryn);
    const label = button(bryn);
    const named = two.filter((x) => label.includes(MAT[x].name));
    expect(named, label).toHaveLength(1);
    expect(bryn.op('questHandOver', id).err).toBeNull();
    expect([two.map((x) => bryn.has(x)), bryn.s(id)]).toEqual([two.map((x) => (x === named[0] ? 0 : 1)), 3]);
    claimsNamed(id, 'oddment_shelf', 'vault');
  }, 60_000);
});
