import { describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT, BOONS, tonicDef } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { countMat } from '../src/game/inventory';
import { applyTonics, computeStats, emptyXp } from '../src/game/state';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { pickHover, newHoverHit } from '../src/render/hover';
import { World } from '../src/game/world';
import { WORLD_SEED } from '../src/game/save';
import {
  FULL_AGE,
  MOON_BOON,
  MOON_CYCLE,
  RUIN_DAY,
  isFullMoon,
  isFullMoonNight,
  moonIndex,
  moonTick,
  realmDay,
  rollRuin,
  ruinAt,
  ruinSearched,
  searchRuin,
} from '../src/game/ruins';

const SEED = 2207;

function standAtRuin(g: Game, i: number) {
  const r = g.world.ruins[i];
  g.p.x = r.x + 0.5;
  g.p.y = r.y + 0.5;
  g.path = [];
}
/** A wall-clock time on the full-moon day of a cycle, at day phase `ph`. */
const fullMoonAt = (ph: number, cycle = 50_000) => (cycle * MOON_CYCLE + FULL_AGE) * DAY_CYCLE_MS + ph * DAY_CYCLE_MS;

describe('ruins', () => {
  it('records ruin and ring sites at the landmarks, on open ground, deterministically', () => {
    for (const seed of [WORLD_SEED, 4242, 99]) {
      const w = new World(seed);
      expect(w.ruins.length).toBeGreaterThanOrEqual(2);
      expect(w.rings.length).toBeGreaterThanOrEqual(3);
      for (const r of w.ruins) {
        expect(w.walkable(r.x, r.y)).toBe(true);
        expect(w.decor.some((d) => d.kind === 'pillar' && Math.abs(d.x - r.x) <= 1 && Math.abs(d.y - r.y) <= 1)).toBe(true);
      }
      for (const r of w.rings) expect(w.decor.filter((d) => d.kind === 'menhir' && Math.hypot(d.x - r.x, d.y - r.y) < 3.5).length).toBeGreaterThan(2);
    }
    expect(new World(4242).ruins).toEqual(new World(4242).ruins);
  });

  it('can be searched once per realm day per site', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.s.time = RUIN_DAY * 10 + 100;
    standAtRuin(g, 0);
    const gold = g.p.gold;
    expect(['found', 'relic']).toContain(searchRuin(g, 0));
    expect(g.p.gold).toBeGreaterThan(gold);
    expect(ruinSearched(g, 0)).toBe(true);
    const after = g.p.gold;
    expect(searchRuin(g, 0)).toBe('done');
    expect(g.p.gold).toBe(after);
    // another site is still fresh today; this one is again tomorrow
    if (g.world.ruins.length > 1) expect(ruinSearched(g, 1)).toBe(false);
    g.s.time += RUIN_DAY;
    expect(ruinSearched(g, 0)).toBe(false);
    expect(['found', 'relic']).toContain(searchRuin(g, 0));
    // too far away: nothing happens
    g.s.time += RUIN_DAY;
    g.p.x += 6;
    expect(searchRuin(g, 0)).toBe('far');
  });

  it('a click on a pillar walks there and searches; hover marks it', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const r = g.world.ruins[0];
    standAtRuin(g, 0);
    expect(ruinAt(g, r.x + 1, r.y + 1)).toBe(0);
    const hit = pickHover(g, r.x + 0.5, r.y + 0.5, newHoverHit());
    expect(hit.kind).toBe('gather');
    expect(hit.obj).toBe(r);
    g.clickWorld(r.x + 0.5, r.y + 0.5);
    expect(g.action).toEqual({ type: 'ruin', ruin: 0 });
    g.update(0.05);
    expect(ruinSearched(g, 0)).toBe(true);
  });

  it('the rare find is reachable, and the odds climb with dry searches', () => {
    let hits = 0;
    let hitsDry = 0;
    for (let d = 0; d < 400; d++) {
      if (rollRuin(SEED, 0, d, 2, 0).relic) hits++;
      if (rollRuin(SEED, 0, d, 2, 10).relic) hitsDry++;
      const r = rollRuin(SEED, 1, d, 3, 0);
      expect(MAT[r.mat]).toBeTruthy();
      expect(r.qty).toBeGreaterThan(0);
      expect(r.gold).toBeGreaterThan(0);
    }
    expect(hits).toBeGreaterThan(5);
    expect(hits).toBeLessThan(60);
    expect(hitsDry).toBeGreaterThan(hits * 3);
    // the same site and day always roll the same (no rerolls by reloading)
    expect(rollRuin(SEED, 2, 77, 3, 1)).toEqual(rollRuin(SEED, 2, 77, 3, 1));
  });

  it('a relic lands in the bags and has a use and a sane value', () => {
    const g = new Game(newGame('T', SEED), SEED);
    standAtRuin(g, 0);
    const save = (g.s.ruins = { d: {}, dry: 999, n: 0, relics: 0 });
    let day = 3;
    while (!rollRuin(g.s.seed, 0, day, g.world.ruins[0].z, 999).relic) day++;
    g.s.time = RUIN_DAY * day;
    expect(searchRuin(g, 0)).toBe('relic');
    expect(countMat(g.p.inv, 'ruin_relic')).toBe(1);
    expect(save.dry).toBe(0);
    expect(save.relics).toBe(1);
    const rc = RECIPE.forge_relic_gloam;
    expect(rc.inputs.some((i) => i.id === 'ruin_relic')).toBe(true);
    const inVal = rc.inputs.reduce((s, i) => s + MAT[i.id].baseValue * i.qty, 0);
    expect(MAT[rc.outMat!.id].baseValue * rc.outMat!.qty).toBeGreaterThanOrEqual(inVal * 0.8);
  });
});

describe('the full moon over the stones', () => {
  it('follows a fixed cycle on the light clock', () => {
    let full = 0;
    for (let d = 0; d < MOON_CYCLE * 4; d++) if (isFullMoon(d * DAY_CYCLE_MS + 1)) full++;
    expect(full).toBe(4);
    expect(isFullMoonNight(fullMoonAt(0.8))).toBe(true);
    expect(isFullMoonNight(fullMoonAt(0.3))).toBe(false);
    expect(isFullMoonNight(fullMoonAt(0.8) + DAY_CYCLE_MS)).toBe(false);
  });

  it('grants the boon once per full moon, only within a ring', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const ring = g.world.rings[0];
    const night = fullMoonAt(0.8);
    // outside a ring: nothing
    expect(moonTick(g, night, true)).toBe(false);
    g.p.x = ring.x + 0.5;
    g.p.y = ring.y + 0.5;
    // a full-moon day but broad daylight: nothing
    expect(moonTick(g, fullMoonAt(0.3), true)).toBe(false);
    expect(moonTick(g, night, true)).toBe(true);
    const b = (g.p.tonics ?? []).find((t) => t.id === MOON_BOON)!;
    expect(b.until).toBe(g.now + BOONS[MOON_BOON].buff.dur);
    expect(tonicDef(MOON_BOON)?.name).toBe('Moonlit Vigil');
    const base = computeStats(emptyXp(), {}).xpGain;
    expect(applyTonics(computeStats(emptyXp(), {}), g.p.tonics, g.now).xpGain).toBe(base + 20);
    // once per moon
    expect(moonTick(g, night + 60_000, true)).toBe(false);
    expect(g.s.ruins!.moon).toBe(moonIndex(night));
    // the next full moon gives it again
    expect(moonTick(g, night + MOON_CYCLE * DAY_CYCLE_MS, true)).toBe(true);
    // it wears off like a tonic
    // (the live tick reads the wall clock: pin it off the full moon, or a real full-moon night regrants it)
    const off = vi.spyOn(Date, 'now').mockReturnValue(fullMoonAt(0.3) + 2 * DAY_CYCLE_MS);
    try {
      g.s.time += 4000;
      g.update(0.05);
      expect((g.p.tonics ?? []).some((t) => t.id === MOON_BOON)).toBe(false);
    } finally {
      off.mockRestore();
    }
  });

  it('round-trips the ruins state through save/load (and repairs a damaged one)', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.s.time = RUIN_DAY * 5 + 10;
    standAtRuin(g, 0);
    searchRuin(g, 0);
    g.s.ruins!.moon = 1234;
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.ruins).toEqual(g.s.ruins);
    expect(back.ruins!.d[0]).toBe(realmDay(g.s.time));
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.ruins;
    expect(migrate(old).ruins).toBeUndefined();
    const bad = JSON.parse(JSON.stringify(g.s));
    bad.ruins = { d: { 0: 'x', 1: 3 }, dry: -2, n: 'q', relics: 1 };
    const fixed = migrate(bad).ruins!;
    expect(fixed).toEqual({ d: { 1: 3 }, dry: 0, n: 0, relics: 1 });
  });
});
