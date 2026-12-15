import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { MAT, MATERIALS, RARITY_AFFIXES, type Item, type Rarity } from '../src/data/items';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { RNG } from '../src/core/rng';
import { ENCHANT_OP, ENCHANT_OPS, MOTES, affixPool, applyOp, ascendChance, disenchantYield, opCost, playerDisenchant, playerEnchant, type EnchantOp } from '../src/game/enchanting';

/** Seed for the game + sim RNGs so these runs are reproducible. */
const SEED = 1107;

function atCircle(g: Game) {
  const st = g.world.station('runestone');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
}

function give(g: Game, rarity: Rarity, base = 'ring', ilvl = 30): number {
  const it = makeItem(g.r, base, base === 'ring' ? 0 : 2, ilvl, rarity);
  addItem(g.p.inv, it);
  return g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === it.uid);
}

function validItem(it: Item) {
  const stats = it.affixes.map((a) => a.stat);
  expect(new Set(stats).size).toBe(stats.length);
  const pool = affixPool(it).map((d) => d.stat);
  const special = !!(it.uniqueId || it.setId); // hand-made affixes may sit outside the random pool
  for (const a of it.affixes) {
    // (so may a leather piece's grain: a jerkin's evasion is never rolled or inscribed, only stitched in)
    if (!special && a.stat !== it.grain) expect(pool).toContain(a.stat);
    expect(Number.isFinite(a.value)).toBe(true);
    expect(a.value).toBeGreaterThan(0);
  }
  expect(it.affixes.length).toBeLessThanOrEqual(RARITY_AFFIXES[it.rarity][1]);
  expect(it.name.length).toBeGreaterThan(0);
}

function richPlayer(g: Game) {
  for (const id of MOTES) addMat(g.p.inv, id, 500);
  addMat(g.p.inv, 'rift_ember', 50);
}

describe('enchanting', () => {
  it('defines the skill, motes and a reachable Runestone Circle', () => {
    expect(SKILL_BY_ID.enchanting.kind).toBe('crafting');
    for (const id of MOTES) expect(MAT[id]).toBeTruthy();
    const g = new Game(newGame('T', SEED), SEED);
    const w = g.world;
    const st = w.station('runestone');
    expect(w.inTown(st.x, st.y)).toBe(true);
    expect(w.walkable(st.x, st.y)).toBe(true);
    expect(w.findPath(100, 100, st.x, st.y)).not.toBeNull();
    // every other station is still reachable and buildings don't overlap
    for (const o of w.stations) {
      if (o.id === 'portal') continue;
      expect(w.findPath(100, 100, o.x, o.y)).not.toBeNull();
      if (o === st) continue;
      const overlap = o.bx < st.bx + st.w && st.bx < o.bx + o.w && o.by < st.by + st.h && st.by < o.by + o.h;
      expect(overlap).toBe(false);
    }
  });

  it('disenchant yields motes by rarity, gives xp and removes the item', () => {
    const r = new RNG(7);
    for (let rar = 0; rar <= 5; rar++) {
      const it = makeItem(r, 'sword', 1, 10, rar as Rarity);
      const y = disenchantYield(r, it);
      expect(Object.values(y.mats).reduce((s, q) => s + q, 0)).toBeGreaterThan(0);
      expect(y.xp).toBeGreaterThan(0);
      if (rar >= 4) expect(y.mats.mote_radiant).toBeGreaterThan(0);
      if (rar <= 1) expect(y.mats.mote_bright ?? 0).toBe(0);
    }
    const g = new Game(newGame('T', SEED), SEED);
    atCircle(g);
    const slot = give(g, 2);
    const uid = (g.p.inv[slot] as any).item.uid;
    expect(playerDisenchant(g, slot)).toBe(true);
    expect(g.p.inv.some((e) => e?.kind === 'item' && e.item.uid === uid)).toBe(false);
    expect(countMat(g.p.inv, 'mote_faint')).toBeGreaterThan(0);
    expect(countMat(g.p.inv, 'mote_bright')).toBeGreaterThan(0);
    expect(g.p.xp.enchanting).toBeGreaterThan(0);
  });

  it('must stand at the circle', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.x = 30;
    g.p.y = 30;
    const slot = give(g, 1);
    expect(playerDisenchant(g, slot)).toBe(false);
    expect(g.p.inv[slot]).not.toBeNull();
  });

  it('operations consume their costs and keep items valid', () => {
    const g = new Game(newGame('T', SEED), SEED);
    atCircle(g);
    g.p.xp.enchanting = xpForLevel(99);
    richPlayer(g);
    const ops: EnchantOp[] = ['temper', 'reforge', 'inscribe', 'ascend'];
    for (const op of ops) {
      for (let k = 0; k < 25; k++) {
        const slot = give(g, op === 'inscribe' ? 2 : op === 'ascend' ? ((k % 4) as Rarity) : 2, k % 2 ? 'ring' : 'cuirass');
        const it = (g.p.inv[slot] as any).item as Item;
        if (op === 'inscribe' && it.affixes.length >= RARITY_AFFIXES[2][1]) it.affixes.pop();
        const cost = opCost(op, it);
        const before = cost.map((c) => countMat(g.p.inv, c.id));
        const n0 = it.affixes.length;
        const res = playerEnchant(g, slot, op, 0);
        expect(res).not.toBeNull();
        cost.forEach((c, i) => expect(countMat(g.p.inv, c.id)).toBe(before[i] - c.qty));
        if (op === 'inscribe') expect(it.affixes.length).toBe(n0 + 1);
        if (op === 'reforge' || op === 'temper') expect(it.affixes.length).toBe(n0);
        validItem(it);
        expect(it.affixes.length).toBeGreaterThanOrEqual(RARITY_AFFIXES[it.rarity][0]);
        g.p.inv[slot] = null;
      }
    }
  });

  it('ascend raises rarity on success and fills affixes; never past Legendary', () => {
    const r = new RNG(3);
    let ups = 0;
    for (let k = 0; k < 400; k++) {
      const it = makeItem(r, 'amulet', 0, 40, (k % 4) as Rarity);
      const from = it.rarity;
      const res = applyOp(r, 'ascend', it, 120);
      if (res.ok) {
        ups++;
        expect(it.rarity).toBe(from + 1);
      } else expect(it.rarity).toBe(from);
      validItem(it);
      expect(it.affixes.length).toBeGreaterThanOrEqual(RARITY_AFFIXES[it.rarity][0]);
    }
    expect(ups).toBeGreaterThan(20);
    const leg = makeItem(r, 'amulet', 0, 40, 4);
    expect(ascendChance(leg, 120)).toBe(0);
  });

  it('enforces level gates', () => {
    const g = new Game(newGame('T', SEED), SEED);
    atCircle(g);
    richPlayer(g);
    for (const o of ENCHANT_OPS.filter((o) => o.level > 1)) {
      const slot = give(g, 1);
      const it = (g.p.inv[slot] as any).item as Item;
      const snap = JSON.stringify(it);
      const motes = countMat(g.p.inv, 'mote_faint');
      expect(playerEnchant(g, slot, o.id)).toBeNull();
      expect(JSON.stringify(it)).toBe(snap);
      expect(countMat(g.p.inv, 'mote_faint')).toBe(motes);
      g.p.inv[slot] = null;
    }
    // temper is open at level 1
    const slot = give(g, 1);
    expect(playerEnchant(g, slot, 'temper')).not.toBeNull();
  });

  it('ascend chance stays within bounds and grows with level', () => {
    const r = new RNG(5);
    for (let rar = 0; rar < 4; rar++) {
      const it = makeItem(r, 'helm', 1, 20, rar as Rarity);
      const lo = ascendChance(it, ENCHANT_OP.ascend.level);
      const hi = ascendChance(it, 120);
      expect(lo).toBeGreaterThan(0);
      expect(hi).toBeGreaterThanOrEqual(lo);
      expect(hi).toBeLessThanOrEqual(0.6);
    }
  });

  it('loads an old save without enchanting', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old')));
    delete old.player.xp.enchanting;
    const g0 = new Game(newGame('X', SEED), SEED);
    const a: any = JSON.parse(JSON.stringify(g0.s.agents[0]));
    delete a.xp.enchanting;
    for (const m of MATERIALS) if (m.id.startsWith('mote_')) delete a.beliefs[m.id];
    old.agents = [a];
    const s = migrate(old);
    expect(s.player.xp.enchanting).toBe(0);
    expect(s.agents[0].xp.enchanting).toBe(0);
    expect(s.agents[0].beliefs.mote_bright).toBeGreaterThan(0);
    const g = new Game(s);
    for (let i = 0; i < 100; i++) g.update(0.05);
    expect(Number.isFinite(g.stats.dmg)).toBe(true);
  });

  it('agents disenchant junk, trade motes and enchant their gear', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(24 * 3600);
    for (let i = 0; i < 20 * 600; i++) g.update(0.05);
    const agents = g.s.agents;
    expect(agents.some((a) => a.xp.enchanting > xpForLevel(5))).toBe(true);
    const m = g.s.market;
    const traded = Object.keys(m.history).filter((k) => k.startsWith('mote_') && m.history[k].length > 0);
    const onBook = m.orders.some((o) => o.mat.startsWith('mote_'));
    expect(traded.length > 0 || onBook).toBe(true);
    for (const a of agents) for (const it of Object.values(a.gear)) if (it) validItem(it);
    for (const k of Object.keys(g.s.ledger.goldIn)) expect(Number.isFinite(g.s.ledger.goldIn[k])).toBe(true);
  }, 60000);
});
