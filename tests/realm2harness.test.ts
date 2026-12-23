// Realm 2.0 R1.5 (docs/design/map2.md §10 R1.5 "done"): the dev harness runs the solo Game on the organic map. A
// headless walk from Brindlehollow to Hollin Cross by road, fighting and gathering on the way, with no errors; the
// awake ring follows the player (monsters and nodes from the awake chunks only); the in-memory save never touches the
// solo save.
import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { Game, type Monster } from '../src/game/game';
import { RealmGameWorld, WAKE_RADIUS, harnessRealm, harnessState } from '../src/game/realm/harness';
import { isMemoryOnly, loadGame, newGame, saveGame, setSaveStorage, type SaveStorage } from '../src/game/save';
import type { GatherNode } from '../src/game/world';

const DT = 1 / 30;

function harnessGame(seed = 7): { g: Game; w: RealmGameWorld } {
  const s = harnessState('Tester', seed);
  const g = new Game(s, seed, harnessRealm());
  g.wallClock = () => 1_800_000_000_000;
  return { g, w: g.world as RealmGameWorld };
}

/** Chebyshev tiles from the player. */
const ringDist = (g: Game, m: { x: number; y: number }) => Math.max(Math.abs(m.x - g.p.x), Math.abs(m.y - g.p.y));

/** Tick until `done` or `secs` of game time pass; false on the time-out. */
function run(g: Game, secs: number, done: () => boolean): boolean {
  for (let t = 0; t < secs; t += DT) {
    g.update(DT);
    if (done()) return true;
  }
  return false;
}

describe('the Realm 2.0 dev harness (R1.5)', () => {
  it('walks Brindlehollow -> Hollin Cross by road, fighting and gathering on the way', () => {
    const { g, w } = harnessGame();
    const plan = w.big.plan;
    const from = plan.hub('brindlehollow')!;
    const to = plan.hub('hollin_cross')!;
    // a seasoned wanderer: the road climbs to Hollin Cross's band (13-17)
    g.p.xp.combat = xpForLevel(30);
    for (const k of ['logging', 'mining', 'herbalism', 'fishing'] as const) g.p.xp[k] = xpForLevel(20);
    g.recalc();
    g.p.hp = g.stats.maxHp;
    // it starts in the capital's safe yard, near its middle, with the ring round it awake
    expect(Math.hypot(g.p.x - from.x, g.p.y - from.y)).toBeLessThan(8);
    expect(g.p.x).toBe(w.startAt.x);
    expect(w.safeAt(g.p.x, g.p.y)).toBe(true);
    expect(g.zoneName()).toBe('Brindlehollow');
    expect(w.awakeChunks().length).toBeGreaterThanOrEqual(4);
    expect(w.nodes.length).toBeGreaterThan(0);
    expect(w.stations.map((s) => s.id)).toEqual(expect.arrayContaining(['forge', 'market', 'vault', 'workbench']));
    expect(g.monsters.length).toBeGreaterThan(0);
    // every monster comes from an awake spawner near the player (the ring: chunks touching WAKE_RADIUS round it)
    for (const m of g.monsters) expect(ringDist(g, m)).toBeLessThan(WAKE_RADIUS + 64 + 4);

    const road = w.big.roadBetween('brindlehollow', 'hollin_cross')!;
    expect(road).toBeTruthy();
    const pts = road.legs.flatMap((l) => l.points);
    const ways: [number, number][] = [];
    for (const [x, y] of pts) {
      const last = ways[ways.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) >= 20) ways.push([x, y]);
    }
    ways.push([to.musterX, to.musterY]);

    const kills0 = g.p.stats.kills;
    let gathers = 0;
    let fights = 0;
    let picks = 0;
    const seenKinds = new Set<string>();
    const deaths0 = g.p.stats.deaths;
    for (const [x, y] of ways) {
      // the road may run through a ford or a bridge: walk to the nearest walkable tile of the waypoint
      let tx = x;
      let ty = y;
      if (!w.walkable(tx, ty)) {
        const a = w.approachTile(x, y, g.p.x, g.p.y);
        if (a) [tx, ty] = a;
      }
      expect(g.walkTo(tx, ty), `a path to ${tx},${ty}`).toBe(true);
      expect(run(g, 60, () => g.path.length === 0), `reached ${tx},${ty}`).toBe(true);
      for (const m of g.monsters) seenKinds.add(m.def.id);
      // a fight: the nearest monster of a fair level near the road (one in a few stops)
      if (fights < 6) {
        let best: Monster | null = null;
        let bd = 14;
        for (const m of g.monsters) {
          const d = Math.hypot(m.x - g.p.x, m.y - g.p.y);
          if (!m.dead && !m.elite && !w.safeAt(m.x, m.y) && m.level <= 20 && d < bd) ((best = m), (bd = d));
        }
        if (best) {
          fights++;
          const target = best;
          g.clickWorld(target.x, target.y);
          run(g, 40, () => target.dead || g.action === null);
          g.p.hp = g.stats.maxHp; // (a rest by the road)
        }
      }
      // a harvest: the nearest node the wanderer can work
      if (picks < 6) {
        let best: GatherNode | null = null;
        let bd = 12;
        for (const n of w.nodes) {
          const d = Math.hypot(n.x + 0.5 - g.p.x, n.y + 0.5 - g.p.y);
          if (n.charges > 0 && g.level(n.def.skill) >= n.def.level && d < bd) ((best = n), (bd = d));
        }
        if (best) {
          picks++;
          const node = best;
          const before = g.p.stats.gathered;
          g.clickWorld(node.x + 0.5, node.y + 0.5);
          // (struck off its harvest by something it fought, it moves on: it does not stand there until it falls)
          run(g, 30, () => g.p.stats.gathered > before || g.action === null);
          g.p.hp = g.stats.maxHp;
          if (g.p.stats.gathered > before) gathers++;
          g.action = null;
        }
      }
    }
    // there: Hollin Cross's yard
    expect(Math.hypot(g.p.x - to.musterX, g.p.y - to.musterY)).toBeLessThan(3);
    expect(g.zoneName()).toBe('Hollin Cross');
    expect(g.p.stats.deaths).toBe(deaths0);
    expect(fights).toBeGreaterThanOrEqual(3);
    expect(g.p.stats.kills - kills0).toBeGreaterThanOrEqual(2);
    expect(gathers).toBeGreaterThanOrEqual(2);
    expect(seenKinds.size).toBeGreaterThanOrEqual(3);
    // the ring followed: the capital's chunks fell asleep, their monsters left; the awake set stays bounded
    const capital = (from.musterY >> 6) * 32 + (from.musterX >> 6);
    expect(w.awakeChunks()).not.toContain(capital);
    expect(w.awakeChunks().length).toBeLessThanOrEqual(16);
    for (const m of g.monsters) if (m.spawner >= 0) expect(w.spawners[m.spawner].nextAt).not.toBe(Infinity);
    // the solo map's systems stayed out of it: no adventurers, no caravans
    expect(g.s.agents.length).toBe(0);
  });

  it('monsters of a chunk leave when it sleeps and come back when it wakes', () => {
    const { g, w } = harnessGame(3);
    const x0 = g.p.x;
    const y0 = g.p.y;
    const near = g.monsters.filter((m) => m.spawner >= 0).length;
    expect(near).toBeGreaterThan(0);
    const spawners0 = w.spawners.length;
    // jump far along the map (a dev teleport), then back
    const hc = w.big.plan.hub('hollin_cross')!;
    g.p.x = hc.musterX + 0.5;
    g.p.y = hc.musterY + 0.5;
    run(g, 2, () => false);
    for (let k = 0; k < 40; k++) g.update(DT); // the ring fills a chunk a tick
    for (const m of g.monsters) expect(ringDist(g, m)).toBeLessThan(WAKE_RADIUS + 64 + 4);
    g.p.x = x0;
    g.p.y = y0;
    for (let k = 0; k < 40; k++) g.update(DT);
    // the capital's spawners kept their indices (no new copies) and filled again
    const back = w.spawnersIn(x0 - WAKE_RADIUS, y0 - WAKE_RADIUS, x0 + WAKE_RADIUS, y0 + WAKE_RADIUS);
    expect(back.length).toBeGreaterThan(0);
    expect(w.spawners.length).toBeGreaterThan(spawners0);
    expect(back.every((s) => s.idx < spawners0)).toBe(true);
    expect(back.reduce((n, s) => n + s.alive, 0)).toBeGreaterThan(0);
  });

  it('never touches the solo save', () => {
    const mem = new Map<string, string>();
    const storage: SaveStorage = {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
    };
    setSaveStorage(storage);
    try {
      const solo = newGame('Solo', 11);
      expect(saveGame(solo)).toBe(true);
      const before = new Map(mem);
      const { g } = harnessGame(5);
      expect(isMemoryOnly(g.s)).toBe(true);
      run(g, 10, () => false);
      // every save path is a no-op for the harness's state (true: nothing to keep)
      expect(saveGame(g.s)).toBe(true);
      expect(new Map(mem)).toEqual(before);
      expect(loadGame()!.player.name).toBe('Solo');
    } finally {
      setSaveStorage(null);
    }
  });
});
