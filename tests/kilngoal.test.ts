import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { GOALS, GOAL_ORDER, goalText } from '../src/game/goals';
import { GOAL_TARGETS, currentGoal, findGoalTarget, findTarget, type MarkerWorld } from '../src/game/goalmarker';
import { withClay } from '../src/game/kiln';
import { newGame } from '../src/game/save';

const fire = () => GOALS.find((x) => x.id === 'fire')!;
const upToSmelt = () => {
  const ids = GOAL_ORDER.map((x) => x.id);
  return ids.slice(0, ids.indexOf('smelt') + 1);
};
const world = (over: Partial<MarkerWorld> = {}): MarkerWorld => ({ px: 0, py: 0, nodes: [], stations: [], monsters: [], ...over });

describe('By the Colour of It', () => {
  it('comes after the first forged blade and its lesson on the path, before the woods', () => {
    expect(GOAL_ORDER[GOAL_ORDER.findIndex((x) => x.id === 'fire') + 1].id).toBe('lookout');
    expect(fire()).toMatchObject({ title: 'By the Colour of It', reward: 30, requires: 'brew', after: 'steel' });
    expect(currentGoal([...upToSmelt(), 'steel'])?.id).toBe('fire');
  });

  it('says where the Kiln is, solo and on the realm', () => {
    const start = 'Chop 8 Pine Logs, dig 8 Red Clay where the bank is cut open by the water, and fire a flask at the Kiln ';
    expect(goalText(fire(), false).hint).toBe(`${start}in the Mason's Yard.`);
    expect(goalText(fire(), true).hint).toBe(`${start}on Axle Street.`);
  });

  it('is done once a first batch is drawn, and pays 30 gold', () => {
    const g = new Game(newGame('Potter'));
    g.p.goalsDone = upToSmelt();
    expect(fire().check(g)).toBe(false);
    g.p.kiln = { w: '', at: 0, h: 0, n: 1 };
    expect(fire().check(g)).toBe(true);
    const gold = g.p.gold;
    g.checkGoals();
    expect(g.p.goalsDone).toContain('fire');
    expect(g.p.gold).toBe(gold + 30);
  });

  it('points at the nearest red cut', () => {
    const g = new Game(newGame('Potter'));
    const spec = GOAL_TARGETS.fire;
    const t = findGoalTarget('fire', world({ px: g.p.x, py: g.p.y, stations: g.world.stations, spots: withClay(g, spec, []) }))!;
    expect(t).toMatchObject({ kind: 'spot', ref: 'clay', label: 'Red Clay' });
  });

  it('points at the Kiln when no cut is offered: its own, else the Yard', () => {
    const yard = { id: 'yard', name: "Mason's Yard", x: 3, y: 4 };
    const kiln = { id: 'kiln', name: 'Kiln', x: 8, y: 9 };
    expect(findGoalTarget('fire', world({ stations: [yard, kiln] }))).toMatchObject({ kind: 'station', ref: 'kiln', x: 8.5, y: 9.5 });
    expect(findGoalTarget('fire', world({ stations: [yard] }))).toMatchObject({ kind: 'station', ref: 'yard', label: "Mason's Yard" });
    expect(findTarget({ station: 'kiln' }, world({ stationAt: (id) => (id === 'kiln' ? kiln : null) }))).toMatchObject({ ref: 'kiln' });
    expect(findTarget({ spot: 'stair' }, world({ stations: [yard, kiln] }))).toBeNull();
  });
});
