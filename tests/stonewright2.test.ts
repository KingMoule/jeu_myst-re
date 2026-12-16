import { describe, expect, it } from 'vitest';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { WORK_BY_ID, WORKS } from '../src/data/works';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { migrate, newGame } from '../src/game/save';
import { isMason } from '../src/game/sim';
import { MAP_H, MAP_W, T, World } from '../src/game/world';
import { ensureWorks, laidBy, layBlocks, plaque, playerLay, roadMul, workEffect, workProgress, workTotal } from '../src/game/works';
import { GOALS } from '../src/game/goals';

const SEED = 5150;

function game(name = 'Mason') {
  const g = new Game(newGame(name, SEED), SEED);
  g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear');
  return g;
}

function atYard(g: Game) {
  const st = g.world.station('yard');
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 0.5;
  g.path = [];
}

describe("Stonewright 2: the Mason's Yard", () => {
  it('stands outside the east gate, reachable, and the mason recipes moved there (ids kept)', () => {
    const g = game();
    const st = g.world.station('yard');
    expect(st).toBeTruthy();
    expect(st.name).toBe("Mason's Yard");
    expect(g.world.inTown(st.x, st.y)).toBe(false);
    expect(g.world.walkable(st.x, st.y)).toBe(true);
    expect(g.world.findPath(Math.floor(g.p.x), Math.floor(g.p.y), st.x, st.y, 40000)?.length ?? 0).toBeGreaterThan(0);
    for (const seed of [1, 777, 4242]) {
      const w = new World(seed);
      const y = w.stations.find((x) => x.id === 'yard');
      expect(y, `seed ${seed}`).toBeTruthy();
      expect(w.walkable(y!.x, y!.y)).toBe(true);
    }
    for (const id of ['mason_block_1', 'mason_hone_1', 'mason_block_2', 'mason_hone_2']) expect(RECIPE[id].station).toBe('yard');
  });

  it('dresses at the yard, not at the Workbench', () => {
    const g = game();
    const wb = g.world.station('workbench');
    g.p.x = wb.x + 0.5;
    g.p.y = wb.y + 0.5;
    addMat(g.p.inv, 'st_fieldstone', 2);
    g.craftStart('mason_block_1', 1);
    expect(g.action).toBeFalsy();
    atYard(g);
    g.craftStart('mason_block_1', 1);
    for (let i = 0; i < 400 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'blk_field')).toBe(1);
  });
});

describe('Stonewright 2: works', () => {
  it('a delivery fills a course and the overflow carries to the next; never past the total', () => {
    const g = game();
    const w = WORK_BY_ID.wk_brindle_way;
    expect(layBlocks(g, 'Ada', w.id, 30)).toBe(30);
    expect(workProgress(g.s, w.id)).toMatchObject({ done: 0, course: 0, inCourse: 30, need: 40 });
    expect(workEffect(g.s, w.id)).toBe(0);
    expect(layBlocks(g, 'Bo', w.id, 25)).toBe(25);
    expect(workProgress(g.s, w.id)).toMatchObject({ done: 1, course: 1, inCourse: 15, need: 80 });
    expect(workEffect(g.s, w.id)).toBe(4);
    // Bo's 25 split: 10 on the footing, 15 on the wall
    expect(plaque(g.s, w.id, 0)).toEqual([['Ada', 30], ['Bo', 10]]);
    expect(plaque(g.s, w.id, 1)).toEqual([['Bo', 15]]);
    expect(layBlocks(g, 'Cy', w.id, 10000)).toBe(workTotal(w) - 55);
    expect(layBlocks(g, 'Cy', w.id, 5)).toBe(0);
    expect(workProgress(g.s, w.id).course).toBe(-1);
    expect(workEffect(g.s, w.id)).toBe(10);
  });

  it('plaque ranks are stable (most blocks, then by name)', () => {
    const g = game();
    for (const n of ['Zed', 'Amy', 'Kim']) layBlocks(g, n, 'wk_brindle_way', 5);
    layBlocks(g, 'Lou', 'wk_brindle_way', 6);
    expect(plaque(g.s, 'wk_brindle_way', 0).map((e) => e[0])).toEqual(['Lou', 'Amy', 'Kim']);
  });

  it('the player lays blocks at the yard; the First Course goal checks their share', () => {
    const g = game();
    addMat(g.p.inv, 'blk_field', 12);
    expect(playerLay(g, 'wk_brindle_way')).toBe(0); // not at the yard
    atYard(g);
    expect(playerLay(g, 'wk_brindle_way')).toBe(12);
    expect(countMat(g.p.inv, 'blk_field')).toBe(0);
    expect(laidBy(g.s, 'wk_brindle_way', g.p.name)).toBe(12);
    expect(GOALS.find((x) => x.id === 'firstcourse')!.check(g)).toBe(true);
  });

  it('a finished course quickens the Greenwood roads for the player and agents, and survives save/load', () => {
    const g = game();
    let road: [number, number] | null = null;
    for (let y = 0; y < MAP_H && !road; y++)
      for (let x = 0; x < MAP_W; x++)
        if (g.world.tile(x, y) === T.ROAD && g.world.zoneAt(x, y) === 1 && !g.world.inTown(x, y)) {
          road = [x + 0.5, y + 0.5];
          break;
        }
    expect(road).toBeTruthy();
    expect(roadMul(g, road![0], road![1])).toBe(1);
    layBlocks(g, 'Ada', 'wk_brindle_way', 40);
    expect(roadMul(g, road![0], road![1])).toBeCloseTo(1.04);
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    const g2 = new Game(s2, SEED);
    expect(workProgress(g2.s, 'wk_brindle_way').done).toBe(1);
    expect(roadMul(g2, road![0], road![1])).toBeCloseTo(1.04);
    expect(plaque(g2.s, 'wk_brindle_way', 0)).toEqual([['Ada', 40]]);
  });

  it('normalises damaged works on load and an old save loads without works', () => {
    const g = game();
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.works;
    const s = migrate(raw);
    expect(s.works).toBeUndefined();
    expect(workProgress(s, 'wk_brindle_way').laid).toBe(0);
    const bad: any = { works: { laid: { wk_brindle_way: 99999, wk_nope: 5, }, marks: { 'wk_brindle_way:0': [['A', 3], ['B', NaN], 7], 'wk_nope:0': [['A', 1]], 'wk_brindle_way:9': [['A', 1]] } } };
    ensureWorks(bad);
    expect(bad.works.laid).toEqual({ wk_brindle_way: workTotal(WORKS[0]) });
    expect(bad.works.marks).toEqual({ 'wk_brindle_way:0': [['A', 3]] });
  });
});

describe('Stonewright 2: masons', () => {
  it('a mason holding block and binder mostly binds the hone', () => {
    const g = game();
    const a = g.s.agents[0];
    a.xp.stonewright = xpForLevel(12);
    expect(isMason(a)).toBe(true);
    let hones = 0;
    for (let i = 0; i < 200; i++) {
      a.bag = { blk_field: 1, log_pine: 1, st_fieldstone: 2 };
      const r = (g.sim as any).pickRecipe(a);
      if (r?.id === 'mason_hone_1') hones++;
    }
    expect(hones).toBeGreaterThan(120);
  });

  it('masons lay a share of their blocks on the work, and 8 h of catch-up never passes the course totals', () => {
    const g = game();
    const masons = g.s.agents.slice(0, 8);
    for (const a of masons) {
      a.xp.stonewright = xpForLevel(12);
      a.bag.st_fieldstone = 400;
    }
    g.sim.catchUp(8 * 3600);
    const p = workProgress(g.s, 'wk_brindle_way');
    expect(p.laid).toBeGreaterThan(0);
    expect(p.laid).toBeLessThanOrEqual(workTotal(WORK_BY_ID.wk_brindle_way));
    const marked = Object.values(g.s.works!.marks).flat().reduce((s, e) => s + e[1], 0);
    expect(marked).toBe(p.laid);
  });
});
