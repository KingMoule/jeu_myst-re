import { describe, expect, it } from 'vitest';
import { WORK, WORKS, WORKS_CHAT, fitTotal, workTotal } from '../src/data/works';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { act } from '../src/game/ops';
import { harnessRealm } from '../src/game/realm/harness';
import { migrate, newGame, saveJson } from '../src/game/save';
import { snareCatches, snareViews, warrenTier } from '../src/game/trapping';
import { agentFit, agentLay, catchMul, coursesDone, deliverBlocks, deliverFittings, ensureWorks, fitOn, laidOn, lowestOpenWork, regrowMul, tierCatchMul, workEffect, worksOf } from '../src/game/works';
import { withKeeper } from './s33b-kit';
import { inRealm, stock } from './s34-kit';

/** ML4 Working works (docs/design/loops.md): fittings, and effects that feed a gathering loop in the work's zone. */
const SEED = 5150;
const MILL = 'wk_greenwood_millrace';
const FENCE = 'wk_mire_fence';

function game(name = 'Fitter') {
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

describe('Working works', () => {
  it('data: each working work has a zone, a kind, fittings of planks or bars, and stands in a real zone', () => {
    for (const id of [MILL, FENCE]) {
      const w = WORK[id];
      expect(w.kind).toBeTruthy();
      expect(w.zone).toBeGreaterThan(0);
      expect(w.fitting!.mat).toMatch(/^(plank|bar)_/);
      expect(fitTotal(w)).toBeGreaterThan(0);
    }
    expect(WORK[MILL].of).toBe('fishing');
    expect(fitTotal(WORK.wk_brindle_way)).toBe(0);
  });

  it('a course needs its blocks and its fittings; then fish regrow faster in that zone, and nowhere else', () => {
    const g = game();
    const def = WORK[MILL];
    const fish1 = g.world.nodes.find((n) => n.def.skill === 'fishing' && g.world.zoneAt(n.x, n.y) === def.zone)!;
    const fish2 = g.world.nodes.find((n) => n.def.skill === 'fishing' && g.world.zoneAt(n.x, n.y) !== def.zone)!;
    const tree1 = g.world.nodes.find((n) => n.def.skill === 'logging' && g.world.zoneAt(n.x, n.y) === def.zone)!;
    expect(fish1 && fish2 && tree1).toBeTruthy();
    expect(regrowMul(g, 'fishing', fish1.x, fish1.y)).toBe(1);
    atYard(g);
    addMat(g.p.inv, def.block, def.courses[0]);
    addMat(g.p.inv, def.fitting!.mat, def.fitting!.courses[0]);
    expect(deliverBlocks(g, MILL, def.courses[0])).toBe(def.courses[0]);
    // blocks alone do not finish the course
    expect(coursesDone(g.s, MILL)).toBe(0);
    expect(deliverFittings(g, MILL, def.fitting!.courses[0] - 1)).toBe(def.fitting!.courses[0] - 1);
    expect(coursesDone(g.s, MILL)).toBe(0);
    expect(deliverFittings(g, MILL, 5)).toBe(1);
    expect(coursesDone(g.s, MILL)).toBe(1);
    expect(countMat(g.p.inv, def.fitting!.mat)).toBe(0);
    // fittings are a sink too, at base value
    expect(g.s.ledger.matOut!.works).toBeGreaterThan(0);
    const v = def.values[0];
    expect(workEffect(g.s, 'regrow', def.zone!, 'fishing')).toBe(v);
    expect(regrowMul(g, 'fishing', fish1.x, fish1.y)).toBeCloseTo(1 - v / 100);
    expect(regrowMul(g, 'fishing', fish2.x, fish2.y)).toBe(1);
    expect(regrowMul(g, 'logging', tree1.x, tree1.y)).toBe(1);
    expect(workEffect(g.s, 'catch', def.zone!)).toBe(0);
    const back = roundTrip(g);
    expect(coursesDone(back, MILL)).toBe(1);
    expect(back.works!.fit![MILL]).toBe(def.fitting!.courses[0]);
    expect(back.works!.mine[MILL]).toBe(def.courses[0] + def.fitting!.courses[0]);
  });

  it('the warren fence: snares at the Mirefen warrens fill faster once a course stands, elsewhere unchanged', () => {
    const g = game();
    const def = WORK[FENCE];
    const inZone = g.world.warrens.find((w) => g.world.zoneAt(w.x, w.y) === def.zone)!;
    const outZone = g.world.warrens.find((w) => g.world.zoneAt(w.x, w.y) !== def.zone)!;
    const now = 1_000_000_000;
    g.p.snares = [{ w: inZone.i, at: now }, { w: outZone.i, at: now }];
    const tIn = warrenTier(inZone);
    const later = now + tIn.every * 1000 * 5.5;
    const before = snareViews(g, later).map((v) => v.catches);
    g.s.works = { laid: { [FENCE]: def.courses[0] }, marks: {}, mine: {}, fit: { [FENCE]: def.fitting!.courses[0] } };
    expect(coursesDone(g.s, FENCE)).toBe(1);
    const v = def.values[0];
    expect(catchMul(g, inZone.x, inZone.y)).toBeCloseTo(1 + v / 100);
    expect(catchMul(g, outZone.x, outZone.y)).toBe(1);
    const after = snareViews(g, later).map((x) => x.catches);
    expect(before[0]).toBe(5);
    expect(after[0]).toBe(Math.floor(5.5 * (1 + v / 100)));
    expect(after[0]).toBe(snareCatches(g.p.snares[0], tIn, later, 1 + v / 100));
    expect(after[1]).toBe(before[1]);
  });

  it('woodcrafters and smiths deliver fittings (same plaque, a line only on a real delivery), capped at the total', () => {
    const g = game('Plaque');
    const [a] = g.s.agents;
    a.bag.plank_pine = 400;
    const lines: string[] = [];
    let got = 0;
    for (let i = 0; i < 100; i++) got += agentFit(g, a, 'plank_pine', 8, (t) => lines.push(t));
    expect(got).toBe(fitTotal(WORK[MILL]));
    expect(fitOn(g.s, MILL)).toBe(fitTotal(WORK[MILL]));
    expect(a.bag.plank_pine).toBe(400 - got);
    expect(g.s.works!.marks[MILL][0]).toEqual([a.name, got]);
    expect(lines.length).toBeGreaterThan(0);
    const said = [...WORKS_CHAT.fitted, ...WORKS_CHAT.course].map((t) => t.split('{')[0]);
    for (const l of lines) expect(said.some((p) => l.startsWith(p))).toBe(true);
    // fittings in, but no blocks: the work stands at nothing yet
    expect(coursesDone(g.s, MILL)).toBe(0);
    // a mat no work takes goes nowhere
    a.bag.bar_copper = 10;
    expect(agentFit(g, a, 'bar_copper', 10, null)).toBe(0);
  });

  it('in the sim, adventurers carry planks and bars to the works (offline catch-up), never past the totals', () => {
    const g = game('Catchup');
    g.sim.catchUp(3 * 86400);
    const fits = WORKS.reduce((s, w) => s + fitOn(g.s, w.id), 0);
    expect(fits).toBeGreaterThan(0);
    for (const w of WORKS) {
      expect(fitOn(g.s, w.id)).toBeLessThanOrEqual(fitTotal(w));
      expect(laidOn(g.s, w.id)).toBeLessThanOrEqual(workTotal(w));
    }
    for (const a of g.s.agents) for (const v of Object.values(a.bag)) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('an old save (works without fittings) loads unchanged; damaged fittings are repaired', () => {
    const g = game();
    const old: any = JSON.parse(JSON.stringify(g.s));
    old.works = { laid: { wk_brindle_way: 45, wk_fen_footing: 10 }, marks: { wk_brindle_way: [['Ana', 45]] }, mine: { wk_fen_footing: 10 } };
    const s = migrate(old);
    expect(s.works).toEqual({ laid: { wk_brindle_way: 45, wk_fen_footing: 10 }, marks: { wk_brindle_way: [['Ana', 45]] }, mine: { wk_fen_footing: 10 } });
    expect(coursesDone(s, 'wk_brindle_way')).toBe(1);
    const bad: any = { works: { laid: { [MILL]: 9 }, fit: { [MILL]: 1e9, wk_brindle_way: 5, [FENCE]: -3 } } };
    const w = ensureWorks(bad);
    expect(w.fit).toEqual({ [MILL]: fitTotal(WORK[MILL]) });
  });

  it('a save loaded and saved again is the same text, whatever the order the works were laid in; marks past the blocks survive', () => {
    const g = game();
    const mill = WORK[MILL];
    // the mill-race first, the Way after (not the data's order), bought blocks noted before any fitting, one all-round giver
    g.s.works = {
      laid: { [MILL]: workTotal(mill), wk_brindle_way: 12 },
      marks: { [MILL]: [['Ana', workTotal(mill) + 6]], wk_brindle_way: [['Bo', 12]] },
      mine: { [MILL]: workTotal(mill) + 3 },
      benef: [4, 2],
      fit: { [FENCE]: 3, [MILL]: 9 },
    };
    const text = JSON.stringify(g.s.works);
    expect(JSON.stringify(roundTrip(g).works)).toBe(text);
    // and after real days of deliveries, the whole save
    g.sim.catchUp(2 * 86400);
    const saved = saveJson(g.s);
    expect(saveJson(migrate(JSON.parse(saved)))).toBe(saved);
  });

  it('a chunked realm offers no work that stands in a zone of the solo map: stone and planks go elsewhere or stay', () => {
    const g = new Game(newGame('Far', 7), 7, harnessRealm());
    expect(worksOf(g).map((w) => w.id)).toEqual(WORKS.filter((w) => w.zone === undefined).map((w) => w.id));
    expect(worksOf(g).length).toBeGreaterThan(0);
    // (nobody lives there yet: one of the solo realm's adventurers is asked)
    const a = game().s.agents[0];
    stock(a, 0, { blk_field: 40, plank_pine: 40 });
    if (g.world.station('yard')) atYard(g); // (no Yard there yet: with or without one, nothing is taken)
    expect(agentLay(g, a, 'blk_field', 40, null)).toBeGreaterThan(0);
    expect(agentFit(g, a, 'plank_pine', 40, null)).toBe(0);
    addMat(g.p.inv, 'blk_field', 5);
    addMat(g.p.inv, 'plank_pine', 5);
    expect([deliverBlocks(g, MILL, 5), deliverFittings(g, MILL, 5)]).toEqual([0, 0]);
    expect(countMat(g.p.inv, 'plank_pine')).toBe(5);
    expect([laidOn(g.s, MILL), fitOn(g.s, MILL)]).toEqual([0, 0]);
    expect(g.s.works!.fit).toBeUndefined();
    expect(tierCatchMul(g, 1)).toBe(1);
  });

  it('in a realm phase, laying, fitting and both effects read no player', () => {
    const { g } = withKeeper();
    const mill = WORK[MILL];
    const fence = WORK[FENCE];
    ensureWorks(g.s);
    Object.assign(g.s.works!, { laid: { [MILL]: mill.courses[0], [FENCE]: fence.courses[0] }, fit: { [MILL]: mill.fitting!.courses[0], [FENCE]: fence.fitting!.courses[0] } });
    const fish = g.world.nodes.find((n) => n.def.skill === 'fishing' && g.world.zoneAt(n.x, n.y) === mill.zone)!;
    const warren = g.world.warrens.find((w) => g.world.zoneAt(w.x, w.y) === fence.zone)!;
    const [a] = g.s.agents;
    stock(a, 0, { [mill.block]: 20, [mill.fitting!.mat]: 40 });
    const stray: string[] = [];
    g.onStray = () => stray.push(new Error().stack!);
    const got = inRealm(g, () => [agentLay(g, a, mill.block, 20, () => {}), agentFit(g, a, mill.fitting!.mat, 40, () => {}), regrowMul(g, 'fishing', fish.x, fish.y), catchMul(g, warren.x, warren.y), tierCatchMul(g, warren.tier)]);
    g.onStray = null;
    expect(stray).toEqual([]);
    expect(got[0]).toBeGreaterThan(0);
    expect(got[1]).toBeGreaterThan(0);
    expect(got[2]).toBeCloseTo(1 - mill.values[0] / 100);
    expect(got[3]).toBeCloseTo(1 + fence.values[0] / 100);
    expect(got[4]).toBeGreaterThan(1);
  });

  it('the client\'s op hands fittings in; a bad work id does nothing', () => {
    const g = game();
    atYard(g);
    addMat(g.p.inv, 'plank_pine', 4);
    for (const id of ['constructor', '__proto__', 'wk_brindle_way', 'nope']) expect(act(g, 'deliverFittings', id, 4)).toBe(0);
    expect(countMat(g.p.inv, 'plank_pine')).toBe(4);
    expect(act(g, 'deliverFittings', MILL, 4)).toBe(4);
    expect(fitOn(g.s, MILL)).toBe(4);
  });

  it('a benefactor ranks works by their blocks: one that only waits for its fittings is not the lowest', () => {
    const g = game();
    const w = ensureWorks(g.s);
    const mill = WORK[MILL];
    w.laid[MILL] = mill.courses[0] + mill.courses[1];
    w.laid.wk_brindle_way = WORK.wk_brindle_way.courses[0];
    expect(coursesDone(g.s, MILL)).toBe(0);
    expect(lowestOpenWork(g.s, undefined, [mill, WORK.wk_brindle_way])!.id).toBe('wk_brindle_way');
    w.laid[MILL] = workTotal(mill);
    expect(lowestOpenWork(g.s, undefined, [mill])).toBeNull();
  });

  it('a realm that lived for days saves byte for byte: works stay in the order they were first given to', () => {
    for (const seed of [1, 2828]) {
      const g = new Game(newGame('Quill', seed), seed);
      for (let d = 0; d < 3; d++) g.sim.catchUp(16 * 3600, { step: 600 });
      expect(Object.keys(g.s.works!.laid).length).toBeGreaterThan(1);
      const text = JSON.stringify(g.s);
      expect(JSON.stringify(new Game(migrate(JSON.parse(text)), seed).s)).toBe(text);
    }
  }, 60000);

  it('masons reach slate by themselves: three days in, the fence has blocks on most seeds', () => {
    const laid = [1, 2, 3].map((seed) => {
      const g = new Game(newGame('Slater', seed), seed);
      // the cap is two days unless it is asked for
      g.sim.catchUp(3 * 86400, { maxSeconds: 3 * 86400 });
      return laidOn(g.s, FENCE);
    });
    expect(laid.filter((n) => n > 0).length, `laid ${laid}`).toBeGreaterThanOrEqual(2);
  }, 120000);
});
