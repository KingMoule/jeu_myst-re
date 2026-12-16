// Balance digest of a simulated realm: the adventurers play `days` days (offline catch-up, as when the player is
// away), then a few live minutes; prints the same digest as a player's report (src/game/teledigest.ts), adventurer
// half filled. Deterministic per seed. Run: npx vite-node scripts/balance.ts [days=3] [seed=7]
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { buildReport } from '../src/game/telemetry';
import { digest } from '../src/game/teledigest';

const days = +(process.argv[2] ?? 3);
let seed = +(process.argv[3] ?? 7);
const RealDate = Date;
const FIXED = 1797000000000;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
  static now() { return FIXED; }
};
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
const g = new Game(newGame('Balance'), seed);
const t = performance.now();
for (let d = 0; d < days * 4; d++) g.sim.catchUp(6 * 3600);
for (let i = 0; i < 30 * 300; i++) g.update(1 / 30);
console.log(digest(buildReport(g, 'sim', { kind: `simulated ${days} days, seed ${process.argv[3] ?? 7}` })));
console.log(`\n(${((performance.now() - t) / 1000).toFixed(1)} s)`);
