// The adventurers' homes on a shared realm (docs/design/realm-purse.md; src/game/homes.ts).
import { describe, expect, it } from 'vitest';
import { MAT, MATERIALS } from '../src/data/items';
import { Game } from '../src/game/game';
import { HOME_NAMES, forTheRoad, homeOrders, homeRank, homeUses, homeVisit } from '../src/game/homes';
import { moneySupply } from '../src/game/history';
import { ordersBy, placeOrder } from '../src/game/market';
import { soloRealm } from '../src/game/realm';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';

const PINE = [MAT.log_pine];
/** Their own wants: nothing for the cellar, or nothing at all, is bid for the house. */
const CELLAR = { frost_shard: 1, cinder: 1 };
const ALL = { ...CELLAR, log_pine: 1 };
let made: Game | null = null;
/** One realm for the file; each test takes adventurers nobody else used, with an empty book for the good it plays with. */
const realm = () => (made ??= peopled(60));
let at = 0;
function someone(g: Game, gold: number): AgentState {
  const a = g.s.agents[at++];
  Object.assign(a, { gold, bag: {}, home: undefined });
  g.s.market.orders = g.s.market.orders.filter((o) => o.owner !== a.id && o.mat !== 'log_pine');
  delete g.s.market.history.log_pine;
  // (they trade at their vendor's floor: cheap)
  g.s.market.history.log_pine = [{ t: g.now, p: MAT.log_pine.baseValue * 0.35, q: 50 }];
  return a;
}
const R = () => realm().realm.pop.homes!;

describe('homes', () => {
  it('are the shared realm\'s only: the solo game has none, and a visit there does nothing', () => {
    expect(soloRealm().pop.homes).toBeUndefined();
    const g = new Game(newGame('Solo'), 5);
    const a = g.s.agents[0];
    a.gold = 1e6;
    const dice = g.sim.r.state;
    expect(homeVisit(g, a, PINE, {})).toBeNull();
    expect([a.gold, a.home, g.sim.r.state]).toEqual([1e6, undefined, dice]);
  });

  it('bid for goods that go cheap, and use up what comes, never what was theirs', () => {
    const g = realm();
    const a = someone(g, 10000);
    a.bag.log_pine = 7;
    homeVisit(g, a, PINE, CELLAR);
    // (a little over what it goes for; the book's prices go by 0.1)
    const [bid, more] = ordersBy(g.s.market, a.id);
    expect(more).toBeUndefined();
    expect(bid).toMatchObject({ mat: 'log_pine', side: 'buy', price: Math.floor(MAT.log_pine.baseValue * 0.35 * R().over * 10) / 10 });
    expect(bid.qty).toBe(a.home!.want!.log_pine);
    expect(bid.qty * bid.price).toBeLessThanOrEqual(10000 * R().share);
    const sunk = g.s.ledger.matOut?.homes ?? 0;
    const b = someone(g, 10);
    g.s.market.orders.push(bid);
    b.bag.log_pine = 0;
    placeOrder(g.s.market, g.settlement, g.now, b.id, 'sell', 'log_pine', 1, 5, true);
    expect(a.bag.log_pine).toBe(7);
    expect(a.home!.want!.log_pine).toBe(bid.qty);
    expect(g.s.ledger.matOut!.homes - sunk).toBeCloseTo(5 * MAT.log_pine.baseValue, 6);
    // nothing more on order: what they buy next is theirs
    a.home!.want = {};
    expect(homeUses(g, a, 'log_pine', 5)).toBe(0);
    expect(a.bag.log_pine).toBe(7);
  });

  it('nothing for who has little, for what they want themselves, for what is dear or not in the realm', () => {
    const g = realm();
    homeVisit(g, someone(g, R().purse), PINE, CELLAR);
    homeVisit(g, someone(g, 10000), PINE, ALL);
    homeVisit(g, someone(g, 10000), PINE, CELLAR, new Set(['log_pine']));
    expect(g.s.agents.slice(at - 3, at).flatMap((a) => ordersBy(g.s.market, a.id))).toEqual([]);
    // (near the most they pay for it: that much, no more)
    const c = someone(g, 10000);
    g.s.market.history.log_pine = [{ t: g.now, p: MAT.log_pine.baseValue * 0.59, q: 50 }];
    homeVisit(g, c, PINE, CELLAR);
    expect(ordersBy(g.s.market, c.id)[0].price).toBeCloseTo(MAT.log_pine.baseValue * R().price, 6);
    const a = someone(g, 10000);
    g.s.market.history.log_pine = [{ t: g.now, p: MAT.log_pine.baseValue, q: 50 }];
    homeVisit(g, a, PINE, CELLAR);
    expect(ordersBy(g.s.market, a.id)).toEqual([]);
  });

  it('go through rime shards and cinders before anything else, where those lie about cheap', () => {
    const g = realm();
    const a = someone(g, 10000);
    for (const id in CELLAR) g.s.market.history[id] = [{ t: g.now, p: MAT[id].baseValue * 0.35, q: 50 }];
    homeVisit(g, a, PINE, {});
    expect(Object.keys(a.home!.want!).sort()).toEqual([expect.stringMatching(/^(cinder|frost_shard)$/), 'log_pine']);
  });

  it('leave what a beginner has to buy: the first meals, draughts and kits, raw fish and bars, tonics for a fight', () => {
    const left = ['fish_minnow', 'fish_trout', 'food_minnow', 'food_trout', 'pot_heal_1', 'pot_heal_2', 'kit_mend_1', 'kit_mend_2', 'bar_iron', 'pot_wrath', 'pot_quillguard'];
    expect(left.filter((id) => !forTheRoad(id))).toEqual([]);
    // (what a beginner sells still finds a buyer there)
    expect(['log_pine', 'log_oak', 'ore_copper', 'ore_iron', 'bar_cobalt', 'plank_pine', 'food_pike', 'pot_heal_3', 'pot_swift', 'herb_dawnpetal', 'essence', 'frost_shard', 'cinder', 'mote_faint'].filter(forTheRoad)).toEqual([]);
    const g = realm();
    const a = someone(g, 10000);
    for (const id of left) g.s.market.history[id] = [{ t: g.now, p: MAT[id].baseValue * 0.35, q: 50 }];
    homeVisit(g, a, left.map((id) => MAT[id]), CELLAR);
    expect(ordersBy(g.s.market, a.id)).toEqual([]);
  });

  it('an empty shelf of such goods is filled before the store has any, where there are homes', () => {
    const g = realm();
    const a = someone(g, 500);
    const id = 'kit_mend_2';
    const visit = (n: number) => {
      Object.assign(a, { personality: 'grinder', goal: undefined, bag: { [id]: n, log_pine: 9 } });
      a.beliefs[id] = a.beliefs.log_pine = 0;
      g.sim.tradeAtPost(a);
    };
    const mine = () => ordersBy(g.s.market, a.id).filter((o) => o.side === 'sell' && o.mat === id).reduce((n, o) => n + o.qty, 0);
    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== id);
    visit(5);
    expect(mine()).toBe(5);
    expect(a.bag.log_pine ?? 0).toBe(0);
    expect(ordersBy(g.s.market, a.id).filter((o) => o.side === 'sell' && o.mat === 'log_pine')).toEqual([]);
    // enough of them there: the rest goes to the store, as before
    visit(3);
    expect(mine()).toBe(5);
    expect(a.bag[id] ?? 0).toBe(0);
    // no homes, no such rule
    const { homes } = g.realm.pop;
    g.realm.pop.homes = undefined;
    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== id);
    visit(5);
    g.realm.pop.homes = homes;
    expect(mine()).toBe(0);
    expect(a.bag[id] ?? 0).toBe(0);
  });

  it('a visit while the last bid still stands: what comes of it is for the house all the same, and what they want themselves is theirs', () => {
    const g = realm();
    const a = someone(g, 10000);
    const seller = someone(g, 10);
    // (one who has no use for logs themselves)
    Object.assign(a, { personality: 'grinder', goal: undefined });
    a.bag.log_pine = 0;
    homeVisit(g, a, PINE, CELLAR);
    const bid = ordersBy(g.s.market, a.id)[0];
    const q = bid.qty;
    g.s.time += 120;
    g.sim.tradeAtPost(a);
    expect(ordersBy(g.s.market, a.id)).toContain(bid);
    expect(a.home!.want!.log_pine).toBe(q);
    const had = a.bag.log_pine ?? 0;
    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== 'log_pine' || o === bid);
    seller.bag.log_pine = 0;
    placeOrder(g.s.market, g.settlement, g.now, seller.id, 'sell', 'log_pine', 0.1, 5, true);
    expect(bid.qty).toBe(q - 5);
    expect(a.bag.log_pine ?? 0).toBe(had);
    expect(a.home!.want!.log_pine).toBe(q - 5);
    // the bid taken down: nothing is on order for the house any more
    g.s.time += 700;
    g.s.market.orders = g.s.market.orders.filter((o) => o !== bid);
    const own = { ...CELLAR };
    homeOrders(g, a, own);
    expect(a.home!.want).toEqual({});
    // wanted by themselves since: theirs
    homeVisit(g, a, PINE, CELLAR);
    expect(a.home!.want!.log_pine).toBeGreaterThan(0);
    homeOrders(g, a, { log_pine: 4 });
    expect(a.home!.want).toEqual({});
  });

  it('one that became something more is news wherever its owner is, now and then; a bill is for those near', () => {
    const g = realm();
    const sim = g.sim as unknown as { quiet: boolean; away: boolean; homeSaid: number; pace: { said: number[]; hushedUntil: number }; homeDone(a: AgentState, w: { paid: number; name?: string }): void };
    const said: string[] = [];
    g.on('chat', (m: { from: string }) => void said.push(m.from));
    const [a, b, c, d] = [0, 1, 2, 3].map(() => Object.assign(someone(g, 10), { online: true, lastChat: -1e9 }));
    const tell = (x: AgentState, w = { paid: 300, name: 'a cottage' } as { paid: number; name?: string }) => {
      sim.pace.said = [];
      sim.pace.hushedUntil = -1e9;
      sim.quiet = true;
      sim.homeDone(x, w);
      expect(sim.quiet).toBe(true);
      sim.quiet = false;
    };
    sim.homeSaid = -Infinity;
    sim.away = true;
    tell(a);
    sim.away = false;
    expect(said).toEqual([]);
    for (let i = 0; i < 40; i++) tell(a, { paid: 300 });
    expect(said).toEqual([]);
    g.s.time += 60;
    tell(b);
    expect(said).toEqual([b.name]);
    expect(b.deeds!.at(-1)!.text).toBe('Built up a cottage.');
    g.s.time += 600;
    tell(c);
    expect(said).toEqual([b.name]);
    g.s.time += 601;
    tell(d);
    expect(said).toEqual([b.name, d.name]);
  });

  it('are worked on every few hours, a step at a time, and the gold leaves the realm by its own line', () => {
    const g = realm();
    const a = someone(g, 1e6);
    homeVisit(g, a, PINE, ALL);
    expect(a.gold).toBe(1e6);
    const was = moneySupply(g.s, g);
    const out = g.s.ledger.goldOut.homes ?? 0;
    const bills: number[] = [];
    for (let i = 0; i < 6; i++) {
      g.s.time = Math.max(g.s.time, a.home!.next);
      bills.push(homeVisit(g, a, PINE, ALL)!.paid);
      expect(homeVisit(g, a, PINE, ALL)).toBeNull();
    }
    expect(bills).toEqual([5000, 5000, 10000, 20000, 40000, 80000]);
    expect(a.home!.v).toBe(160000);
    expect(g.s.ledger.goldOut.homes - out).toBe(160000);
    expect(was - moneySupply(g.s, g)).toBeCloseTo(160000, 3);
    // one who has only a little to spare pays a share of that
    const b = someone(g, R().purse + 1000);
    b.home = { v: 50000, next: 0 };
    expect(homeVisit(g, b, PINE, ALL)!.paid).toBe(400);
    expect(b.gold).toBeGreaterThan(R().purse);
  });

  it('are named as they grow', () => {
    expect([0, 4999, 5000, 24999, 25000, 1e9].map(homeRank)).toEqual([-1, -1, 0, 0, 1, HOME_NAMES.length - 1]);
    const g = realm();
    const a = someone(g, 1e6);
    a.home = { v: 0, next: 0 };
    expect(homeVisit(g, a, PINE, ALL)).toEqual({ paid: 5000, name: HOME_NAMES[0][1] });
  });

  it('are saved, and a damaged one is mended or dropped; a state from before has none and loads', () => {
    const g = realm();
    const [a, b, c, d] = [0, 1, 2, 3].map(() => someone(g, 5000));
    a.home = { v: 6000, next: 50, want: { log_pine: 4 } };
    b.home = { v: NaN, next: 0 };
    c.home = { v: 1, next: 2, want: { log_pine: -1, nothing: 5, log_oak: 2 } };
    const raw = JSON.parse(saveJson({ ...g.s, player: newGame('Keeper').player }));
    raw.agents.find((x: AgentState) => x.id === b.id).home = 'gone';
    const s = migrate(raw);
    const home = (x: AgentState) => s.agents.find((y) => y.id === x.id)!.home;
    expect(home(a)).toEqual(a.home);
    expect(home(b)).toBeUndefined();
    expect(home(c)).toEqual({ v: 1, next: 2, want: { log_oak: 2 } });
    expect(home(d)).toBeUndefined();
  });

  it('a realm lives with them: bids are filled, homes are built, no purse or price breaks', () => {
    const g = peopled(60, { seed: 11 });
    for (const a of g.s.agents) a.gold += 20000;
    for (let i = 0; i < 8 * 360; i++) g.update(10);
    expect(g.s.ledger.goldOut.homes).toBeGreaterThan(0);
    expect(g.s.ledger.matOut!.homes).toBeGreaterThan(0);
    expect(g.s.agents.some((a) => a.deeds?.some((x) => /^Built up a room of their own/.test(x.text)))).toBe(true);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold) && a.gold >= 0).toBe(true);
      for (const m of MATERIALS) expect(a.beliefs[m.id]).toBeGreaterThan(0);
    }
  });
});

describe('the ledger', () => {
  it('has a line on a shared realm for goods a player buys at the counter or takes from a place; a solo save has none', () => {
    const act = (g: Game) => {
      g.p.gold = 1000;
      const st = g.vendorStock()[0];
      g.buyFromVendor(st.id, 2);
      g.giveFound('places', 'log_pine', 3);
      return { vendor: 2 * MAT[st.id].baseValue, places: 3 * MAT.log_pine.baseValue };
    };
    const g = realm();
    expect(g.withActor(g.actor, () => act(g))).toEqual(g.s.ledger.matIn);
    const solo = new Game(newGame('Buyer'), 3);
    act(solo);
    expect(solo.s.ledger.matIn).toBeUndefined();
  });
});
