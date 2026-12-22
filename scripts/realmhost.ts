// S2.1: the server's realm host, headless (server/realm.ts). Boots the realm in a temp data folder (the full warm-up
// by default), brings a seasoned character in at the capital, walks them to Hollin Cross by road (one walk intent:
// planned and refined within the path budget), ticks `--minutes` of realm time and prints the tick cost, the memory,
// a save, and a restart that must give back the same realm.
//   npx vite-node scripts/realmhost.ts [--minutes 5] [--warm all|none] [--hz 20]
// Memory after a GC needs `node --expose-gc`: NODE_OPTIONS=--expose-gc npx vite-node scripts/realmhost.ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { xpForLevel } from '../src/data/skills';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const minutes = Number(arg('minutes', '5'));
const warm = arg('warm', 'all') as 'all' | 'none';
const hz = Number(arg('hz', '20'));
const mb = (b: number) => Math.round(b / 1048576);
const gc = (globalThis as { gc?: () => void }).gc;
const mem = () => {
  gc?.();
  const m = process.memoryUsage();
  return `heap ${mb(m.heapUsed)} MB, rss ${mb(m.rss)} MB${gc ? ' (after GC)' : ''}`;
};

const dir = mkdtempSync(join(tmpdir(), 'hm-realm-'));
try {
  console.log(`before boot: ${mem()}`);
  let storage = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
  const log = (l: string) => console.log(l);
  let host = await RealmHost.open({ storage, log, warm, hz, loop: false });
  console.log(`booted: ${mem()}`);

  const p = await host.join('probe', 'Probe');
  p.xp.combat = xpForLevel(30);
  for (const k of ['logging', 'mining', 'herbalism', 'fishing'] as const) p.xp[k] = xpForLevel(20);
  host.as('probe', () => {
    host.game.recalc();
    p.hp = host.game.stats.maxHp;
  });
  const to = host.big.plan.hub('hollin_cross')!;
  host.walk('probe', to.musterX, to.musterY);
  const steps = Math.round(minutes * 60 * hz);
  const costs: number[] = [];
  for (let i = 0; i < steps; i++) {
    costs.push(host.tick());
    // a new walk when the last one ends (the road there, then back to the capital)
    if (!host.as('probe', () => host.game.path.length) && host.status().paths.queued === 0) {
      const home = host.big.plan.hub('brindlehollow')!;
      const far = Math.hypot(p.x - to.musterX, p.y - to.musterY) < 20;
      host.walk('probe', far ? home.musterX : to.musterX, far ? home.musterY : to.musterY);
    }
  }
  costs.sort((a, b) => a - b);
  const q = (f: number) => costs[Math.min(costs.length - 1, Math.floor(f * costs.length))].toFixed(2);
  const mean = (costs.reduce((a, b) => a + b, 0) / costs.length).toFixed(2);
  const st = host.tickStatus();
  console.log(
    `${minutes} min of realm time at ${hz} Hz: ${steps} ticks, mean ${mean} ms, p50 ${q(0.5)}, p95 ${q(0.95)}, p99 ${q(0.99)}, max ${q(1)} ms; ` +
      `awake ${st.awakeChunks} chunks, ${st.monsters} monsters; kills ${p.stats.kills}, deaths ${p.stats.deaths}; paths ${JSON.stringify(host.status().paths)}`,
  );
  console.log(`after the walk: ${mem()}`);

  const t0 = performance.now();
  await host.save('probe');
  console.log(`save: ${(performance.now() - t0).toFixed(0)} ms`);
  const before = JSON.stringify(host.realmDoc());
  const at = [p.x, p.y];
  await host.close();
  await storage.close();

  storage = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
  host = await RealmHost.open({ storage, log, warm: 'none', hz, loop: false });
  const after = JSON.stringify(host.realmDoc());
  const back = await host.join('probe');
  console.log(`restart: realm ${before === after ? 'identical' : 'DIFFERENT'} (${before.length} chars), player back at ${back.x === at[0] && back.y === at[1] ? 'the same tile' : 'ANOTHER tile'}`);
  await host.close();
  await storage.close();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
