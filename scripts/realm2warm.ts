// Dev-only: the Realm 2.0 server's boot warm-up (R1.4, game/realm/bigworld.ts): every chunk's labels, record and
// portals, with the progress log the server would print, then the store's memory (bytes a chunk, heap) and the L2 road
// times between woven hubs.
//      npx vite-node scripts/realm2warm.ts [--no-portals] [--seed n]
import { REALM2_SEED } from '../src/data/realm2';
import { BigWorld } from '../src/game/realm/bigworld';
import { recordBytes } from '../src/game/realm/chunkstore';
import { realm2Plan } from '../src/game/realm/plan';

const args = process.argv.slice(2);
const seedAt = args.indexOf('--seed');
const seed = seedAt >= 0 ? Number(args[seedAt + 1]) : REALM2_SEED;
const portals = !args.includes('--no-portals');

const heap0 = process.memoryUsage().heapUsed;
let t = performance.now();
const plan = realm2Plan(seed);
console.log(`plan: ${(performance.now() - t).toFixed(0)} ms`);
const w = new BigWorld(plan);
const rep = w.warmUp({ portals, log: (l) => console.log(l) });
const sizes = [...w.store.records()].map(recordBytes).sort((a, b) => a - b);
const mean = sizes.reduce((s, b) => s + b, 0) / sizes.length;
const heap1 = process.memoryUsage().heapUsed;
console.log(
  `warm-up: ${rep.chunks} chunks in ${(rep.ms / 1000).toFixed(1)} s; records ${(rep.bytes / 1048576).toFixed(1)} MB, ` +
    `a chunk mean ${(mean / 1024).toFixed(1)} kB, p95 ${(sizes[Math.floor(sizes.length * 0.95)] / 1024).toFixed(1)} kB, max ${(sizes[sizes.length - 1] / 1024).toFixed(1)} kB (asleep, portals ${portals ? 'built' : 'not built'}); heap +${((heap1 - heap0) / 1048576).toFixed(0)} MB (plan included)`,
);
// awake: every chunk's live nodes made (the worst case of the awake set)
for (const r of w.store.records()) w.store.nodes(r);
const awake = [...w.store.records()].map(recordBytes).sort((a, b) => a - b);
console.log(`awake (live nodes): a chunk mean ${(awake.reduce((s, b) => s + b, 0) / awake.length / 1024).toFixed(1)} kB, p95 ${(awake[Math.floor(awake.length * 0.95)] / 1024).toFixed(1)} kB, max ${(awake[awake.length - 1] / 1024).toFixed(1)} kB`);
const hubs = plan.hubs().filter((h) => h.woven);
const ms: number[] = [];
for (const a of hubs)
  for (const b of hubs) {
    if (a === b) continue;
    t = performance.now();
    const r = w.roadBetween(a.id, b.id);
    ms.push(performance.now() - t);
    if (a.start && r) console.log(`  ${a.id} -> ${b.id}: ${(r.cost / 4.4 / 60).toFixed(1)} min of road, ${r.legs.length} legs`);
  }
ms.sort((a, b) => a - b);
console.log(`L2: ${ms.length} hub pairs, p95 ${ms[Math.floor(ms.length * 0.95)].toFixed(3)} ms`);
