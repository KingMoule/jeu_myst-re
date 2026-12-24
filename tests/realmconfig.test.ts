// Realm 2.0 R1.0: the solo RealmConfig gives today's world, and today's World satisfies the WorldLike interface.
import { describe, expect, it } from 'vitest';
import { ZONES } from '../src/data/monsters';
import { Game } from '../src/game/game';
import { buildWorld, soloRealm, WORLD_SEED, type RealmConfig } from '../src/game/realm';
import { newGame, WORLD_SEED as SAVE_WORLD_SEED } from '../src/game/save';
import { REALM_CAP, SEED_POPULATION } from '../src/game/sim';
import { MAP_H, MAP_W, World } from '../src/game/world';
import type { WorldLike } from '../src/game/worldlike';

/** FNV-1a over the generated terrain: tiles, solid, zones, reach, then every node and spawner. */
function worldHash(w: World): string {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    h = Math.imul(h ^ (v & 0xff), 0x01000193) >>> 0;
  };
  for (const a of [w.tiles, w.solid, w.zone, w.reach]) for (let i = 0; i < a.length; i++) mix(a[i]);
  const id = (s: string) => [...s].forEach((c) => mix(c.charCodeAt(0)));
  for (const n of w.nodes) (id(n.def.id), [n.x, n.y, n.charges].forEach(mix));
  for (const s of w.spawners) (id(s.def.id), [s.x, s.y, s.level, s.max].forEach(mix));
  return h.toString(16);
}
/** Today's solo world (step 32, the quiet run: one Trout Run, the last node; without it the hash is step 31's): a change here means world gen changed, not R1.0. */
const TODAY = 'b0030981';
const STEP_31 = 'b55d12fb';

describe('RealmConfig (R1.0)', () => {
  it('the solo config is today: size, seed, zones, population, LOD and pace off', () => {
    const c = soloRealm();
    expect(c).toMatchObject({ id: 'solo', plan: 'solo', seed: WORLD_SEED, genVersion: 0, mapW: MAP_W, mapH: MAP_H, chunk: 0 });
    expect(SAVE_WORLD_SEED).toBe(WORLD_SEED);
    expect(c.zones).toBe(ZONES);
    expect(c.pop.cap).toBe(REALM_CAP);
    expect(c.pop.p0).toBe(SEED_POPULATION);
    expect(c.pop.lod.on).toBe(false);
    expect(c.pop.pace.on).toBe(false);
  });

  it('the solo config builds a world identical to today', () => {
    const w = buildWorld(soloRealm());
    expect(worldHash(w)).toBe(worldHash(new World(WORLD_SEED)));
    expect(worldHash(w)).toBe(TODAY);
    expect(worldHash(Object.create(w, { nodes: { value: w.nodes.slice(0, -1) } }))).toBe(STEP_31);
  });

  it('the Game defaults to the solo realm on the save seed', () => {
    const g = new Game(newGame('Realm', 7), 7);
    expect(g.realm).toEqual(soloRealm(g.s.seed));
    expect(worldHash(g.world as World)).toBe(TODAY);
    const big: RealmConfig = { ...soloRealm(), plan: 'realm2', mapW: 2048, mapH: 2048, chunk: 64, genVersion: 1 };
    expect(() => buildWorld(big)).toThrow(/R1\.4/);
  });
});

describe('WorldLike (R1.0)', () => {
  const w: WorldLike = new World(WORLD_SEED);
  const solo = w as World;

  it('solo bandAt is today\'s zone levels on every tile, and the danger stays inside it', () => {
    for (let y = -1; y <= MAP_H; y++)
      for (let x = -1; x <= MAP_W; x++) {
        const z = ZONES[w.zoneAt(x, y)];
        const [lo, hi] = w.bandAt(x, y);
        if (lo !== z.minLevel || hi !== z.maxLevel) expect([x, y, lo, hi]).toEqual([x, y, z.minLevel, z.maxLevel]);
        if (w.regionAt(x, y) !== w.zoneAt(x, y)) expect([x, y]).toBe('region = zone');
        if (!w.inBounds(x, y)) continue;
        const d = w.dangerAt(x, y);
        if (d < lo || d > hi) expect([x, y, d]).toBe(`inside ${lo}-${hi}`);
      }
  });

  it('the node and spawner queries agree with the solo lists', () => {
    expect([w.mapW, w.mapH, w.seed]).toEqual([MAP_W, MAP_H, WORLD_SEED]);
    expect(w.nodesIn(0, 0, w.mapW, w.mapH)).toEqual(solo.nodes);
    expect(w.spawnersIn(0, 0, w.mapW, w.mapH)).toEqual(solo.spawners);
    const n = solo.nodes[0];
    expect(w.nodeOn(n.x, n.y)).toBe(n);
    expect(w.nodesIn(n.x, n.y, n.x + 1, n.y + 1)).toContain(n);
    expect(w.nodeOn(-1, n.y)).toBeUndefined();
    const sp = solo.spawners[0];
    expect(w.spawnersIn(sp.x, sp.y, sp.x + 1, sp.y + 1)).toEqual([sp]);
  });

  it('paths and approaches work through the interface', () => {
    const sp = solo.spawners.find((s) => s.def.zone === 1)!;
    const to = w.approachTile(sp.x, sp.y, 100, 100) ?? [sp.x, sp.y];
    const path = w.findPath(100, 100, to[0], to[1], 20000);
    expect(path).not.toBeNull();
    expect(path!.at(-1)).toEqual(to);
    for (const [x, y] of path!) expect(w.walkable(x, y)).toBe(true);
    expect(w.tile(-5, -5)).toBe(w.tile(MAP_W + 5, 0));
    expect(w.safeAt(100, 100)).toBe(true);
  });
});
