// R2-live W3.2 (docs/design/r2-live.md §10): what a realm with adventurers costs, on a real host with every chunk warm:
// 320 of them, four players walking about four places, their views made as the sockets make them. Prints the tick, a
// player's traffic, a save under way (the longest stretch nothing else can run), what a stop settles, and whether the realm
// and its players come back from a restart as the stop left them. No socket and no port; its data folder is a temporary one.
//   npx vite-node scripts/r2livebench.ts [--minutes 10] [--folk 320]
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { xpForLevel } from '../src/data/skills';
import { KEY_EVERY, SEND_HZ, ViewEncoder } from '../src/game/realm/wire';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const minutes = Number(arg('minutes', '10'));
const folk = Number(arg('folk', '320'));
const HZ = 20;
const dir = mkdtempSync(join(tmpdir(), 'hm-r2live-'));
const lines: string[] = [];
const start = async (warm: 'all' | 'none') => {
  const storage = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
  const host = await RealmHost.open({ storage, log: (l) => (lines.push(l), /error|adventurers|ready/.test(l) && console.log(l)), warm, hz: HZ, loop: false, folk });
  return { host, stop: async () => (await host.close(), await storage.close()) };
};
const dist = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const q = (f: number) => (s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? 0).toFixed(2);
  return `mean ${(s.reduce((a, b) => a + b, 0) / (s.length || 1)).toFixed(2)}, p50 ${q(0.5)}, p95 ${q(0.95)}, p99 ${q(0.99)}, max ${q(1)} ms`;
};
/** All the gold there is in the realm's hands, and how much of everything else (goods by count). */
function wealth(host: RealmHost): { gold: number; goods: number } {
  const s = host.game.s;
  let gold = 0;
  let goods = 0;
  for (const a of s.agents) {
    gold += a.gold;
    for (const n of Object.values(a.bag)) goods += n;
    goods += Object.keys(a.gear).length;
  }
  for (const o of s.market.orders) o.side === 'buy' ? (gold += o.price * o.qty) : (goods += o.qty);
  goods += s.market.listings.length;
  for (const gd of s.guilds?.list ?? []) gold += gd.bank;
  gold += (s.guilds?.feud?.stake ?? 0) * 2;
  return { gold, goods };
}
/** Where two pieces of JSON differ, whatever the order of their keys (a join writes some again in another one). */
function differs(a: unknown, b: unknown, at: string): string[] {
  if (a === b) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [`${at} ${JSON.stringify(a)} -> ${JSON.stringify(b)}`];
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => differs(x[k], y[k], `${at}.${k}`));
}

try {
  let { host, stop } = await start('all');
  const g = host.game;
  const plan = host.big.plan;
  const woven = plan.regions();
  const grounds = plan.districts().filter((d) => !d.pocket && woven[d.region].woven).sort((a, b) => a.band[0] - b.band[0]);
  const spots = [plan.hub('brindlehollow')!, plan.hub('hollin_cross')!].map((h) => [h.musterX, h.musterY]).concat([grounds[0].centre, grounds[Math.floor(grounds.length / 2)].centre].map((c) => [c[0], c[1]]));
  const views: { pid: string; enc: ViewEncoder; bytes: number; most: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const pid = `p_bench${i}aaaa`;
    const p = await host.join(pid, `Bench ${'ABCD'[i]}`);
    p.xp.combat = xpForLevel(30);
    let at: [number, number] | null = null;
    for (let r = 0; r < 40 && !at; r++) for (let dy = -r; dy <= r && !at; dy++) for (let dx = -r; dx <= r && !at; dx++) if (g.world.walkable(Math.floor(spots[i][0]) + dx, Math.floor(spots[i][1]) + dy)) at = [Math.floor(spots[i][0]) + dx + 0.5, Math.floor(spots[i][1]) + dy + 0.5];
    [p.x, p.y] = at!;
    host.as(pid, () => (g.recalc(), (p.hp = g.stats.maxHp)));
    const enc = new ViewEncoder(g, () => host.siteState(pid), {}, { mirror: () => host.mirrorState(pid), chat: () => host.chatTail(pid) });
    console.log(`${pid}: at ${p.x}, ${p.y} (${g.world.placeName!(p.x, p.y)}), snapshot ${host.as(pid, () => JSON.stringify(enc.snap()).length)} B`);
    views.push({ pid, enc, bytes: 0, most: 0 });
  }
  const homes = views.map((v) => host.as(v.pid, () => [g.p.x, g.p.y]));
  const ticks: number[] = [];
  const sends: number[] = [];
  const turn = (i: number, count: boolean) => {
    const ms = host.tick();
    if (count) ticks.push(ms);
    if (i % (HZ / SEND_HZ)) return;
    const t0 = performance.now();
    for (const v of views) {
      const n = host.as(v.pid, () => JSON.stringify(v.enc.delta(host.takeEvents(v.pid))).length);
      if (count) (v.bytes += n), (v.most = Math.max(v.most, n));
    }
    if (count) sends.push(performance.now() - t0);
    // a stroll now and then, so the ground about them changes
    if (i % (HZ * 20) === 0) views.forEach((v, k) => host.walk(v.pid, homes[k][0] + (((i / HZ) * 7 + k * 5) % 24) - 12, homes[k][1] + (((i / HZ) * 3 + k * 7) % 24) - 12));
    // (nobody dies of the bench)
    for (const v of views) host.as(v.pid, () => (g.p.hp = g.stats.maxHp));
  };
  for (let i = 0; i < 60 * HZ; i++) turn(i, false);
  const steps = Math.round(minutes * 60 * HZ);
  for (let i = 0; i < steps; i++) turn(i, true);
  const st = host.status() as { folk?: unknown };
  console.log(`${minutes} min at ${HZ} Hz, ${folk} adventurers ${JSON.stringify(st.folk)}, ${g.monsters.length} monsters`);
  console.log(`tick: ${dist(ticks)}`);
  console.log(`views of 4 (a send): ${dist(sends)}`);
  for (const v of views) console.log(`${v.pid}: ${(v.bytes / (minutes * 60) / 1000).toFixed(1)} kB/s, largest message ${v.most} B (a keyframe every ${KEY_EVERY})`);
  // saves with the realm going on
  const stretches: number[] = [];
  let i = steps;
  for (let n = 0; n < 5; n++) {
    let done = false;
    const t0 = performance.now();
    const saving = host.save('bench').then(() => (done = true));
    let last = performance.now();
    stretches.push(last - t0);
    while (!done) {
      turn(++i, false);
      await new Promise((r) => setImmediate(r));
      const t = performance.now();
      stretches.push(t - last);
      last = t;
    }
    await saving;
  }
  console.log(`5 saves under way: longest stretch ${Math.max(...stretches).toFixed(0)} ms; the realm's document ${(JSON.stringify(host.realmDoc()).length / 1e6).toFixed(2)} MB`);
  // A stop first books the counter work the adventurers in town still owe (`Folk.payAll`): they trade, craft and hunt a
  // little in `close()`, before its save. So what must come back is the realm as `close()` left it, not as it was before.
  const read = (h: RealmHost) => ({
    agents: h.game.s.agents.map((a) => JSON.stringify([a.id, a.gold, a.bag, a.gear])),
    book: JSON.stringify([h.game.s.market.orders, h.game.s.market.listings]),
    players: views.map((v) => h.as(v.pid, () => JSON.stringify([h.game.p, h.game.actor.mine]))),
  });
  const minted = () => {
    const sum = (o: Record<string, number>) => Object.values(o).reduce((n, v) => n + v, 0);
    return sum(g.s.ledger.goldIn) - sum(g.s.ledger.goldOut) - g.s.market.taxCollected;
  };
  const [running, held, coins] = [read(host), wealth(host), minted()];
  await stop();
  const [closed, before] = [read(host), wealth(host)];
  const settled = closed.agents.filter((a, k) => a !== running.agents[k]).length;
  const stray = before.gold - held.gold - (minted() - coins);
  console.log(`stop: ${settled} adventurers settled what they owed or were traded with, gold ${held.gold.toFixed(2)} -> ${before.gold.toFixed(2)} (${Math.abs(stray) < 0.005 ? 'all of it in the ledger' : `${stray.toFixed(2)} NOT in the ledger`}), goods ${held.goods} -> ${before.goods}`);
  ({ host, stop } = await start('none'));
  for (const v of views) await host.join(v.pid);
  const [back, after] = [read(host), wealth(host)];
  const lost = closed.agents.filter((a, k) => a !== back.agents[k]).length;
  const same = !lost && closed.agents.length === back.agents.length && closed.book === back.book;
  console.log(`restart: gold ${before.gold.toFixed(2)} -> ${after.gold.toFixed(2)}, goods ${before.goods} -> ${after.goods}: ${same ? 'the same' : `DIFFERENT (${lost} adventurers${closed.book === back.book ? '' : ', the book'})`}`);
  const apart = closed.players.flatMap((p, k) => differs(JSON.parse(p), JSON.parse(back.players[k]), views[k].pid));
  console.log(`players: ${apart.length ? `DIFFERENT (${apart.length}: ${apart.slice(0, 8).join('; ')})` : 'the same'}`);
  await stop();
  console.log(`errors logged: ${lines.filter((l) => l.startsWith('error')).length}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
