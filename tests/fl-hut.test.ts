// The Toll-Keeper's Hut (docs/design/first-lands.md §2, ticket N): what the board takes, counts and gives, and that it stands
// where a new player can walk to it. The quest that goes through it is played in tests/questhut.test.ts.
import { describe, expect, it } from 'vitest';
import { sitesFor } from '../server/viewer';
import { FIRST_LAND, HUT } from '../src/data/firstlands';
import { landAct, landCard, landPlate } from '../src/game/firstlands';
import { hutBoard, hutKill, hutMark } from '../src/game/firstlands/hut';
import type { Game, Monster } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { ensurePlaces } from '../src/game/places';
import { BigWorld } from '../src/game/realm/bigworld';
import { recSites } from '../src/game/realm/chunkstore';
import { firstLandChunk } from '../src/game/realm/firstlands';
import { realm2Plan } from '../src/game/realm/plan';
import { townOf } from '../src/game/realm/town';
import { untilNextDay } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { peopled } from './r2live-kit';

const T0 = 1_800_000_000_000;
function player() {
  const g = peopled(0);
  g.wallClock = () => T0;
  g.p.gold = 10;
  const stand = () => {
    const at = g.world.placeSpot!('fl_hut', true)!;
    [g.p.x, g.p.y] = [at.x + 0.5, at.y + 1.5];
    g.world.follow?.(g.p.x, g.p.y, 99);
  };
  stand();
  return { g, stand };
}
const beast = (id: string) => ({ def: { id } }) as Monster;
const down = (g: Game, n: number, id = 'wolf') => {
  for (let i = 0; i < n; i++) hutKill(g, beast(id));
};
const why = (g: Game, act: string) => landCard(g, 'fl_hut')!.acts.find((a) => a.act === act)?.why;

describe('the board', () => {
  it('a gold goes under OUT, five of what hunts there go under BACK, and it pays once a day', () => {
    const { g } = player();
    expect(landPlate(g, 'fl_hut')!.line).toContain(`${HUT.chalked.out} went OUT, ${HUT.chalked.back} came BACK.`);
    expect(why(g, 'back')).toMatch(/not under OUT/);
    g.p.gold = 0.5;
    expect(landAct(g, 'fl_hut', 'out')).toMatch(/toll is 1 gold/);
    expect([hutMark(g).at, g.p.gold]).toEqual(['none', 0.5]);
    g.p.gold = 10;
    expect([landAct(g, 'fl_hut', 'out'), g.p.gold, hutMark(g)]).toEqual([true, 9, { at: 'out', kills: 0 }]);
    // (one mark is one gold)
    expect([landAct(g, 'fl_hut', 'out'), g.p.gold]).toEqual([expect.stringMatching(/already/), 9]);

    down(g, 3, 'slime');
    down(g, 2);
    down(g, 2, 'bandit');
    expect(why(g, 'back')).toMatch(/^4 of 5 down/);
    expect(landAct(g, 'fl_hut', 'back')).not.toBe(true);
    down(g, 9, 'snagroot');
    expect(hutMark(g)).toEqual({ at: 'out', kills: 5 });
    const had = countMat(g.p.inv, HUT.gives.id);
    expect([landAct(g, 'fl_hut', 'back'), countMat(g.p.inv, HUT.gives.id) - had, hutMark(g).at]).toEqual([true, HUT.gives.qty, 'none']);
    expect(hutBoard(g)).toEqual({ out: HUT.chalked.out + 1, back: HUT.chalked.back + 1 });

    // the same day it asks for no more gold; the next, all over again
    expect(why(g, 'out')).toMatch(/tomorrow/);
    down(g, 5);
    expect(hutMark(g).at).toBe('none');
    g.s.time += untilNextDay(g.now) + 1;
    expect(why(g, 'out')).toBeUndefined();
  });

  it('death strikes the mark through, wherever it comes, and another gold puts up a new one', () => {
    const { g, stand } = player();
    g.playerDie('a wolf');
    expect(hutMark(g).at).toBe('none');
    stand();
    landAct(g, 'fl_hut', 'out');
    down(g, 5);
    g.playerDie('a wolf');
    stand();
    expect(hutMark(g).at).toBe('struck');
    down(g, 5);
    g.playerDie('a wolf');
    stand();
    expect([hutMark(g).at, why(g, 'back')]).toEqual(['struck', expect.stringMatching(/line through/)]);
    g.p.gold = 5;
    expect([landAct(g, 'fl_hut', 'out'), hutMark(g), g.p.gold]).toEqual([true, { at: 'out', kills: 0 }, 4]);
    expect(hutBoard(g).out).toBe(HUT.chalked.out + 2);
  });

  it('two players have two marks and one board, and the page is told of it', () => {
    const { g } = player();
    const b = g.addActor('bryn', 'p:Bryn', newGame('Bryn', 7).player);
    landAct(g, 'fl_hut', 'out');
    down(g, 5);
    g.withActor(b, () => {
      expect(hutMark(g).at).toBe('none');
      down(g, 2);
      expect(hutMark(g).at).toBe('none');
      expect(hutBoard(g).out).toBe(HUT.chalked.out + 1);
      expect(sitesFor(g)).toMatchObject({ places: { toll: { out: 1, back: 0 } } });
    });
    expect(hutMark(g)).toEqual({ at: 'out', kills: 5 });
  });

  it('a damaged count is mended, and an old save has none', () => {
    const { g } = player();
    for (const [bad, want] of [[undefined, undefined], ['x', undefined], [{ out: -3, back: 'n' }, 'ok'], [{ out: 4, back: 2 }, 'ok']] as const) {
      (ensurePlaces(g.s) as { toll?: unknown }).toll = bad;
      const { toll } = ensurePlaces(g.s);
      if (!want) expect(toll).toBeUndefined();
      for (const n of Object.values(hutBoard(g))) expect(Number.isFinite(n) && n >= 0).toBe(true);
    }
    expect(hutBoard(g)).toEqual({ out: HUT.chalked.out + 4, back: HUT.chalked.back + 2 });
  });

  it('lights no window outside of the quest', () => {
    const { g } = player();
    expect(landCard(g, 'fl_hut')!.acts.map((a) => a.act)).toEqual(['out', 'back']);
    expect(landAct(g, 'fl_hut', 'taper')).not.toBe(true);
  });
});

describe('where it stands', () => {
  it.each([1122, 2, 42])('seed %i: on open ground, a walk from the gate', (seed) => {
    const plan = realm2Plan(seed);
    const big = new BigWorld(plan);
    const hub = plan.hub('brindlehollow')!;
    const [cx, cy] = firstLandChunk(plan, 'fl_hut')!;
    const s = recSites(big.store.rec(cy * 32 + cx)).find((x) => x.id === 'fl_hut')!;
    expect(s, 'stands').toBeTruthy();
    const [ax, ay] = townOf('brindlehollow')!.plan.arrive;
    const path = big.findPath(hub.x + ax, hub.y + ay, s.x, s.y + 1, 400_000);
    expect(path?.length, 'steps from the gate').toBeGreaterThan(60);
    expect(path!.length).toBeLessThan(260);
    if (seed !== 1122) return;
    // the levels it says aloud are those of the live realm's ground, and what it counts does live there
    const near = big.spawnersIn(s.x - 45, s.y - 45, s.x + 45, s.y + 45).filter((q) => Math.hypot(q.x - s.x, q.y - s.y) <= 45 && HUT.hunters.includes(q.def.id));
    expect(new Set(near.map((q) => q.def.id))).toEqual(new Set(HUT.hunters));
    const lv = near.map((q) => q.level);
    expect([Math.min(...lv), Math.max(...lv)]).toEqual([...HUT.levels]);
    expect(FIRST_LAND.fl_hut.hint).toContain(`Lv ${HUT.levels.join('-')} `);
  }, 60_000);
});
