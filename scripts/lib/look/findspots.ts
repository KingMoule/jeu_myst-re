/**
 * Where the bench looks at each land: a clear piece of its own ground and a piece of its shore, kept in spots.json so
 * that a run need not search the realm. Only after a change of the world's ground: npx vite-node scripts/lib/look/findspots.ts
 */
import { writeFileSync } from 'node:fs';
import { REALM2_REGIONS } from '../../../src/data/realm2';
import { RealmChunkWorld } from '../../../src/game/realm/chunkworld';
import { harnessRealm } from '../../../src/game/realm/harness';
import { RealmPlan } from '../../../src/game/realm/plan';

const cfg = harnessRealm();
const world = new RealmChunkWorld(new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }));

/** (game/world.ts `T`: water, deep, lava) */
const WET = new Set([2, 3, 13]);
/** The middles of a land's chunks, the nearest to its own middle first. */
function chunksOf(region: string): [number, number][] {
  const idx = REALM2_REGIONS.findIndex((r) => r.id === region), at: [number, number][] = [];
  for (let y = 32; y < 2048; y += 64) for (let x = 32; x < 2048; x += 64) if (world.regionAt(x, y) === idx) at.push([x, y]);
  const mx = at.reduce((s, p) => s + p[0], 0) / at.length, my = at.reduce((s, p) => s + p[1], 0) / at.length;
  return at.sort((a, b) => Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my));
}
/** A clear rectangle of one kind of open ground in a land: where its creatures are looked at. */
function findClearing(region: string, w = 21, h = 13): [number, number] {
  let best: [number, number] = [0, 0], most = -1;
  search: for (const [mx, my] of chunksOf(region).slice(0, 10))
    for (let oy = -30; oy < 30 - h; oy += 5)
      for (let ox = -31; ox < 31 - w; ox += 5) {
        const n = new Map<number, number>();
        for (let y = 0; y < h; y += 2)
          for (let x = 0; x < w; x += 2) {
            const t = world.tile(mx + ox + x, my + oy + y);
            n.set(t, (n.get(t) ?? 0) + 1);
          }
        // (no road, floor or wall either)
        const top = Math.max(0, ...[...n].map(([t, k]) => (WET.has(t) || t === 1 || t === 8 || t === 9 ? 0 : k)));
        if (top > most) (most = top), (best = [mx + ox + w / 2, my + oy + h / 2]);
        if (top === Math.ceil(h / 2) * Math.ceil(w / 2)) break search;
      }
  return best;
}
/** A spot where water and the land's own dry ground share the view. */
function findShore(region: string, w = 26, h = 14): [number, number] | null {
  let best: [number, number] | null = null, most = 0.05;
  const idx = REALM2_REGIONS.findIndex((r) => r.id === region);
  for (const [x0, y0] of chunksOf(region)) {
    let n = 0, dry = 0, own = 0;
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2) {
        const tx = x0 - w / 2 + x, ty = y0 - h / 2 + y;
        if (WET.has(world.tile(tx, ty))) n++;
        else if ((dry++, world.regionAt(tx, ty) === idx)) own++;
      }
    // (the bank has to be this land's, not the neighbour's across the river)
    const share = n / (n + dry), score = own < dry * 0.8 ? 0 : share > 0.6 ? 1.2 - share : share;
    if (score > most) (most = score), (best = [x0, y0]);
    if (most > 0.4) break;
  }
  return best;
}

const spots = REALM2_REGIONS.map((r) => `  "${r.id}": ${JSON.stringify({ clear: findClearing(r.id), shore: findShore(r.id) })}`);
writeFileSync('scripts/lib/look/spots.json', `{\n${spots.join(',\n')}\n}\n`);
console.log(spots.join('\n'), `\n${world.generated} chunks read`);
