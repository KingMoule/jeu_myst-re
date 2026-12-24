import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { BURROW_TIME, GUARD_MUL, MEND_MAX, burrowed, guarding } from '../src/game/behaviors';
import { campHeld, pruneCampTimers } from '../src/game/camps';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { avgPrice } from '../src/game/market';
import { migrate, newGame } from '../src/game/save';
import { REALM_CAP } from '../src/game/sim';
import { bagSize } from '../src/game/inventory';
import { INV_SIZE } from '../src/game/state';

// QA19: overkill shares, camp timers of vanished camps, the chunked catch-up, arrivals, burrow/mend/shield edges,
// a new player's first minutes and long realms.
const SEED = 1919;

const mockRandom = (seed: number) => {
  const rr = new RNG(seed);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
};
beforeEach(() => {
  mockRandom(19);
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = (seed = SEED) => new Game(newGame('Wren', seed), seed);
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
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(bagSize(g.p.inv)).toBe(INV_SIZE); // (the slots: what a beast leaves lies in the pouch behind them, items2.md, and takes none)
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y)), `${a.name} on walkable ground`).toBe(true);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  for (const o of g.s.market.orders) {
    expect(o.qty, `order ${o.id}`).toBeGreaterThan(0);
    expect(o.price, `order ${o.id}`).toBeGreaterThan(0);
  }
  for (const m of g.monsters) {
    expect(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.hp), m.def.id).toBe(true);
    expect(m.hp).toBeLessThanOrEqual(m.maxHp + 1e-6);
  }
}

// ---------------------------------------------------------------------------------------------------------------
describe('QA19: camp shares and timers', () => {
  it('an overkill finisher does not steal the cache: contribution counts only the health actually taken', () => {
    const g = fresh();
    const c = g.world.camps[0];
    const members = g.monsters.filter((m) => m.camp === c.i);
    const a = g.s.agents[0];
    const ga0 = a.gold;
    const d0 = drift(g);
    for (const m of members) {
      // the adventurer does the real work (90%), the player lands one absurd blow at the end
      g.hitMonster(m, 1, a.id);
      while (m.hp > m.maxHp * 0.1) g.hitMonster(m, m.maxHp * 0.05, a.id);
      g.hitMonster(m, 1e9, 'player');
      expect(m.dead).toBe(true);
      const total = [...m.contrib.values()].reduce((s, v) => s + v, 0);
      expect(total).toBeLessThanOrEqual(m.maxHp + 1e-6);
      expect(m.contrib.get('player')!).toBeLessThanOrEqual(m.maxHp * 0.11);
    }
    expect(campHeld(g, c.i)).toBe(false);
    // the adventurer earned the cache (before the fix the 1e9 blow made their share ~0%)
    expect(a.gold).toBeGreaterThan(ga0);
    expect(g.s.ledger.goldIn['camp cache'] ?? 0).toBeGreaterThan(0);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-6);
    sane(g);
  });

  it('respawn timers of camps the map no longer has are pruned on load; real ones survive', () => {
    const g = fresh();
    const n = g.world.camps.length;
    for (const m of g.monsters.filter((m) => m.camp === 0)) g.hitMonster(m, 1e9, 'player');
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.camps[n] = raw.time + 100;
    raw.camps[n + 40] = raw.time + 200;
    const h = new Game(migrate(raw), SEED);
    expect(Object.keys(h.s.camps ?? {})).toEqual(['0']);
    expect(campHeld(h, 0)).toBe(false);
    // the realm runs past the respawn and the camp returns, no stray timers come back
    h.s.time = h.s.camps![0] + 1;
    for (let i = 0; i < 8; i++) h.update(0.25);
    expect(campHeld(h, 0)).toBe(true);
    expect(Object.keys(h.s.camps ?? {})).toEqual([]);
    const s: any = { camps: { 0: 5, 2: 6, 3: 7, x: 1 } };
    pruneCampTimers(s, 3);
    expect(Object.keys(s.camps).sort()).toEqual(['0', '2']);
    pruneCampTimers({} as any, 3); // no timers: no-op
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA19: the chunked catch-up', () => {
  it('draining catchUpSteps by hand gives exactly the realm catchUp gives; progress climbs to 1', () => {
    mockRandom(7);
    const a = fresh();
    a.sim.catchUp(4 * 3600);
    mockRandom(7);
    const b = fresh();
    const it = b.sim.catchUpSteps(4 * 3600);
    const seen: number[] = [];
    let r = it.next();
    while (!r.done) {
      seen.push(r.value);
      r = it.next();
    }
    expect(r.value.steps).toBe(seen.length);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    expect(seen[seen.length - 1]).toBe(1);
    expect(JSON.stringify(b.s)).toBe(JSON.stringify(a.s));
    expect(b.sim.isQuiet).toBe(false);
  }, 60000);

  it('a save taken halfway through the drain is sane and loads; the drain then finishes cleanly', () => {
    const g = fresh();
    const it = g.sim.catchUpSteps(6 * 3600, { step: 300 });
    for (let i = 0; i < 30; i++) expect(it.next().done).toBe(false);
    expect(g.sim.isQuiet).toBe(true);
    const mid = JSON.parse(JSON.stringify(g.s));
    expect(badNumbers(mid)).toEqual([]);
    const h = new Game(migrate(mid), SEED);
    expect(h.sim.isQuiet).toBe(false);
    for (let i = 0; i < 40; i++) h.update(0.25);
    sane(h);
    let r = it.next();
    while (!r.done) r = it.next();
    expect(r.value.steps).toBe(72);
    expect(g.sim.isQuiet).toBe(false);
    for (let i = 0; i < 40; i++) g.update(0.25);
    sane(g);
  }, 60000);

  it('below in the Hollow Stair the generator finishes in one go on the overworld and keeps the floor', () => {
    const g = fresh();
    enterDelve(g, 1, 1919);
    const floor = g.world;
    const t0 = g.now;
    const it = g.sim.catchUpSteps(2 * 3600);
    const r = it.next();
    expect(r.done).toBe(true);
    expect(g.now).toBeGreaterThanOrEqual(t0 + 2 * 3600 - 1e-6);
    expect(g.delve).not.toBeNull();
    expect(g.world).toBe(floor);
    expect(g.sim.isQuiet).toBe(false);
    for (let i = 0; i < 20; i++) g.update(0.25);
    leaveDelve(g);
    for (let i = 0; i < 20; i++) g.update(0.25);
    sane(g);
  }, 60000);
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA19: arrivals', () => {
  it('a full realm stays at the cap through catch-ups, reloads and live play; everyone stands on open ground', () => {
    const g = fresh();
    while (g.s.agents.length < REALM_CAP) g.sim.addAgent(g.r.int(1, 40), true);
    expect(g.sim.roomForArrival()).toBe(false);
    g.sim.catchUp(8 * 3600, { step: 600 });
    expect(g.s.agents.length).toBeLessThanOrEqual(REALM_CAP);
    const h = roundTrip(g);
    for (let i = 0; i < 2400; i++) h.update(0.25);
    expect(h.s.agents.length).toBeLessThanOrEqual(REALM_CAP);
    expect(new Set(h.s.agents.map((a) => a.id)).size).toBe(h.s.agents.length);
    sane(h);
  }, 90000);
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA19: behaviours', () => {
  const arena = () => {
    const g = fresh();
    g.monsters = [];
    g.invuln = 0;
    const c = g.world.camps.find((k) => k.zone === 1)!;
    return { g, x: c.x + 0.5, y: c.y + 0.5 };
  };

  it('a burrowed camp member cannot be struck, targeted or looted, and keeps its camp held', () => {
    const { g, x, y } = arena();
    g.p.x = x + 10;
    g.p.y = y;
    g.p.hp = 1e9;
    const mole = g.spawnLoose(MONSTER['cinder_mole'], 12, x, y);
    mole.camp = 999; // not a real camp: no clear, just a tag
    mole.target = 'player';
    mole.burrowAt = 0;
    g.updateMonsters(0.05); // quarry stands off: it dives
    expect(burrowed(mole)).toBe(true);
    const hp = mole.hp;
    const loot = g.loot.length;
    g.hitMonster(mole, 1e9, 'player');
    g.hitMonster(mole, 1e9, g.s.agents[0].id);
    g.playerHit(mole, 50);
    expect(mole.hp).toBe(hp);
    expect(mole.dead).toBeFalsy();
    expect(mole.contrib.size).toBe(0);
    expect(g.loot.length).toBe(loot);
    g.p.x = mole.x + 0.5;
    g.p.y = mole.y;
    expect(g.nearestMonster(5)).toBeNull();
    // it surfaces within BURROW_TIME, then a blow lands
    for (let t = 0; t < BURROW_TIME + 0.3; t += 0.05) {
      g.s.time += 0.05;
      g.updateMonsters(0.05);
    }
    expect(burrowed(mole)).toBe(false);
    g.hitMonster(mole, 1e9, 'player');
    expect(mole.dead).toBe(true);
    sane(g);
  });

  it('a mender over a long brawl never heals past its cap nor anyone past full', () => {
    const { g, x, y } = arena();
    g.p.x = x + 30;
    g.p.y = y;
    const md = g.spawnLoose(MONSTER['fen_tender'], 15, x, y);
    const kin = [0, 1, 2].map((i) => g.spawnLoose(MONSTER['mud_gulper'], 15, x + 1 + i * 0.5, y + 0.5));
    md.target = 'player';
    let healed = 0;
    for (let i = 0; i < 1200; i++) {
      for (const k of kin) {
        k.target = 'player';
        k.x = x + 1;
        k.y = y + 0.5;
        if (k.hp > k.maxHp * 0.2) k.hp = k.maxHp * 0.2;
      }
      const before = kin.reduce((s, k) => s + k.hp, 0);
      md.x = x;
      md.y = y;
      g.s.time += 0.1;
      g.updateMonsters(0.1);
      healed += Math.max(0, kin.reduce((s, k) => s + k.hp, 0) - before);
      for (const k of kin) expect(k.hp).toBeLessThanOrEqual(k.maxHp + 1e-9);
    }
    expect(md.mends ?? 0).toBeLessThanOrEqual(MEND_MAX);
    expect(md.mends ?? 0).toBeGreaterThan(0);
    expect(healed).toBeLessThanOrEqual(MEND_MAX * kin[0].maxHp * 0.15 + 1e-6);
  });

  it('shield arc: front guarded (incl. straight above/below), back open, a vanished quarry falls back to facing', () => {
    const { g, x, y } = arena();
    g.p.x = x + 1;
    g.p.y = y;
    g.p.hp = 1e9;
    const m = g.spawnLoose(MONSTER['bandit'], 10, x, y);
    m.target = 'player';
    m.guardOpenUntil = 0;
    const [a, b] = g.s.agents;
    for (const ag of [a, b]) (ag.online = true), (ag.hp = 1e6);
    const at = (ag: typeof a, dx: number, dy: number) => ((ag.x = x + dx), (ag.y = y + dy), guarding(g, m, ag.id));
    expect(at(a, 1.5, 0)).toBe(true); // same side as its quarry
    expect(at(a, 0.1, 2)).toBe(true); // right below it
    expect(at(a, -1.5, 0)).toBe(false); // behind
    expect(at(a, -1.5, -2)).toBe(false);
    // the quarry walks round to the other side: front flips
    g.p.x = x - 1;
    expect(at(a, -1.5, 0)).toBe(true);
    expect(at(b, 1.5, 0)).toBe(false);
    // quarry gone (an adventurer logged out): the bearer keeps facing where it faced, no NaN
    m.target = b.id;
    b.online = false;
    m.face = 1;
    expect(at(a, 1.5, 0)).toBe(true);
    expect(at(a, -1.5, 0)).toBe(false);
    // damage ratio matches GUARD_MUL (armour aside): compare a guarded and an open blow of the same size
    m.target = 'player';
    g.p.x = x + 1;
    m.hp = m.maxHp = 1e7;
    a.x = x + 1.5;
    g.hitMonster(m, 10000, a.id);
    const guarded = 1e7 - m.hp;
    a.x = x - 1.5;
    const h1 = m.hp;
    g.hitMonster(m, 10000, a.id);
    expect(guarded / (h1 - m.hp)).toBeCloseTo(GUARD_MUL, 2);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA19: a new player and a long realm', () => {
  it('a new player clicking about for a few minutes: progress, a save round trip mid-fight, nothing odd', () => {
    const g = fresh();
    g.sim.catchUp(3600, { step: 300 });
    const xp0 = g.p.xp.combat ?? 0;
    for (let i = 0; i < 4 * 240; i++) {
      if (i % 8 === 0 && !g.action) {
        const m = g.monsters.filter((m) => !m.dead && !m.boss && m.level <= 3).sort((p, q) => Math.hypot(p.x - g.p.x, p.y - g.p.y) - Math.hypot(q.x - g.p.x, q.y - g.p.y))[0];
        if (m) g.clickWorld(m.x, m.y - 0.3 * m.size);
      }
      if (g.p.hp < g.stats.maxHp * 0.3) g.p.hp = g.stats.maxHp; // a careful player rests
      g.update(0.25);
      if (i === 480) {
        const h = roundTrip(g);
        sane(h);
        expect(h.p.xp.combat ?? 0).toBe(g.p.xp.combat ?? 0);
      }
    }
    expect(g.p.xp.combat ?? 0).toBeGreaterThan(xp0);
    sane(g);
  }, 60000);

  it('two days of realm with live stretches: prices finite and positive, books balance', () => {
    mockRandom(1999);
    const g = fresh(1999);
    const d0 = drift(g);
    for (let k = 0; k < 4; k++) {
      g.sim.catchUp(12 * 3600, { step: 600 });
      for (let i = 0; i < 400; i++) g.update(0.25);
      expect(Math.abs(drift(g) - d0), `stretch ${k}`).toBeLessThan(1);
    }
    for (const id of Object.keys(g.s.market.history)) {
      const p = avgPrice(g.s.market, id, g.now);
      expect(Number.isFinite(p) && p > 0, `${id} ${p}`).toBe(true);
    }
    sane(g);
    const h = roundTrip(g, 1999);
    expect(JSON.stringify(h.s)).toBe(JSON.stringify(g.s));
  }, 180000);
});
