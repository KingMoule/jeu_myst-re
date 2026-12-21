import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { SEED_SWAP_LINES, STALL_BARTER_SOLD_LINES, STRUCT } from '../src/data/homestead';
import { CROP } from '../src/data/crops';
import {
  CROFTWALK_REF,
  ROUND,
  SEED_KEEP,
  STALL_SITE,
  croftWalkRuntime,
  growerRound,
  saveSeed,
  seedKeep,
  seedSwapFor,
  stallBarterers,
  stallStand,
} from '../src/game/croftguests';
import { barterBook, barterBuy, barterSell } from '../src/game/campbarter';
import { build, claimCroft, homeRuntime, stockStall } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import type { AgentState } from '../src/game/state';

const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const at = (phase: number) => BASE + phase * DAY_CYCLE_MS;
const ROUND0 = { ...ROUND };
afterEach(() => Object.assign(ROUND, ROUND0));

function croftGame(clock: { ms: number }) {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.wallClock = () => clock.ms;
  g.s.time = 100;
  g.p.gold = 50_000;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  claimCroft(g);
  for (const id of ['cottage', 'storehouse'] as const) {
    for (const m of STRUCT[id].levels[0].mats) addMat(g.p.inv, m.id, m.qty);
    expect(build(g, id)).toBe(true);
  }
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = g.now + 1e9;
  }
  g.s.nextAgentAt = Infinity;
  g.monsters.length = 0;
  for (const sp of g.world.spawners) sp.nextAt = Infinity;
  g.s.rift.opensAt = Infinity;
  homeRuntime(g).nextAt = Infinity;
  homeRuntime(g).stallAt = Infinity; // no passer-by buys on their own
  return g;
}

function grower(g: Game, k: number): AgentState {
  const a = g.s.agents.filter((x) => x.task.ref === undefined)[k];
  a.online = true;
  a.quitAt = Infinity;
  a.toggleAt = g.now + 1e9;
  a.xp.cultivation = xpForLevel(20);
  (g.sim as any).runtime(a);
  (g.sim as any).restat(a);
  a.hp = g.sim.stats(a).maxHp;
  a.x = TOWN_X + 0.5;
  a.y = TOWN_Y + 0.5;
  a.task = { kind: 'idle', until: g.now + 999 };
  a.bonds = { player: 60 };
  a.gold = 0; // no coin: the seed is all they can pay with
  g.sim.rt.get(a.id)!.path = [];
  for (const m of Object.keys(a.bag)) delete a.bag[m];
  return a;
}

const run = (g: Game, seconds: number, until?: () => boolean, fps = 20) => {
  for (let i = 0; i < seconds * fps; i++) {
    g.update(1 / fps);
    if (until?.()) return true;
  }
  return false;
};

/** Every unit of these goods, wherever it is: the player's bags, the storehouse, the stall, the adventurers' bags. */
function census(g: Game, ids: string[]) {
  const h = g.s.homestead!;
  const out: Record<string, number> = {};
  for (const id of ids) {
    let n = countMat(g.p.inv, id) + (h.store[id] ?? 0) + (h.stall?.id === id ? h.stall.n : 0);
    for (const a of g.s.agents) n += a.bag[id] ?? 0;
    out[id] = n;
  }
  return out;
}

/** A grower with seed, a round forced, run to the gate. */
function swapScenario(price: number) {
  const g = croftGame({ ms: at(0.3) });
  addMat(g.p.inv, 'crop_moonbarley', 10);
  expect(stockStall(g, 'crop_moonbarley', 10, price)).toBe(10);
  const a = grower(g, 1);
  a.bag.seed_hearthroot = 4;
  a.beliefs.seed_hearthroot = 3;
  a.beliefs.crop_moonbarley = 8;
  ROUND.chance = 1;
  const before = census(g, ['crop_moonbarley', 'seed_hearthroot']);
  const gold = g.p.gold + g.s.agents.reduce((t, x) => t + x.gold, 0);
  expect(growerRound(g, a, 200)).toBe(true);
  const s = stallStand(g)!;
  expect(run(g, 90, () => Math.floor(a.x) === s[0] && Math.floor(a.y) === s[1] && a.task.ref === CROFTWALK_REF && !g.sim.rt.get(a.id)!.path.length)).toBe(true);
  run(g, 0.5);
  return { g, a, before, gold };
}

describe('Adventurers × map 8: a grower swaps seed for produce at the gate stall', () => {
  it('scenario: the swap suits them, the seed goes to the storehouse, the produce to their bags, nothing made', () => {
    const { g, a, before, gold } = swapScenario(2);
    const h = g.s.homestead!;
    expect(croftWalkRuntime(g).swaps).toBe(1);
    // 4 hearthroot seed (worth 3g each at most) for 3 moonbarley at 2g: 6g of produce, 2 seeds
    expect(h.store.seed_hearthroot).toBe(2);
    expect(a.bag.seed_hearthroot).toBe(2);
    expect(a.bag.crop_moonbarley).toBe(3);
    expect(h.stall!.n).toBe(7);
    expect(census(g, ['crop_moonbarley', 'seed_hearthroot'])).toEqual(before);
    // no gold moved anywhere
    expect(g.p.gold + g.s.agents.reduce((t, x) => t + x.gold, 0)).toBe(gold);
    // the word on it is the swap's own (real numbers)
    const queue = (g.sim as any).replyQueue as { from: string; text: string }[];
    const said = queue.filter((m) => m.from === a.name).map((m) => m.text);
    const fill = (t: string) => t.split('{p}').join('Tester').split('{q}').join('2').split('{seed}').join('Hearthroot Seeds').split('{n}').join('3').split('{crop}').join('Moonbarley');
    expect(said.length).toBe(1);
    expect(SEED_SWAP_LINES.map(fill)).toContain(said[0]);
  });

  it('no swap when the stall price does not suit their belief', () => {
    const { g, a, before } = swapScenario(9);
    expect(croftWalkRuntime(g).swaps).toBe(0);
    expect(g.s.homestead!.store.seed_hearthroot ?? 0).toBe(0);
    expect(a.bag.seed_hearthroot).toBe(4);
    expect(g.s.homestead!.stall!.n).toBe(10);
    expect(census(g, ['crop_moonbarley', 'seed_hearthroot'])).toEqual(before);
  });

  it('no swap when the seed is worth more to them than the produce', () => {
    const g = croftGame({ ms: at(0.3) });
    addMat(g.p.inv, 'crop_moonbarley', 10);
    stockStall(g, 'crop_moonbarley', 10, 2);
    const a = grower(g, 1);
    a.bag.seed_hearthroot = 4;
    a.beliefs.crop_moonbarley = 2;
    a.beliefs.seed_hearthroot = 30; // the seed is dear to them; the player is only credited the General Goods price
    expect(seedSwapFor(g, a)).toBeNull();
    a.beliefs.seed_hearthroot = 3;
    a.beliefs.crop_moonbarley = 3;
    expect(seedSwapFor(g, a)).toEqual({ seed: 'seed_hearthroot', q: 2, n: 3 });
  });

  it('deterministic: the same seed and the same steps give the same swaps and bags', () => {
    const r1 = swapScenario(2);
    const r2 = swapScenario(2);
    expect(r2.a.bag).toEqual(r1.a.bag);
    expect(r2.g.s.homestead!.store).toEqual(r1.g.s.homestead!.store);
    expect([r2.a.x, r2.a.y]).toEqual([r1.a.x, r1.a.y]);
  });

  it('growers save a little seed from the commons rows and keep it off the post', () => {
    const g = croftGame({ ms: at(0.3) });
    const a = grower(g, 0);
    const c = CROP.crop_hearthroot;
    let n = 0;
    for (let i = 0; i < 400; i++) if (saveSeed(g, a, c)) n++;
    expect(n).toBe(SEED_KEEP);
    expect(a.bag[c.seed]).toBe(SEED_KEEP);
    const needs: Record<string, number> = {};
    seedKeep(a, needs);
    expect(needs[c.seed]).toBe(SEED_KEEP);
    expect(needs.seed_moonbarley).toBeUndefined();
  });

  it('a save made mid-walk loads with the walker released', () => {
    const g = croftGame({ ms: at(0.3) });
    const a = grower(g, 1);
    ROUND.chance = 1;
    expect(growerRound(g, a, 200)).toBe(true);
    run(g, 3);
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    const g2 = new Game(s2, WORLD_SEED);
    const b = g2.sim.byId(a.id)!;
    croftWalkRuntime(g2);
    expect(b.task.ref).toBeUndefined();
    expect(() => run(g2, 2)).not.toThrow();
  });
});

describe('Adventurers × map 8: guests at the stall barter through the campfire book', () => {
  it('scenario: a guest at the stall lingers while the player stands by, and a trade moves real goods and gold', () => {
    const g = croftGame({ ms: at(0.3) });
    const s = stallStand(g)!;
    g.p.x = s[0] + 1.5;
    g.p.y = s[1] + 0.5;
    const a = grower(g, 1);
    a.gold = 500;
    a.bag.ore_copper = 8;
    a.beliefs.ore_copper = 10;
    ROUND.chance = 1;
    expect(growerRound(g, a, 200)).toBe(true);
    expect(barterBook(g, STALL_SITE)).toBeNull();
    expect(run(g, 90, () => stallBarterers(g).length > 0)).toBe(true);
    const book = barterBook(g, STALL_SITE)!;
    expect(book.camp).toBeNull();
    const o = book.sells.find((x) => x.mat === 'ore_copper')!;
    expect(o.agent.id).toBe(a.id);
    expect(o.unit).toBe(12);
    // well past the usual look, they are still there while the player stands by
    run(g, 15);
    expect(stallBarterers(g).map((x) => x.id)).toEqual([a.id]);
    const pg = g.p.gold;
    const ag = a.gold;
    const acts: unknown[][] = [];
    g.on('act', (...x: unknown[]) => void acts.push(x));
    expect(barterBuy(g, STALL_SITE, a.id, 'ore_copper', 2)).toBe('ok');
    expect(acts).toEqual([['buy', 'ore_copper', 2, 'stall']]); // (Q11: no road camp's 'barter')
    expect(countMat(g.p.inv, 'ore_copper')).toBe(2);
    expect(a.bag.ore_copper).toBe(6);
    expect(g.p.gold).toBe(pg - 24);
    expect(a.gold).toBe(ag + 24);
    const queue = (g.sim as any).replyQueue as { from: string; text: string }[];
    const line = queue.filter((m) => m.from === a.name).pop()!;
    const fill = (t: string) => t.split('{p}').join('Tester').split('{q}').join('2').split('{mat}').join('Copper Ore').split('{gold}').join('24');
    expect(STALL_BARTER_SOLD_LINES.map(fill)).toContain(line.text);
    expect(barterSell(g, STALL_SITE, a.id, 'ore_copper', 1)).toBe('ok');
    expect(acts[1]).toEqual(['sell', 'ore_copper', 1, 'stall']);
    // the player walks off: the book closes, and the guest goes on their way
    g.p.x = s[0] + 12;
    expect(barterBook(g, STALL_SITE)).toBeNull();
    expect(run(g, 30, () => stallBarterers(g).length === 0)).toBe(true);
  });

  it('they do not linger forever', () => {
    const g = croftGame({ ms: at(0.3) });
    const s = stallStand(g)!;
    g.p.x = s[0] + 1.5;
    g.p.y = s[1] + 0.5;
    const a = grower(g, 1);
    ROUND.chance = 1;
    expect(growerRound(g, a, 200)).toBe(true);
    expect(run(g, 90, () => stallBarterers(g).length > 0)).toBe(true);
    expect(run(g, 60, () => stallBarterers(g).length === 0)).toBe(true);
  });
});
