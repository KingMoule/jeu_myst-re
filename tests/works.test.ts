import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { WORK, WORKS, workTotal } from '../src/data/works';
import { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { restMul, REST_MUL } from '../src/game/outpost';
import { migrate, newGame } from '../src/game/save';
import { isMason } from '../src/game/sim';
import { agentLay, coursesDone, deliverBlocks, ensureWorks, laidOn, MARK_MAX, myShare, plaque, roadMul, workValue } from '../src/game/works';
import { T, World } from '../src/game/world';

const SEED = 5150;

function game(name = 'Builder') {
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

const roundTrip = (g: Game) => migrate(JSON.parse(JSON.stringify(g.s)));

describe("Mason's Yard", () => {
  it('stands outside the walls, reachable, in the Greenwood, and the dressing recipes moved there (ids kept)', () => {
    for (const seed of [SEED, 1337, 1, 2, 99]) {
      const w = new World(seed);
      const st = w.stations.find((s) => s.id === 'yard')!;
      expect(st, `seed ${seed}`).toBeTruthy();
      expect(w.inTown(st.x, st.y)).toBe(false);
      expect(w.zoneAt(st.x, st.y)).toBe(1);
      expect(w.walkable(st.x, st.y)).toBe(true);
      expect(w.reach[w.idx(st.x, st.y)]).toBeTruthy();
    }
    for (const id of ['mason_block_1', 'mason_block_2', 'mason_hone_1', 'mason_hone_2']) expect(RECIPE[id].station).toBe('yard');
  });
});

describe('Stonewright works', () => {
  it('the launch works: tiers 1 and 2, three courses each (ML4 added two working works after them)', () => {
    expect(WORKS.map((w) => w.id)).toEqual(['wk_brindle_way', 'wk_fen_footing', 'wk_greenwood_millrace', 'wk_mire_fence']);
    expect(WORK.wk_brindle_way.courses).toEqual([40, 80, 140]);
    expect(WORK.wk_fen_footing.courses).toEqual([32, 64, 112]);
  });

  it('the player lays blocks at the Yard only, fills a course, overflow carries on, and the effect turns on', () => {
    const g = game();
    addMat(g.p.inv, 'blk_field', 50);
    // away from the Yard: nothing laid
    g.p.x = g.world.station('market').x + 0.5;
    g.p.y = g.world.station('market').y + 0.5;
    expect(deliverBlocks(g, 'wk_brindle_way', 10)).toBe(0);
    atYard(g);
    expect(deliverBlocks(g, 'wk_brindle_way', 39)).toBe(39);
    expect(coursesDone(g.s, 'wk_brindle_way')).toBe(0);
    expect(deliverBlocks(g, 'wk_brindle_way', 11)).toBe(11);
    expect(laidOn(g.s, 'wk_brindle_way')).toBe(50);
    expect(coursesDone(g.s, 'wk_brindle_way')).toBe(1);
    expect(countMat(g.p.inv, 'blk_field')).toBe(0);
    expect(g.p.goalsDone.includes('firstcourse') || g.s.works!.mine.wk_brindle_way >= 10).toBe(true);
    expect(myShare(g.s, 'wk_brindle_way')).toBe(1);
    expect(g.s.ledger.matOut!.works).toBe(50 * 9);
    // a road of the Greenwood is faster now; off the road, nothing changes
    const w = g.world;
    let road: [number, number] | null = null;
    let grass: [number, number] | null = null;
    for (let y = 60; y < 140 && !(road && grass); y++)
      for (let x = 60; x < 140; x++) {
        if (w.zoneAt(x, y) !== 1) continue;
        if (!road && w.tile(x, y) === T.ROAD) road = [x, y];
        if (!grass && w.tile(x, y) === T.GRASS) grass = [x, y];
      }
    expect(roadMul(g, road![0] + 0.5, road![1] + 0.5)).toBeCloseTo(1.04);
    expect(roadMul(g, grass![0] + 0.5, grass![1] + 0.5)).toBe(1);
  });

  it("the wrong block takes nothing; the total is never passed; a finished work still takes the player's stone", () => {
    const g = game();
    atYard(g);
    addMat(g.p.inv, 'blk_field', 5);
    expect(deliverBlocks(g, 'wk_fen_footing', 5)).toBe(0);
    g.s.works = { laid: { wk_brindle_way: workTotal(WORK.wk_brindle_way) - 2 }, marks: {}, mine: {} };
    expect(deliverBlocks(g, 'wk_brindle_way', 5)).toBe(2);
    expect(coursesDone(g.s, 'wk_brindle_way')).toBe(3);
    expect(countMat(g.p.inv, 'blk_field')).toBe(3);
    expect(deliverBlocks(g, 'wk_brindle_way', 3)).toBe(3);
    expect(laidOn(g.s, 'wk_brindle_way')).toBe(workTotal(WORK.wk_brindle_way));
    expect(countMat(g.p.inv, 'blk_field')).toBe(0);
    expect(roadMul(g, 0, 0)).toBe(1); // (off the map: no road)
  });

  it("Q10b: a finished work takes the player's stone, 10 a go, and does not change", () => {
    const g = game();
    atYard(g);
    const total = workTotal(WORK.wk_fen_footing);
    g.s.works = { laid: { wk_fen_footing: total }, marks: {}, mine: { wk_fen_footing: total } };
    addMat(g.p.inv, 'blk_slate', 64);
    const value = workValue(g.s, 'wk_fen_footing');
    const spent = g.s.ledger.matOut?.works ?? 0;
    const acts: unknown[][] = [];
    g.on('act', (...a: unknown[]) => acts.push(a));
    expect(MARK_MAX).toBe(10);
    expect(deliverBlocks(g, 'wk_fen_footing', 64)).toBe(MARK_MAX);
    expect(countMat(g.p.inv, 'blk_slate')).toBe(54);
    expect(laidOn(g.s, 'wk_fen_footing')).toBe(total);
    expect(coursesDone(g.s, 'wk_fen_footing')).toBe(3);
    expect(workValue(g.s, 'wk_fen_footing')).toBe(value);
    expect(g.s.works!.mine.wk_fen_footing).toBe(total);
    expect(acts).toEqual([['lay', 'blk_slate', 10, 'wk_fen_footing']]);
    expect(g.s.ledger.matOut!.works).toBe(spent + 10 * MAT.blk_slate.baseValue);
    expect(roundTrip(g).works).toEqual(g.s.works);
    removeMat(g.p.inv, 'blk_slate', 54);
    expect(deliverBlocks(g, 'wk_fen_footing', 64)).toBe(0);
  });

  it('Fen Footing raises the Sallowmere watchfire rest', () => {
    const g = game();
    const o = g.world.outpost!;
    g.p.x = o.fx + 0.5;
    g.p.y = o.fy + 1.5;
    expect(restMul(g)).toBe(REST_MUL);
    g.s.works = { laid: { wk_fen_footing: 32 + 64 }, marks: {}, mine: {} };
    expect(restMul(g)).toBeCloseTo(2.4);
  });

  it('adventurers lay blocks, the plaque ranks them (the player merged in), stable after a save round-trip', () => {
    const g = game('Plaque');
    // the mill-race takes fieldstone too: stand it full of blocks so this plaque test sees the waystone alone
    g.s.works = { laid: { wk_greenwood_millrace: workTotal(WORK.wk_greenwood_millrace) }, marks: {}, mine: {} };
    const [a, b] = g.s.agents;
    a.bag.blk_field = 20;
    b.bag.blk_field = 20;
    const lines: string[] = [];
    // 60% of what they dress goes to the work (fractions carried over)
    expect(agentLay(g, a, 'blk_field', 10, (t) => lines.push(t))).toBe(6);
    expect(agentLay(g, b, 'blk_field', 5, null)).toBe(3);
    expect(agentLay(g, b, 'blk_field', 5, null)).toBe(3);
    expect(a.bag.blk_field).toBe(14);
    expect(lines.length).toBe(1);
    atYard(g);
    addMat(g.p.inv, 'blk_field', 6);
    deliverBlocks(g, 'wk_brindle_way', 6);
    const top = plaque(g.s, 'wk_brindle_way', g.p.name);
    expect(top.map((r) => r.n)).toEqual([6, 6, 6]);
    expect(top[0].you).toBe(true);
    const back = roundTrip(g);
    expect(plaque(back, 'wk_brindle_way', g.p.name)).toEqual(top);
    expect(back.works!.laid.wk_brindle_way).toBe(18);
  });

  it('a finished course survives save/load; damaged or unknown entries are repaired', () => {
    const g = game();
    g.s.works = { laid: { wk_brindle_way: 45, wk_gone: 9 } as any, marks: { wk_brindle_way: [['Ana', 45], ['', 3], 'x'] as any }, mine: { wk_fen_footing: 99 } };
    const back = roundTrip(g);
    expect(coursesDone(back, 'wk_brindle_way')).toBe(1);
    expect(back.works!.laid).toEqual({ wk_brindle_way: 45 });
    expect(back.works!.marks.wk_brindle_way).toEqual([['Ana', 45]]);
    expect(back.works!.mine).toEqual({});
    const s: any = { works: { laid: { wk_brindle_way: 1e9 } } };
    expect(ensureWorks(s).laid.wk_brindle_way).toBe(workTotal(WORK.wk_brindle_way));
  });

  it('an old save without works loads with nothing laid, and the works start on the first block', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    delete old.works;
    delete old.ledger.matOut;
    const s = migrate(old);
    expect(s.works).toBeUndefined();
    const g = new Game(s, SEED);
    expect(coursesDone(g.s, 'wk_brindle_way')).toBe(0);
    expect(roadMul(g, g.p.x, g.p.y)).toBe(1);
  });

  it('offline, masons carry blocks to the works, never past the course totals', () => {
    const g = game('Catchup');
    expect(g.s.agents.some((a) => isMason(a))).toBe(true);
    g.sim.catchUp(8 * 3600);
    const laid = laidOn(g.s, 'wk_brindle_way');
    expect(laid).toBeGreaterThan(0);
    expect(laid).toBeLessThanOrEqual(workTotal(WORK.wk_brindle_way));
    const marks = g.s.works!.marks.wk_brindle_way;
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.reduce((s, m) => s + m[1], 0)).toBeLessThanOrEqual(laid);
    for (const a of g.s.agents) for (const v of Object.values(a.bag)) expect(v).toBeGreaterThanOrEqual(0);
    // a long absence fills it up, but never past
    g.sim.catchUp(7 * 86400);
    for (const w of WORKS) expect(laidOn(g.s, w.id)).toBeLessThanOrEqual(workTotal(w));
  });
});
