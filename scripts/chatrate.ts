// Chat volume probe (N6): lines per minute an idle player in town hears, after a warm-up. Run: npx vite-node scripts/chatrate.ts [minutes]
// ACTIVE=1: the player also does notable things in town (a level-up every 60 s, a rare drop every 90 s, an elite kill every 120 s).
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { randomDrop } from '../src/game/loot';
import { xpForLevel, type SkillId } from '../src/data/skills';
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
const ACTIVE = !!process.env.ACTIVE;
const SK: SkillId[] = ['mining', 'logging', 'fishing', 'cooking', 'smithing', 'herbalism'];

for (let i = 0; i < 30 * 60 * mins; i++) {
  g.update(1 / 30);
  if (!ACTIVE) continue;

  if (i % (30 * 60) === 0) {
    const sk = SK[(i / 1800) % SK.length];
    const lv = g.level(sk);
    g.addXp(sk, xpForLevel(lv + 1) - g.p.xp[sk] + 1);
  }
  if (i % (30 * 90) === 45 * 30) {
    let it = randomDrop(g.r, 30, 0, 3);
    for (let k = 0; k < 50 && it.rarity < 3; k++) it = randomDrop(g.r, 30, 0, 3);
    g.sim.reactToPlayerDrop(it);
  }
  if (i % (30 * 120) === 100 * 30) (g.sim as any).reactToPlayerElite?.({ name: 'Grimtooth', def: { name: 'Wolf' } });

}
console.log(`online ${g.sim.online().length}/${g.sim.agents.length}; lines/min ${(n / mins).toFixed(1)}; speakers ${speakers.size}; ${JSON.stringify(byKind)}; dropped ${(g.sim as any).director?.dropped ?? "-"}; threads ${(g.sim as any).director?.threads ?? "-"}; about the player ${(g.sim as any).director?.playerThreads ?? "-"}; deeds ${(g.sim as any).director?.deedTalks ?? "-"}; party deeds ${(g.sim as any).director?.partyDeeds ?? "-"}; buys ${(g.sim as any).director?.buyLines ?? "-"}`);
if (process.env.SHOW) for (const m of g.chat.slice(-40)) if (m.from) console.log(`  [${m.kind}] ${m.from}: ${m.text}`);
