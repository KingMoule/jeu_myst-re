import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { GOALS } from '../src/game/goals';
import { GOAL_TARGETS, avoidRects, canReach, covered, currentGoal, edgePoint, findGoalTarget, findTarget, markerQuiet, type MarkerWorld } from '../src/game/goalmarker';
import { markerSpots } from '../src/game/places';
import { NODE_DEF } from '../src/data/items';
import type { GoalTarget } from '../src/game/goalmarker';
import type { PlayerAction } from '../src/game/game';
import type { GatherNode } from '../src/game/world';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';

const world = (over: Partial<MarkerWorld> = {}): MarkerWorld => ({
  px: 0,
  py: 0,
  nodes: [],
  stations: [{ id: 'market', name: 'Trading Post', x: 10, y: 4 }],
  monsters: [],
  ...over,
});

describe('goal marker', () => {
  it('only maps real goals, nodes and stations', () => {
    const ids = GOALS.map((g) => g.id);
    for (const [gid, spec] of Object.entries(GOAL_TARGETS)) {
      expect(ids).toContain(gid);
      if ('node' in spec) expect(NODE_DEF[spec.node]).toBeTruthy();
    }
  });

  it('follows the goal chain', () => {
    expect(currentGoal([])?.id).toBe('chop');
    expect(currentGoal(['chop'])?.id).toBe('slime');
    expect(currentGoal(GOALS.map((g) => g.id))).toBeUndefined();
  });

  it('has no target for goals without one', () => {
    expect(findGoalTarget(undefined, world())).toBeNull();
    expect(findGoalTarget('c10', world())).toBeNull();
    expect(findGoalTarget('quaff', world())).toBeNull();
  });

  it('points at the station interaction tile', () => {
    const t = findGoalTarget('post', world())!;
    expect(t).toMatchObject({ kind: 'station', label: 'Trading Post', x: 10.5, y: 4.5 });
  });

  it('picks the nearest matching node, preferring ready ones', () => {
    const nodes = [
      { x: 2, y: 0, charges: 0, def: { id: 'tree_pine' } }, // nearest but depleted
      { x: 1, y: 1, charges: 3, def: { id: 'tree_oak' } }, // wrong kind
      { x: 5, y: 0, charges: 4, def: { id: 'tree_pine' } },
      { x: 9, y: 0, charges: 4, def: { id: 'tree_pine' } },
    ];
    const t = findGoalTarget('chop', world({ nodes }), (id) => NODE_DEF[id].name)!;
    expect(t).toMatchObject({ kind: 'node', x: 5.5, label: 'Pine Tree' });
    // only depleted ones: still point at the nearest
    expect(findGoalTarget('chop', world({ nodes: [nodes[0]] }))!.x).toBe(2.5);
    expect(findGoalTarget('fish', world({ nodes }))).toBeNull();
  });

  it('leads on to the next live node when the one here is empty, a good walk away', () => {
    const rock = (x: number, charges: number) => ({ x, y: 0, charges, def: { id: 'rock_copper' } });
    const at = (...nodes: ReturnType<typeof rock>[]) => findTarget({ node: 'rock_copper' }, world({ nodes }))?.x;
    expect(at(rock(1, 0), rock(30, 3))).toBe(30.5);
    expect(at(rock(1, 0), rock(90, 3))).toBe(1.5); // across the land: quicker to wait
    expect(at(rock(1, 0), rock(4, 0))).toBe(1.5);
  });

  it('stays until the thing is done, however near they stand', () => {
    const node = (id: string, charges: number) => ({ x: 0, y: 0, charges, def: { id } }) as unknown as GatherNode;
    const t = (kind: GoalTarget['kind'], ref: string) => ({ kind, ref, x: 0.5, y: 0.5 });
    const quiet = (tgt: ReturnType<typeof t>, a: unknown, d = 1) => markerQuiet(tgt, a as PlayerAction | null, 0.5 + d, 0.5);
    // places: beside them with nothing begun it stays; while they are opened it rests, but not on the way there
    for (const ref of ['gw_lookout', 'gw_cairn', 'gw_cache']) {
      expect([quiet(t('spot', ref), null), quiet(t('spot', ref), { type: 'place' }), quiet(t('spot', ref), { type: 'place' }, 9)], ref).toEqual([false, true, false]);
    }
    // nodes: the work itself, never the wait at an emptied one nor work on another kind
    const vein = t('node', 'rock_copper');
    expect(quiet(vein, null, 0.5)).toBe(false);
    expect(quiet(vein, { type: 'gather', node: node('rock_copper', 2), timer: 0 })).toBe(true);
    expect(quiet(vein, { type: 'gather', node: node('rock_copper', 0), timer: 0 })).toBe(false);
    expect(quiet(vein, { type: 'gather', node: node('tree_pine', 2), timer: 0 })).toBe(false);
    expect([quiet(t('spot', 'clay'), null), quiet(t('spot', 'clay'), { type: 'dig' })]).toEqual([false, true]);
    expect([quiet(t('monster', 'x'), null), quiet(t('monster', 'x'), { type: 'attack' })]).toEqual([false, true]);
    // a service: its door is the end of the way
    expect([quiet(t('station', 'forge'), null, 2), quiet(t('station', 'forge'), null, 3)]).toEqual([true, false]);
  });

  for (const where of ['solo', 'realm'] as const)
    it(`a copper vein worked out by a real player hands the marker to a live one (${where})`, () => {
      const cfg = harnessRealm();
      const g = where === 'solo' ? new Game(newGame('Miner', 4242), 4242) : new Game(harnessState('Miner', 4242), 7, cfg, buildHarnessWorld(cfg));
      for (let i = 0; i < 40; i++) g.update(0.1);
      const look = () => findTarget({ node: 'rock_copper' }, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: [], reach: (x, y) => canReach(g.world, x, y) })!;
      const vein = (x: number, y: number) => g.world.nodes.find((n) => n.x === Math.floor(x) && n.y === Math.floor(y))!;
      const first = look();
      const [ax, ay] = g.world.approachTile(Math.floor(first.x), Math.floor(first.y), g.p.x, g.p.y)!;
      (g.p.x = ax + 0.5), (g.p.y = ay + 0.5);
      for (let i = 0; i < 5; i++) g.update(0.1);
      const here = look();
      const n = vein(here.x, here.y);
      g.startGather(n);
      expect(markerQuiet(here, g.action, g.p.x, g.p.y)).toBe(true);
      n.charges = 0;
      expect(markerQuiet(here, g.action, g.p.x, g.p.y)).toBe(false);
      const next = look();
      expect(vein(next.x, next.y)).not.toBe(n);
      expect(vein(next.x, next.y).charges).toBeGreaterThan(0);
    });

  it('skips a node nobody can walk up to, and says nothing when no other is left', () => {
    const pine = (x: number) => ({ x, y: 0, charges: 4, def: { id: 'tree_pine' } });
    const nodes = [pine(9), pine(2), pine(5), pine(20)];
    const at = (shut: number[]) => findGoalTarget('chop', world({ nodes, reach: (x) => !shut.includes(x) }))?.x;
    expect([at([]), at([2]), at([2, 5]), at([2, 5, 9, 20])]).toEqual([2.5, 5.5, 9.5, undefined]);
    // a closed land's node is out of reach even where its border has a tile to stand on
    const ground = (haze: boolean, open: boolean) => ({ hazeAt: () => haze, approachTile: (): [number, number] | null => (open ? [0, 1] : null) });
    expect([canReach(ground(false, true), 0, 0), canReach(ground(true, true), 0, 0), canReach(ground(false, false), 0, 0)]).toEqual([true, false, false]);
  });

  it('picks an ordinary living monster', () => {
    const mon = (x: number, o: object = {}) => ({ x, y: 0, dead: false, boss: false, level: 1, name: 'Slime', ...o });
    const monsters = [mon(1, { dead: true }), mon(2, { boss: true }), mon(3, { elite: {} }), mon(6, { name: 'Moss Slime' }), mon(4, { level: 20, name: 'Ogre' })];
    expect(findGoalTarget('slime', world({ monsters }))!.label).toBe('Moss Slime');
  });

  it('finds targets in the real generated world for every mapped goal', () => {
    const g = new Game(newGame('Marker', 4242), 4242);
    for (const gid of Object.keys(GOAL_TARGETS)) {
      const t = findGoalTarget(gid, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots: markerSpots(g.world) });
      if (gid === 'slime' && !g.monsters.length) continue;
      expect(t, gid).not.toBeNull();
      expect(Number.isFinite(t!.dist)).toBe(true);
    }
  });

  it('places edge arrows inside the padded screen rectangle', () => {
    expect(edgePoint(100, 100, 1, 0, 200, 200, 10)).toEqual([190, 100]);
    expect(edgePoint(100, 100, 0, -1, 200, 200, 10)).toEqual([100, 10]);
    const [x, y] = edgePoint(100, 100, 1, 1, 400, 200, 10)!;
    expect(y).toBeCloseTo(190);
    expect(x).toBeCloseTo(190);
    expect(edgePoint(100, 100, 0, 0, 200, 200, 10)).toBeNull();
  });

  it('slides the edge arrow out from under HUD panels', () => {
    const hud = [{ x: 0, y: 0, w: 100, h: 50 }];
    expect(avoidRects(200, 200, 300, 10, hud, 10)).toEqual([300, 10]); // clear: unchanged
    const [x, y] = avoidRects(200, 200, 50, 10, hud, 10);
    expect(y).toBeGreaterThanOrEqual(60 - 4);
    expect(x).toBeGreaterThan(50);
  });

  it('knows a door under a HUD panel, whose arrow then stops beside the panel on the way there', () => {
    const map = [{ x: 1075, y: 10, w: 195, h: 245 }];
    expect(covered(1120, 220, map, 6)).toBe(true);
    expect(covered(1072, 220, map, 6)).toBe(true); // its edge
    expect(covered(1000, 220, map, 6)).toBe(false);
    const [x, y] = avoidRects(640, 340, 1120, 220, map, 18);
    expect(x).toBeGreaterThan(1040);
    expect(x).toBeLessThanOrEqual(1075 - 18);
    expect((340 - y) / (x - 640)).toBeCloseTo(120 / 480, 5); // on the line to the door
  });

  it('shows XP drops as small, rate-limited floaters', () => {
    const g = new Game(newGame('Drops', 4242), 4242);
    for (let i = 0; i < 5; i++) g.addXp('logging', 4);
    g.addXp('mining', 2);
    g.update(0.016);
    const drops = () => g.floaters.filter((f) => f.small);
    expect(drops().map((f) => f.text)).toEqual(['+20 Logging xp', '+2 Mining xp']);
    g.addXp('logging', 4);
    g.update(0.1);
    expect(drops().length).toBe(2); // waits for the cooldown
    for (let i = 0; i < 10; i++) g.update(0.1);
    expect(drops().some((f) => f.text === '+4 Logging xp')).toBe(true);
  });
});
