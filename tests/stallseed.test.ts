import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { STALL_COARSE_EVERY, STRUCT } from '../src/data/homestead';
import { CROP } from '../src/data/crops';
import { CROFTWALK_REF, ROUND, SOW_MIN, STALL_SITE, croftWalkRuntime, growerRound, sowSaved, stallBarterers, stallStand } from '../src/game/croftguests';
import { build, claimCroft, ensureHomestead, homeRuntime, homesteadCoarse, stockStall } from '../src/game/homestead';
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

describe('Adventurers × map 9: seed swaps at the gate stall offline', () => {
  function offline() {
    const g = croftGame({ ms: at(0.3) });
    addMat(g.p.inv, 'crop_moonbarley', 10);
    expect(stockStall(g, 'crop_moonbarley', 10, 2)).toBe(10);
    for (const x of g.s.agents) x.gold = 0; // nobody can buy: only swaps move the stall
    const a = grower(g, 1);
    a.bag.seed_hearthroot = 4;
    a.beliefs.seed_hearthroot = 3;
    a.beliefs.crop_moonbarley = 8;
    return { g, a };
  }

  it('a grower with saved seed swaps it in stallCoarse: goods conserved, no gold moves, the tally counts it', () => {
    const { g, a } = offline();
    const ids = ['crop_moonbarley', 'seed_hearthroot'];
    const before = census(g, ids);
    const gold = g.p.gold + g.s.agents.reduce((t, x) => t + x.gold, 0);
    let steps = 0;
    while (!g.s.homestead!.swapped && steps++ < 400) homesteadCoarse(g, STALL_COARSE_EVERY);
    const h = g.s.homestead!;
    expect(h.swapped).toEqual({ n: 3, seed: 2, times: 1 });
    expect(h.store.seed_hearthroot).toBe(2);
    expect(a.bag.crop_moonbarley).toBe(3);
    expect(h.stall!.n).toBe(7);
    expect(census(g, ids)).toEqual(before);
    expect(g.p.gold + g.s.agents.reduce((t, x) => t + x.gold, 0)).toBe(gold);
    expect(h.sold).toBeUndefined();
    // no line offline; told once at the first live tick back
    expect(homeRuntime(g).awaySwaps).toEqual({ times: 1, seed: 2 });
    run(g, 1);
    expect(homeRuntime(g).awaySwaps).toBeUndefined();
  });

  it('deterministic, and the tally survives a save round-trip (an old save without it loads)', () => {
    const r1 = offline();
    const r2 = offline();
    for (let i = 0; i < 200; i++) homesteadCoarse(r1.g, STALL_COARSE_EVERY), homesteadCoarse(r2.g, STALL_COARSE_EVERY);
    expect(r2.g.s.homestead).toEqual(r1.g.s.homestead);
    const s2 = migrate(JSON.parse(JSON.stringify(r1.g.s)));
    expect(s2.homestead!.swapped).toEqual(r1.g.s.homestead!.swapped);
    const old = JSON.parse(JSON.stringify(r1.g.s));
    delete old.homestead.swapped;
    const s3 = migrate(old);
    expect(s3.homestead!.swapped).toBeUndefined();
    expect(() => new Game(s3, WORLD_SEED).update(0.1)).not.toThrow();
    // a damaged tally is dropped
    const bad = JSON.parse(JSON.stringify(r1.g.s));
    bad.homestead.swapped = { n: -1, seed: 'x' };
    ensureHomestead(bad);
    expect(bad.homestead.swapped).toBeUndefined();
  });
});

describe('Adventurers × map 9: growers sow saved seed', () => {
  it('sowSaved uses up a saved seed of a crop they can grow, always keeping one back', () => {
    const g = croftGame({ ms: at(0.3) });
    const a = grower(g, 0);
    expect(sowSaved(g, a, 20, false)).toBeNull();
    a.bag.seed_hearthroot = 1;
    for (let i = 0; i < 50; i++) expect(sowSaved(g, a, 20, false)).toBeNull();
    a.bag.seed_hearthroot = 4;
    let n = 0;
    for (let i = 0; i < 200; i++) {
      const c = sowSaved(g, a, 20, false);
      if (c) expect(c.id).toBe('crop_hearthroot'), n++;
    }
    expect(n).toBe(4 - (SOW_MIN - 1));
    expect(a.bag.seed_hearthroot).toBe(SOW_MIN - 1);
    expect(croftWalkRuntime(g).sown).toBe(n);
    // a crop above their level is never sown
    const hi = Object.values(CROP).reduce((m, c) => (c.level > m.level ? c : m));
    a.bag[hi.seed] = 4;
    for (let i = 0; i < 100; i++) expect(sowSaved(g, a, hi.level - 1, false)?.id).not.toBe(hi.id);
  });

  it('scenario: a grower tending the commons rows sows their saved seed', () => {
    const g = croftGame({ ms: at(0.3) });
    const a = grower(g, 2);
    const f = g.world.stations.find((s) => s.id === 'field')!;
    a.x = f.bx + 3.5;
    a.y = f.by + 0.5;
    a.bag.seed_hearthroot = 4;
    a.task = { kind: 'farm', until: g.now + 1e6 };
    run(g, 400, () => croftWalkRuntime(g).sown > 0, 10);
    expect(croftWalkRuntime(g).sown).toBeGreaterThan(0);
    expect(a.bag.crop_hearthroot ?? 0).toBeGreaterThan(0);
  });
});

describe('Adventurers × map 9: clicking a stall looker opens the barter', () => {
  it('the looker waits, the player walks over, the barter book opens at the stall', () => {
    const g = croftGame({ ms: at(0.3) });
    const a = grower(g, 1);
    a.gold = 500;
    a.bag.ore_copper = 8;
    a.beliefs.ore_copper = 10;
    ROUND.chance = 1;
    expect(growerRound(g, a, 200)).toBe(true);
    // not at the stall yet: a click on them is a profile click
    expect(g.clickAgent(a.id)).toBe(false);
    expect(run(g, 90, () => stallBarterers(g).length > 0)).toBe(true);
    const other = g.s.agents.find((x) => x.id !== a.id)!;
    expect(g.clickAgent(other.id)).toBe(false);
    let opened: number | null = null;
    g.on('campBarter', (site: number) => (opened = site));
    expect(g.clickAgent(a.id)).toBe(true);
    expect(g.action).toEqual({ type: 'barter', site: STALL_SITE });
    expect(run(g, 30, () => opened !== null)).toBe(true);
    expect(opened).toBe(STALL_SITE);
    expect(a.task.ref).toBe(CROFTWALK_REF);
    const s = stallStand(g)!;
    expect(Math.hypot(g.p.x - s[0] - 0.5, g.p.y - s[1] - 0.5)).toBeLessThanOrEqual(3.2);
  });
});
