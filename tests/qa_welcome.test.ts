// QA of the reordered first goals (2026-12-23): saves that stand in the middle of the order players had before, solo and on
// the realm; every goal's arrow from the town's square with empty bags and no coin; two players' counts; a restart.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { currentGoal, findGoalTarget, findTarget } from '../src/game/goalmarker';
import { GOALS, REALM_CLOSED_GOALS, goalTally } from '../src/game/goals';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { markerSpots } from '../src/game/places';
import { markerSpec } from '../src/game/quests';
import { goalGoods } from '../src/game/townanswers/common';
import { migrate, newGame } from '../src/game/save';
import { BRYN, WICK, as, open } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-welcome-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** The guided path as v0.230.0 had it. */
const OLD_PATH = ['chop', 'slime', 'post', 'sell', 'plank', 'lore', 'fish', 'cook', 'lookout', 'cache', 'seeds', 'snare', 'herbs', 'brew', 'quaff', 'cairn', 'mine', 'smelt', 'rootgrubber', 'talisman', 'virtue', 'tan', 'satchel', 'firstcourse', 'pinion', 'gear'];
const SEED = 4242;
const byId = new Map(GOALS.map((x) => [x.id, x]));
const goal = (id: string) => byId.get(id)!;
const reward = (ids: readonly string[]) => ids.reduce((s, id) => s + goal(id).reward, 0);

/** A character who has done the first `n` goals of the old path and has nothing left of it: no goods, no coin. */
function stripped(g: Game, n: number) {
  g.p.goalsDone = OLD_PATH.slice(0, n);
  g.p.inv = g.p.inv.map(() => null);
  g.p.gold = 0;
  g.p.stats.gathered = n > 0 ? 60 : 0;
  g.p.stats.kills = n > 1 ? 9 : 0;
  g.p.stats.sales = n > 3 ? 1 : 0;
  g.p.xp.cooking = n > 7 ? 120 : 30;
  g.p.xp.alchemy = n > 13 ? 120 : 0;
  if (n > 14) g.p.stats.quaffs = 1;
}
/** What is left to ask, following the panel until it has nothing; a goal asked twice, or one never asked, shows here. */
function rest(done: readonly string[], realm: boolean) {
  const d = [...done];
  const asked: string[] = [];
  for (let k = 0; k < 200; k++) {
    const x = currentGoal(d, realm);
    if (!x) break;
    asked.push(x.id);
    d.push(x.id);
  }
  return asked;
}

describe('a save from the middle of the old order', () => {
  it('solo: loads at every step, pays each goal once, and is asked for the rest, all of it, once', () => {
    for (let n = 0; n <= OLD_PATH.length; n++) {
      const a = new Game(newGame('Orla', SEED), SEED);
      stripped(a, n);
      const g = new Game(migrate(JSON.parse(JSON.stringify(a.s))), SEED);
      const before = [...g.p.goalsDone];
      expect(before).toEqual(OLD_PATH.slice(0, n));
      g.checkGoals();
      const paid = g.p.goalsDone.slice(n);
      expect(g.p.gold, `gold at ${n}`).toBe(reward(paid));
      g.checkGoals();
      expect(g.p.gold, `paid twice at ${n}`).toBe(reward(paid));
      expect(new Set(g.p.goalsDone).size).toBe(g.p.goalsDone.length);
      const asked = rest(g.p.goalsDone, false);
      expect([...g.p.goalsDone, ...asked].sort(), `rest at ${n}`).toEqual(GOALS.map((x) => x.id).sort());
    }
  });

  it('every subset the old order could leave behind goes on, solo and on the realm', () => {
    // (goals of a side path end out of turn: any set in which each goal has what it requires)
    let x = 7;
    const rnd = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff), x / 0x7fffffff);
    for (const realm of [false, true])
      for (let k = 0; k < 300; k++) {
        const done: string[] = [];
        for (const g of GOALS) if ((!g.requires || done.includes(g.requires)) && !(realm && REALM_CLOSED_GOALS.has(g.id)) && rnd() < 0.7) done.push(g.id);
        const all = GOALS.filter((g) => !realm || !REALM_CLOSED_GOALS.has(g.id)).map((g) => g.id);
        expect([...done, ...rest(done, realm)].sort()).toEqual(all.sort());
      }
  });

  it('a veteran past the goals is asked nothing and paid nothing', () => {
    const g = new Game(newGame('Orla', SEED), SEED);
    g.p.goalsDone = GOALS.map((q) => q.id);
    const gold = g.p.gold;
    g.checkGoals();
    expect(g.p.gold).toBe(gold);
    expect(currentGoal(g.p.goalsDone, false)).toBeUndefined();
    expect(markerSpec(g)).toBeNull();
  });
});

describe('the arrow with empty bags and no coin', () => {
  it('solo: from the square, the first half hour points somewhere one can walk to', () => {
    const g = new Game(newGame('Orla', SEED), SEED);
    const walk = rest([], false).slice(0, 13);
    for (const id of walk) {
      stripped(g, 0);
      g.p.goalsDone = walk.slice(0, walk.indexOf(id));
      expect(currentGoal(g.p.goalsDone, false)!.id).toBe(id);
      const spec = markerSpec(g)!.spec;
      expect(spec, id).toBeTruthy();
      const t = findTarget(spec, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots: markerSpots(g.world) });
      expect(t, id).toBeTruthy();
      const [x, y] = g.world.walkable(Math.floor(t!.x), Math.floor(t!.y)) ? [Math.floor(t!.x), Math.floor(t!.y)] : g.world.approachTile(Math.floor(t!.x), Math.floor(t!.y), g.p.x, g.p.y)!;
      expect(g.world.findPath(g.p.x, g.p.y, x, y)?.length, `${id}: a way there`).toBeGreaterThan(0);
    }
  });

  it('the one tonic of the brew goal counts however it is drunk: E, Q or a click in the bags', () => {
    for (const how of ['quickDrink', 'quickEat', 'useConsumable'] as const) {
      const g = new Game(newGame('Orla', SEED), SEED);
      g.p.goalsDone = ['chop', 'slime', 'plank', 'post', 'sell', 'fish', 'cook', 'herbs', 'brew'];
      addMat(g.p.inv, 'pot_heal_1', 1);
      if (how === 'quickEat') removeMat(g.p.inv, 'food_minnow', 5); // (Q eats the food first: a draught is only its last resort)
      g.p.hp -= 30;
      how === 'useConsumable' ? g.useConsumable(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'pot_heal_1')) : g[how]();
      expect(countMat(g.p.inv, 'pot_heal_1'), how).toBe(0);
      expect(g.p.goalsDone, how).toContain('quaff');
      expect(g.p.stats.quaffs, how).toBe(1);
    }
  });

  it('the first fights point at a slime, never at a wolf that stands nearer', () => {
    const mon = (x: number, level: number, name: string) => ({ x, y: 0, dead: false, boss: false, level, name });
    const w = { px: 0, py: 0, nodes: [], stations: [], monsters: [mon(2, 7, 'Restless Grey Wolf'), mon(5, 4, 'Thornback Boar'), mon(30, 1, 'Moss Slime')] };
    for (const id of ['slime', 'quaff']) expect(findGoalTarget(id, w), id).toMatchObject({ kind: 'monster', label: 'Moss Slime' });
  });

  it('what the townsfolk keep back for the first goal is what it asks for', () => {
    const g = new Game(newGame('Orla', SEED), SEED);
    expect(goalGoods(g)).toEqual([['log_pine', goal('chop').of]]);
  });

  it('the tonic goal with the tonic gone leads to what makes another, not to a slime', () => {
    const g = new Game(newGame('Orla', SEED), SEED);
    stripped(g, 0);
    g.p.goalsDone = ['chop', 'slime', 'plank', 'post', 'sell', 'fish', 'cook', 'herbs', 'brew'];
    expect(currentGoal(g.p.goalsDone, false)!.id).toBe('quaff');
    expect(markerSpec(g)!.spec).toEqual({ node: 'herb_dawnpetal' });
    addMat(g.p.inv, 'herb_dawnpetal', 2);
    expect(markerSpec(g)!.spec).toEqual({ station: 'alembic' });
    addMat(g.p.inv, 'pot_heal_1', 1);
    expect(markerSpec(g)!.spec).toMatchObject({ monster: true });
  });
});

describe('on the realm', () => {
  it('two players count for themselves, and a restart in the middle keeps the place, the count and the pay', async () => {
    const dir = join(root, 'd1');
    let o = await open(dir, {});
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    const tally = (pid: string) =>
      as(o.host, pid, (g) => {
        const x = currentGoal(g.p.goalsDone, true)!;
        return [x.id, goalTally(g, x)];
      });
    as(o.host, WICK, (g) => (addMat(g.p.inv, 'log_pine', 4), g.checkGoals()));
    expect(tally(WICK)).toEqual(['chop', '4/6']);
    expect(tally(BRYN)).toEqual(['chop', '0/6']);
    // Wick at the old order's planks, one fish cooked; Bryn at its Lookout, everything of the way there used up
    as(o.host, WICK, (g) => ((g.p.goalsDone = OLD_PATH.slice(0, 4)), (g.p.stats.kills = 3), (g.p.stats.sales = 1), g.checkGoals()));
    as(o.host, BRYN, (g) => stripped(g, 8));
    as(o.host, BRYN, (g) => g.checkGoals());
    expect(tally(WICK)).toEqual(['plank', '0/3']);
    expect(tally(BRYN)).toEqual(['herbs', '0/5']);
    const was = [WICK, BRYN].map((pid) => as(o.host, pid, (g) => [g.p.gold, g.p.goalsDone]));
    await o.close();
    o = await open(dir, {});
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    for (let i = 0; i < 60; i++) o.host.tick();
    expect([WICK, BRYN].map((pid) => as(o.host, pid, (g) => [g.p.gold, g.p.goalsDone]))).toEqual(was);
    expect(tally(WICK)).toEqual(['plank', '0/3']);
    expect(tally(BRYN)).toEqual(['herbs', '0/5']);
    as(o.host, BRYN, (g) => (addMat(g.p.inv, 'herb_dawnpetal', 5), g.checkGoals()));
    expect(tally(BRYN)[0]).toBe('brew');
    expect(tally(WICK)).toEqual(['plank', '0/3']);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it('the Lookout and the sack lie where their words say, seen from the well', async () => {
    const o = await open(join(root, 'd2'), {});
    await o.host.join(WICK, 'Wick');
    const [x, y] = as(o.host, WICK, (g) => [g.p.x, g.p.y]);
    const at = (kind: string) => markerSpots(o.host.world).find((p) => p.kind === kind)!;
    // south-east; north-east
    expect([at('gw_lookout').x > x, at('gw_lookout').y > y]).toEqual([true, true]);
    expect([at('gw_cache').x > x, at('gw_cache').y < y]).toEqual([true, true]);
    await o.close();
  }, 60_000);
});
