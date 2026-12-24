// Realm 2.0 R1.6 / R1.7 (docs/design/map2.md §6, §10): the client's chunk stream. Chunks made off the frame (the
// worker packs them, realm/chunkstore.ts `packChunk`) are the very records the main thread would make; the harness
// makes no cold chunk itself when the stream feeds it (`coldPerTick` 0) but the player's own; the renderer's land
// colours (render/realmlooks.ts) follow chunk.ts's looks and keep the lands apart.
import { describe, expect, it } from 'vitest';
import { REALM2_SEED } from '../src/data/realm2';
import { CHUNK, LOOKS } from '../src/game/realm/chunk';
import { CN, ChunkStore, packChunk, recSites, recordBytes } from '../src/game/realm/chunkstore';
import { buildHarnessWorld, harnessRealm, WAKE_PER_TICK } from '../src/game/realm/harness';
import { realm2Plan } from '../src/game/realm/plan';
import { T } from '../src/game/world';
import { COARSE_PX, LOOK_NAMES, TILE_PX, coarseTile, colourTile, dangerOf, lookTileColor } from '../src/render/realmlooks';

const plan = realm2Plan(REALM2_SEED);
const hub = plan.hub('brindlehollow')!;
const near = (dx: number, dy: number) => ((hub.y >> 6) + dy) * CN + (hub.x >> 6) + dx;

describe('the chunk stream (R1.6)', () => {
  it('a chunk packed elsewhere and handed over (structured clone) is the record the store makes itself', () => {
    for (const id of [near(0, 0), near(1, 1), near(-2, 1)]) {
      const own = new ChunkStore(plan).rec(id);
      const other = new ChunkStore(plan);
      const r = other.adopt(structuredClone(packChunk(plan, id)));
      expect(other.has(id)).toBe(true);
      for (const k of ['td', 'ls', 'dpal', 'dk', 'walk', 'nodePack', 'spawnPack'] as const) expect(Buffer.from(r[k]).equals(Buffer.from(own[k])), k).toBe(true);
      expect(r.dbits).toBe(own.dbits);
      expect(r.regionBits).toBe(own.regionBits);
      expect(JSON.stringify([r.warrens, r.camps, recSites(r)])).toBe(JSON.stringify([own.warrens, own.camps, recSites(own)]));
      expect(recordBytes(r)).toBe(recordBytes(own));
      // adopting a chunk already held keeps the one held (its live state)
      const nodes = other.nodes(r);
      expect(other.adopt(packChunk(plan, id)).nodes).toBe(nodes);
    }
  });

  it('the harness makes only the player\'s own chunk when the stream feeds it', () => {
    const w = buildHarnessWorld(harnessRealm());
    expect(w.coldPerTick).toBe(WAKE_PER_TICK);
    w.follow(hub.x, hub.y, Infinity);
    const store = w.big.store;
    w.coldPerTick = 0;
    // a far jump: of the new ring, only the chunk underfoot is made here
    const x = hub.x + 5 * CHUNK;
    const y = hub.y;
    const made = store.made;
    const ch = w.follow(x, y);
    expect(store.made - made).toBe(1);
    expect(w.ready(x, y)).toBe(true);
    expect(ch).not.toBeNull();
    for (const id of w.awakeChunks()) expect(store.has(id)).toBe(true);
    // the rest arrive (as the worker would hand them over) and join the ring
    const before = w.awakeChunks().length;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) store.adopt(packChunk(plan, ((y >> 6) + dy) * CN + (x >> 6) + dx));
    w.follow(x, y);
    expect(w.awakeChunks().length).toBeGreaterThan(before);
    expect(store.made - made).toBe(9);
  });
});

describe('land colours (R1.6, R1.7)', () => {
  it('names the looks in chunk.ts order', () => {
    expect([...LOOK_NAMES]).toEqual([...LOOKS]);
  });

  it('keeps reeds, bog, salt, ash, cinders, slag, frost and heath apart', () => {
    const at = (name: string, t: T) => lookTileColor(LOOK_NAMES.indexOf(name as (typeof LOOK_NAMES)[number]), t);
    const shades = [at('reeds', T.GRASS), at('bog', T.SWAMP), at('saltflat', T.SAND), at('ash', T.ASH), at('cinder', T.ASH), at('slag', T.ASH), at('frost', T.SNOW), at('heath', T.GRASS), at('meadow', T.GRASS)];
    expect(new Set(shades).size).toBe(shades.length);
    // each differs from the tile kind's plain colour (solo's)
    expect(at('bog', T.SWAMP)).not.toBe(lookTileColor(-1, T.SWAMP));
    expect(at('saltflat', T.SAND)).not.toBe(lookTileColor(-1, T.SAND));
    // what no look shades keeps the plain colour
    expect(at('bog', T.ROAD)).toBe(lookTileColor(-1, T.ROAD));
    expect(at('woods', T.GRASS)).toBe(lookTileColor(-1, T.GRASS));
  });

  it('paints colour tiles from a chunk\'s bytes, and coarse ones from the plan\'s looks', () => {
    const p = packChunk(plan, near(1, 0));
    const a = colourTile(p.td, p.ls);
    expect(a.length).toBe(TILE_PX * TILE_PX * 4);
    expect(Buffer.from(colourTile(p.td, p.ls)).equals(Buffer.from(a))).toBe(true);
    for (let k = 3; k < a.length; k += 4) expect(a[k]).toBe(255);
    const c = coarseTile(hub.x >> 6, hub.y >> 6, (x, y) => plan.biomeAt(x, y));
    expect(c.length).toBe(COARSE_PX * COARSE_PX * 4);
    // the sea's deep blue off the map's edge, the colour the 3D water has there (look2.md, L16)
    const sea = coarseTile(0, 0, () => 'sea');
    expect([sea[0], sea[1], sea[2]]).toEqual([0x24, 0x56, 0x6f]);
  });

  it('tints the danger of a band against the player\'s level (map2 §7)', () => {
    expect(dangerOf([1, 4], 5)).toBe(0);
    expect(dangerOf([3, 9], 5)).toBe(1);
    expect(dangerOf([10, 14], 5)).toBe(1);
    expect(dangerOf([11, 14], 5)).toBe(2);
  });
});
