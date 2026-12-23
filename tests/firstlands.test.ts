// The first lands, wave 0 (docs/design/first-lands.md §2, §2b, §5): the hunting grounds round the first town and the Hollow
// Stair's by depth, the old boar's wallow in reach, the first night's places and shoals on the ground, the weir and the
// knocking stone in use, the people outside the walls.
import { describe, expect, it } from 'vitest';
import { FIRST_HAUNTS, FIRST_LAND, FIRST_LANDS, FIRST_SHOALS, WEIR_GIVES } from '../src/data/firstlands';
import { MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import { PLACE, PLACES } from '../src/data/places';
import { STAND_INS } from '../src/data/quests';
import { PERSON } from '../src/data/townsfolk';
import { WAYSIDERS, WAYSIDE_IDS } from '../src/data/waysiders';
import { mine } from '../src/game/actor';
import { landAct, landCard, landNear } from '../src/game/firstlands';
import { dawnsAt } from '../src/game/firstlands/weir';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { OPS, opArgs, type OpDef } from '../src/game/ops';
import { ensurePlaces, placeSpent, usePlace } from '../src/game/places';
import { BigWorld } from '../src/game/realm/bigworld';
import { realm2Chunk } from '../src/game/realm/chunk';
import { recSites } from '../src/game/realm/chunkstore';
import { firstWild, stairWild } from '../src/game/realm/firsthaunts';
import { firstLandChunk } from '../src/game/realm/firstlands';
import { signText } from '../src/game/realm/guide';
import { insideTown, townOf } from '../src/game/realm/town';
import { realm2Plan } from '../src/game/realm/plan';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { peopled } from './r2live-kit';

const LIVE = 1122;
const T0 = 1_800_000_000_000;
const atPhase = (phase: number) => T0 + Math.round(((phase - dayPhase(T0) + 1) % 1) * DAY_CYCLE_MS);

/** The chunks round the first town, the Stair and the farthest circle, of a seed. */
function ground(seed: number) {
  const plan = realm2Plan(seed);
  const hub = plan.hub('brindlehollow')!;
  const big = new BigWorld(plan);
  const chunks = [];
  for (let cy = (hub.y - 180) >> 6; cy <= (hub.y + 180) >> 6; cy++) for (let cx = (hub.x - 180) >> 6; cx <= (hub.x + 200) >> 6; cx++) if (cx >= 0 && cy >= 0 && cx < 32 && cy < 32) chunks.push(realm2Chunk(plan, cx, cy));
  return { plan, hub, big, chunks, haunts: chunks.flatMap((c) => c.spawners) };
}
const live = ground(LIVE);

describe('the first fights', () => {
  it('the hunting grounds never overlap, keep off the walls, and hold kinds that exist', () => {
    const town = townOf('brindlehollow')!;
    const kinds = new Set([...MONSTERS, ...REALM2_MONSTERS].map((m) => m.id));
    for (const [i, a] of FIRST_HAUNTS.entries()) {
      expect(kinds.has(a.kind), a.kind).toBe(true);
      for (const b of FIRST_HAUNTS.slice(i + 1)) expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]), `${a.kind} ${b.kind}`).toBeGreaterThanOrEqual(a.r + b.r);
      for (let k = 0; k < 64; k++) expect(insideTown(town, Math.round(a.at[0] + a.r * Math.cos(k / 10)), Math.round(a.at[1] + a.r * Math.sin(k / 10)))).toBe(false);
    }
  });

  it('levels climb from the side of the town to the far side, and fall away from the Stair', () => {
    for (const { at, r, levels } of FIRST_HAUNTS) {
      const d = Math.hypot(at[0], at[1]);
      const along = (t: number) => firstWild(Math.round(at[0] + (at[0] / d) * r * t), Math.round(at[1] + (at[1] / d) * r * t))!.level;
      expect([along(-0.9), along(0.9)]).toEqual([...levels]);
    }
    expect([stairWild(0, 0).level, stairWild(16, 0).level, stairWild(0, 32).level, stairWild(0, 0).band, stairWild(31, 0).band]).toEqual([17, 11, 5, [16, 17], [5, 6]]);
  });

  for (const seed of [LIVE, 2, 42])
    it(`seed ${seed}: each haunt there has its ground's kind and level, as the land, the HUD and the danger say`, () => {
      const { plan, big, hub, haunts, chunks } = seed === LIVE ? live : ground(seed);
      let rows = 0;
      let stair = 0;
      for (const s of haunts) {
        if (s.kind === 'elite' || s.kind === 'hurler') continue;
        const wild = plan.wildAt(s.x, s.y);
        if (!wild) continue;
        const cap = s.kind === 'signature' ? s.def.band![1] : 99;
        expect(s.level, `${s.def.id} ${s.x - hub.x},${s.y - hub.y}`).toBe(Math.min(cap, big.dangerAt(s.x, s.y)));
        expect(big.bandAt(s.x, s.y)).toEqual(wild.band);
        expect(plan.groundBandAt(s.x, s.y)).toEqual(wild.band);
        if (wild.row && s.kind !== 'signature') (rows++, expect(s.def.id).toBe(wild.row.kind));
        else stair++;
      }
      expect(rows).toBeGreaterThan(60);
      expect(stair).toBeGreaterThan(15);
      // of the kinds that attack on sight: thinned, never a carpet, never none (where the circle lies in the town's land)
      for (const row of FIRST_HAUNTS) {
        const n = haunts.filter((s) => (s.x - hub.x - row.at[0]) ** 2 + (s.y - hub.y - row.at[1]) ** 2 < row.r ** 2 && s.def.id === row.kind).length;
        if (seed === LIVE) expect(n, row.kind).toBeGreaterThanOrEqual(5);
        if (['wolf', 'mossweaver', 'stonebrow_ram'].includes(row.kind)) expect(n, row.kind).toBeLessThanOrEqual(16);
      }
      // the Stair's own camps stand a little over their ground, and camps stay apart
      const camps = chunks.flatMap((c) => c.camps);
      for (const a of camps) for (const b of camps) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(12);
      for (const c of camps) {
        const wild = c.key ? null : plan.wildAt(c.x, c.y);
        if (wild && !wild.row) expect(c.level).toBe(Math.min(17, wild.level + 2));
      }
    }, 60_000);

  it('the first camp of every haunt is reached on foot from the nearest gate side', () => {
    const { big, hub, plan, haunts } = live;
    for (const row of FIRST_HAUNTS) {
      const s = haunts.find((x) => plan.wildAt(x.x, x.y)?.row === row)!;
      expect(big.findPath(hub.x + townOf('brindlehollow')!.plan.arrive[0], hub.y + townOf('brindlehollow')!.plan.arrive[1], s.x, s.y, 400_000), row.kind).not.toBeNull();
    }
  }, 60_000);

  it("a district's signpost says the ground it stands on", () => {
    const { big, plan, chunks } = live;
    const signs = chunks.flatMap((c) => c.sites).filter((s) => s.kind === 'signpost' && s.ref && plan.node(s.ref)?.kind === 'district');
    for (const s of signs) {
      const [lo, hi] = plan.groundBandAt(s.x, s.y);
      expect(signText(big, s).title).toContain(`Lv ${lo}-${hi}`);
    }
  });
});

describe('the places on the ground', () => {
  it('no solo place: the solo generator never sees them', () => {
    for (const l of FIRST_LANDS) expect(PLACE[l.id]).toBeUndefined();
    expect(PLACES.some((p) => p.id.startsWith('fl_'))).toBe(false);
  });

  it('on the live seed all seven stand within 14 tiles of their spot, the wallow within 24 of its own, and one walks to each', () => {
    const { big, hub, chunks } = live;
    const sites = chunks.flatMap((c) => c.sites);
    const [ax, ay] = townOf('brindlehollow')!.plan.arrive;
    const to = [...FIRST_LANDS.map((l) => ({ id: l.id, at: l.at, r: 14 })), { id: 'gw_den', at: [-112, 4] as const, r: 24 }];
    for (const { id, at, r } of to) {
      const s = sites.find((x) => x.id === id);
      expect(s, id).toBeTruthy();
      expect(Math.max(Math.abs(s!.x - hub.x - at[0]), Math.abs(s!.y - hub.y - at[1])), id).toBeLessThanOrEqual(r);
      expect(big.walkable(s!.x, s!.y), `${id} is solid`).toBe(false);
      const foot = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([dx, dy]) => [s!.x + dx, s!.y + dy]).find(([x, y]) => big.walkable(x, y))!;
      expect(big.findPath(hub.x + ax, hub.y + ay, foot[0], foot[1], 400_000), id).not.toBeNull();
    }
  }, 60_000);

  it('four shoals on the lake, each beside a bank; the ids of a chunk stay its own', () => {
    const { big, hub, chunks } = live;
    const nodes = chunks.flatMap((c) => c.nodes);
    for (const [x, y] of FIRST_SHOALS) {
      const n = nodes.filter((o) => o.def.skill === 'fishing' && Math.max(Math.abs(o.x - hub.x - x), Math.abs(o.y - hub.y - y)) <= 8);
      expect(n.length, `${x},${y}`).toBeGreaterThan(0);
      expect(n.some((o) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => big.walkable(o.x + a, o.y + b)))).toBe(true);
    }
    for (const c of chunks) {
      expect(c.nodes.map((n) => n.idx)).toEqual(c.nodes.map((_, i) => c.id * 256 + i));
      expect(c.spawners.map((s) => s.idx)).toEqual(c.spawners.map((_, i) => c.id * 256 + i));
      expect(new Set(c.nodes.map((n) => n.y * 4096 + n.x)).size).toBe(c.nodes.length);
    }
  });

  it('on other seeds most of them stand; one that does not is not offered', () => {
    for (const seed of [2, 42]) {
      const plan = realm2Plan(seed);
      const big = new BigWorld(plan);
      const n = FIRST_LANDS.filter((l) => {
        const [cx, cy] = firstLandChunk(plan, l.id)!;
        return recSites(big.store.rec(cy * 32 + cx)).some((s) => s.id === l.id);
      }).length;
      expect(n, `seed ${seed}`).toBeGreaterThanOrEqual(5);
    }
  });
});

const NOON = atPhase(0.3);
function player(wall = NOON) {
  const g = peopled(0);
  g.monsters.length = 0;
  let now = wall;
  g.wallClock = () => now;
  const heard: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  return { g, heard, clock: (ms: number) => (now = ms) };
}
function standBy(g: Game, id: string) {
  const at = g.world.placeSpot!(id, true)!;
  g.p.x = at.x + 0.5;
  g.p.y = at.y + 1.5;
  g.world.follow?.(g.p.x, g.p.y, 99);
  return g.world.places.find((p) => p.id === id)!;
}

describe('in use', () => {
  it('the weir: a click takes nothing, a stone shuts it, the next Dawn fills it, one lift a day', () => {
    const { g, clock } = player();
    const site = standBy(g, 'fl_weir');
    expect(landNear(g)?.id).toBe('fl_weir');
    g.p.inv.fill(null);
    addMat(g.p.inv, 'st_fieldstone', 3);
    expect(usePlace(g, site)).toBe('card');
    expect(countMat(g.p.inv, 'st_fieldstone')).toBe(3);
    const row = (act: string) => landCard(g, 'fl_weir')!.acts.find((a) => a.act === act)!;
    expect([row('stone').why, row('stone').cost]).toEqual([undefined, '1 Fieldstone']);
    expect(landAct(g, 'fl_weir', 'lift')).toMatch(/open/);
    expect(landAct(g, 'fl_weir', 'stone')).toBe(true);
    expect(countMat(g.p.inv, 'st_fieldstone')).toBe(2);
    expect(landAct(g, 'fl_weir', 'stone')).toMatch(/enough/);
    expect(landAct(g, 'fl_weir', 'lift')).toMatch(/Dawn/);
    expect(placeSpent(g, 'fl_weir')).toBe(true);
    const dawn = NOON + (0.94 - 0.3) * DAY_CYCLE_MS;
    expect(dawnsAt(dawn)).toBe(dawnsAt(NOON) + 1);
    clock(dawn);
    expect(landAct(g, 'fl_weir', 'lift')).toBe(true);
    expect(countMat(g.p.inv, 'fish_minnow')).toBe(WEIR_GIVES.qty);
    // shut again the same day: it fills, and waits for tomorrow
    expect(landAct(g, 'fl_weir', 'stone')).toBe(true);
    clock(dawn + DAY_CYCLE_MS);
    expect(landAct(g, 'fl_weir', 'lift')).toMatch(/today/);
    expect(mine(g).places!.found).toContain('fl_weir');
    // the save keeps it, and drops what is not a number
    mine(g).places!.n!.fl_nothing = 3;
    expect(ensurePlaces(mine(g)).n).toEqual({ fl_weir: expect.any(Number) });
  });

  it('the knocking stone names what is full, and nothing it cannot hear', () => {
    const { g, heard } = player();
    const site = standBy(g, 'fl_knock');
    expect(usePlace(g, site)).toBe('land');
    expect(heard.at(-1)).toMatch(/It rings: .*\d+ left/);
    for (const n of g.world.nodes) n.charges = 0;
    usePlace(g, site);
    expect(heard.at(-1)).toMatch(/dull sound/);
  });

  it('from too far, or with a made-up act, nothing happens; the op takes only what it knows', () => {
    const { g } = player();
    standBy(g, 'fl_weir');
    expect(landAct(g, 'fl_weir', 'eat')).toMatch(/nothing like that/);
    g.p.y += 6;
    expect(landAct(g, 'fl_weir', 'stone')).toMatch(/closer/);
    const def = OPS.landAct as unknown as OpDef;
    expect(opArgs(def, ['fl_weir', 'stone'], g)).toEqual(['fl_weir', 'stone']);
    expect(opArgs(def, ['gw_den', 'stone'], g)).toBeNull();
  });

  it('three people outside the walls, at every hour, on open ground, with a lantern at Night', () => {
    const { g, clock } = player();
    const t = g.world.towns![0];
    const town = townOf('brindlehollow')!;
    for (const id of WAYSIDE_IDS) {
      expect(PERSON[id]).toBe(WAYSIDERS[id]);
      expect(STAND_INS[id].person).toBe(id);
      for (let k = 0; k < 40; k++) {
        clock(NOON + (k / 40) * DAY_CYCLE_MS);
        const at = g.residentAt(id)!;
        expect(at, id).toBeTruthy();
        expect(insideTown(town, Math.floor(at.x) - t.x, Math.floor(at.y) - t.y), id).toBe(false);
        if (!at.moving) expect(g.world.walkable(Math.floor(at.x), Math.floor(at.y)), id).toBe(true);
        const phase = dayPhase(NOON + (k / 40) * DAY_CYCLE_MS);
        expect((at as unknown as { lamp: boolean }).lamp).toBe(phase >= 0.7 && phase < 0.93);
      }
      const at = g.residentAt(id)!;
      [g.p.x, g.p.y] = [at.x, at.y + 1];
      expect(g.nearSeat(id) && g.nearPerson(id)).toBe(true);
      expect(g.waysideUnder(g.residentAt(id)!.x, g.residentAt(id)!.y - 0.5)).toBe(id);
      g.p.x += 9;
      expect(g.nearSeat(id)).toBe(false);
    }
    expect(Object.keys(FIRST_LAND).length).toBe(7);
  });
});
