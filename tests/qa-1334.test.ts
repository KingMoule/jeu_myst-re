import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { MAT, MATERIALS } from '../src/data/items';
import { OUTPOST_ID } from '../src/data/outpost';
import { ensureOutpost } from '../src/game/outpost';
import { placeOrder } from '../src/game/market';
import { CV_SLOT, SPONSOR_REF, activeCaravan, caravanCoarse, caravanRuntime, cargoChoices, sponsorCaravan, sponsorOnBook, type Caravan } from '../src/game/caravans';
import { HIVE_CAP, HIVE_COST } from '../src/data/homestead';
import { claimCroft, hiveView, setupHive } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { campTrade, rumourRuntime } from '../src/game/camptales';
import { ALL_LORES } from '../src/data/lore';
import { curioPity, curioRoll } from '../src/game/lore';

const SEED = 4242;

function realm(seed = SEED): Game {
  const g = new Game(newGame('Tester', seed), seed);
  g.sim.catchUp(2 * 3600, { step: 600 });
  ensureOutpost(g.s).found.push(OUTPOST_ID);
  const slot = Math.floor(g.now / CV_SLOT) + 2;
  g.s.time = slot * CV_SLOT + 2;
  caravanRuntime(g).done = slot;
  const seller = g.s.agents[0].id;
  for (const m of MATERIALS) if (m.tier === 1 && m.baseValue > 0) placeOrder(g.s.market, g.settlement, g.now, seller, 'sell', m.id, Math.max(0.1, m.baseValue * 0.4), 30);
  g.p.gold = 5000;
  g.p.x = 30.5;
  g.p.y = 30.5;
  g.invuln = 1e9;
  return g;
}

function sponsor(g: Game): Caravan {
  const c = cargoChoices(g)[0];
  expect(c, 'a cargo on the board').toBeTruthy();
  const r = sponsorCaravan(g, c.mat);
  expect(typeof r).toBe('object');
  return r as Caravan;
}

const owned = (g: Game, mat: string) => countMat(g.p.inv, mat) + (g.s.market.mailbox.mats[mat] ?? 0);

function finiteAll(g: Game, label: string) {
  expect(Number.isFinite(g.p.gold) && g.p.gold >= 0, `${label} player gold ${g.p.gold}`).toBe(true);
  for (const a of g.s.agents) {
    expect(Number.isFinite(a.gold) && a.gold >= 0, `${label} ${a.name} gold ${a.gold}`).toBe(true);
    expect(Number.isFinite(a.hp), `${label} ${a.name} hp`).toBe(true);
    for (const k in a.bag) expect(Number.isFinite(a.bag[k]) && a.bag[k] > 0, `${label} ${a.name} bag ${k}=${a.bag[k]}`).toBe(true);
    for (const k in a.beliefs) expect(Number.isFinite(a.beliefs[k]) && a.beliefs[k] > 0, `${label} ${a.name} belief ${k}`).toBe(true);
  }
  for (const o of g.s.market.orders) expect(Number.isFinite(o.price) && o.price > 0 && o.qty > 0, `${label} order ${o.mat}`).toBe(true);
}

describe('QA 1334: sponsored caravans across reloads', () => {
  it('a reload mid-trip gives the cargo back (it used to vanish with the runtime wagon)', () => {
    const g = realm();
    const cv = sponsor(g);
    const mat = cv.sponsor!.mat;
    const qty = cv.sponsor!.qty;
    expect(g.s.sponsorCargo).toEqual({ mat, qty });
    const before = owned(g, mat);
    const g2 = new Game(importSave(exportSave(g.s)), SEED);
    caravanRuntime(g2);
    expect(activeCaravan(g2)).toBeNull();
    expect(owned(g2, mat) - before).toBe(qty);
    expect(g2.s.sponsorCargo).toBeUndefined();
    // a second reload gives nothing more
    const g3 = new Game(importSave(exportSave(g2.s)), SEED);
    caravanRuntime(g3);
    expect(owned(g3, mat)).toBe(owned(g2, mat));
  });

  it('once unloaded at the stockade, a reload neither returns the cargo nor loses the orders', () => {
    const g = realm();
    const cv = sponsor(g);
    const mat = cv.sponsor!.mat;
    cv.hp = cv.maxHp = 1e9;
    for (let t = 0; t < 1500 && cv.phase !== 'trade' && cv.phase !== 'back'; t += 0.25) g.update(0.25);
    expect(g.s.sponsorCargo).toBeUndefined();
    const before = owned(g, mat);
    const book = sponsorOnBook(g).length;
    const g2 = new Game(importSave(exportSave(g.s)), SEED);
    caravanRuntime(g2);
    expect(owned(g2, mat)).toBe(before);
    expect(sponsorOnBook(g2).length).toBe(book);
  });

  it('offline catch-up with a sponsored wagon out resolves it and clears the pending cargo; no NaN', () => {
    for (const seed of [SEED, 77]) {
      const g = realm(seed);
      sponsor(g);
      caravanCoarse(g);
      expect(activeCaravan(g)).toBeNull();
      expect(g.s.sponsorCargo).toBeUndefined();
      finiteAll(g, `seed ${seed}`);
    }
  });

  it('a damaged pending-cargo field is dropped quietly', () => {
    const g = realm();
    const s = importSave(exportSave(g.s));
    (s as unknown as { sponsorCargo: unknown }).sponsorCargo = { mat: 'nope', qty: NaN };
    const g2 = new Game(s, SEED);
    caravanRuntime(g2);
    expect(g2.s.sponsorCargo).toBeUndefined();
    expect(Number.isFinite(g2.p.gold)).toBe(true);
  });

  it('a plundered sponsored wagon costs nothing more and leaves no sponsor orders', () => {
    const g = realm();
    const cv = sponsor(g);
    const gold = g.p.gold;
    cv.hp = 1;
    // drive until it is hurt to death by any raider, else force via the coarse path with no luck
    for (let t = 0; t < 200 && activeCaravan(g); t += 0.25) g.update(0.25);
    if (activeCaravan(g)) {
      cv.hp = 0.001;
      caravanCoarse(g);
    }
    expect(g.p.gold).toBeGreaterThanOrEqual(gold);
    expect(sponsorOnBook(g).every((o) => o.qty > 0)).toBe(true);
    expect(Object.values(g.s.market.orders).every((o) => o.owner !== SPONSOR_REF || o.side === 'sell')).toBe(true);
  });
});

describe('QA 1334: the beehive across reloads', () => {
  const T0 = Math.ceil(1_700_000_000_000 / DAY_CYCLE_MS) * DAY_CYCLE_MS;
  function hive() {
    const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
    g.wallClock = () => T0;
    const c = g.world.croft!;
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
    g.path = [];
    g.p.gold = 5000;
    g.p.xp.cultivation = xpForLevel(30);
    claimCroft(g);
    for (const m of HIVE_COST.mats) addMat(g.p.inv, m.id, m.qty);
    expect(setupHive(g)).toBe(true);
    return g;
  }

  it('a year offline fills to the cap only; a clock set back never yields negatives', () => {
    const g = hive();
    const back = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    back.wallClock = () => T0 + 365 * 86400_000;
    expect(hiveView(back)!.combs).toBe(HIVE_CAP);
    back.wallClock = () => T0 - 86400_000;
    const v = hiveView(back)!;
    expect(v.combs).toBe(HIVE_CAP);
    expect(v.nextIn).toBeGreaterThanOrEqual(0);
  });
});

describe('QA 1334: camps, curios and long catch-ups', () => {
  it('a bargain at the fire moves gold agent to agent (conserved), and a NaN purse never buys', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    const [s, b] = g.s.agents;
    const mat = MATERIALS.find((m) => m.baseValue > 2)!.id;
    s.bag[mat] = 10;
    s.beliefs[mat] = MAT[mat].baseValue;
    b.beliefs[mat] = MAT[mat].baseValue * 2;
    b.gold = 5000;
    const total = s.gold + b.gold;
    rumourRuntime(g).r.chance = () => true;
    const deal = campTrade(g, [s, b]);
    if (deal) {
      expect(s.gold + b.gold).toBeCloseTo(total, 6);
      expect(b.bag[mat]).toBe(deal.q);
    }
    const s2 = g.s.agents[2];
    const b2 = g.s.agents[3];
    s2.bag[mat] = 10;
    s2.beliefs[mat] = MAT[mat].baseValue;
    b2.beliefs[mat] = MAT[mat].baseValue * 2;
    b2.gold = NaN;
    expect(campTrade(g, [s2, b2])).toBeNull();
    expect(s2.bag[mat]).toBe(10);
  });

  it('every lore kind turns its curio up by the pity count at the latest', () => {
    for (let k = 0; k < ALL_LORES.length; k++) {
      const l = ALL_LORES[k];
      const pity = curioPity(l);
      expect(pity).toBeGreaterThan(0);
      expect(curioRoll(12345, k, 999, pity - 1, 0, l)).toBe(true);
    }
  });

  it('several seeds: a catch-up and a save round trip leave no NaN or negative values', () => {
    for (const seed of [1, 4242, 90210]) {
      const g = new Game(newGame('Tester', seed), seed);
      g.sim.catchUp(3 * 3600, { step: 600 });
      finiteAll(g, `seed ${seed}`);
      const txt = exportSave(g.s);
      const g2 = new Game(importSave(txt), seed);
      finiteAll(g2, `reload ${seed}`);
      expect(g2.s.agents.length).toBe(g.s.agents.length);
      expect(g2.p.gold).toBe(g.p.gold);
    }
  });
});
