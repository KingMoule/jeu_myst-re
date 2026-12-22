// The towns of the server's map: every service a hub's plan names stands there and can be walked to, no block of a hub
// is left bare, both sides build the same towns, and the goals panel never asks for what the realm cannot give yet.
import { describe, expect, it } from 'vitest';
import { REALM2_HUBS } from '../src/data/realm2';
import { Game } from '../src/game/game';
import { GOAL_ORDER, REALM_CLOSED_GOALS } from '../src/game/goals';
import { GOAL_TARGETS, currentGoal, findTarget } from '../src/game/goalmarker';
import { OPS, opAt } from '../src/game/ops';
import { markerSpots } from '../src/game/places';
import { plant } from '../src/game/farming';
import { addMat } from '../src/game/inventory';
import { RealmGameWorld, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { accept, offer, questStatus } from '../src/game/quests';
import { RITES } from '../src/data/questrites';
import { QUEST, REALM_CLOSED_QUESTS } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { T } from '../src/game/world';

const w = buildHarnessWorld(harnessRealm());
/** The world's furniture round a hub (its chunks awake). */
const wake = (world: RealmGameWorld, id: string) => {
  const h = world.big.plan.hub(id)!;
  world.follow(h.x, h.y, Infinity);
  return h;
};
/** Not built yet: no landing stage, croft or hot spring on the realm. */
const NO_STATION = new Set(['ferry', 'jetty', 'croft', 'well', 'watchfire']);
const near = (h: { x: number; y: number }, s: { x: number; y: number }) => Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) < 40;

describe('the realm towns', () => {
  it('the capital has every service of the first hours, each a walk from the square; its field takes a seed', () => {
    const h = wake(w, 'brindlehollow');
    const ids = w.stations.filter((s) => near(h, s)).map((s) => s.id).sort();
    expect(ids).toEqual(['alembic', 'board', 'contracts', 'field', 'forge', 'guildhall', 'hearth', 'lodge', 'market', 'runestone', 'tannery', 'vault', 'vendor', 'workbench', 'yard']);
    for (const s of [...w.stations, ...w.houses].filter((q) => near(h, q))) {
      expect(w.walkable(s.x, s.y), `${s.id} doorstep`).toBe(true);
      expect(w.findPath(h.x, h.y, s.x, s.y), `${s.id} at ${s.x},${s.y}`).not.toBeNull();
      expect(w.walkable(s.bx, s.by), `${s.id} footprint`).toBe(s.id === 'field');
    }
    // the goals say where: the Post north-west, the Forge north-east, the Hearth south-west, the Workbench east
    const at = (id: string) => w.station(id as never);
    expect([at('market').x < h.x, at('market').y < h.y, at('forge').x > h.x, at('forge').y < h.y]).toEqual([true, true, true, true]);
    expect([at('hearth').x < h.x, at('hearth').y > h.y, at('workbench').x > h.x]).toEqual([true, true, true]);
  });

  it('every hub: its board, its trade and its crafts are stations; every block of houses is a station or a house', () => {
    for (const def of REALM2_HUBS) {
      const h = wake(w, def.id);
      const got = w.stations.filter((s) => near(h, s));
      const want = h.stations.filter((s) => !NO_STATION.has(s) && !(s === 'field' && def.kind !== 'capital'));
      expect(got.length, `${def.id}: ${got.map((s) => s.id)}`).toBe(want.length);
      expect(got.map((s) => s.id), def.id).toEqual(expect.arrayContaining(['contracts', 'market']));
      if (def.start) expect(got.map((s) => s.id), def.id).toContain('vendor');
      if (h.woven) for (const s of got) expect(w.findPath(h.x, h.y, s.x, s.y), `${def.id} ${s.id}`).not.toBeNull();
      // no bare block inside the wall
      const R = def.kind === 'capital' ? 28 : def.kind === 'outpost' ? 6 : 9;
      const all = [...got, ...w.houses];
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          if (dx * dx + dy * dy > R * R || w.tile(h.x + dx, h.y + dy) !== T.WALL) continue;
          const [x, y] = [h.x + dx, h.y + dy];
          expect(all.some((s) => x >= s.bx && x < s.bx + s.w && y >= s.by && y < s.by + s.h), `${def.id}: a bare block at ${dx},${dy}`).toBe(true);
        }
    }
    // whatever hub was met first, "the" Trading Post is the capital's
    expect(near(w.big.plan.hub('brindlehollow')!, w.station('market'))).toBe(true);
  }, 120_000);

  it('two worlds of one seed build the same towns, whichever hub they meet first', () => {
    const list = (order: string[]) => {
      const x = buildHarnessWorld(harnessRealm());
      for (const id of order) wake(x, id);
      return JSON.stringify([...x.stations, ...x.houses].map((s) => [s.id, s.name, s.x, s.y, s.bx, s.by, s.w, s.h].join()).sort());
    };
    expect(list(['sallowmere', 'brindlehollow'])).toBe(list(['brindlehollow', 'sallowmere']));
  }, 60_000);

  it('the vendor, board, runestone and field answer from their doorsteps, and the board has notices', () => {
    const g = new Game(harnessState('Tester', 7), 7, harnessRealm());
    const stand = (id: string) => {
      const s = g.world.station(id as never);
      [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
    };
    for (const [id, op] of [['vendor', 'sellToVendor'], ['contracts', 'playerHandIn'], ['runestone', 'playerDisenchant'], ['vault', 'stashDeposit'], ['market', 'marketBuy']] as const) {
      stand('hearth');
      expect(opAt(OPS[op] as never, g), `${op} away`).toBe(false);
      stand(id);
      expect(opAt(OPS[op] as never, g), op).toBe(true);
    }
    for (let k = 0; k < 200; k++) g.update(1 / 20);
    expect(g.s.contracts.open.length).toBeGreaterThanOrEqual(3);
    stand('field');
    addMat(g.p.inv, 'seed_hearthroot', 1);
    expect(plant(g, 0, 'seed_hearthroot')).toBe(true);
    expect(g.world.plotTile(0)).toEqual([g.world.station('field').bx, g.world.station('field').by]);
  }, 60_000);

  it('the goals panel on the realm: no closed goal, each with its target in the world, to the end of the path', () => {
    wake(w, 'brindlehollow');
    const g = new Game(harnessState('Tester', 7), 7, harnessRealm());
    const done = (g.p.goalsDone = [] as string[]);
    const seen: string[] = [];
    for (let k = 0; k < GOAL_ORDER.length + 1; k++) {
      const x = currentGoal(g.p.goalsDone, g.chunked);
      if (!x) break;
      expect(REALM_CLOSED_GOALS.has(x.id), x.id).toBe(false);
      const spec = GOAL_TARGETS[x.id];
      if (spec && ('station' in spec || 'spot' in spec))
        expect(findTarget(spec, { px: 528, py: 1000, nodes: [], monsters: [], stations: w.stations, spots: markerSpots(w) }), x.id).not.toBeNull();
      seen.push(x.id);
      done.push(x.id);
    }
    expect(currentGoal(done, true)).toBeUndefined();
    expect(new Set([...seen, ...REALM_CLOSED_GOALS]).size).toBe(GOAL_ORDER.length);
    // what followed a closed goal still opens; solo keeps its path
    expect(seen.slice(-2).sort()).toEqual(['rich', 'total100']);
    expect(currentGoal(GOAL_ORDER.slice(0, GOAL_ORDER.findIndex((x) => x.id === 'snare')).map((x) => x.id), false)?.id).toBe('snare');
  });

  it('the Questbook on the realm offers no quest it cannot finish, and the board opens without the first page; solo as before', () => {
    const at = (g: Game) => {
      g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
      g.p.xp.combat = xpForLevel(60);
      return g;
    };
    const g = at(new Game(harnessState('Tester', 7), 7, harnessRealm()));
    for (const id of REALM_CLOSED_QUESTS) {
      expect(QUEST[id], id).toBeTruthy();
      expect([questStatus(g, id), accept(g, id)], id).toEqual(['locked', 'That quest is not on offer.']);
    }
    const ids = offer(g).map((d) => d.id);
    expect(ids).toContain('rq_week');
    expect(ids.some((id) => RITES.some((r) => r.id === id))).toBe(true);
    // every quest whose goal is closed on the realm is closed too
    for (const q of Object.values(QUEST)) if (q.needs?.goals?.some((x) => REALM_CLOSED_GOALS.has(x))) expect(REALM_CLOSED_QUESTS.has(q.id), q.id).toBe(true);
    const solo = at(new Game(harnessState('Tester', 7), 7));
    const there = offer(solo).map((d) => d.id);
    expect(there).toContain('q_bread_bristles');
    expect(there).not.toContain('rq_week');
  }, 60_000);
});
