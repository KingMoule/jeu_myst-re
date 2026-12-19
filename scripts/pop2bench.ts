// Population 2.0 R2.1 bench (docs/design/population2.md §12): seed a big population on the solo map with the scale
// path on (`RealmConfig.pop.lod.on`: every online adventurer is T2, stepped round-robin), settle it, then time the
// live tick. Run: npx vite-node scripts/pop2bench.ts [--n 16000] [--ticks 2400] [--settle 1800] [--hour 20]
// Prints seeding time, settle (catch-up) time, the online count, and Game.update / Sim.update mean, p95, p99, max.
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { soloRealm, type RealmConfig } from '../src/game/realm';

const opt = (name: string, def: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
};
const N = Number(opt('--n', '16000'));
const TICKS = Number(opt('--ticks', '2400'));
const SETTLE = Number(opt('--settle', '1200'));
// the realm's wall clock hour (the online wave peaks at 20:00)
const HOUR = Number(opt('--hour', '20'));
let seed = 12345;
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
// a fixed wall clock at that hour (the realm's online wave reads it while seeding, too)
const clock = new Date(2026, 11, 19, HOUR, 0, 0).getTime();
const RealDate = Date;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) {
    if (a.length) super(...(a as []));
    else super(clock);
  }
  static now() {
    return clock;
  }
};

const solo = soloRealm();
const cfg: RealmConfig = { ...solo, id: 'pop2bench', pop: { ...solo.pop, cap: N, p0: N, lod: { ...solo.pop.lod, on: true } } };
const s = newGame('Bench');
let t = performance.now();
const g = new Game(s, 7, cfg);
const seedMs = performance.now() - t;
g.wallClock = () => clock + g.now * 1000;
t = performance.now();
if (SETTLE > 0) g.sim.catchUp(SETTLE, { step: 120 });
const settleMs = performance.now() - t;
const online = () => g.s.agents.filter((a) => a.online).length;
// --online <share>: log adventurers in or out (realm order, every k-th) until that share is online (population2.md
// §2: 9,600 of 16,000 at the evening peak); 0 keeps the settled count
const SHARE = Number(opt('--online', '0.6'));
if (SHARE > 0) {
  const want = Math.round(SHARE * g.s.agents.length);
  const flip = (on: boolean) => {
    const pool = g.s.agents.filter((a) => a.online !== on);
    const need = Math.abs(want - online());
    const step = pool.length / Math.max(1, need);
    for (let i = 0; i < need && i * step < pool.length; i++) {
      const a = pool[Math.floor(i * step)];
      g.sim.setOnline(a, on);
      g.sim.schedule(a, g.now + (on ? a.sessionLen : a.gapLen) * (0.2 + 0.8 * ((i * 0.618) % 1)));
    }
  };
  flip(online() < want);
}
console.log(`seed ${N}: ${seedMs.toFixed(0)} ms (${((seedMs * 1000) / N).toFixed(1)} us each); settle ${SETTLE} s: ${settleMs.toFixed(0)} ms; online ${online()} / ${g.s.agents.length}`);
// warm the JIT, then measure
for (let i = 0; i < 200; i++) g.update(0.05);
const tick: number[] = [];
const sim: number[] = [];
const simUpdate = g.sim.update.bind(g.sim);
let simMs = 0;
g.sim.update = (dt: number) => {
  const t0 = performance.now();
  simUpdate(dt);
  simMs = performance.now() - t0;
};
// --prof <file.cpuprofile>: the V8 CPU profile of the measured ticks only
const profFile = opt('--prof', '');
const inspector = profFile ? await import('node:inspector') : null;
const session = inspector ? new inspector.Session() : null;
const post = (m: string, p?: object) => new Promise<any>((ok, ko) => session!.post(m, p ?? {}, (e: Error | null, r: any) => (e ? ko(e) : ok(r))));
if (session) {
  session.connect();
  await post('Profiler.enable');
  await post('Profiler.start');
}
for (let i = 0; i < TICKS; i++) {
  const t0 = performance.now();
  g.update(0.05);
  tick.push(performance.now() - t0);
  sim.push(simMs);
}
if (session) {
  const { profile } = await post('Profiler.stop');
  (await import('node:fs')).writeFileSync(profFile, JSON.stringify(profile));
}
const stat = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  return `mean ${(v.reduce((x, y) => x + y, 0) / v.length).toFixed(2)} p95 ${q(0.95).toFixed(2)} p99 ${q(0.99).toFixed(2)} max ${v[v.length - 1].toFixed(2)} ms`;
};
console.log(`tick (Game.update 50 ms, ${TICKS} ticks): ${stat(tick)}`);
console.log(`sim  (Sim.update):                  ${stat(sim)}`);
console.log(`orders ${g.s.market.orders.length} listings ${g.s.market.listings.length}; online ${online()} / ${g.s.agents.length}; heap ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB`);
