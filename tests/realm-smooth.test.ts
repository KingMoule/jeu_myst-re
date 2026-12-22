// The shared realm's page moves with every frame (main.ts calls its update once a frame): what the view does in a step
// comes out the same however the time is cut into steps.
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { Q } from '../src/game/realm/wire';
import { RealmView, bindGame } from '../src/net/realmview';

/** A page's game of the realm, bound to a view whose character stands still at (x, y) until a test says otherwise. */
function page(at?: { x: number; y: number }, sp = 4.4) {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Page', 7), 7, cfg, buildHarnessWorld(cfg));
  g.wallClock = () => 1_800_000_000_000;
  const x = at?.x ?? Math.floor(g.p.x) + 0.5;
  const y = at?.y ?? Math.floor(g.p.y) + 0.5;
  const v = new RealmView();
  v.clock = () => 0;
  Object.assign(v.me, { x, y, hp: 100, sp });
  const { step } = bindGame(g, v, { send: () => {} });
  /** The server confirms a path: these tiles, as offsets from where the character stands. */
  const walk = (tiles: [number, number][]) => {
    v.path = tiles.map(([dx, dy]) => [Math.floor(x) + dx, Math.floor(y) + dy]);
    v.pathRev++;
  };
  /** `seconds` of play at `hz` steps a second. */
  const run = (seconds: number, hz: number) => {
    for (let i = 0; i < Math.round(seconds * hz); i++) step(1 / hz);
  };
  return { g, v, x, y, step, walk, run };
}

const east: [number, number][] = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, 0]);

describe('the realm page, a step every frame', () => {
  it('a second of walking a straight path ends at the same spot at 30, 60 and 144 steps a second', () => {
    const ends = [30, 60, 144].map((hz) => {
      const s = page();
      s.walk(east);
      s.run(1, hz);
      expect(s.g.p.y).toBeCloseTo(s.y, 9);
      return s.g.p.x - s.x;
    });
    for (const d of ends) expect(Math.abs(d - 4.4)).toBeLessThan(0.02);
  });

  it('at 60 steps a second, every step moves the player while the path lasts', () => {
    const s = page();
    s.walk(east);
    let steps = 0;
    do {
      const was = s.g.p.x;
      s.step(1 / 60);
      steps++;
      expect(s.g.p.x).toBeGreaterThan(was);
      expect(s.g.moving).toBe(true);
    } while (s.g.path.length && steps < 200);
    expect(steps).toBe(Math.ceil((8 / 4.4) * 60));
    expect(s.g.p.x).toBeCloseTo(s.x + 8, 9);
  });

  it('a step long enough to cross two tile centres loses no distance', () => {
    const s = page(undefined, 4);
    s.walk([
      [-1, 0],
      [-1, 1],
      [-1, 2],
      [-1, 3],
    ]);
    s.step(0.6); // 2.4 tiles: one west, one south, then 0.4 on
    expect(s.g.p.x).toBeCloseTo(s.x - 1, 9);
    expect(s.g.p.y).toBeCloseTo(s.y + 1.4, 9);
    expect(s.g.path).toHaveLength(2);
    expect(s.g.face).toBe(-1);
    expect(s.g.moving).toBe(true);
  });

  it('standing, the player settles on the server\'s spot as fast at any step rate', () => {
    const left = [30, 60, 144].map((hz) => {
      const s = page();
      s.step(1 / hz); // (the first step takes the message's correction: after it only the settling moves them)
      s.v.me.x = s.x + 1;
      s.run(0.5, hz);
      return s.x + 1 - s.g.p.x;
    });
    for (const d of left) expect(d).toBeCloseTo(Math.pow(1 - 8 / 30, 15), 9);
  });

  it('a node on ground that is not ready is not looked up, and gets its charges once it is', () => {
    const probe = page();
    const found = probe.g.world.nodesIn(probe.g.p.x - 48, probe.g.p.y - 48, probe.g.p.x + 48, probe.g.p.y + 48)[0];
    expect(found).toBeDefined();
    const s = page({ x: found.x + 0.5, y: found.y + 0.5 });
    const n = s.g.world.nodeOn(found.x, found.y)!;
    const world = s.g.world as typeof s.g.world & { ready(x: number, y: number): boolean };
    let made = false;
    const real = world.ready.bind(world);
    vi.spyOn(world, 'ready').mockImplementation((x, y) => (x === n.x && y === n.y ? made : real(x, y)));
    const looked = vi.spyOn(world, 'nodeOn');
    const looks = () => looked.mock.calls.filter(([x, y]) => x === n.x && y === n.y).length;
    n.charges = 5;
    s.v.nodes.set(`${n.x},${n.y}`, 1);
    // an adventurer said to be at work on it
    s.v.folk.apply({ a: [[1, 'Walker', n.x * Q, n.y * Q, 100, 3, 3, n.y * s.g.world.mapW + n.x, '#8b2e2e', '#2b1d0e', '#f1c6a5', 0, 0, 0]] }, 0);
    const rt = () => s.g.sim.runtimeOf(s.g.sim.byId('a1')!);

    s.run(2.5, 60);
    expect(looks()).toBe(0);
    expect(n.charges).toBe(5);
    expect(s.v.nodes.size).toBe(1);
    expect(rt().node).toBeNull();

    made = true;
    s.step(1 / 60);
    expect(rt().node).toBe(n);
    s.run(1, 60);
    expect(n.charges).toBe(1);
    // with no new message, the charges are laid on again once a second, whatever the step rate
    for (const hz of [30, 144]) {
      s.g.s.agents.length = 0;
      s.v.folk.apply({ d: [1] }, 1);
      s.step(1 / hz);
      looked.mockClear();
      s.run(5, hz);
      expect(looks()).toBeGreaterThanOrEqual(4);
      expect(looks()).toBeLessThanOrEqual(5);
    }
  });
});
