// The capital's drawn town walked on the real map (docs/design/town/layout.md §5, ticket 9): every door and stand from
// where a newcomer arrives, within §2's limits on the live seed, the crafter's round, out through every gate, and home
// from the croft. tests/townplan.test.ts holds the grid to the same numbers; here the game's own paths walk the world.
import { describe, expect, it } from 'vitest';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import type { XY } from '../src/data/towns/types';
import { realm2Realm } from '../src/game/realm/bigworld';
import { buildHarnessWorld, type RealmGameWorld } from '../src/game/realm/harness';
import { insideTown, townOf } from '../src/game/realm/town';

const LIVE = 1122;
const town = townOf(plan.hub)!;

// each world is made once, its chunks round the capital awake
const worlds = [LIVE, 2, 42].map((seed) => {
  const t0 = performance.now();
  const w = buildHarnessWorld(realm2Realm(seed));
  const hub = w.big.plan.hub(plan.hub)!;
  w.follow(hub.x, hub.y, Infinity);
  console.log(`seed ${seed}: world made in ${Math.round(performance.now() - t0)} ms`);
  const at = ([x, y]: XY): XY => [hub.x + x, hub.y + y];
  const start: XY = [Math.floor(w.startAt.x), Math.floor(w.startAt.y)];
  return { seed, w, hub, at, start };
});

/** Tiles walked from one tile to another by the game's path (a diagonal 1.414); Infinity when there is none. */
function walk(w: RealmGameWorld, from: XY, to: XY): number {
  const path = w.findPath(from[0], from[1], to[0], to[1]);
  if (!path) return Infinity;
  let [x, y] = from;
  let len = 0;
  for (const [nx, ny] of path) {
    const [dx, dy] = [Math.abs(nx - x), Math.abs(ny - y)];
    if (dx > 1 || dy > 1 || !w.walkable(nx, ny)) return Infinity;
    len += dx && dy ? 1.414 : dx + dy;
    [x, y] = [nx, ny];
  }
  return x === to[0] && y === to[1] ? len : Infinity;
}

/** Every door and every stand, by the service it gives (else the plot's or prop's id). */
const spots = new Map<string, XY>();
for (const p of plan.plots) if (p.door) spots.set(p.service ?? p.id, p.door);
for (const p of plan.props) if (p.stand) spots.set(p.service ?? p.id, p.stand);

// §2: today's distance from the arrival point; everyday services may be a fifth further
const EVERYDAY: Record<string, number> = {
  board: 8.1, ledger: 8.1, vendor: 11.7, forge: 12.2, market: 14.2, bank: 18.1, workbench: 19.3, hearth: 20.2, runestone: 13.5,
  field: 14.3, alembic: 16.7, mason_yard: 20.2, guild_hall: 24.4,
};
// the two that pay for their quarters are under 9 tiles more than today (as townplan.test.ts has it)
const LIMITS: [string, number][] = [
  ...Object.entries(EVERYDAY).map(([s, d]): [string, number] => [s, d * 1.2]),
  ['lodge', 26.1 + 9],
  ['tannery', 24.1 + 9],
];
// §2: the crafter's round, door to door
const LEGS: [string, string, number][] = [
  ['bank', 'forge', 30.3], ['forge', 'workbench', 23.2], ['workbench', 'alembic', 31.2], ['alembic', 'market', 30.3],
  ['market', 'hearth', 26.7], ['hearth', 'bank', 34.9],
];

describe('Brindlehollow walked on the live map', () => {
  const { w, at, start } = worlds[0];
  const from = (s: string) => at(spots.get(s)!);

  it('keeps every service within its limit from the arrival point', () => {
    expect(start).toEqual(at(plan.arrive));
    const got = LIMITS.map(([s, limit]) => ({ s, limit, tiles: walk(w, start, from(s)) }));
    console.log(got.map((g) => `${g.s} ${g.tiles.toFixed(1)}/${g.limit.toFixed(1)}`).join(', '));
    expect(got.filter((g) => !(g.tiles <= g.limit))).toEqual([]);
  });

  it('keeps the six legs of the round a crafter walks', () => {
    const got = LEGS.map(([a, b, limit]) => ({ leg: `${a} - ${b}`, limit, tiles: walk(w, from(a), from(b)) }));
    console.log(got.map((g) => `${g.leg} ${g.tiles.toFixed(1)}/${g.limit}`).join(', '));
    expect(got.filter((g) => !(g.tiles <= g.limit))).toEqual([]);
  });
});

for (const { seed, w, hub, at, start } of worlds)
  describe(`Brindlehollow reached on seed ${seed}`, () => {
    const there = (from: XY, to: XY) => walk(w, from, to) < Infinity;
    const off = ([x, y]: XY) => `${x - hub.x},${y - hub.y}`;

    it('has a way from the arrival point to every door and stand', () => {
      expect([...spots].filter(([, p]) => !there(start, at(p))).map(([s, p]) => `${s}: ${off(start)} -> ${p}`)).toEqual([]);
    });

    it('leads out through every gate and 30 tiles beyond', () => {
      const open = plan.gates.filter((g) => !g.shut);
      expect(open.map((g) => g.id)).toEqual(['bridge', 'levels', 'kindling', 'fell', 'croft']);
      const lost: string[] = [];
      const seen: string[] = [];
      for (const g of open) {
        const gate = at(g.at);
        // 30 tiles further out, the way the gate looks, as near that line as the ground allows (a lake lies on it on seed 2)
        const [dx, dy] = [g.out[0] - g.at[0], g.out[1] - g.at[1]];
        const n = Math.sqrt(dx * dx + dy * dy);
        let far: XY | null = null;
        let best = Infinity;
        for (let j = -45; j <= 45; j++)
          for (let i = -45; i <= 45; i++) {
            const on = (i * dx + j * dy) / n;
            const aside = Math.abs(i * dy - j * dx) / n;
            const score = aside * 100 + on;
            if (on < 30 || on > 33 || aside > 30 || score >= best || !w.walkable(gate[0] + i, gate[1] + j)) continue;
            best = score;
            far = [gate[0] + i, gate[1] + j];
          }
        if (!far) {
          lost.push(`${g.id}: nothing walks 30 tiles beyond ${off(gate)}`);
          continue;
        }
        expect(insideTown(town, far[0] - hub.x, far[1] - hub.y), g.id).toBe(false);
        const [to, on] = [walk(w, start, gate), walk(w, gate, far)];
        if (to === Infinity) lost.push(`${g.id}: ${off(start)} -> ${off(gate)}`);
        if (on === Infinity) lost.push(`${g.id}: ${off(gate)} -> ${off(far)}`);
        if (!there(start, far)) lost.push(`${g.id}: ${off(start)} -> ${off(far)}`);
        seen.push(`${g.id} ${to.toFixed(1)} + ${on.toFixed(1)} to ${off(far)}`);
      }
      console.log(`seed ${seed}: ${seen.join(', ')}`);
      expect(lost).toEqual([]);
    });

    // Seed 2 lays the river over the croft's gate, before the town as after it. Every realm runs on REALM2_SEED, so it is
    // a known limit (docs/ROADMAP.md), kept visible: when the croft is moved off the water there, this turns red.
    (seed === 2 ? it.fails : it)("has a way home from the croft's gate", () => {
      const c = w.croft!;
      const tiles = walk(w, [c.gx, c.gy], start);
      console.log(`seed ${seed}: croft gate ${off([c.gx, c.gy])} -> arrival ${tiles.toFixed(1)}`);
      expect(tiles, `${off([c.gx, c.gy])} -> ${off(start)}`).toBeLessThan(Infinity);
    });

    it('is stopped by what stands there: the gate leaves, the oak, a stall', () => {
      for (const id of ['bridge_leaf_n', 'bridge_leaf_s', 'slack_oak', 'stall_1']) {
        const [x, y, wide, deep] = plan.props.find((p) => p.id === id)!.rect;
        for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) expect(w.walkable(...at([x + i, y + j])), `${id} at ${x + i},${y + j}`).toBe(false);
      }
    });
  });
