// The quick ways of the item book's buyers and makers give what the plain ones give (src/game/bookfolk.ts, src/game/market.ts).
import { expect, it } from 'vitest';
import { BOOK_IDS, BOOK_RECIPES } from '../src/data/itembook';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { bookReady, bookWants, shutHere } from '../src/game/bookfolk';
import { Game } from '../src/game/game';
import { bidsBeside, bookDepth, cancelOrder, hasOrder, ordersBy, placeOrder, takeOrder } from '../src/game/market';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState, MarketState } from '../src/game/state';

const mats = ['ore_copper', 'ore_iron', BOOK_IDS[0]];
function sameBook(m: MarketState, owners: readonly string[]) {
  for (const mat of mats)
    for (const o of owners) {
      const own = ordersBy(m, o).filter((x) => x.mat === mat);
      const bids = own.filter((x) => x.side === 'buy');
      expect(bidsBeside(m, mat, o)).toBe(bookDepth(m, mat, 'buy') - bids.reduce((n, x) => n + x.qty, 0));
      expect([hasOrder(m, o, mat, 'buy'), hasOrder(m, o, mat, 'sell')]).toEqual([bids.length > 0, own.length > bids.length]);
    }
}

it("others' bids and one's own orders are read right through placing, filling, taking, a load and a second game", () => {
  const g = new Game(newGame('Wick', 5117), 5117);
  const other = new Game(newGame('Wick', 5118), 5118);
  const m = g.s.market;
  const [a, b, c] = g.sim.agents.map((x) => x.id);
  const who = [a, b, c, 'nobody'];
  sameBook(m, who);
  for (const mat of mats) {
    placeOrder(m, g.settlement, g.now, a, 'buy', mat, 2, 7);
    placeOrder(m, g.settlement, g.now, b, 'buy', mat, 3, 4);
    placeOrder(m, g.settlement, g.now, c, 'sell', mat, 900, 5);
    sameBook(m, who);
    expect([bidsBeside(m, mat, a) >= 4, hasOrder(m, a, mat, 'buy'), hasOrder(m, c, mat, 'sell')]).toEqual([true, true, true]);
    expect(hasOrder(other.s.market, c, mat, 'sell')).toBe(ordersBy(other.s.market, c).some((o) => o.mat === mat && o.side === 'sell'));
  }
  placeOrder(m, g.settlement, g.now, c, 'sell', mats[0], 1, 1);
  sameBook(m, who);
  takeOrder(m, ordersBy(m, a).find((o) => o.mat === mats[1])!);
  cancelOrder(m, g.settlement, ordersBy(m, c)[0].id);
  sameBook(m, who);
  sameBook(other.s.market, who);
  const back = migrate(JSON.parse(saveJson(g.s))).market;
  expect(back.orders.length).toBeGreaterThan(0);
  sameBook(back, who);
  back.orders = back.orders.slice(1);
  sameBook(back, who);
});

it('what is wanted of the book in the solo game and in the shared realm keep apart, whichever was asked first', () => {
  const asks = (g: Game, realm: boolean) =>
    g.sim.agents.slice(0, 60).map((a) => {
      const needs: Record<string, number> = {};
      const caps: Record<string, number> = {};
      const rich = { ...a, gold: 1e6 } as AgentState;
      bookWants(rich, 6000, realm, needs, caps, () => true, () => 0, () => 0);
      return [needs, caps];
    });
  const g = new Game(newGame('Wick', 5117), 5117);
  for (const a of g.sim.agents) for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(45);
  const solo = asks(g, false);
  const realm = asks(g, true);
  expect(JSON.stringify(solo).length).toBeGreaterThan(2000);
  for (const [l, shut] of [[solo, shutHere(false)], [realm, shutHere(true)]] as const)
    expect(l.flatMap(([n]) => Object.keys(n)).filter((id) => shut.has(id))).toEqual([]);
  const only = (l: typeof solo) => new Set(l.flatMap(([n]) => Object.keys(n)));
  const [s, r] = [only(solo), only(realm)];
  expect([...s].filter((id) => !r.has(id)).every((id) => shutHere(true).has(id))).toBe(true);
  expect([...r].filter((id) => !s.has(id)).every((id) => shutHere(false).has(id))).toBe(true);
  expect(asks(g, false)).toEqual(solo);
  const g2 = new Game(newGame('Wick', 5117), 5117);
  for (const a of g2.sim.agents) for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(45);
  expect(asks(g2, true)).toEqual(realm);
  expect(asks(g2, false)).toEqual(solo);
  // (one who learns more is asked by what they know now)
  const a = g.sim.agents[0];
  for (const k in a.xp) a.xp[k as keyof typeof a.xp] = 0;
  expect(asks(g, false)[0]).not.toEqual(solo[0]);
});

it('the row made from the bag is the one a plain walk of the book finds, the first of two that leave as much', () => {
  const a = new Game(newGame('Wick', 5117), 5117).sim.agents[0];
  a.beliefs = {};
  const book = new Set(BOOK_IDS);
  const worth = (id: string) => MAT[id].baseValue;
  const rows = BOOK_RECIPES.filter((r) => r.outMat);
  let found = 0;
  for (let n = 0; n < rows.length * 6; n++) {
    a.bag = {};
    for (let k = 0; k < 4; k++) for (const i of rows[(n * 7 + k * k * 13 + n * k) % rows.length].inputs) a.bag[i.id] = i.qty * (1 + (n % 3));
    const level = [20, 40, 60, 99][n % 4];
    for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(level);
    const can = BOOK_RECIPES.filter((r) => r.level <= level && r.inputs.every((i) => (a.bag[i.id] ?? 0) >= i.qty));
    const got = bookReady(a);
    if (can.some((r) => r.outGear)) continue;
    let best: (typeof rows)[number] | undefined;
    let most = 0;
    for (const r of can) {
      const out = r.outMat!;
      if (!r.inputs.some((i) => book.has(i.id)) && a.bag[out.id] >= out.qty) continue;
      const gain = worth(out.id) * out.qty - r.inputs.reduce((s, i) => s + worth(i.id) * i.qty, 0);
      if (gain > most) (best = r), (most = gain);
    }
    expect(got?.id).toBe(best?.id);
    if (best) found++;
  }
  expect(found).toBeGreaterThan(50);
});
