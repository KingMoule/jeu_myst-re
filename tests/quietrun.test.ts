// World gen step 32: a map that the dice left without a Trout Run has one, by the road over the Mirefen's lake; the adventurers
// and the caravans do not know it, so nothing they do moved.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { countMat } from '../src/game/inventory';
import { Game } from '../src/game/game';
import { migrate, newGame, unpackSave, WORLD_SEED } from '../src/game/save';
import { World } from '../src/game/world';
import { xpForLevel } from '../src/data/skills';

const runs = (w: World) => w.nodes.filter((n) => n.def.id === 'fish_trout');
/** The solo game's own map, and a second seed whose dice gave it runs (it keeps those, and no more). */
const SEEDS = [WORLD_SEED, 4242];

/** Sends an angler of level 15, with no armour on, from the town gate to the nearest run and fishes there until `fish` are in the bag. */
function goFishing(g: Game, fish: number): number {
  const w = g.world as World;
  const run = runs(w).sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y))[0];
  g.p.xp.fishing = xpForLevel(15);
  g.p.xp.combat = Math.max(g.p.xp.combat, xpForLevel(15));
  g.recalc();
  g.p.hp = g.stats.maxHp;
  let deaths = 0;
  g.on('death', () => deaths++);
  const had = countMat(g.p.inv, 'fish_trout');
  g.startGather(run);
  expect(g.action?.type).toBe('gather');
  for (let i = 0; i < 30 * 240 && countMat(g.p.inv, 'fish_trout') < had + fish; i++) g.update(1 / 30);
  expect(Math.hypot(g.p.x - run.x - 0.5, g.p.y - run.y - 0.5)).toBeLessThanOrEqual(1.6);
  expect(deaths).toBe(0);
  return countMat(g.p.inv, 'fish_trout') - had;
}

describe('the quiet run', () => {
  it('every solo map has a Trout Run; only the one without gains it, last of its nodes, clear of haunts', () => {
    for (const seed of [...SEEDS, 7, 42, 99, 1, 2, 3, 5, 3141]) {
      const w = new World(seed);
      expect(runs(w).length, `seed ${seed}`).toBeGreaterThan(0);
      const quiet = w.nodes.filter((n) => n.quiet);
      expect(quiet.length, `seed ${seed}`).toBe(seed === WORLD_SEED ? 1 : 0);
      for (const n of quiet) {
        expect([n.idx, w.nodeOn(n.x, n.y)]).toEqual([w.nodes.length - 1, n]);
        expect([w.zoneAt(n.x, n.y), w.walkable(n.x, n.y), runs(w).length]).toEqual([2, false, 1]);
        expect(Math.min(...w.spawners.map((s) => Math.hypot(s.x - n.x, s.y - n.y)))).toBeGreaterThanOrEqual(6);
        const [x, y] = w.approachTile(n.x, n.y, 100, 103)!;
        expect(w.findPath(100, 103, x, y)!.length).toBeLessThan(90);
      }
    }
  });

  it.each(SEEDS)('seed %i: an angler of level 15 walks there from the town and catches trout', (seed) => {
    const g = new Game({ ...newGame('Angler', 7), seed }, 7);
    expect(goFishing(g, 3)).toBeGreaterThanOrEqual(3);
  });

  it('too low a level: refused, and nobody sets out', () => {
    const g = new Game(newGame('Novice', 7), 7);
    g.startGather(runs(g.world as World)[0]);
    expect(g.action).toBeNull();
  });

  it('an old save has it on loading, its player where they stood', () => {
    const raw = JSON.parse(unpackSave(JSON.parse(readFileSync('tests/fixtures/save-v1-quests.json', 'utf8'))));
    const s = migrate(raw);
    const [x, y] = [s.player.x, s.player.y];
    const g = new Game(s, 7);
    expect([g.p.x, g.p.y]).toEqual([x, y]);
    expect(runs(g.world as World).length).toBe(1);
    expect(goFishing(g, 1)).toBeGreaterThanOrEqual(1);
  });
});
