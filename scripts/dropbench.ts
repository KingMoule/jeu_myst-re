// What the beasts' tables do to the realm: the gate of monster-lore.md's release B (§4.5). One run plays one seed: two days offline in
// steps of three hours (prices are the mean of the second day), then half a minute live, or `--live <hours>`. It measures the tree it is
// run in, so "before" is run in a checkout without the new rows and "after" in one with them; then the two are judged.
//   npx vite-node scripts/dropbench.ts --seed 7 --out before/7.json        (seeds 7 11 23 31 47 59; once more: --seed 7 --live 2 --out before/live.json)
//   npx vite-node scripts/dropbench.ts --judge before after                (exit code 1 when a limit is passed)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BEAST_TUNING } from '../src/data/beastlore';
import { ELITE_CHANCE, ELITE_LOOT } from '../src/data/elites';
import { MAT } from '../src/data/items';
import { MONSTERS, ZONES, monsterStats } from '../src/data/monsters';
import { Game } from '../src/game/game';
import { avgPrice } from '../src/game/market';
import { newGame } from '../src/game/save';

interface Run {
  seed: number;
  live: number;
  price: Record<string, number>;
  monster: number;
  vendor: number;
  purses: number;
  /** By zone: a player's hour there, coin and goods at this run's prices (the model of the plan's §3.6). */
  land: Record<string, number>;
  dropped: Record<string, number>;
}

/** The goods the gate looks at, and those worth a look. */
const GATE = ['ore_iron', 'ore_cobalt', 'herb_rimebell'];
const WATCH = ['essence', ...GATE, 'hide', 'cinder', 'frost_shard', 'soot_scute', 'coil_skin', 'weaver_silk', 'kite_pinion', 'trap_quill', 'trap_mirevole', 'trap_emberpelt', 'leather_miretan', 'leather_smoke', 'log_oak', 'log_ash', 'pot_heal_4', 'mote_bright'];

const opt = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** A kill takes 10 s by the kind's health and 8 s of walking; elites are 1 in 25. */
function landWorth(price: (id: string) => number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const z of ZONES.slice(1)) {
    const kinds = MONSTERS.filter((m) => m.zone === z.id);
    let sum = 0;
    for (const def of kinds) {
      let goods = 0;
      def.drops.forEach((d, i) => {
        const qty = (d.min + d.max) / 2;
        // (one player's elite: every row sure at twice its most, or release B's rule)
        const elite = i === 0 || !BEAST_TUNING.eliteRow ? d.max * ELITE_LOOT.matMul : Math.min(1, d.chance * BEAST_TUNING.eliteRow) * qty;
        goods += (d.chance * qty + ELITE_CHANCE * elite) * price(d.id);
      });
      const coin = monsterStats(z.minLevel + def.levelOffset, def).gold;
      sum += (3600 / (10 * def.hpMul + 8)) * (coin + goods);
    }
    out[z.name] = sum / kinds.length;
  }
  return out;
}

function run(seed0: number, live: number): Run {
  let seed = seed0;
  const RealDate = Date;
  const FIXED = 1797000000000;
  (globalThis as any).Date = class extends RealDate {
    constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
    static now() { return FIXED; }
  };
  Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
  const g = new Game(newGame('Balance'), seed0);
  const dropped: Record<string, number> = {};
  const sim = g.sim as any;
  const real = sim.rewardAgentKill.bind(sim);
  sim.rewardAgentKill = (a: any, ...r: any[]) => {
    const was = { ...a.bag };
    real(a, ...r);
    for (const d of r[3]) if ((a.bag[d.id] ?? 0) > (was[d.id] ?? 0)) dropped[d.id] = (dropped[d.id] ?? 0) + a.bag[d.id] - (was[d.id] ?? 0);
  };
  const seen: Record<string, number[]> = {};
  const look = () => { for (const id of Object.keys(MAT)) (seen[id] ??= []).push(avgPrice(g.s.market, id, g.now, 7200)); };
  for (let i = 0; i < 16; i++) {
    g.sim.catchUp(3 * 3600);
    if (i >= 8) look();
  }
  if (live) {
    for (const k of Object.keys(seen)) delete seen[k];
    for (const k of Object.keys(dropped)) delete dropped[k];
    for (let i = 0; i < live * 72000; i++) g.update(0.05);
    look();
  } else for (let i = 0; i < 900; i++) g.update(1 / 30);
  const price = Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.reduce((s, x) => s + x, 0) / v.length]));
  const gold = g.s.ledger.goldIn as Record<string, number>;
  return {
    seed: seed0, live, price, dropped,
    monster: gold['monster gold'] ?? 0,
    vendor: gold.vendor ?? 0,
    purses: g.s.agents.reduce((s, a) => s + a.gold, 0),
    land: landWorth((id) => price[id] || MAT[id].baseValue),
  };
}

const mean = (rs: Run[], f: (r: Run) => number) => rs.reduce((s, r) => s + f(r), 0) / Math.max(1, rs.length);
const pct = (a: number, b: number) => `${b >= a ? '+' : ''}${((b / a - 1) * 100).toFixed(1)}%`;

/** The limits of §4.5, held by the six offline seeds. The live pair is one seed: printed, to be read. */
function judge(dirA: string, dirB: string): boolean {
  const read = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Run);
  const all = [read(dirA), read(dirB)];
  let good = true;
  const say = (ok: boolean, text: string) => { good &&= ok; console.log(`${ok ? 'ok  ' : 'OVER'} ${text}`); };
  for (const live of [false, true]) {
    const [a, b] = all.map((rs) => rs.filter((r) => !!r.live === live));
    if (!a.length || !b.length) { say(false, `no ${live ? 'live' : 'offline'} runs on both sides`); continue; }
    const seeds = (rs: Run[]) => rs.map((r) => r.seed).sort((x, y) => x - y).join(' ');
    say(seeds(a) === seeds(b) && (live || a.length >= 6), `${live ? 'live' : 'offline'}: seeds ${seeds(a)} | ${seeds(b)}`);
    const hold = (ok: boolean, text: string) => (live ? console.log(`     ${text}`) : say(ok, text));
    for (const r of b) hold(r.price.essence >= 14 && r.price.essence <= 45, `  essence, seed ${r.seed}: ${a.find((o) => o.seed === r.seed)?.price.essence.toFixed(1)} > ${r.price.essence.toFixed(1)} (14 to 45)`);
    for (const id of GATE) {
      const [x, y] = [mean(a, (r) => r.price[id]), mean(b, (r) => r.price[id])];
      hold(y >= 0.7 * x, `  ${id}: ${x.toFixed(1)} > ${y.toFixed(1)} (70% or more)`);
    }
    for (const k of ['monster', 'vendor'] as const) {
      const [x, y] = [mean(a, (r) => r[k]), mean(b, (r) => r[k])];
      hold(Math.abs(y / x - 1) <= 0.05, `  ${k} gold: ${Math.round(x)} > ${Math.round(y)} ${pct(x, y)} (within 5%)`);
    }
    for (const z of Object.keys(a[0].land)) {
      const [x, y] = [mean(a, (r) => r.land[z]), mean(b, (r) => r.land[z])];
      hold(y <= 1.15 * x, `  an hour in ${z}: ${Math.round(x)} > ${Math.round(y)} ${pct(x, y)} (+15% at most)`);
    }
    for (const id of WATCH) console.log(`     ${id.padEnd(16)} base ${String(MAT[id].baseValue).padStart(4)}  ${mean(a, (r) => r.price[id]).toFixed(1).padStart(7)} > ${mean(b, (r) => r.price[id]).toFixed(1).padStart(7)}`);
  }
  return good;
}

const j = process.argv.indexOf('--judge');
if (j >= 0) process.exitCode = judge(process.argv[j + 1], process.argv[j + 2]) ? 0 : 1;
else {
  const r = run(Number(opt('--seed') ?? 7), Number(opt('--live') ?? 0));
  const out = opt('--out');
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(r));
  }
  console.log(`seed ${r.seed}${r.live ? ` live ${r.live} h` : ''}: monster ${Math.round(r.monster)} vendor ${Math.round(r.vendor)} purses ${Math.round(r.purses)}`);
  console.log('  ' + WATCH.map((id) => `${id} ${r.price[id].toFixed(1)}`).join(', '));
  console.log('  ' + Object.entries(r.land).map(([z, v]) => `${z} ${Math.round(v)} g/h`).join(', '));
}
