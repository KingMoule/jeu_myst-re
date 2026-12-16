// Offline catch-up volume and wall time on the simhash scenario (6 h + 48 h away): counts crafts, recipe picks,
// trades and trade visits (steady across machines), then the median wall time of several runs.
// Run: npx vite-node scripts/catchupcount.ts [runs]
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { Sim } from '../src/game/sim';
const RealDate = Date;
const FIXED = 1797000000000;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
  static now() { return FIXED; }
};
const c = { crafts: 0, batches: 0, picks: 0, trades: 0, tradeQty: 0, visits: 0 };
const P = Sim.prototype as any;
for (const [fn, key] of [['craftOnce', 'crafts'], ['craftMany', 'batches'], ['pickRecipe', 'picks'], ['tradeAtPost', 'visits']] as const) {
  const orig = P[fn];
  if (!orig) continue;
  P[fn] = function (this: unknown, ...args: unknown[]) { (c as any)[key]++; return orig.apply(this, args); };
}
const ot = P.onTrade;
P.onTrade = function (this: unknown, ...args: any[]) { c.trades++; c.tradeQty += args[2]; return ot.apply(this, args); };
const runs = Number(process.argv[2] ?? 3);
const times: number[] = [];
for (let i = 0; i < runs; i++) {
  let seed = 12345;
  Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
  for (const k in c) (c as any)[k] = 0;
  const g = new Game(newGame('Hash'));
  const t = performance.now();
  g.sim.catchUp(6 * 3600);
  g.sim.catchUp(48 * 3600);
  times.push(performance.now() - t);
  if (i === 0) console.log(JSON.stringify(c), 'agents', g.s.agents.length, 'orders', g.s.market.orders.length);
}
times.sort((a, b) => a - b);
console.log('catch-up ms', times.map((x) => x.toFixed(0)).join(' '), 'median', times[times.length >> 1].toFixed(0));
