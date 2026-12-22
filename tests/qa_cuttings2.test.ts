import { expect, it, vi } from 'vitest';
import type * as Cuttings from '../src/game/cuttings';
import { SHADE_CROPS } from '../src/data/crops';
import { MAT, UNDERCROFT_MATS } from '../src/data/items';
import { Game } from '../src/game/game';
import { UNDERCROFT_CAP } from '../src/game/cuttings';
import { bookDepth } from '../src/game/market';
import { newGame, saveJson } from '../src/game/save';
import { Sim } from '../src/game/sim';

/** QA of ML3 slice 2: every cutting and crop in the realm came from a warden or a shaded bed, and none goes missing. */
const { made, used } = vi.hoisted(() => ({ made: {} as Record<string, number>, used: {} as Record<string, number> }));
const IDS = SHADE_CROPS.flatMap((c) => [c.seed, c.id]);
type Bag = Record<string, number>;
/** Books what `run` does to the bag: more of a good was made, less was used up. */
function booked<T>(bag: Bag, run: () => T): T {
  const was = IDS.map((id) => bag[id] ?? 0);
  const out = run();
  IDS.forEach((id, i) => {
    const d = (bag[id] ?? 0) - was[i];
    if (d > 0) made[id] = (made[id] ?? 0) + d;
    if (d < 0) used[id] = (used[id] ?? 0) - d;
  });
  return out;
}
vi.mock('../src/game/cuttings', async (orig) => {
  const m = await orig<typeof Cuttings>();
  return {
    ...m,
    agentCuttings: (...x: Parameters<typeof m.agentCuttings>) => {
      const found = m.agentCuttings(...x);
      for (const id of found) made[id] = (made[id] ?? 0) + 1;
      return found;
    },
    raiseCutting: (...x: Parameters<typeof m.raiseCutting>) => booked(x[1].bag, () => m.raiseCutting(...x)),
  };
});

it('a day offline: goods conserved, no bid over the cap, the same realm twice', () => {
  const proto = Sim.prototype as unknown as Record<string, (...x: unknown[]) => unknown>;
  for (const k of ['craftOnce', 'craftMany']) {
    const own = proto[k];
    vi.spyOn(proto, k).mockImplementation(function (this: unknown, ...x: unknown[]) {
      return booked((x[0] as { bag: Bag }).bag, () => own.apply(this, x));
    });
  }
  const day = () => {
    for (const id of IDS) made[id] = used[id] = 0;
    const g = new Game(newGame('Q', 91), 91);
    g.sim.catchUp(86400);
    return g;
  };
  const g = day();
  for (const id of IDS) {
    const held = g.s.agents.reduce((t, a) => t + (a.bag[id] ?? 0), 0) + bookDepth(g.s.market, id, 'sell') + (g.s.market.mailbox.mats[id] ?? 0);
    expect(made[id] - used[id], id).toBe(held);
  }
  expect(made.seed_undercap).toBeGreaterThan(0);
  expect(used.seed_undercap).toBeGreaterThan(0);
  const goods = new Set(UNDERCROFT_MATS.map((m) => m.id));
  for (const o of g.s.market.orders) if (o.side === 'buy' && goods.has(o.mat)) expect(o.price).toBeLessThanOrEqual(MAT[o.mat].baseValue * UNDERCROFT_CAP + 0.01);
  const text = (x: Game) => JSON.stringify({ ...JSON.parse(saveJson(x.s)), savedAt: 0, player: 0 });
  expect(text(day()) === text(g)).toBe(true);
}, 60000);
