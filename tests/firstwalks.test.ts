// The first walks (docs/design/first-lands.md §2d): what hunts keeps off the feet and the ways the first goals name, on
// the solo Greenwood and on the shared realm's ground; nothing is lost on the way; the goal that teaches a first blade.
import { describe, expect, it } from 'vitest';
import { REALM_WALKS, SOLO_WALKS, WALK_ROOM } from '../src/data/firstwalks';
import { delveEntrance } from '../src/game/dungeon';
import { onWalk } from '../src/game/firstwalks';
import { Game } from '../src/game/game';
import { GOAL_TARGETS, currentGoal } from '../src/game/goalmarker';
import { GOALS } from '../src/game/goals';
import { ragNear } from '../src/game/rags';
import { BigWorld } from '../src/game/realm/bigworld';
import { realm2Chunk } from '../src/game/realm/chunk';
import { calmGround } from '../src/game/realm/firstwalks';
import { realm2Plan } from '../src/game/realm/plan';
import { campSites } from '../src/game/roadcamps';
import { migrate, newGame } from '../src/game/save';
import { TOWN_X, TOWN_Y, World } from '../src/game/world';
import { peopled } from './r2live-kit';

/** How many, and a hash (FNV-1a) of which. */
const sig = (l: string[]) => {
  let h = 0x811c9dc5;
  for (const c of l.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `${l.length}:${h.toString(16)}`;
};
interface Den {
  x: number;
  y: number;
}
/** The camps and hunters still too near a walk. */
const close = (walks: typeof REALM_WALKS, hx: number, hy: number, camps: Den[], haunts: (Den & { def: { aggro: number; regional?: unknown; id: string } })[]) => [
  ...camps.filter((c) => onWalk(walks, c.x - hx, c.y - hy, walks.camp)).map((c) => `camp ${c.x - hx},${c.y - hy}`),
  ...haunts.filter((s) => s.def.aggro > 0 && !s.def.regional && onWalk(walks, s.x - hx, s.y - hy, walks.hunter)).map((s) => `${s.def.id} ${s.x - hx},${s.y - hy}`),
];

describe('the solo Greenwood', () => {
  // (as v0.231.0 had them: number, kind and size of every haunt; number, land and level of every camp; the road's campsites; the Stair's mouth)
  const BEFORE: [seed: number, haunts: string, camps: string, road: string, stair: string][] = [
    [1337, '261:a26a4ff3', '12:c0173393', '21:f208953b', '117,104'],
    [7, '259:8fbd7a0', '12:8a9ea4dc', '18:c9e72e14', '118,104'],
    [42, '261:b0c75860', '12:e0eae520', '19:b3516e80', '116,103'],
    [99, '261:6621135b', '12:60752038', '13:16ba88bd', '116,108'],
  ];
  for (const [seed, haunts, camps, road, stair] of BEFORE)
    it(`seed ${seed}: every haunt and camp is still there under its number, and the road's campsites have not moved`, () => {
      const w = new World(seed);
      expect(sig(w.spawners.map((s) => `${s.idx} ${s.def.id} ${s.max}`))).toBe(haunts);
      expect(sig(w.camps.map((c) => `${c.i} ${c.zone} ${c.level}`))).toBe(camps);
      expect(sig(campSites(w).map((c) => `${c.x},${c.y}`))).toBe(road);
      expect(delveEntrance(w).join()).toBe(stair);
      for (const s of w.spawners) expect(w.walkable(s.x, s.y) && w.zoneAt(s.x, s.y) === s.def.zone, `${s.def.id} ${s.x},${s.y}`).toBe(true);
    });

  it('the three feet are where the walks say, and nothing that hunts lives by them', () => {
    const w = new World(1337);
    for (const f of SOLO_WALKS.feet) expect(w.places.find((p) => p.id === f.id), f.id).toMatchObject({ x: TOWN_X + f.at[0], y: TOWN_Y + f.at[1] });
    expect(close(SOLO_WALKS, TOWN_X, TOWN_Y, w.camps, w.spawners)).toEqual([]);
    for (const s of w.spawners) if (s.def.aggro === 0 && onWalk(SOLO_WALKS, s.x - TOWN_X, s.y - TOWN_Y, { foot: WALK_ROOM.young, way: 0 })) expect(s.level, `${s.def.id} ${s.x},${s.y}`).toBeLessThanOrEqual(SOLO_WALKS.young);
  });

  it('red rags stand on open ground and say what lives past them', () => {
    const g = new Game(newGame('Orla', 7), 7);
    const rags = g.world.decor.filter((d) => d.kind === 'rag');
    expect(rags.length).toBeGreaterThanOrEqual(3);
    const said: string[] = [];
    for (const r of rags) {
      expect(g.world.walkable(r.x, r.y)).toBe(true);
      g.p.x = r.x + 0.5;
      g.p.y = r.y + 1.5;
      expect(ragNear(g)!.line).toMatch(/^Past here: .+, Lv \d+(-\d+)?$/);
      said.push(ragNear(g)!.line);
    }
    expect(said.some((l) => l.includes('Grey Wolves'))).toBe(true); // (never "Grey Wolfs")
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 2.5;
    expect(ragNear(g)).toBeNull();
  });

  it('no named beast rises at a foot, whatever the luck', () => {
    const g = new Game(newGame('Orla', 7), 7);
    const near = g.world.spawners.filter((s) => g.world.calmAt!(s.x, s.y));
    expect(near.length).toBeGreaterThan(5);
    for (let k = 0; k < 40; k++) for (const s of near) g.spawnMonster(s.idx);
    expect(g.monsters.filter((m) => m.elite && m.camp === undefined && g.world.calmAt!(m.homeX, m.homeY)).map((m) => m.name)).toEqual([]);
  });

  it('an old save made beside a den that moved loads, stands where it stood, and its camp timers hold', () => {
    const old = JSON.parse(JSON.stringify(newGame('Orla', 7)));
    old.player.x = TOWN_X + 31.5;
    old.player.y = TOWN_Y + 20.5;
    old.camps = { 1: 400 };
    old.time = 100;
    const g = new Game(migrate(old), 7);
    expect([g.p.x, g.p.y]).toEqual([TOWN_X + 31.5, TOWN_Y + 20.5]);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    expect(g.monsters.some((m) => m.camp === 1)).toBe(false);
    expect(g.s.camps![1]).toBe(400);
  });
});

describe("the shared realm's ground", () => {
  const plan = realm2Plan(1122);
  const hub = plan.hub('brindlehollow')!;
  const chunks: ReturnType<typeof realm2Chunk>[] = [];
  for (let cy = 12; cy <= 18; cy++) for (let cx = 5; cx <= 11; cx++) chunks.push(realm2Chunk(plan, cx, cy));
  const camps = chunks.flatMap((c) => c.camps);
  const haunts = chunks.flatMap((c) => c.spawners);

  it('the three feet are where the walks say, and nothing that hunts lives by them or by the ways', () => {
    const sites = chunks.flatMap((c) => c.sites);
    for (const f of REALM_WALKS.feet) expect(sites.find((s) => s.id === f.id), f.id).toMatchObject({ x: hub.x + f.at[0], y: hub.y + f.at[1] });
    expect(close(REALM_WALKS, hub.x, hub.y, camps, haunts)).toEqual([]);
  });

  // (as v0.231.0 had them: number, kind and size of every haunt, number, land and level of every camp)
  it('the chunks round the walks still hold every haunt and every camp, under its number', () => {
    const was: Record<string, [string, string]> = {
      '8,14': ['64:72198182', '2:e47b653d'],
      '9,14': ['55:fd1f87ff', '2:475e8678'],
      '8,15': ['0:811c9dc5', '0:811c9dc5'],
      '9,15': ['53:c5677fd4', '2:a32bb18'],
      '10,15': ['60:bc3f9884', '1:c03ce9b0'],
      '8,16': ['37:c5db430d', '0:811c9dc5'],
      '9,16': ['70:183466c7', '2:fb0a414'],
      '10,16': ['56:7477f68a', '1:7fdf99b5'],
    };
    for (const [at, want] of Object.entries(was)) {
      const c = chunks.find((q) => `${q.cx},${q.cy}` === at)!;
      expect([sig(c.spawners.map((s) => `${s.idx} ${s.def.id} ${s.max}`)), sig(c.camps.map((a) => `${a.i} ${a.zone} ${a.level}`))], at).toEqual(want);
    }
  });

  it('what moved stands on ground one can walk to, and the rags block nothing', () => {
    const big = new BigWorld(plan);
    const at = (x: number, y: number) => big.findPath(hub.x + 34, hub.y, x, y, 400_000);
    const rags = chunks.flatMap((c) => c.sites).filter((s) => s.ref === 'rag');
    expect(rags.length).toBeGreaterThanOrEqual(3);
    for (const r of rags) {
      expect(big.walkable(r.x, r.y), r.id).toBe(true);
      expect(at(r.x, r.y), r.id).not.toBeNull();
    }
    for (const c of camps.filter((q) => onWalk(REALM_WALKS, q.x - hub.x, q.y - hub.y, { foot: 34, way: 24 }))) expect(at(c.x, c.y), `camp ${c.x - hub.x},${c.y - hub.y}`).not.toBeNull();
  }, 60_000);

  it('no named beast on the walks; past them, as ever', () => {
    expect(calmGround(plan, hub.x + 91, hub.y + 57)).toBe(true);
    expect(calmGround(plan, hub.x + 60, hub.y + 27)).toBe(true);
    expect(calmGround(plan, hub.x - 91, hub.y + 57)).toBe(false);
    const g = peopled(0, { shared: true });
    g.p.x = hub.x + 91.5;
    g.p.y = hub.y + 60.5;
    for (let k = 0; k < 200; k++) g.update(0.1);
    const near = g.monsters.filter((m) => m.spawner >= 0 && m.camp === undefined && calmGround(plan, Math.floor(m.homeX), Math.floor(m.homeY)));
    expect(near.length).toBeGreaterThan(8);
    expect(near.filter((m) => m.elite).map((m) => m.name)).toEqual([]);
    // and the rag there speaks of what the realm's ground holds
    const rag = g.world.decor.find((d) => d.kind === 'rag')!;
    g.p.x = rag.x + 0.5;
    g.p.y = rag.y + 1;
    expect(ragNear(g)!.line).toMatch(/^Past here: .+, Lv \d+(-\d+)?$/);
  }, 60_000);
});

describe('a first blade before the woods', () => {
  it('comes after the forge and before the Lookout, solo and on the realm, and its arrow means slimes', () => {
    for (const realm of [false, true]) {
      const done: string[] = [];
      while (done[done.length - 1] !== 'lookout') done.push(currentGoal(done, realm)!.id);
      expect(done.slice(-4)).toEqual(['smelt', 'steel', 'fire', 'lookout']);
    }
    expect(GOAL_TARGETS.steel).toMatchObject({ monster: true, near: 'tree_pine' });
  });

  it('is paid at once to whoever has fought enough, and asked of a save that stood at the Lookout with less', () => {
    const steel = GOALS.find((x) => x.id === 'steel')!;
    const at = (kills: number) => {
      const s = newGame('Orla', 7);
      const g = new Game(migrate(JSON.parse(JSON.stringify(s))), 7);
      while (currentGoal(g.p.goalsDone, false)!.id !== 'steel') g.p.goalsDone.push(currentGoal(g.p.goalsDone, false)!.id);
      g.p.stats.kills = kills;
      const gold = g.p.gold;
      g.checkGoals();
      return [g.p.goalsDone.includes('steel'), g.p.gold - gold];
    };
    expect(at(steel.of! - 1)).toEqual([false, 0]);
    expect(at(steel.of!)).toEqual([true, steel.reward]);
  });

  it('a save already past the Lookout with few fights keeps its place in the list', () => {
    for (const realm of [false, true]) {
      const s = newGame('Orla', 7);
      const g = new Game(migrate(JSON.parse(JSON.stringify(s))), 7);
      while (currentGoal(g.p.goalsDone, realm)!.id !== 'cache') g.p.goalsDone.push(currentGoal(g.p.goalsDone, realm)!.id);
      g.p.goalsDone = g.p.goalsDone.filter((id) => id !== 'steel'); // (as an older build left it)
      g.p.stats.kills = 4;
      expect(currentGoal(g.p.goalsDone, realm)!.id).toBe('steel');
      g.checkGoals();
      expect(currentGoal(g.p.goalsDone, realm)!.id).toBe('cache');
    }
  });
});
