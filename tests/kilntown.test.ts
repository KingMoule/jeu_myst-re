// The Kiln in Brindlehollow (docs/design/skills-next.md §3.5): the plot `axle_3` on the realm, closed and open. Both
// states are loaded here, each on fresh modules (the closed one as tests/before-kiln.ts has it), and laid side by side.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

async function load(open: boolean) {
  vi.resetModules();
  vi.doMock('../src/data/kilnopen', () => ({ KILN_OPEN: open, whenKiln: <T>(rows: readonly T[]) => (open ? rows : []) }));
  // one after the other: after resetModules, imports side by side deadlock on an import cycle
  const gate = await import('../src/data/kilnopen');
  const realm = await import('../src/data/realm2');
  const town = await import('../src/data/towns/brindlehollow');
  const dress = await import('../src/render/three/kit/dress');
  const post = await import('../src/ui/fingerpost');
  const names = await import('../src/ui/realmmapdata');
  const harness = await import('../src/game/realm/harness');
  const game = await import('../src/game/game');
  const plans = await import('../src/game/realm/plan');
  const chunk = await import('../src/game/realm/chunk');
  const plan = town.BRINDLEHOLLOW;
  const hub = realm.REALM2_HUBS.find((h) => h.id === 'brindlehollow')!;
  const g = new game.Game(harness.harnessState('Tester', 7), 7, harness.harnessRealm());
  const at = g.world.towns![0];
  g.world.follow!(at.x, at.y, Infinity);
  [g.p.x, g.p.y] = [at.x + 0.5, at.y + 0.5];
  // the chunks the town and its doorsteps lie in
  const big = plans.realm2Plan(realm.REALM2_SEED);
  const seat = big.hub('brindlehollow')!;
  const chunks = [];
  for (let cy = (seat.y >> 6) - 2; cy <= (seat.y >> 6) + 2; cy++) for (let cx = (seat.x >> 6) - 2; cx <= (seat.x >> 6) + 2; cx++) chunks.push(chunk.realm2Chunk(big, cx, cy));
  return {
    open: gate.KILN_OPEN,
    plan,
    hub,
    at,
    stations: g.world.stations,
    houses: g.world.houses!,
    rows: post.fingerpostRows(plan, { x: at.x, y: at.y, services: hub.services }, g.world.stations, g.p, null, null),
    bodies: dress.dressTown(plan).bodies,
    serviceName: names.serviceName,
    ground: chunks.map(chunk.chunkHash),
    sites: chunks.flatMap((c) => c.sites).filter((s) => s.hub === 'brindlehollow'),
  };
}

type State = Awaited<ReturnType<typeof load>>;
let shut: State;
let lit: State;
beforeAll(async () => {
  shut = await load(false);
  lit = await load(true);
}, 120_000);
afterAll(() => vi.doUnmock('../src/data/kilnopen'));

const plot = (s: State) => s.plan.plots.find((p) => p.id === 'axle_3')!;
const HOUSE = { id: 'axle_3', key: '4', rect: [39, -8, 4, 5], storeys: 1.5, type: 'house', door: [41, -3], quarter: 'Downwind', street: 'Axle Street' };

describe('the Kiln on Axle Street', () => {
  it('without Kilncraft axle_3 is the house it was, and nothing knows of a kiln', () => {
    expect([shut.open, lit.open]).toEqual([false, true]);
    expect(plot(shut)).toEqual(HOUSE);
    expect(shut.hub.services).not.toContain('kiln');
    expect(shut.stations.filter((s) => s.id === 'kiln')).toEqual([]);
    expect(shut.houses.map((s) => s.plot)).toContain('axle_3');
    expect(shut.rows.map((r) => r.service)).not.toContain('kiln');
  });

  it('once open the plot takes the kiln, its rectangle and door where they were', () => {
    expect(plot(lit)).toEqual({ ...HOUSE, type: 'forge', service: 'kiln' });
    expect(lit.hub.services).toEqual([...shut.hub.services, 'kiln']);
    const body = lit.bodies.find((b) => b.id === 'axle_3')!;
    expect([body.spec.type, body.spec.service, body.spec.opt?.mark, body.spec.opt?.add]).toEqual(['forge', true, '#c4683f', ['sign', 'stores']]);
  });

  it('is one station more and one house less on the realm', () => {
    const kiln = lit.stations.filter((s) => s.id === 'kiln');
    expect(kiln).toHaveLength(1);
    expect(kiln[0]).toMatchObject({ name: 'Kiln', plot: 'axle_3', x: lit.at.x + 41, y: lit.at.y - 3, bx: lit.at.x + 39, by: lit.at.y - 8, w: 4, h: 5 });
    expect(lit.stations.map((s) => s.id).filter((id) => id !== 'kiln')).toEqual(shut.stations.map((s) => s.id));
    expect(lit.houses.map((s) => s.plot)).toEqual(shut.houses.map((s) => s.plot).filter((p) => p !== 'axle_3'));
    const houses = (s: State) => s.sites.filter((q) => q.kind === 'house').length;
    expect(houses(lit)).toBe(houses(shut) - 1);
    expect(lit.sites).toHaveLength(shut.sites.length);
  });

  it('moves no ground: the plan and the chunks are byte-equal open and closed', () => {
    expect(lit.plan.rows).toEqual(shut.plan.rows);
    expect(lit.ground).toEqual(shut.ground);
  });

  it('stands on the fingerpost after the yard, and has its name on the map', () => {
    const services = lit.rows.map((r) => r.service);
    expect(services).toEqual([...shut.rows.map((r) => r.service)].flatMap((s) => (s === 'mason_yard' ? [s, 'kiln'] : [s])));
    const row = lit.rows.find((r) => r.service === 'kiln')!;
    expect([row.name, row.icon, row.street, row.what, row.at?.station]).toEqual(['Kiln', '🏺', 'Axle Street', 'fire clay into ware', 'kiln']);
    expect(lit.serviceName('kiln')).toBe('Kiln');
  });
});
