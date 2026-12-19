import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, migrate, newGame } from '../src/game/save';
import { MAP_H, MAP_W, OUTPOST_H, OUTPOST_W, STAKE_POST_L, STAKE_POST_R, STAKE_STONE, T, TOWN_X, TOWN_Y, World, type OutpostSite } from '../src/game/world';
import { roadRoute } from '../src/game/outpost';
import { OUTPOST_ID, OUTPOSTS, SCORCH_HOUSES, SCORCH_ID, SCORCH_SHUT, SCORCH_WELL_TIP } from '../src/data/outpost';
import { firebowlRows, stoneStakeRows } from '../src/render/outpost';

const SEEDS = [WORLD_SEED, 4242, 3141];

/** Tiles reachable from the town square by orthogonal steps (optionally with some tiles opened). */
function flood(w: World, open?: (x: number, y: number) => boolean): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = (y + dy) * MAP_W + x + dx;
      if (seen[ni] || !(w.walkable(x + dx, y + dy) || open?.(x + dx, y + dy))) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

const scorch = (w: World): OutpostSite => w.outposts.find((o) => o.id === SCORCH_ID)!;

describe('Outpost 2: Scorchwell Redoubt in the world', () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: a stone-walled camp out in the Ashen Reach, a road to its gate, cutting no path`, () => {
      const w = new World(seed);
      const o = scorch(w);
      expect(o, 'Scorchwell').toBeTruthy();
      expect([o.w, o.h]).toEqual([OUTPOST_W, OUTPOST_H]);
      // in the Ashen Reach: its yard's middle and most of its ground
      expect(w.zoneAt(o.bx + 7, o.by + 5)).toBe(3);
      let ash = 0;
      for (let y = o.by; y < o.by + o.h; y++) for (let x = o.bx; x < o.bx + o.w; x++) ash += w.zoneAt(x, y) === 3 ? 1 : 0;
      expect(ash).toBeGreaterThan(o.w * o.h * 0.7);
      const d = Math.hypot(o.bx + o.w / 2 - TOWN_X, o.by + o.h / 2 - TOWN_Y);
      expect(d).toBeGreaterThanOrEqual(66);
      expect(d).toBeLessThanOrEqual(88);
      // Sallowmere is still there (step 16 untouched), and the two keep their distance
      const s = w.outpost!;
      expect(s.id).toBe(OUTPOST_ID);
      expect(w.outposts.map((x) => x.id)).toEqual([OUTPOST_ID, SCORCH_ID]);
      expect(w.outposts[0]).toBe(s);
      const gap = Math.max(s.bx - (o.bx + o.w), o.bx - (s.bx + s.w), s.by - (o.by + o.h), o.by - (s.by + s.h));
      expect(gap).toBeGreaterThanOrEqual(24);
      // the stone-footed wall, the gate between two posts, the beacon brazier in the yard
      const stakes = new Map(w.decor.filter((x) => x.kind === 'stake').map((x) => [w.idx(x.x, x.y), x.v ?? 0]));
      for (let y = o.by; y < o.by + o.h; y++)
        for (let x = o.bx; x < o.bx + o.w; x++) {
          const edge = x === o.bx || y === o.by || x === o.bx + o.w - 1 || y === o.by + o.h - 1;
          const gate = y === o.gy && Math.abs(x - o.gx) <= 1;
          expect(stakes.has(w.idx(x, y)), `${x},${y}`).toBe(edge && !gate);
          if (edge && !gate) {
            expect(stakes.get(w.idx(x, y))! >= STAKE_STONE).toBe(true);
            expect(w.walkable(x, y)).toBe(false);
          }
          if (gate) expect(w.walkable(x, y)).toBe(true);
          expect(w.outpostAt(x + 0.5, y + 0.5)).toBe(o);
          expect(w.safeAt(x + 0.5, y + 0.5)).toBe(true);
          // (the stockade's own checks stay Sallowmere's)
          expect(w.inOutpost(x + 0.5, y + 0.5)).toBe(false);
          expect(w.tile(x, y)).not.toBe(T.LAVA);
        }
      expect(stakes.get(w.idx(o.gx - 2, o.gy))).toBe(STAKE_POST_L + STAKE_STONE);
      expect(stakes.get(w.idx(o.gx + 2, o.gy))).toBe(STAKE_POST_R + STAKE_STONE);
      expect(w.outpostAt(o.bx - 0.5, o.by + 3)).toBeNull();
      expect(w.decor.some((x) => x.kind === 'firebowl' && x.x === o.fx && x.y === o.fy)).toBe(true);
      expect(w.walkable(o.fx, o.fy)).toBe(false);
      // its four buildings, solid, their fronts reached from town
      const reach = flood(w);
      const homes = w.stations.filter((st) => st.site === 'scorchwell');
      expect(homes.map((st) => st.id).sort()).toEqual(SCORCH_HOUSES.map((h) => h.id).sort());
      for (const st of homes) {
        expect(st.bx >= o.bx + 1 && st.bx + st.w <= o.bx + o.w - 1 && st.by >= o.by + 1 && st.by + st.h <= o.by + o.h - 1).toBe(true);
        expect(reach[w.idx(st.x, st.y)], `${st.id} front`).toBe(1);
        for (let y = st.by; y < st.by + st.h; y++) for (let x = st.bx; x < st.bx + st.w; x++) expect(w.walkable(x, y)).toBe(false);
      }
      expect(reach[w.idx(o.gx, o.gy)]).toBe(1);
      expect(reach[w.idx(o.fx, o.fy + 1)]).toBe(1);
      // the town's stations still come first
      for (const id of ['market', 'vendor', 'hearth'] as const) expect(w.station(id).site).toBeUndefined();
      // cutting no path (keepsLinked-style): with its walls and houses opened, nothing more is reached
      const open = flood(w, (x, y) => !!w.outpostAt(x, y) && !w.nodeAt.has(w.idx(x, y)) && w.inBounds(x, y));
      let cut = 0;
      for (let i = 0; i < reach.length; i++) {
        const x = i % MAP_W;
        const y = (i / MAP_W) | 0;
        if (open[i] && !reach[i] && !w.outpostAt(x, y)) cut++;
      }
      expect(cut).toBe(0);
      // a road from town to the gate: the route keeps to roads but for a few tiles
      const route = roadRoute(w, w.idx(o.fx, o.fy + 2))!;
      expect(route, 'road route').toBeTruthy();
      expect(route.path[route.path.length - 1]).toEqual([o.fx, o.fy + 2]);
      expect(route.path.some(([x, y]) => Math.abs(x - o.gx) <= 1 && y === o.gy)).toBe(true);
      // (near town the route may cut across the Greenwood to a road; out past it, it keeps to the road and the spur)
      const off = route.path.filter(([x, y]) => w.tile(x, y) !== T.ROAD && w.tile(x, y) !== T.BRIDGE && Math.hypot(x - TOWN_X, y - TOWN_Y) > 30).length;
      expect(off).toBeLessThanOrEqual(4);
      // and A* walks there from the town square
      const path = w.findPath(TOWN_X, TOWN_Y, o.gx, o.gy + 1, 200000);
      expect(path, 'A* path').toBeTruthy();
      expect(path![path!.length - 1]).toEqual([o.gx, o.gy + 1]);
      // crowding nothing: places, landmarks, warrens, camps, haunts keep clear
      const near = (x: number, y: number, m: number) => x >= o.bx - m && x < o.bx + o.w + m && y >= o.by - m && y < o.by + o.h + m;
      for (const p of [...w.places, ...w.rings, ...w.ruins]) expect(near(p.x, p.y, 4)).toBe(false);
      for (const wr of w.warrens) expect(near(wr.x, wr.y, 3)).toBe(false);
      // (step 25's Stonewright crags keep clear of it)
      for (const n of w.nodes) if (n.def.skill === 'stonewright') expect(near(n.x, n.y, 2), `crag ${n.x},${n.y}`).toBe(false);
      for (const sp of w.spawners) expect(near(sp.x, sp.y, 3), `spawner ${sp.x},${sp.y}`).toBe(false);
      for (const c of w.camps) expect(Math.hypot(c.x - o.bx - o.w / 2, c.y - o.by - o.h / 2)).toBeGreaterThanOrEqual(18);
      for (const sp of w.spawners) expect(w.walkable(sp.x, sp.y)).toBe(true);
      // the croft lane is still laid
      if (w.croft) expect(w.croftLane.length).toBeGreaterThan(0);
    });
  }

  it('is deterministic, and each world owns its copy', () => {
    const a = new World(4242);
    const b = new World(4242);
    expect(b.outposts).toEqual(a.outposts);
    expect(b.outposts[1]).not.toBe(a.outposts[1]);
    expect(b.outpost).toBe(b.outposts[0]);
    a.outposts[1].bx = -1;
    expect(new World(4242).outposts[1].bx).not.toBe(-1);
  });

  it('data: both outposts listed, every station has a word while it is shut; sprites have even rows', () => {
    expect(OUTPOSTS.map((o) => o.id)).toEqual([OUTPOST_ID, SCORCH_ID]);
    for (const h of SCORCH_HOUSES) expect(SCORCH_SHUT[h.id].length).toBeGreaterThan(10);
    for (const v of [0, 1, 2, 3, 4, 5, STAKE_POST_L, STAKE_POST_R]) {
      const rows = stoneStakeRows(v);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    }
    for (const f of [0, 1]) expect(new Set(firebowlRows(f).map((r) => r.length)).size).toBe(1);
  });
});

describe('Outpost 2: the player at Scorchwell', () => {
  it('its counter opens, its well and the shut stations say a word; monsters give up the chase inside its walls', () => {
    const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
    const o = scorch(g.world as World);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    const opened: unknown[] = [];
    g.on('station', (st: unknown) => opened.push(st));
    for (const st of g.world.stations.filter((s) => s.site === 'scorchwell')) {
      g.p.x = st.x + 0.5;
      g.p.y = st.y + 0.5;
      g.path = [];
      g.action = { type: 'station', station: st };
      g.update(0.05);
      if (st.id === 'scorch_factor') expect(g.openStation).toBe(st);
      else expect(g.openStation?.site).not.toBe('scorchwell');
      g.openStation = null;
    }
    expect(opened.filter((x) => x).map((x) => (x as { id: string }).id)).toEqual(['scorch_factor']);
    for (const id of ['scorch_board', 'scorch_qm'] as const) expect(toasts).toContain(SCORCH_SHUT[id]);
    expect(toasts).toContain(SCORCH_WELL_TIP);
    // safe ground
    g.p.x = o.fx + 0.5;
    g.p.y = o.fy + 1.5;
    const sp = g.world.spawners.reduce((a, b) => (Math.hypot(b.x - o.gx, b.y - o.gy) < Math.hypot(a.x - o.gx, a.y - o.gy) ? b : a));
    const m = g.spawnLoose(sp.def, sp.level, o.gx + 0.5, o.gy - 1.5);
    m.target = 'player';
    g.invuln = 0;
    g.updateMonsters(0.1);
    expect(m.target).toBeNull();
  });

  it('old saves load: a player standing where its wall now stands is moved to town; a round trip keeps them', () => {
    const w = new World(WORLD_SEED);
    const o = scorch(w);
    const s = JSON.parse(JSON.stringify(newGame('Old', WORLD_SEED)));
    delete s.outpost;
    s.player.x = o.bx + 0.5;
    s.player.y = o.by + 0.5;
    const g = new Game(migrate(s), WORLD_SEED);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    expect(Math.hypot(g.p.x - TOWN_X, g.p.y - TOWN_Y)).toBeLessThan(15);
    // standing in its yard is fine
    g.p.x = o.fx + 0.5;
    g.p.y = o.fy + 2.5;
    const back = importSave(exportSave(g.s));
    const g2 = new Game(back, WORLD_SEED);
    expect([Math.floor(g2.p.x), Math.floor(g2.p.y)]).toEqual([o.fx, o.fy + 2]);
  });
});

describe('Outpost 2: the realm around it', () => {
  it("road camps: Scorchwell's road is left out of the campsite search (as the croft lane is), none by its walls", async () => {
    const { campSites } = await import('../src/game/roadcamps');
    for (const seed of SEEDS) {
      const w = new World(seed);
      const o = scorch(w);
      expect(w.outpostRoads.length).toBeGreaterThan(o.w * o.h - 1);
      for (const i of w.outpostRoads) expect(w.tiles[i]).toBe(T.ROAD);
      const road = new Set(w.outpostRoads);
      for (const c of campSites(w)) {
        expect(c.x >= o.bx - 6 && c.x < o.bx + o.w + 6 && c.y >= o.by - 6 && c.y < o.by + o.h + 6, `${c.x},${c.y}`).toBe(false);
        // (a site 4 steps from the spur alone would be one it made)
        let byRoad = false;
        let bySpur = false;
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++) {
            const i = w.idx(c.x + dx, c.y + dy);
            if (road.has(i)) bySpur = true;
            else if (w.tiles[i] === T.ROAD || w.tiles[i] === T.BRIDGE) byRoad = true;
          }
        expect(!bySpur || byRoad).toBe(true);
      }
    }
  });
});
