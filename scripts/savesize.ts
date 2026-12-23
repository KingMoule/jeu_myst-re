// Save size by age of the realm: a fresh realm (fixed clock and Math.random, as scripts/simhash.ts) caught up one day at
// a time, with the size of its save (the JSON saveGame writes, raw and packed as stored) and where the characters go.
// Run: npx vite-node scripts/savesize.ts [days=6] [--every 2] [--step 600] [--seed 1216] [--parts]
// (--step: the catch-up's coarse step, default 120 s for a day; --seed: a seeded realm, as the tests make them)
import { Game } from '../src/game/game';
import * as save from '../src/game/save';
const { newGame, packSave } = save;
// the JSON saveGame writes (storedJson since the gear rows, saveJson since the save diet, plain JSON.stringify before it)
const saveJson: (s: unknown) => string = (save as any).storedJson ?? (save as any).saveJson ?? JSON.stringify;
let seed = 12345;
const RealDate = Date;
const FIXED = 1797000000000;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
  static now() { return FIXED; }
};
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
const days = Number(process.argv[2] ?? 6);
const ei = process.argv.indexOf('--every');
const every = ei >= 0 ? Number(process.argv[ei + 1]) : 1;
const parts = process.argv.includes('--parts');
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : undefined;
};
const step = arg('--step');
const seedArg = arg('--seed');
const k = (n: number) => (n / 1e6).toFixed(2) + ' M';
const len = (v: unknown) => (v === undefined ? 0 : JSON.stringify(v).length);

const g = seedArg ? new Game(newGame('Size', seedArg), seedArg) : new Game(newGame('Size'));
for (let d = 1; d <= days; d++) {
  g.sim.catchUp(86400, { maxSeconds: 86400, step });
  if (d % every && d !== days) continue;
  const json = saveJson(g.s);
  const s = JSON.parse(json);
  const agents = s.agents as any[];
  const per = (f: string) => agents.reduce((t, a) => t + len(a[f]), 0);
  console.log(`day ${d}: raw ${k(json.length)} packed ${k(packSave(json).length)} | agents ${agents.length} ${k(len(s.agents))} (beliefs ${k(per('beliefs'))}) market.history ${k(len(s.market.histRows ?? s.market.history))} history.snaps ${k(len(s.history?.snaps))}`);
  if (parts && d === days) {
    const top = Object.keys(s).map((key) => [key, len(s[key])] as const).sort((a, b) => b[1] - a[1]);
    console.log('  top level:', top.slice(0, 14).map(([key, n]) => `${key} ${k(n)}`).join(', '));
    const mk = Object.keys(s.market).map((key) => [key, len(s.market[key])] as const).sort((a, b) => b[1] - a[1]);
    console.log('  market:', mk.map(([key, n]) => `${key} ${k(n)}`).join(', '));
    const fields = new Set<string>();
    for (const a of agents) for (const f of Object.keys(a)) fields.add(f);
    const af = [...fields].map((f) => [f, per(f)] as const).sort((a, b) => b[1] - a[1]);
    console.log('  agent fields:', af.slice(0, 16).map(([f, n]) => `${f} ${k(n)}`).join(', '));
    const hist = g.s.market.history as Record<string, unknown[]>;
    const lens = Object.values(hist).map((h) => h.length).sort((a, b) => b - a);
    console.log(`  price series: ${lens.length}, buckets ${lens.reduce((t, n) => t + n, 0)} (longest ${lens.slice(0, 5).join(' ')})`);
  }
}
