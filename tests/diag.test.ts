import { it } from 'vitest';

// Economy report. Run with: DIAG=1 npx vitest run tests/diag.test.ts
const on = !!(globalThis as any).process?.env?.DIAG;
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { MATERIALS } from '../src/data/items';
import { avgPrice } from '../src/game/market';
import { levelForXp } from '../src/data/skills';
import { needsDigest } from '../src/game/needs';
it.skipIf(!on)('economy report', () => {
  const g = new Game(newGame('T'));
  const t0 = g.now;
  g.sim.catchUp(24 * 3600);
  for (let i = 0; i < 1200 * 20; i++) g.update(0.05);
  const m = g.s.market;
  const rows = MATERIALS.map((x) => `${x.id.padEnd(12)} base ${String(x.baseValue).padStart(4)} avg ${avgPrice(m, x.id, g.now, 7200).toFixed(1).padStart(7)} trades ${(m.history[x.id]?.length ?? 0)}`);
  console.log(rows.join('\n'));
  console.log('agents', g.s.agents.length, 'online', g.s.agents.filter(a=>a.online).length, 'orders', m.orders.length, 'listings', m.listings.length);
  console.log('gold total', Math.round(g.s.agents.reduce((s,a)=>s+a.gold,0)), 'tax', Math.round(m.taxCollected));
  console.log('ledger', JSON.stringify(g.s.ledger));
  // gold spread among adventurers and the vendor's share of all gold in (Economy 9)
  const golds = g.s.agents.map((a) => a.gold).sort((a, b) => a - b);
  const gin = Object.values(g.s.ledger.goldIn as Record<string, number>).reduce((s, v) => s + v, 0);
  console.log('agent gold median', Math.round(golds[golds.length >> 1]), 'p90', Math.round(golds[Math.floor(golds.length * 0.9)]), 'max', Math.round(golds[golds.length - 1]),
    'vendor share of gold in', (((g.s.ledger.goldIn as Record<string, number>).vendor ?? 0) / gin * 100).toFixed(1) + '%');
  // adventurers' needs (needs.ts): posted / filled by sim and player, mean time to fill, gold moved (ledger-neutral)
  const nd = needsDigest(g.s);
  const hrs = (g.now - t0) / 3600;
  console.log('needs', JSON.stringify(nd), 'posted/h', (nd.posted / hrs).toFixed(2), 'filled/h', ((nd.bySim + nd.byPlayer) / hrs).toFixed(2));
  console.log('tasks', JSON.stringify(g.s.agents.filter(a=>a.online).map(a=>a.task.kind)));
  console.log('combat lvls', g.s.agents.map(a=>levelForXp(a.xp.combat)).sort((a,b)=>a-b).join(','));
  const dir = (g.sim as any).director;
  console.log('chat director', 'said', dir.said, 'dropped', dir.dropped, 'threads', dir.threads, 'deeds', dir.deedTalks, 'buys', dir.buyLines);
  console.log('chat sample', g.chat.slice(-25).map(c=>`[${c.kind}] ${c.from}: ${c.text}`).join('\n'));
});
