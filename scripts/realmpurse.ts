// The shared realm's gold (docs/design/realm-purse.md): a real host with no socket and no port, nobody about, its data in a
// temporary folder, the wall clock pinned. Prints at each mark: gold in and out by source, purses, prices against worth, what
// a player of level 5, 20 and 50 earns and pays.
//   npx vite-node scripts/realmpurse.ts [--seed 7] [--marks 24,72,168] [--folk 1000] [--hz 0.2] [--rules '{"part":0.5}' | --rules off] [--dir <folder>]
// --seed: the adventurers and their luck; the map is the realm's own. --dir: the realm is kept there, and the next run goes on
// from it (a week in parts; a state of the rules before, opened under new ones). --goods: which goods, too. --player: one stands in the town.
// Also: the share of minutes a beginner finds too few of a good for sale at 1.5x its worth, and the lines heard about homes.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RNG } from '../src/core/rng';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { MAT, MATERIALS, NODE_DEFS } from '../src/data/items';
import { BANK } from '../src/data/chatbank';
import { CHAT } from '../src/data/names';
import { MONSTERS, monsterStats } from '../src/data/monsters';
import { levelForXp } from '../src/data/skills';
import { ledgerTotals, moneySupply } from '../src/game/history';
import type { ChatMsg } from '../src/game/game';
import { avgPrice, ordersFor } from '../src/game/market';
import { realm2Realm } from '../src/game/realm/bigworld';
import { GATHER_SKILLS, Sim, absentGoods, vendorFloor } from '../src/game/sim';
import { vendorWatch } from '../src/game/vendorglut';

const opt = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const seed = Number(opt('seed', '7'));
const marks = opt('marks', '24,72,168').split(',').map(Number);
const hz = Number(opt('hz', '0.2'));
const rules = opt('rules', '');

const kept = opt('dir', '');
const dir = kept || mkdtempSync(join(tmpdir(), 'hm-purse-'));
mkdirSync(dir, { recursive: true });
const meta = join(dir, 'purse.json');
/** What the state does not hold: the clock, the hours run and what the store has paid. */
const run = existsSync(meta)
  ? (JSON.parse(readFileSync(meta, 'utf8')) as { wall: number; h: number; vend: { gear: number; goods: number }; byGood: Record<string, number> })
  : { wall: new Date(2026, 11, 22, 20, 0, 0).getTime(), h: 0, vend: { gear: 0, goods: 0 }, byGood: {} };
const { vend, byGood } = run;
let wall = run.wall;
Date.now = () => wall;
let mr = seed;
Math.random = () => (mr = (mr * 1103515245 + 12345) & 0x7fffffff) / 0x80000000;

// the adventurers' dice are the seed's, from the first of them on
const people = Sim.prototype.people;
Sim.prototype.people = function (this: Sim) {
  this.r = new RNG((seed * 2654435761) >>> 0);
  this.g.r = new RNG((seed * 40503 + 1) >>> 0);
  people.call(this);
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const q = (s: number[], f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? 0;
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
let errors = 0;

try {
  const storage = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
  const config = realm2Realm();
  if (rules) config.pop = { ...config.pop, homes: rules === 'off' ? undefined : { ...config.pop.homes!, ...JSON.parse(rules) } };
  const host = await RealmHost.open({ storage, config, log: (l) => (/^error/.test(l) && (errors++ < 5) && console.log(l), undefined), warm: 'none', hz, loop: false, folk: Number(opt('folk', '1000')) });
  if (process.argv.includes('--player')) await host.join('00000000-0000-4000-8000-0000000000aa', 'Wick');
  const g = host.game;
  const m = g.s.market;
  const absent = absentGoods(g)!;
  const goods = MATERIALS.filter((x) => !absent.has(x.id));
  vendorWatch.sold = (k, _n, v) => (MAT[k] ? ((vend.goods += v), (byGood[k] = (byGood[k] ?? 0) + v)) : (vend.gear += v));

  const kit: [string, number][] = [['fish_minnow', 5], ['food_minnow', 8], ['food_trout', 8], ['food_rootstew', 2], ['pot_heal_1', 2], ['pot_heal_2', 2], ['kit_mend_1', 1], ['kit_mend_2', 1], ['bar_copper', 2], ['bar_iron', 1], ['pot_quillguard', 1], ['pot_wrath', 1], ['plank_pine', 3], ['herb_dawnpetal', 2]];
  const short: Record<string, number> = {};
  const none: Record<string, number> = {};
  let mins = 0;
  const shelf = () => {
    mins++;
    for (const [id, n] of kit) {
      const asks = ordersFor(m, id).filter((o) => o.side === 'sell');
      if (!asks.length) none[id] = (none[id] ?? 0) + 1;
      if (sum(asks.filter((o) => o.price <= MAT[id].baseValue * 1.5).map((o) => o.qty)) < n) short[id] = (short[id] ?? 0) + 1;
    }
  };
  const heard: Record<string, number> = {};
  const lines = ['homeUp', 'homeWork', 'household'].map((k) => [k, [...CHAT[k as 'homeUp'], ...BANK[k as 'homeUp']!].map((t) => t.split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0])] as const);
  g.on('chat', (c: ChatMsg) => {
    for (const [k, l] of lines) if (c.from && l.some((t) => c.text.includes(t))) heard[k] = (heard[k] ?? 0) + 1;
    if (c.from) heard.all = (heard.all ?? 0) + 1;
  });

  const mark = (h: number, ms: number) => {
    const L = g.s.ledger;
    const T = ledgerTotals(g.s);
    const row = (o: Record<string, number>, t: number) => Object.entries(o).filter(([, v]) => v > t * 0.004).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / 1000)}k`).join(', ');
    const purses = g.s.agents.map((a) => a.gold).sort((a, b) => a - b);
    const all = sum(purses);
    const price = (id: string, w = 7200) => (m.history[id]?.length ? avgPrice(m, id, g.now, w) : MAT[id].baseValue);
    const ratios = goods.filter((x) => m.history[x.id]?.length).map((x) => price(x.id) / x.baseValue).sort((a, b) => a - b);
    const byP: Record<string, number[]> = {};
    for (const a of g.s.agents) (byP[a.personality] ??= []).push(a.gold);
    const out: Record<string, unknown> = {
      seed, h, folk: g.s.agents.length, online: g.sim.onlineCount(), ms: Math.round(ms),
      in: Math.round(T.gin), out: Math.round(T.gout), supply: Math.round(moneySupply(g.s, g)),
      med: Math.round(q(purses, 0.5)), p90: Math.round(q(purses, 0.9)), p99: Math.round(q(purses, 0.99)), top10: r2(sum(purses.slice(Math.floor(purses.length * 0.9))) / all),
      hi: ratios.filter((x) => x > 2.7).length, lo: ratios.filter((x) => x < 0.45).length, mid: ratios.filter((x) => x >= 0.6 && x <= 1.7).length, of: ratios.length, medRatio: r2(q(ratios, 0.5)),
      vendGear: Math.round(vend.gear), vendGoods: Math.round(vend.goods), orders: m.orders.length, listings: m.listings.length, errors,
    };
    for (const lvl of [5, 20, 50]) {
      const tier = Math.min(4, 1 + Math.floor(lvl / 15));
      const raws = GATHER_SKILLS.map((s) => {
        const n = NODE_DEFS.filter((d) => d.skill === s && d.level <= lvl).pop()!;
        return (3600 / (n.time + 1.2)) * 0.7 * Math.max(price(n.yields) * 0.96, vendorFloor(n.yields));
      }).sort((a, b) => a - b);
      const beasts = MONSTERS.filter((d) => d.zone > 0).map((d) => d).slice(0, 40);
      const drops = beasts.flatMap((d) => d.drops.filter((x) => !(x as { own?: true }).own && MAT[x.id]).map((x) => x.chance * ((x.min + x.max) / 2) * Math.max(price(x.id) * 0.96, vendorFloor(x.id))));
      const basket = [[`food_${['minnow', 'trout', 'pike', 'glow'][tier - 1]}`, 8], [`pot_heal_${tier}`, 2]] as [string, number][];
      const cost = sum(basket.map(([id, n]) => price(id) * n));
      const base = sum(basket.map(([id, n]) => MAT[id].baseValue * n));
      const gear = m.listings.filter((l) => l.item.ilvl <= lvl && l.item.ilvl > lvl - 8).map((l) => l.price).sort((a, b) => a - b);
      out[`L${lvl}`] = { gather: Math.round(sum(raws) / raws.length), best: Math.round(raws.at(-1)!), kill60: Math.round(monsterStats(lvl, beasts[0]).gold * 60), drops: r1(sum(drops) / beasts.length), basket: r1(cost), ofWorth: r2(cost / base), gear: Math.round(q(gear, 0.5)), gears: gear.length };
    }
    console.log(JSON.stringify(out));
    console.log(`  in: ${row(L.goldIn, T.gin)}\n  out: ${row({ ...L.goldOut, tax: m.taxCollected }, T.gout)}`);
    if (L.matOut || L.matIn) console.log(`  goods out: ${row(L.matOut ?? {}, 0)}; goods in: ${row(L.matIn ?? {}, 0)}`);
    console.log(`  purse by calling: ${Object.entries(byP).map(([k, v]) => `${k} ${v.length}: ${Math.round(q(v.sort((a, b) => a - b), 0.5))}/${Math.round(q(v, 0.9))}`).join(', ')}`);
    if (mins) console.log(`  short (none at all), % of ${mins} minutes: ${kit.map(([id]) => `${id} ${Math.round(((short[id] ?? 0) / mins) * 100)} (${Math.round(((none[id] ?? 0) / mins) * 100)})`).join(', ')}\n  heard: ${Object.entries(heard).map(([k, n]) => `${k} ${n}`).join(', ')}`);
    if (process.argv.includes('--goods')) {
      const list = (f: (r: number) => boolean) => goods.filter((x) => m.history[x.id]?.length && f(price(x.id) / x.baseValue)).map((x) => x.id).join(' ');
      console.log(`  high: ${list((r) => r > 2.7)}\n  low: ${list((r) => r < 0.45)}`);
      console.log(`  vendored: ${Object.entries(byGood).sort((a, b) => b[1] - a[1]).slice(0, 24).map(([k, v]) => `${k} ${Math.round(v / 1000)}k`).join(', ')}`);
      const lv = g.s.agents.map((a) => levelForXp(a.xp.combat)).sort((a, b) => a - b);
      console.log(`  combat levels ${[0.25, 0.5, 0.75, 0.9].map((f) => q(lv, f)).join(' ')}`);
    }
  };

  const ticks: number[] = [];
  const t0 = performance.now();
  let h = run.h;
  mark(h, 0);
  for (const at of marks) {
    for (; h < at; h++)
      for (let i = 0; i < 3600 * hz; i++) {
        wall += 1000 / hz;
        const t = host.tick();
        if (i % Math.round(60 * hz) === 0) shelf();
        if (at === marks.at(-1)) ticks.push(t);
      }
    mark(at, performance.now() - t0);
  }
  ticks.sort((a, b) => a - b);
  console.log(`  tick (${1 / hz} s steps): mean ${r2(sum(ticks) / ticks.length)} p50 ${r2(q(ticks, 0.5))} p95 ${r2(q(ticks, 0.95))} p99 ${r2(q(ticks, 0.99))} ms; ${process.memoryUsage().rss >> 20} MB rss`);
  await host.close();
  await storage.close();
  writeFileSync(meta, JSON.stringify({ ...run, wall, h }));
} finally {
  if (!kept) rmSync(dir, { recursive: true, force: true });
}
