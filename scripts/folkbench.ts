// Y (docs/design/r2-live.md §13): what a number of adventurers costs a realm, and how their market fares. A real host with
// no socket and no port; its data folder is a temporary one; the wall clock is pinned (their hours go by it).
//   npx vite-node scripts/folkbench.ts tick [--folk 320] [--minutes 10] [--hour 20]   the tick, views, save, memory, crowds
//   npx vite-node scripts/folkbench.ts econ [--folk 320] [--hours 10] [--settle 4]    the market with nobody about (1 Hz)
//   --start <n>: peopled with n first, then opened again with --folk (a realm that grows)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { MATERIALS } from '../src/data/items';
import type { Recipe } from '../src/data/recipes';
import { levelForXp, xpForLevel } from '../src/data/skills';
import { avgPrice, bestAsk, bestBid } from '../src/game/market';
import { vendorWatch } from '../src/game/vendorglut';
import { SEND_HZ, ViewEncoder } from '../src/game/realm/wire';

const mode = process.argv[2] === 'econ' ? 'econ' : 'tick';
const arg = (k: string, d: number) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};
const folk = arg('folk', 320);
const HZ = mode === 'tick' ? 20 : 1;
setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;
const mb = () => (gc(), Math.round(process.memoryUsage().heapUsed / 1048576));
let wall = new Date(2026, 11, 22, arg('hour', 20), 0, 0).getTime();
Date.now = () => wall;

const dir = mkdtempSync(join(tmpdir(), 'hm-folk-'));
const lines: string[] = [];
const start = async (n: number) => {
  const storage = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
  const host = await RealmHost.open({ storage, log: (l) => (lines.push(l), /error|adventurers|ready/.test(l) && console.log(l)), warm: mode === 'tick' ? 'all' : 'none', hz: HZ, loop: false, folk: n });
  return { host, stop: async () => (await host.close(), await storage.close()) };
};
const dist = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const q = (f: number) => (s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? 0).toFixed(2);
  return `mean ${(s.reduce((a, b) => a + b, 0) / (s.length || 1)).toFixed(2)}, p50 ${q(0.5)}, p95 ${q(0.95)}, p99 ${q(0.99)}, max ${q(1)}`;
};

/** Four players: at the town's middle, at the first hub's muster, on the lowest ground and on a middling one. */
async function ticks(host: RealmHost) {
  const g = host.game;
  const plan = host.big.plan;
  const grounds = plan.districts().filter((d) => !d.pocket && plan.regions()[d.region].woven).sort((a, b) => a.band[0] - b.band[0]);
  const hub = plan.hub('brindlehollow')!;
  const road = plan.hub('hollin_cross')!;
  const spots: [string, number, number][] = [['town', hub.x, hub.y + 6], ['road', road.musterX, road.musterY], ['low ground', ...grounds[0].centre], ['middle ground', ...grounds[grounds.length >> 1].centre]];
  const views = [];
  for (const [i, [name, sx, sy]] of spots.entries()) {
    const pid = `p_bench${i}aaaa`;
    const p = await host.join(pid, `Bench ${'ABCD'[i]}`);
    p.xp.combat = xpForLevel(30);
    let at: [number, number] | null = null;
    for (let r = 0; r < 40 && !at; r++) for (let dy = -r; dy <= r && !at; dy++) for (let dx = -r; dx <= r && !at; dx++) if (g.world.walkable(Math.floor(sx) + dx, Math.floor(sy) + dy)) at = [Math.floor(sx) + dx + 0.5, Math.floor(sy) + dy + 0.5];
    [p.x, p.y] = at!;
    host.as(pid, () => (g.recalc(), (p.hp = g.stats.maxHp)));
    const enc = new ViewEncoder(g, () => host.siteState(pid), {}, { mirror: () => host.mirrorState(pid), chat: () => host.chatTail(pid) });
    const snap = host.as(pid, () => JSON.stringify(enc.snap()));
    console.log(`${name}: ${g.world.placeName!(p.x, p.y)}, snapshot ${Math.round(snap.length / 1000)} kB (${Math.round(gzipSync(snap).length / 1000)} kB packed)`);
    views.push({ name, pid, p, enc, home: at!, bytes: 0, view: [] as number[], screen: [] as number[], full: 0 });
  }
  const ms: number[] = [];
  const sends: number[] = [];
  let at = 0;
  const turn = (count: boolean) => {
    const i = at++;
    wall += 1000 / HZ;
    const t = host.tick();
    if (count) ms.push(t);
    if (i % (HZ / SEND_HZ)) return;
    const t0 = performance.now();
    for (const v of views) {
      const n = host.as(v.pid, () => JSON.stringify(v.enc.delta(host.takeEvents(v.pid))).length);
      if (count) v.bytes += n;
    }
    if (count) sends.push(performance.now() - t0);
    if (i % (HZ * 20) === 0) views.forEach((v, k) => host.walk(v.pid, v.home[0] + (((i / HZ) * 7 + k * 5) % 24) - 12, v.home[1] + (((i / HZ) * 3 + k * 7) % 24) - 12));
    for (const v of views) host.as(v.pid, () => (g.p.hp = g.stats.maxHp));
    if (count && i % (HZ * 5) === 0)
      for (const v of views) {
        const near = (rx: number, ry: number) => g.sim.online().filter((a) => g.sim.folk!.live(a) && Math.abs(a.x - v.p.x) <= rx && Math.abs(a.y - v.p.y) <= ry).length;
        v.view.push(near(48, 48));
        v.screen.push(near(20, 12));
      }
  };
  for (let i = 0; i < 180 * HZ; i++) turn(false);
  const minutes = arg('minutes', 10);
  for (let i = 0; i < minutes * 60 * HZ; i++) turn(true);
  console.log(`tick: ${dist(ms)} ms (${JSON.stringify(host.status().folk)}, ${g.monsters.length} monsters)`);
  console.log(`views of 4 (a send): ${dist(sends)} ms`);
  for (const v of views) console.log(`${v.name}: ${(v.bytes / (minutes * 60) / 1000).toFixed(1)} kB/s; adventurers within 48 tiles ${dist(v.view)}; on screen ${dist(v.screen)}`);
  console.log(`heap ${mb()} MB`);
  const stretches: number[] = [];
  const whole: number[] = [];
  for (let n = 0; n < 5; n++) {
    let done = false;
    const t0 = performance.now();
    const saving = host.save('bench').then(() => (done = true));
    let last = performance.now();
    stretches.push(last - t0);
    while (!done) {
      turn(false);
      await new Promise((r) => setImmediate(r));
      const t = performance.now();
      stretches.push(t - last);
      last = t;
    }
    await saving;
    whole.push(performance.now() - t0);
  }
  const doc = JSON.stringify(host.realmDoc());
  console.log(`save: longest stretch ${Math.max(...stretches).toFixed(0)} ms, whole ${dist(whole)} ms; ${(doc.length / 1e6).toFixed(2)} MB (${(gzipSync(doc).length / 1e6).toFixed(2)} packed)`);
}

/** The market over some hours, by good and in all. */
function econ(host: RealmHost) {
  const g = host.game;
  const m = g.s.market;
  type Row = { sold: number; value: number; vend: number; made: number; used: number };
  const rows = new Map<string, Row>(MATERIALS.map((x) => [x.id, { sold: 0, value: 0, vend: 0, made: 0, used: 0 }]));
  const trade = g.settlement.onTrade!;
  g.settlement.onTrade = (mat, p, q, b, s) => {
    const r = rows.get(mat)!;
    r.sold += q;
    r.value += p * q;
    trade(mat, p, q, b, s);
  };
  vendorWatch.sold = (mat, q, v) => void (rows.has(mat) ? (rows.get(mat)!.vend += q) : (gearVend.g += v), (gearVend.all += v));
  const sim = g.sim as unknown as Record<'craftOnce' | 'craftMany', (a: unknown, r: Recipe, k?: number) => void>;
  const gearVend = { g: 0, all: 0 };
  const pieces = { n: 0 };
  const deep = { on: false };
  for (const fn of ['craftOnce', 'craftMany'] as const) {
    const was = sim[fn].bind(sim);
    sim[fn] = (a, r, k = 1) => {
      if (!deep.on) {
        if (r.outMat) rows.get(r.outMat.id)!.made += r.outMat.qty * k;
        else pieces.n += k;
        for (const i of r.inputs) rows.get(i.id)!.used += i.qty * k;
      }
      const d = deep.on;
      deep.on = true;
      was(a, r, k);
      deep.on = d;
    };
  }
  const run = (h: number) => {
    for (let i = 0; i < h * 3600; i++) (wall += 1000), host.tick();
  };
  const stock = () => {
    const out: Record<string, number> = {};
    for (const a of g.s.agents) for (const [k, n] of Object.entries(a.bag)) out[k] = (out[k] ?? 0) + n;
    for (const o of m.orders) if (o.side === 'sell') out[o.mat] = (out[o.mat] ?? 0) + o.qty;
    return out;
  };
  const gold = () => g.s.agents.reduce((s, a) => s + a.gold, 0) + m.orders.reduce((s, o) => s + (o.side === 'buy' ? o.price * o.qty : 0), 0);
  run(arg('settle', 4));
  for (const r of rows.values()) Object.assign(r, { sold: 0, value: 0, vend: 0, made: 0, used: 0 });
  pieces.n = gearVend.g = gearVend.all = 0;
  const L0 = structuredClone(g.s.ledger);
  const [s0, gold0] = [stock(), gold()];
  const p0 = new Map(MATERIALS.map((x) => [x.id, avgPrice(m, x.id, g.now, 3600)]));
  const [tax0, posted0] = [m.taxCollected, structuredClone(g.s.contracts.needs)];
  const hours = arg('hours', 10);
  const t0 = performance.now();
  let onl = 0;
  for (let h = 0; h < hours; h++) {
    run(1);
    onl += g.sim.onlineCount();
    const o = m.orders;
    console.log(`  h${h + 1}: ${g.s.agents.length} (${g.sim.onlineCount()} online), orders ${o.filter((x) => x.side === 'buy').length} buy ${o.filter((x) => x.side === 'sell').length} sell, listings ${m.listings.length}, gold ${Math.round(gold())}`);
  }
  const s1 = stock();
  const per = (n: number) => n / hours;
  console.log(`${hours} h in ${((performance.now() - t0) / 1000).toFixed(0)} s; mean online ${(onl / hours).toFixed(0)}`);
  for (const [k, now, was] of [['in', g.s.ledger.goldIn, L0.goldIn], ['out', g.s.ledger.goldOut, L0.goldOut]] as const)
    console.log(`gold ${k} per head online and hour: ${Object.keys(now).map((r) => [r, ((now[r] ?? 0) - (was[r] ?? 0)) / onl] as const).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).map(([r, v]) => `${r} ${v.toFixed(1)}`).join(', ')}`);
  const golds = g.s.agents.map((a) => a.gold).sort((a, b) => a - b);
  console.log(`gold ${Math.round(gold0)} -> ${Math.round(gold())} (tax ${Math.round(m.taxCollected - tax0)}); a purse: median ${Math.round(golds[golds.length >> 1])}, p90 ${Math.round(golds[Math.floor(golds.length * 0.9)])}`);
  const N = g.s.contracts.needs!;
  console.log(`needs a h: posted ${per(N.posted - posted0!.posted).toFixed(1)}, filled ${per(N.bySim - posted0!.bySim).toFixed(1)}, expired ${per(N.expired - posted0!.expired).toFixed(1)}, withdrawn ${per(N.gone - posted0!.gone).toFixed(1)}`);
  const pieceStock = m.listings.length;
  console.log(`vendor's gold for gear ${((100 * gearVend.g) / (gearVend.all || 1)).toFixed(0)} %; gear made ${per(pieces.n).toFixed(0)} a h, listed ${pieceStock}`);
  let [val, vend, spreads] = [0, 0, [] as number[]];
  const table = MATERIALS.map((x) => {
    const r = rows.get(x.id)!;
    val += r.value;
    vend += r.vend * x.baseValue * 0.35;
    const [b, a] = [bestBid(m, x.id), bestAsk(m, x.id)];
    if (b && a) spreads.push((a.price - b.price) / ((a.price + b.price) / 2));
    const q = (side: string) => m.orders.reduce((s, o) => s + (o.mat === x.id && o.side === side ? o.qty : 0), 0);
    return { id: x.id, base: x.baseValue, p0: p0.get(x.id)!, p1: avgPrice(m, x.id, g.now, 3600), r, asks: q('sell'), bids: q('buy'), a: a?.price, b: b?.price, s0: s0[x.id] ?? 0, s1: s1[x.id] ?? 0 };
  });
  spreads.sort((a, b) => a - b);
  console.log(`traded ${Math.round(per(val))} g a h (${(val / onl).toFixed(0)} a head), vendored ~${Math.round(per(vend))} g a h; spread median ${((spreads[spreads.length >> 1] ?? 0) * 100).toFixed(0)} % over ${spreads.length} goods`);
  const list = (t: string, f: (x: (typeof table)[number]) => boolean, s: (x: (typeof table)[number]) => string = (x) => x.id) => {
    const l = table.filter(f);
    console.log(`${t} (${l.length}): ${l.map(s).join(', ')}`);
  };
  list('asked for, never sold', (x) => x.r.sold === 0 && x.bids > 0, (x) => `${x.id} ${x.bids}`);
  list('on the book, never bought', (x) => x.r.sold === 0 && x.asks > 0, (x) => `${x.id} ${x.asks}`);
  list('mostly to the vendor', (x) => x.r.vend > 3 * x.r.sold && x.r.vend * x.base > 50 * hours);
  if (process.argv.includes('--table')) {
    console.log('good | base p0 p1 | bid ask | bids asks | sold vend made used (a h) | stock');
    for (const x of table.sort((a, b) => b.r.value + b.r.vend * b.base * 0.35 - a.r.value - a.r.vend * a.base * 0.35))
      console.log(`${x.id} | ${x.base} ${x.p0.toFixed(1)} ${x.p1.toFixed(1)} | ${x.b?.toFixed(1) ?? '-'} ${x.a?.toFixed(1) ?? '-'} | ${x.bids} ${x.asks} | ${per(x.r.sold).toFixed(0)} ${per(x.r.vend).toFixed(0)} ${per(x.r.made).toFixed(0)} ${per(x.r.used).toFixed(0)} | ${x.s0} ${x.s1}`);
  }
  const lv = g.s.agents.map((a) => levelForXp(a.xp.combat)).sort((a, b) => a - b);
  console.log(`combat levels: quartiles ${[0.25, 0.5, 0.75].map((f) => lv[Math.floor(lv.length * f)]).join(' ')}`);
}

try {
  const first = arg('start', 0);
  if (first) await (await start(first)).stop();
  const { host, stop } = await start(folk);
  console.log(`${folk} adventurers: booted in ${(host.status().boot.ms / 1000).toFixed(1)} s, heap ${mb()} MB`);
  if (mode === 'tick') await ticks(host);
  else econ(host);
  await stop();
  console.log(`errors logged: ${lines.filter((l) => l.startsWith('error')).length}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
