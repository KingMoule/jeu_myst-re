// Save diet 2, fourth slice: the stored save writes the adventurers' open orders as text (save.ts storedJson,
// ORDER_FIELD). Lossless, read beside every older save; players' orders stay plain, so no build ever hides them.
import { afterEach, describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/data/items';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage, storedJson, unpackSave } from '../src/game/save';
import { expireOrders } from '../src/game/market';
import type { GameState, Order } from '../src/game/state';

const SEED = 1216;
const load = (json: string) => migrate(JSON.parse(json));
const [A, B, C] = MATERIALS.map((m) => m.id);
const o = (id: number, owner: string, side: 'buy' | 'sell', mat: string, price: number, qty: number, created: number): Order => ({ id, owner, side, mat, price, qty, created });

/** A state (its clock at 1000) with this order book. */
function book(orders: unknown): GameState {
  const s = newGame('Rows', SEED);
  s.time = 1000;
  s.savedAt = 1;
  s.market.orders = orders as Order[];
  s.market.nextId = 1e6;
  return s;
}
/** The stored save must load as the plain one does, and write itself again; gives back the loaded book. */
function same(s: GameState): Order[] {
  const was = JSON.stringify(s);
  const [plain, stored] = [saveJson(s), storedJson(s)];
  expect(JSON.stringify(s)).toBe(was);
  const t = load(stored);
  expect(saveJson(t)).toBe(saveJson(load(plain)));
  expect(saveJson(load(storedJson(t)))).toBe(saveJson(t));
  return t.market.orders;
}
const FEW = [o(5, 'a1', 'buy', A, 2.5, 3, 700), o(6, 'player', 'sell', A, 4, 9, 710), o(8, 'a12', 'sell', B, 0.1, 60, 710.25), o(9, 'a1', 'sell', A, 41.4, 2, 800)];

afterEach(() => setSaveStorage(null));

describe('order rows', () => {
  it('a realm comes back byte for byte, much smaller, and plays on exactly as from the older save', () => {
    const g = new Game(newGame('Rows', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    for (let i = 0; i < 1200; i++) g.update(0.1 + (i % 7) * 0.0123); // (live orders: times with a long fraction)
    g.s.savedAt = 1;
    const was = g.s.market.orders;
    expect(was.length).toBeGreaterThan(100);
    expect(was.some((x) => String(x.created).length > 9)).toBe(true);
    const stored = storedJson(g.s);
    const m = JSON.parse(stored).market;
    expect(m.orders.filter((x: Order) => /^a\d/.test(x.owner))).toEqual([]);
    expect(JSON.stringify(m.orderRows).length).toBeLessThan(JSON.stringify(was).length * 0.35);
    // (the save as v0.229.1 wrote it: every row but the orders')
    const raw = JSON.parse(stored);
    delete raw.market.orderRows;
    raw.market.orders = was;
    const [x, y] = [load(JSON.stringify(raw)), load(stored)];
    expect(JSON.stringify(y.market)).toBe(JSON.stringify(g.s.market));
    expect(saveJson(y)).toBe(saveJson(x));
    expect(storedJson(x)).toBe(stored);
    const play = (s: GameState) => {
      const q = new Game(s, SEED);
      q.sim.catchUp(2 * 3600, { step: 600 });
      return saveJson(q.s);
    };
    expect(play(y)).toBe(play(x));
  }, 60000);

  it('every id, owner, price, quantity and time survives to the last bit', () => {
    const r = new RNG(7);
    for (let n = 0; n < 40; n++) {
      let [id, t] = [0, 0];
      const l = Array.from({ length: 60 }, () => o((id += 1 + Math.floor(10 ** (r.next() * 6))), `a${Math.floor(10 ** (r.next() * 8))}`, r.next() < 0.5 ? 'buy' : 'sell', [A, B, C][Math.floor(r.next() * 3)], Math.ceil(10 ** (r.next() * 9)) / 100, Math.ceil(10 ** (r.next() * 6)), (t += r.next() * 1000)));
      const s = book(l);
      expect(JSON.parse(storedJson(s)).market.orders).toEqual([]);
      expect(same(s)).toEqual(l);
    }
  });

  it('players and whatever does not fit stay plain, each in its place', () => {
    expect(JSON.parse(storedJson(book(FEW))).market.orders).toEqual([FEW[1]]);
    expect(same(book(FEW))).toEqual(FEW);
    const base = o(7, 'a3', 'buy', A, 2, 1, 705);
    for (const odd of [{ owner: 'player' }, { owner: 'p:abc' }, { owner: 'caravan' }, { owner: 'a03' }, { owner: 'a' }, { owner: 'a1234567890' }, { price: 2.001 }, { price: 1e12 }, { qty: 1.5 }, { created: 1e-9 }, { created: -5 }, { created: 3 }, { more: 1 }]) {
      const l = [FEW[0], FEW[1], { ...base, ...odd }, FEW[2], FEW[3]];
      expect(JSON.parse(storedJson(book(l))).market.orders).toEqual([FEW[1], l[2]]);
      expect(same(book(l))).toEqual(l);
    }
    // (broken in memory already: as from the plain save)
    for (const odd of [{ mat: 'gone_good' }, { side: 'x' }, { price: -1 }, { price: NaN }, { price: '2' }, { qty: 0 }, { qty: null }, { created: null }, { created: '5' }, { owner: 5 }, { id: 0 }, { id: -4 }, { id: 5 }, { id: 1.5 }, { id: 'x' }]) same(book([FEW[0], { ...base, ...odd }, ...FEW.slice(1)]));
    for (const l of [null, 5, {}, [], [null], [5, ...FEW], [...FEW].reverse()]) {
      expect(JSON.parse(storedJson(book(l))).market).not.toHaveProperty('orderRows');
      same(book(l));
    }
    for (const m of [undefined, null, {}, [], 5]) same(Object.assign(book([]), { market: m }));
  });

  it('the written form is pinned (players hold saves in it)', () => {
    const l = [o(3, 'a1', 'buy', B, 0.1, 2, 2), o(4, 'a50', 'sell', B, 0.1, 50, 3.25)];
    const m = JSON.parse(storedJson(book(l))).market;
    expect(m.orders).toEqual([]);
    // id 3, 2 s (8), a1, 10 hundredths bid (20), 2 | id +1, 1 s and one piece (5), a quarter of 2^19 (15 14 35), a50
    // (47 + 4, then 1), 10 hundredths asked (21), 50
    expect(m.orderRows).toEqual({ [B]: '$)!5#' + '!&0/DT!6T!' });
  });

  it('a damaged row loses what follows in its own text only; never an order no reader could use', () => {
    const json = storedJson(book(FEW));
    const text: string = JSON.parse(json).market.orderRows[A];
    const hurt = (v: unknown) => {
      const raw = JSON.parse(json);
      raw.market.orderRows = { [A]: v, [B]: raw.market.orderRows[B], gone_good: text };
      const t = migrate(raw);
      expect(t.market).not.toHaveProperty('orderRows');
      // the player's order and the other material's are always whole
      for (const x of [FEW[1], FEW[2]]) expect(t.market.orders).toContainEqual(x);
      for (const x of t.market.orders) for (const n of [x.id, x.price, x.qty]) expect(Number.isFinite(n) && n > 0 && x.created >= 0).toBe(true);
      expect(new Game(t, SEED).s.market.orders.length).toBeGreaterThan(1);
      return t.market.orders;
    };
    for (const v of [null, 5, {}, [], '', '~'.repeat(400), '\\']) expect(hurt(v)).toEqual([FEW[1], FEW[2]]);
    expect(hurt(text.slice(0, -1))).toEqual(FEW.slice(0, 3));
    expect(hurt(text + '~')).toEqual(FEW);
    for (let i = 0; i < text.length; i++) for (const v of [text.slice(0, i), text.slice(0, i) + '~' + text.slice(i + 1), text.slice(0, i) + '"' + text.slice(i + 1)]) hurt(v);
    for (const rows of [null, 5, 'x', []]) {
      const raw = JSON.parse(json);
      raw.market.orderRows = rows;
      expect(migrate(raw).market.orders).toEqual([FEW[1]]);
    }
  });

  it('QA: an id is one order: in the book already, or twice in the rows, it does not come back again', () => {
    const raw = JSON.parse(storedJson(book(FEW)));
    raw.market.orders = structuredClone(FEW);
    expect(migrate(raw).market.orders).toEqual(FEW);
    // a damaged first step (5 -> 6) takes the id of the player's order: theirs is the one kept
    const hurt = JSON.parse(storedJson(book(FEW)));
    hurt.market.orderRows[A] = '&' + hurt.market.orderRows[A].slice(1);
    expect(migrate(hurt).market.orders.filter((x) => x.id === 6)).toEqual([FEW[1]]);
    const twice = JSON.parse(storedJson(book([FEW[2]])));
    twice.market.orderRows[A] = twice.market.orderRows[B];
    expect(migrate(twice).market.orders).toHaveLength(1);
  });

  it('after an older build: its new orders go behind the rows, the stale ones are refunded, nothing is lost', () => {
    const g = new Game(newGame('Rows', SEED), SEED);
    const [x, y] = g.s.agents;
    g.s.time = 1000;
    g.s.market.orders = [o(5, x.id, 'buy', A, 2.5, 4, 700), o(6, 'player', 'sell', A, 400, 9, 710), o(8, y.id, 'sell', B, 9000, 60, 710)];
    g.s.market.nextId = 9;
    const raw = JSON.parse(storedJson(g.s));
    // what a build blind to the rows does with it: the player's order in the book, the field handed on; it plays on
    expect(raw.market.orders).toEqual([g.s.market.orders[1]]);
    const since = o(9, x.id, 'sell', C, 3, 1, 5000);
    raw.market.orders.push(since);
    raw.market.nextId = 10;
    raw.time = 5000;
    const t = migrate(raw);
    expect(t.market.orders.map((q) => q.id)).toEqual([5, 6, 8, 9]);
    const next = new Game(t, SEED);
    const [p, q] = [x.id, y.id].map((id) => next.s.agents.find((a) => a.id === id)!);
    const [gold, goods] = [p.gold, q.bag[B] ?? 0];
    expect(expireOrders(next.s.market, next.settlement, 5000).map((e) => e.id)).toEqual([5, 8]);
    expect(p.gold - gold).toBeCloseTo(10, 6);
    expect((q.bag[B] ?? 0) - goods).toBe(60);
    expect(next.s.market.orders).toEqual([g.s.market.orders[1], since]);
  });

  it('saveGame stores rows, loadGame reads them; a backup code and the realm document stay plain', () => {
    const kept = new Map<string, string>();
    setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
    const s = book(FEW);
    expect(saveGame(s)).toBe(true);
    expect(unpackSave(kept.get(SAVE_KEY)!)).toContain('orderRows');
    expect(loadGame()!.market.orders).toEqual(FEW);
    expect(saveJson(s)).not.toContain('orderRows');
    expect(importSave(exportSave(s)).market.orders).toEqual(FEW);
  });
});
