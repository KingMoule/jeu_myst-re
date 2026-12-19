// Dev-only (Realm 2.0 R1.3): content densities per 100 walkable tiles, the server realm's chunks against the solo world,
// per node tier (the solo zones 1-4); the frontier lands (x1.5 nodes) apart. Prints one table.
//      npx vite-node scripts/realm2density.ts [stride]   (every stride-th chunk; default 3)
import { REALM2_REGIONS, REALM2_SEED } from '../src/data/realm2';
import { WORLD_SEED } from '../src/game/realm';
import { realm2Chunk } from '../src/game/realm/chunk';
import { realm2Density, soloDensity, type DensityRow } from '../src/game/realm/density';
import { realm2Plan } from '../src/game/realm/plan';
import { World } from '../src/game/world';

const stride = Number(process.argv[2] ?? 3);
const plan = realm2Plan(REALM2_SEED);
const list: [number, number][] = [];
for (let cy = 0; cy < 32; cy++) for (let cx = 0; cx < 32; cx++) if ((cy * 32 + cx) % stride === 0) list.push([cx, cy]);
const t0 = performance.now();
const r2 = realm2Density(plan, list.map(([cx, cy]) => realm2Chunk(plan, cx, cy)));
console.log(`${list.length} chunks in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
const solo = soloDensity(new World(WORLD_SEED));
const keys: (keyof DensityRow)[] = ['area', 'nodes', 'spawners', 'nests', 'hurlers', 'warrens', 'camps', 'crags', 'fishing'];
const fmt = (v: number, k: string) => (k === 'area' ? String(v).padStart(8) : v.toFixed(3).padStart(8));
console.log('tier'.padEnd(14) + keys.map((k) => k.padStart(9)).join(''));
for (let t = 1; t <= 4; t++) {
  console.log(`solo ${t}`.padEnd(14) + keys.map((k) => fmt(solo[t][k], k) + ' ').join(''));
  console.log(`realm2 ${t}`.padEnd(14) + keys.map((k) => fmt(r2.tiers[t][k], k) + ' ').join(''));
  console.log(`  frontier ${t}`.padEnd(14) + keys.map((k) => fmt(r2.frontier[t][k], k) + ' ').join(''));
}
console.log('per land: ' + REALM2_REGIONS.map((r, i) => `${r.id} ${r2.lands[i].area}`).join(', '));
console.log('per land, per 100: ' + REALM2_REGIONS.map((r, i) => { const l = r2.lands[i]; return `${r.id} nodes ${((l.nodes * 100) / l.area).toFixed(2)} sp ${((l.spawners * 100) / l.area).toFixed(2)} nests ${((l.nests * 100) / l.area).toFixed(3)} crags ${((l.crags * 100) / l.area).toFixed(3)}`; }).join('\n'));
