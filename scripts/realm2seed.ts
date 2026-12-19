// Dev-only, offline (map2 R1.1b): scan seeds for the server realm and rank them by how well the lands found in their
// geography fit the sketch (game/realm/lands.ts): first the number of hard constraints that fail, then the score.
// One thread, a plain loop, capped in time (the PC is shared): the best seed is then pinned by hand as REALM2_SEED in
// src/data/realm2.ts (and the golden hashes of tests/realm2lands.test.ts re-pinned).
// Run: npx vite-node scripts/realm2seed.ts [first seed] [count] [max minutes]   (default 1, 400, 10)
import { realm2Geo } from '../src/game/realm/geo';
import { RealmLands } from '../src/game/realm/lands';

const first = Number(process.argv[2] ?? 1);
const count = Number(process.argv[3] ?? 400);
const maxMin = Number(process.argv[4] ?? 10);
const t0 = performance.now();
const rows: { seed: number; fails: string[]; score: number; ms: number }[] = [];
const failTally = new Map<string, number>();
let done = 0;
for (let s = first; s < first + count; s++) {
  if (performance.now() - t0 > maxMin * 60000) break;
  const t = performance.now();
  let fails: string[];
  let score: number;
  try {
    const lands = new RealmLands(realm2Geo(s), false);
    fails = lands.report.fails;
    score = lands.report.score;
  } catch (e) {
    fails = [`error: ${(e as Error).message}`];
    score = Infinity;
  }
  done++;
  const ms = performance.now() - t;
  rows.push({ seed: s, fails, score, ms });
  for (const f of fails) {
    // tally by kind: the first words up to a number
    const kind = f.replace(/\(.*\)/, '').replace(/[0-9.]+%?x?/g, '#').trim();
    failTally.set(kind, (failTally.get(kind) ?? 0) + 1);
  }
  if (done % 10 === 0) {
    const best = [...rows].sort((a, b) => a.fails.length - b.fails.length || a.score - b.score)[0];
    console.log(`${done} seeds, ${((performance.now() - t0) / 1000).toFixed(0)} s; best so far ${best.seed} (${best.fails.length} fails, score ${best.score.toFixed(1)})`);
  }
}
rows.sort((a, b) => a.fails.length - b.fails.length || a.score - b.score);
console.log(`\n${done} seeds in ${((performance.now() - t0) / 1000).toFixed(0)} s (${((performance.now() - t0) / done).toFixed(0)} ms a seed). Best:`);
for (const r of rows.slice(0, 12)) console.log(`  seed ${r.seed}: ${r.fails.length} fails, score ${r.score.toFixed(2)}${r.fails.length ? ': ' + r.fails.join('; ') : ''}`);
console.log('\nFails by kind (seeds):');
for (const [k, v] of [...failTally].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`  ${String(v).padStart(4)}  ${k}`);
const hist = new Map<number, number>();
for (const r of rows) hist.set(r.fails.length, (hist.get(r.fails.length) ?? 0) + 1);
console.log('\nSeeds by number of fails: ' + [...hist].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}: ${v}`).join(', '));
