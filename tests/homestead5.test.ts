import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { CROPS } from '../src/data/crops';
import { MAT } from '../src/data/items';
import { RECIPE, RECIPES } from '../src/data/recipes';
import {
  ADMIRE_COARSE_EVERY,
  CHARM_VISIT,
  CISTERN_HEAD,
  COOP_CAP,
  COOP_COST,
  COOP_SECS,
  COOP_SPOT,
  DECOR,
  DECORS,
  DECOR_PADS,
  FEATHER_CAP,
  FEATHER_EGGS,
  GARDEN_BEDS,
  HENRUN_CAP,
  HENRUN_RATE,
  HIVE_SPOT,
  UPGRADE,
  UPGRADES,
} from '../src/data/homestead';
import {
  GUEST_SPOT,
  HOME_REF,
  STALL_GOODS,
  buildCoop,
  buildUpgrade,
  charmVisitMul,
  claimCroft,
  collectEggs,
  coopSecs,
  coopView,
  croftCharm,
  decorBlock,
  ensureHomestead,
  gardenView,
  homeRuntime,
  homeVisitAct,
  homesteadCoarse,
  homesteadSimTick,
  moveDecor,
  placeDecor,
  sowBed,
  stallSale,
  stockStall,
  upgradeBlock,
  visitLine,
  type HomesteadSave,
} from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { RNG } from '../src/core/rng';
import { basinRows, cisternRows, henRows, lanternRows, tubRows, wardenRows, wattleRows, whirligigRows } from '../src/render/homestead';

const T0 = Math.ceil(1_700_000_000_000 / DAY_CYCLE_MS) * DAY_CYCLE_MS;

function atCroft(cultivation = 20) {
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
  return { g, c, clock: (ms: number) => (now = ms) };
}
const withCoop = (cultivation = 20) => {
  const s = atCroft(cultivation);
  for (const m of COOP_COST.mats) addMat(s.g.p.inv, m.id, m.qty);
  expect(buildCoop(s.g)).toBe(true);
  return s;
};
const give = (g: Game, mats: { id: string; qty: number }[]) => {
  for (const m of mats) addMat(g.p.inv, m.id, m.qty);
};

describe('Homestead 5: the hen feather', () => {
  it('turns up in the straw with the eggs over real time (offline too), and stops when the straw is full', () => {
    const { g } = withCoop();
    (g as any).wallClock = () => T0 + COOP_SECS * 1000 * 5.5;
    const v = coopView(g)!;
    expect(v.eggs).toBe(5);
    expect(v.feathers).toBe(Math.floor(5 / FEATHER_EGGS));
    expect(g.s.homestead!.coop!.odd).toBe(5 % FEATHER_EGGS);
    // a day later (through a save round-trip): the straw is full, and so are the feathers that came with the eggs
    const back = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    back.wallClock = () => T0 + 86400_000;
    const w = coopView(back)!;
    expect(w.eggs).toBe(COOP_CAP);
    expect(w.feathers).toBe(Math.floor(COOP_CAP / FEATHER_EGGS));
    expect(w.feathers).toBeLessThanOrEqual(FEATHER_CAP);
  });

  it('is collected with the eggs; the egg count and Cultivation xp are as before', () => {
    const { g, clock } = withCoop();
    clock(T0 + COOP_SECS * 1000 * 40);
    expect(collectEggs(g)).toBe(COOP_CAP);
    expect(countMat(g.p.inv, 'croft_egg')).toBe(COOP_CAP);
    expect(countMat(g.p.inv, 'hen_feather')).toBe(COOP_CAP / FEATHER_EGGS);
    expect(g.s.homestead!.coop!.feathers).toBeUndefined();
    // the straw starts again: an egg, then a second (and its feather)
    clock(T0 + COOP_SECS * 1000 * 42.5);
    expect(coopView(g)).toMatchObject({ eggs: 2, feathers: 1 });
  });

  it('has real uses: a draught at the Alembic, two decorations, and passers-by buy it at the gate stall', () => {
    expect(MAT.hen_feather).toBeTruthy();
    const r = RECIPE.brew_featherlight;
    expect(r).toBeTruthy();
    expect(r.station).toBe('alembic');
    expect(r.inputs.some((i) => i.id === 'hen_feather')).toBe(true);
    expect(MAT[r.outMat!.id].buff?.stat).toBe('gatherSpeed');
    expect(DECORS.filter((d) => d.mats.some((m) => m.id === 'hen_feather')).length).toBeGreaterThanOrEqual(2);
    // the recipes pushed after the gear tables are craftable by id too (the player's craft looks them up there)
    for (const x of RECIPES) expect(RECIPE[x.id]).toBe(x);
    expect(STALL_GOODS).toContain('hen_feather');
    const { g } = atCroft();
    addMat(g.p.inv, 'hen_feather', 10);
    expect(stockStall(g, 'hen_feather', 10, 4)).toBe(10);
    const a = g.s.agents.find((x) => x.hp > 0)!;
    a.online = true;
    a.gold = 500;
    a.beliefs.hen_feather = MAT.hen_feather.baseValue;
    const gold0 = g.p.gold + a.gold;
    const n = stallSale(g, a, new RNG(5), false);
    expect(n).toBeGreaterThan(0);
    expect(a.bag.hen_feather).toBe(n);
    expect(g.p.gold + a.gold).toBe(gold0);
  });

  it('a player at the Alembic steeps it into a Featherlight Draught', () => {
    const g = new Game(newGame('Brewer', WORLD_SEED), WORLD_SEED);
    const st = g.world.stations.find((s) => s.id === 'alembic')!;
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    g.p.xp.alchemy = xpForLevel(20);
    addMat(g.p.inv, 'hen_feather', 3);
    addMat(g.p.inv, 'herb_mirewort', 1);
    g.craftStart('brew_featherlight', 1);
    for (let i = 0; i < 200; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'pot_featherlight')).toBe(1);
    expect(countMat(g.p.inv, 'hen_feather')).toBe(0);
  });
});

describe('Homestead 5: croft upgrades', () => {
  it('stand on free yard tiles, off the beds, the hive, the coop, the guest and the decoration spots', () => {
    const { g, c } = atCroft();
    const taken = [...GARDEN_BEDS, HIVE_SPOT, COOP_SPOT, GUEST_SPOT, ...DECOR_PADS];
    for (const u of UPGRADES) {
      expect(g.world.walkable(c.bx + u.spot.x, c.by + u.spot.y)).toBe(true);
      expect(g.world.inCroft(c.bx + u.spot.x + 0.5, c.by + u.spot.y + 0.5)).toBe(true);
      for (const t of taken) expect(t.x === u.spot.x && t.y === u.spot.y).toBe(false);
    }
  });

  it('the hen run needs the coop and Cultivation, costs gold and goods (sinks), and the hens lay faster into more straw', () => {
    const { g, clock } = atCroft(14);
    give(g, UPGRADE.henrun.mats);
    expect(upgradeBlock(g, 'henrun')).toMatch(/coop/);
    give(g, COOP_COST.mats);
    expect(buildCoop(g)).toBe(true);
    expect(upgradeBlock(g, 'henrun')).toMatch(/Cultivation/);
    g.p.xp.cultivation = xpForLevel(UPGRADE.henrun.level);
    // eggs laid at the old pace are kept when the run goes up
    clock(T0 + COOP_SECS * 1000 * 2.5);
    const gold = g.p.gold;
    const ledger = JSON.stringify(g.s.ledger ?? {});
    expect(buildUpgrade(g, 'henrun')).toBe(true);
    expect(g.p.gold).toBe(gold - UPGRADE.henrun.gold);
    expect(JSON.stringify(g.s.ledger ?? {})).not.toBe(ledger);
    for (const m of UPGRADE.henrun.mats) expect(countMat(g.p.inv, m.id)).toBe(0);
    expect(g.s.homestead!.up).toEqual(['henrun']);
    expect(buildUpgrade(g, 'henrun')).toBe(false);
    const v = coopView(g)!;
    expect(v.eggs).toBe(2);
    expect(v.run).toBe(true);
    expect(v.cap).toBe(HENRUN_CAP);
    expect(coopSecs(0, true)).toBeCloseTo(COOP_SECS / HENRUN_RATE);
    // the straw now fills to the run's cap, a third faster
    clock(T0 + 86400_000);
    expect(coopView(g)!.eggs).toBe(HENRUN_CAP);
  });

  it('the rain cistern makes beds sown from then on ripen a quarter sooner', () => {
    const { g } = atCroft();
    const crop = CROPS[0];
    addMat(g.p.inv, crop.seed, 2);
    expect(sowBed(g, 0, crop.seed)).toBe(true);
    const before = gardenView(g)![0].left;
    expect(upgradeBlock(g, 'cistern')).toMatch(/Needs/);
    give(g, UPGRADE.cistern.mats);
    expect(upgradeBlock(g, 'cistern')).toBe('');
    const gold = g.p.gold;
    expect(buildUpgrade(g, 'cistern')).toBe(true);
    expect(g.p.gold).toBe(gold - UPGRADE.cistern.gold);
    for (const m of UPGRADE.cistern.mats) expect(countMat(g.p.inv, m.id)).toBe(0);
    expect(sowBed(g, 1, crop.seed)).toBe(true);
    const after = gardenView(g)![1].left;
    expect(before - after).toBeCloseTo(CISTERN_HEAD * crop.grow, 0);
    // the bed sown before the cistern keeps its time
    expect(gardenView(g)![0].left).toBeCloseTo(before, 0);
  });
});

describe('Homestead 5: decorations', () => {
  const tubAt = (g: Game, pad: number) => {
    give(g, DECOR.tub.mats);
    return placeDecor(g, 'tub', pad);
  };

  it('are set up on a spot for gold and goods (sinks), swapped across the yard, replaced, and kept in the save', () => {
    const { g } = atCroft();
    expect(decorBlock(g, 'basin', 0)).toMatch(/Needs/);
    expect(placeDecor(g, 'basin', 0)).toBe(false);
    const gold = g.p.gold;
    expect(tubAt(g, 0)).toBe(true);
    expect(g.p.gold).toBe(gold - DECOR.tub.gold);
    for (const m of DECOR.tub.mats) expect(countMat(g.p.inv, m.id)).toBe(0);
    expect(g.s.homestead!.decor![0]).toBe('tub');
    expect(decorBlock(g, 'tub', 0)).toMatch(/already/);
    give(g, DECOR.basin.mats);
    expect(placeDecor(g, 'basin', 3)).toBe(true);
    expect(moveDecor(g, 0, 2)).toBe(true);
    expect(g.s.homestead!.decor).toEqual([null, null, 'tub', 'basin']);
    // replacing breaks up what stood there
    give(g, DECOR.warden.mats);
    expect(placeDecor(g, 'warden', 2)).toBe(true);
    expect(g.s.homestead!.decor).toEqual([null, null, 'warden', 'basin']);
    // away from the croft nothing is set up or moved
    g.p.x -= 40;
    give(g, DECOR.tub.mats);
    expect(placeDecor(g, 'tub', 0)).toBe(false);
    expect(moveDecor(g, 2, 0)).toBe(false);
    const back = importSave(exportSave(g.s));
    expect(back.homestead!.decor).toEqual([null, null, 'warden', 'basin']);
  });

  it('stand on spots the visitors keep off (walkable, inside the fence or just outside the gate)', () => {
    const { g, c } = atCroft();
    for (const p of DECOR_PADS) {
      expect(g.world.walkable(c.bx + p.x, c.by + p.y)).toBe(true);
      for (const t of [...GARDEN_BEDS, HIVE_SPOT, COOP_SPOT, GUEST_SPOT]) expect(t.x === p.x && t.y === p.y).toBe(false);
    }
  });

  it('bring charm: each kind counts once, and friends call more often', () => {
    const { g } = atCroft();
    expect(croftCharm(g.s.homestead)).toBe(0);
    expect(charmVisitMul(g.s.homestead)).toBe(1);
    tubAt(g, 0);
    tubAt(g, 1);
    expect(croftCharm(g.s.homestead)).toBe(DECOR.tub.charm);
    give(g, DECOR.basin.mats);
    placeDecor(g, 'basin', 2);
    expect(croftCharm(g.s.homestead)).toBe(DECOR.tub.charm + DECOR.basin.charm);
    expect(charmVisitMul(g.s.homestead)).toBeCloseTo(1 + CHARM_VISIT * (DECOR.tub.charm + DECOR.basin.charm));
    // offline, the realm's counted visits come that much more often
    const s2 = atCroft();
    s2.g.s.homestead!.lv.storehouse = 1;
    g.s.homestead!.lv.storehouse = 1;
    homesteadCoarse(g, 24 * 3600);
    homesteadCoarse(s2.g, 24 * 3600);
    expect(g.s.homestead!.visits).toBeGreaterThan(s2.g.s.homestead!.visits);
  });

  it('a passer-by near the gate stops to admire a decoration that really stands there, and says so', () => {
    const { g, c } = atCroft();
    give(g, DECOR.whirligig.mats);
    expect(placeDecor(g, 'whirligig', 3)).toBe(true);
    for (const a of g.s.agents) a.online = false;
    const a = g.s.agents.find((x) => x.hp > 0)!;
    a.online = true;
    a.task = { kind: 'idle', until: g.now + 999 };
    a.x = c.gx + 0.5;
    a.y = c.gy + 3;
    const rt = homeRuntime(g);
    const queue = (g.sim as any).replyQueue as { from: string; text: string }[];
    let said = false;
    for (let i = 0; i < 40 && !said; i++) {
      rt.admireAt = 0;
      rt.nextChatAt = 0;
      homesteadSimTick(g);
      said = queue.some((q) => q.from === a.name && q.text.includes(DECOR.whirligig.name));
    }
    expect(said).toBe(true);
    expect(g.s.homestead!.admired).toBeGreaterThan(0);
    // nobody near the gate: nobody admires it
    const n0 = g.s.homestead!.admired!;
    a.x += 60;
    for (let i = 0; i < 20; i++) {
      rt.admireAt = 0;
      homesteadSimTick(g);
    }
    expect(g.s.homestead!.admired).toBe(n0);
  });

  it('visitors talk about the decorations too, and the admirers while away are told once on return', () => {
    const { g } = atCroft();
    give(g, DECOR.lantern.mats);
    expect(placeDecor(g, 'lantern', 1)).toBe(true);
    const r = new RNG(9);
    let hit = false;
    for (let i = 0; i < 60 && !hit; i++) hit = (visitLine(g, r) ?? '').includes(DECOR.lantern.name);
    expect(hit).toBe(true);
    homesteadCoarse(g, ADMIRE_COARSE_EVERY * 3);
    expect(g.s.homestead!.admired).toBe(3);
    const c0 = g.chat.length;
    homesteadSimTick(g);
    const told = g.chat.slice(c0).filter((m) => /admire the croft/.test(m.text));
    expect(told.length).toBe(1);
    expect(told[0].text).toContain('3 times');
    homesteadSimTick(g);
    expect(g.chat.filter((m) => /admire the croft/.test(m.text)).length).toBe(1);
  });

  it('visitors keep off the decoration spots and the upgrades in the yard', () => {
    const { g, c } = atCroft();
    g.s.homestead!.lv.storehouse = 1;
    const a = g.s.agents.find((x) => x.hp > 0)!;
    a.online = true;
    a.task = { kind: 'idle', ref: HOME_REF, until: g.now + 999 };
    const art = (g.sim as any).runtime(a) as { think: number; path: [number, number][] };
    let walks = 0;
    for (let i = 0; i < 80; i++) {
      // an ambling visitor who has looked round already picks another yard tile (homestead.ts yardTile)
      art.think = 0;
      art.path = [];
      a.x = c.bx + 4.5;
      a.y = c.by + 4.5;
      homeRuntime(g).done.add(a.id);
      a.task.until = g.now + 999;
      homeVisitAct(g, a);
      const t = art.path[art.path.length - 1];
      if (!t) continue;
      walks++;
      const rx = Math.floor(t[0]) - c.bx;
      const ry = Math.floor(t[1]) - c.by;
      for (const p of [...DECOR_PADS, ...UPGRADES.map((u) => u.spot)]) expect(rx === p.x && ry === p.y).toBe(false);
    }
    expect(walks).toBeGreaterThan(10);
  });

  it('repairs damaged fields on load; older saves simply have none', () => {
    const s = newGame('Old', WORLD_SEED);
    s.homestead = { at: 0, lv: {}, store: {}, ready: {}, visits: 0, coop: { at: 5, eggs: 4 } } as HomesteadSave;
    ensureHomestead(s);
    expect(s.homestead!.decor).toBeUndefined();
    expect(s.homestead!.up).toBeUndefined();
    expect(s.homestead!.coop).toEqual({ at: 5, eggs: 4 });
    const h = s.homestead as HomesteadSave;
    h.up = ['henrun', 'nope' as never, 'henrun'];
    h.decor = ['tub', 'nope', 7 as never, 'basin', 'warden', 'tub'];
    h.admired = -2;
    h.coop = { at: 5, eggs: 99, feathers: 99.5, odd: 7 };
    ensureHomestead(s);
    expect(h.up).toEqual(['henrun']);
    expect(h.decor).toEqual(['tub', null, null, 'basin']);
    expect(h.admired).toBe(0);
    expect(h.coop).toEqual({ at: 5, eggs: HENRUN_CAP, feathers: FEATHER_CAP });
    const back = importSave(exportSave(s));
    expect(back.homestead!.decor).toEqual(['tub', null, null, 'basin']);
    expect(back.homestead!.up).toEqual(['henrun']);
    h.decor = [null, 'nope'];
    h.up = 'x' as never;
    ensureHomestead(s);
    expect(h.decor).toBeUndefined();
    expect(h.up).toBeUndefined();
    expect(h.coop!.eggs).toBe(COOP_CAP);
  });

  it('sprites are well-formed rows', () => {
    for (const rows of [tubRows(), wardenRows(), whirligigRows(0), whirligigRows(1), lanternRows(true), lanternRows(false), basinRows(), wattleRows(), henRows(0), henRows(1), cisternRows()]) {
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
      expect(rows.some((r) => /[^.]/.test(r))).toBe(true);
    }
  });
});
