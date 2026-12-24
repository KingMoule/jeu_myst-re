/**
 * The release gate of the item book (docs/design/items2.md §6): what the adventurers really do with its goods. About a
 * minute a run. A run counts, once the realm has warmed up: every row made a day (none may stay at zero), what became of
 * each good (made or found, sold, on the board unsold, poured into the shop), and what the older rows made and the older
 * skills earned, to lay beside a run with the book shut.
 *   npx vite-node scripts/itemgate.ts [--realm] [--old] [--seed 7] [--warm 24] [--hours 48] [--out run.json]
 *   npx vite-node scripts/itemgate.ts --compare new.json old.json      (means of several: a.json,b.json c.json,d.json)
 * --old: with the shelves empty. --realm: the shared realm's own host, 1000 adventurers, no socket, no port.
 */
import './lib/nobook';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RNG } from '../src/core/rng';
import { BOOK_RECIPES, ITEM, ITEMS, findRows } from '../src/data/itembook';
import { MAT, NODE_DEFS } from '../src/data/items';
import { MONSTERS } from '../src/data/monsters';
import { levelForXp } from '../src/data/skills';
import type { Recipe } from '../src/data/recipes';
import { rowListed, shutHere } from '../src/game/bookfolk';
import { patternValue } from '../src/game/bookgear';
import { Game } from '../src/game/game';
import { avgPrice, bookDepth } from '../src/game/market';
import { ledgerTotals } from '../src/game/history';
import { newGame, storedJson } from '../src/game/save';
import { Sim } from '../src/game/sim';
import { vendorWatch } from '../src/game/vendorglut';

const has = (k: string) => process.argv.includes(`--${k}`);
const opt = (k: string, d: string) => (has(k) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const add = (o: Record<string, number>, k: string, n: number) => void (o[k] = (o[k] ?? 0) + n);
const r1 = (n: number) => Math.round(n * 10) / 10;

interface Run {
  realm: boolean;
  days: number;
  /** A day: times each row was made; goods made at a bench; gone to the shop; what the adventurers' skills gained. */
  rows: Record<string, number>;
  made: Record<string, number>;
  shop: Record<string, number>;
  xp: Record<string, number>;
  /** Gold a day off beasts and over the counter. */
  coin: number;
  price: Record<string, number>;
  /** A day: how many of each of the book's goods came to adventurers' hands from beasts, finds and benches. */
  gain: Record<string, number>;
  /** At the end: in adventurers' bags, asked for and offered on the book. */
  held: Record<string, number>;
  bids: Record<string, number>;
  asks: Record<string, number>;
  /** The book's rows and goods to be had here. */
  mine: string[];
  goods: string[];
  /** Patterns' pieces listed, and those over two days old. */
  listed: number;
  stale: number;
  /** Adventurers with the level for each of the book's rows, at the end. */
  able: Record<string, number>;
  /** Gold a day into the realm and out of it, all sources. */
  gold: [number, number];
  /** Seconds of the processor for an hour of the realm, and what its save weighs. */
  cpu: number;
  save: number;
}

async function run(): Promise<Run> {
  const realm = has('realm');
  const seed = Number(opt('seed', '7'));
  const [warm, hours] = [Number(opt('warm', '24')), Number(opt('hours', '48'))];
  const rows: Record<string, number> = {};
  const made: Record<string, number> = {};
  const shop: Record<string, number> = {};
  const used: Record<string, number> = {};
  let on = false;
  let coin = 0;
  // (both ways a row is made; what is made out of hearing calls itself once more, and counts once)
  const proto = Sim.prototype as unknown as Record<'craftOnce' | 'craftMany', (a: unknown, r: Recipe, k?: number) => void>;
  let deep = 0;
  for (const way of ['craftOnce', 'craftMany'] as const) {
    const plain = proto[way];
    proto[way] = function (a, r, k = 1) {
      if (on && !deep) {
        add(rows, r.id, k);
        if (r.outMat) add(made, r.outMat.id, r.outMat.qty * k);
        for (const i of r.inputs) if (ITEM[i.id]) add(used, i.id, i.qty * k);
      }
      deep++;
      plain.call(this, a, r, k);
      deep--;
    };
  }
  vendorWatch.sold = (k, n, gold) => void (on && (add(shop, k, n), (coin += gold)));
  let g: Game;
  let pass: (h: number) => Promise<void>;
  let done = async () => {};
  if (realm) {
    let wall = new Date(2026, 11, 22, 20, 0, 0).getTime();
    Date.now = () => wall;
    let mr = seed;
    Math.random = () => (mr = (mr * 1103515245 + 12345) & 0x7fffffff) / 0x80000000;
    const people = Sim.prototype.people;
    Sim.prototype.people = function (this: Sim) {
      this.r = new RNG((seed * 2654435761) >>> 0);
      this.g.r = new RNG((seed * 40503 + 1) >>> 0);
      people.call(this);
    };
    const { RealmHost } = await import('../server/realm');
    const { openStorage } = await import('../server/storage');
    const { realm2Realm } = await import('../src/game/realm/bigworld');
    const dir = mkdtempSync(join(tmpdir(), 'hm-gate-'));
    const storage = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    const hz = 0.2;
    const host = await RealmHost.open({ storage, config: realm2Realm(), log: () => undefined, warm: 'none', hz, loop: false, folk: 1000 });
    g = host.game;
    pass = async (h) => {
      for (let i = 0; i < h * 3600 * hz; i++) ((wall += 1000 / hz), host.tick());
    };
    done = async () => {
      await host.close();
      rmSync(dir, { recursive: true, force: true });
    };
  } else {
    g = new Game(newGame('Gate', seed), seed);
    pass = async (h) => {
      for (let k = 0; k < h; k += 6) g.sim.catchUp(Math.min(6, h - k) * 3600);
    };
  }
  await pass(warm);
  // (one by one: some leave the realm and others come)
  const stock = (id: string) => g.sim.agents.reduce((s, a) => s + (a.bag[id] ?? 0), 0) + bookDepth(g.s.market, id, 'sell');
  const stock0 = Object.fromEntries(ITEMS.map((e) => [e.id, stock(e.id)]));
  const xp0 = new Map(g.sim.agents.map((a) => [a.id, { ...a.xp } as Record<string, number>]));
  const beasts0 = g.s.ledger.goldIn['monster gold'] ?? 0;
  const gold0 = ledgerTotals(g.s);
  const cpu0 = process.cpuUsage();
  on = true;
  await pass(hours);
  on = false;
  const cpu = process.cpuUsage(cpu0);
  const gold1 = ledgerTotals(g.s);
  const days = hours / 24;
  const xp: Record<string, number> = {};
  for (const a of g.sim.agents) for (const [k, v] of Object.entries(a.xp)) add(xp, k, Math.max(0, v - (xp0.get(a.id)?.[k] ?? 0)));
  const held: Record<string, number> = {};
  for (const a of g.sim.agents) for (const id in a.bag) if (ITEM[id]) add(held, id, a.bag[id]);
  const m = g.s.market;
  const daily = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / days]));
  const patterns = m.listings.filter((l) => patternValue(l.item) !== undefined);
  const shut = shutHere(realm);
  const goods = ITEMS.filter((e) => !shut.has(e.id)).map((e) => e.id);
  const out: Run = {
    realm,
    days,
    rows: daily(rows),
    made: daily(made),
    shop: daily(shop),
    // (what is there at the end and was not before, with what went to the shop and into rows)
    gain: Object.fromEntries(goods.map((id) => [id, Math.max(0, ((stock(id) - (stock0[id] ?? 0)) + (shop[id] ?? 0) + (used[id] ?? 0)) / days)])),
    xp: daily(xp),
    coin: (coin + (g.s.ledger.goldIn['monster gold'] ?? 0) - beasts0) / days,
    price: Object.fromEntries(Object.keys(m.history).filter((id) => MAT[id] && m.history[id].length).map((id) => [id, avgPrice(m, id, g.now, 86400)])),
    held,
    bids: Object.fromEntries(goods.map((id) => [id, bookDepth(m, id, 'buy')])),
    asks: Object.fromEntries(goods.map((id) => [id, bookDepth(m, id, 'sell')])),
    mine: BOOK_RECIPES.filter((r) => rowListed(r, realm)).map((r) => r.id),
    goods,
    listed: patterns.length,
    able: Object.fromEntries(BOOK_RECIPES.map((r) => [r.id, g.sim.agents.filter((a) => levelForXp(a.xp[r.skill]) >= r.level).length])),
    gold: [(gold1.gin - gold0.gin) / days, (gold1.gout - gold0.gout) / days],
    cpu: (cpu.user + cpu.system) / 1e6 / hours,
    save: storedJson(g.s).length,
    stale: patterns.filter((l) => g.now - l.created > 2 * 86400).length,
  };
  await done();
  return out;
}

/** Of several runs, the mean of each number. */
function mean(files: string): Run {
  const runs = files.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8')) as Run);
  const avg = (f: (r: Run) => Record<string, number>) => {
    const sum: Record<string, number> = {};
    for (const r of runs) for (const [k, v] of Object.entries(f(r))) add(sum, k, v / runs.length);
    return sum;
  };
  const one = (f: (r: Run) => number) => runs.reduce((s, r) => s + f(r), 0) / runs.length;
  return { ...runs[0], able: avg((r) => r.able), gold: [one((r) => r.gold[0]), one((r) => r.gold[1])], cpu: one((r) => r.cpu), save: one((r) => r.save), rows: avg((r) => r.rows), made: avg((r) => r.made), shop: avg((r) => r.shop), gain: avg((r) => r.gain), xp: avg((r) => r.xp), price: avg((r) => r.price), held: avg((r) => r.held), bids: avg((r) => r.bids), asks: avg((r) => r.asks), coin: one((r) => r.coin), listed: one((r) => r.listed), stale: one((r) => r.stale) };
}

function report(x: Run): void {
  console.log(`${x.realm ? 'the shared realm' : 'solo'}, ${x.days} days counted; coin in ${Math.round(x.coin)} a day`);
  const zero = x.mine.filter((id) => !x.rows[id]).map((id) => `${id} (${r1(x.able[id])} able)`);
  console.log(`rows of the book: ${x.mine.length}, never made ${zero.length}${zero.length ? `: ${zero.join(' ')}` : ''}`);
  console.log(`a day: ${x.mine.filter((id) => x.rows[id]).sort((a, b) => x.rows[b] - x.rows[a]).map((id) => `${id} ${r1(x.rows[id])}`).join(', ')}`);
  console.log(`patterns' pieces on the board ${r1(x.listed)}, over two days old ${r1(x.stale)}`);
  console.log('good                    price/worth   made/day   shop/day   in bags   asked for   offered');
  for (const id of x.goods)
    console.log(`${id.padEnd(24)}${(x.price[id] ? (x.price[id] / ITEM_WORTH(id)).toFixed(2) : '-').padStart(8)}${String(r1(x.made[id] ?? 0)).padStart(12)}${String(r1(x.shop[id] ?? 0)).padStart(11)}${String(r1(x.held[id] ?? 0)).padStart(10)}${String(r1(x.bids[id] ?? 0)).padStart(12)}${String(r1(x.asks[id] ?? 0)).padStart(10)}`);
}
const ITEM_WORTH = (id: string) => MAT[id]?.baseValue ?? 1;

/** An hour of a newcomer's (levels 1 to 8) at a run's prices: at the nodes, at 60 kills in the first lands; and what they eat and drink. */
function newcomer(x: Run): { gather: number; hunt: number; basket: number } {
  const price = (id: string) => x.price[id] || (MAT[id]?.baseValue ?? 0);
  const fresh = new Set(x.goods);
  const nodes = NODE_DEFS.filter((n) => n.level <= 8);
  const gather = nodes.reduce((s, n) => {
    const swings = 3600 / (n.time + 1.2);
    const finds = findRows(n.id).filter((r) => fresh.has(r.id)).reduce((t, r) => t + r.chance * price(r.id), 0);
    return s + swings * (price(n.yields) + finds);
  }, 0) / nodes.length;
  const beasts = MONSTERS.filter((d) => d.zone === 1 && !d.realm && !d.name.startsWith('Camp'));
  const hunt = (60 * beasts.reduce((s, d) => s + d.drops.reduce((t, r) => t + (MAT[r.id] && (!r.late || fresh.has(r.id)) ? r.chance * ((r.min + r.max) / 2) * price(r.id) : 0), 0), 0)) / beasts.length;
  return { gather, hunt, basket: price('food_minnow') * 8 + price('food_rootstew') * 2 + price('pot_heal_1') * 2 + price('kit_mend_0') };
}

/** What moved among the older things: under 90% or over 110% of before. */
function compare(now: Run, was: Run): void {
  const mine = new Set(now.goods);
  const moved = (a: Record<string, number>, b: Record<string, number>, least: number) =>
    Object.keys({ ...a, ...b }).filter((k) => !mine.has(k) && Math.max(a[k] ?? 0, b[k] ?? 0) >= least)
      .map((k) => [k, (a[k] ?? 0) / Math.max(1e-9, b[k] ?? 0)] as const).filter(([, q]) => q < 0.9 || q > 1.1).sort((x, y) => x[1] - y[1])
      .map(([k, q]) => `${k} ${q > 99 ? 'new' : `x${q.toFixed(2)}`}`).join(', ') || 'none';
  const all = (o: Record<string, number>, ids: string[]) => ids.reduce((s, id) => s + (o[id] ?? 0), 0);
  const bars = Object.keys(MAT).filter((id) => id.startsWith('bar_'));
  console.log(`coin in: x${(now.coin / was.coin).toFixed(3)} (fails over 1.05); bars made: x${(all(now.made, bars) / all(was.made, bars)).toFixed(2)} (fails under 0.90)`);
  console.log(`gold in x${(now.gold[0] / was.gold[0]).toFixed(3)}, out x${(now.gold[1] / was.gold[1]).toFixed(3)} (${Math.round(now.gold[0])} in, ${Math.round(now.gold[1])} out a day)`);
  console.log(`processor for an hour of the realm x${(now.cpu / was.cpu).toFixed(3)} (fails over 1.05); its save x${(now.save / was.save).toFixed(3)}`);
  const [a, b] = [newcomer(now), newcomer(was)];
  console.log(`a newcomer: an hour's gathering x${(a.gather / b.gather).toFixed(2)}, 60 kills x${(a.hunt / b.hunt).toFixed(2)} (${Math.round(a.hunt)} g), what they eat and drink x${(a.basket / b.basket).toFixed(2)}`);
  const sold = now.goods.map((id) => [id, (now.shop[id] ?? 0), (now.gain[id] ?? 0)] as const).filter(([, q, n]) => n > 0 && q / n > 0.4);
  console.log(`new goods over 40% into the shop: ${sold.map(([id, q, n]) => `${id} ${Math.round((100 * q) / n)}%`).join(', ') || 'none'}`);
  console.log(`older goods made a day, moved by a tenth (5 a day at least): ${moved(now.made, was.made, 5)}`);
  console.log(`prices of older goods: ${moved(now.price, was.price, 0)}`);
  console.log(`skills, xp a day: ${moved(now.xp, was.xp, 1)}`);
}

if (has('compare')) {
  const at = process.argv.indexOf('--compare');
  const [now, was] = [mean(process.argv[at + 1]), mean(process.argv[at + 2])];
  report(now);
  compare(now, was);
} else {
  const t = performance.now();
  const x = await run();
  if (has('out')) writeFileSync(opt('out', ''), JSON.stringify(x));
  report(x);
  console.log(`(${((performance.now() - t) / 1000).toFixed(0)} s)`);
}
