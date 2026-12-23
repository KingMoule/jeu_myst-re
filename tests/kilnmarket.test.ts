import { describe, expect, it, vi } from 'vitest';
import { WARE_ROWS } from '../src/data/kiln';
import { MAT } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { levelForXp } from '../src/data/skills';
import { refOf } from '../src/game/actor';
import { Game } from '../src/game/game';
import { avgPrice, bestBid, bookDepth, placeOrder } from '../src/game/market';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';

// The market of the ware (docs/design/skills-next.md §3.7, "What a ware is worth"): 20 of each put up at worth, a day
// later sold and used, at home and in a shared realm. HM_KILN_FOLK=800 for the realm of the gate, HM_KILN_SEED for another home.

const seen = vi.hoisted(() => ({ caps: new Map<string, number>(), over: [] as string[], bids: 0, vend: {} as Record<string, number> }));
vi.mock('../src/game/kilnfolk', async (original) => {
  const real = await original<typeof import('../src/game/kilnfolk')>();
  return {
    ...real,
    wareWants: (...args: Parameters<typeof real.wareWants>) => {
      real.wareWants(...args);
      const [a, , cap] = args;
      for (const id in cap) if (id.startsWith('ware_')) seen.caps.set(`${a.id} ${id}`, cap[id]);
    },
    moreWants: (...args: Parameters<typeof real.moreWants>) => {
      real.moreWants(...args);
      const [a, , , , , cap] = args;
      for (const id in cap) if (id.startsWith('ware_')) seen.caps.set(`${a.id} ${id}`, cap[id]);
    },
  };
});
vi.mock('../src/game/market', async (original) => {
  const real = await original<typeof import('../src/game/market')>();
  return {
    ...real,
    placeOrder: (...args: Parameters<typeof real.placeOrder>) => {
      const [, , , owner, side, mat, price] = args;
      if (side === 'buy' && mat.startsWith('ware_')) {
        seen.bids++;
        const cap = seen.caps.get(`${owner} ${mat}`);
        if (cap === undefined || price > cap + 1e-9) seen.over.push(`${owner} ${mat} ${price} over ${cap}`);
      }
      return real.placeOrder(...args);
    },
  };
});

vi.mock('../src/game/vendorglut', async (original) => {
  const real = await original<typeof import('../src/game/vendorglut')>();
  return {
    ...real,
    vendorTake: (...args: Parameters<typeof real.vendorTake>) => {
      seen.vend[args[1]] = (seen.vend[args[1]] ?? 0) + args[3];
      return real.vendorTake(...args);
    },
  };
});

const HOUR = 3600;
const LISTED = Number(process.env.HM_KILN_LISTED ?? 20);
const env = (k: string, d: number) => Number(process.env[k] ?? d);

/** `hours` of the sim, two at a time: the test runner must hear of us now and then. */
async function pass(g: Game, hours: number) {
  for (let h = 0; h < hours; h += 2) {
    g.sim.catchUp(2 * HOUR, { maxSeconds: 2 * HOUR });
    await new Promise((r) => setImmediate(r));
  }
}

async function run(g: Game, warm: number) {
  await pass(g, warm);
  const sim = g.sim as unknown as { craftOnce(a: AgentState, r: { id: string }): void; craftMany(a: AgentState, r: { id: string }, k: number): void };
  const m = g.s.market;
  const gone: Record<string, number> = {};
  const away = (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent.bind(g.sim);
  vi.spyOn(g.sim as unknown as { removeAgent(a: AgentState): void }, 'removeAgent').mockImplementation((a) => {
    for (const w of WARE_ROWS) gone[w.ware] = (gone[w.ware] ?? 0) + (a.bag[w.ware] ?? 0);
    away(a);
  });
  const p = (id: string) => avgPrice(m, id, g.now, 7200);
  const used: Record<string, number> = {};
  const lost: Record<string, number> = {};
  const gain: Record<string, number> = {};
  const all: Record<string, number> = {};
  const note = (r: { id: string }, k: number) => {
    all[r.id] = (all[r.id] ?? 0) + k;
    const w = WARE_ROWS.find((x) => x.row === r.id);
    if (!w) return;
    const row = RECIPE[w.row];
    const plain = RECIPE[w.plain];
    const extra = (row.outMat!.qty - (plain.outMat!.qty * row.inputs[0].qty) / plain.inputs[0].qty) * p(row.outMat!.id);
    used[w.ware] = (used[w.ware] ?? 0) + k;
    gain[w.ware] = (gain[w.ware] ?? 0) + k * extra;
    if (extra < MAT[w.ware].baseValue) lost[w.ware] = (lost[w.ware] ?? 0) + k;
  };
  const once = sim.craftOnce.bind(sim);
  const many = sim.craftMany.bind(sim);
  vi.spyOn(sim, 'craftOnce').mockImplementation((a, r) => (note(r, 1), once(a, r)));
  vi.spyOn(sim, 'craftMany').mockImplementation((a, r, k) => (note(r, k), many(a, r, k)));
  seen.over.length = 0;
  seen.bids = 0;
  const me = refOf(g);
  // (the ware no row takes is seen where it is used up, at the water and in the rows)
  const spend = (g.sim as unknown as { spendWare(a: AgentState, w: string, n: number): void }).spendWare.bind(g.sim);
  vi.spyOn(g.sim as unknown as { spendWare(a: AgentState, w: string, n: number): void }, 'spendWare').mockImplementation((a, w, n) => ((used[w] = (used[w] ?? 0) + n), spend(a, w, n)));
  const LOOSE = ['ware_sinker', 'ware_seedpot'];
  for (const id of [...new Set(WARE_ROWS.map((w) => w.ware)), ...LOOSE]) placeOrder(m, g.settlement, g.now, me, 'sell', id, MAT[id].baseValue, LISTED);
  await pass(g, 24);
  const unsold = (id: string) => g.s.market.orders.filter((o) => o.owner === me && o.side === 'sell' && o.mat === id).reduce((s, o) => s + o.qty, 0);
  const loose = LOOSE.map((id) => ({ id, worth: MAT[id].baseValue, sold: LISTED - unsold(id), used: used[id] ?? 0, gain: NaN, lost: 0, able: NaN, plainDay: NaN, bids: bookDepth(m, id, 'buy'), best: +(bestBid(m, id)?.price ?? 0).toFixed(1) }));
  const rows = WARE_ROWS.map((w) => {
    const left = g.s.market.orders.filter((o) => o.owner === me && o.side === 'sell' && o.mat === w.ware).reduce((s, o) => s + o.qty, 0);
    const row = RECIPE[w.row];
    const able = g.s.agents.filter((a) => /crafter|merchant|hunter/.test(a.personality) && levelForXp(a.xp[row.skill]) >= row.level).length;
    return { id: w.ware, worth: MAT[w.ware].baseValue, sold: LISTED - left, used: used[w.ware] ?? 0, gain: +((gain[w.ware] ?? 0) / (used[w.ware] || 1)).toFixed(1), lost: lost[w.ware] ?? 0, able, plainDay: all[w.plain] ?? 0, bids: bookDepth(m, w.ware, 'buy'), best: +(bestBid(m, w.ware)?.price ?? 0).toFixed(1) };
  });
  if (process.env.HM_KILN_WHO)
    for (const w of WARE_ROWS) {
      const onSale = g.s.market.orders.filter((o) => o.mat === w.ware && o.side === 'sell' && o.owner !== me);
      console.log(w.ware, 'resold on the book', onSale.reduce((n, o) => n + o.qty, 0), 'at', onSale.map((o) => o.price.toFixed(1)).join(' '), 'left with', gone[w.ware] ?? 0, 'to the vendor', seen.vend[w.ware] ?? 0);
      const main = RECIPE[w.row].inputs[0];
      const who = g.s.agents.filter((a) => a.bag[w.ware] > 0);
      console.log(w.ware, who.map((a) => `${a.personality} ${a.online ? 'on' : 'off'} ${levelForXp(a.xp[RECIPE[w.row].skill])}: ${a.bag[w.ware]} with ${a.bag[main.id] ?? 0}, ${Math.round(a.gold)} gold`).join(' | '));
    }
  const price = (id: string) => `${id} ${avgPrice(m, id, g.now, 24 * HOUR).toFixed(1)}/${MAT[id].baseValue}`;
  return { rows: [...rows, ...loose], prices: process.env.HM_KILN_PRICES?.split(',').filter((id) => MAT[id]).map(price).join('  ') };
}

/** 3.2's gate: most sold at worth in a day, half of that used, no bid over its cap, nobody the poorer for it. */
function gate(rows: Awaited<ReturnType<typeof run>>['rows']) {
  expect(seen.bids).toBeGreaterThan(0);
  expect(seen.over).toEqual([]);
  for (const r of rows) {
    expect(r.sold, `${r.id} sold`).toBeGreaterThanOrEqual(0.6 * LISTED);
    expect(r.used, `${r.id} used`).toBeGreaterThanOrEqual(r.sold / 2);
    expect(r.lost, `${r.id} used for less than its worth`).toBe(0);
    expect(r.best, `${r.id}: the best bid is near worth`).toBeLessThanOrEqual(1.15 * r.worth + 0.05);
  }
}

describe('the market of the ware', () => {
  it('at home', async () => {
    const seed = env('HM_KILN_SEED', 42);
    const { rows, prices } = await run(new Game(newGame('Potter', seed), seed), env('HM_KILN_WARM', 24));
    console.log(`SOLO ${seed} bids ${seen.bids} over ${seen.over.length}\n${rows.map((r) => JSON.stringify(r)).join('\n')}\n${prices ?? ''}`);
    gate(rows);
  }, 600_000);
  it('in a shared realm', async () => {
    const { rows, prices } = await run(peopled(env('HM_KILN_FOLK', 200)), env('HM_KILN_WARM', 24));
    console.log(`REALM ${env('HM_KILN_FOLK', 200)} bids ${seen.bids} over ${seen.over.length}\n${rows.map((r) => JSON.stringify(r)).join('\n')}\n${prices ?? ''}`);
    gate(rows);
  }, 600_000);
});
