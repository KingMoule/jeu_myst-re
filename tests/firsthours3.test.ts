import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { MAP_H, MAP_W, T, TOWN_X, TOWN_Y, World, type PlaceSite } from '../src/game/world';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { GOAL_TARGETS, currentGoal, findGoalTarget } from '../src/game/goalmarker';
import { BASE, BOONS, MAT } from '../src/data/items';
import { CAMP_KIND, ZONES } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import {
  EMBER_VIEW,
  FORGE_BOON,
  FORGE_GOLD,
  FORGE_GOODS,
  FORGE_ILVL,
  FORGE_TALE,
  PAGE_TALE,
  PLACE,
  PLACES,
  PLACE_LINES,
  SHRINE_BOON,
  SHRINE_GOLD,
  SHRINE_GOODS,
  SHRINE_HERBS,
  SHRINE_STAGES,
  SHRINE_TALE,
  SKIFF_GOLD,
  SKIFF_GOODS,
  SLEEPER_GOLD,
  SLEEPER_GOODS,
  SLEEPER_PAGES,
  placeZone,
} from '../src/data/places';
import { countMat } from '../src/game/inventory';
import { RUIN_DAY } from '../src/game/ruins';
import {
  PLACE_REF,
  WILD_MARGIN,
  WILD_VISITS,
  compass,
  embersView,
  ensurePlaces,
  markerSpots,
  pagesFound,
  placeAt,
  placeFound,
  placeSeen,
  placeSite,
  placeSpent,
  placeStage,
  placesRuntime,
  placesSimTick,
  usePlace,
} from '../src/game/places';
import { FORGE, LOOKOUT, LOOKOUT_DECK, LOOKOUT_LEGS, LOOKOUT_LEGS_BACK, LOOKOUT_LIFT, LOOKOUT_RAIL, LOOKOUT_ROOF, LOOKOUT_SIDE_LEGS, LOOKOUT_SIDE_RAIL, PAGES, SHRINES, SKIFFS, SLEEPERS, placeBadge, placeHeight } from '../src/render/places';
import { newHoverHit, pickHover } from '../src/render/hover';

const SEED = 3141;
const WILD = PLACES.filter((p) => !p.grove && placeZone(p) !== 1);
const game = (seed = SEED) => new Game(newGame('Tester', seed), seed);

/** Tiles reachable from the town square by orthogonal steps; `open` tiles count as walkable. */
function flood(w: World, open?: Set<number>): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = (y + dy) * MAP_W + x + dx;
      if ((!w.walkable(x + dx, y + dy) && !open?.has(ni)) || seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

/** Stand on the open tile next to a place (as a click would walk there). */
function standBy(g: Game, site: PlaceSite) {
  const [x, y] = g.world.approachTile(site.x, site.y, site.x, site.y + 3)!;
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}

const site = (g: Game, id: string) => placeSite(g, id)!;
const said = (g: Game, from: number) => g.chat.slice(from).map((m) => m.text);

describe('First hours 3: the outer zones get places', () => {
  for (const seed of [WORLD_SEED, 4242, 7, SEED]) {
    it(`seed ${seed}: each landmark stands in its own zone, off the roads, cutting no path`, () => {
      const w = new World(seed);
      const reach = flood(w);
      for (const def of WILD) {
        const p = w.places.find((s) => s.id === def.id)!;
        expect(p, def.id).toBeTruthy();
        expect(w.zoneAt(p.x, p.y), def.id).toBe(def.zone);
        const from = def.near ? w.places.find((s) => s.id === def.near)! : { x: TOWN_X, y: TOWN_Y };
        const d = Math.hypot(p.x - from.x, p.y - from.y);
        expect(d).toBeGreaterThanOrEqual(def.ring[0] - 1);
        expect(d).toBeLessThanOrEqual(def.ring[1] + 1);
        expect(w.walkable(p.x, p.y)).toBe(false);
        expect(w.decor.filter((x) => x.x === p.x && x.y === p.y).map((x) => x.kind)).toEqual([def.kind]);
        // reachable from town, and far from the roads out of town (an outpost or a road party keeps to those)
        const ap = w.approachTile(p.x, p.y, TOWN_X, TOWN_Y)!;
        expect(ap).not.toBeNull();
        expect(reach[w.idx(ap[0], ap[1])]).toBe(1);
        for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) expect(w.tile(p.x + dx, p.y + dy)).not.toBe(T.ROAD);
        for (const c of w.camps) expect(Math.hypot(c.x - p.x, c.y - p.y)).toBeGreaterThanOrEqual(9);
      }
      const without = flood(w, new Set(w.places.map((p) => w.idx(p.x, p.y))));
      let cut = 0;
      for (let i = 0; i < reach.length; i++) if (without[i] && !reach[i] && w.walkable(i % MAP_W, (i / MAP_W) | 0)) cut++;
      expect(cut).toBe(0);
      // the zones' landmarks keep apart; the sleeper's pages lie a few strides from him and from each other
      const own = w.places.filter((p) => placeZone(PLACE[p.id]) !== 1 && !PLACE[p.id].near);
      for (const a of own) for (const b of w.places) if (a !== b && !PLACE[b.id].near) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(14);
      const pages = w.places.filter((p) => PLACE[p.id].kind === 'page');
      expect(pages.length).toBe(3);
      for (const a of pages) for (const b of pages) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(5);
    });
  }

  it('the skiff lies by the water', () => {
    for (const seed of [WORLD_SEED, 4242, 7, SEED]) {
      const w = new World(seed);
      const p = w.places.find((s) => s.id === 'mf_skiff')!;
      let wet = false;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) wet ||= [T.WATER, T.DEEP].includes(w.tile(p.x + dx, p.y + dy));
      expect(wet, `seed ${seed}`).toBe(true);
    }
  });

  it('keeps the Greenwood exactly where it was (same stream, placed first)', () => {
    const w = new World(WORLD_SEED);
    expect(w.places.slice(0, 4).map((p) => p.id)).toEqual(['gw_lookout', 'gw_cairn', 'gw_cache', 'gw_den']);
    expect(PLACES.slice(0, 4).every((p) => placeZone(p) === 1)).toBe(true);
  });

  it('sprites have even rows, and the 3D lookout parts stack up to the 2D one', () => {
    for (const rows of [...SHRINES, ...SKIFFS, FORGE, ...SLEEPERS, ...PAGES, LOOKOUT_SIDE_LEGS, LOOKOUT_SIDE_RAIL]) expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    expect([...LOOKOUT_ROOF, ...LOOKOUT_RAIL, ...LOOKOUT_DECK, ...LOOKOUT_LEGS]).toEqual(LOOKOUT);
    expect(LOOKOUT_LEGS_BACK.join('')).not.toContain('L');
    expect(LOOKOUT_SIDE_LEGS.length).toBe(LOOKOUT_LEGS.length);
    expect(LOOKOUT_LIFT).toEqual({ deck: LOOKOUT_LEGS.length, rail: LOOKOUT_LEGS.length + LOOKOUT_DECK.length, roof: LOOKOUT.length - LOOKOUT_ROOF.length });
    // the reeds thin out with each clearing
    const reeds = (rows: string[]) => rows.join('').split('').filter((c) => c === 'r' || c === 'g' || c === 'R').length;
    for (let i = 1; i < SHRINES.length; i++) expect(reeds(SHRINES[i])).toBeLessThan(reeds(SHRINES[i - 1]));
    expect(reeds(SHRINES[SHRINE_STAGES])).toBe(0);
    for (const def of WILD) expect(placeHeight(def.id)).toBeGreaterThan(0.3);
  });

  it('a click (and the hover) finds them; walking there uses them', () => {
    const g = game();
    for (const def of WILD) {
      const s = site(g, def.id);
      expect(placeAt(g, s.x, s.y)).toBe(s);
      expect(pickHover(g, s.x + 0.5, s.y + 0.5, newHoverHit())).toMatchObject({ kind: 'gather', obj: s });
    }
    const s = site(g, 'mf_skiff');
    standBy(g, s);
    g.p.y += 2;
    if (!g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))) standBy(g, s);
    g.invuln = 1e9;
    g.clickWorld(s.x + 0.5, s.y + 0.5);
    expect(g.action?.type).toBe('place');
    for (let i = 0; i < 200 && !placeFound(g, 'mf_skiff'); i++) g.update(1 / 20);
    expect(placeFound(g, 'mf_skiff')).toBe(true);
  });

  it("the lookout's first climb does not give away the far zones", () => {
    const g = game();
    const look = site(g, 'gw_lookout');
    standBy(g, look);
    usePlace(g, look);
    for (const def of WILD) expect(placeSeen(g, def.id)).toBe(false);
  });
});

describe("First hours 3: the Mirefen's skiff and drowned shrine", () => {
  it("the ferryman's satchel, once per character; his note marks the shrine", () => {
    const g = game();
    const s = site(g, 'mf_skiff');
    standBy(g, s);
    const gold = g.p.gold;
    const from = g.chat.length;
    expect(placeSeen(g, 'mf_shrine')).toBe(false);
    expect(usePlace(g, s)).toBe('found');
    expect(g.p.gold).toBe(gold + SKIFF_GOLD);
    for (const it of SKIFF_GOODS) expect(countMat(g.p.inv, it.id)).toBe(it.qty);
    expect(g.s.ledger.goldIn.places).toBe(SKIFF_GOLD);
    expect(placeSeen(g, 'mf_shrine')).toBe(true);
    expect(placeFound(g, 'mf_shrine')).toBe(false);
    const sh = site(g, 'mf_shrine');
    expect(said(g, from).some((t) => t.includes(`the bell-stone, to the ${compass(s.x + 0.5, s.y + 0.5, sh.x + 0.5, sh.y + 0.5)}`))).toBe(true);
    expect(placeSpent(g, 'mf_skiff')).toBe(true);
    expect(usePlace(g, s)).toBe('done');
    expect(g.p.gold).toBe(gold + SKIFF_GOLD);
  });

  it('the shrine: cleared on three different days it shows its inscription, then rings a daily blessing', () => {
    const g = game();
    g.s.time = RUIN_DAY * 5 + 100;
    const s = site(g, 'mf_shrine');
    standBy(g, s);
    const from = g.chat.length;
    expect(usePlace(g, s)).toBe('clear');
    expect(placeStage(g, 'mf_shrine')).toBe(1);
    expect(placeFound(g, 'mf_shrine')).toBe(true);
    expect(countMat(g.p.inv, SHRINE_HERBS.id)).toBe(SHRINE_HERBS.qty);
    expect(said(g, from)).toContain(SHRINE_TALE[0]);
    // the same day: the water is back
    expect(usePlace(g, s)).toBe('done');
    expect(placeStage(g, 'mf_shrine')).toBe(1);
    expect(placeSpent(g, 'mf_shrine')).toBe(true);
    g.s.time += RUIN_DAY;
    expect(placeSpent(g, 'mf_shrine')).toBe(false);
    expect(usePlace(g, s)).toBe('clear');
    expect(countMat(g.p.inv, SHRINE_HERBS.id)).toBe(SHRINE_HERBS.qty * 2);
    g.s.time += RUIN_DAY;
    const gold = g.p.gold;
    const at = g.chat.length;
    const speed = g.stats.gatherSpeed;
    expect(usePlace(g, s)).toBe('reveal');
    expect(placeStage(g, 'mf_shrine')).toBe(SHRINE_STAGES);
    expect(g.p.gold).toBe(gold + SHRINE_GOLD);
    for (const it of SHRINE_GOODS) expect(countMat(g.p.inv, it.id)).toBeGreaterThanOrEqual(it.qty);
    const lines = said(g, at);
    expect(lines).toContain(SHRINE_TALE[2]);
    // the still basin shows the way to the fen's real standing stones
    const ring = g.world.rings.filter((r) => r.z === 2).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
    expect(ring).toBeTruthy();
    expect(lines.some((t) => t.includes('six standing stones') && t.includes(compass(s.x + 0.5, s.y + 0.5, ring.x + 0.5, ring.y + 0.5)))).toBe(true);
    expect(g.p.tonics!.some((t) => t.id === SHRINE_BOON && t.until > g.now)).toBe(true);
    expect(g.stats.gatherSpeed).toBeGreaterThan(speed);
    expect(BOONS[SHRINE_BOON].buff.stat).toBe('gatherSpeed');
    // from now on: the bell, once a day, never the offering box again
    expect(usePlace(g, s)).toBe('done');
    g.s.time += RUIN_DAY;
    g.p.tonics = [];
    const g2 = g.p.gold;
    expect(usePlace(g, s)).toBe('bless');
    expect(g.p.gold).toBe(g2);
    expect(g.p.tonics!.filter((t) => t.id === SHRINE_BOON).length).toBe(1);
    expect(placeBadge(g, s)[1]).toContain('rang the bell today');
  });
});

describe("First hours 3: the Ashen Reach's banked forge", () => {
  it('reads once a day: the tale in order, real things in the embers, Forgewarmth; the last part gives her blade', () => {
    const g = game();
    g.s.time = RUIN_DAY * 9 + 10;
    g.recalc();
    const s = site(g, 'ar_forge');
    standBy(g, s);
    const dmg = g.stats.dmg;
    const from = g.chat.length;
    expect(usePlace(g, s)).toBe('read');
    expect(placeFound(g, 'ar_forge')).toBe(true);
    expect(said(g, from)).toContain(FORGE_TALE[0]);
    expect(g.p.tonics!.some((t) => t.id === FORGE_BOON)).toBe(true);
    expect(BOONS[FORGE_BOON].buff.stat).toBe('dmgPct');
    expect(g.stats.dmg).toBeGreaterThan(dmg);
    expect(usePlace(g, s)).toBe('done');
    expect(placeStage(g, 'ar_forge')).toBe(1);
    g.s.time += RUIN_DAY;
    expect(usePlace(g, s)).toBe('read');
    g.s.time += RUIN_DAY;
    const gold = g.p.gold;
    const loot = g.loot.length;
    expect(usePlace(g, s)).toBe('reveal');
    expect(g.p.gold).toBe(gold + FORGE_GOLD);
    for (const it of FORGE_GOODS) expect(countMat(g.p.inv, it.id)).toBeGreaterThanOrEqual(it.qty);
    const blade = g.loot.slice(loot).find((l) => l.entry?.kind === 'item');
    expect(blade).toBeTruthy();
    const item = blade!.entry!.kind === 'item' ? blade!.entry!.item : null;
    expect(item!.rarity).toBeGreaterThanOrEqual(1);
    expect(item!.ilvl).toBe(FORGE_ILVL);
    expect(BASE[item!.base].slot).toBe('weapon');
    // the tale is told: later days still read the embers, but the blade never comes again
    g.s.time += RUIN_DAY;
    const l2 = g.loot.length;
    const g2 = g.p.gold;
    expect(usePlace(g, s)).toBe('read');
    expect(g.loot.length).toBe(l2);
    expect(g.p.gold).toBe(g2);
    expect(placeStage(g, 'ar_forge')).toBe(FORGE_TALE.length);
  });

  it('the embers only show real things', () => {
    const g = game();
    const s = site(g, 'ar_forge');
    g.s.rift.active = false;
    g.s.rift.opensAt = g.now + 5000;
    let view = embersView(g, s);
    expect(view.length).toBeGreaterThan(0);
    expect(view.length).toBeLessThanOrEqual(3);
    expect(view.some((t) => t.startsWith('The coals flare violet'))).toBe(false);
    expect(view).not.toContain(EMBER_VIEW.soon);
    // the Reach's camps: held (banners) or cleared, never made up
    const camps = g.world.camps.filter((c) => c.zone === 3);
    if (camps.length) expect(view.some((t) => t.includes(CAMP_KIND[3].name))).toBe(true);
    g.s.rift.opensAt = g.now + 300;
    expect(embersView(g, s)[0]).toBe(EMBER_VIEW.soon);
    g.s.rift.active = true;
    g.s.rift.x = s.x - 30;
    g.s.rift.y = s.y + 0.5;
    view = embersView(g, s);
    expect(view[0]).toBe('The coals flare violet: a rift is open to the west.');
    // a cobalt vein in the Reach, when one holds ore
    for (const n of g.world.nodes) if (n.def.id === 'rock_cobalt') n.charges = 0;
    g.s.rift.active = false;
    g.s.rift.opensAt = g.now + 5000;
    expect(embersView(g, s).some((t) => t.includes('cobalt'))).toBe(false);
  });
});

describe('First hours 3: the Whitewold sleeper and his pages', () => {
  it('his page, then tracks toward the others; the pages read in the order found; with all four he is laid to rest', () => {
    const g = game();
    const s = site(g, 'ww_sleeper');
    standBy(g, s);
    const from = g.chat.length;
    expect(usePlace(g, s)).toBe('read');
    expect(placeStage(g, 'ww_sleeper')).toBe(1);
    const pages = SLEEPER_PAGES.map((id) => site(g, id));
    const near = [...pages].sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
    expect(said(g, from).some((t) => t.includes(`tracks lead off to the ${compass(s.x + 0.5, s.y + 0.5, near.x + 0.5, near.y + 0.5)}`))).toBe(true);
    // pages are not pinned for you: finding them is the walk
    for (const p of pages) expect(placeSeen(g, p.id)).toBe(false);
    expect(usePlace(g, s)).toBe('done');
    // read them in reverse order: the text follows the finding order
    const order = [...pages].reverse();
    for (let k = 0; k < order.length; k++) {
      standBy(g, order[k]);
      const at = g.chat.length;
      expect(usePlace(g, order[k])).toBe('page');
      expect(pagesFound(g)).toBe(k + 1);
      const text = said(g, at).join(' ');
      expect(text).toContain(PAGE_TALE[k].slice(0, 12));
      if (k === 1) {
        expect(text).toContain(CAMP_KIND[4].leaderName);
        expect(text).not.toContain('{');
      }
      expect(usePlace(g, order[k])).toBe('done');
    }
    expect(placeSpent(g, 'ww_sleeper')).toBe(false);
    expect(placeBadge(g, s)[1]).toBe('Click to give him back his pages');
    standBy(g, s);
    const gold = g.p.gold;
    expect(usePlace(g, s)).toBe('rest');
    expect(placeStage(g, 'ww_sleeper')).toBe(2);
    expect(g.p.gold).toBe(gold + SLEEPER_GOLD);
    for (const it of SLEEPER_GOODS) expect(countMat(g.p.inv, it.id)).toBe(it.qty);
    expect(placeSpent(g, 'ww_sleeper')).toBe(true);
    expect(usePlace(g, s)).toBe('done');
    expect(g.p.gold).toBe(gold + SLEEPER_GOLD);
  });

  it('pages found before the sleeper: he gives up his pouch on the first visit', () => {
    const g = game();
    for (const id of SLEEPER_PAGES) {
      standBy(g, site(g, id));
      usePlace(g, site(g, id));
    }
    expect(placeSeen(g, 'ww_sleeper')).toBe(true); // a page points you to him
    const s = site(g, 'ww_sleeper');
    standBy(g, s);
    const gold = g.p.gold;
    expect(usePlace(g, s)).toBe('rest');
    expect(g.p.gold).toBe(gold + SLEEPER_GOLD);
  });

  it('rewards come from real goods, sized for their zones', () => {
    for (const it of [...SKIFF_GOODS, ...SHRINE_GOODS, ...FORGE_GOODS, ...SLEEPER_GOODS, SHRINE_HERBS]) expect(MAT[it.id], it.id).toBeTruthy();
    expect(SKIFF_GOLD).toBeLessThan(SHRINE_GOLD);
    expect(SHRINE_GOLD).toBeLessThan(FORGE_GOLD);
    expect(FORGE_GOLD).toBeLessThan(SLEEPER_GOLD);
  });
});

describe('First hours 3: saves', () => {
  it('old saves load; story progress is kept and damaged entries are repaired', () => {
    const s = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    s.places = { found: ['gw_cache'], seen: ['gw_cache'], d: { gw_cairn: 3 }, stones: 9 };
    const m = migrate(JSON.parse(JSON.stringify(s)));
    expect(m.places!.n).toBeUndefined();
    s.places.n = { mf_shrine: 2, ar_forge: 1.7, ww_sleeper: -1, bogus: 3, gw_lookout: NaN };
    s.places.found.push('ww_page_b', 'nope');
    const m2 = migrate(s);
    expect(m2.places).toEqual({ found: ['gw_cache', 'ww_page_b'], seen: ['gw_cache'], d: { gw_cairn: 3 }, stones: 9, n: { mf_shrine: 2, ar_forge: 1 } });
    const g = new Game(m2, SEED);
    expect(placeStage(g, 'mf_shrine')).toBe(2);
    expect(pagesFound(g)).toBe(1);
    const bad = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad.places = { found: [], seen: [], d: {}, stones: 0, n: 'x' };
    expect(migrate(bad).places!.n).toBeUndefined();
    expect(ensurePlaces(bad).n).toBeUndefined();
  });
});

describe('First hours 3: goals', () => {
  it('two new goals, slotted in where a mid-level character reaches those zones', () => {
    const ids = GOAL_ORDER.map((g) => g.id);
    expect(ids.indexOf('ferryman')).toBe(ids.indexOf('mire') + 1);
    expect(ids.indexOf('embers')).toBe(ids.indexOf('colossus') + 1);
    expect(GOALS.find((g) => g.id === 'ferryman')!.requires).toBe('mire');
    expect(GOALS.find((g) => g.id === 'embers')!.requires).toBe('mire');
    expect(GOAL_ORDER.length).toBe(GOALS.length);
    // they come after the guided path's start: a new character is not sent to the Mirefen
    expect(currentGoal([])?.id).toBe('chop');
    const g = game();
    const spots = markerSpots(g.world);
    for (const [goal, id] of [['ferryman', 'mf_skiff'], ['embers', 'ar_forge']]) {
      expect(GOAL_TARGETS[goal]).toEqual({ spot: id });
      const t = findGoalTarget(goal, { px: g.p.x, py: g.p.y, nodes: [], stations: [], monsters: [], spots })!;
      expect(t).toMatchObject({ kind: 'spot', ref: id, label: PLACE[id].name });
    }
  });

  it('the goals follow the places', () => {
    const g = game();
    g.p.goalsDone = GOALS.filter((x) => x.id !== 'ferryman' && x.id !== 'embers').map((x) => x.id);
    g.s.time = RUIN_DAY * 2;
    for (const id of ['mf_skiff', 'ar_forge']) {
      standBy(g, site(g, id));
      usePlace(g, site(g, id));
    }
    expect(g.p.goalsDone).toEqual(expect.arrayContaining(['ferryman', 'embers']));
  });
});

describe('First hours 3: adventurers at the far places', () => {
  it('only those strong enough set off; they do the thing once there; their lines follow real visits', () => {
    const g = game();
    g.sim.catchUp(1800);
    const on = g.s.agents.filter((a) => a.online);
    expect(on.length).toBeGreaterThan(1);
    for (const a of on) {
      a.task = { kind: 'idle', until: g.now + 9999 };
      g.sim.rt.get(a.id)!.path = [];
      a.x = TOWN_X + 0.5;
      a.y = TOWN_Y + 0.5;
      a.xp.combat = xpForLevel(3); // too green for the Mirefen
    }
    const rt = placesRuntime(g);
    rt.nextVisitAt = g.now + 9999;
    // the first live tick only schedules the far walk
    rt.nextWildAt = -1;
    placesSimTick(g);
    expect(rt.nextWildAt).toBeGreaterThan(g.now);
    rt.nextWildAt = 0;
    placesSimTick(g);
    expect(g.s.agents.some((a) => a.task.ref === PLACE_REF)).toBe(false);
    // a Mirefen-ready adventurer heads for the shrine (the only far place within their strength)
    const v = on[0];
    v.xp.combat = xpForLevel(ZONES[2].minLevel + WILD_MARGIN + 1);
    for (let k = 0; k < 30 && v.task.ref !== PLACE_REF; k++) {
      for (const a of on) if (a !== v) a.online = false;
      rt.nextWildAt = 0;
      placesSimTick(g);
    }
    expect(v.task.ref).toBe(PLACE_REF);
    const s = g.world.places.find((p) => p.x === v.task.tx && p.y === v.task.ty)!;
    expect(s.id).toBe('mf_shrine');
    expect(WILD_VISITS).toContain(s.id);
    expect(rt.wildVisits).toBe(1);
    // skip the long walk: set them down by the shrine
    const [ax, ay] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
    v.x = ax + 0.5;
    v.y = ay + 0.5;
    g.sim.rt.get(v.id)!.path = [];
    const from = g.chat.length;
    rt.nextChatAt = 0;
    for (let i = 0; i < 40 && rt.done.get(v.id) !== s.id; i++) {
      rt.nextVisitAt = g.now + 999;
      rt.nextWildAt = g.now + 999;
      g.update(1 / 20);
    }
    expect(rt.done.get(v.id)).toBe(s.id);
    const lines = g.chat.slice(from).filter((m) => PLACE_LINES.mf_shrine.includes(m.text));
    expect(lines.length).toBeLessThanOrEqual(1);
    if (lines.length) expect(lines[0].from).toBe(v.name);
  });
});
