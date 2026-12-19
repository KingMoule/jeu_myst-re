import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate, saveJson } from '../src/game/save';
import { RNG } from '../src/core/rng';
import { vendorFloor } from '../src/game/sim';
import { GLUT_FREE, GLUT_GEAR, GLUT_GEAR_FREE, GLUT_HALF, GLUT_MIN, glutFactor, vendorTake } from '../src/game/vendorglut';
import type { AgentState } from '../src/game/state';

const SEED = 919;
function game(): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  g.sim.r = new RNG(SEED);
  return g;
}
const bare = () => ({ gold: 0 }) as unknown as AgentState;

describe('Economy 9: vendor glut', () => {
  it('pays a normal haul in full', () => {
    const a = bare();
    expect(vendorTake(a, 'ore_copper', 2, GLUT_FREE, 0)).toBeCloseTo(2 * GLUT_FREE);
    expect(vendorTake(bare(), GLUT_GEAR, 40, 1, 0)).toBe(40);
  });

  it('pays less and less for a dump of one good, never below the floor share', () => {
    const a = bare();
    const big = vendorTake(a, 'ore_copper', 1, 1000, 0);
    expect(big).toBeLessThan(1000 * 0.35);
    expect(big).toBeGreaterThan(1000 * GLUT_MIN * 0.9);
    expect(glutFactor(a, 'ore_copper', 0)).toBeCloseTo(GLUT_MIN, 5);
    // another good from the same seller is untouched
    expect(vendorTake(a, 'log_pine', 1, 10, 0)).toBeCloseTo(10);
    // splitting the dump into small sales does not dodge it
    const b = bare();
    let split = 0;
    for (let i = 0; i < 100; i++) split += vendorTake(b, 'ore_copper', 1, 10, i);
    expect(split).toBeCloseTo(big, 0);
  });

  it('a seller recovers with time', () => {
    const a = bare();
    vendorTake(a, 'ore_copper', 1, 200, 0);
    const now = glutFactor(a, 'ore_copper', 0);
    const later = glutFactor(a, 'ore_copper', GLUT_HALF * 2);
    expect(later).toBeGreaterThan(now);
    expect(glutFactor(a, 'ore_copper', GLUT_HALF * 12)).toBe(1);
    vendorTake(a, 'ore_copper', 1, 1, GLUT_HALF * 12);
    expect(a.vend!.l.ore_copper).toBeLessThan(2); // the faded glut was dropped, only the new unit counts
  });

  it('gear has its own small allowance', () => {
    const a = bare();
    let got = 0;
    for (let i = 0; i < GLUT_GEAR_FREE; i++) got += vendorTake(a, GLUT_GEAR, 10, 1, 0);
    expect(got).toBeCloseTo(10 * GLUT_GEAR_FREE);
    expect(vendorTake(a, GLUT_GEAR, 10, 1, 0)).toBeLessThan(10);
  });

  it('a simulated adventurer dumping at the post is paid down, and the glut is saved', () => {
    const g = game();
    const a = g.s.agents[0];
    const mat = 'ore_copper';
    // no buyers, a belief at the floor: the whole bag goes to the vendor
    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== mat);
    g.s.market.history[mat] = Array.from({ length: 20 }, (_, i) => ({ t: g.now - i * 60, p: vendorFloor(mat), q: 50 }));
    a.bag = { [mat]: 600 };
    a.beliefs[mat] = vendorFloor(mat);
    const vin = g.s.ledger.goldIn.vendor ?? 0;
    g.sim.tradeAtPost(a);
    // (the vendor's gold in is the ledger's: the adventurer may also spend at the post in the same visit)
    const got = (g.s.ledger.goldIn.vendor ?? 0) - vin;
    expect(a.bag[mat] ?? 0).toBe(0);
    expect(got).toBeGreaterThan(vendorFloor(mat) * 600 * GLUT_MIN * 0.9);
    expect(got).toBeLessThan(vendorFloor(mat) * 600 * 0.5);
    expect(a.vend?.l[mat]).toBeGreaterThan(500);
    // save round-trip keeps the vendor's memory
    const back = migrate(JSON.parse(saveJson(g.s)));
    const b = back.agents.find((x) => x.id === a.id)!;
    expect(b.vend?.l[mat]).toBeCloseTo(a.vend!.l[mat], 3);
    // an old save without the field loads and the next sale pays in full
    const old = back.agents[1];
    delete old.vend;
    expect(vendorTake(old, mat, 2, 5, g.now)).toBe(10);
  });

  it('offline catch-up runs with the glut', () => {
    const g = game();
    g.sim.catchUp(6 * 3600);
    expect(g.s.agents.some((a) => a.vend && Object.keys(a.vend.l).length > 0)).toBe(true);
  });
});
