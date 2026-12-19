import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The realm reads the wall clock (time of day, weather, season...): at some hours the factor's home listing came out
// empty and this file failed depending on when it ran (2026-12-18). Pin the clock to a known hour.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
});
afterAll(() => vi.useRealTimers());
import { RNG } from '../src/core/rng';
import { SCORCH_ID } from '../src/data/outpost';
import {
  AXLE_TIME,
  SCORCH_CV_REF,
  activeCaravan,
  ambushIndex,
  caravanAxleLeft,
  caravanRuntime,
  caravanTelegraph,
  caravanTick,
  scorchQuiet,
  scorchRoute,
  slotStart,
  slotZone,
  startCaravan,
  toScorch,
  type Caravan,
} from '../src/game/caravans';
import {
  CV_RESTOCK_MAX,
  M_ASH,
  M_MAX,
  M_MIN,
  M_STEP,
  M_TOWN,
  PURSE_CAP,
  factorConsign,
  factorGlut,
  factorProceeds,
  factorRestock,
  factorReturn,
  factorSell,
  factorShortage,
  mNow,
  portSave,
} from '../src/game/factor';
import { Game } from '../src/game/game';
import { MARKET_TAX, placeOrder } from '../src/game/market';
import { ensureOutpost } from '../src/game/outpost';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { World } from '../src/game/world';

const run = (g: Game, secs: number, dt = 0.25) => {
  for (let t = 0; t < secs; t += dt) g.update(dt);
};
const away = (g: Game) => {
  g.p.x = 30.5;
  g.p.y = 30.5;
  g.p.hp = g.stats.maxHp;
  g.invuln = 1e9;
};

/** A realm with Scorchwell found and its factor's board pushed off base: short of potions, swimming in cinder. */
function realm(found = true, seed = WORLD_SEED): Game {
  const g = new Game(newGame('Tester', seed), seed);
  const o = ensureOutpost(g.s);
  if (found) o.found.push(SCORCH_ID);
  o.ports = { [SCORCH_ID]: { purse: 3000, m: { pot_heal_2: M_TOWN + 0.2, cinder: M_ASH - 0.15 }, at: g.s.time } };
  return g;
}

/** The first slot from `from` whose turn is the Ashen Reach's. */
function reachSlot(from = 4): number {
  let s = from;
  while (slotZone(s) !== 3) s++;
  return s;
}

/** Cheap potions on the town book (an adventurer's asks), for the wagon to buy at the gate. */
function stockBook(g: Game, mat = 'pot_heal_2', qty = 30) {
  const a = g.s.agents[0];
  placeOrder(g.s.market, g.settlement, g.now, a.id, 'sell', mat, 1, qty);
}

/** The clock moved: the board's drift starts from now (the test's own shortage and glut). */
const pin = (g: Game) => (portSave(g.s)!.at = g.s.time);

const realmGold = (g: Game) => g.p.gold + g.s.agents.reduce((t, a) => t + a.gold, 0) + (portSave(g.s)?.purse ?? 0);

describe('Caravans 4: the turn to Scorchwell', () => {
  it('the Reach turn runs the road to Scorchwell once it is found; the other turns are unchanged', () => {
    const g = realm(false);
    expect(scorchRoute(g.world)).toBeTruthy();
    for (let s = 0; s < 27; s++) expect(toScorch(g, s)).toBe(false);
    ensureOutpost(g.s).found.push(SCORCH_ID);
    for (let s = 0; s < 27; s++) expect(toScorch(g, s)).toBe(slotZone(s) === 3);
  });

  for (const seed of [WORLD_SEED, 4242, 3141]) {
    it(`seed ${seed}: the road runs from the town's edge into the redoubt`, () => {
      const w = new World(seed);
      const r = scorchRoute(w);
      if (!w.outposts.some((o) => o.id === SCORCH_ID)) return expect(r).toBeNull();
      expect(r).toBeTruthy();
      expect(w.zoneAt(r![0][0], r![0][1])).toBe(0);
      const [ex, ey] = r![r!.length - 1];
      expect(w.outpostAt(ex + 0.5, ey + 0.5)?.id).toBe(SCORCH_ID);
      for (const [x, y] of r!) expect(w.walkable(x, y)).toBe(true);
    });
  }

  it('caravan turn restocks the factor: road goods on his shelves, his Reach glut to the town book for his purse', () => {
    const g = realm();
    stockBook(g);
    away(g);
    const slot = reachSlot();
    g.s.time = slotStart(g.s.seed, slot);
    pin(g);
    caravanRuntime(g).done = slot;
    const cv = startCaravan(g, slot)!;
    expect(cv.dest).toBe('scorchwell');
    expect(cv.cargo?.mat).toBe('pot_heal_2');
    expect(cv.cargo!.qty).toBe(CV_RESTOCK_MAX);
    cv.axle = null;
    cv.sprung = cv.ambushes.length;
    cv.hp = cv.maxHp = 1e9;
    const potBefore = mNow(g.s, 'pot_heal_2');
    const cinderBefore = mNow(g.s, 'cinder');
    // jump to the last tile before the redoubt and roll in
    cv.phase = 'out';
    cv.i = cv.route.length - 1;
    const [px, py] = cv.route[cv.route.length - 2];
    cv.x = px + 0.5;
    cv.y = py + 0.5;
    run(g, 4);
    expect(cv.phase).toBe('trade');
    expect(caravanRuntime(g).scorch).toBe(1);
    expect(mNow(g.s, 'pot_heal_2')).toBeLessThan(potBefore - (CV_RESTOCK_MAX - 1) * M_STEP);
    expect(mNow(g.s, 'pot_heal_2')).toBeGreaterThanOrEqual(M_TOWN - 1e-9);
    expect(mNow(g.s, 'cinder')).toBeGreaterThan(cinderBefore + 0.1);
    expect(mNow(g.s, 'cinder')).toBeLessThanOrEqual(M_ASH + 1e-9);
    expect(cv.load.find((l) => l.mat === 'cinder')?.qty).toBeGreaterThanOrEqual(12);
    expect(g.chat.some((c) => /reached Scorchwell Redoubt/.test(c.text))).toBe(true);
    // home: the load goes on the town book for the factor
    cv.phase = 'back';
    cv.i = 0;
    const [hx, hy] = cv.route[1];
    cv.x = hx + 0.5;
    cv.y = hy + 0.5;
    const purseBefore = portSave(g.s)!.purse;
    run(g, 3);
    expect(activeCaravan(g)).toBeNull();
    // the crates go up on the book; a simulated buyer may take some within the same seconds (then the factor's purse
    // grows instead: which hour the run starts at changes who is online to buy)
    const listed = g.s.market.orders.filter((o) => o.owner === SCORCH_CV_REF && o.side === 'sell');
    expect(listed.reduce((t, o) => t + o.qty, 0) > 0 || portSave(g.s)!.purse > purseBefore).toBe(true);
    expect(g.chat.some((c) => /for Scorchwell's factor/.test(c.text))).toBe(true);
  });

  it('a buyer on the town book fills the factor purse: gold conserved (only the tax leaves)', () => {
    const g = realm();
    const n = factorGlut(g)[0].n;
    expect(factorConsign(g, 'cinder', n)).toBe(n);
    placeOrder(g.s.market, g.settlement, g.now, SCORCH_CV_REF, 'sell', 'cinder', 40, n);
    const buyer = g.s.agents[1];
    buyer.gold = 100000;
    const before = realmGold(g);
    const purse0 = portSave(g.s)!.purse;
    // (a buyer's bid is escrowed out of their purse first, as the sim does)
    buyer.gold -= 40 * n;
    const got = placeOrder(g.s.market, g.settlement, g.now, buyer.id, 'buy', 'cinder', 40, n, false);
    expect(got).toBeGreaterThan(0);
    const gross = 40 * n;
    expect(portSave(g.s)!.purse - purse0).toBeCloseTo(gross * (1 - MARKET_TAX), 6);
    expect(before - realmGold(g)).toBeCloseTo(gross * MARKET_TAX, 6);
  });

  it('the purse never goes negative nor past its cap; m stays clamped (1000 random turns and trades)', () => {
    const g = realm();
    const r = new RNG(77);
    const goods = ['cinder', 'ore_cobalt', 'pot_heal_1', 'pot_heal_2', 'food_trout'];
    const a = g.s.agents[2];
    for (let k = 0; k < 1000; k++) {
      const good = r.pick(goods);
      const op = r.int(0, 5);
      if (op === 0) factorRestock(g, good, r.int(1, 15));
      else if (op === 1) factorConsign(g, good, r.int(1, 15));
      else if (op === 2) factorProceeds(g, r.range(0, 3000));
      else if (op === 3) factorReturn(g, good, r.int(1, 10));
      else if (op === 4) {
        a.bag[good] = 20;
        factorSell(g, good, 20, SCORCH_ID, a, 0);
      } else g.s.time += r.range(0, 600);
      const p = portSave(g.s)!;
      expect(p.purse).toBeGreaterThanOrEqual(0);
      expect(p.purse).toBeLessThanOrEqual(PURSE_CAP);
      for (const v of Object.values(p.m)) (expect(v).toBeGreaterThanOrEqual(M_MIN), expect(v).toBeLessThanOrEqual(M_MAX));
    }
    expect(g.s.ledger.goldOut['outpost surplus'] ?? 0).toBeGreaterThan(0);
  });

  it('restock and consign only pull toward base, never past it; unsold crates go back on the shelves', () => {
    const g = realm();
    expect(factorRestock(g, 'pot_heal_2', 100)).toBe(20);
    expect(mNow(g.s, 'pot_heal_2')).toBe(M_TOWN);
    expect(factorShortage(g)).toBeNull();
    expect(factorRestock(g, 'pot_heal_2', 5)).toBe(0);
    expect(factorConsign(g, 'cinder', 100)).toBe(15);
    expect(mNow(g.s, 'cinder')).toBe(M_ASH);
    expect(factorGlut(g)).toEqual([]);
    factorReturn(g, 'cinder', 4);
    expect(mNow(g.s, 'cinder')).toBeCloseTo(M_ASH - 4 * M_STEP, 6);
    // an unsold consignment expiring on the book comes back through Game.giveMat
    g.giveMat(SCORCH_CV_REF, 'cinder', 3);
    expect(mNow(g.s, 'cinder')).toBeCloseTo(M_ASH - 7 * M_STEP, 6);
  });

  it('Cracked Axle: the wagon stops, two waves ring it, the drovers mend it and it rolls on', () => {
    const g = realm();
    away(g);
    const slot = reachSlot();
    g.s.time = slotStart(g.s.seed, slot);
    caravanRuntime(g).done = slot;
    const cv = startCaravan(g, slot) as Caravan;
    cv.hp = cv.maxHp = 1e9;
    cv.sprung = cv.ambushes.length;
    cv.phase = 'out';
    // the crack waits where it would on a real run (wild ground past the road's middle); the wagon a few tiles short
    const at = ambushIndex(g, cv.route, 0.58);
    cv.i = at - 3;
    cv.x = cv.route[at - 4][0] + 0.5;
    cv.y = cv.route[at - 4][1] + 0.5;
    cv.axle = { at, until: 0, wave: 0 };
    let waves = 0;
    let wasTele = false;
    let stoppedAt: [number, number] | null = null;
    for (let t = 0; t < 400 && caravanRuntime(g).axles === 0; t += 0.25) g.update(0.25);
    expect(caravanRuntime(g).axles).toBe(1);
    expect(caravanAxleLeft(g)).toBeGreaterThan(AXLE_TIME - 1);
    expect(g.chat.some((c) => /axle cracks/.test(c.text))).toBe(true);
    stoppedAt = [cv.x, cv.y];
    wasTele = !!caravanTelegraph(g);
    if (wasTele) waves++;
    for (let t = 0; t < AXLE_TIME + 1; t += 0.25) {
      g.update(0.25);
      const te = caravanTelegraph(g);
      if (te && !wasTele) waves++;
      wasTele = !!te;
      if (caravanAxleLeft(g) > 0) expect(Math.hypot(cv.x - stoppedAt[0], cv.y - stoppedAt[1])).toBeLessThan(0.01);
    }
    expect(waves).toBe(2);
    // the waves are not the road's ambushes
    expect(cv.sprung).toBe(cv.ambushes.length);
    expect(cv.axle).toBeNull();
    expect(g.chat.some((c) => /axle mended/.test(c.text))).toBe(true);
  });

  it('before the redoubt is found the Reach turn keeps its far trip, and the factor’s own convoy restocks him', () => {
    const g = realm(false);
    away(g);
    const slot = reachSlot();
    g.s.time = slotStart(g.s.seed, slot) + 1;
    pin(g);
    caravanRuntime(g).done = slot - 1;
    caravanTick(g, 0.1);
    expect(activeCaravan(g)?.dest).toBe('far');
    expect(caravanRuntime(g).quiet).toBe(1);
    expect(mNow(g.s, 'pot_heal_2')).toBeLessThan(M_TOWN + 0.2 - 0.1 + 1e-9);
    expect(mNow(g.s, 'cinder')).toBeGreaterThan(M_ASH - 0.15 + 0.1);
    expect(g.s.market.orders.some((o) => o.owner === SCORCH_CV_REF)).toBe(true);
    // a second convoy settles the rest of the board; then there is nothing left to do
    expect(scorchQuiet(g)).toBeGreaterThan(0);
    expect(scorchQuiet(g)).toBe(0);
  });

  it('coarse catch-up of 8 h keeps m and the purse in range (found and not found)', () => {
    for (const found of [true, false]) {
      const g = realm(found);
      g.s.outpost!.ports![SCORCH_ID].m = { pot_heal_2: M_MAX, cinder: M_MIN, ore_cobalt: M_MIN };
      g.sim.catchUp(8 * 3600, { step: 600 });
      const p = portSave(g.s)!;
      expect(p.purse).toBeGreaterThanOrEqual(0);
      expect(p.purse).toBeLessThanOrEqual(PURSE_CAP);
      for (const v of Object.values(p.m)) (expect(v).toBeGreaterThanOrEqual(M_MIN), expect(v).toBeLessThanOrEqual(M_MAX));
      expect(mNow(g.s, 'pot_heal_2')).toBeLessThan(M_MAX);
      expect(caravanRuntime(g).coarse.arrived + caravanRuntime(g).coarse.plundered).toBeGreaterThan(10);
    }
  });

  it('save round-trip with consigned goods on the book; an old save without ports loads and runs a Reach turn', () => {
    const g = realm();
    scorchQuiet(g);
    const g2 = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    expect(g2.s.market.orders.filter((o) => o.owner === SCORCH_CV_REF).length).toBeGreaterThan(0);
    expect(portSave(g2.s)!.m.cinder ?? M_ASH).toBeCloseTo(portSave(g.s)!.m.cinder ?? M_ASH, 6);
    // an old save: the outpost save without ports, Scorchwell found
    const old = newGame('Tester', WORLD_SEED);
    old.outpost = { seen: ['sallowmere', SCORCH_ID], found: [SCORCH_ID], tally: 3 };
    const g3 = new Game(importSave(exportSave(old)), WORLD_SEED);
    away(g3);
    const slot = reachSlot();
    g3.s.time = slotStart(g3.s.seed, slot);
    const cv = startCaravan(g3, slot)!;
    expect(cv.dest).toBe('scorchwell');
    expect(cv.cargo).toBeNull();
    expect(portSave(g3.s)).toBeUndefined();
    expect(g3.s.outpost!.tally).toBe(3);
  });
});

describe('Caravans 4: the sponsor board needs the stockade, not just any outpost', () => {
  it('finding only Scorchwell leaves the sponsor board shut', async () => {
    const { sponsorBlock } = await import('../src/game/caravans');
    const g = realm(true);
    expect(sponsorBlock(g)).toMatch(/first/);
    ensureOutpost(g.s).found.push('sallowmere');
    expect(sponsorBlock(g) ?? '').not.toMatch(/first/);
  });
});
