import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT, type Item } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { BOSS_HORN, ELITE_FANG, FANG_CHANCE, TALISMAN, TALISMANS } from '../src/data/talismans';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { migrate, newGame } from '../src/game/save';
import { RECARVE_MAX, makeTalisman, patternOf, patternVirtue, recarveBlock, recarveCost, virtueCeiling, virtueValue } from '../src/game/talismanry';
import { recarveHtml, talismanTipHtml } from '../src/ui/lodge';

const SEED = 5512;

function plainMonster(g: Game): Monster {
  const sp = g.world.spawners.find((s) => s.level >= 5)!;
  const m = g.spawnMonster(sp.idx);
  if (m.elite) {
    g.monsters = g.monsters.filter((x) => x !== m);
    return plainMonster(g);
  }
  return m;
}

const groundMats = (g: Game, id: string) => g.loot.reduce((s, l) => s + (l.entry?.kind === 'mat' && l.entry.id === id ? l.entry.qty : 0), 0);

/** A player standing at the Trophy Lodge. */
function atLodge(lvl: number): Game {
  const g = new Game(newGame('Carver', SEED), SEED);
  const st = g.world.station('lodge');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
  g.p.xp.talismanry = xpForLevel(lvl);
  return g;
}

describe('talismanry 2: trophies of the strong', () => {
  it('adds an elite fang and a boss horn, and patterns that carve them into a stronger virtue', () => {
    expect(MAT[ELITE_FANG].baseValue).toBeGreaterThan(MAT.cinder.baseValue);
    expect(MAT[BOSS_HORN].baseValue).toBeGreaterThan(MAT[ELITE_FANG].baseValue);
    const strong = TALISMANS.filter((t) => t.mul);
    expect(strong.length).toBeGreaterThanOrEqual(2);
    for (const t of strong) {
      expect(t.mul!).toBeGreaterThan(1);
      expect(RECIPE[t.id].station).toBe('lodge');
      expect(t.inputs.some((i) => i.id === ELITE_FANG || i.id === BOSS_HORN)).toBe(true);
      // the same carve, at the same roll, comes out stronger than a plain virtue (never past the affix's cap)
      const ilvl = 40;
      expect(patternVirtue(t, ilvl, 0.5)).toBeGreaterThan(virtueValue(t.virtue, ilvl, 0.5));
      const it = makeTalisman(new RNG(1), t, t.level + 20, 1, 'X');
      expect(it.virtue).toBe(t.virtue);
      expect(it.affixes[0].value).toBeGreaterThan(virtueValue(t.virtue, it.ilvl, 0.5));
      expect(patternOf(it)).toBe(t);
    }
    expect(TALISMANS.some((t) => t.inputs.some((i) => i.id === BOSS_HORN))).toBe(true);
    expect(talismanTipHtml(TALISMAN.tal_fangsworn, 30)).toContain('stronger');
  });

  it('elites leave their fang to the player and to adventurers; bosses their horn', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (let i = 0; i < 80; i++) {
      const m = plainMonster(g);
      applyElite(m, ['hardened'], 'Test the Unyielding');
      g.killMonster(m, 'player');
    }
    const fangs = groundMats(g, ELITE_FANG);
    expect(fangs).toBeGreaterThan(80 * FANG_CHANCE * 0.4);
    expect(fangs).toBeLessThan(80 * FANG_CHANCE * 1.8);
    // plain kills leave none
    g.loot = [];
    for (let i = 0; i < 40; i++) g.killMonster(plainMonster(g), 'player');
    expect(groundMats(g, ELITE_FANG)).toBe(0);
    // an adventurer's elite kill
    const a = g.sim.agents[0];
    for (let i = 0; i < 60; i++) {
      const m = plainMonster(g);
      applyElite(m, ['swift'], 'Test the Restless');
      g.killMonster(m, a.id);
    }
    expect(a.bag[ELITE_FANG] ?? 0).toBeGreaterThan(0);
    // a boss's horn (rift bosses carry it on their drop table)
    g.loot = [];
    for (let i = 0; i < 40; i++) {
      const b = g.spawnBoss(g.p.x, g.p.y, 30, 'Test Boss', '#fff', '#000');
      g.rewardPlayerKill(b);
    }
    expect(groundMats(g, BOSS_HORN)).toBeGreaterThan(0);
  });
});

describe('talismanry 2: re-carving', () => {
  it('pushes a virtue upward for a trophy and a fee, capped, and the fee is a recorded gold sink', () => {
    const g = atLodge(40);
    // a novice's carve: plenty of room above it
    const band = makeTalisman(new RNG(2), TALISMAN.tal_cinderheart, 30, 1, 'Carver');
    g.p.equip.ring = band;
    g.recalc();
    addMat(g.p.inv, ELITE_FANG, 6);
    g.p.gold = 100000;
    const t = patternOf(band)!;
    const best = virtueCeiling(t, band.ilvl);
    let prev = band.affixes[0].value;
    expect(prev).toBeLessThan(best);
    const dmg0 = g.stats.dmg;
    let spent = 0;
    let n = 0;
    while (recarveBlock(band, g.level('talismanry'), g.p.gold, g.craftHave(ELITE_FANG)) === null) {
      const cost = recarveCost(band);
      const gold0 = g.p.gold;
      expect(g.recarveTalisman('ring', ELITE_FANG)).toBe(true);
      expect(g.p.gold).toBe(gold0 - cost);
      spent += cost;
      n++;
      expect(band.affixes[0].value).toBeGreaterThan(prev);
      expect(band.affixes[0].value).toBeLessThanOrEqual(best);
      prev = band.affixes[0].value;
    }
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(RECARVE_MAX);
    expect(band.recarves).toBe(n);
    expect(countMat(g.p.inv, ELITE_FANG)).toBe(6 - n);
    expect(g.s.ledger.goldOut.recarve).toBe(spent);
    // the fee grows with each re-carve
    expect(recarveCost({ ...band, recarves: 2 })).toBeGreaterThan(recarveCost({ ...band, recarves: 1 }));
    // the worn stats follow the virtue
    expect(g.stats.dmg).toBeGreaterThan(dmg0);
    // and once done, it says no (no gold or trophy taken)
    const gold1 = g.p.gold;
    expect(g.recarveTalisman('ring', ELITE_FANG)).toBe(false);
    expect(g.p.gold).toBe(gold1);
  });

  it('refuses without a trophy, gold, skill, or away from the Lodge; a horn pushes harder than a fang', () => {
    const g = atLodge(40);
    const it = makeTalisman(new RNG(3), TALISMAN.tal_cinderheart, 30, 1, 'Carver');
    addMat(g.p.inv, ELITE_FANG, 1);
    g.p.inv[g.p.inv.findIndex((e) => !e)] = { kind: 'item', item: it };
    const idx = g.p.inv.findIndex((e) => e?.kind === 'item' && e.item === it);
    g.p.gold = 1;
    expect(g.recarveTalisman(idx, ELITE_FANG)).toBe(false);
    expect(g.recarveTalisman(idx, BOSS_HORN)).toBe(false);
    g.p.gold = 100000;
    expect(g.recarveTalisman(idx, 'hide')).toBe(false);
    expect(recarveBlock(it, 10, 1e6, 5)).toMatch(/Talismanry/);
    const x = g.p.x;
    g.p.x += 40;
    expect(g.recarveTalisman(idx, ELITE_FANG)).toBe(false);
    g.p.x = x;
    expect(g.recarveTalisman(idx, ELITE_FANG)).toBe(true);
    expect(it.recarves).toBe(1);
    // the bench lists it, with a button per trophy
    const html = recarveHtml([{ where: idx, item: it }], 40, g.p.gold, () => 1);
    expect(html).toContain(it.name);
    expect(html).toContain(`data-rc="${idx}"`);
    // horn vs fang, from the same novice carve
    const gain = (trophy: string) => {
      let s = 0;
      for (let k = 0; k < 40; k++) {
        const gg = atLodge(40);
        const b = makeTalisman(new RNG(100 + k), TALISMAN.tal_cinderheart, 30, 1, 'C');
        gg.p.equip.ring = b;
        addMat(gg.p.inv, trophy, 1);
        gg.p.gold = 1e6;
        const v0 = b.affixes[0].value;
        gg.recarveTalisman('ring', trophy);
        s += b.affixes[0].value - v0;
      }
      return s;
    };
    expect(gain(BOSS_HORN)).toBeGreaterThan(gain(ELITE_FANG));
  });
});

describe('talismanry 2: the realm and saves', () => {
  it('the new trophies trade: every adventurer believes in a price for them, even from an old save', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (const a of g.s.agents) {
      expect(a.beliefs[ELITE_FANG]).toBeGreaterThan(0);
      expect(a.beliefs[BOSS_HORN]).toBeGreaterThan(0);
    }
    const raw = JSON.parse(JSON.stringify(g.s));
    for (const a of raw.agents) {
      delete a.beliefs[ELITE_FANG];
      delete a.beliefs[BOSS_HORN];
    }
    const s = migrate(raw);
    for (const a of s.agents) expect(a.beliefs[ELITE_FANG]).toBe(MAT[ELITE_FANG].baseValue);
  });

  it('a re-carved talisman survives a save round trip', () => {
    const g = atLodge(45);
    const torc = makeTalisman(new RNG(4), TALISMAN.tal_tyrantstorc, 40, 2, 'Carver');
    g.p.equip.amulet = torc;
    addMat(g.p.inv, BOSS_HORN, 1);
    g.p.gold = 1e6;
    expect(g.recarveTalisman('amulet', BOSS_HORN)).toBe(true);
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    const back = s.player.equip.amulet as Item;
    expect(back.recarves).toBe(1);
    expect(back.virtue).toBe('magicFind');
    expect(back.affixes[0].value).toBe(torc.affixes[0].value);
    expect(back.name).toBe("Tyrant's Torc");
    const g2 = new Game(s, SEED);
    expect(g2.stats.magicFind).toBeGreaterThanOrEqual(torc.affixes[0].value);
  });

  it('adventurers pick up fangs offline, and the ledger stays finite', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(12 * 3600);
    const inBags = g.s.agents.reduce((s, a) => s + (a.bag[ELITE_FANG] ?? 0), 0);
    const traded = (g.s.market.history[ELITE_FANG] ?? []).length;
    const carved = g.s.agents.some((a) => Object.values(a.gear).some((it) => it?.name === 'Fangsworn Band')) || g.s.market.listings.some((l) => l.item.name === 'Fangsworn Band');
    expect(inBags + traded + (carved ? 1 : 0)).toBeGreaterThan(0);
    for (const v of Object.values(g.s.ledger.goldOut)) expect(Number.isFinite(v)).toBe(true);
    for (const a of g.s.agents) expect(Number.isFinite(a.gold)).toBe(true);
  }, 90000);
});
