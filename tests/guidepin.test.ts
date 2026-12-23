// The road guide led to a ground (docs/design/town/people.md §7, ticket P6): `Guide.setGround`, src/game/realm/guide.ts.
// A guide on a real map: `const cfg = harnessRealm(); const guide = buildHarnessWorld(cfg).guide` (src/game/realm/harness.ts, as
// tests/r2live-kit.ts); a ground to lead to: the middle of a district of `plan.core.districts`, some 300 tiles off.
import { describe, expect, it, vi } from 'vitest';
import { Guide, GROUND_NEAR } from '../src/game/realm/guide';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import type { GroundTarget } from '../src/game/worldlike';

const world = buildHarnessWorld(harnessRealm());
const big = world.guide.big;
const plan = big.plan;
const start = world.startAt;
const crow = (g: { x: number; y: number }, x = start.x, y = start.y) => Math.hypot(g.x + 0.5 - x, g.y + 0.5 - y);
const grounds: GroundTarget[] = plan.core.districts
  .filter((d) => !d.pocket && plan.isWoven(d.region))
  .map((d) => ({ x: d.centre[0], y: d.centre[1], name: d.id, band: d.band }));
/** The district whose middle is nearest to 300 tiles off, and another. */
const [far, other] = [...grounds].sort((a, b) => Math.abs(crow(a) - 300) - Math.abs(crow(b) - 300));
const guide = () => new Guide(big, 'brindlehollow');

describe('a pin on a ground', () => {
  it("setGround: pin.ground, hub '', the ground's name, band and point; the distance is by road, longer than the crow's", () => {
    const g = guide();
    const made = big.store.made;
    g.setGround(far);
    g.update(start.x, start.y, 0);
    expect(g.pin).toMatchObject({ ground: true, hub: '', name: far.name, band: far.band, x: far.x + 0.5, y: far.y + 0.5, arrived: false });
    expect(g.pin!.dist).toBeGreaterThan(crow(far));
    // asking the way makes and wakes no chunk
    expect(big.store.made).toBe(made);
  });

  it('tilesTo says what the pin will, pinned or not, and keeps it while the player stands', () => {
    const g = guide();
    for (const to of grounds) {
      const told = g.tilesTo(to.x + 0.5, to.y + 0.5, start.x, start.y);
      g.setGround(to);
      g.update(start.x, start.y, 0);
      expect(told, to.name).toBe(g.pin!.dist);
      g.setGround(null);
    }
    const near = vi.spyOn(big.roads, 'nearestOpen');
    const there = g.tilesTo(far.x, far.y, start.x + 2, start.y);
    expect(near).not.toHaveBeenCalled();
    expect(g.tilesTo(far.x, far.y, start.x + 40, start.y)).not.toBe(there);
    near.mockRestore();
  });

  it('walking the aim points one after the other ends within 6 tiles of it', () => {
    const made = big.store.made;
    for (const to of grounds) {
      const g = guide();
      g.setGround(to);
      let { x, y } = start;
      for (let now = 0; now < 1000; now++) {
        g.update(x, y, now);
        if (!g.pin?.ground) break;
        (x = g.pin.aimX), (y = g.pin.aimY);
      }
      expect(crow(to, x, y), to.name).toBeLessThanOrEqual(GROUND_NEAR);
    }
    expect(big.store.made).toBe(made);
  });

  it('set from inside the walls, the arrow leads out by an open gate', () => {
    const open = world.gates.filter((g) => !g.shut);
    // the middle of town and just inside each gate
    const froms = [[start.x, start.y], ...open.map((g) => [g.x + 0.5 + Math.sign(start.x - g.x) * 4, g.y + 0.5 + Math.sign(start.y - g.y) * 4])];
    for (const [fx, fy] of froms) {
      expect(world.inWalls(fx, fy)).toBe(true);
      for (const to of grounds) {
        const g = guide();
        g.setGround(to);
        // aim to aim: the last one inside the walls is a gate
        let x = fx, y = fy, lx = x, ly = y;
        for (let now = 0; now < 100 && world.inWalls(x, y); now++) {
          g.update(x, y, now);
          (lx = x), (ly = y), (x = g.pin!.aimX), (y = g.pin!.aimY);
        }
        expect(world.inWalls(x, y), `${to.name} from ${fx},${fy}`).toBe(false);
        expect(Math.min(...open.map((o) => Math.hypot(o.x + 0.5 - lx, o.y + 0.5 - ly))), `${to.name} from ${fx},${fy}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it("within 6 tiles: the ground's pin is gone and the hub's is back on the same update", () => {
    const g = guide();
    const near = far.x + 0.5 - GROUND_NEAR - 0.5;
    g.setGround(far);
    g.update(near, far.y + 0.5, 0);
    expect(g.pin!.ground).toBe(true);
    // a step later: neither the second nor the 4 tiles that refresh a pin have passed
    g.update(near + 1, far.y + 0.5, 0.1);
    const hub = guide();
    hub.update(near + 1, far.y + 0.5, 0.1);
    expect(hub.pin!.hub).toBe('hollin_cross');
    expect(g.pin).toEqual(hub.pin);
  });

  it('another setGround replaces it at once; null takes it off; setTarget leaves it on, and shows once it is off', () => {
    const g = guide();
    g.setGround(far);
    g.update(start.x, start.y, 0);
    g.setGround(other);
    g.update(start.x, start.y, 0.1);
    expect(g.pin!.name).toBe(other.name);
    expect(g.setTarget('brindlehollow')).toBe(true);
    g.update(start.x, start.y, 0.2);
    expect(g.pin!.name).toBe(other.name);
    g.setTarget(null);
    expect(g.pin!.name).toBe(other.name);
    g.setTarget('hollin_cross');
    g.setGround(null);
    expect(g.pin).toBeNull();
    g.update(start.x, start.y, 0.3);
    expect(g.pin).toMatchObject({ hub: 'hollin_cross' });
    expect(g.pin!.ground).toBeUndefined();
  });

  it('with no hub target and the ground reached: pin is null', () => {
    const g = guide();
    g.setTarget(null);
    g.setGround(far);
    g.update(start.x, start.y, 0);
    expect(g.pin!.ground).toBe(true);
    g.update(far.x + 0.5, far.y + 0.5, 0.1);
    expect(g.pin).toBeNull();
    g.update(start.x, start.y, 9);
    expect(g.pin).toBeNull();
  });

  it("two guides on one world: one's ground never shows on the other", () => {
    const a = guide();
    const b = guide();
    a.setGround(far);
    a.update(start.x, start.y, 0);
    b.update(start.x, start.y, 0);
    expect(a.pin!.ground).toBe(true);
    expect(b.pin).toMatchObject({ hub: 'hollin_cross' });
    expect(b.pin!.ground).toBeUndefined();
  });
});
