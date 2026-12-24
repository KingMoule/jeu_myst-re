import { BOOK_RECIPES } from '../src/data/itembook';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, migrate, newGame } from '../src/game/save';
import { CROP, CROPS, CUTTING_DEPTH, GLOOMROOT_DEPTH, SHADE_CROPS, cuttingChance } from '../src/data/crops';
import { MAT, MATERIALS, UNDERCROFT_MATS } from '../src/data/items';
import { LATE_IDS } from '../src/data/aims';
import { AIM_RECIPES, RECIPE, RECIPES, UNDERCROFT_RECIPES } from '../src/data/recipes';
import { UPGRADE } from '../src/data/homestead';
import { buildUpgrade, claimCroft, gardenSeeds, gardenView, harvestBed, sowBed, upgradeBlock } from '../src/game/homestead';
import { cuttingDrop, enterDelve } from '../src/game/dungeon';
import { plant } from '../src/game/farming';
import { marketSell } from '../src/game/playerops';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';

/** ML3 Undercroft cuttings: deep wardens -> shaded croft bed -> alembic / hearth. The adventurers' half: ml3_cuttings2.test.ts. */
const SEED = 1110;
const T0 = Math.ceil(1_700_000_000_000 / DAY_CYCLE_MS) * DAY_CYCLE_MS;
const groundMat = (g: Game, id: string) => g.loot.reduce((s, l) => s + (l.entry?.kind === 'mat' && l.entry.id === id ? l.entry.qty : 0), 0);

function killWarden(g: Game) {
  const w = g.monsters.find((m) => m.id === g.delve!.wardenId)!;
  g.p.x = w.x;
  g.p.y = w.y;
  g.hitMonster(w, 1e9, 'player');
}

function atCroft(cultivation = 30) {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  let now = T0;
  g.wallClock = () => now;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  g.p.gold = 20_000;
  g.p.xp.cultivation = xpForLevel(cultivation);
  claimCroft(g);
  return { g, clock: (ms: number) => (now = ms) };
}
const shade = (g: Game) => {
  for (const m of UPGRADE.shadecover.mats) addMat(g.p.inv, m.id, m.qty);
  expect(upgradeBlock(g, 'shadecover')).toBe('');
  expect(buildUpgrade(g, 'shadecover')).toBe(true);
};
const atStation = (g: Game, id: string) => {
  const st = g.world.stations.find((s) => s.id === id)!;
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
};

describe('ML3 Undercroft cuttings: the drop', () => {
  it('only from depth 8 down, odds rising with depth; a pure hashed roll', () => {
    expect(cuttingChance(CUTTING_DEPTH - 1)).toBe(0);
    expect(cuttingChance(CUTTING_DEPTH)).toBeGreaterThan(0);
    expect(cuttingChance(10)).toBeGreaterThan(cuttingChance(8));
    expect(cuttingChance(40)).toBeLessThanOrEqual(0.5);
    for (let s = 1; s < 300; s++) expect(cuttingDrop(s, 5)).toBeNull();
    // the same run and floor, the same answer
    for (let s = 1; s < 50; s++) expect(cuttingDrop(s, 10)).toBe(cuttingDrop(s, 10));
    // gloomroot only from GLOOMROOT_DEPTH down; both turn up deep
    const shallow = new Set(Array.from({ length: 400 }, (_, s) => cuttingDrop(s + 1, 10)));
    expect(shallow.has('seed_gloomroot')).toBe(false);
    expect(shallow.has('seed_undercap')).toBe(true);
    const deep = new Set(Array.from({ length: 400 }, (_, s) => cuttingDrop(s + 1, GLOOMROOT_DEPTH + 2)));
    expect(deep.has('seed_gloomroot')).toBe(true);
    expect(deep.has('seed_undercap')).toBe(true);
  });

  it('a seeded delve at depth 10 drops a cutting when the warden falls (a missed roll drops none)', () => {
    let run = 1;
    while (!cuttingDrop(run, 10)) run++;
    const g = new Game(newGame('T', SEED), SEED);
    enterDelve(g, 10, run);
    killWarden(g);
    expect(groundMat(g, 'seed_undercap')).toBe(1);
    // a run whose roll misses: no cutting, and the rest of the warden's drop is as it always was
    let miss = 1;
    while (cuttingDrop(miss, 10)) miss++;
    const h = new Game(newGame('T', SEED), SEED);
    enterDelve(h, 10, miss);
    killWarden(h);
    expect(groundMat(h, 'seed_undercap') + groundMat(h, 'seed_gloomroot')).toBe(0);
    expect(groundMat(h, 'warden_shard')).toBeGreaterThan(0);
  });
});

describe('ML3 Undercroft cuttings: the shaded bed', () => {
  it('refuses the Tilled Field and an unshaded bed, grows in a shaded one (offline too, through a save) and harvests', () => {
    const { g } = atCroft(30);
    addMat(g.p.inv, 'seed_undercap', 2);
    expect(gardenSeeds(g).some((c) => c.seed === 'seed_undercap')).toBe(false);
    expect(sowBed(g, 0, 'seed_undercap')).toBe(false);
    expect(countMat(g.p.inv, 'seed_undercap')).toBe(2);
    // the field is open sky
    atStation(g, 'field');
    expect(plant(g, 0, 'seed_undercap', T0)).toBe(false);
    expect(countMat(g.p.inv, 'seed_undercap')).toBe(2);
    const c = g.world.croft!;
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
    // the Shade Cover: gold and goods (sinks), Cultivation 25
    const gold = g.p.gold;
    shade(g);
    expect(g.p.gold).toBe(gold - UPGRADE.shadecover.gold);
    expect(countMat(g.p.inv, 'warden_shard')).toBe(0);
    expect(gardenSeeds(g).some((x) => x.seed === 'seed_undercap')).toBe(true);
    expect(sowBed(g, 0, 'seed_undercap')).toBe(true);
    expect(countMat(g.p.inv, 'seed_undercap')).toBe(1);
    expect(gardenView(g)![0].ripe).toBe(false);
    // closed for the growing time: it ripened while away
    const back = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    back.wallClock = () => T0 + CROP.crop_undercap.grow * 1000 + 1000;
    back.p.x = c.bx + 4.5;
    back.p.y = c.by + 4.5;
    back.path = [];
    expect(gardenView(back)![0].ripe).toBe(true);
    const q = harvestBed(back, 0);
    expect(q).toBeGreaterThanOrEqual(CROP.crop_undercap.yield[0]);
    expect(countMat(back.p.inv, 'crop_undercap')).toBe(q);
  });

  it('gloomroot needs Cultivation 40 even under shade', () => {
    const { g } = atCroft(30);
    shade(g);
    addMat(g.p.inv, 'seed_gloomroot', 1);
    expect(sowBed(g, 0, 'seed_gloomroot')).toBe(false);
    g.p.xp.cultivation = xpForLevel(40);
    expect(sowBed(g, 0, 'seed_gloomroot')).toBe(true);
  });
});

describe('ML3 Undercroft cuttings: the recipes', () => {
  it('the Alembic steeps undercap into the tonic, the Hearth simmers gloomroot into the stew', () => {
    const g = new Game(newGame('Cook', WORLD_SEED), WORLD_SEED);
    g.p.xp.alchemy = xpForLevel(35);
    g.p.xp.cooking = xpForLevel(40);
    atStation(g, 'alembic');
    addMat(g.p.inv, 'crop_undercap', 2);
    addMat(g.p.inv, 'herb_rimebell', 1);
    g.craftStart('brew_undercap', 1);
    for (let i = 0; i < 200; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'pot_undercap')).toBe(1);
    expect(countMat(g.p.inv, 'crop_undercap')).toBe(0);
    atStation(g, 'hearth');
    addMat(g.p.inv, 'crop_gloomroot', 2);
    addMat(g.p.inv, 'fish_glow', 1);
    g.craftStart('cook_lanternstew', 1);
    for (let i = 0; i < 200; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'food_lanternstew')).toBe(1);
    expect(MAT.pot_undercap.buff).toBeTruthy();
    expect(MAT.food_lanternstew.heal).toBeGreaterThan(0);
  });

  it('sit at the end of the lists the simulated realm ranges over (slice 2); the shade crops stay off the Tilled Field', () => {
    expect(MATERIALS.filter((m) => !LATE_IDS.includes(m.id)).slice(-UNDERCROFT_MATS.length)).toEqual(UNDERCROFT_MATS);
    expect(RECIPES.filter((r) => !AIM_RECIPES.includes(r) && !BOOK_RECIPES.some((b) => b.id === r.id)).slice(-UNDERCROFT_RECIPES.length)).toEqual(UNDERCROFT_RECIPES);
    for (const r of UNDERCROFT_RECIPES) {
      expect(RECIPE[r.id]).toBe(r);
      for (const i of [...r.inputs, r.outMat!]) expect(MAT[i.id]).toBeTruthy();
    }
    for (const c of SHADE_CROPS) {
      expect(CROPS.includes(c)).toBe(false);
      expect(MAT[c.id] && MAT[c.seed]).toBeTruthy();
    }
  });
});

describe('ML3 Undercroft cuttings: saves', () => {
  it('save -> load -> save is byte-identical with a shaded bed sown; a save without it loads with no shade cover', () => {
    const { g } = atCroft(30);
    shade(g);
    addMat(g.p.inv, 'seed_undercap', 1);
    expect(sowBed(g, 1, 'seed_undercap')).toBe(true);
    // (one load first: a fresh game's history settles on its first load, as before ML3)
    const a = JSON.stringify(new Game(migrate(JSON.parse(JSON.stringify(g.s))), WORLD_SEED).s);
    const b = new Game(migrate(JSON.parse(a)), WORLD_SEED);
    expect(JSON.stringify(b.s)).toBe(a);
    expect(b.s.homestead!.up).toEqual(['shadecover']);
    expect(b.s.homestead!.garden![1]!.crop).toBe('crop_undercap');
    // a croft from before ML3
    const { g: old } = atCroft(30);
    const o = JSON.stringify(new Game(migrate(JSON.parse(JSON.stringify(old.s))), WORLD_SEED).s);
    const ol = new Game(migrate(JSON.parse(o)), WORLD_SEED);
    expect(JSON.stringify(ol.s)).toBe(o);
    expect(ol.s.homestead!.up ?? []).not.toContain('shadecover');
  });
});

describe('ML3 Undercroft cuttings: QA, the goods out in the realm', () => {
  it('sell to the vendor, rest on the book, eat and drink, sit in the vault, survive a save and a 2-day catch-up', () => {
    const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
    let now = T0;
    g.wallClock = () => now;
    const c = g.world.croft!;
    g.p.x = c.bx + 4.5; g.p.y = c.by + 4.5; g.path = [];
    g.p.gold = 20000;
    g.p.xp.cultivation = xpForLevel(45);
    claimCroft(g);
    for (const m of UPGRADE.shadecover.mats) addMat(g.p.inv, m.id, m.qty);
    expect(buildUpgrade(g, 'shadecover')).toBe(true);
    addMat(g.p.inv, 'seed_undercap', 3); addMat(g.p.inv, 'seed_gloomroot', 3);
    expect(sowBed(g, 0, 'seed_undercap')).toBe(true);
    expect(sowBed(g, 1, 'seed_gloomroot')).toBe(true);
    for (const m of UNDERCROFT_MATS) addMat(g.p.inv, m.id, 3);
    // vendor
    for (const id of ['crop_undercap', 'pot_undercap', 'food_lanternstew', 'seed_gloomroot']) {
      const slot = g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === id);
      const gold = g.p.gold;
      g.sellToVendor(slot);
      expect(g.p.gold).toBeGreaterThan(gold);
      expect(Number.isFinite(g.p.gold)).toBe(true);
    }
    // order book
    addMat(g.p.inv, 'pot_undercap', 2);
    expect(marketSell(g, 'pot_undercap', 200, 1)).not.toBeNull();
    // eat / drink
    addMat(g.p.inv, 'food_lanternstew', 1);
    g.p.hp = 1;
    g.eat(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'food_lanternstew'));
    g.drink(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'pot_undercap'));
    expect(g.p.hp).toBeGreaterThan(1);
    // stash
    const s = g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'crop_gloomroot');
    expect(g.stashDeposit(s)).toBe(true);
    expect(countMat(g.p.stash, 'crop_gloomroot')).toBe(3);
    g.stashDepositMats();
    // save/load + catch-up 2 days
    const back = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    now = T0 + 2 * 86400_000;
    back.wallClock = () => now;
    expect(countMat(back.p.stash, 'crop_gloomroot')).toBe(3);
    back.sim.catchUp(2 * 86400);
    for (const a of back.s.agents) for (const v of Object.values(a.beliefs)) expect(Number.isFinite(v)).toBe(true);
    back.p.x = c.bx + 4.5; back.p.y = c.by + 4.5; back.path = [];
    const v = gardenView(back)!;
    expect(v[0].ripe && v[1].ripe).toBe(true);
    expect(Number.isFinite(back.p.gold)).toBe(true);
    const again = importSave(exportSave(back.s));
    expect(again.homestead!.up).toContain('shadecover');
  }, 120000);
});
