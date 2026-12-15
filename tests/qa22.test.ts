import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { MOON_BOON, isFullMoonNight, ringAt } from '../src/game/ruins';
import { MONSTER } from '../src/data/monsters';
import { leaping } from '../src/game/behaviors';
import { TRAVEL_REF, travelRuntime, tripOf } from '../src/game/travel';

const SEED = 2222;
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A wall-clock time (ms) inside a full-moon night, searched with the moon helpers. */
function fullMoonNight(from = 1_765_000_000_000): number {
  for (let t = from; ; t += 60_000) if (isFullMoonNight(t)) return t + 5 * 60_000;
}

describe('QA 22: determinism', () => {
  it('a seeded realm does not depend on the real clock when Date.now is pinned (online wave, moon)', () => {
    const pinned = fullMoonNight();
    expect(isFullMoonNight(pinned)).toBe(true);
    const run = (system: number) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(system);
      vi.spyOn(Date, 'now').mockReturnValue(pinned);
      const rr = new RNG(22);
      vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
      const g = new Game(newGame('Wick', SEED), SEED);
      for (let s = 0; s < 2400; s++) g.update(0.5);
      const out = JSON.stringify(g.s).replace(/"uid":"[^"]*"/g, '"uid":""');
      vi.useRealTimers();
      vi.restoreAllMocks();
      return out;
    };
    // the real clock (what `new Date()` sees) sits at 08:00 then 20:00 local, the online wave's trough and peak:
    // only the pinned clock may count
    const d = new Date(2026, 11, 15, 8, 0, 0).getTime();
    const a = run(d);
    const b = run(d + 12 * 3600_000);
    expect(b).toBe(a);
  }, 40000);

  it('the moon follows the game\'s wall clock (one source of real time for the whole realm)', () => {
    const night = fullMoonNight();
    // Date.now says "no moon"; the game's own clock says "full moon": the clock wins
    let off = night;
    while (isFullMoonNight(off)) off += 3600_000;
    vi.spyOn(Date, 'now').mockReturnValue(off);
    const g = new Game(newGame('Wick', SEED), SEED);
    const ring = g.world.rings[0];
    g.p.x = ring.x + 0.5;
    g.p.y = ring.y + 1.5;
    expect(ringAt(g, g.p.x, g.p.y)).toBeTruthy();
    g.update(0.1);
    expect((g.p.tonics ?? []).some((t) => t.id === MOON_BOON)).toBe(false);
    g.wallClock = () => night;
    g.s.time += 2;
    g.update(0.1);
    expect((g.p.tonics ?? []).some((t) => t.id === MOON_BOON)).toBe(true);
  });
});

describe('QA 22: recent systems under load', () => {
  it('leapers and scorchers fighting the realm stay on walkable ground, near home, with finite numbers', () => {
    const g = new Game(newGame('T', 77), 77);
    g.p.hp = 1e9;
    g.sim.r = new RNG(3);
    const issues: string[] = [];
    let fights = 0;
    for (const id of ['troll', 'fen_leaper', 'kindlehound', 'moss_slime']) {
      const d = MONSTER[id];
      for (let k = 0; k < 12; k++) {
        const t = g.world.randomTileInZone(new RNG(k + 1), d.zone)!;
        g.spawnLoose(d, 10 + 8 * d.zone, t[0] + 0.5, t[1] + 0.5);
      }
    }
    for (let t = 0; t < 600; t++) {
      for (let i = 0; i < 10; i++) g.update(0.1);
      for (const m of g.monsters) {
        if (m.dead || (m.def.behavior !== 'leap' && m.def.behavior !== 'scorch')) continue;
        if (m.target) fights++;
        if (![m.x, m.y, m.hp].every(Number.isFinite)) issues.push(`nan ${m.def.id}`);
        if (!leaping(m) && !g.world.walkable(Math.floor(m.x), Math.floor(m.y))) issues.push(`off ground ${m.def.id}`);
        if (Math.hypot(m.x - m.homeX, m.y - m.homeY) > 20) issues.push(`strayed ${m.def.id}`);
      }
    }
    expect(fights).toBeGreaterThan(60); // enough fighting to exercise them (96 since the Stilt Lantern, world gen step 22, reshaped this seed)
    expect([...new Set(issues)]).toEqual([]);
  }, 40000);

  it('long walks: no companion keeps a travel errand without a trip, nor a trip without its leader', () => {
    const g = new Game(newGame('T', 31), 31);
    g.sim.r = new RNG(5);
    g.p.hp = 1e9;
    const issues = new Set<string>();
    const holdSince = new Map<string, number>();
    for (let t = 0; t < 1800; t++) {
      for (let i = 0; i < 4; i++) g.update(0.25);
      const rt = travelRuntime(g);
      for (const a of g.s.agents) if (a.task.ref === TRAVEL_REF && !tripOf(g, a.id)) issues.add('stray travel ref');
      for (const [id, tr] of rt.trips) {
        if (!g.sim.byId(id)) issues.add('trip of a departed adventurer');
        if (tr.lead && !rt.trips.get(tr.lead)) issues.add('companion without a leader');
        if (g.now - tr.since > 430) issues.add('trip never forgotten');
        if (!tr.hold) holdSince.delete(id);
        else if (!holdSince.has(id)) holdSince.set(id, g.now);
        else if (g.now - holdSince.get(id)! > 60) issues.add('companion waiting forever');
      }
    }
    expect(travelRuntime(g).arrived).toBeGreaterThan(10);
    expect([...issues]).toEqual([]);
  }, 40000);
});
