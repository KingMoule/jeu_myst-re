import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { addMat, countMat } from '../src/game/inventory';
import { agentFillGranary, ensureGranary, fillOrder, GRANARY_MAX, makeOrder, PLAYER_HEAD_START, tickGranary } from '../src/game/granary';
import { RNG } from '../src/core/rng';
import { CROP } from '../src/data/crops';

const SEED = 4411;

function atField(g: Game) {
  const f = g.world.station('field');
  g.p.x = f.x + 0.5;
  g.p.y = f.y + 0.5;
  g.path = [];
}

function monsterOnPlot(g: Game, aggro: number) {
  const m = g.spawnMonster(0);
  m.def = { ...m.def, aggro };
  const t = g.world.plotTile(0)!;
  m.x = t[0] + 0.5;
  m.y = t[1] + 0.5;
  return { m, t };
}

describe('cultivation 2.0', () => {
  it('a passive monster on a plot does not steal the click; a hostile one still does', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.monsters.length = 0;
    const { m, t } = monsterOnPlot(g, 0);
    g.clickWorld(t[0] + 0.5, t[1] + 0.5 - 0.3);
    expect(g.action?.type).toBe('station');
    // once it fights the player, clicking it attacks
    m.target = 'player';
    g.clickWorld(t[0] + 0.5, t[1] + 0.5 - 0.3);
    expect(g.action?.type).toBe('attack');
    m.target = null;
    m.def = { ...m.def, aggro: 5 };
    g.clickWorld(t[0] + 0.5, t[1] + 0.5 - 0.3);
    expect(g.action?.type).toBe('attack');
  });

  it('adds hearthroot recipes at the Hearth and the Alembic', () => {
    expect(RECIPE.cook_rootstew.inputs.some((i) => i.id === 'crop_hearthroot')).toBe(true);
    expect(RECIPE.brew_rootmend.inputs.some((i) => i.id === 'crop_hearthroot')).toBe(true);
    expect(MAT.food_rootstew.heal).toBeGreaterThan(MAT.food_minnow.heal!);
    // stew is worth more than its roots + fish at the vendor floor, but not a gold printer
    expect(MAT.food_rootstew.baseValue * 2).toBeLessThan((3 * MAT.crop_hearthroot.baseValue + MAT.fish_minnow.baseValue) * 1.5);
  });

  it('posts up to three orders, always one the player can reach', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const r = new RNG(7);
    for (let i = 0; i < 10; i++) {
      tickGranary(g, r);
      g.s.time += 1300;
    }
    const b = ensureGranary(g.s);
    expect(b.open.length).toBe(GRANARY_MAX);
    expect(b.open.some((o) => o.mat === 'crop_hearthroot' || o.mat === 'food_rootstew')).toBe(true);
    for (const o of b.open) {
      expect(o.gold).toBeGreaterThan(o.qty * MAT[o.mat].baseValue);
      expect(MAT[o.seeds.id]).toBeTruthy();
    }
    // a fresh board for a beginner never shows only out-of-reach crops
    for (let k = 0; k < 30; k++) expect(CROP[makeOrder(new RNG(k), 1, 0, 1, []).mat]?.level ?? 1).toBe(1);
  });

  it('the player fills an order for gold, xp and seeds (and the ledger records it)', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const b = ensureGranary(g.s);
    b.open = [{ id: 9, patron: 'the Low Lantern inn', mat: 'crop_hearthroot', qty: 10, gold: 95, xp: 180, seeds: { id: 'seed_hearthroot', qty: 2 }, postedAt: g.now }];
    addMat(g.p.inv, 'crop_hearthroot', 12);
    // away from the field: refused, nothing taken
    g.p.x = 100.5;
    g.p.y = 100.5;
    expect(fillOrder(g, 9)).toBe(false);
    expect(countMat(g.p.inv, 'crop_hearthroot')).toBe(12);
    atField(g);
    const gold0 = g.p.gold;
    const xp0 = g.p.xp.cultivation ?? 0;
    const in0 = g.s.ledger.goldIn.granary ?? 0;
    expect(fillOrder(g, 9)).toBe(true);
    expect(g.p.gold - gold0).toBe(95);
    expect(g.s.ledger.goldIn.granary - in0).toBe(95);
    expect((g.p.xp.cultivation ?? 0) - xp0).toBeGreaterThanOrEqual(180);
    expect(countMat(g.p.inv, 'crop_hearthroot')).toBe(2);
    expect(countMat(g.p.inv, 'seed_hearthroot')).toBe(2);
    expect(b.open.length).toBe(0);
    expect(b.byPlayer).toBe(1);
    // not enough goods: refused
    b.open = [{ id: 10, patron: 'x', mat: 'crop_hearthroot', qty: 10, gold: 95, xp: 180, seeds: { id: 'seed_hearthroot', qty: 2 }, postedAt: g.now }];
    expect(fillOrder(g, 10)).toBe(false);
  });

  it('adventurers only fill an order after the player head start', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const b = ensureGranary(g.s);
    b.open = [{ id: 3, patron: 'x', mat: 'crop_moonbarley', qty: 6, gold: 130, xp: 400, seeds: { id: 'seed_moonbarley', qty: 1 }, postedAt: g.now }];
    const a = g.s.agents[0];
    a.bag.crop_moonbarley = 8;
    expect(agentFillGranary(g, a)).toBeNull();
    g.s.time += PLAYER_HEAD_START;
    const gold0 = a.gold;
    expect(agentFillGranary(g, a)?.id).toBe(3);
    expect(a.bag.crop_moonbarley).toBe(2);
    expect(a.gold - gold0).toBe(130);
    expect(b.open.length).toBe(0);
  });

  it('old saves without a board load; a damaged board is repaired', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    delete old.granary;
    const s = migrate(old);
    const g = new Game(s, SEED);
    expect(ensureGranary(g.s).open).toEqual([]);
    const bad: any = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad.granary = { open: [null, { id: 1, mat: 'nope', qty: 3, gold: 5, postedAt: 0 }, { id: 2, mat: 'crop_hearthroot', qty: 4, gold: 30, postedAt: 0 }], nextId: 'x' };
    const s2 = migrate(bad);
    expect(s2.granary!.open.length).toBe(1);
    expect(s2.granary!.open[0].seeds.id).toBe('seed_hearthroot');
    expect(s2.granary!.nextId).toBe(3);
    expect(s2.granary!.filled).toBe(0);
  });

  it('the simulated realm keeps the board alive offline and pays from the granary faucet', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.cultivation = xpForLevel(50);
    g.sim.catchUp(10 * 3600);
    const b = ensureGranary(g.s);
    expect(b.filled).toBeGreaterThan(0);
    expect(b.open.length).toBeGreaterThan(0);
    expect(g.s.ledger.goldIn.granary).toBeGreaterThan(0);
  });
});
