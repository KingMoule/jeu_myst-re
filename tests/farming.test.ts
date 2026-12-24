import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { MAT, MATERIALS } from '../src/data/items';
import { CROPS, PLOT_COUNT } from '../src/data/crops';
import { BOOK_RECIPES } from '../src/data/itembook';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { addMat, countMat } from '../src/game/inventory';
import { avgPrice } from '../src/game/market';
import { growth, harvest, harvestAll, plant, plantAll, plotViews, plotsUnlocked } from '../src/game/farming';
import type { World } from '../src/game/world';

const SEED = 2207;
const T0 = 1_800_000_000_000;

function atField(g: Game) {
  const f = g.world.station('field');
  g.p.x = f.x + 0.5;
  g.p.y = f.y + 0.5;
  g.path = [];
}

describe('cultivation', () => {
  it('defines the skill, seeds, crops and recipes using crops', () => {
    expect(SKILL_BY_ID.cultivation.kind).toBe('gathering');
    expect(CROPS.map((c) => c.tier)).toEqual([1, 2, 3, 4]);
    for (const c of CROPS) {
      expect(MAT[c.id]).toBeTruthy();
      expect(MAT[c.seed]).toBeTruthy();
      // reselling a seed to the vendor never beats its price
      expect(Math.floor(MAT[c.seed].baseValue * 0.35)).toBeLessThan(c.seedPrice);
    }
    const uses = RECIPES.filter((r) => r.inputs.some((i) => i.id.startsWith('crop_')));
    const book = uses.filter((r) => BOOK_RECIPES.includes(r));
    expect(book.length).toBeGreaterThan(0); // (the item book's rows have rules of their own, tests/itemrules.test.ts: the count is of the others)
    expect(uses.length - book.length).toBe(15); // eel with hearthroot, bream with barley (their crock rows are PLAYER_RECIPES), + undercroft tonic and lantern stew (ML3), + hearthroot bake (homestead 4), + honeycake (homestead 3), + sharing pasty (contracts 6.0), fenland jerky, rootmash and pepperlure bait (trapping), rootstew and rootmend (cultivation 2.0)
    for (const r of uses) for (const i of r.inputs) expect(MAT[i.id]).toBeTruthy();
  });

  it('places a walkable, reachable Tilled Field just outside town', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const w = g.world as World; // the solo map (its flat arrays)
    const f = w.station('field');
    expect(f).toBeTruthy();
    expect(w.inTown(f.x, f.y)).toBe(false);
    expect(Math.hypot(f.x - 100, f.y - 100)).toBeLessThan(26);
    for (let y = f.by; y < f.by + f.h; y++)
      for (let x = f.bx; x < f.bx + f.w; x++) {
        expect(w.walkable(x, y)).toBe(true);
        expect(w.nodeAt.has(w.idx(x, y))).toBe(false);
      }
    expect(w.findPath(100, 100, f.x, f.y)).not.toBeNull();
    for (let i = 0; i < PLOT_COUNT; i++) expect(w.plotTile(i)).toBeTruthy();
  });

  it('sells seeds at General Goods', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.gold = 100;
    g.buyFromVendor('seed_hearthroot', 5);
    expect(countMat(g.p.inv, 'seed_hearthroot')).toBe(5);
    expect(g.p.gold).toBe(100 - 5 * CROPS[0].seedPrice);
  });

  it('plants, grows over real time and harvests for crops and xp', () => {
    const g = new Game(newGame('T', SEED), SEED);
    atField(g);
    addMat(g.p.inv, 'seed_hearthroot', 3);
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(true);
    expect(countMat(g.p.inv, 'seed_hearthroot')).toBe(2);
    // can't double-plant, can't harvest unripe
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(false);
    expect(harvest(g, 0, T0 + 60_000)).toBe(0);
    const v = plotViews(g, T0 + 300_000)[0];
    expect(v.pct).toBeCloseTo(0.5);
    expect(v.ripe).toBe(false);
    const xp0 = g.p.xp.cultivation;
    const q = harvest(g, 0, T0 + CROPS[0].grow * 1000);
    expect(q).toBeGreaterThanOrEqual(CROPS[0].yield[0]);
    expect(countMat(g.p.inv, 'crop_hearthroot')).toBe(q);
    expect(g.p.xp.cultivation - xp0).toBeGreaterThanOrEqual(CROPS[0].xp);
    expect(g.p.plots![0]).toBeNull();
  });

  it('must stand at the field', () => {
    const g = new Game(newGame('T', SEED), SEED);
    addMat(g.p.inv, 'seed_hearthroot', 1);
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(false);
  });

  it('keeps growing while offline and never withers', () => {
    const g = new Game(newGame('T', SEED), SEED);
    atField(g);
    addMat(g.p.inv, 'seed_hearthroot', 3);
    expect(plantAll(g, 'seed_hearthroot', Date.now())).toBe(3);
    // save, "close the game" for a week, load
    const saved = JSON.parse(JSON.stringify(g.s));
    for (const p of saved.player.plots) p.at -= 7 * 86400_000;
    const g2 = new Game(migrate(saved), SEED);
    atField(g2);
    expect(plotViews(g2).filter((v) => v.ripe).length).toBe(3);
    expect(harvestAll(g2)).toBeGreaterThanOrEqual(3 * CROPS[0].yield[0]);
    expect(growth({ crop: 'crop_hearthroot', at: 0 }, 1e15)).toBe(1);
  });

  it('levels unlock better seeds and more plots', () => {
    const g = new Game(newGame('T', SEED), SEED);
    atField(g);
    addMat(g.p.inv, 'seed_moonbarley', 1);
    expect(plant(g, 0, 'seed_moonbarley', T0)).toBe(false);
    expect(plotsUnlocked(0)).toBe(3);
    expect(plant(g, 4, 'seed_moonbarley', T0)).toBe(false);
    g.p.xp.cultivation = xpForLevel(20);
    expect(plotsUnlocked(g.p.xp.cultivation)).toBe(5);
    expect(plant(g, 4, 'seed_moonbarley', T0)).toBe(true);
    g.p.xp.cultivation = xpForLevel(45);
    expect(plotsUnlocked(g.p.xp.cultivation)).toBe(PLOT_COUNT);
  });

  it('crops cook and brew into new goods', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.cooking = xpForLevel(25);
    const st = g.world.station('hearth');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    addMat(g.p.inv, 'crop_moonbarley', 2);
    addMat(g.p.inv, 'crop_hearthroot', 2);
    g.craftStart('cook_harvestpie', 1);
    for (let i = 0; i < 200 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'food_harvestpie')).toBe(1);
    expect(MAT.food_harvestpie.heal).toBeGreaterThan(0);
    expect(RECIPE.brew_pepperfire.station).toBe('alembic');
    expect(MAT.pot_pepperfire.buff).toBeTruthy();
  });

  it('loads an old save without cultivation', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old')));
    delete old.player.plots;
    delete old.player.xp.cultivation;
    const g0 = new Game(newGame('X', SEED), SEED);
    const a: any = JSON.parse(JSON.stringify(g0.s.agents[0]));
    delete a.xp.cultivation;
    for (const m of MATERIALS) if (m.id.startsWith('crop_') || m.id.startsWith('seed_')) delete a.beliefs[m.id];
    old.agents = [a];
    const s = migrate(old);
    expect(s.player.plots).toEqual([]);
    expect(s.player.xp.cultivation).toBe(0);
    expect(s.agents[0].xp.cultivation).toBe(0);
    expect(s.agents[0].beliefs.crop_frostgourd).toBeGreaterThan(0);
    const g = new Game(s);
    expect(plotViews(g).filter((v) => v.unlocked).length).toBe(3);
    for (let i = 0; i < 100; i++) g.update(0.05);
  });

  it('adventurers tend the field and trade crops', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(12 * 3600);
    let farming = 0;
    for (let i = 0; i < 20 * 600; i++) {
      g.update(0.05);
      if (i % 200 === 0) farming = Math.max(farming, g.s.agents.filter((a) => a.online && a.task.kind === 'farm').length);
    }
    expect(farming).toBeGreaterThan(0);
    expect(g.s.agents.some((a) => a.xp.cultivation > xpForLevel(5))).toBe(true);
    const m = g.s.market;
    const traded = Object.keys(m.history).some((k) => k.startsWith('crop_') && m.history[k].length > 0);
    const onBook = m.orders.some((o) => o.mat.startsWith('crop_'));
    expect(traded || onBook).toBe(true);
    const p = avgPrice(m, 'crop_hearthroot', g.now, 7200);
    expect(Number.isFinite(p) && p > 0).toBe(true);
  }, 60000);
});
