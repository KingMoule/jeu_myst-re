import { describe, expect, it } from 'vitest';
import { MAT, NODE_DEF } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { STONE_IDS, STONE_TIERS } from '../src/data/stonewright';
import { Game, type Monster } from '../src/game/game';
import { edgeHitMul, edgePct } from '../src/game/hones';
import { addMat, countMat } from '../src/game/inventory';
import { migrate, newGame } from '../src/game/save';
import { World } from '../src/game/world';
import { isMason } from '../src/game/sim';

const SEED = 5150;

function game(name = 'Mason') {
  const g = new Game(newGame(name, SEED), SEED);
  g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear');
  return g;
}

/** Run the current action to its end, with nothing around to interrupt it. */
function run(g: Game, secs = 100) {
  for (let i = 0; i < secs * 20 && g.action; i++) {
    for (const m of g.monsters) m.dead = true;
    g.update(0.05);
  }
}

function slotOf(g: Game, id: string) {
  return g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === id);
}

describe('Stonewright data', () => {
  it('has the skill, the crags, the stone goods and the recipes, with the spec ids', () => {
    expect(SKILL_BY_ID.stonewright.kind).toBe('crafting');
    for (const T of STONE_TIERS) {
      expect(NODE_DEF[T.node].skill).toBe('stonewright');
      expect(NODE_DEF[T.node].yields).toBe(T.raw);
      for (const id of [T.raw, T.block, T.hone, T.binder]) expect(MAT[id]).toBeTruthy();
      expect(MAT[T.hone].edge!.value).toBe(T.edge);
      expect(MAT[T.hone].buff).toBeUndefined();
      expect(RECIPE[`mason_block_${T.tier}`].inputs).toEqual([{ id: T.raw, qty: 2 }]);
      expect(RECIPE[`mason_block_${T.tier}`].outMat).toEqual({ id: T.block, qty: 1 });
      expect(RECIPE[`mason_hone_${T.tier}`].inputs).toEqual([{ id: T.block, qty: 1 }, { id: T.binder, qty: 1 }]);
    }
    // raw under the same tier's ore, a block above two raw
    expect(MAT.st_fieldstone.baseValue).toBeLessThan(MAT.ore_copper.baseValue);
    expect(MAT.blk_slate.baseValue).toBeGreaterThan(2 * MAT.st_fenslate.baseValue);
    // a hone alone is weaker than the strong tonic and cheaper
    expect(MAT.hone_slate.edge!.value).toBeLessThan(MAT.pot_wrath.buff!.value);
    expect(MAT.hone_slate.baseValue).toBeLessThan(MAT.pot_wrath.baseValue);
  });
});

describe('Stonewright world', () => {
  for (const seed of [1, 777, 5150]) {
    it(`places reachable T1 and T2 crags on seed ${seed}`, () => {
      const w = new World(seed);
      const crags = w.nodes.filter((n) => n.def.skill === 'stonewright');
      expect(crags.filter((n) => n.def.tier === 1).length).toBeGreaterThanOrEqual(8);
      expect(crags.filter((n) => n.def.tier === 2).length).toBeGreaterThanOrEqual(6);
      for (const n of crags) {
        expect(w.zoneAt(n.x, n.y)).toBe(n.def.tier);
        expect(w.walkable(n.x, n.y)).toBe(false);
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => w.walkable(n.x + dx, n.y + dy) && w.reach[w.idx(n.x + dx, n.y + dy)]);
        expect(nb).toBe(true);
      }
    });
  }
});

describe('Stonewright play', () => {
  it('a cut needs the level; a cut yields raw stone and Stonewright xp', () => {
    const g = game();
    const slate = g.world.nodes.find((n) => n.def.id === 'crag_slate')!;
    g.startGather(slate);
    expect(g.action).toBeNull();
    const field = g.world.nodes.find((n) => n.def.id === 'crag_field')!;
    g.p.x = field.x + 0.5;
    g.p.y = field.y + 1.5;
    g.startGather(field);
    expect(g.action?.type).toBe('gather');
    for (let i = 0; i < 400 && countMat(g.p.inv, 'st_fieldstone') < 1; i++) {
      for (const m of g.monsters) m.dead = true;
      g.update(0.05);
    }
    expect(countMat(g.p.inv, 'st_fieldstone')).toBeGreaterThan(0);
    expect(g.p.xp.stonewright).toBeGreaterThan(0);
  });

  it('dresses 2 raw into 1 block and binds a block into a hone', () => {
    const g = game();
    const st = g.world.station('workbench');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    g.path = [];
    addMat(g.p.inv, 'st_fieldstone', 4);
    addMat(g.p.inv, 'log_pine', 1);
    g.craftStart('mason_block_1', 2);
    run(g);
    expect(countMat(g.p.inv, 'st_fieldstone')).toBe(0);
    expect(countMat(g.p.inv, 'blk_field')).toBe(2);
    g.p.xp.stonewright = xpForLevel(5);
    g.craftStart('mason_hone_1', 1);
    run(g);
    expect(countMat(g.p.inv, 'hone_field')).toBe(1);
    expect(countMat(g.p.inv, 'blk_field')).toBe(1);
  });

  it('the hone edge applies, stacks with a tonic, not with itself, counts double on elites, and expires', () => {
    const g = game();
    const base = g.stats.dmg;
    addMat(g.p.inv, 'hone_field', 2);
    addMat(g.p.inv, 'hone_slate', 1);
    addMat(g.p.inv, 'pot_wrath', 1);
    g.useConsumable(slotOf(g, 'hone_field'));
    expect(edgePct(g.p, g.now)).toBe(5);
    expect(g.stats.dmg).toBeCloseTo(base * 1.05, 5);
    // a second hone of the same kind refreshes, never stacks
    g.useConsumable(slotOf(g, 'hone_field'));
    expect(g.stats.dmg).toBeCloseTo(base * 1.05, 5);
    expect(countMat(g.p.inv, 'hone_field')).toBe(0);
    // a tonic stacks with the edge
    g.useConsumable(slotOf(g, 'pot_wrath'));
    expect(g.stats.dmg).toBeCloseTo(base * 1.05 * 1.15, 5);
    // a keener hone replaces the edge; then the weaker one is refused
    g.useConsumable(slotOf(g, 'hone_slate'));
    expect(g.p.edge!.id).toBe('hone_slate');
    expect(g.stats.dmg).toBeCloseTo(base * 1.07 * 1.15, 5);
    addMat(g.p.inv, 'hone_field', 1);
    g.useConsumable(slotOf(g, 'hone_field'));
    expect(g.p.edge!.id).toBe('hone_slate');
    expect(countMat(g.p.inv, 'hone_field')).toBe(1);
    // elites and bosses feel it twice
    const m = { elite: {} } as unknown as Monster;
    expect(edgeHitMul(g, m)).toBeCloseTo(1.14 / 1.07, 6);
    expect(edgeHitMul(g, {} as Monster)).toBe(1);
    // the edge holds across a save
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.player.edge?.id).toBe('hone_slate');
    // and dulls
    g.s.time = g.p.edge!.until + 1;
    g.update(0.05);
    expect(g.p.edge).toBeUndefined();
    expect(edgeHitMul(g, m)).toBe(1);
  });

  it('an old save (before Stonewright) loads with the skill at 0 and no edge; a bad edge is dropped', () => {
    const s = newGame('Old', SEED);
    const raw = JSON.parse(JSON.stringify(s));
    delete raw.player.xp.stonewright;
    const back = migrate(raw);
    expect(back.player.xp.stonewright).toBe(0);
    expect(back.player.edge).toBeUndefined();
    const bad = JSON.parse(JSON.stringify(s));
    bad.player.edge = { id: 'pot_wrath', until: 99 };
    expect(migrate(bad).player.edge).toBeUndefined();
  });
});

describe('Stonewright masons (simulated adventurers)', () => {
  it('a few gatherers and crafters keep a mason interest, fixed by their id', () => {
    const g = game('Masons');
    const masons = g.s.agents.filter((a) => isMason(a));
    expect(masons.length).toBeGreaterThan(0);
    expect(masons.length).toBeLessThan(g.s.agents.length / 4);
    for (const a of masons) expect(['gatherer', 'crafter']).toContain(a.personality);
    // the same verdict after a save round-trip (no rng, nothing stored)
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.agents.filter((a) => isMason(a)).map((a) => a.id)).toEqual(masons.map((a) => a.id));
  });

  it('offline, masons cut stone, dress it, and stone goods reach the book', () => {
    const g = game('Quarry');
    g.sim.catchUp(48 * 3600);
    const cut = g.s.agents.filter((a) => isMason(a) && (a.xp.stonewright ?? 0) > 0);
    expect(cut.length).toBeGreaterThan(0);
    for (const a of g.s.agents) expect(Number.isFinite(a.xp.stonewright)).toBe(true);
    const stone = (id: string) => STONE_IDS.includes(id);
    const traded = Object.keys(g.s.market.history).filter((id) => stone(id) && g.s.market.history[id].length > 0);
    const asks = g.s.market.orders.filter((o) => o.side === 'sell' && stone(o.mat) && o.owner !== 'player');
    expect(traded.length + asks.length).toBeGreaterThan(0);
    expect(traded.concat(asks.map((o) => o.mat)).some((id) => id.startsWith('blk_') || id.startsWith('st_'))).toBe(true);
  });

  it('live, a mason walks to a crag and cuts it', () => {
    const g = game('Live quarry');
    const sim = g.sim as any;
    const a = g.s.agents.find((x) => isMason(x))!;
    // only stone pulls: every other gathering skill weighs nothing for this one walk
    const r = sim.r;
    const orig = r.weighted.bind(r);
    r.weighted = (items: any[], w: any) => (items.includes('stonewright') ? 'stonewright' : orig(items, w));
    let got = 0;
    for (let i = 0; i < 20 * 60 * 6 && !got; i++) {
      a.online = true;
      if (a.task.kind !== 'gather') a.task = { kind: 'gather', until: g.now + 600 };
      g.update(0.05);
      got = (a.bag.st_fieldstone ?? 0) + (a.bag.st_fenslate ?? 0);
    }
    r.weighted = orig;
    expect(got).toBeGreaterThan(0);
  });
});
