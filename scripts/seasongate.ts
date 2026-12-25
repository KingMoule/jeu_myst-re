/**
 * The release gate of the season's work (docs/design/works2.md §5): each row of its table, the work switched off against on.
 * It changes no number; it prints what passes and what fails. Solo: one run a work, seed and side, the season forced (the
 * clock starts as that season's festival closes), 72 h of `catchUp` in 2 h steps, no player. Realm: the shared realm's own
 * host, no socket and no port, its data in a temporary folder.
 *   npx vite-node scripts/seasongate.ts [--work 1,2,0,3] [--seeds 7,11,23,31,47] [--hours 72] [--out rows.jsonl]
 *   npx vite-node scripts/seasongate.ts --realm [--seeds 7,11] [--hours 48] [--folk 1000] [--hz 0.2] [--out rows.jsonl]
 *   npx vite-node scripts/seasongate.ts --table a.jsonl,b.jsonl        (the tables of rows written before)
 *   npx vite-node scripts/seasongate.ts --stages [--work 1,2,0,3] [--seeds 7,11]    (stage hours, and the crown before the turn)
 * --side on (or off): one side only. A trial of a number needs only its `on` runs: `--table rows.jsonl,trial.jsonl` then lays
 * them beside the `off` runs of before (the last row of a work, seed and side wins).
 * Rows that compare stocks and purses are judged on the median of the per-seed ratios, not on the totals (ruled after the first
 * run: one glutted seed moves a total). Every row prints both. Catch-up time is judged on alternated repeats of one seed
 * (`--seeds 7,7,7`, then `--table rows.jsonl,repeats.jsonl`): a single run a side moves by 15%.
 * One work index: 0 Green Arch, 1 Cinder Stack, 2 Slipway Hull, 3 Long Tent. Catch-up time is the processor's own (not the
 * wall clock), but it still moves with the machine's load: judge it on a quiet one.
 * A realm raising falls on a Dusk (realm/duskcrew.ts): the script's wall clock runs with the ticks, so Dusks come round.
 */
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RNG } from '../src/core/rng';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { LINE_FULL, SEASON_GOODS, SEASON_WORK, SEASON_WORKS, seasonGood, seasonWorkDef, type WorkLine } from '../src/data/seasonwork';
import { Game } from '../src/game/game';
import { ledgerTotals } from '../src/game/history';
import { addMat } from '../src/game/inventory';
import { avgPrice } from '../src/game/market';
import { callCrew } from '../src/game/raising';
import { realm2Realm } from '../src/game/realm/bigworld';
import { newGame, packSave, storedJson } from '../src/game/save';
import { FEST_LEN, SEASON_LEN } from '../src/game/seasons';
import { giveGoods, seasonWork } from '../src/game/seasonwork';
import { Sim } from '../src/game/sim';
import type { AgentState, GameState } from '../src/game/state';
import { seasonSite } from '../src/game/worksite';

const has = (k: string) => process.argv.includes(`--${k}`);
const opt = (k: string, d: string) => (has(k) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const nums = (k: string, d: string) => opt(k, d).split(',').map(Number);
const sides = (): boolean[] => [false, true].filter((on) => !has('side') || opt('side', '') === (on ? 'on' : 'off'));

const LINES: WorkLine[] = ['wood', 'stone', 'herb', 'food', 'metal', 'hide'];
type ByLine = Record<WorkLine, number>;
const noLines = (): ByLine => ({ wood: 0, stone: 0, metal: 0, hide: 0, herb: 0, food: 0 });

// ------------------------------------------------------------------------------------------------ a pinned clock and dice
let wall = 1797000000000;
Date.now = () => wall;
let mr = 1;
Math.random = () => (mr = (mr * 1103515245 + 12345) & 0x7fffffff) / 0x80000000;
// (a realm's adventurers: their dice are the seed's, from the first of them on, as scripts/realmpurse.ts)
let realmSeed: number | null = null;
const people = Sim.prototype.people;
Sim.prototype.people = function (this: Sim) {
  const g = (this as unknown as { g: Game }).g;
  if (realmSeed !== null) {
    this.r = new RNG((realmSeed * 2654435761) >>> 0);
    g.r = new RNG((realmSeed * 40503 + 1) >>> 0);
  }
  people.call(this);
};

// ------------------------------------------------------------------------------------------------ who gave
let gave: { goods: Set<string>; coin: Set<string> } = { goods: new Set(), coin: new Set() };
const atPost = Sim.prototype.tradeAtPost;
Sim.prototype.tradeAtPost = function (this: Sim, a: AgentState) {
  const s = (this as unknown as { g: Game }).g.s;
  const lines = () => (s.works?.season ? s.works.season.pts.reduce((t, v) => t + v, 0) : 0);
  const [at, pts, coin] = [s.works?.season?.at, lines(), s.ledger.goldOut.season ?? 0];
  atPost.call(this, a);
  if (s.works?.season && (s.works.season.at !== at || lines() > pts)) gave.goods.add(a.id);
  if ((s.ledger.goldOut.season ?? 0) > coin) gave.coin.add(a.id);
};

// ------------------------------------------------------------------------------------------------ what is read off a state
/** Units on sale on the order book, by the line that takes them. */
function onSale(s: GameState): ByLine {
  const out = noLines();
  for (const o of s.market.orders) {
    const good = o.side === 'sell' ? seasonGood(o.mat) : undefined;
    if (good) out[good.line] += o.qty;
  }
  return out;
}
/** Bars smelted and leather tanned by adventurers since the state began (play data). */
function made(s: GameState): { bars: number; leather: number } {
  const out = { bars: 0, leather: 0 };
  for (const [id, n] of Object.entries(s.tele?.b.crafts ?? {})) {
    const o = RECIPE[id]?.outMat;
    if (o?.id.startsWith('bar_')) out.bars += n * o.qty;
    else if (o?.id.startsWith('leather_')) out.leather += n * o.qty;
  }
  return out;
}
const oldWorks = (s: GameState): number => [...Object.values(s.works?.laid ?? {}), ...Object.values(s.works?.fit ?? {})].reduce((t, v) => t + v, 0);
const stonePrice = (s: GameState): number => avgPrice(s.market, 'st_fieldstone', s.time, 7200) / MAT.st_fieldstone.baseValue;
const median = (l: number[]): number => l.sort((a, b) => a - b)[l.length >> 1] ?? 0;
const purses = (s: GameState): number => s.agents.reduce((t, a) => t + a.gold, 0);
/** What the season's fields add to the stored save, in packed characters. */
function saveAdd(s: GameState): { add: number; all: number } {
  const json = storedJson(s);
  const bare = JSON.parse(json);
  delete bare.works?.season;
  delete bare.works?.crowns;
  const all = packSave(json).length;
  return { add: all - packSave(JSON.stringify(bare)).length, all };
}

// ------------------------------------------------------------------------------------------------ solo
interface SoloRow {
  kind: 'solo';
  work: number;
  seed: number;
  on: boolean;
  hours: number;
  gin: number;
  gout: number;
  chest: number;
  purses: number;
  med6: number;
  med: number;
  /** Mean units on sale of the 2 h samples from hour 24. */
  units: ByLine;
  bars: number;
  leather: number;
  stone: number;
  old: number;
  /** The whole's share at every 2 h (on only). */
  whole: number[];
  /** The metal line's share at hours 6, 24 and the end, or empty. */
  metal: number[];
  ready: number;
  raised: number;
  raisings: number;
  givers: number;
  payers: number;
  cpu: number;
  save: number;
  saveAll: number;
}

function solo(work: number, seed: number, on: boolean, hours: number): SoloRow {
  SEASON_WORK.solo = on;
  wall = 1797000000000;
  mr = seed;
  realmSeed = null;
  const state = newGame('Gate', seed);
  state.time = work * SEASON_LEN + FEST_LEN;
  delete state.season;
  const g = new Game(state, seed);
  const before = ledgerTotals(g.s);
  gave = { goods: new Set(), coin: new Set() };
  const def = seasonWorkDef(work);
  const at = def.lines.indexOf('metal');
  const row: SoloRow = {
    kind: 'solo', work, seed, on, hours, gin: 0, gout: 0, chest: 0, purses: 0, med6: 0, med: 0, units: noLines(), bars: 0, leather: 0, stone: 0, old: 0,
    whole: [], metal: [], ready: 0, raised: 0, raisings: 0, givers: 0, payers: 0, cpu: 0, save: 0, saveAll: 0,
  };
  let samples = 0;
  let lastRaise = 0;
  for (let h = 2; h <= hours; h += 2) {
    // (the last step stops 2 min short: at the hour itself the work would turn and be gone)
    const c = process.cpuUsage();
    g.sim.catchUp(h + 2 > hours ? 7200 - 120 : 7200);
    const d = process.cpuUsage(c);
    row.cpu += (d.user + d.system) / 1e6;
    const w = seasonWork(g);
    if (on && !w) throw new Error(`no work at hour ${h}`);
    if (w && w.idx !== work) throw new Error(`work ${w.idx} stands at hour ${h}, ${work} was forced`);
    if (w) {
      row.whole.push(Math.round(w.fill * 1000) / 1000);
      if (at >= 0 && (h === 6 || h === 24 || h + 2 > hours)) row.metal.push(Math.round((w.pts[at] / LINE_FULL) * 100));
      const last = g.s.works!.season!.lastRaise;
      if (last !== lastRaise) (row.raisings++, (lastRaise = last));
    }
    if (h === 6) row.med6 = median(g.s.agents.map((a) => a.gold));
    if (h >= 24) {
      const u = onSale(g.s);
      for (const l of LINES) row.units[l] += u[l];
      samples++;
    }
  }
  for (const l of LINES) row.units[l] = samples ? row.units[l] / samples : 0;
  const after = ledgerTotals(g.s);
  const w = g.s.works?.season;
  Object.assign(row, {
    gin: after.gin - before.gin,
    gout: after.gout - before.gout,
    chest: g.s.ledger.goldOut.season ?? 0,
    purses: purses(g.s),
    med: median(g.s.agents.map((a) => a.gold)),
    ...made(g.s),
    stone: stonePrice(g.s),
    old: oldWorks(g.s),
    ready: w?.ready ?? 0,
    raised: w?.raised ?? 0,
    givers: gave.goods.size,
    payers: gave.coin.size,
  });
  const sv = saveAdd(g.s);
  row.save = sv.add;
  row.saveAll = sv.all;
  return row;
}

// ------------------------------------------------------------------------------------------------ realm
interface RealmRow {
  kind: 'realm';
  seed: number;
  on: boolean;
  hours: number;
  folk: number;
  gin: number;
  gout: number;
  homes: number;
  chest: number;
  /** Different adventurers who gave goods / coin between hour 24 and 48 (the realm's second day). */
  givers: number;
  payers: number;
  bars: number;
  leather: number;
  units: ByLine;
  stone: number;
  purses: number;
  med: number;
  whole: number[];
  ready: number;
  raised: number;
  /** Of each raising: the adventurers in its crew, and the chest it spent. */
  crews: number[];
  spent: number[];
  /** The hour each stage was first raised (stage 1, 2, 3), the chest left at the end, and the works that stood. */
  stageAt: number[];
  chestLeft: number;
  works: number[];
  errors: number;
  tick: number;
  save: number;
}

async function realm(seed: number, on: boolean, hours: number, folk: number, hz: number): Promise<RealmRow> {
  SEASON_WORK.realm = on;
  wall = new Date(2026, 11, 22, 20, 0, 0).getTime();
  mr = seed;
  realmSeed = seed;
  const dir = mkdtempSync(join(tmpdir(), 'hm-seasongate-'));
  let errors = 0;
  try {
    const storage = await openStorage({ dataDir: dir, saveVersionsKeep: 2 });
    const log = (l: string) => void (/^error/.test(l) && errors++ < 5 && console.log(l));
    const host = await RealmHost.open({ storage, config: realm2Realm(), log, warm: 'none', hz, loop: false, folk });
    const g = host.game;
    const before = ledgerTotals(g.s);
    gave = { goods: new Set(), coin: new Set() };
    const units = noLines();
    let samples = 0;
    let givers = 0;
    let payers = 0;
    const whole: number[] = [];
    let ticks = 0;
    let spent = 0;
    const seen = { crews: [] as number[], spent: [] as number[], stageAt: [] as number[], works: [] as number[] };
    let raisedAt = -1;
    let chest = 0;
    for (let h = 1; h <= hours; h++) {
      for (let i = 0; i < 3600 * hz; i++) {
        wall += 1000 / hz;
        spent += host.tick();
        ticks++;
        const sw = g.s.works?.season;
        if (!sw) continue;
        if (!seen.works.includes(sw.idx)) seen.works.push(sw.idx);
        if (sw.raise && sw.raise.at !== raisedAt) {
          raisedAt = sw.raise.at;
          seen.crews.push(sw.raise.crew.length);
          seen.spent.push(Math.round(chest)); // (what lay there a tick before: the raising empties it)
        }
        chest = sw.chest;
        while (seen.stageAt.length < sw.raised) seen.stageAt.push(h);
      }
      if (h === 24) gave = { goods: new Set(), coin: new Set() };
      if (h === 48 || (h === hours && hours < 48)) [givers, payers] = [gave.goods.size, gave.coin.size];
      if (h % 2 === 0) {
        const w = seasonWork(g);
        if (w) whole.push(Math.round(w.fill * 1000) / 1000);
        if (h >= 24) {
          const u = onSale(g.s);
          for (const l of LINES) units[l] += u[l];
          samples++;
        }
      }
    }
    for (const l of LINES) units[l] = samples ? units[l] / samples : 0;
    const after = ledgerTotals(g.s);
    const w = g.s.works?.season;
    const row: RealmRow = {
      kind: 'realm', seed, on, hours, folk,
      gin: after.gin - before.gin, gout: after.gout - before.gout, homes: g.s.ledger.goldOut.homes ?? 0, chest: g.s.ledger.goldOut.season ?? 0,
      givers, payers, ...made(g.s), units, stone: stonePrice(g.s), purses: purses(g.s), med: median(g.s.agents.map((a) => a.gold)),
      whole, ready: w?.ready ?? 0, raised: w?.raised ?? 0, ...seen, chestLeft: w?.chest ?? 0, errors, tick: spent / ticks, save: saveAdd(g.s).add,
    };
    await host.close();
    await storage.close();
    return row;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------------------------------------ stages and the crown
/**
 * One solo work, switch on, in half hours past its turn (72 h): when each raising began and each stage went up. `hands`: at that hour
 * the player gives what the crown lacks (from the best goods of each line), and with `call` calls the crew from the site.
 */
function stages(work: number, seed: number, hands?: { h: number; call: boolean }): string {
  SEASON_WORK.solo = true;
  wall = 1797000000000;
  mr = seed;
  realmSeed = null;
  const state = newGame('Gate', seed);
  state.time = work * SEASON_LEN + FEST_LEN;
  delete state.season;
  const g = new Game(state, seed);
  const start = g.now;
  const def = seasonWorkDef(work);
  const raises: number[] = [];
  const upAt: number[] = [];
  let given = false;
  let call = '';
  let end = '';
  for (let h = 0.5; h <= 73; h += 0.5) {
    g.sim.catchUp(1800);
    const w = g.s.works?.season;
    if (!w || w.idx !== work) continue;
    const at = (w.lastRaise - start) / 3600;
    if (w.lastRaise > 0 && raises.at(-1) !== at) raises.push(at);
    while (upAt.length < w.raised) upAt.push(at);
    end = `raised ${w.raised}, ready ${w.ready}`;
    if (hands && !given && h >= hands.h) {
      given = true;
      for (let i = 0; i < 4 && w.ready < 3; i++) {
        const best = SEASON_GOODS.filter((x) => x.line === def.lines[i]).sort((a, b) => b.pts - a.pts)[0];
        const n = Math.ceil(LINE_FULL / best.pts);
        addMat(g.p.inv, best.id, n);
        giveGoods(g, 'player', best.id, n);
      }
      if (w.ready < 3) throw new Error('the goods did not make the crown ready');
      if (hands.call) {
        const site = seasonSite(g)!;
        [g.p.x, g.p.y] = [site.x + 0.5, site.y + 2.5];
        call = `, call ${callCrew(g)}`;
      }
    }
  }
  const r1 = (n: number) => n.toFixed(1);
  const crowned = !!g.s.works?.crowns?.includes(work);
  const what = hands ? `goods at h ${hands.h}${call || ', no call'}: ${crowned ? `crown raised, h ${r1(upAt[2] ?? NaN)}` : 'CROWN MISSED'}` : `no player: ${end}`;
  return `${def.name} seed ${seed}, ${what}; stages up at h ${upAt.map(r1).join(', ') || '-'}; raisings begin h ${raises.map(r1).join(' ')}`;
}

// ------------------------------------------------------------------------------------------------ the tables
const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const r2 = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '-');
const k = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const verdict = (ok: boolean) => (ok ? 'pass' : 'FAIL');
/** The middle of the ratios (of an even count, between the two in the middle); seeds with nothing to divide by are left out. */
function midRatio(l: number[]): number {
  const s = l.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
}
/** Catch-up time on alternated repeats: the seeds run three times or more on both sides, the last three of each. NaN: none. */
function repeated(all: SoloRow[]): number {
  let [a, b] = [0, 0];
  for (const seed of new Set(all.map((r) => r.seed))) {
    const [off, on] = [false, true].map((side) => all.filter((r) => r.seed === seed && r.on === side).slice(-3));
    if (off.length < 3 || on.length < 3) continue;
    a += mean(off.map((r) => r.cpu));
    b += mean(on.map((r) => r.cpu));
  }
  return a ? b / a : NaN;
}

function soloTable(rows: SoloRow[]): void {
  const works = [...new Set(rows.map((r) => r.work))];
  for (const work of works) {
    const all = rows.filter((r) => r.work === work);
    const seeds = [...new Set(all.map((r) => r.seed))].filter((s) => all.some((r) => r.seed === s && r.on) && all.some((r) => r.seed === s && !r.on));
    const side = (on: boolean) => seeds.map((s) => all.filter((r) => r.seed === s && r.on === on).at(-1)!);
    const [off, on] = [side(false), side(true)];
    if (!seeds.length) continue;
    const def = SEASON_WORKS[work];
    console.log(`\n== ${def.name} (${def.lines.join(', ')}), ${on[0].hours} h, seeds ${seeds.join(' ')} ==`);
    console.log('row | off | on | on/off | per seed, median | bound | verdict');
    // (`perSeed`: a stock or a purse, judged on the median of the seeds' own ratios)
    const line = (name: string, f: (r: SoloRow) => number, bound: string, ok?: (ratio: number, on: number, off: number) => boolean, perSeed = false) => {
      const a = mean(off.map(f));
      const b = mean(on.map(f));
      const ratio = a ? b / a : NaN;
      const mid = midRatio(on.map((r, i) => f(r) / f(off[i])));
      console.log(`${name} | ${a < 20 && b < 20 ? r2(a) : k(a)} | ${a < 20 && b < 20 ? r2(b) : k(b)} | ${r2(ratio)} | ${r2(mid)} | ${bound} | ${ok ? verdict(ok(perSeed ? mid : ratio, b, a)) : 'reported'}`);
    };
    line('gold in', (r) => r.gin, '<= x1.05', (x) => x <= 1.05);
    line('gold out', (r) => r.gout, 'x1.10..x1.45', (x) => x >= 1.1 && x <= 1.45);
    line('  of it the chest', (r) => r.chest, '');
    line('all purses at the end', (r) => r.purses, '<= x0.90', (x) => x <= 0.9, true);
    line('median purse, 6 h', (r) => r.med6, 'x0.85..x1.15, >= 600', (x, b) => x >= 0.85 && x <= 1.15 && b >= 600, true);
    line('median purse, end', (r) => r.med, '');
    for (const l of LINES) {
      const asked = def.lines.includes(l) && l !== 'metal' && l !== 'hide';
      line(`on sale: ${l}${def.lines.includes(l) ? '' : ' (not asked)'}`, (r) => r.units[l], asked ? '>= x0.70' : '', asked ? (x) => !(x < 0.7) : undefined, true);
    }
    line('bars smelted', (r) => r.bars, '>= x0.95', (x) => !(x < 0.95));
    line('leather tanned', (r) => r.leather, '>= x0.95', (x) => !(x < 0.95));
    line('fieldstone, x base', (r) => r.stone, 'on <= 2 (else stone mark 45%)', (_x, b) => b <= 2);
    line('old works, points', (r) => r.old, '>= x0.70 (else old work first)', (x) => !(x < 0.7));
    const [a, b, again] = [mean(off.map((r) => r.cpu)), mean(on.map((r) => r.cpu)), repeated(all)];
    const judged = Number.isFinite(again) ? `${verdict(again <= 1.05)} (repeats x${r2(again)})` : b <= a * 1.05 ? 'pass' : 'run repeats';
    console.log(`catch-up, processor s | ${r2(a)} | ${r2(b)} | ${r2(b / a)} | ${r2(midRatio(on.map((r, i) => r.cpu / off[i].cpu)))} | <= x1.05 | ${judged}`);
    line('save, packed, all', (r) => r.saveAll, '');
    const add = mean(on.map((r) => r.save));
    console.log(`save: the season's fields | - | ${Math.round(add)} chars | - | - | <= 1200 | ${verdict(add <= 1200)}`);
    const from = on.map((r) => r.whole.slice(11)); // (sample i is hour 2i + 2: from hour 24)
    const avg = mean(from.map(mean));
    const lo = Math.min(...from.flat());
    const hi = Math.max(...from.flat());
    const stages = on.every((r) => r.raised === 2 && r.ready < 3);
    console.log(`whole from 24 h | - | mean ${r2(avg)} (${r2(lo)}..${r2(hi)}) | - | - | mean 0.50..0.65 | ${verdict(avg >= 0.5 && avg <= 0.65)}`);
    console.log(`stages at the end | - | raised ${on.map((r) => r.raised).join('')}, ready ${on.map((r) => r.ready).join('')} | - | - | raised 2, never 3 | ${verdict(stages)}`);
    const series = [6, 12, 24, 48, 72].filter((h) => h <= on[0].hours).map((h) => `${h} h ${r2(mean(on.map((r) => r.whole[Math.min(r.whole.length, h / 2) - 1])))}`);
    console.log(`whole over time: ${series.join(', ')}`);
    if (on[0].metal.length) console.log(`metal line, % at 6 / 24 / end: ${on.map((r) => r.metal.join('/')).join('  ')}`);
    console.log(`givers ${Math.round(mean(on.map((r) => r.givers)))}, payers ${Math.round(mean(on.map((r) => r.payers)))}, raisings ${r2(mean(on.map((r) => r.raisings)))} a run`);
  }
}

function realmTable(rows: RealmRow[]): void {
  const seeds = [...new Set(rows.map((r) => r.seed))].filter((s) => rows.some((r) => r.seed === s && r.on) && rows.some((r) => r.seed === s && !r.on));
  if (!seeds.length) return;
  const side = (on: boolean) => seeds.map((s) => rows.filter((r) => r.seed === s && r.on === on).at(-1)!);
  const [off, on] = [side(false), side(true)];
  console.log(`\n== Realm, ${on[0].hours} h, ${on[0].folk} folk, seeds ${seeds.join(' ')} ==`);
  console.log('row | off | on | bound | verdict');
  const per = (r: RealmRow) => r.gin / r.gout;
  const share = (r: RealmRow) => r.homes / r.gout;
  for (let i = 0; i < seeds.length; i++) {
    const [a, b] = [off[i], on[i]];
    const s = seeds[i];
    console.log(`seed ${s} gold in per 1 out | ${per(a).toFixed(3)} | ${per(b).toFixed(3)} | within .03 | ${verdict(Math.abs(per(b) - per(a)) <= 0.03)}`);
    console.log(`seed ${s} homes' share of out | ${share(a).toFixed(3)} | ${share(b).toFixed(3)} | within 5% (relative) | ${verdict(Math.abs(share(b) / share(a) - 1) <= 0.05)}`);
    console.log(`seed ${s} chest, share of out | - | ${(b.chest / b.gout).toFixed(4)} (${k(b.chest)} of ${k(b.gout)}) | about 0.01 | reported`);
    console.log(`seed ${s} givers, second day | - | ${b.givers} (coin ${b.payers}) | >= 150 | ${b.hours >= 48 ? verdict(b.givers >= 150) : 'run too short'}`);
    console.log(`seed ${s} bars, leather | ${k(a.bars)}, ${k(a.leather)} | ${k(b.bars)}, ${k(b.leather)} | | reported`);
    console.log(`seed ${s} on sale ${LINES.join('/')} | ${LINES.map((l) => k(a.units[l])).join('/')} | ${LINES.map((l) => k(b.units[l])).join('/')} | | reported`);
    console.log(`seed ${s} fieldstone x base, purses, median | ${r2(a.stone)}, ${k(a.purses)}, ${k(a.med)} | ${r2(b.stone)}, ${k(b.purses)}, ${k(b.med)} | | reported`);
    console.log(`seed ${s} whole (2 h samples) | - | ${b.whole.filter((_v, j) => j % 6 === 5).map(r2).join(' ')} every 12 h, ready ${b.ready}, raised ${b.raised} | | reported`);
    if (!b.crews) continue; // (a row written before the crew was counted)
    const day = b.whole.slice(11);
    const stands = day.length > 0 && mean(day) >= 0.5 && mean(day) <= 0.65;
    console.log(`seed ${s} whole from 24 h | - | mean ${r2(mean(day))} (${r2(Math.min(...day))}..${r2(Math.max(...day))}) | mean 0.50..0.65 | ${verdict(stands)}`);
    console.log(`seed ${s} stages | - | raised at h ${b.stageAt.join(', ') || '-'}; ${b.raised} at the end; works ${b.works.join(',')} | 2, never 3 | ${verdict(b.stageAt.length === 2)}`);
    console.log(`seed ${s} crew | - | ${b.crews.length} raisings, ${b.crews.length ? `${Math.min(...b.crews)}..${Math.max(...b.crews)}` : '-'} adventurers (mean ${r2(mean(b.crews))}) | | reported`);
    console.log(`seed ${s} chest | - | ${k(mean(b.spent))} a raising (${b.spent.length ? k(Math.min(...b.spent)) : '-'}..${k(Math.max(...b.spent, 0))}), ${k(b.chestLeft)} left | | reported`);
    console.log(`seed ${s} tick ms, save add, errors | ${r2(a.tick)}, ${a.save}, ${a.errors} | ${r2(b.tick)}, ${b.save}, ${b.errors} | | reported`);
  }
}

// ------------------------------------------------------------------------------------------------ run
const rows: (SoloRow | RealmRow)[] = [];
const out = opt('out', '');
const keep = (r: SoloRow | RealmRow) => {
  rows.push(r);
  if (out) appendFileSync(out, `${JSON.stringify(r)}\n`);
};

if (has('table')) {
  for (const f of opt('table', '').split(',')) for (const l of readFileSync(f, 'utf8').split('\n')) if (l.trim()) rows.push(JSON.parse(l));
} else if (has('stages')) {
  for (const work of nums('work', '1,2,0,3'))
    for (const seed of nums('seeds', '7,11'))
      for (const hands of [undefined, { h: 25, call: false }, { h: 71, call: true }, { h: 70, call: false }]) console.log(stages(work, seed, hands));
} else if (has('realm')) {
  const [hours, folk, hz] = [Number(opt('hours', '48')), Number(opt('folk', '1000')), Number(opt('hz', '0.2'))];
  for (const seed of nums('seeds', '7,11'))
    for (const on of sides()) {
      const t = performance.now();
      const r = await realm(seed, on, hours, folk, hz);
      keep(r);
      console.log(`realm seed ${seed} ${on ? 'on' : 'off'}: ${Math.round((performance.now() - t) / 1000)} s, in ${k(r.gin)}, out ${k(r.gout)}, chest ${k(r.chest)}, givers ${r.givers}`);
    }
} else {
  const hours = Number(opt('hours', '72'));
  for (const work of nums('work', '1,2,0,3'))
    for (const seed of nums('seeds', '7,11,23,31,47'))
      for (const on of sides()) {
        const t = performance.now();
        const r = solo(work, seed, on, hours);
        keep(r);
        console.log(`work ${work} seed ${seed} ${on ? 'on ' : 'off'}: ${Math.round((performance.now() - t) / 1000)} s, in ${k(r.gin)}, out ${k(r.gout)}, chest ${k(r.chest)}, whole ${r.whole.at(-1) ?? '-'}, raised ${r.raised}`);
      }
}
soloTable(rows.filter((r): r is SoloRow => r.kind === 'solo'));
realmTable(rows.filter((r): r is RealmRow => r.kind === 'realm'));
