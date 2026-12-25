// QA S3.4c (caravans by player) and the whole of S3.4 on main's indexed order book: attacks beyond the swarm's tests.
// docs/design/server-s3.md "Build plan S3.4c" §3, §8 "QA attacks". The book with owners against a plain model of it (5,000
// orders of one leaver, ties between players); solo saves in every shape a caravan leaves them in, pinned on the base;
// every order of leaving, joining, saving and ending round one wagon; odd refs and damaged mail; scripted attacks on
// coin and goods; three players at random; a keeper over ten minutes, twice; the S2 realm host over a restart.
// Staging: tests/s33b-kit.ts, tests/s34-kit.ts, tests/s34c-kit.ts.
import './before-works2'; // the pins are older than the season's work
import './before-ml3'; // the pins are older than ML3 slice 2
import './before-t4'; // and older than Bounties 4 and Chat 8
import './before-beasts'; // and older than the beasts' revised tables
import './before-walks'; // the solo pins are older than the first walks (haunts that changed places, a goal)
import './before-bossfix'; // the pins are older than the bosses that no longer hide
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { RNG } from '../src/core/rng';
import { CARAVAN_SAID } from '../src/data/caravans';
import { MATERIALS, MAT } from '../src/data/items';
import { OUTPOST_ID, OUTPOST_SHORT, SCORCH_ID } from '../src/data/outpost';
import { charOf, type Actor } from '../src/game/actor';
import {
  CV_SLOT, MIN_SHARE, SPONSOR_SHARE, activeCaravan, caravanRuntime, cargoChoices, guardGoods, playerShare, shareRefs, slotStart, slotZone,
  sponsorBlock, sponsorCaravan, sponsorFee, sponsorOnBook, sponsorOwner, type Caravan,
} from '../src/game/caravans';
import { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { countFor, mailboxOf, tellFor } from '../src/game/mail';
import { AGENT_ORDER_TTL, MARKET_TAX, cancelOrder, expireOrders, ordersBy, ordersFor, placeOrder, takeOrders } from '../src/game/market';
import { act, OPS, opArgs, type OpDef } from '../src/game/ops';
import { ensureOutpost } from '../src/game/outpost';
import { cancelMyOrder, marketBuy, marketSell } from '../src/game/playerops';
import { migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import type { Order } from '../src/game/state';
import { as, fresh, heard, SEED, second, withKeeper } from './s33b-kit';
import { type Away, clearBook, drift, inRealm, leave, purse, rejoin, stock } from './s34-kit';
import { beside, buyCargo, calm, found, nearEnd, nearHome, noAgents, off, raider, roll, send, stockPost, tick, wagon } from './s34c-kit';
import { oneActs } from './s36-kit';
import { rest } from './rest';

// the wall clock and Math.random pinned: whole saves are compared
let rnd = 1;
beforeAll(() => {
  vi.useFakeTimers({ now: 1797000000000, toFake: ['Date'] });
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Said = { ref: string; text: string }[];
const load = (g: Game) => new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
/** Units of `mat` a player has, in bags and mailbox. */
const owned = (g: Game, a: Actor, mat: string) => countMat(charOf(g, a).inv, mat) + ((a.mine === g.s ? g.s.market.mailbox : a.mine.mailbox)?.mats[mat] ?? 0);
const expire = (g: Game) => inRealm(g, () => expireOrders(g.s.market, g.settlement, g.now + AGENT_ORDER_TTL + 5));

// ---------------------------------------------------------------- the order book with owners

describe("QA S3.4: main's indexed book with owners who leave", () => {
  const M = 'log_ash';
  interface Plain { id: number; owner: string; side: 'buy' | 'sell'; price: number; qty: number; created: number }
  /** The book as its rules say it (no index): best price, then first in the book; never one's own. */
  class Model {
    orders: Plain[] = [];
    fills: string[] = [];
    place(id: number, owner: string, side: 'buy' | 'sell', price: number, qty: number, created: number) {
      let left = qty;
      while (left > 0) {
        let best: Plain | undefined;
        for (const o of this.orders) {
          if (o.side === side || o.owner === owner || (side === 'buy' ? o.price > price : o.price < price)) continue;
          if (!best || (side === 'buy' ? o.price < best.price : o.price > best.price)) best = o;
        }
        if (!best) break;
        const q = Math.min(left, best.qty);
        this.fills.push(`${side === 'buy' ? owner : best.owner}<${side === 'buy' ? best.owner : owner} ${q}@${best.price}`);
        best.qty -= q;
        left -= q;
        if (!best.qty) this.orders.splice(this.orders.indexOf(best), 1);
      }
      if (left > 0) this.orders.push({ id, owner, side, price, qty: left, created });
    }
    drop(test: (o: Plain) => boolean) {
      this.orders = this.orders.filter((o) => !test(o));
    }
  }
  const plain = (o: Order): Plain => ({ id: o.id, owner: o.owner, side: o.side, price: o.price, qty: o.qty, created: o.created });
  const book = (g: Game) => g.s.market.orders.filter((o) => o.mat === M).map(plain);
  /** Every trade of `M`, as the model writes it. */
  const trades = (g: Game) => {
    const out: string[] = [];
    const was = g.settlement.onTrade;
    g.settlement.onTrade = (m, p, q, b, s) => (m === M && out.push(`${b}<${s} ${q}@${p}`), was?.(m, p, q, b, s));
    return out;
  };

  it('5,000 asks of one player who leaves, ties with two others: nothing of theirs expires or changes owner or age, nobody else cancels one, fills keep price then place and wait in the mail, and 700 cancels in the middle of the book leave exactly the rest', () => {
    let g = fresh();
    noAgents(g);
    clearBook(g, M);
    const a = g.actor;
    let b = second(g);
    const c = second(g, 'Cara');
    const w = g.s.agents[0];
    purse(g, a, 0, { [M]: 900 });
    purse(g, b, 0, { [M]: 9000 });
    purse(g, c, 0, { [M]: 900 });
    stock(w, 0, { [M]: 900 });
    const model = new Model();
    const ask = (p: Actor, price: number, qty: number) => {
      const id = g.s.market.nextId;
      expect(as(g, p, () => marketSell(g, M, price, qty))).toEqual([0, qty]);
      model.place(id, p.ref, 'sell', price, qty, g.now);
    };
    const r = new RNG(41);
    for (let i = 0; i < 5000; i++) {
      if (i % 50 === 0) g.s.time += 1;
      ask(b, 5 + (i % 7) / 2, r.int(1, 2));
      if (i % 25 === 3) ask(a, 5 + (i % 3) / 2, 1);
      if (i % 25 === 7) ask(c, 5 + (i % 3) / 2, 1);
      if (i % 25 === 11) {
        const id = g.s.market.nextId;
        w.bag[M]--;
        placeOrder(g.s.market, g.settlement, g.now, w.id, 'sell', M, 5.5, 1, true);
        model.place(id, w.id, 'sell', 5.5, 1, g.now);
      }
    }
    expect(book(g)).toEqual(model.orders);
    const total = () => [a, b, c].reduce((n, p) => n + (g.roster.includes(p) ? owned(g, p, M) : 0), 0) + (w.bag[M] ?? 0) + book(g).reduce((n, o) => n + o.qty, 0) + (g.s.market.away?.[b.ref]?.mats[M] ?? 0);
    const units = total();
    const mineB = g.s.market.orders.filter((o) => o.owner === b.ref);
    expect(mineB.length).toBe(5000);
    let doc = leave(g, b);
    const bags = countMat(doc.ch.inv, M);

    // hours pass: only the adventurer's own go
    g.s.time += AGENT_ORDER_TTL * 5;
    expect(inRealm(g, () => expireOrders(g.s.market, g.settlement, g.now)).filter((o) => o.mat === M).every((o) => o.owner === w.id)).toBe(true);
    model.drop((o) => o.owner === w.id);
    expect(book(g)).toEqual(model.orders);
    expect(inRealm(g, () => expireOrders(g.s.market, g.settlement, g.now))).toEqual([]);
    expect(ordersBy(g.s.market, b.ref).length).toBe(5000);
    expect(ordersBy(g.s.market, b.ref).every((o, i) => o === mineB[i])).toBe(true);

    // nobody else's to cancel, by the function or through the op
    for (const o of mineB.filter((_, i) => i % 617 === 0))
      for (const p of [a, c]) {
        expect(as(g, p, () => cancelMyOrder(g, o.id))).toBe(false);
        expect(as(g, p, () => act(g, 'cancelMyOrder', ...(opArgs(OPS.cancelMyOrder as OpDef, [o.id], g) as [number])))).toBe(false);
      }
    expect(book(g)).toEqual(model.orders);

    // a sweep of 1,500 units across several prices, b away: the model's fills, one by one; b's part waits, taxed once
    const seen = trades(g);
    model.fills = [];
    w.gold = 6 * 1500;
    const d0 = drift(g);
    w.gold = 0; // (the escrow leaves the purse)
    placeOrder(g.s.market, g.settlement, g.now, w.id, 'buy', M, 6, 1500, false);
    const d1 = drift(g);
    model.place(0, w.id, 'buy', 6, 1500, g.now);
    model.drop((o) => o.id === 0);
    expect(seen).toEqual(model.fills);
    expect(new Set(seen.map((t) => t.replace(/ .*/, ''))).size).toBe(3); // (all three players sold)
    expect(book(g)).toEqual(model.orders);
    const owed = seen.filter((t) => t.includes(`<${b.ref} `)).reduce((n, t) => n + Number(t.match(/ (\d+)@/)![1]) * Number(t.split('@')[1]) * (1 - MARKET_TAX), 0);
    expect(g.s.market.away![b.ref].gold).toBeCloseTo(owed, 6);
    expect(d1).toBeCloseTo(d0, 5);

    // the realm restarts with all of it, then b comes back and cancels 700 from the middle, in a shuffled order
    g = load(g);
    noAgents(g);
    expect(book(g)).toEqual(model.orders);
    b = rejoin(g, doc);
    expect(charOf(g, b).gold).toBeCloseTo(owed, 6);
    expect(g.s.market.away).toBeUndefined();
    const left = model.orders.filter((o) => o.owner === b.ref);
    const pick = left.slice(left.length / 2 - 500, left.length / 2 + 500).filter((_, i) => i % 10 < 7).sort((x, y) => ((x.id * 7919) % 1009) - ((y.id * 7919) % 1009));
    expect(pick.length).toBe(700);
    for (const o of pick) expect(as(g, b, () => [cancelMyOrder(g, o.id), cancelMyOrder(g, o.id)])).toEqual([true, false]);
    const gone = new Set(pick.map((o) => o.id));
    model.drop((o) => gone.has(o.id));
    expect(book(g)).toEqual(model.orders);
    expect(ordersFor(g.s.market, M).map(plain)).toEqual(model.orders);
    expect(owned(g, b, M)).toBe(bags + pick.reduce((n, o) => n + o.qty, 0));

    // and the book still sells in the same order after the gaps closed, b gone again
    doc = leave(g, b);
    const seen2 = trades(g);
    model.fills = [];
    const w2 = g.s.agents[0];
    w2.gold = 7 * 2000;
    placeOrder(g.s.market, g.settlement, g.now, w2.id, 'buy', M, 7, 2000, false);
    model.place(0, w2.id, 'buy', 7, 2000, g.now);
    model.drop((o) => o.id === 0);
    expect(seen2).toEqual(model.fills);
    expect(book(g)).toEqual(model.orders);
    b = rejoin(g, doc);
    // (a's goods are in the loaded save; c left with the restart: their own bags are counted from their document)
    expect(owned(g, g.actor, M) + owned(g, b, M) + owned2(c) + (w2.bag[M] ?? 0) + book(g).reduce((n, o) => n + o.qty, 0)).toBe(units);
  }, 120_000);
  const owned2 = (c: Actor) => countMat(c.ch.inv, 'log_ash') + (c.mine.mailbox?.mats.log_ash ?? 0);

  it('a big book worked at random by three players (two coming and going) and six adventurers, equal prices everywhere: every trade, every place in the book, every age is the plain model\'s; coin and goods agree at each step', () => {
    const g = fresh();
    noAgents(g);
    clearBook(g, M);
    const r = new RNG(77);
    const ps: { a: Actor | null; doc: Away | null; ref: string }[] = [g.actor, second(g), second(g, 'Cara')].map((a) => ({ a, doc: null, ref: a.ref }));
    const ws = g.s.agents.slice(0, 6);
    for (const p of ps) purse(g, p.a!, 1e6, { [M]: 9000 });
    for (const w of ws) stock(w, 1e6, { [M]: 9000 });
    const model = new Model();
    const seen = trades(g);
    const S = g.settlement;
    const m = g.s.market;
    const agentPlace = (w: (typeof ws)[number], side: 'buy' | 'sell', price: number, qty: number) => {
      if (side === 'buy') w.gold -= price * qty;
      else w.bag[M] -= qty;
      const id = m.nextId;
      placeOrder(m, S, g.now, w.id, side, M, price, qty, true);
      model.place(id, w.id, side, price, qty, g.now);
    };
    // 2,000 resting orders that never cross, so the index's binary search is on from the start (1,024 and over)
    for (let i = 0; i < 2000; i++) agentPlace(ws[i % 6], i % 2 ? 'buy' : 'sell', i % 2 ? 3 + (i % 5) / 2 : 9 + (i % 5) / 2, 1);
    const docs = (f: (d: Away) => number) => ps.reduce((n, p) => n + (p.doc ? f(p.doc) : 0), 0);
    const units = () => g.roster.reduce((n, a) => n + owned(g, a, M), 0) + docs((d) => countMat(d.ch.inv, M)) + ws.reduce((n, w) => n + w.bag[M], 0) + m.orders.filter((o) => o.mat === M && o.side === 'sell').reduce((n, o) => n + o.qty, 0) + Object.values(m.away ?? {}).reduce((n, x) => n + (x.mats[M] ?? 0), 0);
    const u0 = units();
    const d0 = drift(g) + docs((d) => d.ch.gold);
    const count: Record<string, number> = {};
    for (let step = 0; step < 6000; step++) {
      g.s.time += r.range(0, 2);
      const k = r.next();
      const p = r.pick(ps);
      let what = '';
      if (k < 0.3 && p.a) {
        what = 'player';
        const side = r.chance(0.5) ? 'buy' : 'sell';
        const [price, qty, id] = [4 + r.int(0, 10) / 2, r.int(1, 6), m.nextId];
        as(g, p.a, () => (side === 'buy' ? marketBuy(g, M, price, qty) : marketSell(g, M, price, qty)));
        model.place(id, p.ref, side, price, qty, g.now);
      } else if (k < 0.72) (what = 'agent'), agentPlace(r.pick(ws), r.chance(0.5) ? 'buy' : 'sell', 4 + r.int(0, 10) / 2, r.int(1, 4));
      else if (k < 0.8) {
        what = 'cancel';
        const o = m.orders.filter((x) => x.mat === M)[r.int(0, model.orders.length - 1)];
        const done = p.a ? as(g, p.a, () => cancelMyOrder(g, o.id)) : false;
        expect(done).toBe(!!p.a && o.owner === p.ref);
        if (!done && ws.some((w) => w.id === o.owner)) expect(cancelOrder(m, S, o.id)).toBe(true), model.drop((x) => x.id === o.id);
        if (done) model.drop((x) => x.id === o.id);
      } else if (k < 0.86) {
        what = 'batch';
        // (an adventurer takes their stale orders down in one go, as sim.ts does; the goods and gold come back to them)
        const w = r.pick(ws);
        const os = ordersBy(m, w.id).filter(() => r.chance(0.2));
        takeOrders(m, os);
        for (const o of os) o.side === 'buy' ? S.credit(w.id, o.price * o.qty, 'refund') : S.giveMat(w.id, M, o.qty);
        const ids = new Set(os.map((o) => o.id));
        model.drop((o) => ids.has(o.id));
      } else if (k < 0.98) {
        if (p.ref === 'player') continue;
        what = 'door';
        if (p.a) (p.doc = leave(g, p.a)), (p.a = null);
        else (p.a = rejoin(g, p.doc!)), (p.doc = null);
      } else {
        what = 'expire';
        if (r.chance(0.3)) g.s.time += 700;
        const old = inRealm(g, () => expireOrders(m, S, g.now)).filter((o) => o.mat === M);
        model.drop((o) => o.owner.startsWith('a') && g.now - o.created > AGENT_ORDER_TTL);
        expect(old.every((o) => o.owner.startsWith('a'))).toBe(true);
        if (old.length) count.old = (count.old ?? 0) + 1;
      }
      count[what] = (count[what] ?? 0) + 1;
      if (seen.length !== model.fills.length || step % 20 === 0) expect(seen, `step ${step} ${what}`).toEqual(model.fills);
      if (step % 20 === 0) {
        expect(m.orders.filter((o) => o.mat === M).map(plain), `step ${step} ${what}`).toEqual(model.orders);
        expect(units(), `step ${step}`).toBe(u0);
        expect(drift(g) + docs((d) => d.ch.gold), `step ${step}`).toBeCloseTo(d0, 3);
      }
    }
    expect(book(g)).toEqual(model.orders);
    expect(seen).toEqual(model.fills);
    for (const what of ['player', 'agent', 'cancel', 'batch', 'door', 'expire', 'old']) expect(count[what] ?? 0, what).toBeGreaterThan(5);
    // (trades between two players, one of them away, did happen)
    expect(seen.some((t) => /^(player|p:\w+)<(player|p:\w+) /.test(t))).toBe(true);
  }, 120_000);
});

// ---- solo: only what the base has too (the pins were printed there) ----
const FIXED = 1797000000000;
const packedV1: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);

/** A solo Game on `s` with seeded rolls; every line and toast goes to `log`. */
function solo(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3414);
  g.r = new RNG(3414);
  g.wallClock = () => FIXED;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string; kind: string }) => log.push(`${m.kind}|${m.from}|${m.text}`));
  g.on('toast', (t: string) => log.push(`!${t}`));
  return g;
}
const reloadOf = (g: Game, log: string[], edit: (raw: any) => void = () => {}) => {
  const raw = JSON.parse(saveJson(g.s));
  edit(raw);
  return solo(migrate(raw), log);
};
/** The next scheduled wagon bound for zone `z`, by the clock. */
function soloMuster(g: Game, z: number): Caravan {
  const rt = caravanRuntime(g);
  let slot = Math.max(rt.done, Math.floor(g.now / CV_SLOT)) + 1;
  while (slotZone(slot) !== z) slot++;
  g.s.time = slotStart(g.s.seed, slot) - 0.1;
  rt.done = slot - 1;
  g.update(0.2);
  return activeCaravan(g)!;
}
function soloWalk(g: Game, cv: Caravan, until: (cv: Caravan) => boolean = () => false) {
  for (let i = 0; i < 4000 && activeCaravan(g) === cv && !until(cv); i++) {
    cv.hp = cv.maxHp;
    g.p.x = cv.x + 0.6;
    g.p.y = cv.y;
    g.p.hp = g.stats.maxHp;
    g.update(0.25);
  }
}
/** The solo player sends a wagon of their own. */
function soloSend(g: Game): Caravan {
  const slot = Math.floor(g.now / CV_SLOT) + 2;
  g.s.time = slot * CV_SLOT + 2;
  caravanRuntime(g).done = slot;
  for (const m of MATERIALS) if (m.tier === 1 && m.baseValue > 0) placeOrder(g.s.market, g.settlement, g.now, g.s.agents[0].id, 'sell', m.id, Math.max(0.1, m.baseValue * 0.4), 30);
  g.p.gold = 5000;
  const cv = sponsorCaravan(g, cargoChoices(g)[0].mat);
  if (typeof cv === 'string') throw new Error(cv);
  return cv;
}
/** What a save made at that moment is loaded, played, saved and loaded again as: a hash of the whole save and of every line, at each step. */
const SOLO_SHAPES: Record<string, (g: Game, log: string[]) => Game> = {
  mustering: (g, log) => (soloMuster(g, 1), reloadOf(g, log)),
  'on the road': (g, log) => (soloWalk(g, soloMuster(g, 2), (c) => c.phase === 'out' && c.i > 10), reloadOf(g, log)),
  plundered: (g, log) => {
    const cv = soloMuster(g, 1);
    soloWalk(g, cv, (c) => c.phase === 'out' && c.i > 12);
    cv.hp = 0;
    g.update(0.1);
    return reloadOf(g, log);
  },
  'own wagon mustering': (g, log) => (soloSend(g), reloadOf(g, log)),
  'own wagon on the road': (g, log) => (soloWalk(g, soloSend(g), (c) => c.phase === 'out' && c.i > 10), reloadOf(g, log)),
  'own crates on the book': (g, log) => (soloWalk(g, soloSend(g), (c) => c.phase === 'back'), reloadOf(g, log)),
  'own crates past their time': (g, log) => (soloWalk(g, soloSend(g), (c) => c.phase === 'back'), reloadOf(g, log, (raw) => void (raw.time += 90000))),
  'no counters': (g, log) => (soloWalk(g, soloSend(g), (c) => c.phase === 'back'), reloadOf(g, log, (raw) => void (delete raw.player.stats.sponsored, delete raw.player.stats.sponsorGold, delete raw.player.stats.caravans))),
  ...Object.fromEntries(
    ([null, 'hide', [], {}, { mat: 'hide' }, { mat: 'nope', qty: 4 }, { mat: 'hide', qty: 0 }, { mat: 'hide', qty: '5' }, { mat: 'hide', qty: 2.7 }, { mat: 'hide', qty: -3 }, { mat: 'hide', qty: 1e6 }] as unknown[]).map((v) => [
      `cargo ${JSON.stringify(v)}`,
      (g: Game, log: string[]) => reloadOf(g, log, (raw) => void (raw.sponsorCargo = v)),
    ]),
  ),
};
/** One shape's checkpoints. `whole`: the entire save (moved by any later change to the sim), else the caravans' own state. */
function soloRun(name: string, whole: boolean): string {
  const first: string[] = [];
  let g = solo(migrate(JSON.parse(unpackSave(packedV1))), first);
  ensureOutpost(g.s).found.push(OUTPOST_ID, SCORCH_ID);
  const log: string[] = [];
  g = SOLO_SHAPES[name](g, log);
  const marks: string[] = [];
  const mine = (o: { owner: string }) => ['sponsor', 'caravan', 'scorchcv'].includes(o.owner);
  const mark = () => {
    const s = g.s;
    const part = [Math.round(s.player.gold * 100), s.player.inv, s.player.stats.caravans, s.player.stats.sponsored, s.player.stats.sponsorGold, s.sponsorCargo === undefined ? 'none' : s.sponsorCargo, s.market.mailbox, s.market.orders.filter(mine), Object.keys(s.market).sort()];
    marks.push(sha1((whole ? saveJson(s) : JSON.stringify(part)) + (whole ? log.join('\n') : log.filter((l) => /caravan|cargo/i.test(l) && !l.startsWith('world|')).join('\n'))));
  };
  mark();
  g.update(0.1);
  mark();
  for (let i = 0; i < 100; i++) g.update(0.1);
  mark();
  const cv = soloMuster(g, 1);
  soloWalk(g, cv, (c) => c.phase === 'out' && c.i > 6);
  Object.assign(cv, { phase: 'back', i: 2, sprung: cv.ambushes.length, raiders: [], x: cv.route[3][0] + 0.5, y: cv.route[3][1] + 0.5 });
  soloWalk(g, cv);
  mark();
  g = reloadOf(g, log);
  g.update(0.1);
  mark();
  if (whole) {
    g.sim.catchUp(3600);
    mark();
    for (let i = 0; i < 100; i++) g.update(0.1);
    mark();
  }
  return marks.join(' ');
}
// printed on 95640fc (main before S3.4): [the caravans' own state, the whole save]; never re-pin the first to pass
const SOLO_PINS: Record<string, [string, string]> = {
  'mustering': ['2eab62649890 5301d0fbc7bb 5301d0fbc7bb 864b5791b5ff b5b4958b3d17', '69491b18d208 2c7721715121 c8e33c2c1d75 92156dcb4d8c 0d1d3e42ce80 92e4c30b1288 dc8847c25fe4'],
  'on the road': ['2eab62649890 2eab62649890 2eab62649890 a0264897fb22 a0264897fb22', '72ccef742e1f 33abe61d6bcd 4b3d9fd58b70 1012fd268adb 3d441fe336ea 17095f86663e bd988c71da79'],
  'plundered': ['2eab62649890 2eab62649890 2eab62649890 a49774bd8c39 a49774bd8c39', 'd3fcd616fc76 63cfb3915211 7dafbb848680 fe410bd1843c aafd83de7c71 3dffd73670ec b387b2baad57'],
  'own wagon mustering': ['b431ccf45a7e 63dcd13289c7 63dcd13289c7 7df970b5bb09 7df970b5bb09', 'a1cc5985d2d1 e20205ef14f5 dd47b9f962b0 48205159a0f7 995a43bd4039 141ed6519da9 e0e3ccee62aa'],
  'own wagon on the road': ['b431ccf45a7e 63dcd13289c7 63dcd13289c7 d7d464296673 d7d464296673', 'aba8445ec2af c69bf361e948 428ce21050d6 d4c0688531ee 0fbbdc280636 ba55bb79e2d4 f85c895bbf89'],
  'own crates on the book': ['9c90409a1d91 9c90409a1d91 9c90409a1d91 f21b7f7baefd f21b7f7baefd', '52b54ab86d9b 269f0024ee87 0dea41de06ca 0d1a73ca6c08 e7ccbcffc76a 3c9be6e0b68b 7f7a12dd1e7e'],
  'own crates past their time': ['9c90409a1d91 a120ede40c34 a120ede40c34 5eb5b50c1b36 5eb5b50c1b36', '319cc140436d 8a7c6b96e0f3 84847d6c3161 07332cfc05d2 60f7b25a6c56 20895510f637 a2dbae08c265'],
  'no counters': ['87a8065ec6fe 87a8065ec6fe 87a8065ec6fe 015e71157359 015e71157359', 'e10a0d347094 5e362da0526d a80e44fab92a 013bb72d0ece 06cbe5ad795c bdb4fe155254 79fd0f50ea01'],
  'cargo null': ['c5513ac6e5c5 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '2e667ee9174e 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo "hide"': ['7b13d6428aa4 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '0b6c5c5123c7 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo []': ['58ae175bf8e2 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '03734ecf9e63 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo {}': ['b41ab53a3259 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', 'be64d1725719 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo {"mat":"hide"}': ['18329474b15b 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '067323248b5a 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo {"mat":"nope","qty":4}': ['72b0ebea3cf1 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '73d5127b581c 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo {"mat":"hide","qty":0}': ['0d360a74e7fd 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '7c5a3620ac4f 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo {"mat":"hide","qty":"5"}': ['215dd11e080e 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '3ae9422940b6 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo {"mat":"hide","qty":2.7}': ['586a55c2ab2f 20b8288bbfa0 20b8288bbfa0 5ba99088d383 5ba99088d383', '0a7d948b6fb3 a44934f6da7f 8bcea3159a57 46c75b158640 ebc9916bd076 04fac28b4da5 d3bec4bf30a9'],
  'cargo {"mat":"hide","qty":-3}': ['1043c1f35085 2eab62649890 2eab62649890 023d9f6d4bf7 023d9f6d4bf7', '2f04244e34f9 1aef43217440 83c8611e4fd7 78dea5f3892c 316ea7443dec 5d1972c5d11d f0d27afa426c'],
  'cargo {"mat":"hide","qty":1000000}': ['d51c4d565328 c301d301103d c301d301103d 1df8ad747697 1df8ad747697', 'f62eb74c0055 6abf52c117c8 17c88374769b 7bb312f28fc5 a97dad7efbe4 fce3f9e45376 c6a922668cdd'],
};
describe('QA S3.4c: a solo save is the base\'s, whatever its caravan was doing', () => {
  it('each shape loaded, played, a wagon guarded home, saved and loaded: the same purse, counters, cargo, crates, mailbox and lines at each checkpoint (S34C_LIVE=1: the same whole save, an hour away included)', () => {
    const got: Record<string, string> = {};
    const want: Record<string, string> = {};
    for (const k of Object.keys(SOLO_SHAPES)) {
      rnd = 99;
      got[k] = soloRun(k, false);
      want[k] = SOLO_PINS[k][0];
      if (!process.env.S34C_LIVE) continue;
      rnd = 99;
      got[`${k}, whole`] = soloRun(k, true);
      want[`${k}, whole`] = SOLO_PINS[k][1];
    }
    expect(got).toEqual(want);
    expect(Object.keys(SOLO_PINS)).toEqual(Object.keys(SOLO_SHAPES));
  }, 300_000);
});

// ---------------------------------------------------------------- every order round one wagon

describe('QA S3.4c: every order of leaving, joining, saving and ending round one wagon', () => {
  /** `x` is told something the trip's end says to a guard or a sponsor. */
  const END = /[Yy]our caravan (reached|turned back|was plundered)|found no buyer|master pays you|the master left you/;
  type Kind = 'home' | 'lost out' | 'lost back' | 'turned';
  /** b pays for the wagon, c guards it (b too on odd scripts). Before each step b and c may leave or join, once or twice in the same tick. */
  function script(g0: Game, kind: Kind, bs: number[], cs: number[], n: number): Game {
    let g = g0;
    const what = `${kind} b${bs.join('')} c${cs.join('')} #${n}`;
    g.s.market.orders = [];
    g.loot = [];
    const who = { b: second(g) as Actor | null, c: second(g, 'Cara') as Actor | null };
    const doc: Record<'b' | 'c', Away | null> = { b: null, c: null };
    const refs = { b: 'p:Bryn', c: 'p:Cara' };
    for (const x of [g.actor, who.b!, who.c!]) purse(g, x, 0), off(g, x);
    found(who.b!);
    stockPost(g);
    const cv = send(g, who.b!);
    const { mat, qty, price } = cv.sponsor!;
    purse(g, who.b!, 0); // (from here on b's purse is what the trip brings)
    let said = heard(g);
    const all: Said = [];
    const out = () => (doc.b?.ch.gold ?? 0) + (doc.c?.ch.gold ?? 0);
    let d0 = drift(g);
    const paid0 = g.s.ledger.goldIn.caravan ?? 0;
    const doors = (i: number) => {
      for (const [k, t] of [['b', bs[i]], ['c', cs[i]]] as ['b' | 'c', number][])
        for (let j = 0; j < t; j++) {
          if (who[k]) (doc[k] = leave(g, who[k]!)), (who[k] = null);
          else (who[k] = rejoin(g, doc[k]!)), (doc[k] = null), off(g, who[k]!);
        }
      expect(drift(g) + out(), `${what} doors ${i}`).toBeCloseTo(d0, 5);
    };
    doors(0);
    roll(g, cv, [], (c) => c.phase === 'out');
    doors(1);
    let sold = 0;
    if (kind === 'home' || kind === 'lost back') {
      nearEnd(cv);
      roll(g, cv, [], (c) => c.phase === 'trade');
      expect(g.s.sponsorCargo, what).toBeUndefined();
      doors(2);
      sold = buyCargo(g, cv, 2);
      d0 += 1e4;
      expect(sold, what).toBe(2);
      doors(3);
      expire(g);
    } else doors(2), doors(3);
    if (kind === 'lost out' || kind === 'lost back') cv.hp = 0;
    else {
      cv.turned = kind === 'turned';
      nearHome(cv);
      cv.rolled = 1000;
      cv.pNear = n % 2 ? { [refs.c]: 1000, [refs.b]: 500 } : { [refs.c]: 1000 };
    }
    doors(4);
    roll(g, cv, []);
    expect(activeCaravan(g), what).toBeNull();
    // the realm may restart before they come back (nobody is in it then but the first player)
    if (n % 3 === 0) {
      for (const k of ['b', 'c'] as const) if (who[k]) (doc[k] = leave(g, who[k]!)), (who[k] = null);
      all.push(...said);
      g = load(g);
      noAgents(g);
      said = heard(g);
    }
    for (const k of ['b', 'c'] as const) for (let j = 0; j < 3; j++) who[k] ? j && ((doc[k] = leave(g, who[k]!)), (who[k] = null)) : ((who[k] = rejoin(g, doc[k]!)), (doc[k] = null));
    all.push(...said);
    expect(drift(g), what).toBeCloseTo(d0, 5);
    expect(g.s.market.away, what).toBeUndefined();
    expect(g.s.sponsorCargo, what).toBeUndefined();

    const b = who.b!;
    const c = who.c!;
    const lines = (ref: string) => all.filter((l) => l.ref === ref && END.test(l.text)).map((l) => l.text);
    const pay = (t: string) => Number(t.match(/(?:pays|left) you (\d+)g/)?.[1] ?? 0);
    const [lb, lc] = [lines(b.ref), lines(c.ref)];
    // c: their guard's share, once, with goods and counter only when it came home whole
    const arrived = kind === 'home' || kind === 'turned';
    expect(lc.length, what).toBe(arrived ? 1 : 0);
    expect(charOf(g, c).gold, what).toBe(arrived ? pay(lc[0]) : 0);
    expect(charOf(g, c).stats.caravans ?? 0, what).toBe(kind === 'home' ? 1 : 0);
    const good = cv.goods[cv.slot % cv.goods.length];
    expect(owned(g, c, good), what).toBe(kind === 'home' ? guardGoods(cv.zone) : 0);
    // b: the wagon's end once, the crates that are left once, the sales; their own guard's share too if they walked
    const ends = lb.filter((t) => /caravan (reached|turned back|was plundered)/.test(t));
    const guard = arrived && n % 2 === 1;
    expect(ends.length, what).toBe(kind === 'lost back' ? 2 : 1);
    expect(ends[0], what).toMatch(kind === 'turned' ? /turned back short/ : kind === 'lost out' ? /its cargo and the fee are lost/ : /reached/);
    if (kind === 'lost back') expect(ends[1], what).toMatch(/already on the factor's book/);
    const mine = lb.filter((t) => /master (pays|left) you/.test(t));
    expect(mine.length, what).toBe(guard ? 1 : 0);
    expect(charOf(g, b).gold, what).toBeCloseTo(price * sold * (1 - MARKET_TAX) * SPONSOR_SHARE + (guard ? pay(mine[0]) : 0), 5);
    expect(owned(g, b, mat), what).toBe(kind === 'lost out' ? 0 : qty - sold);
    expect(lb.filter((t) => t.includes('found no buyer')).length, what).toBeLessThanOrEqual(1);
    expect(charOf(g, b).stats.sponsored ?? 0, what).toBe(sold ? 1 : 0);
    // the first player hears of none of it; every coin of guards' pay is one of the lines
    expect(lines(g.actor.ref), what).toEqual([]);
    expect((g.s.ledger.goldIn.caravan ?? 0) - paid0, what).toBe([...lb, ...lc].reduce((t, l) => t + pay(l), 0));
    // the realm's lines, once each
    const realm = (re: RegExp) => all.filter((l) => re.test(l.text)).length;
    expect([realm(/^The caravan has reached /), realm(/^The caravan has been plundered /), realm(/^The caravan limps back/)], what).toEqual([sold ? 1 : 0, arrived ? 0 : 1, kind === 'turned' ? 1 : 0]);
    for (const x of [b, c]) g.removeActor(x.id);
    return g;
  }

  it('324 scripts (four ends; b stays, leaves or joins, or does both in one tick, before four of the steps; c in step with the number): pay, sales, crates, counters and lines are theirs exactly once, coin agrees at every door', () => {
    let g = fresh();
    noAgents(g);
    let n = 0;
    const kinds: Kind[] = ['home', 'lost out', 'lost back', 'turned'];
    for (const kind of kinds)
      for (let k = 0; k < 81; k++) {
        const t = [k % 3, ((k / 3) | 0) % 3, ((k / 9) | 0) % 3, ((k / 27) | 0) % 3];
        // five gaps: the one before the end takes b's fourth choice, the one before the muster its first
        const bs = [t[0], t[1], n % 2, t[2], t[3]];
        const h = (n * 2654435761) >>> 0;
        const cs = [h % 3, (h >>> 4) % 3, (h >>> 8) % 3, (h >>> 12) % 3, (h >>> 16) % 3];
        g = script(g, kind, bs, cs, n++);
        for (const x of [...g.roster]) if (x !== g.actor) g.removeActor(x.id);
        (g.loot = []), noAgents(g);
      }
    expect(n).toBe(324);
  }, 240_000);

  it('the realm saved in each phase of a wagon of theirs: the crates are on the book or given back, never both; whoever is first to act after the load, the sponsor alone gets them, once', () => {
    for (const phase of ['muster', 'out', 'trade', 'back'] as const)
      for (const away of [false, true])
        for (const joinFirst of [false, true]) {
          let g = fresh();
          noAgents(g);
          const b = second(g);
          purse(g, g.actor, 0);
          off(g, g.actor), off(g, b);
          found(b);
          stockPost(g);
          const cv = send(g, b);
          purse(g, b, 0);
          const { mat, qty } = cv.sponsor!;
          let doc = away ? leave(g, b) : null;
          if (phase === 'trade' || phase === 'back') nearEnd(cv);
          roll(g, cv, [], (c) => c.phase === phase);
          expect(cv.phase).toBe(phase);
          doc ??= leave(g, b);
          const what = `${phase} ${away} ${joinFirst}`;
          g = load(g);
          noAgents(g);
          const said = heard(g);
          let x = joinFirst ? rejoin(g, doc) : null;
          tick(g);
          tick(g);
          x ??= rejoin(g, doc);
          const back = phase === 'muster' || phase === 'out';
          const onBook = g.s.market.orders.filter((o) => o.owner === sponsorOwner(x!.ref)).reduce((n, o) => n + o.qty, 0);
          expect([owned(g, x, mat), onBook, owned(g, g.actor, mat)], what).toEqual(back ? [qty, 0, 0] : [0, qty, 0]);
          expect(said.filter((l) => l.text === CARAVAN_SAID.returned(true, OUTPOST_SHORT, `${qty} ${MAT[mat].name}`)).map((l) => l.ref), what).toEqual(back ? [x.ref] : []);
          expect([g.s.sponsorCargo, g.s.market.away, activeCaravan(g)], what).toEqual([undefined, undefined, null]);
          // (loaded again: nothing comes twice)
          const h = load(g);
          tick(h);
          expect([h.s.sponsorCargo, h.s.market.away]).toEqual([undefined, undefined]);
        }
  }, 120_000);
});

// ---------------------------------------------------------------- odd refs, damaged records

describe('QA S3.4c: odd refs and damaged records', () => {
  it("players called constructor, __proto__, sponsor and player (refs 'p:...') guard and sponsor like anyone, here and away; a bare 'constructor' or '__proto__' is no player: no share, no mail, no pay", () => {
    for (const name of ['constructor', '__proto__', 'sponsor', 'player', 'toString', '', 'a:b']) {
      let g = fresh();
      noAgents(g);
      const b = g.addActor(`id-${name}`, `p:${name}`, newGame(name || 'Nameless', SEED).player);
      purse(g, b, 0);
      purse(g, g.actor, 0);
      off(g, g.actor), off(g, b);
      found(b);
      stockPost(g);
      const cv = send(g, b);
      purse(g, b, 0);
      const { mat, qty, price } = cv.sponsor!;
      const doc = leave(g, b);
      nearEnd(cv);
      roll(g, cv, [], (c) => c.phase === 'trade');
      expect(buyCargo(g, cv, 1)).toBe(1);
      nearHome(cv);
      Object.assign(cv, { rolled: 1000, pNear: Object.fromEntries([[b.ref, 1000]]) });
      raider(g, cv, { constructor: 5, a1: 5 }).contrib.set('__proto__', 5);
      expect(shareRefs(g, cv)).toEqual(['player', b.ref]);
      roll(g, cv, []);
      expire(g);
      expect(Object.keys(g.s.market.away!)).toEqual([b.ref]);
      g = load(g);
      const x = rejoin(g, doc);
      const c = charOf(g, x);
      expect([c.stats.caravans, c.stats.sponsored], name).toEqual([1, 1]);
      expect(owned(g, x, mat), name).toBe(qty - 1);
      expect(c.gold, name).toBeGreaterThan(price * (1 - MARKET_TAX) * SPONSOR_SHARE);
      expect([g.p.gold, g.s.market.away], name).toEqual([0, undefined]);
    }
    const g = fresh();
    for (const ref of ['constructor', '__proto__', 'sponsor', 'sponsor:p:Bryn', 'caravan']) expect(() => g.addActor(ref, ref, newGame('X', SEED).player), ref).toThrow();
    const d0 = drift(g);
    for (const owner of ['constructor', '__proto__', 'sponsor:', 'sponsor:constructor', 'sponsor:__proto__', 'sponsor:a1', 'sponsor:sponsor']) inRealm(g, () => (g.credit(owner, 50, 'market sale'), g.giveMat(owner, 'hide', 5)));
    expect(g.s.market.away).toBeUndefined();
    expect(drift(g)).toBeCloseTo(d0, 6);
    expect(({} as Record<string, unknown>).gold).toBeUndefined();
  }, 60_000);

  it('sponsorCargo.by of any shape: a player\'s ref gets the crates, anything else is the solo player\'s, as before S3.4c', () => {
    for (const by of [undefined, null, 7, '', 'a1', 'constructor', '__proto__', 'sponsor', ['p:Bryn'], { ref: 'p:Bryn' }, 'player', 'p:Bryn', 'p:__proto__']) {
      const g0 = fresh();
      purse(g0, g0.actor, 0);
      const raw = JSON.parse(saveJson(g0.s));
      raw.sponsorCargo = { mat: 'hide', qty: 6, by };
      const g = new Game(migrate(raw), SEED);
      noAgents(g);
      tick(g);
      const theirs = typeof by === 'string' && by.startsWith('p:');
      expect([owned(g, g.actor, 'hide'), g.s.sponsorCargo, theirs ? g.s.market.away![by].mats.hide : g.s.market.away], String(by)).toEqual([theirs ? 0 : 6, undefined, theirs ? 6 : undefined]);
    }
  });

  it('a damaged entry of the mail (each part of every wrong shape) with real news on top of it: never a throw, never a number that is not one, and what really came is counted, said and paid in full', () => {
    const junk = (): unknown[] => [undefined, null, 'x', '5', 7, -3, true, [], [null], ['x'], {}, { a: 1 }, NaN, 1e999];
    const g = fresh();
    noAgents(g);
    let b = second(g);
    for (const key of ['entry', 'away', 'gold', 'mats', 'items', 'sales', 'rep', 'notes', 'stats', 'stats.caravans', 'stats.sponsorGold', 'mats.hide'])
      for (const j of junk()) {
        const what = `${key} ${JSON.stringify(j)}`;
        const extra = key === 'away' && !!j && typeof j === 'object' && 'a' in j; // (a key that is nobody's stays)
        purse(g, b, 0);
        charOf(g, b).stats.caravans = 0;
        charOf(g, b).stats.sponsorGold = 0;
        const doc = leave(g, b);
        const entry: Record<string, unknown> = { gold: 0, mats: {}, items: [], sales: 0 };
        if (key === 'stats.caravans' || key === 'stats.sponsorGold') entry.stats = { [key.slice(6)]: j };
        else if (key === 'mats.hide') entry.mats = { hide: j };
        else if (key !== 'entry' && key !== 'away') entry[key] = j;
        g.s.market.away = (key === 'away' ? j : { [b.ref]: key === 'entry' ? j : entry }) as never;
        const said = heard(g);
        inRealm(g, () => {
          countFor(g, b.ref, 'caravans', 1);
          countFor(g, b.ref, 'sponsorGold', 2.5);
          tellFor(g, b.ref, 'The real line.');
          g.credit(b.ref, 10, 'caravan');
          g.giveMat(b.ref, 'hide', 2);
        });
        b = rejoin(g, doc);
        const p = charOf(g, b);
        const good = (k: string) => (key === k && typeof j === 'number' && j > 0 && Number.isFinite(j) ? j : 0);
        expect([p.gold, owned(g, b, 'hide')], what).toEqual([10 + good('gold'), 2 + good('mats.hide')]);
        expect([p.stats.caravans, p.stats.sponsorGold], what).toEqual([1 + good('stats.caravans'), 2.5 + good('stats.sponsorGold')]);
        expect(said.filter((l) => l.text === 'The real line.').map((l) => l.ref), what).toEqual([b.ref]);
        expect(g.s.market.away, what).toEqual(extra ? { a: 1 } : undefined);
        delete g.s.market.away;
      }
  });
});

// ---------------------------------------------------------------- attacks on coin and goods

describe('QA S3.4c: scripted attacks on coin and goods', () => {
  const op = (g: Game, a: Actor, n: 'sponsorCaravan' | 'cancelMyOrder' | 'marketBuy' | 'marketSell' | 'claimMailbox', ...args: unknown[]) =>
    as(g, a, () => {
      const ok = opArgs(OPS[n] as OpDef, args, g);
      return ok ? (act(g, n, ...(ok as never)) as unknown) : 'bad';
    });
  /** Three players far off, no adventurer about; b and c know the stockade; the book stocked. */
  function table() {
    const g = fresh();
    noAgents(g);
    const [a, b, c] = [g.actor, second(g), second(g, 'Cara')];
    for (const x of [a, b, c]) purse(g, x, 0), off(g, x);
    found(a, b, c);
    stockPost(g);
    return { g, a, b, c };
  }

  it('two sponsors in one tick, then the first again: one wagon, one fee, one load; the others keep every coin and good', () => {
    const { g, a, b, c } = table();
    for (const x of [a, b, c]) charOf(g, x).gold = 5000;
    const d0 = drift(g);
    const mat = as(g, b, () => cargoChoices(g)[0].mat);
    const fee0 = g.s.ledger.goldOut['caravan fee'] ?? 0;
    const cv = op(g, b, 'sponsorCaravan', mat) as Caravan;
    expect(typeof cv).toBe('object');
    expect([op(g, c, 'sponsorCaravan', mat), op(g, b, 'sponsorCaravan', mat), op(g, a, 'sponsorCaravan', mat)]).toEqual(['blocked', 'blocked', 'blocked']);
    expect([charOf(g, a).gold, charOf(g, c).gold]).toEqual([5000, 5000]);
    expect(charOf(g, b).gold).toBeCloseTo(5000 - sponsorFee() - cv.sponsor!.cost, 6);
    expect((g.s.ledger.goldOut['caravan fee'] ?? 0) - fee0).toBe(sponsorFee());
    expect([owned(g, a, mat), owned(g, b, mat), owned(g, c, mat)]).toEqual([0, 0, 0]);
    expect(cv.cargo).toEqual({ mat, qty: cv.sponsor!.qty });
    expect(drift(g)).toBeCloseTo(d0, 6);
    for (const bad of ['constructor', '__proto__', 'hide', '', 7, null]) expect(['bad', 'blocked', 'cargo']).toContain(op(g, c, 'sponsorCaravan', bad));
  });

  it("the wagon loads its sponsor's own asks, then they buy their own crates, and try to cancel them in the same tick: each turn costs them the cut, nothing is made; nobody (the sponsor either) takes a crate down as an order", () => {
    const { g, b, c } = table();
    g.s.market.orders = [];
    purse(g, b, 5000, { log_ash: 40 });
    purse(g, c, 5000);
    const base = MAT.log_ash.baseValue;
    op(g, b, 'marketSell', 'log_ash', Math.max(0.1, Math.round(base * 3) / 10), 40);
    const d0 = drift(g);
    const units = () => [b, c].reduce((n, x) => n + owned(g, x, 'log_ash'), 0) + g.s.market.orders.filter((o) => o.mat === 'log_ash' && o.side === 'sell').reduce((n, o) => n + o.qty, 0) + (activeCaravan(g)?.cargo?.qty ?? 0);
    expect(units()).toBe(40);
    const cv = op(g, b, 'sponsorCaravan', 'log_ash') as Caravan;
    expect(typeof cv).toBe('object');
    calm(cv);
    cv.sponsor!.price = 20;
    expect([units(), Math.abs(drift(g) - d0) < 1e-6]).toEqual([40, true]);
    nearEnd(cv);
    roll(g, cv, [], (x) => x.phase === 'trade');
    const crates = () => g.s.market.orders.find((o) => o.owner === sponsorOwner(b.ref))!;
    const id = crates().id;
    const gold = charOf(g, b).gold;
    for (const x of [b, c]) expect(op(g, x, 'cancelMyOrder', id)).toBe(false);
    // (their own plain asks are cheaper and are skipped: one never trades with oneself; the crates are another owner's)
    expect(op(g, b, 'marketBuy', 'log_ash', 20, 3)).toBe(3);
    for (const x of [b, c]) expect(op(g, x, 'cancelMyOrder', id)).toBe(false);
    expect(charOf(g, b).gold).toBeCloseTo(gold - 60 + 60 * (1 - MARKET_TAX) * SPONSOR_SHARE, 6);
    expect(units()).toBe(40);
    expect(drift(g)).toBeCloseTo(d0, 6);
    const left = crates().qty;
    expire(g);
    // expired twice, claimed twice: once
    expire(g);
    const before = countMat(charOf(g, b).inv, 'log_ash');
    expect(b.mine.mailbox!.mats.log_ash).toBe(left);
    op(g, b, 'claimMailbox'), op(g, b, 'claimMailbox');
    expect(countMat(charOf(g, b).inv, 'log_ash')).toBe(before + left);
    expect(units()).toBe(40);
    expect(drift(g)).toBeCloseTo(d0, 6);
  });

  it("a guard's share is paid once: they leave and come back in the tick before the gate, in the tick after, with the document of before it too, and stand at two trips' gates in a row", () => {
    const { g, a, b } = table();
    const old = leave(g, b);
    let x = rejoin(g, old);
    const said = heard(g);
    const cv = wagon(g, 1);
    nearHome(cv);
    Object.assign(cv, { rolled: 1000, pNear: { [x.ref]: 1000 } });
    x = rejoin(g, leave(g, x));
    x = rejoin(g, leave(g, x));
    const doc = leave(g, x);
    const L0 = g.s.ledger.goldIn.caravan ?? 0;
    roll(g, cv, []);
    const pay = (g.s.ledger.goldIn.caravan ?? 0) - L0;
    expect(pay).toBeGreaterThan(0);
    expect(g.s.market.away![x.ref].gold).toBe(pay);
    x = rejoin(g, doc);
    expect(charOf(g, x).gold).toBe(pay);
    x = rejoin(g, leave(g, x));
    expect([charOf(g, x).gold, charOf(g, x).stats.caravans]).toEqual([pay, 1]);
    // (the server always hands back the latest document; were it the old one, the mail is gone: not paid again)
    leave(g, x);
    x = rejoin(g, doc);
    expect(charOf(g, x).gold).toBe(doc.ch.gold);
    for (let i = 0; i < 40; i++) tick(g);
    expect((g.s.ledger.goldIn.caravan ?? 0) - L0).toBe(pay);
    expect(said.filter((l) => l.text.includes('the caravan you guarded')).map((l) => l.ref)).toEqual([x.ref]);
    // the next wagon knows nothing of the last one's shares
    const next = wagon(g, 1);
    expect([shareRefs(g, next).map((r) => playerShare(next, r)), next.pNear]).toEqual([[0, 0, 0], {}]);
    nearHome(next);
    roll(g, next, []);
    expect((g.s.ledger.goldIn.caravan ?? 0) - L0).toBe(pay);
    expect(charOf(g, a).gold).toBe(0);
  });

  it('three players at random over the sponsored wagon, its crates, the market and the door (b and c), the realm restarted now and then: coin follows the ledger at every step, no crate is lost but on the road, none doubled', () => {
    const r = new RNG(2026);
    let { g, a, b, c } = table();
    let ps: { a: Actor | null; doc: Away | null }[] = [{ a, doc: null }, { a: b, doc: null }, { a: c, doc: null }];
    for (const p of ps) charOf(g, p.a!).gold = 5000;
    // the goods a wagon can carry and no guard is given (not the fen's)
    const fen = new Set(g.world.nodes.filter((n) => g.world.zoneAt(n.x, n.y) === 2).map((n) => n.def.yields));
    const mats = MATERIALS.filter((m) => m.tier === 1 && m.baseValue > 0 && !fen.has(m.id)).map((m) => m.id);
    const inDocs = (f: (d: Away) => number) => ps.reduce((n, p) => n + (p.doc ? f(p.doc) : 0), 0);
    const units = () => {
      let n = 0;
      for (const m of mats) {
        for (const p of g.roster) n += owned(g, p, m);
        n += inDocs((d) => countMat(d.ch.inv, m) + (d.mine.mailbox?.mats[m] ?? 0));
        for (const w of g.s.agents) n += w.bag[m] ?? 0;
        for (const x of Object.values(g.s.market.away ?? {})) n += x.mats[m] ?? 0;
      }
      for (const o of g.s.market.orders) if (o.side === 'sell' && mats.includes(o.mat)) n += o.qty;
      const cargo = activeCaravan(g)?.cargo ?? g.s.sponsorCargo;
      return n + (cargo && mats.includes(cargo.mat) ? cargo.qty : 0);
    };
    let coin = drift(g);
    let goods = units();
    const done: Record<string, number> = {};
    for (let step = 0; step < 6000; step++) {
      const p = r.pick(ps);
      const cv = activeCaravan(g);
      const k = r.pick(['send', 'send', 'jump', 'kill', 'turn', 'gate', 'gate', 'buy', 'buy', 'sell', 'expire', 'door', 'door', 'claim', 'roll', 'roll', 'roll', ...(step % 40 === 0 ? ['restart', 'restart', 'restart', 'restart', 'restart'] : [])]);
      let what = '';
      if (k === 'send') {
        if (cv || !p.a) continue;
        const u = units();
        const d = drift(g);
        stockPost(g);
        goods += units() - u;
        coin += drift(g) - d;
        const bid = as(g, p.a, () => cargoChoices(g));
        const res = bid.length ? op(g, p.a, 'sponsorCaravan', r.pick(bid).mat) : 'cargo';
        what = typeof res === 'string' ? `sponsor ${res}` : 'sponsor';
        if (typeof res !== 'string') calm(res as Caravan);
      } else if (k === 'jump') {
        if (cv?.phase !== 'out') continue;
        what = 'unload';
        nearEnd(cv);
      }
      else if (k === 'kill') {
        if (!cv || cv.phase === 'muster' || r.chance(0.6)) continue;
        what = cv.cargo ? 'lost with cargo' : 'lost';
        if (cv.cargo) goods -= cv.cargo.qty;
        cv.hp = 0;
      } else if (k === 'turn') {
        if (cv?.phase !== 'out' || r.chance(0.5)) continue;
        what = 'turned';
        Object.assign(cv, { turned: true, phase: 'back', i: Math.max(0, cv.i - 1) });
      }
      else if (k === 'gate') {
        if (cv?.phase !== 'back') continue;
        what = 'gate';
        const n = cv.route[1];
        Object.assign(cv, { i: 0, x: n[0] + 0.5, y: n[1] + 0.5 });
      } else if (k === 'buy') {
        const lot = g.s.market.orders.find((o) => o.owner.startsWith('sponsor'));
        if (!lot || !p.a) continue;
        what = 'buy crates';
        op(g, p.a, 'marketBuy', lot.mat, lot.price, r.int(1, 5));
      } else if (k === 'sell') {
        if (!p.a) continue;
        const e = charOf(g, p.a).inv.find((x) => x?.kind === 'mat' && mats.includes(x.id));
        if (e?.kind !== 'mat') continue;
        what = 'sell';
        op(g, p.a, 'marketSell', e.id, MAT[e.id].baseValue / 2, r.int(1, e.qty));
      } else if (k === 'expire') (what = 'expire'), inRealm(g, () => expireOrders(g.s.market, g.settlement, g.now + (r.chance(0.5) ? AGENT_ORDER_TTL + 5 : 0)));
      else if (k === 'door') {
        if (p === ps[0]) continue;
        what = 'door';
        if (p.a) (p.doc = leave(g, p.a)), (p.a = null);
        else (p.a = rejoin(g, p.doc!)), (p.doc = null);
      } else if (k === 'restart') {
        what = 'restart';
        for (const q of ps.slice(1)) if (q.a) (q.doc = leave(g, q.a)), (q.a = null);
        g = load(g);
        noAgents(g);
        ps = [{ a: g.actor, doc: null }, ps[1], ps[2]];
      } else if (k === 'claim') {
        if (!p.a) continue;
        what = 'claim';
        op(g, p.a, 'claimMailbox');
      }
      else {
        what = 'roll';
        for (let i = 0; i < 12; i++) {
          const w = activeCaravan(g);
          for (const q of ps) if (q.a) w && r.chance(0.6) ? beside(g, q.a, w) : off(g, q.a);
          tick(g);
        }
      }
      tick(g);
      done[what] = (done[what] ?? 0) + 1;
      expect(drift(g) + inDocs((d) => d.ch.gold + (d.mine.mailbox?.gold ?? 0)), `step ${step} ${what}`).toBeCloseTo(coin, 4);
      expect(units(), `step ${step} ${what}`).toBe(goods);
    }
    for (const what of ['sponsor', 'unload', 'lost', 'lost with cargo', 'turned', 'gate', 'buy crates', 'sell', 'expire', 'door', 'restart', 'claim']) expect(done[what] ?? 0, `${what} of ${JSON.stringify(done)}`).toBeGreaterThan(3);
    expect(g.s.ledger.goldIn.caravan).toBeGreaterThan(0);
  }, 240_000);
});

// ---------------------------------------------------------------- ten minutes with a keeper

describe('QA S3.4c: a keeper over ten minutes', () => {
  const FILES = /game[\\/](caravans|mail)\.ts/;
  const EARLY = 1500;
  /** `ticks` updates (6000: ten minutes): wagons in turn (b's, the realm's, c's, a's), their packs and all, three players walking beside them, b and c coming and going. */
  async function run(ticks: number) {
    rnd = 55;
    const { g, a, b } = withKeeper();
    let x = b;
    let c = second(g, 'Cara');
    c.rt.invuln = 1e9;
    for (const p of [a, x, c]) purse(g, p, 0);
    found(a, x, c);
    let docB: Away | null = null;
    let docC: Away | null = null;
    const out = () => (docB?.ch.gold ?? 0) + (docC?.ch.gold ?? 0);
    const said: (Said[number] & { i: number })[] = [];
    let i = 0;
    const hear = (text: string) => said.push({ ref: g.actor.ref, text, i });
    g.on('chat', (m: { text: string; kind: string }) => m.kind !== 'world' && hear(m.text));
    g.on('toast', (t: string) => hear(t));
    const bad = new Set<string>();
    let staging = false;
    g.onStray = () => {
      const st = new Error().stack ?? '';
      // (every kill asks whether the acting player is below the Stair, game.ts `killMonster`: S3.12's; the keeper never is)
      if (!staging && FILES.test(st) && !(st.includes('killMonster') && st.includes('get delve'))) bad.add(st.split('\n').slice(2, 9).join('\n'));
    };
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    let base = drift(g);
    let worst = 0;
    /** Each wagon that came home: who was owed a line, by the wagon as it stood at the gate. */
    const owed: { ref: string; share: number; away: boolean; i: number }[] = [];
    const sent: string[] = [];
    let turn = 0;
    let cv: Caravan | null = null;
    const rt = caravanRuntime(g);
    let nextAt = 5;
    const state = () => saveJson(g.s) + JSON.stringify([[x, c].map((p) => [p.ch, p.mine]), said]).replace(/"created":\d+/g, '');
    let early = '';
    try {
      for (; i < ticks; i++) {
        if (i % 300 === 299) await rest();
        if (!activeCaravan(g) && i >= nextAt) {
          staging = true;
          const d = drift(g);
          const who = [docB ? null : x, null, docC ? null : c, a][turn++ % 4];
          stockPost(g);
          if (who) {
            cv = send(g, who);
            sent.push(charOf(g, who).name);
          } else cv = wagon(g, turn % 8 < 4 ? 1 : 2);
          Object.assign(cv, { hp: turn % 4 === 0 ? 40 : 2e4, maxHp: turn % 4 === 0 ? 900 : 2e4, sprung: 0 });
          base += drift(g) - d;
          staging = false;
        }
        const w = activeCaravan(g);
        if (w && w.phase !== 'muster') for (const [p, on] of [[a, i % 200 < 150], [docB ? null : x, i % 300 < 120], [docC ? null : c, i % 90 < 30]] as [Actor | null, boolean][]) if (p) on ? beside(g, p, w) : off(g, p);
        if (w?.phase === 'muster') w.until = Math.min(w.until, g.now + 0.5);
        // a road is minutes long: from its third second on a wagon skips ahead, past the pack it met
        if (w && w.phase === 'out' && w.sprung > 0 && w.i < w.route.length - 1 && !w.tele && !w.raiders.some((m) => !m.dead)) nearEnd(w), (w.sprung = w.ambushes.length);
        if (w && w.phase === 'out' && w.sprung === 0 && !w.tele && w.i < w.ambushes[0] - 6) {
          const at = w.ambushes[0] - 6;
          Object.assign(w, { i: at, x: w.route[at][0] + 0.5, y: w.route[at][1] + 0.5 });
        }
        if (w && w.phase === 'back' && w.i > 4) Object.assign(w, { i: 4, x: w.route[5][0] + 0.5, y: w.route[5][1] + 0.5, sprung: w.ambushes.length });
        // (one in seven falls to its pack, some with their cargo aboard)
        if (w && turn % 7 === 3 && w.raiders.length && w.phase === 'out') w.hp = 0;
        for (const m of w?.raiders ?? []) if (!m.dead && i % 3 === 0) g.withActor(g.roster[(i / 3) % g.roster.length], () => g.hitMonster(m, m.maxHp * 0.4, g.actor.ref));
        if (i % 700 === 300) docB = leave(g, x);
        if (i % 700 === 620) (x = rejoin(g, docB!)), (x.rt.invuln = 1e9), (docB = null);
        if (i % 1100 === 500) docC = leave(g, c);
        if (i % 1100 === 501) (c = rejoin(g, docC!)), (c.rt.invuln = 1e9), (docC = null);
        const home = rt.arrived;
        g.update(0.1);
        if (rt.arrived > home && w) for (const ref of shareRefs(g, w)) if (playerShare(w, ref) >= MIN_SHARE) owed.push({ ref, share: playerShare(w, ref), away: !g.byRef.has(ref), i });
        if (w && !activeCaravan(g)) nextAt = i + 10;
        if (i === EARLY - 1) early = state();
        if (i % 25 === 0) worst = Math.max(worst, Math.abs(drift(g) + out() - base));
      }
      if (docB) x = rejoin(g, docB);
      if (docC) c = rejoin(g, docC);
    } finally {
      Error.stackTraceLimit = limit;
      g.onStray = null;
    }
    return { g, said, bad: [...bad], worst, early, owed, sent, rt, k: g.keeper!, wagons: turn };
  }
  let first: Awaited<ReturnType<typeof run>>;

  it('no stray read from caravans.ts and mail.ts, coin and ledger agree, the keeper earns nothing; every muster, unloading, loss and return is told once and names its sponsor; every guard owed a share hears of it once, now or at their join', async () => {
    first = await run(6000);
    const { g, said, rt, owed, sent, wagons } = first;
    expect(first.bad).toEqual([]);
    expect(first.worst).toBeLessThan(1e-3);
    expect([first.k.mine, charOf(g, first.k).gold]).toEqual([{}, newGame('Keeper', SEED).player.gold]);
    expect(said.filter((l) => /Keeper\b|~keeper|undefined|NaN|\[object/.test(l.text))).toEqual([]);
    const n = (re: RegExp) => said.filter((l) => re.test(l.text)).length;
    // the script really went through it all
    const over = wagons - (activeCaravan(g) ? 1 : 0);
    expect(wagons).toBeGreaterThan(8);
    expect(Math.min(rt.arrived, rt.plundered, rt.unloaded), JSON.stringify({ ...rt, cv: null, stragglers: 0 })).toBeGreaterThan(0);
    expect(rt.arrived + rt.plundered).toBe(over);
    // the realm's lines: one for each real event
    expect(n(/ is mustering at the gate/)).toBe(wagons);
    expect(said.flatMap((l) => l.text.match(/at the gate on (\w+)'s coin/)?.[1] ?? [])).toEqual(sent);
    expect(n(/^The caravan has been plundered by /)).toBe(rt.plundered);
    expect(n(/^The caravan has reached /)).toBe(rt.unloaded);
    expect(n(/turns back for Brindlehollow/)).toBe(rt.turned);
    expect(n(/^The caravan (from .* rolls through|limps back)/)).toBeGreaterThanOrEqual(rt.arrived);
    // the guards' pay: to whom, with their own share, once
    expect(owed.length).toBeGreaterThan(5);
    expect(owed.some((o) => o.away)).toBe(true);
    const paid = said.flatMap((l) => {
      const m = l.text.match(/^(?:The caravan master pays you|While you were away, the caravan you guarded).*\(your share: (\d+)%\)/);
      return m ? [`${l.ref} ${m[1]}`] : [];
    });
    expect([...paid].sort()).toEqual(owed.map((o) => `${o.ref} ${Math.round(o.share * 100)}`).sort());
    // a sponsor hears of each wagon's unloading once, and of a loss
    expect(n(/^(Your|While you were away, your) caravan reached /) + n(/its cargo and the fee are lost/) + n(/aravan turned back short of /)).toBe(sent.length - (g.s.sponsorCargo ? 1 : 0));
  }, 300_000);

  it('the same script again gives the same bytes (its first 1500 updates: the save, both documents, everything said)', async () => {
    expect(first.early.length).toBeGreaterThan(1000);
    expect((await run(EARLY)).early === first.early).toBe(true);
  }, 300_000);
});

// ---------------------------------------------------------------- the S2 realm host

describe('QA S3.4c: the realm host', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-qa-s34c-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  // (a chunked realm has no caravans before R2: the wagon's document is staged and its tick called by hand)
  it("a restart with a wagon on the road, the seat's own then an absent player's (crates of both on the book, lines, counters and pay waiting): the document comes back byte for byte, the cargo goes to its sponsor alone, once, and the absent one finds everything at their join", async () => {
    const errors: unknown[] = [];
    const open = async () => {
      const storage = await openStorage({ dataDir: join(root, 'data'), saveVersionsKeep: 2 });
      const host = oneActs(await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false, onError: (e) => errors.push(e) }));
      host.game.wallClock = () => 1797000000000;
      return { storage, host };
    };
    const doc = (h: RealmHost) => JSON.stringify([h.game.s.sponsorCargo, h.game.s.market.orders, h.game.s.market.away]);
    let { storage, host } = await open();
    let p = await host.join('p1', 'Tester');
    for (let i = 0; i < 20; i++) host.tick();
    p.inv = p.inv.map(() => null);
    p.gold = 0;
    let g = host.game;
    const crates = (owner: string, qty: number) => placeOrder(g.s.market, g.settlement, g.now, owner, 'sell', 'log_ash', 500, qty);
    crates(sponsorOwner('p:1'), 6);
    crates(sponsorOwner('p:7'), 9);
    inRealm(g, () => {
      g.credit('p:7', 40, 'caravan');
      countFor(g, 'p:7', 'caravans', 1);
      tellFor(g, 'p:7', CARAVAN_SAID.paidAway(40, 0.5));
    });
    let held = JSON.stringify(g.s.market.away);
    for (const by of ['p:1', 'p:7']) {
      const theirs = by === 'p:7';
      g.s.sponsorCargo = { mat: 'ore_iron', qty: 5, by };
      for (let i = 0; i < 20; i++) host.tick();
      await host.leave('p1');
      const saved = doc(host);
      await host.close();
      await storage.close();
      ({ storage, host } = await open());
      g = host.game;
      expect(doc(host)).toBe(saved);
      p = await host.join('p1');
      const said = heard(g);
      const had = countMat(p.inv, 'ore_iron');
      for (let i = 0; i < 3; i++) tick(g), host.tick();
      expect(g.s.sponsorCargo).toBeUndefined();
      expect(countMat(p.inv, 'ore_iron') - had).toBe(theirs ? 0 : 5);
      const line = CARAVAN_SAID.returned(true, OUTPOST_SHORT, `5 ${MAT.ore_iron.name}`);
      expect(said.filter((l) => l.text === line).map((l) => l.ref)).toEqual(theirs ? [] : ['p:1']);
      if (!theirs) expect(JSON.stringify(g.s.market.away)).toBe(held);
    }
    try {
      expect(g.s.market.away!['p:7']).toMatchObject({ gold: 40, mats: { ore_iron: 5 }, stats: { caravans: 1 } });
      expect(g.s.market.away!['p:7'].notes!.length).toBe(2);
      // the seat sees its own crates only; two of the absent one's are sold; what is left of both expires
      expect(sponsorOnBook(g).map((o) => o.qty)).toEqual([6]);
      const ids = g.s.market.orders.filter((o) => o.owner === sponsorOwner('p:7')).map((o) => o.id);
      expect(ids.length).toBe(1);
      expect([cancelMyOrder(g, ids[0]), sponsorBlock(g)]).toEqual([false, 'No road reaches the stockade.']);
      expire(g);
      expect(countMat(p.inv, 'log_ash') + (mailboxOf(g).mats.log_ash ?? 0)).toBe(6);
      held = JSON.stringify(p.gold);
      const said = heard(g);
      const ch = newGame('Seven', SEED).player;
      ch.gold = 0;
      ch.inv = ch.inv.map(() => null);
      const seven = g.addActor('seven', 'p:7', ch);
      expect([charOf(g, seven).gold, countMat(charOf(g, seven).inv, 'ore_iron'), countMat(charOf(g, seven).inv, 'log_ash'), charOf(g, seven).stats.caravans]).toEqual([40, 5, 9, 1]);
      expect(said.filter((l) => l.ref === 'p:7' && /caravan/.test(l.text)).length).toBe(3);
      expect(said.filter((l) => l.ref === 'p:1' && /caravan/.test(l.text))).toEqual([]);
      expect([g.s.market.away, JSON.stringify(p.gold)]).toEqual([undefined, held]);
      g.removeActor('seven');
      expect(errors).toEqual([]);
    } finally {
      await host.close();
      await storage.close();
    }
  }, 120_000);
});
