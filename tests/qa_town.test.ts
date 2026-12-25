// QA of the drawn capital (docs/design/town): ways to get stuck, shut out or led astray that the town's own tests leave open.
// Every tile inside the wall reached on foot, every service opened from each side of its building, a page and the server
// agreeing on what blocks, walks planned the server's way, a monster led to a gate, a fall, and the marker out of the walls.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import { PLACES } from '../src/data/places';
import { REALM2_REGIONS } from '../src/data/realm2';
import { Game } from '../src/game/game';
import { findTarget, throughGate, type GoalTarget, type GoalTargetSpec } from '../src/game/goalmarker';
import { markerSpots } from '../src/game/places';
import { arrivalSpot } from '../src/game/realm/arrival';
import { packChunk } from '../src/game/realm/chunkstore';
import { buildHarnessWorld, harnessRealm, harnessState, type RealmGameWorld } from '../src/game/realm/harness';
import { insideTown, townOf } from '../src/game/realm/town';
import { clickAt, pickTown } from '../src/game/townpick';
import { townOpts } from '../src/render/hover';
import { thingAtWorld } from '../src/ui/wikiways';

const cfg = harnessRealm();
const town = townOf(plan.hub)!;
/** A character of the page alone in the realm, the capital awake. */
function visit() {
  const w = buildHarnessWorld(cfg);
  const g = new Game(harnessState('Tester', 7), 7, cfg, w);
  g.wallClock = () => 1_800_000_000_000;
  const hub = w.big.plan.hub(plan.hub)!;
  w.follow(hub.x, hub.y, Infinity);
  const stand = (x: number, y: number) => {
    [g.p.x, g.p.y] = [x + 0.5, y + 0.5];
    g.path = [];
    g.action = null;
    g.openStation = null;
  };
  const run = (secs: number, done: () => boolean) => {
    for (let i = 0; i < secs * 20 && !done(); i++) g.update(0.05);
    return done();
  };
  return { w, g, hub, stand, run };
}
/** The tiles walked to from one, four ways, within `r` of the hub (offsets as `x,y`). */
function reached(w: RealmGameWorld, hub: { x: number; y: number }, r: number): Set<string> {
  const from: [number, number] = [Math.floor(w.startAt.x) - hub.x, Math.floor(w.startAt.y) - hub.y];
  const seen = new Set([from.join()]);
  const queue = [from];
  for (const [x, y] of queue)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, b] = [x + dx, y + dy];
      if (Math.max(Math.abs(a), Math.abs(b)) > r || seen.has(`${a},${b}`) || !w.walkable(hub.x + a, hub.y + b)) continue;
      seen.add(`${a},${b}`);
      queue.push([a, b]);
    }
  return seen;
}

describe('nobody is shut in or out', () => {
  const { w, hub } = visit();
  const seen = reached(w, hub, 90);

  it('every open tile in the walls and 20 tiles round them is walked to from the arrival point', () => {
    const shut: string[] = [];
    for (let y = -65; y <= 60; y++) for (let x = -70; x <= 75; x++) if (insideTown(town, x, y, 20) && w.walkable(hub.x + x, hub.y + y) && !seen.has(`${x},${y}`)) shut.push(`${x},${y}`);
    expect(shut).toEqual([]);
  });

  it('five hundred who wake where a house stands: each on a tile of their own that is walked to', () => {
    const taken = new Set<number>();
    const at = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const s = arrivalSpot(w, `p_${i}`, taken);
      const k = `${Math.floor(s.x) - hub.x},${Math.floor(s.y) - hub.y}`;
      expect(seen.has(k), k).toBe(true);
      at.add(k);
    }
    expect(at.size).toBe(500);
  });

  it("the way out of the croft's yard is open, and the town is reached from it", () => {
    const c = w.croft!;
    for (let y = c.by; y < c.by + c.h; y++) for (let x = c.bx; x < c.bx + c.w; x++) if (w.walkable(x, y)) expect(seen.has(`${x - hub.x},${y - hub.y}`), `${x - hub.x},${y - hub.y}`).toBe(true);
  });
});

describe('every service, from every side', () => {
  it('its building clicked from north, east, south and west of it, on each corner and its door: its window opens', () => {
    const { w, g, hub, stand, run } = visit();
    const seen = reached(w, hub, 60);
    const ui = { post: () => false, profile: () => {} };
    const bad: string[] = [];
    let opened = 0;
    // (a resident at work under a service's wall goes before that wall, never before its door: ui.md §2)
    const people = new Set<string>();
    for (const s of w.stations) {
      if (s.id === 'homestead' || Math.abs(s.x - hub.x) > 60 || Math.abs(s.y - hub.y) > 60) continue;
      const side = (dx: number, dy: number): [number, number] | null => {
        const [mx, my] = [s.bx + (s.w >> 1), s.by + (s.h >> 1)];
        for (let k = 1; k < 14; k++) for (const o of [0, 1, -1, 2, -2, 3, -3]) {
          const [x, y] = [mx + dx * k + (dx ? 0 : o), my + dy * k + (dx ? o : 0)];
          const out = x < s.bx || x >= s.bx + s.w || y < s.by || y >= s.by + s.h;
          if (out && seen.has(`${x - hub.x},${y - hub.y}`)) return [x, y];
        }
        return null;
      };
      const points: [number, number][] = [[s.x, s.y], ...(s.id === 'field' ? [] : ([[s.bx, s.by], [s.bx + s.w - 1, s.by], [s.bx, s.by + s.h - 1], [s.bx + s.w - 1, s.by + s.h - 1]] as [number, number][]))];
      for (const d of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const from = side(d[0], d[1]);
        if (!from) { bad.push(`${s.id}: no ground ${d}`); continue; }
        for (const [px, py] of points)
          for (const three of [true, false]) {
            stand(...from);
            if ((px !== s.x || py !== s.y) && pickTown(g, px + 0.5, py + 0.5, townOpts(g, three))[0]?.kind === 'resident') { people.add(`${s.id} ${px - hub.x},${py - hub.y}`); continue; }
            clickAt(g, px + 0.5, py + 0.5, townOpts(g, three), ui);
            if (run(25, () => g.openStation === s)) opened++;
            else bad.push(`${s.id} at ${px - hub.x},${py - hub.y} from ${from[0] - hub.x},${from[1] - hub.y} (${three ? '3D' : '2D'})`);
          }
      }
    }
    expect(bad).toEqual([]);
    expect([...people]).toEqual(['alembic 13,-13']);
    expect(opened).toBeGreaterThan(500);
  }, 120_000);
});

describe('the building of a bench', () => {
  it('is looked up as the bench wherever a click would open it', () => {
    const { g } = visit();
    let n = 0;
    for (const s of g.world.stations.filter((x) => ['forge', 'hearth', 'alembic'].includes(x.id)))
      for (let y = s.by; y < s.by + s.h; y++) for (let x = s.bx; x < s.bx + s.w; x++) {
        if (pickTown(g, x + 0.5, y + 0.5, townOpts(g, true))[0]?.station !== s) continue;
        n++;
        expect(thingAtWorld(g, x + 0.5, y + 0.5, true), `${s.id} ${x - s.bx},${y - s.by}`).toEqual({ station: s.id });
      }
    expect(n).toBeGreaterThan(30);
  });
});

describe('the page and the server', () => {
  it('block the same tiles: a page that made its own chunks, one that took them from the worker, whatever woke first', () => {
    const a = buildHarnessWorld(cfg);
    const b = buildHarnessWorld(cfg);
    const hub = a.big.plan.hub(plan.hub)!;
    // (as the page's stream does it: the record packed elsewhere, crossed as plain data, then adopted)
    for (let cy = (hub.y >> 6) + 2; cy >= (hub.y >> 6) - 2; cy--) for (let cx = (hub.x >> 6) + 2; cx >= (hub.x >> 6) - 2; cx--) b.big.store.adopt(structuredClone(packChunk(b.big.plan, cy * 32 + cx)));
    a.follow(hub.x, hub.y, Infinity);
    b.follow(hub.x + 60, hub.y - 60, Infinity);
    b.follow(hub.x, hub.y, Infinity);
    const differ: string[] = [];
    for (let y = -100; y <= 100; y++) for (let x = -100; x <= 100; x++) if (a.walkable(hub.x + x, hub.y + y) !== b.walkable(hub.x + x, hub.y + y)) differ.push(`${x},${y}`);
    expect(differ).toEqual([]);
    const list = (w: RealmGameWorld) => w.stations.map((s) => [s.id, s.x, s.y, s.plot].join()).sort();
    expect(list(b)).toEqual(list(a));
  }, 60_000);

  it("the server's walks between the town and 150 tiles round it: found, step by step, never through a wall", () => {
    const { w, hub } = visit();
    const seen = [...reached(w, hub, 150)].map((k) => k.split(',').map(Number));
    const inside = seen.filter(([x, y]) => insideTown(town, x, y));
    const outside = seen.filter(([x, y]) => !insideTown(town, x, y, 10));
    const r = new RNG(5);
    const bad: string[] = [];
    for (let i = 0; i < 160; i++) {
      let [p, q] = [r.pick(inside), r.pick(i % 4 ? outside : inside)];
      if (i % 2) [p, q] = [q, p];
      const path = w.big.planPath(hub.x + p[0], hub.y + p[1], hub.x + q[0], hub.y + q[1])?.rest();
      let [x, y] = [hub.x + p[0], hub.y + p[1]];
      let ok = !!path;
      for (const [a, b] of path ?? []) {
        if (Math.max(Math.abs(a - x), Math.abs(b - y)) > 1 || !w.walkable(a, b) || (a !== x && b !== y && (!w.walkable(a, y) || !w.walkable(x, b)))) ok = false;
        [x, y] = [a, b];
      }
      if (!ok || x !== hub.x + q[0] || y !== hub.y + q[1]) bad.push(`${p} -> ${q}: ends ${x - hub.x},${y - hub.y}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);
});

describe('danger at the gates', () => {
  it('a monster led to each open gate lets go: it never sets foot in the walls and never strikes on safe ground', () => {
    for (const gate of plan.gates.filter((q) => !q.shut)) {
      const { w, g, hub, stand, run } = visit();
      // (outside the safe ground, on the gate's side; it lives there for once, so no leash calls it home before the wall does)
      const len = Math.hypot(gate.out[0] - gate.at[0], gate.out[1] - gate.at[1]);
      const [ux, uy] = [(gate.out[0] - gate.at[0]) / len, (gate.out[1] - gate.at[1]) / len];
      let k = 1;
      while (w.safeAt(hub.x + gate.at[0] + ux * k, hub.y + gate.at[1] + uy * k)) k++;
      const me = w.approachTile(Math.round(hub.x + gate.at[0] + ux * (k + 7)), Math.round(hub.y + gate.at[1] + uy * (k + 7)), hub.x + gate.at[0], hub.y + gate.at[1])!;
      stand(...me);
      run(1, () => false);
      // (one whose own chunk is awake here: a sleeping one would leave the game)
      const m = g.monsters.filter((q) => !q.dead && !q.boss && !q.elite && !q.def.ranged).sort((a, b) => Math.hypot(a.x - me[0], a.y - me[1]) - Math.hypot(b.x - me[0], b.y - me[1]))[0];
      expect(m, gate.id).toBeTruthy();
      const from = w.approachTile(Math.round(me[0] + ux * 3), Math.round(me[1] + uy * 3), me[0], me[1])!;
      [m.x, m.y, m.homeX, m.homeY] = [from[0] + 0.5, from[1] + 0.5, from[0] + 0.5, from[1] + 0.5];
      m.target = g.actor.ref;
      m.hp = m.maxHp = 1e6;
      g.p.hp = g.stats.maxHp = 1e6;
      run(1, () => false);
      expect([m.target, g.monsters.includes(m)], `${gate.id}: it has them in hand`).toEqual([g.actor.ref, true]);
      expect(g.walkTo(Math.floor(w.startAt.x), Math.floor(w.startAt.y))).toBe(true);
      let [inside, steps, struck] = [0, 0, 0];
      let hp = g.p.hp;
      run(40, () => {
        const safe = w.safeAt(g.p.x, g.p.y);
        if (Math.hypot(m.x - m.homeX, m.y - m.homeY) > 0.5) steps++;
        if (insideTown(town, m.x - hub.x - 0.5, m.y - hub.y - 0.5)) inside++;
        if (safe && g.p.hp < hp) struck++;
        hp = g.p.hp;
        return false;
      });
      expect(w.inWalls(g.p.x, g.p.y), gate.id).toBe(true);
      expect([inside, struck], gate.id).toEqual([0, 0]);
      expect(steps, `${gate.id}: it gave chase`).toBeGreaterThan(0);
      expect(m.target, gate.id).not.toBe(g.actor.ref);
    }
  }, 60_000);

  it('a fall far out: awake at the arrival point, on open ground, and off again by any gate', () => {
    const { w, g, hub, stand } = visit();
    stand(hub.x + 120, hub.y + 5);
    g.playerDie('a test');
    expect([g.p.x, g.p.y]).toEqual([w.startAt.x, w.startAt.y]);
    expect(w.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    for (const gate of plan.gates.filter((q) => !q.shut)) expect(g.walkTo(hub.x + gate.out[0], hub.y + gate.out[1]) || g.walkTo(hub.x + gate.at[0], hub.y + gate.at[1]), gate.id).toBe(true);
    // the Stair is far, but a way leads there
    const [sx, sy] = w.delveAt!;
    const by = w.approachTile(sx, sy, g.p.x, g.p.y) ?? [sx, sy];
    expect(w.big.planPath(g.p.x, g.p.y, by[0], by[1])?.rest()).toBeTruthy();
  }, 60_000);
});

describe('the marker of a far thing, from inside the walls', () => {
  /** What the renderer points at (render/renderer.ts goalMark): v0.214.4's far lookups, then the gate. */
  const mark = (g: Game, w: RealmGameWorld, spec: GoalTargetSpec): [GoalTarget | null, GoalTarget | null] => {
    const t = findTarget(spec, { px: g.p.x, py: g.p.y, nodes: w.nodes, stations: w.stations, stationAt: (id) => w.stationNear(id, g.p.x, g.p.y), monsters: g.monsters, spots: markerSpots(w), zoneAt: (x, y) => w.farZoneAt(x, y), mapW: w.mapW, mapH: w.mapH });
    return [t, t && throughGate(t, g.p.x, g.p.y, w.gates, (x, y) => w.inWalls(x, y))];
  };
  const specs = (w: RealmGameWorld): GoalTargetSpec[] => [
    ...PLACES.filter((p) => w.siteOpen(p.id)).map((p): GoalTargetSpec => ({ spot: p.id }) as GoalTargetSpec),
    ...[...new Set(w.big.plan.regions().filter((r) => r.woven).map((r) => r.family))].map((zone): GoalTargetSpec => ({ zone: [zone] })),
    { spot: 'stair' } as GoalTargetSpec,
  ];

  it('is an open gate for every place and land outside, and makes no chunk', () => {
    const { w, g, hub, stand } = visit();
    expect(REALM2_REGIONS.length).toBeGreaterThan(3);
    const open = plan.gates.filter((q) => !q.shut).map((q) => `${q.at}`);
    const all = specs(w);
    expect(all.length).toBeGreaterThan(8);
    markerSpots(w); // (the Stair's own chunk is asked for once, as before the town)
    const size = w.big.store.size;
    const awake = w.awakeChunks().join();
    let led = 0;
    for (const [x, y] of [plan.arrive, plan.muster, ...Object.values(plan.meet), ...plan.plots.flatMap((p) => (p.door ? [p.door] : []))]) {
      stand(hub.x + x, hub.y + y);
      for (const spec of all) {
        const [far, to] = mark(g, w, spec);
        if (!far || w.inWalls(far.x, far.y)) continue;
        const at = [Math.floor(to!.x) - hub.x, Math.floor(to!.y) - hub.y].join();
        const gate = plan.gates.some((q) => !q.shut && Math.hypot(q.at[0] - x, q.at[1] - y) <= 3);
        if (!gate) (expect(open, `${JSON.stringify(spec)} from ${x},${y}`).toContain(at), led++);
        expect(to!.label).toBe(far.label);
      }
    }
    expect(led).toBeGreaterThan(300);
    expect(w.big.store.size).toBe(size);
    expect(w.awakeChunks().join()).toBe(awake);
  }, 60_000);

  it('followed on foot it leads out, without turning back from one gate to another', () => {
    const { w, g, hub, stand } = visit();
    const lost: string[] = [];
    for (const [x, y] of [plan.arrive, plan.muster, ...Object.values(plan.meet)])
      for (const spec of specs(w)) {
        stand(hub.x + x, hub.y + y);
        const first = mark(g, w, spec);
        if (!first[0] || w.inWalls(first[0].x, first[0].y)) continue;
        const gates: string[] = [];
        let n = 0;
        for (; n < 200 && w.inWalls(g.p.x, g.p.y); n++) {
          const [far, to] = mark(g, w, spec);
          const at = to === far ? 'out' : `${Math.floor(to!.x) - hub.x},${Math.floor(to!.y) - hub.y}`;
          if (at === 'out') break;
          if (gates[gates.length - 1] !== at) gates.push(at);
          const path = w.findPath(g.p.x, g.p.y, Math.floor(to!.x), Math.floor(to!.y));
          if (!path?.length) break;
          const step = path[Math.min(path.length, 3) - 1];
          [g.p.x, g.p.y] = [step[0] + 0.5, step[1] + 0.5];
        }
        if (n >= 200 || new Set(gates).size !== gates.length || gates.length > 2) lost.push(`${JSON.stringify(spec)} from ${x},${y}: ${gates.join(' then ')}`);
      }
    expect(lost).toEqual([]);
  }, 60_000);
});
