import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { MAT, MATERIALS } from '../src/data/items';
import { OUTPOST_NAME } from '../src/data/outpost';
import { T, World } from '../src/game/world';
import { placeOrder } from '../src/game/market';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import {
  CARAVAN_REF,
  CV_MUSTER,
  CV_SLOT,
  ESCORT_RANGE,
  MIN_SHARE,
  TELE_TIME,
  TURN_AT,
  activeCaravan,
  ambushIndex,
  caravanCoarse,
  caravanDoing,
  caravanRoute,
  caravanRuntime,
  caravanTelegraph,
  guardPay,
  playerShare,
  slotStart,
  slotZone,
  startCaravan,
  stockadeRoute,
  toStockade,
  type Caravan,
} from '../src/game/caravans';
import { RNG } from '../src/core/rng';

const SEEDS = [WORLD_SEED, 4242, 3141, 7, 123456, 31337];

/** A realm that already lived a while (agents levelled), with the clock just before a caravan slot. */
function realmBefore(slot: number, lead = 20, seed = 4242): Game {
  const g = new Game(newGame('Tester', seed), seed);
  g.sim.catchUp(4 * 3600, { step: 600 });
  g.s.time = slotStart(g.s.seed, slot) - lead;
  caravanRuntime(g).done = slot - 1;
  return g;
}

/** The first slot from `from` whose caravan runs the stockade road. */
function stockadeSlot(g: Game, from = 4): number {
  let s = from;
  while (!toStockade(g.world, s)) s++;
  return s;
}

const run = (g: Game, secs: number, dt = 0.25) => {
  for (let t = 0; t < secs; t += dt) g.update(dt);
};

/** The player out of the way (far from the road, unhurt), so the trip goes on without them. */
const away = (g: Game) => {
  g.p.x = 30.5;
  g.p.y = 30.5;
  g.p.hp = g.stats.maxHp;
  g.invuln = 1e9;
};
/** No adventurer about (they log off for the test), so the player's share and the pack are the scenario's own. */
const solo = (g: Game) => {
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = Infinity;
  }
};

describe('Caravans 2: the stockade road', () => {
  it('the Mirefen turn of the rotation runs to Sallowmere Stockade; the other zones keep their far ends', () => {
    const w = new World(WORLD_SEED);
    for (let s = 0; s < 27; s++) expect(toStockade(w, s)).toBe(slotZone(s) === 2);
  });

  for (const seed of SEEDS) {
    it(`seed ${seed}: from the town's edge to the stockade's gateway, clear of the croft; ambushes on wild ground`, () => {
      const g = new Game(newGame('Tester', seed), seed);
      const w = g.world;
      const r = stockadeRoute(w)!;
      expect(r, 'a stockade road').toBeTruthy();
      expect(r.length).toBeGreaterThanOrEqual(12);
      expect(w.zoneAt(r[0][0], r[0][1])).toBe(0);
      expect(w.zoneAt(r[1][0], r[1][1])).not.toBe(0);
      const end = r[r.length - 1];
      expect(w.inOutpost(end[0] + 0.5, end[1] + 0.5)).toBe(true);
      expect(r.slice(0, -1).every(([x, y]) => !w.inOutpost(x + 0.5, y + 0.5))).toBe(true);
      for (let i = 1; i < r.length; i++) expect(Math.max(Math.abs(r[i][0] - r[i - 1][0]), Math.abs(r[i][1] - r[i - 1][1]))).toBe(1);
      for (const [x, y] of r) {
        expect(w.walkable(x, y)).toBe(true);
        expect(w.inCroft(x + 0.5, y + 0.5)).toBe(false);
      }
      // mostly road
      const off = r.filter(([x, y]) => w.tile(x, y) !== T.ROAD && w.tile(x, y) !== T.BRIDGE).length;
      expect(off).toBeLessThanOrEqual(8);
      // ambush points: wild, not safe, away from the stockade and the croft (and so on every zone's road)
      const o = w.outpost!;
      const c = w.croft;
      const routes = [r, ...[1, 3, 4].map((z) => caravanRoute(w, z, new RNG(z))!).filter(Boolean)];
      for (const route of routes)
        for (const f of [0.42, 0.45, 0.55, 0.72, 0.85]) {
          const i = ambushIndex(g, route, f);
          const [x, y] = route[i];
          expect(w.zoneAt(x, y)).not.toBe(0);
          expect(w.safeAt(x + 0.5, y + 0.5)).toBe(false);
          expect(Math.hypot(x + 0.5 - (o.bx + o.w / 2), y + 0.5 - (o.by + o.h / 2))).toBeGreaterThanOrEqual(12);
          if (c) expect(x > c.bx - 6 && x < c.bx + c.w + 6 && y > c.by - 6 && y < c.by + c.h + 6).toBe(false);
        }
    });
  }
});

describe('Caravans 2: a live trip to the stockade', () => {
  it('musters bound for the stockade, unloads its town cargo on the factor\'s book and brings the fen load home to the post', () => {
    const g0 = new Game(newGame('Tester', 4242), 4242);
    const slot = stockadeSlot(g0, 6);
    const g = realmBefore(slot);
    // cheap asks on the post for every Greenwood good, so the wagon has town cargo to take out
    for (const m of MATERIALS) if (m.tier === 1) placeOrder(g.s.market, g.settlement, g.now, 'player', 'sell', m.id, Math.max(0.1, m.baseValue * 0.5), 20);
    run(g, 25);
    const cv = activeCaravan(g)!;
    expect(cv).toBeTruthy();
    expect(cv.dest).toBe('stockade');
    expect(cv.load.length).toBeGreaterThan(0);
    expect(g.chat.some((m) => m.text.includes(`bound for ${OUTPOST_NAME}`))).toBe(true);
    cv.hp = cv.maxHp = 1e9; // it makes it there and back
    const rt = caravanRuntime(g);
    const cargo = cv.cargo;
    // the player walks with it all the way
    let unloadedAt = -1;
    for (let t = 0; t < 1200 && activeCaravan(g); t += 0.25) {
      g.p.x = cv.x + 0.6;
      g.p.y = cv.y;
      g.p.hp = g.stats.maxHp;
      g.update(0.25);
      if (unloadedAt < 0 && rt.unloaded) unloadedAt = t;
    }
    expect(activeCaravan(g)).toBeNull();
    expect(rt.unloaded).toBe(1);
    expect(rt.arrived).toBe(1);
    expect(g.chat.some((m) => m.text.includes(`reached ${OUTPOST_NAME}`))).toBe(true);
    // the fen load went up on the post's book (resting or sold at once)
    const sold = (g.s.ledger.goldOut['caravan goods'] ?? 0) > 0;
    const resting = g.s.market.orders.filter((o) => o.owner === CARAVAN_REF && o.side === 'sell');
    expect(sold || resting.length > 0).toBe(true);
    for (const o of resting) expect(o.price).toBeGreaterThanOrEqual(Math.round(MAT[o.mat].baseValue * 0.85 * 10) / 10 - 0.05);
    expect(cargo).toBeTruthy();
    expect(g.chat.some((m) => m.text.includes(`${MAT[cargo!.mat].name} go up on the factor's book`))).toBe(true);
    // the player walked beside it the whole way: their full share, and the guard goal
    expect(g.p.stats.caravans).toBe(1);
    expect(g.chat.some((m) => /your share: 100%/.test(m.text))).toBe(true);
    expect(GOALS.find((x) => x.id === 'caravan')!.check(g)).toBe(true);
    // buying the caravan's goods: the money leaves with the factor (its own ledger line)
    const o = g.s.market.orders.find((x) => x.owner === CARAVAN_REF && x.side === 'sell');
    if (o) {
      const before = g.s.ledger.goldOut['caravan goods'] ?? 0;
      g.p.gold += 1e5;
      // enough to reach the caravan's ask (cheaper asks fill first)
      const depth = g.s.market.orders.filter((x) => x.mat === o.mat && x.side === 'sell' && x.owner !== 'player' && x.price <= o.price).reduce((n, x) => n + x.qty, 0);
      placeOrder(g.s.market, g.settlement, g.now, 'player', 'buy', o.mat, o.price, depth);
      expect(g.s.ledger.goldOut['caravan goods'] ?? 0).toBeGreaterThan(before);
    }
  });

  it('an ambush is telegraphed: the wagon halts, the brush stirs off the road, then the pack rises there', () => {
    const g = realmBefore(stockadeSlot(new Game(newGame('Tester', 4242), 4242), 6));
    away(g);
    solo(g);
    run(g, 25);
    const cv = activeCaravan(g)!;
    cv.hp = cv.maxHp = 1e9;
    for (let t = 0; t < 600 && !cv.tele; t += 0.25) g.update(0.25);
    expect(cv.tele).toBeTruthy();
    expect(cv.sprung).toBe(0);
    expect(cv.raiders.length).toBe(0);
    const tel = caravanTelegraph(g)!;
    expect(tel.spots.length).toBeGreaterThan(0);
    for (const [x, y] of tel.spots) {
      expect(g.world.walkable(x, y)).toBe(true);
      expect(g.world.safeAt(x + 0.5, y + 0.5)).toBe(false);
      expect(Math.hypot(x + 0.5 - cv.x, y + 0.5 - cv.y)).toBeGreaterThanOrEqual(2.5);
    }
    const [x0, y0] = [cv.x, cv.y];
    g.update(1);
    expect([cv.x, cv.y]).toEqual([x0, y0]); // halted
    expect(caravanTelegraph(g)!.k).toBeGreaterThan(0.2);
    run(g, TELE_TIME);
    expect(cv.tele).toBeNull();
    expect(cv.sprung).toBe(1);
    expect(cv.raiders.length).toBe(tel.spots.length);
    expect(g.monsters.filter((m) => !m.dead && m.target === CARAVAN_REF).length).toBeGreaterThan(0);
  });

  it('hard pressed on the way out, the drovers turn back; brought home it pays half and counts no goal', () => {
    const g = realmBefore(stockadeSlot(new Game(newGame('Tester', 4242), 4242), 6));
    away(g);
    solo(g);
    run(g, 25);
    const cv = activeCaravan(g)!;
    for (let t = 0; t < 600 && cv.sprung === 0; t += 0.25) {
      cv.hp = cv.maxHp; // until the first pack is on it
      g.update(0.25);
    }
    expect(cv.raiders.length).toBeGreaterThan(0);
    expect(cv.phase).toBe('out');
    cv.hp = cv.maxHp * (TURN_AT - 0.05);
    g.update(0.1);
    expect(cv.phase).toBe('back');
    expect(cv.turned).toBe(true);
    expect(caravanRuntime(g).turned).toBe(1);
    expect(g.chat.some((m) => /turns back for Brindlehollow/.test(m.text))).toBe(true);
    // the player fights its raiders off and sees it home
    const pay0 = g.s.ledger.goldIn['caravan'] ?? 0;
    for (const m of cv.raiders) for (let k = 0; k < 50 && !m.dead; k++) g.hitMonster(m, m.maxHp, 'player');
    g.update(0.1);
    expect(cv.raiders.length).toBe(0);
    expect(cv.raidDmg).toBeGreaterThan(0);
    expect(cv.pDmg.player).toBe(cv.raidDmg);
    expect(playerShare(cv)).toBeGreaterThanOrEqual(1 - 1e-9);
    cv.hp = cv.maxHp = 1e9;
    const gold0 = g.p.gold;
    for (let t = 0; t < 900 && activeCaravan(g); t += 0.25) g.update(0.25);
    expect(activeCaravan(g)).toBeNull();
    expect(g.chat.some((m) => /turned back short of/.test(m.text))).toBe(true);
    const got = g.p.gold - gold0;
    // half pay (the player's own kills dropped their gold on the ground, not in the purse)
    expect(got).toBeGreaterThanOrEqual(Math.floor(guardPay(cv.level) * 0.5 * 0.9) - 1);
    expect(got).toBeLessThanOrEqual(Math.ceil(guardPay(cv.level) * 0.5 * 1.1) + 1);
    expect(g.s.ledger.goldIn['caravan'] ?? 0).toBeGreaterThan(pay0);
    expect(g.p.stats.caravans ?? 0).toBe(0);
  });
});

describe('Caravans 2: the player\'s share', () => {
  const trip = (slot = 5) => {
    const g = realmBefore(slot);
    away(g);
    run(g, 25);
    const cv = activeCaravan(g)!;
    cv.hp = cv.maxHp = 1e9;
    return { g, cv };
  };

  it('counts time beside the rolling wagon and damage to its raiders; under the floor pays nothing', () => {
    const { g, cv } = trip();
    run(g, CV_MUSTER + 1);
    expect(cv.phase).toBe('out');
    expect(playerShare(cv)).toBe(0);
    // beside it for a while, then off
    for (let t = 0; t < 10; t += 0.25) {
      g.p.x = cv.x + 1;
      g.p.y = cv.y;
      g.update(0.25);
    }
    away(g);
    run(g, 10);
    const s1 = playerShare(cv);
    expect(s1).toBeGreaterThan(0.3);
    expect(s1).toBeLessThan(0.7);
    // a raider hit by the player and by a guard: the damage share is the player's part of it
    const m = g.spawnLoose(g.world.spawners[0].def, 5, cv.x + 2, cv.y);
    cv.raiders.push(m);
    const a = g.s.agents.find((x) => x.online)!;
    g.hitMonster(m, 10, 'player');
    g.hitMonster(m, 30, a.id);
    const s2 = playerShare(cv);
    let all = cv.raidDmg;
    for (const r of cv.raiders) for (const v of r.contrib.values()) all += v;
    expect(s2).toBeCloseTo(Math.min(1, s1 + ((cv.pDmg.player ?? 0) + (m.contrib.get('player') ?? 0)) / all), 6);
    expect(s2).toBeGreaterThan(s1);
    // a share under the floor is not paid
    const { g: h, cv: cv2 } = trip(8);
    run(h, CV_MUSTER + 1);
    const gold0 = h.p.gold;
    for (let t = 0; t < 900 && activeCaravan(h); t += 0.25) {
      // only the last stretch beside it
      if (cv2.phase === 'back' && cv2.i < 3) (h.p.x = cv2.x + 0.5), (h.p.y = cv2.y), (h.invuln = 1e9);
      h.update(0.25);
    }
    expect(activeCaravan(h)).toBeNull();
    expect(playerShare(cv2)).toBeLessThan(MIN_SHARE);
    expect(h.p.gold).toBe(gold0);
    expect(h.chat.some((m) => /caravan master pays you/.test(m.text))).toBe(false);
  });

  it('guards show what they are doing; the banner data follows the trip', () => {
    const { g, cv } = trip();
    const guard = g.s.agents.find((a) => a.task.ref === CARAVAN_REF);
    if (guard) expect(caravanDoing(g, guard)).toContain('Guarding the caravan to');
    expect(caravanTelegraph(g)).toBeNull();
    expect(Math.hypot(g.p.x - cv.x, g.p.y - cv.y)).toBeGreaterThan(ESCORT_RANGE);
  });
});

describe('Caravans 2: offline catch-up', () => {
  it('a trip under way and each missed muster resolve coarsely: guards paid or the caravan lost, goods on the book', () => {
    const g = realmBefore(stockadeSlot(new Game(newGame('Tester', 4242), 4242), 6));
    away(g);
    run(g, 25);
    const cv: Caravan = activeCaravan(g)!;
    expect(cv).toBeTruthy();
    const rt = caravanRuntime(g);
    const c0 = { ...rt.coarse };
    const pay0 = g.s.ledger.goldIn['caravan'] ?? 0;
    // the player walked half of it, then stepped away: their share still pays if it arrives
    cv.rolled = 100;
    cv.pNear.player = 60;
    // twelve slots later
    g.s.time += CV_SLOT * 12;
    caravanCoarse(g);
    expect(activeCaravan(g)).toBeNull();
    expect(g.s.agents.some((a) => a.task.ref === CARAVAN_REF)).toBe(false);
    const n = rt.coarse.arrived + rt.coarse.plundered - c0.arrived - c0.plundered;
    expect(n).toBeGreaterThanOrEqual(12);
    expect(n).toBeLessThanOrEqual(13);
    expect(rt.coarse.arrived).toBeGreaterThan(c0.arrived);
    expect(g.s.ledger.goldIn['caravan'] ?? 0).toBeGreaterThan(pay0);
    // stockade trips put fen goods up (resting or sold)
    expect(g.s.market.orders.some((o) => o.owner === CARAVAN_REF) || (g.s.ledger.goldOut['caravan goods'] ?? 0) > 0).toBe(true);
    // deeds for the Chronicle
    expect(g.s.agents.some((a) => (a.deeds ?? []).some((d) => d.text.startsWith('Guarded the caravan to ') || d.text.startsWith('Lost the caravan to ')))).toBe(true);
    // not replayed live; the next slot musters as usual
    run(g, 5);
    expect(activeCaravan(g)).toBeNull();
    expect(startCaravan(g, rt.done + 1)).toBeTruthy();
  });

  it('the realm catch-up runs caravans (cheaply) and stays deterministic', () => {
    const snap = () => {
      const g = new Game(newGame('Tester', 99), 99);
      g.sim.catchUp(12 * 3600, { step: 300 });
      const rt = caravanRuntime(g);
      return [rt.coarse.arrived, rt.coarse.plundered, Math.round(g.s.ledger.goldIn['caravan'] ?? 0), g.s.market.orders.filter((o) => o.owner === CARAVAN_REF).length];
    };
    const a = snap();
    expect(a[0] + a[1]).toBeGreaterThanOrEqual(20);
    expect(a[0]).toBeGreaterThan(0);
    expect(snap()).toEqual(a);
  });
});

describe('Caravans 2: saves and the goal', () => {
  it('runtime only: a save made mid-trip loads without it; the guard count survives a round trip', () => {
    const g = realmBefore(5);
    run(g, 25 + CV_MUSTER + 5);
    expect(activeCaravan(g)?.phase).toBe('out');
    g.p.stats.caravans = 3;
    const back = importSave(exportSave(g.s));
    expect(back.player.stats.caravans).toBe(3);
    // the caravan's telegraph (`tele`) is runtime only; the save's own play data (`GameState.tele`) is another thing
    expect(JSON.stringify({ ...back, tele: undefined })).not.toContain('"tele"');
    const h = new Game(back, 4242);
    expect(activeCaravan(h)).toBeNull();
    h.update(0.25);
    expect(activeCaravan(h)).toBeNull(); // the slot under way is not replayed
  });

  it('"Wagon Guard" comes after the stockade goal and checks guarded arrivals', () => {
    const goal = GOALS.find((x) => x.id === 'caravan')!;
    expect(goal.requires).toBe('outpost');
    const order = GOAL_ORDER.map((x) => x.id);
    expect(order.indexOf('caravan')).toBe(order.indexOf('outpost') + 1);
    const g = new Game(newGame('Tester', 4242), 4242);
    expect(goal.check(g)).toBe(false);
    g.p.stats.caravans = 1;
    expect(goal.check(g)).toBe(true);
  });
});
