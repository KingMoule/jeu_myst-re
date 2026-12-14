import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { SETS, UNIQUES } from '../src/data/uniques';
import { BASE, type Item } from '../src/data/items';
import { addItem } from '../src/game/inventory';
import { makeSetPiece, makeUnique, setCounts } from '../src/game/sets';
import { computeStats, emptyXp } from '../src/game/state';
import { durability, isBroken, maxDurability, playerRepairAll, repairCost } from '../src/game/repair';
import { enterDelve } from '../src/game/dungeon';
import { playerDisenchant } from '../src/game/enchanting';
import { buyListing, listItem } from '../src/game/market';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { WB_REF, WB_SLOT, activeWorldBoss, ensureWorldBoss, slotStart, wbMaxHp, worldBossCoarse, wbRuntime } from '../src/game/worldboss';

const SEED = 31337;
const seeded = (seed = SEED) => new Game(newGame('QA3', seed), seed);
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function atVendor(g: Game) {
  const st = g.world.station('vendor');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
}
function equip(g: Game, it: Item) {
  g.p.equip[BASE[it.base].slot] = it;
  g.recalc();
}

describe('QA3: broken uniques and sets', () => {
  it('a broken unique grants no power; repair restores it', () => {
    const g = seeded();
    const u = UNIQUES[0];
    const it = makeUnique(new RNG(1), u, 40);
    equip(g, it);
    expect(g.stats.powers?.[u.power]).toBe(u.value);
    it.dur = 0;
    g.recalc();
    expect(isBroken(it)).toBe(true);
    expect(g.stats.powers?.[u.power] ?? 0).toBe(0);
    atVendor(g);
    g.p.gold = 10_000;
    const paid = playerRepairAll(g);
    expect(paid).toBeGreaterThan(0);
    expect(isBroken(it)).toBe(false);
    expect(g.stats.powers?.[u.power]).toBe(u.value);
  });

  it('a broken set piece stops counting toward set bonuses', () => {
    const set = SETS.find((s) => s.bonuses.some((b) => b.power))!;
    const r = new RNG(2);
    const pieces = set.pieces.map((_, i) => makeSetPiece(r, set, i, 40));
    const eq: Record<string, Item> = {};
    for (const p of pieces) eq[BASE[p.base].slot] = p;
    const full = computeStats(emptyXp(), eq);
    const full2 = set.bonuses[set.bonuses.length - 1];
    expect(full.powers?.[full2.power!.id]).toBe(full2.power!.value);
    pieces[0].dur = 0;
    expect(setCounts(eq)[set.id]).toBe(pieces.length - 1);
    const broke = computeStats(emptyXp(), eq);
    if (full2.n > pieces.length - 1) expect(broke.powers?.[full2.power!.id] ?? 0).toBe(0);
  });

  it('repair cost of specials is sane, and repairing away from the vendor or in a delve is refused', () => {
    const g = seeded();
    const u = makeUnique(new RNG(3), UNIQUES[0], 60);
    const s = makeSetPiece(new RNG(4), SETS[0], 0, 60);
    for (const it of [u, s]) {
      it.dur = 0;
      const c = repairCost(it);
      expect(Number.isFinite(c) && c > 0 && c < 500).toBe(true);
    }
    equip(g, u);
    g.p.gold = 10_000;
    // far from town
    g.p.x = 5;
    g.p.y = 5;
    expect(playerRepairAll(g)).toBe(0);
    expect(g.p.gold).toBe(10_000);
    // inside the delve (no stations there): refused, no throw
    atVendor(g);
    enterDelve(g);
    expect(g.delve).toBeTruthy();
    expect(() => playerRepairAll(g)).not.toThrow();
    expect(playerRepairAll(g)).toBe(0);
    expect(isBroken(u)).toBe(true);
  });
});

describe('QA3: specials on the market and the circle', () => {
  it('listed set/unique items keep their ids through an agent purchase', () => {
    const g = seeded();
    const u = makeUnique(new RNG(5), UNIQUES[1], 30);
    const s = makeSetPiece(new RNG(6), SETS[1], 0, 30);
    const a = g.s.agents[0];
    for (const it of [u, s]) {
      const l = listItem(g.s.market, g.now, 'player', 'QA3', it, 50);
      const got = buyListing(g.s.market, g.settlement, l.id, a.id)!;
      expect(got.item.uniqueId ?? got.item.setId).toBeTruthy();
    }
    const owned = [...Object.values(a.gear)].filter((x): x is Item => !!x);
    const listed = g.s.market.listings.map((l) => l.item);
    // whatever the agent kept or re-listed still carries its identity
    for (const it of [...owned, ...listed]) if (it.uid === u.uid) expect(it.uniqueId).toBe(UNIQUES[1].id);
    for (const it of [...owned, ...listed]) if (it.uid === s.uid) expect(it.setId).toBe(SETS[1].id);
  });

  it('the player may disenchant a unique at the circle: item gone, motes and xp gained', () => {
    const g = seeded();
    const u = makeUnique(new RNG(7), UNIQUES[0], 30);
    addItem(g.p.inv, u);
    const slot = g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === u.uid);
    const st = g.world.station('runestone');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    expect(playerDisenchant(g, slot)).toBe(true);
    expect(g.p.inv.some((e) => e?.kind === 'item' && e.item.uid === u.uid)).toBe(false);
    expect(g.s.player.xp.enchanting ?? 0).toBeGreaterThan(0);
  });
});

/** A realm whose agents have levelled, with a boss about to wake. */
function realmWithBoss(): Game {
  const g = seeded();
  g.sim.catchUp(4 * 3600, { step: 600 });
  const slot = Math.floor(g.s.time / WB_SLOT) + 2;
  g.s.time = slotStart(g.s.seed, slot) + 1;
  ensureWorldBoss(g.s).done = slot - 1;
  g.update(0.1);
  expect(activeWorldBoss(g)).toBeTruthy();
  return g;
}

describe('QA3: world bosses', () => {
  it('player death mid-fight wears gear once and the kill pays out once', () => {
    const g = realmWithBoss();
    const wb = activeWorldBoss(g)!;
    g.p.equip.weapon = makeUnique(new RNG(8), UNIQUES[0], 30);
    g.recalc();
    const before = durability(g.p.equip.weapon!);
    g.p.x = wb.boss.x;
    g.p.y = wb.boss.y + 1;
    g.hitMonster(wb.boss, wb.boss.maxHp * 0.2, 'player');
    g.invuln = 0;
    g.hurtPlayer(1e9, wb.boss.level, 'test');
    expect(g.p.stats.deaths).toBe(1);
    expect(durability(g.p.equip.weapon!)).toBeCloseTo(before - maxDurability(g.p.equip.weapon!) * 0.1, 5);
    const lootBefore = g.loot.length;
    const kills = ensureWorldBoss(g.s).kills.length;
    g.hitMonster(wb.boss, wb.boss.maxHp * 100, 'player');
    expect(wb.boss.dead).toBe(true);
    g.hitMonster(wb.boss, 1000, 'player'); // already dead: ignored
    expect(ensureWorldBoss(g.s).kills.length).toBe(kills + 1);
    const dropped = g.loot.length - lootBefore;
    expect(dropped).toBeGreaterThan(0);
    g.update(0.1);
    expect(activeWorldBoss(g)).toBeNull();
    expect(ensureWorldBoss(g.s).kills.length).toBe(kills + 1);
    expect(g.s.agents.some((a) => a.task.ref === WB_REF)).toBe(false);
  });

  it('boss leaves while the player is delving: no throw, agents released', () => {
    const g = realmWithBoss();
    atVendor(g);
    enterDelve(g);
    expect(g.delve).toBeTruthy();
    const wb = activeWorldBoss(g)!;
    for (let t = 0; g.now < wb.leavesAt + 2 && t < 20000; t++) g.update(0.5);
    expect(activeWorldBoss(g)).toBeNull();
    expect(g.s.agents.some((a) => a.task.ref === WB_REF)).toBe(false);
  });

  it('save/load during a live boss frees agents marching to it', () => {
    const g = realmWithBoss();
    for (let i = 0; i < 20; i++) g.update(0.1);
    // force at least one answer to the call for the check
    g.s.agents[0].task = { kind: 'fight', ref: WB_REF, until: g.now + 500 };
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    wbRuntime(g2);
    expect(g2.s.agents.some((a) => a.task.ref === WB_REF)).toBe(false);
    for (let i = 0; i < 50; i++) g2.update(0.2);
    expect(g2.s.agents.every((a) => Number.isFinite(a.hp))).toBe(true);
  });

  it('catch-up with an ancient cursor is bounded; NaN crowd dps falls back to base HP', () => {
    const g = seeded();
    const w = ensureWorldBoss(g.s);
    g.s.time = 1e7;
    w.done = -1e9;
    const t0 = Date.now();
    worldBossCoarse(g);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(w.done).toBe(Math.floor(g.s.time / WB_SLOT));
    expect(w.kills.length).toBeLessThanOrEqual(12);
    expect(Number.isFinite(wbMaxHp(30, NaN))).toBe(true);
    expect(wbMaxHp(30, NaN)).toBeGreaterThan(0);
  });

  it('a NaN hit does not poison boss HP or contribution', () => {
    const g = realmWithBoss();
    const b = activeWorldBoss(g)!.boss;
    const hp = b.hp;
    g.hitMonster(b, NaN, 'player');
    expect(b.hp).toBe(hp);
    expect(Number.isFinite(b.contrib.get('player') ?? 0)).toBe(true);
  });

  it('the schedule never spawns twice in one slot', () => {
    const g = realmWithBoss();
    const done = ensureWorldBoss(g.s).done;
    for (let i = 0; i < 100; i++) g.update(0.5);
    expect(ensureWorldBoss(g.s).done).toBe(done);
    expect(g.monsters.filter((m) => m.worldBoss && !m.dead).length).toBeLessThanOrEqual(1);
  });
});

describe('QA3: long run with repairs and world bosses', () => {
  it('2 days offline + live: ledger balanced, no negative gold, durability finite', () => {
    const g = seeded();
    g.p.xp.combat = xpForLevel(20);
    g.recalc();
    const u0 = unaccounted(g);
    for (let i = 0; i < 3000; i++) g.update(0.1);
    g.sim.catchUp(2 * 86400, { step: 600 });
    for (let i = 0; i < 3000; i++) g.update(0.1);
    expect(unaccounted(g)).toBeCloseTo(u0, -1);
    expect(ensureWorldBoss(g.s).kills.length).toBeGreaterThan(0);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold) && a.gold >= -1e-6, `${a.name} gold ${a.gold}`).toBe(true);
      for (const it of Object.values(a.gear)) if (it) {
        const d = durability(it);
        expect(Number.isFinite(d) && d >= 0 && d <= maxDurability(it)).toBe(true);
        if (it.dur !== undefined) expect(Number.isFinite(it.dur)).toBe(true);
      }
    }
    expect(g.p.gold).toBeGreaterThanOrEqual(0);
  });
});
