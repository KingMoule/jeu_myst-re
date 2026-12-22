import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame, saveJson } from '../src/game/save';
import { MAT, MATERIALS, UNDERCROFT_MATS } from '../src/data/items';
import { CUTTING_DEPTH } from '../src/data/crops';
import { agentCuttings, agentRunSeed } from '../src/game/cuttings';
import { agentDelve } from '../src/game/dungeon';
import { marketBuy } from '../src/game/playerops';
import { countMat } from '../src/game/inventory';
import { bestAsk } from '../src/game/market';
import { xpForLevel } from '../src/data/skills';
import { RNG } from '../src/core/rng';

/** ML3 slice 2: adventurers find, raise, brew and trade the Undercroft goods (docs/design/ml3-cuttings2.md). */
const SEED = 2212;
const IDS = UNDERCROFT_MATS.map((m) => m.id);

/** A realm with one strong online hunter, whose bag is empty. */
function realm() {
  const g = new Game(newGame('Tester', SEED), SEED);
  const a = g.s.agents[0];
  Object.assign(a, { online: true, personality: 'hunter', bag: {}, gold: 5000, deepest: 10 });
  a.xp.combat = xpForLevel(60);
  a.hp = g.sim.stats(a).maxHp;
  return { g, a };
}
/** Delve until a run brings a cutting back (the clock moves on between runs: it seeds the roll). */
function delveForCutting(g: Game, a: Game['s']['agents'][number]) {
  for (let i = 0; i < 300; i++) {
    g.s.time += 60;
    const seed = agentRunSeed(g, a);
    const res = agentDelve(g, a, new RNG(i + 1));
    expect(res.cuttings).toEqual(agentCuttings(seed, res.start, res.died ? res.depth - 1 : res.depth));
    if (res.cuttings!.length && !res.died) return res;
  }
  throw new Error('no cutting in 300 runs');
}

describe('ML3 slice 2: from the Stair to the player', () => {
  it('a delver finds a cutting, says so, lists it on the post, and the player buys it there', () => {
    const { g, a } = realm();
    const res = delveForCutting(g, a);
    const id = res.cuttings![0];
    expect(res.depth).toBeGreaterThanOrEqual(CUTTING_DEPTH);
    expect(a.bag[id]).toBeGreaterThan(0);
    expect(g.chat.some((c) => c.from === a.name && c.text.includes(MAT[id].name))).toBe(true);
    // a hunter raises nothing: the cutting is surplus, and goes up at about what they think it is worth
    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== id);
    (g.sim as unknown as { tradeAtPost(x: typeof a): void }).tradeAtPost(a);
    const ask = bestAsk(g.s.market, id)!;
    expect(ask.owner).toBe(a.id);
    expect(a.bag[id] ?? 0).toBe(0);
    expect(ask.price).toBeGreaterThan(MAT[id].baseValue * 0.5);
    expect(ask.price).toBeLessThan(MAT[id].baseValue * 2);
    g.p.gold = 5000;
    const gold = a.gold;
    marketBuy(g, id, ask.price, 1);
    expect(countMat(g.p.inv, id) + (g.s.market.mailbox.mats[id] ?? 0)).toBe(1);
    expect(a.gold).toBeGreaterThan(gold);
  });
});

describe('ML3 slice 2: older saves', () => {
  it('a save whose belief rows were written before these goods existed keeps every belief and gains the new ones', () => {
    const g = new Game(newGame('Elder', SEED), SEED);
    g.sim.catchUp(3600);
    // as v0.210.0 wrote it: the shorter material list, and rows no longer than it
    const raw = JSON.parse(saveJson(g.s));
    const n = MATERIALS.length - IDS.length;
    expect(raw.matKeys.slice(n)).toEqual(IDS);
    raw.matKeys.length = n;
    for (const a of raw.agents) a.beliefs.length = n;
    for (const s of raw.history.snaps) if (s.prices.length > n) s.prices.length = n;
    const rows = raw.agents.map((a: { beliefs: number[] }) => a.beliefs.slice());
    const keys: string[] = raw.matKeys.slice();
    const s = migrate(raw);
    s.agents.forEach((a, i) => {
      keys.forEach((k, j) => expect(a.beliefs[k]).toBe(rows[i][j]));
      for (const id of IDS) expect(a.beliefs[id]).toBe(MAT[id].baseValue);
    });
    // it plays on, and saves and loads with the longer list
    const back = new Game(s, SEED);
    back.sim.catchUp(3600);
    const again = importSave(exportSave(back.s));
    for (const a of again.agents) for (const m of MATERIALS) expect(a.beliefs[m.id]).toBeGreaterThan(0);
  });
});

describe('ML3 slice 2: the rest of the loop', () => {
  it.todo('a party deals the cuttings found round its members, leader first');
  it.todo('a seasoned grower raises a held cutting into its crop; a hunter, or a grower under its level, does not');
  it.todo('a deep run uses up one packed tonic and stew; a shallow run leaves them in the bag');
  it.todo('wants: bids on Undercroft goods never pass UNDERCROFT_CAP');
  it.todo('one offline absence of a day: the goods trade, beliefs stay finite and in bounds, no chat is said');
});
