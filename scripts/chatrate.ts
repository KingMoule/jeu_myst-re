// Chat volume probe (N6): lines per minute an idle player in town hears, after a warm-up. Run: npx vite-node scripts/chatrate.ts [minutes]
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
let seed = 12345;
const RealDate = Date;
const FIXED = 1797000000000;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
  static now() { return FIXED; }
};
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
const mins = Number(process.argv[2] ?? 10);
const g = new Game(newGame('Probe'));
g.sim.r.seed?.(777);
for (let i = 0; i < 30 * 120; i++) g.update(1 / 30);
const byKind: Record<string, number> = {};
let n = 0;
const speakers = new Set<string>();
g.on('chat', (m: any) => {
  if (!m.from || m.out) return;
  byKind[m.kind] = (byKind[m.kind] ?? 0) + 1;
  speakers.add(m.from);
  n++;
});
for (let i = 0; i < 30 * 60 * mins; i++) g.update(1 / 30);
console.log(`online ${g.sim.online().length}/${g.sim.agents.length}; lines/min ${(n / mins).toFixed(1)}; speakers ${speakers.size}; ${JSON.stringify(byKind)}; dropped ${(g.sim as any).director?.dropped ?? "-"}; threads ${(g.sim as any).director?.threads ?? "-"}`);
if (process.env.SHOW) for (const m of g.chat.slice(-40)) if (m.from) console.log(`  [${m.kind}] ${m.from}: ${m.text}`);
