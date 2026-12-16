// Deterministic simulation fingerprint for performance work: a fixed clock and Math.random, a 6 h + 48 h offline
// catch-up and 2 minutes of live play, then a hash of the whole saved state and the catch-up time.
// An optimisation that must not change behaviour keeps the hash. Run: npx vite-node scripts/simhash.ts
import { createHash } from 'crypto';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
// deterministic run: Math.random seeded too (some code paths may use it)
let seed = 12345;
const RealDate = Date;
const FIXED = 1797000000000;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
  static now() { return FIXED; }
};
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
const g = new Game(newGame('Hash'));
let t = performance.now();
g.sim.catchUp(6 * 3600);
g.sim.catchUp(48 * 3600);
const ms = performance.now() - t;
for (let i = 0; i < 30 * 120; i++) g.update(1 / 30);
// play data (telemetry.ts) only counts what happened: left out, so the hash still says whether behaviour changed
const h = createHash('sha1').update(JSON.stringify(g.s, (k, v) => (k === 'tele' ? undefined : v))).digest('hex');
console.log(`hash ${h} catch-up ${ms.toFixed(0)} ms agents ${g.s.agents.length} orders ${g.s.market.orders.length} listings ${g.s.market.listings.length}`);
