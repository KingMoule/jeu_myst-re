// QA gate for the Keeping Pool (docs/design/keeping-pool.md): old saves, full bags, reloads, odd clocks, the Peatmaw.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { PEATMAW, POOL_BUNDLES, POOL_KNOT, POOL_KNOT_GOLD, POOL_KNOT_GOODS, POOL_RIPE } from '../src/data/keepingpool';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { peatmaw, poolState } from '../src/game/keepingpool';
import { placeSite, placeStage, usePlace } from '../src/game/places';
import { mailboxOf } from '../src/game/mail';
import { WORLD_SEED, migrate, newGame, saveJson } from '../src/game/save';
import type { PlaceSite } from '../src/game/world';

const ID = 'mf_pool';
const DAY = 24 * 3600;
const [HIDE] = POOL_BUNDLES;
const site = (g: Game): PlaceSite => placeSite(g, ID)!;
const load = (json: string) => {
  const g = new Game(migrate(JSON.parse(json)), WORLD_SEED);
  g.r = new RNG(7);
  return g;
};
const reload = (g: Game) => load(saveJson(g.s));
function stand(g: Game) {
  const s = site(g);
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  Object.assign(g.p, { x: x + 0.5, y: y + 0.5, hp: g.stats.maxHp });
  g.path = [];
}
/** A healthy player who has found the pool, stands by it and carries `n` bundles of hides. */
function ready(n = 1) {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.r = new RNG(7);
  stand(g);
  expect(usePlace(g, site(g))).toBe('look');
  addMat(g.p.inv, HIDE.put.id, HIDE.put.qty * n);
  return g;
}
const click = (g: Game) => usePlace(g, site(g));
/** What the player owns of a good: the bags and the mailbox. */
const owned = (g: Game, id: string) => countMat(g.p.inv, id) + (mailboxOf(g).mats[id] ?? 0);
/** Fill every free slot with full stacks of something the pool never touches. */
function stuff(g: Game) {
  for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] ??= { kind: 'mat', id: 'ore_copper', qty: 1 };
}
const steps = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 20; i++) g.update(1 / 20); };

describe('QA: the Keeping Pool', () => {
  it('an old save whose player and adventurer stand on the new tile: both moved to open ground, nothing else lost', () => {
    const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
    const s = site(g);
    Object.assign(g.p, { x: s.x + 0.5, y: s.y + 0.5 });
    Object.assign(g.s.agents[0], { x: s.x + 0.5, y: s.y + 0.5 });
    delete g.s.places;
    const l = reload(g);
    for (const who of [l.p, l.s.agents[0]]) expect(l.world.walkable(Math.floor(who.x), Math.floor(who.y))).toBe(true);
    expect(l.s.agents.length).toBe(g.s.agents.length);
    expect(poolState(l, ID).sunk).toBeNull();
    stand(l);
    expect(click(l)).toBe('look');
  });

  it('full bags on the first haul: the goods and the whole parcel wait in the mailbox, once', () => {
    const g = ready();
    expect(click(g)).toBe('sink');
    stuff(g);
    g.s.time += DAY;
    const before = Object.fromEntries([HIDE.out, ...POOL_KNOT_GOODS].map((it) => [it.id, owned(g, it.id)]));
    const gold = g.p.gold;
    expect(click(g)).toBe('haul');
    expect(owned(g, HIDE.out.id) - before[HIDE.out.id]).toBe(HIDE.out.qty[0]);
    for (const it of POOL_KNOT_GOODS) expect(owned(g, it.id) - before[it.id], it.id).toBe(it.qty);
    expect(g.p.gold - gold).toBe(POOL_KNOT_GOLD);
    expect(click(g)).toBe('need');
    const l = reload(g);
    expect(owned(l, HIDE.out.id)).toBe(owned(g, HIDE.out.id));
  });

  it('reloads between every step never pay the parcel twice nor lose the bundle, and the save is byte-stable', () => {
    let g = ready(3);
    const gold = g.p.gold;
    for (let round = 0; round < 3; round++) {
      expect(click(g)).toBe('sink');
      const json = saveJson(g.s);
      expect(saveJson(migrate(JSON.parse(json)))).toBe(json);
      g = load(json);
      stand(g);
      expect(click(g)).toBe('done');
      g.s.time += DAY;
      g = reload(g);
      stand(g);
      expect(click(g)).toBe('haul');
      g = reload(g);
      stand(g);
      expect(placeStage(g, ID)).toBe(POOL_KNOT);
    }
    expect(click(g)).toBe('need');
    expect(owned(g, HIDE.out.id)).toBe(HIDE.out.qty[0] * 3);
    expect(owned(g, HIDE.put.id)).toBe(0);
    expect(g.p.gold - gold).toBe(POOL_KNOT_GOLD);
  });

  it('a day turns at midnight sharp; a clock that goes back only makes it wait, and it is all there after', () => {
    const g = ready();
    g.s.time = 40 * DAY - 1;
    expect(click(g)).toBe('sink');
    expect(click(g)).toBe('done');
    g.s.time = 40 * DAY;
    expect(poolState(g, ID)).toMatchObject({ days: 1, qty: HIDE.out.qty[0] });
    g.s.time = 37 * DAY;
    expect(poolState(g, ID)).toMatchObject({ sunk: HIDE, days: 0, qty: 0, ripe: false });
    expect(click(g)).toBe('done');
    expect(owned(g, HIDE.out.id)).toBe(0);
    g.s.time = 39 * DAY + 2 * DAY + 5;
    expect(click(g)).toBe('haul');
    expect(owned(g, HIDE.out.id)).toBe(HIDE.out.qty[1]);
  });

  /** A ripe haul: the Peatmaw is up. */
  const woken = (n = 1) => {
    const g = ready(n);
    expect(click(g)).toBe('sink');
    g.s.time += DAY * POOL_RIPE;
    expect(click(g)).toBe('haul');
    expect(peatmaw(g)).toBeTruthy();
    return g;
  };
  const maws = (g: Game) => g.monsters.filter((m) => m.def.id === PEATMAW.id && !m.dead);

  it('the player falls to the Peatmaw in real play: they wake in town, keep the goods, and it is gone', () => {
    const g = woken();
    const had = owned(g, HIDE.out.id);
    g.p.hp = 1;
    g.invuln = 0;
    const deaths = g.p.stats.deaths;
    for (let i = 0; i < 20 * 60 && g.p.stats.deaths === deaths; i++) {
      g.p.hp = Math.min(g.p.hp, 1);
      g.update(1 / 20);
    }
    expect(g.p.stats.deaths).toBe(deaths + 1);
    steps(g, 10);
    expect(peatmaw(g)).toBeNull();
    expect(g.monsters.some((m) => m.def.id === PEATMAW.id)).toBe(false);
    expect(owned(g, HIDE.out.id)).toBe(had);
  });

  it('down the Stair and back, and a reload: no Peatmaw left behind, and the next one comes up alone', () => {
    const g = woken(2);
    enterDelve(g, 1, 5);
    steps(g, 1);
    expect(maws(g)).toHaveLength(0);
    leaveDelve(g);
    steps(g, 3);
    expect(maws(g)).toHaveLength(0);
    stand(g);
    expect(click(g)).toBe('sink');
    g.s.time += DAY * POOL_RIPE;
    expect(click(g)).toBe('haul');
    expect(maws(g)).toHaveLength(1);
    const json = saveJson(g.s);
    expect(json).not.toContain(PEATMAW.id);
    expect(maws(load(json))).toHaveLength(0);
  });

  it('a kill leaves a save that loads, and every drop is a known good', () => {
    const g = woken();
    g.hitMonster(peatmaw(g)!, 1e6, 'player');
    for (const d of PEATMAW.drops) expect(MAT[d.id]).toBeTruthy();
    steps(g, 2);
    expect(g.monsters.some((m) => m.def.id === PEATMAW.id)).toBe(false);
    const json = saveJson(g.s);
    expect(saveJson(migrate(JSON.parse(json)))).toBe(json);
    steps(load(json), 1);
  });

  // Fails on ced60f9: it comes up at distance 0, drawn behind the player, and never moves (no `behavior`: no hop).
  it('clicked from afar, the Peatmaw comes up where the player can see it, and it hops with a warning', () => {
    const g = ready();
    expect(click(g)).toBe('sink');
    g.s.time += DAY * POOL_RIPE;
    const s = site(g);
    g.p.y += 4;
    g.clickWorld(s.x + 0.5, s.y + 0.5);
    for (let i = 0; i < 20 * 15 && !peatmaw(g); i++) g.update(1 / 20);
    const m = peatmaw(g)!;
    expect(m).toBeTruthy();
    expect(Math.hypot(m.x - g.p.x, m.y - g.p.y)).toBeGreaterThanOrEqual(0.9);
    expect(m.def.behavior).toBe('leap');
  });
});
