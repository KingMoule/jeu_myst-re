import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { CAMP_REF, campCall, campHeld, campRuntime, repairCamps } from '../src/game/camps';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import {
  avgPrice,
  bestAsk,
  bestBid,
  bookDepth,
  cancelOrder,
  expireOrders,
  newMarket,
  placeOrder,
  takeOrder,
  type Settlement,
} from '../src/game/market';
import { migrate, newGame } from '../src/game/save';
import { INV_SIZE, type MarketState, type Order } from '../src/game/state';
import { PX, voxelFromPixels } from '../src/render/three/voxel';

const SEED = 1818;

beforeEach(() => {
  const rr = new RNG(18);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = (seed = SEED) => new Game(newGame('Quill', seed), seed);
const roundTrip = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};

function badNumbers(v: unknown, path = 's', acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) acc.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, acc, seen);
  }
  return acc;
}
function uids(v: unknown, acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (!v || typeof v !== 'object' || seen.has(v)) return acc;
  seen.add(v);
  const o = v as Record<string, unknown>;
  if (typeof o.uid === 'string') acc.push(o.uid);
  for (const k in o) uids(o[k], acc, seen);
  return acc;
}
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(g.p.inv.length).toBe(INV_SIZE);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  for (const m of g.monsters) {
    expect(Number.isFinite(m.x) && Number.isFinite(m.y), m.def.id).toBe(true);
    expect(Number.isFinite(m.hp), m.def.id).toBe(true);
    expect(m.hp).toBeLessThanOrEqual(m.maxHp + 1e-6);
  }
  const ids = uids(g.s);
  expect(new Set(ids).size, 'item uids are unique').toBe(ids.length);
}

// ---------------------------------------------------------------------------------------------------------------
// Order book: the per-material index must always agree with a brute-force scan of m.orders
function scanBest(m: MarketState, mat: string, side: 'buy' | 'sell', skip?: string): Order | undefined {
  let b: Order | undefined;
  for (const o of m.orders)
    if (o.mat === mat && o.side === side && o.owner !== skip && (!b || (side === 'buy' ? o.price > b.price : o.price < b.price))) b = o;
  return b;
}
function scanDepth(m: MarketState, mat: string, side: 'buy' | 'sell') {
  return m.orders.reduce((s, o) => s + (o.mat === mat && o.side === side ? o.qty : 0), 0);
}
function settle() {
  const gold: Record<string, number> = {};
  const mats: Record<string, number> = {};
  const s: Settlement = {
    credit: (o, g) => void (gold[o] = (gold[o] ?? 0) + g),
    giveMat: (o, mat, q) => void (mats[`${o}:${mat}`] = (mats[`${o}:${mat}`] ?? 0) + q),
    giveItem: () => {},
  };
  return { s, gold, mats };
}
const MATS = ['ore_copper', 'log_oak', 'log_pine', 'ore_iron'].filter((k) => MAT[k]);
const OWNERS = ['player', 'a1', 'a2', 'a3', 'a4'];
function agree(m: MarketState) {
  for (const mat of MATS)
    for (const side of ['buy', 'sell'] as const) {
      for (const skip of [undefined, ...OWNERS]) {
        const want = scanBest(m, mat, side, skip);
        const got = side === 'buy' ? bestBid(m, mat, skip) : bestAsk(m, mat, skip);
        expect(got, `${side} ${mat} skip=${skip}`).toBe(want);
      }
      expect(bookDepth(m, mat, side)).toBe(scanDepth(m, mat, side));
    }
}

describe('QA18: order-book index', () => {
  it('fuzz: placements, fills, cancels, takes, expiries and outside edits keep the index exact', () => {
    expect(MATS.length).toBeGreaterThanOrEqual(3);
    const r = new RNG(99);
    let m = newMarket();
    const { s } = settle();
    let now = 0;
    for (let step = 0; step < 3000; step++) {
      now += r.int(0, 40);
      const k = r.next();
      if (k < 0.55) {
        placeOrder(m, s, now, r.pick(OWNERS), r.chance(0.5) ? 'buy' : 'sell', r.pick(MATS), r.range(1, 20), r.int(1, 12), r.chance(0.9));
      } else if (k < 0.65 && m.orders.length) {
        expect(cancelOrder(m, s, r.pick(m.orders).id)).toBe(true);
      } else if (k < 0.72 && m.orders.length) {
        takeOrder(m, r.pick(m.orders));
      } else if (k < 0.75) {
        expireOrders(m, s, now);
      } else if (k < 0.78 && m.orders.length > 2) {
        // outside edit that keeps the length: drop a middle order, append a new one (the index must notice)
        m.orders.splice(r.int(1, m.orders.length - 2), 1);
        m.orders.push({ id: m.nextId++, owner: r.pick(OWNERS), side: 'buy', mat: r.pick(MATS), price: r.range(1, 9), qty: 3, created: now });
      } else if (k < 0.8) {
        // outside push / filter (sim code does filters on copies; a save round trip makes a new book)
        if (r.chance(0.5)) m.orders.push({ id: m.nextId++, owner: r.pick(OWNERS), side: 'sell', mat: r.pick(MATS), price: 5, qty: 2, created: now });
        else m = JSON.parse(JSON.stringify(m));
      } else if (k < 0.83 && m.orders.length) {
        m.orders = m.orders.filter((o) => o.owner !== r.pick(OWNERS));
      }
      if (step % 7 === 0) agree(m);
    }
    agree(m);
    // never a crossed book left by the matcher for distinct owners at rest... (resting orders are the matcher's own)
    for (const o of m.orders) expect(o.qty).toBeGreaterThan(0);
  });

  it('taking an order that is no longer on the book changes nothing (it used to drop the last order)', () => {
    const m = newMarket();
    const { s } = settle();
    placeOrder(m, s, 0, 'a1', 'sell', MATS[0], 5, 3);
    placeOrder(m, s, 0, 'a2', 'sell', MATS[1], 6, 3);
    placeOrder(m, s, 0, 'a3', 'buy', MATS[2], 2, 3);
    const gone = m.orders[0];
    takeOrder(m, gone);
    expect(m.orders.length).toBe(2);
    bestAsk(m, MATS[1]); // build the index
    takeOrder(m, gone); // stale reference: a no-op
    expect(m.orders.length).toBe(2);
    expect(m.orders.map((o) => o.owner)).toEqual(['a2', 'a3']);
    agree(m);
  });

  it('avgPrice never serves a stale average after time moves or the history changes', () => {
    const m = newMarket();
    const { s } = settle();
    const mat = MATS[0];
    const brute = (now: number, w = 3600) => {
      const h = m.history[mat];
      let pq = 0;
      let q = 0;
      for (let i = h.length - 1; i >= 0 && h[i].t >= now - w; i--) (pq += h[i].p * h[i].q), (q += h[i].q);
      return q ? pq / q : h[h.length - 1].p;
    };
    const r = new RNG(5);
    let now = 0;
    for (let i = 0; i < 1500; i++) {
      now += r.int(0, 90);
      const p = r.range(2, 30);
      placeOrder(m, s, now, 'a1', 'sell', mat, p, 1);
      placeOrder(m, s, now, 'a2', 'buy', mat, p + 1, 1);
      for (const w of [600, 3600]) {
        expect(avgPrice(m, mat, now, w)).toBeCloseTo(brute(now, w), 9);
        // later, with no new trade, the window slides
        expect(avgPrice(m, mat, now + 2000, w)).toBeCloseTo(brute(now + 2000, w), 9);
        expect(avgPrice(m, mat, now, w)).toBeCloseTo(brute(now, w), 9);
      }
    }
    expect(m.history[mat].length).toBeLessThanOrEqual(400);
    // a reloaded book (new arrays) computes the same
    const m2 = JSON.parse(JSON.stringify(m)) as MarketState;
    expect(avgPrice(m2, mat, now)).toBeCloseTo(avgPrice(m, mat, now), 9);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA18: camps', () => {
  it('a camp cleared by adventurers pays its cache on the books; ledger stays balanced', () => {
    const g = fresh();
    const c = g.world.camps[0];
    const members = g.monsters.filter((m) => m.camp === c.i);
    expect(members.length).toBe(4);
    const [a, b] = g.s.agents;
    const ga0 = a.gold;
    const d0 = drift(g);
    for (const m of members) {
      g.hitMonster(m, m.maxHp * 0.5, a.id);
      while (!m.dead) g.hitMonster(m, m.maxHp * 0.1, b.id);
    }
    expect(campHeld(g, c.i)).toBe(false);
    expect(g.s.camps?.[c.i]).toBeGreaterThan(g.now);
    expect(g.s.ledger.goldIn['camp cache'] ?? 0).toBeGreaterThan(0);
    expect(a.gold).toBeGreaterThan(ga0);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-6);
    sane(g);
  });

  it('camps keep their respawn clock while the player is down the Hollow Stair', () => {
    const g = fresh();
    const c = g.world.camps[1];
    for (const m of g.monsters.filter((m) => m.camp === c.i)) g.hitMonster(m, 1e9, 'player');
    expect(campHeld(g, c.i)).toBe(false);
    const back = g.s.camps![c.i];
    enterDelve(g, 1, 4242);
    g.s.time = back + 1;
    for (let i = 0; i < 8; i++) g.update(0.25);
    expect(g.delve).not.toBeNull();
    // the overworld lives on while the player is below: the camp is held again
    expect(campHeld(g, c.i)).toBe(true);
    expect(g.s.camps?.[c.i]).toBeUndefined();
    // and its members live in the overworld, not on the floor
    expect(g.monsters.some((m) => m.camp === c.i)).toBe(false);
    leaveDelve(g);
    expect(g.monsters.filter((m) => m.camp === c.i && !m.dead).length).toBe(4);
    // no duplicate camp after coming back up
    for (let i = 0; i < 8; i++) g.update(0.25);
    expect(g.monsters.filter((m) => m.camp === c.i && !m.dead).length).toBe(4);
    sane(g);
  });

  it('damaged camp timers in a save are repaired and the realm runs', () => {
    const g = fresh();
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.camps = { 0: null, 1: -50, 2: 'soon', 3: 1e300, 999: raw.time + 100, '-1': 5, '1.5': 3 };
    const fixed = migrate(JSON.parse(JSON.stringify(raw)));
    expect(Object.keys(fixed.camps!).sort()).toEqual(['1', '3', '999']);
    expect(fixed.camps![3]).toBeLessThanOrEqual(fixed.time + 900);
    const h = new Game(fixed, SEED);
    expect(campHeld(h, 0)).toBe(true);
    expect(campHeld(h, 1)).toBe(true); // a timer in the past: held
    expect(campHeld(h, 3)).toBe(false);
    for (let i = 0; i < 40; i++) h.update(0.25);
    sane(h);
    for (const bad of [null, 7, 'x', [1, 2], { a: 1 }]) {
      const r: any = { time: 10, camps: bad };
      repairCamps(r);
      expect(r.camps === undefined || (typeof r.camps === 'object' && !Array.isArray(r.camps))).toBe(true);
    }
    // NaN realm time never lets a timer through unchecked
    const r: any = { time: NaN, camps: { 0: 1e9 } };
    repairCamps(r);
    expect(r.camps[0]).toBeLessThanOrEqual(900);
  });

  it('a crew sets out, a reload mid-clear frees them, and the camp can be called again', () => {
    const g = fresh();
    const c = g.world.camps[0];
    campRuntime(g).nextCallAt = 0;
    const crew = g.s.agents.slice(0, 4);
    for (const a of crew) {
      a.online = true;
      a.toggleAt = a.quitAt = g.now + 9e6;
      a.personality = 'grinder';
      a.hp = 100;
      a.x = c.x + 2;
      a.y = c.y + 2;
      for (const k of Object.keys(a.xp)) a.xp[k as keyof typeof a.xp] = 5e6;
      a.task = { kind: 'idle', until: 0 };
    }
    let ok = false;
    for (let i = 0; i < 200 && !ok; i++) ok = campCall(g, crew[0]);
    expect(ok).toBe(true);
    const on = g.s.agents.filter((a) => a.task.ref === CAMP_REF);
    expect(on.length).toBeGreaterThanOrEqual(1);
    expect(on.length).toBeLessThanOrEqual(3);
    expect(on.every((a) => a.task.tx === c.i)).toBe(true);
    // the same camp is not called twice
    campRuntime(g).nextCallAt = 0;
    for (let i = 0; i < 50; i++) campCall(g, crew[3]);
    expect(g.s.agents.filter((a) => a.task.ref === CAMP_REF && a.task.tx === c.i).length).toBe(on.length);
    const h = roundTrip(g);
    // freed on the first tick (loading alone leaves the saved state byte-identical)
    h.update(0.25);
    expect(h.s.agents.some((a) => a.task.ref === CAMP_REF)).toBe(false);
    for (let i = 0; i < 40; i++) h.update(0.25);
    sane(h);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA18: behaviours', () => {
  it('fleeing, lurking and pack calls never produce NaN positions, even when the target vanishes', () => {
    const g = fresh();
    g.monsters = [];
    const c = g.world.camps[0];
    const x = c.x + 0.5;
    const y = c.y + 0.5;
    const boar = g.spawnLoose(MONSTER['boar'], 8, x, y);
    boar.target = 'nobody_here';
    boar.hp = boar.maxHp * 0.1;
    const lurker = g.spawnLoose(MONSTER['mud_gulper'], 3, x + 6, y);
    lurker.lurk = true;
    lurker.hp = 1;
    const wolves = [0, 1, 2, 3, 4, 5].map((i) => g.spawnLoose(MONSTER['wolf'], 5, x + (i % 3), y + 3 + Math.floor(i / 3)));
    g.p.x = x + 40;
    g.p.y = y;
    g.hitMonster(wolves[0], 1, 'player');
    expect(wolves.filter((w) => w.target === 'player').length).toBeLessThanOrEqual(5); // the struck one + PACK_MAX
    for (let i = 0; i < 200; i++) {
      g.updateMonsters(0.1);
      g.s.time += 0.1;
    }
    for (const m of g.monsters) {
      expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
      expect(m.hp).toBeLessThanOrEqual(m.maxHp + 1e-9);
    }
    // the lurker mends while it hides, never above its max
    expect(lurker.lurk).toBe(true);
    expect(lurker.hp).toBe(lurker.maxHp);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA18: voxel greedy meshing', () => {
  function geo(rows: string[], flat: boolean) {
    const w = rows[0].length;
    const h = rows.length;
    const d = new Uint8ClampedArray(w * h * 4);
    const pal: Record<string, number[]> = { a: [200, 40, 40], b: [40, 200, 40], c: [40, 40, 200] };
    rows.forEach((row, yy) => [...row].forEach((ch, xx) => ch !== '.' && d.set([...pal[ch], 255], (yy * w + xx) * 4)));
    const g = voxelFromPixels(d, w, h, flat ? { flat: true, maxHalf: 1 } : {});
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const out: Record<string, number> = {};
    for (let i = 0; i < p.count; i += 3) {
      const ax = p.getX(i + 1) - p.getX(i), ay = p.getY(i + 1) - p.getY(i), az = p.getZ(i + 1) - p.getZ(i);
      const bx = p.getX(i + 2) - p.getX(i), by = p.getY(i + 2) - p.getY(i), bz = p.getZ(i + 2) - p.getZ(i);
      const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2 / (PX * PX);
      const k = `${n.getX(i)},${n.getY(i)},${n.getZ(i)}`;
      out[k] = (out[k] ?? 0) + area;
    }
    return out;
  }
  it('fuzz: random sprites keep exact front/back areas, flat slabs exact side areas, opposite sides balance', () => {
    const r = new RNG(31);
    for (let t = 0; t < 60; t++) {
      const w = r.int(1, 14);
      const h = r.int(1, 14);
      const rows = Array.from({ length: h }, () => Array.from({ length: w }, () => (r.chance(0.35) ? '.' : r.pick(['a', 'b', 'c']))).join(''));
      const solid = rows.join('').replace(/\./g, '').length;
      if (!solid) continue;
      const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && rows[y][x] !== '.';
      let ex = 0;
      let ey = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) if (at(x, y)) (ex += at(x + 1, y) ? 0 : 1), (ey += at(x, y + 1) ? 0 : 1);
      const flat = geo(rows, true);
      expect(flat['0,0,1'] ?? 0, rows.join('/')).toBeCloseTo(solid, 6);
      expect(flat['0,0,-1'] ?? 0).toBeCloseTo(solid, 6);
      expect(flat['1,0,0'] ?? 0).toBeCloseTo(ex * 2, 6);
      expect(flat['-1,0,0'] ?? 0).toBeCloseTo(ex * 2, 6);
      expect((flat['0,1,0'] ?? 0) + (flat['0,-1,0'] ?? 0)).toBeCloseTo(ey * 4, 6);
      const round = geo(rows, false);
      expect(round['0,0,1'] ?? 0).toBeCloseTo(solid, 6);
      expect(round['1,0,0'] ?? 0).toBeCloseTo(round['-1,0,0'] ?? 0, 6);
      expect(round['0,1,0'] ?? 0).toBeCloseTo(round['0,-1,0'] ?? 0, 6);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA18: long realms with camps', () => {
  const run = (seed: number) => {
    const rr = new RNG(seed);
    vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
    const g = fresh(seed);
    const d0 = drift(g);
    for (let day = 0; day < 3; day++) {
      g.sim.catchUp(16 * 3600, { step: 600 });
      for (let i = 0; i < 600; i++) g.update(0.25);
      sane(g);
      expect(Math.abs(drift(g) - d0), `day ${day}`).toBeLessThan(1);
    }
    return g;
  };
  it('days of realm + live play: books balance, no NaN, unique ids, same seed gives the same realm', () => {
    const a = run(2828);
    const b = run(2828);
    expect(JSON.stringify(b.s)).toBe(JSON.stringify(a.s));
    const h = roundTrip(a, 2828);
    expect(JSON.stringify(h.s)).toBe(JSON.stringify(a.s));
    sane(h);
  }, 180000);
});
