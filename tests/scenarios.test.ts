import { guildBankTotal } from '../src/game/guilds';
import { describe, expect, it } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { newGame, migrate, exportSave, importSave } from '../src/game/save';
import { placeOrder, cancelOrder, newMarket, listItem, buyListing, delistItem, MARKET_TAX, type Settlement } from '../src/game/market';
import { bagSize, countMat, freeSlots } from '../src/game/inventory';
import { INV_SIZE, type GameState } from '../src/game/state';
import { BASE, MAT, MATERIALS, AFFIXES } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { makeItem } from '../src/game/loot';

/** Seed for the game + sim RNGs so these long runs are reproducible. */
const SEED = 1101;

// ------------------------------------------------------------------ helpers

/** Every number reachable from `o` is finite. Returns the offending paths. */
function nonFinite(o: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof o === 'number') {
    if (!Number.isFinite(o)) out.push(path);
  } else if (o && typeof o === 'object' && !seen.has(o)) {
    seen.add(o);
    for (const [k, v] of Object.entries(o)) nonFinite(v, `${path}.${k}`, out, seen);
  }
  return out;
}

function totalGold(g: Game) {
  const m = g.s.market;
  const escrow = m.orders.filter((o) => o.side === 'buy').reduce((s, o) => s + o.price * o.qty, 0);
  return g.s.agents.reduce((s, a) => s + a.gold, 0) + g.p.gold + escrow + m.mailbox.gold + guildBankTotal(g.s);
}

function checkInvariants(g: Game) {
  const s = g.s;
  expect(nonFinite(s)).toEqual([]);
  expect(s.player.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(bagSize(s.player.inv)).toBe(INV_SIZE); // (the slots: what a beast leaves lies in the pouch behind them, items2.md, and takes none)
  for (const e of s.player.inv) if (e?.kind === 'mat') expect(e.qty).toBeGreaterThan(0);
  for (const a of s.agents) {
    expect(a.gold, `${a.name} gold`).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], `unknown mat ${k}`).toBeTruthy();
      expect(v, `${a.name} bag ${k}`).toBeGreaterThanOrEqual(0);
    }
    for (const m of MATERIALS) expect(a.beliefs[m.id], `${a.name} belief ${m.id}`).toBeGreaterThan(0);
  }
  for (const o of s.market.orders) {
    expect(o.qty).toBeGreaterThan(0);
    expect(o.price).toBeGreaterThan(0);
    expect(MAT[o.mat]).toBeTruthy();
  }
  for (const l of s.market.listings) expect(l.price).toBeGreaterThan(0);
  for (const h of Object.values(s.market.history)) for (const t of h) expect(t.p > 0 && t.q > 0).toBe(true);
  for (const v of [...Object.values(s.ledger.goldIn), ...Object.values(s.ledger.goldOut)]) expect(v).toBeGreaterThanOrEqual(0);
}

/** Put the player right next to a tile (on a walkable neighbour). */
function standNear(g: Game, x: number, y: number) {
  const a = g.world.approachTile(x, y, x, y + 1)!;
  expect(a).toBeTruthy();
  g.p.x = a[0] + 0.5;
  g.p.y = a[1] + 0.5;
  g.path = [];
}

function tick(g: Game, seconds: number, dt = 0.05) {
  for (let t = 0; t < seconds; t += dt) g.update(dt);
}

function isValidItem(it: any) {
  expect(BASE[it.base]).toBeTruthy();
  expect(it.name.length).toBeGreaterThan(2);
  expect(it.name).not.toMatch(/undefined|NaN/);
  expect(Number.isFinite(it.dmg) && Number.isFinite(it.armor) && Number.isFinite(it.hp)).toBe(true);
  const stats = new Set<string>();
  for (const a of it.affixes) {
    expect(Number.isFinite(a.value)).toBe(true);
    expect(a.value).toBeGreaterThan(0);
    expect(AFFIXES.some((d) => d.stat === a.stat)).toBe(true);
    expect(stats.has(a.stat)).toBe(false);
    stats.add(a.stat);
  }
}

// ------------------------------------------------------------------ new player

describe('new player flow', () => {
  it('spawns in town with a weapon, food and no goals done', () => {
    const g = new Game(newGame('Newbie', SEED), SEED);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    expect(g.world.inTown(g.p.x, g.p.y)).toBe(true);
    expect(g.p.equip.weapon).toBeTruthy();
    expect(countMat(g.p.inv, 'food_minnow')).toBe(5);
    expect(g.p.goalsDone).toEqual([]);
    expect(g.p.hp).toBeLessThanOrEqual(g.stats.maxHp);
    g.checkGoals();
    expect(g.p.goalsDone).toEqual([]);
    checkInvariants(g);
  });

  it('completes the first goal by chopping a pine and gets paid once', () => {
    const g = new Game(newGame('Newbie', SEED), SEED);
    const node = g.world.nodes.find((n) => n.def.id === 'tree_pine' && g.world.approachTile(n.x, n.y, n.x, n.y + 1))!;
    standNear(g, node.x, node.y);
    const gold0 = g.p.gold;
    let chopped = 0;
    for (let i = 0; i < 40 && countMat(g.p.inv, 'log_pine') < 5; i++) {
      if (node.charges <= 0) node.charges = 5; // refill for the test
      if (g.action?.type !== 'gather') g.startGather(node);
      tick(g, 1);
      chopped = countMat(g.p.inv, 'log_pine');
    }
    expect(chopped).toBeGreaterThanOrEqual(5);
    expect(g.p.xp.logging).toBeGreaterThan(0);
    expect(g.p.goalsDone).toContain('chop');
    expect(g.p.gold).toBe(gold0 + 15);
    g.checkGoals();
    expect(g.p.goalsDone.filter((x) => x === 'chop').length).toBe(1);
  });
});

// ------------------------------------------------------------------ combat

describe('combat', () => {
  it('kills monsters, drops valid loot, picks it up and tracks kills', () => {
    const g = new Game(newGame('Fighter', SEED), SEED);
    g.r = new RNG(7);
    const gold0 = g.p.gold;
    let kills = 0;
    for (let i = 0; i < 40; i++) {
      const m = g.monsters.find((m) => !m.dead && m.level <= 5)!;
      g.hitMonster(m, 1e9, 'player');
      expect(m.dead).toBe(true);
      kills++;
    }
    expect(g.p.stats.kills).toBe(kills);
    expect(g.p.xp.combat).toBeGreaterThan(0);
    expect(g.loot.length).toBeGreaterThan(0);
    for (const l of g.loot) {
      expect(Number.isFinite(l.x) && Number.isFinite(l.y) && Number.isFinite(l.gold)).toBe(true);
      expect(g.world.walkable(Math.floor(l.x), Math.floor(l.y))).toBe(true);
      if (l.entry?.kind === 'item') isValidItem(l.entry.item);
      if (l.entry?.kind === 'mat') expect(l.entry.qty).toBeGreaterThan(0);
    }
    // walk over every pile
    const piles = [...g.loot];
    for (const l of piles) {
      g.p.x = l.x;
      g.p.y = l.y;
      g.update(0.05);
    }
    expect(g.p.gold).toBeGreaterThan(gold0);
    expect(g.p.gold).toBe(Math.round(g.p.gold)); // loot gold is whole
    checkInvariants(g);
  });

  it('respawns monsters after kills', () => {
    const g = new Game(newGame('Fighter', SEED), SEED);
    const sp = g.world.spawners[0];
    const before = sp.alive;
    for (const m of g.monsters.filter((m) => m.spawner === sp.idx)) g.hitMonster(m, 1e9, 'player');
    expect(sp.alive).toBe(0);
    tick(g, 70, 0.5);
    expect(sp.alive).toBeGreaterThan(0);
    expect(sp.alive).toBeLessThanOrEqual(before);
  });

  it('player death costs 10% gold and respawns in town at full health', () => {
    const g = new Game(newGame('Doomed', SEED), SEED);
    g.p.gold = 1000;
    g.p.x = 30.5;
    g.p.y = 30.5;
    g.hurtPlayer(1e9, 50, 'a test');
    expect(g.p.stats.deaths).toBe(1);
    expect(g.p.gold).toBe(900);
    expect(g.p.hp).toBe(g.stats.maxHp);
    expect(g.world.inTown(g.p.x, g.p.y)).toBe(true);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    // invulnerable right after
    g.hurtPlayer(1e9, 50, 'a test');
    expect(g.p.stats.deaths).toBe(1);
    expect(g.s.ledger.goldOut.death).toBe(100);
  });

  it('a real fight in the field resolves without NaN', () => {
    const g = new Game(newGame('Brawler', SEED), SEED);
    const m = g.monsters.find((x) => x.level <= 2)!;
    g.p.x = m.x;
    g.p.y = m.y + 0.8;
    g.action = { type: 'attack', monster: m as Monster };
    for (let i = 0; i < 600 && !m.dead; i++) g.update(0.05);
    expect(m.dead).toBe(true);
    expect(Number.isFinite(g.p.hp)).toBe(true);
    checkInvariants(g);
  });
});

// ------------------------------------------------------------------ gathering

describe('gathering', () => {
  it('depletes a node, then it respawns', () => {
    const g = new Game(newGame('Miner', SEED), SEED);
    const node = g.world.nodes.find((n) => n.def.id === 'rock_copper' && g.world.approachTile(n.x, n.y, n.x, n.y + 1))!;
    // keep the sim from touching our node
    g.s.agents.forEach((a) => (a.toggleAt = 1e12));
    node.charges = 3;
    g.invuln = 1e9; // wolves roam near some veins; this test is about the node
    standNear(g, node.x, node.y);
    g.startGather(node);
    tick(g, 12);
    expect(node.charges).toBe(0);
    expect(countMat(g.p.inv, 'ore_copper')).toBeGreaterThanOrEqual(3);
    expect(g.p.xp.mining).toBeGreaterThanOrEqual(3 * node.def.xp);
    expect(g.action).toBeNull(); // stops when depleted
    expect(node.respawnAt).toBeGreaterThan(g.now);
    tick(g, node.def.respawn * 1.4, 0.5);
    expect(node.charges).toBeGreaterThan(0);
    expect(node.respawnAt).toBe(0);
  });

  it('refuses nodes above the player level', () => {
    const g = new Game(newGame('Miner', SEED), SEED);
    const node = g.world.nodes.find((n) => n.def.level > 1)!;
    g.startGather(node);
    expect(g.action).toBeNull();
  });
});

// ------------------------------------------------------------------ crafting

describe('crafting', () => {
  function atStation(g: Game, id: 'forge' | 'workbench' | 'hearth') {
    const st = g.world.station(id);
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
  }

  it('consumes inputs and produces outputs', () => {
    const g = new Game(newGame('Smith', SEED), SEED);
    g.p.inv[10] = { kind: 'mat', id: 'ore_copper', qty: 6 };
    atStation(g, 'forge');
    const rcp = RECIPE['smelt_1'];
    g.craftStart('smelt_1', 3);
    expect(g.action?.type).toBe('craft');
    tick(g, rcp.time * 3 + 1);
    expect(countMat(g.p.inv, 'bar_copper')).toBe(3);
    expect(countMat(g.p.inv, 'ore_copper')).toBe(0);
    expect(g.p.xp.smithing).toBe(rcp.xp * 3);
    expect(g.p.stats.crafted).toBe(3);
    expect(g.action).toBeNull();
  });

  it('cannot craft without materials, away from the station or below level', () => {
    const g = new Game(newGame('Smith', SEED), SEED);
    atStation(g, 'forge');
    g.craftStart('smelt_1', 1);
    expect(g.action).toBeNull();
    g.p.inv[10] = { kind: 'mat', id: 'ore_copper', qty: 2 };
    g.p.x = 20.5;
    g.p.y = 20.5;
    g.craftStart('smelt_1', 1);
    expect(g.action).toBeNull();
    atStation(g, 'forge');
    g.p.inv[11] = { kind: 'mat', id: 'ore_star', qty: 10 };
    g.craftStart('smelt_4', 1);
    expect(g.action).toBeNull();
    expect(countMat(g.p.inv, 'ore_star')).toBe(10);
  });

  it('stops a batch cleanly when materials run out', () => {
    const g = new Game(newGame('Smith', SEED), SEED);
    g.p.inv[10] = { kind: 'mat', id: 'ore_copper', qty: 3 };
    atStation(g, 'forge');
    g.craftStart('smelt_1', 5);
    tick(g, 20);
    expect(countMat(g.p.inv, 'bar_copper')).toBe(1);
    expect(countMat(g.p.inv, 'ore_copper')).toBe(1);
    expect(g.action).toBeNull();
  });

  it('forges gear with valid stats', () => {
    const g = new Game(newGame('Smith', SEED), SEED);
    const gearRcp = RECIPE['smith_sword_1'];
    g.p.xp.smithing = xpForLevel(gearRcp.level + 1);
    for (const i of gearRcp.inputs) g.p.inv.splice(20 + gearRcp.inputs.indexOf(i), 1, { kind: 'mat', id: i.id, qty: i.qty * 4 });
    atStation(g, 'forge');
    g.craftStart(gearRcp.id, 4);
    tick(g, gearRcp.time * 4 + 2);
    const items = g.p.inv.filter((e) => e?.kind === 'item');
    expect(items.length).toBe(4);
    for (const e of items) if (e?.kind === 'item') isValidItem(e.item);
  });
});

// ------------------------------------------------------------------ market

describe('market', () => {
  it('conserves gold minus tax and never goes negative', () => {
    const g = new Game(newGame('Trader', SEED), SEED);
    const m = g.s.market;
    m.orders = [];
    const [a, b] = g.s.agents;
    a.gold = 1000;
    b.gold = 1000;
    g.p.gold = 1000;
    const S = g.settlement;
    const gold0 = a.gold + b.gold + g.p.gold;
    // player sells 10 logs @ 5
    g.p.inv[12] = { kind: 'mat', id: 'log_pine', qty: 10 };
    const tax0 = m.taxCollected;
    expect(placeOrder(m, S, g.now, 'player', 'sell', 'log_pine', 5, 10)).toBe(0);
    g.p.inv[12] = null; // escrow (the UI removes the goods)
    // agent a buys 4 @ 7: fills at 5, refund 2*4
    a.gold -= 7 * 4;
    expect(placeOrder(m, S, g.now, a.id, 'buy', 'log_pine', 7, 4)).toBe(4);
    expect(a.bag.log_pine).toBe(4);
    // agent b bids 3 @ 4.5 for 20 — rests
    b.gold -= 4.5 * 20;
    expect(placeOrder(m, S, g.now, b.id, 'buy', 'log_pine', 4.5, 20)).toBe(0);
    // player cancels the rest of the sell order: goods come back
    const mine = m.orders.find((o) => o.owner === 'player')!;
    expect(mine.qty).toBe(6);
    cancelOrder(m, S, mine.id);
    expect(countMat(g.p.inv, 'log_pine')).toBe(6);
    // b cancels: full refund
    cancelOrder(m, S, m.orders.find((o) => o.owner === b.id)!.id);
    const tax = m.taxCollected - tax0;
    expect(tax).toBeCloseTo(4 * 5 * MARKET_TAX);
    expect(a.gold + b.gold + g.p.gold + tax).toBeCloseTo(gold0);
    expect(m.orders.length).toBe(0);
  });

  it('buy orders at prices that need rounding do not create gold', () => {
    const m = newMarket();
    const wallet: Record<string, number> = { a: 100, b: 100 };
    const s: Settlement = { credit: (o, g) => (wallet[o] += g), giveMat: () => {}, giveItem: () => {} };
    for (const p of [7.25, 3.35, 1.05, 9.99, 0.16]) {
      wallet.a -= p * 3;
      placeOrder(m, s, 0, 'a', 'buy', 'log_pine', p, 3);
      cancelOrder(m, s, m.orders[0].id);
    }
    expect(wallet.a).toBeCloseTo(100, 9);
    // and when filled
    placeOrder(m, s, 0, 'b', 'sell', 'log_pine', 1, 3);
    wallet.a -= 7.25 * 3;
    placeOrder(m, s, 0, 'a', 'buy', 'log_pine', 7.25, 3);
    expect(wallet.a).toBeCloseTo(100 - 3, 9);
  });

  it('gear listings: buy, delist, tax', () => {
    const g = new Game(newGame('Trader', SEED), SEED);
    const m = g.s.market;
    const it = makeItem(new RNG(3), 'sword', 1, 5, 1);
    const l = listItem(m, g.now, 'player', g.p.name, it, 100);
    const a = g.s.agents[0];
    a.gold = 500;
    a.gold -= l.price;
    const p0 = g.p.gold;
    buyListing(m, g.settlement, l.id, a.id);
    expect(g.p.gold).toBeCloseTo(p0 + 94);
    expect(m.listings.find((x) => x.id === l.id)).toBeUndefined();
    const it2 = makeItem(new RNG(4), 'helm', 1, 5, 1);
    const l2 = listItem(m, g.now, 'player', g.p.name, it2, 50);
    delistItem(m, g.settlement, l2.id);
    expect(g.p.inv.some((e) => e?.kind === 'item' && e.item === it2)).toBe(true);
  });

  it('full bags send market goods to the mailbox instead of losing them', () => {
    const g = new Game(newGame('Hoarder', SEED), SEED);
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'mat', id: 'hide', qty: 1000 };
    g.giveMat('player', 'log_oak', 7);
    expect(g.s.market.mailbox.mats.log_oak).toBe(7);
    g.giveItem('player', makeItem(new RNG(1), 'sword', 1, 1, 0));
    expect(g.s.market.mailbox.items.length).toBe(1);
    expect(freeSlots(g.p.inv)).toBe(0);
  });
});

// ------------------------------------------------------------------ save / load

describe('save round trip', () => {
  it('JSON and export/import preserve the state exactly', () => {
    const g = new Game(newGame('Saver', SEED), SEED);
    g.sim.catchUp(3600);
    tick(g, 20, 0.1);
    g.p.inv[15] = { kind: 'mat', id: 'ore_iron', qty: 12 };
    g.p.stash[3] = { kind: 'item', item: makeItem(new RNG(9), 'bow', 2, 20, 3) };
    const snap = JSON.parse(JSON.stringify(g.s));
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(JSON.parse(JSON.stringify(s2))).toEqual(snap);
    const s3 = importSave(exportSave(g.s));
    // (the save's diet: a backup code, like a save, holds the adventurers' price beliefs to 4 significant digits)
    const noBeliefs = (s: unknown) => JSON.parse(JSON.stringify(s, (k, v) => (k === 'beliefs' ? undefined : v)));
    expect(noBeliefs(s3)).toEqual(noBeliefs(snap));
    for (let i = 0; i < snap.agents.length; i++)
      for (const [id, v] of Object.entries(snap.agents[i].beliefs as Record<string, number>)) expect(Math.abs(s3.agents[i].beliefs[id] - v)).toBeLessThanOrEqual(v * 5e-4);
    const g3 = new Game(s3);
    tick(g3, 5, 0.1);
    checkInvariants(g3);
  });

  it('old saves missing newer fields (stash, beliefs for new materials) still load and play', () => {
    const g = new Game(newGame('Old', SEED), SEED);
    const raw: any = JSON.parse(JSON.stringify(g.s));
    delete raw.player.stash;
    delete raw.player.stashTabs;
    delete raw.version;
    // a save made before some material existed
    for (const a of raw.agents) delete a.beliefs.rift_ember;
    const s = migrate(raw) as GameState;
    const g2 = new Game(s);
    for (const a of g2.s.agents) expect(a.beliefs.rift_ember).toBeGreaterThan(0);
    g2.sim.catchUp(3600);
    tick(g2, 10, 0.1);
    checkInvariants(g2);
  });
});

// ------------------------------------------------------------------ offline catch-up

describe('offline catch-up', () => {
  for (const [label, secs] of [
    ['1h', 3600],
    ['24h', 86400],
    ['7d', 7 * 86400],
  ] as const) {
    it(`${label} away keeps the realm sane`, () => {
      const g = new Game(newGame('Away', SEED), SEED);
      g.p.gold = 500;
      const gold0 = totalGold(g);
      g.sim.catchUp(secs);
      checkInvariants(g);
      const gold1 = totalGold(g);
      // upkeep and departures keep the money supply bounded
      expect(gold1).toBeLessThan(gold0 * 80 + 1e6);
      expect(g.p.gold).toBe(500);
      for (const mt of MATERIALS) {
        const h = g.s.market.history[mt.id];
        if (h?.length) expect(h[h.length - 1].p).toBeGreaterThan(0);
      }
      for (const a of g.s.agents) expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y)), `${a.name} @${a.x},${a.y}`).toBe(true);
      expect(g.s.rift.active).toBe(false);
      // the world still runs afterwards
      tick(g, 10, 0.1);
      checkInvariants(g);
    }, 60000); // a week of catch-up takes ~25s when the whole suite runs in parallel
  }
});

// ------------------------------------------------------------------ long simulation

describe('long real-time simulation', () => {
  it('keeps every invariant over half an hour of live world time', () => {
    const g = new Game(newGame('Watcher', SEED), SEED);
    g.sim.catchUp(4 * 3600);
    // park the player in town so they are not part of fights
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    for (let minute = 0; minute < 30; minute++) {
      tick(g, 60, 0.1);
      for (const a of g.s.agents)
        if (a.online) expect(g.world.walkable(Math.floor(a.x), Math.floor(a.y)), `${a.name} ${a.task.kind} @${a.x.toFixed(1)},${a.y.toFixed(1)}`).toBe(true);
      // (a kite on the wing or a troll in mid-leap passes over walls and water: both always come down on open ground)
      const aloft = (m: Monster) => m.skyAt !== undefined || (m.leapOff !== undefined && g.now >= m.leapOff);
      for (const m of g.monsters) if (!aloft(m)) expect(g.world.walkable(Math.floor(m.x), Math.floor(m.y)), `${m.def.id} @${m.x.toFixed(1)},${m.y.toFixed(1)}`).toBe(true);
      if (minute % 10 === 9) checkInvariants(g);
    }
    expect(g.s.agents.some((a) => a.online)).toBe(true);
    expect(g.chat.length).toBeGreaterThan(0);
    for (const c of g.chat) expect(c.text).not.toMatch(/\{\w+\}|undefined|NaN/);
  }, 60000); // ~31 s under a loaded parallel CI run (v0.194.1)
});
