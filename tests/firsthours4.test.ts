import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { SAVE_VERSION } from '../src/game/state';
import { MAP_H, MAP_W, T, TOWN_X, TOWN_Y, World, type PlaceSite } from '../src/game/world';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { GOAL_TARGETS, findGoalTarget } from '../src/game/goalmarker';
import { BOONS, MAT } from '../src/data/items';
import { UNIQUE, UNIQUES } from '../src/data/uniques';
import { SEASONS } from '../src/data/seasons';
import { xpForLevel } from '../src/data/skills';
import { ZONES } from '../src/data/monsters';
import {
  BEACON_BOON,
  BEACON_FLAME,
  BEACON_FUEL,
  BEACON_GOLD,
  BEACON_ILVL,
  BEACON_LIT,
  BEACON_TALE,
  BEACON_UNIQUE,
  FORGE_BOON,
  FORGE_SEASON_BOON,
  HARP_BOON,
  HARP_GOLD,
  HARP_GOODS,
  HARP_ILVL,
  HARP_STAGES,
  HARP_STRING,
  HARP_TALE,
  HARP_UNIQUE,
  OMEN_AFTER,
  OMEN_BOON,
  OMEN_BOON_KEPT,
  OMEN_LORE,
  OMEN_RANGE,
  OMEN_SITES,
  PLACE,
  PLACES,
  PLACE_DEEDS,
  SEASON_GIFTS,
  SEASON_LORE,
  placeZone,
} from '../src/data/places';
import { countMat } from '../src/game/inventory';
import { RUIN_DAY } from '../src/game/ruins';
import { SEASON_LEN } from '../src/game/seasons';
import { campSites } from '../src/game/roadcamps';
import { rollSpecialDrop } from '../src/game/sets';
import { RNG } from '../src/core/rng';
import { activeWorldBoss, nextWorldBoss, spawnWorldBoss } from '../src/game/worldboss';
import {
  PLACE_REF,
  WILD_VISITS,
  beaconLit,
  beaconView,
  compass,
  ensurePlaces,
  harpWhole,
  markerSpots,
  omenReady,
  placeAt,
  placeFound,
  placeOmen,
  placeSeen,
  placeSite,
  placeSpent,
  placeStage,
  placeStories,
  placeVisitAct,
  placesRuntime,
  placesSimTick,
  placesTick,
  usePlace,
} from '../src/game/places';
import { HARPS, beaconRows, liveOmen, omenGlow, placeBadge, placeHeight } from '../src/render/places';
import { newHoverHit, pickHover } from '../src/render/hover';

const SEED = 3141;
const LATE = PLACES.filter((p) => p.late);
const game = (seed = SEED) => new Game(newGame('Tester', seed), seed);
const site = (g: Game, id: string) => placeSite(g, id)!;
const said = (g: Game, from: number) => g.chat.slice(from).map((m) => m.text);
const season = (id: string) => SEASONS.findIndex((s) => s.id === id);
/** A world time inside the n-th turn of a season (a little past its start). */
const inSeason = (id: string, turn = 0) => (season(id) + turn * SEASONS.length) * SEASON_LEN + 3600;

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

function standBy(g: Game, s: PlaceSite) {
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}

/** A rift open at (x, y) (state only: the omens read it; the sim is not ticked). */
function openRift(g: Game, x: number, y: number, name = 'The Hollow Mother') {
  const R = g.s.rift;
  R.active = true;
  R.x = x;
  R.y = y;
  R.zone = g.world.zoneAt(x, y);
  R.bossName = name;
  R.closesAt = g.now + 480;
  R.contrib = {};
}

describe('First hours 4: two new landmarks, placed last', () => {
  for (const seed of [WORLD_SEED, 4242, 7, SEED, 99991]) {
    it(`seed ${seed}: the Old Beacon and the Windharp stand in their zones, clear of everything, cutting no path`, () => {
      const w = new World(seed);
      const reach = flood(w);
      for (const def of LATE) {
        const p = w.places.find((s) => s.id === def.id)!;
        expect(p, def.id).toBeTruthy();
        expect(w.zoneAt(p.x, p.y)).toBe(def.zone);
        const d = Math.hypot(p.x - TOWN_X, p.y - TOWN_Y);
        expect(d).toBeGreaterThanOrEqual(def.ring[0] - 1);
        expect(d).toBeLessThanOrEqual(def.ring[1] + 1);
        expect(w.walkable(p.x, p.y)).toBe(false);
        expect(w.decor.filter((x) => x.x === p.x && x.y === p.y).map((x) => x.kind)).toEqual([def.kind]);
        const ap = w.approachTile(p.x, p.y, TOWN_X, TOWN_Y)!;
        expect(reach[w.idx(ap[0], ap[1])]).toBe(1);
        // far from every road and bridge (so from every spot a road camp could take)
        for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) expect([T.ROAD, T.BRIDGE]).not.toContain(w.tile(p.x + dx, p.y + dy));
        for (const o of w.places) if (o !== p && !PLACE[o.id].near) expect(Math.hypot(o.x - p.x, o.y - p.y)).toBeGreaterThanOrEqual(14);
        for (const o of w.places) if (o !== p) expect(Math.hypot(o.x - p.x, o.y - p.y)).toBeGreaterThanOrEqual(20);
        for (const c of w.camps) expect(Math.hypot(c.x - p.x, c.y - p.y)).toBeGreaterThanOrEqual(10);
        for (const c of [...w.rings, ...w.ruins]) expect(Math.hypot(c.x - p.x, c.y - p.y)).toBeGreaterThanOrEqual(9);
        for (const sp of w.spawners) expect(Math.hypot(sp.x - p.x, sp.y - p.y)).toBeGreaterThanOrEqual(6);
        for (const r of [w.outpost, w.croft]) if (r) expect(p.x >= r.bx - 8 && p.x < r.bx + r.w + 8 && p.y >= r.by - 8 && p.y < r.by + r.h + 8).toBe(false);
        for (const st of w.stations) expect(p.x >= st.bx - 4 && p.x <= st.bx + st.w + 3 && p.y >= st.by - 4 && p.y <= st.by + st.h + 4).toBe(false);
        for (const cs of campSites(w)) expect(Math.hypot(cs.x - p.x, cs.y - p.y)).toBeGreaterThanOrEqual(8);
      }
      const without = flood(w, new Set(w.places.map((p) => w.idx(p.x, p.y))));
      let cut = 0;
      for (let i = 0; i < reach.length; i++) if (without[i] && !reach[i] && w.walkable(i % MAP_W, (i / MAP_W) | 0)) cut++;
      expect(cut).toBe(0);
    });
  }

  it('nothing else moved: they come last, and the road campsites are the same with or without them', () => {
    for (const seed of [WORLD_SEED, 4242]) {
      const w = new World(seed);
      // (First hours 5's last landmarks come after them: step 22)
      // (and First hours 6's grove places, step 28, after those)
      const LAST = w.places.filter((p) => PLACE[p.id].last || PLACE[p.id].grove).length;
      expect(w.places.slice(0, w.places.length - LAST).slice(-LATE.length).map((p) => p.id)).toEqual(LATE.map((d) => d.id));
      // (Outpost 2's walls, step 26, and the first walks' rags, step 31, are built after them: left out here)
      const o2 = w.outposts.slice(1);
      const dec = w.decor.filter((d) => d.kind !== 'rag' && !o2.some((o) => d.x >= o.bx - 2 && d.x <= o.bx + o.w + 1 && d.y >= o.by - 1 && d.y <= o.by + o.h + 1));
      expect(dec.slice(0, dec.length - LAST).slice(-LATE.length).map((d) => d.kind)).toEqual(LATE.map((d) => d.kind));
      expect(w.places.slice(0, 4).map((p) => p.id)).toEqual(['gw_lookout', 'gw_cairn', 'gw_cache', 'gw_den']);
      // strip them from a copy: the campsites (built from the finished world) do not change
      const bare = new World(seed);
      for (const p of bare.places.filter((q) => PLACE[q.id].late)) {
        bare.solid[bare.idx(p.x, p.y)] = 0;
        bare.reach[bare.idx(p.x, p.y)] = 1;
      }
      bare.decor = bare.decor.filter((d) => d.kind !== 'beacon' && d.kind !== 'harp');
      bare.places = bare.places.filter((q) => !PLACE[q.id].late);
      expect(campSites(bare)).toEqual(campSites(w));
    }
  });

  it('a click and the hover find them; sprites have even rows and stand tall', () => {
    const g = game();
    for (const def of LATE) {
      const s = site(g, def.id);
      expect(placeAt(g, s.x, s.y)).toBe(s);
      expect(placeAt(g, s.x, s.y - 1)).toBe(s);
      expect(pickHover(g, s.x + 0.5, s.y + 0.5, newHoverHit())).toMatchObject({ kind: 'gather', obj: s });
      expect(placeHeight(def.id)).toBeGreaterThan(1.2);
    }
    for (let st = 0; st <= BEACON_LIT; st++) for (const f of [0, 1, 2]) expect(new Set(beaconRows(st, f).map((r) => r.length)).size).toBe(1);
    for (const rows of HARPS) expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    // the harp's strings come back: each stage has more string pixels
    const strings = (rows: string[]) => rows.join('').split('').filter((c) => c === 'g' || c === 'G').length;
    for (let i = 1; i < HARPS.length; i++) expect(strings(HARPS[i])).toBeGreaterThan(strings(HARPS[i - 1]));
    // the beacon fills: ash, raked, logs, burning
    expect(beaconRows(0, 0).join('')).toContain('a');
    expect(beaconRows(2, 0).join('')).toContain('L');
    expect(beaconRows(3, 1).join('')).toContain('W');
  });
});

describe('First hours 4: the Old Beacon', () => {
  it('raked, fuelled with Ashwood, lit with a Cinder Core: the warden\'s ember, coin, Beaconwatch; the forge answers', () => {
    const g = game();
    g.s.time = inSeason('stillwhite') + RUIN_DAY * 0.2;
    const s = site(g, 'ar_beacon');
    standBy(g, s);
    const from = g.chat.length;
    expect(usePlace(g, s)).toBe('rake');
    expect(placeFound(g, 'ar_beacon')).toBe(true);
    expect(placeStage(g, 'ar_beacon')).toBe(1);
    expect(said(g, from)).toContain(BEACON_TALE[0]);
    expect(placeSpent(g, 'ar_beacon')).toBe(false);
    // no logs: it only says what it wants
    expect(usePlace(g, s)).toBe('need');
    expect(placeBadge(g, s)[1]).toContain(MAT[BEACON_FUEL.id].name);
    g.giveMat('player', BEACON_FUEL.id, BEACON_FUEL.qty + 1);
    expect(usePlace(g, s)).toBe('fuel');
    expect(countMat(g.p.inv, BEACON_FUEL.id)).toBe(1);
    expect(placeStage(g, 'ar_beacon')).toBe(2);
    expect(usePlace(g, s)).toBe('need');
    g.giveMat('player', BEACON_FLAME.id, 1);
    const gold = g.p.gold;
    const loot = g.loot.length;
    const at = g.chat.length;
    expect(placeSeen(g, 'ar_forge')).toBe(false);
    expect(usePlace(g, s)).toBe('light');
    expect(beaconLit(g)).toBe(true);
    expect(countMat(g.p.inv, BEACON_FLAME.id)).toBe(0);
    expect(g.p.gold).toBe(gold + BEACON_GOLD);
    expect(g.s.ledger.goldIn.places).toBe(BEACON_GOLD);
    const drop = g.loot.slice(loot).find((l) => l.entry?.kind === 'item');
    const item = drop?.entry?.kind === 'item' ? drop.entry.item : null;
    expect(item?.uniqueId).toBe(BEACON_UNIQUE);
    expect(item?.ilvl).toBe(BEACON_ILVL);
    expect(g.p.tonics!.some((t) => t.id === BEACON_BOON && t.until > g.now)).toBe(true);
    expect(BOONS[BEACON_BOON].buff.stat).toBe('ward');
    // another light answers: the Banked Forge, now on the map
    const forge = site(g, 'ar_forge');
    expect(placeSeen(g, 'ar_forge')).toBe(true);
    expect(said(g, at).some((t) => t.includes(`far to the ${compass(s.x + 0.5, s.y + 0.5, forge.x + 0.5, forge.y + 0.5)}`))).toBe(true);
    // lit today counts as tended today
    expect(usePlace(g, s)).toBe('done');
    expect(placeSpent(g, 'ar_beacon')).toBe(true);
    g.s.time += RUIN_DAY;
    g.p.tonics = [];
    const g2 = g.p.gold;
    const l2 = g.loot.length;
    expect(usePlace(g, s)).toBe('tend');
    expect(g.p.gold).toBe(g2);
    expect(g.loot.length).toBe(l2);
    expect(g.p.tonics!.filter((t) => t.id === BEACON_BOON).length).toBe(1);
    expect(placeBadge(g, s)[1]).toContain('Tend it again tomorrow');
  });

  it("the beacon's smoke tells only real things: the next colossus, a live one, an open rift", () => {
    const g = game();
    const s = site(g, 'ar_beacon');
    g.s.rift.active = false;
    const nx = nextWorldBoss(g);
    const view = beaconView(g, s);
    expect(view.length).toBe(1);
    expect(view[0]).toContain(ZONES[nx.def.zone].name.replace(/^The /, 'the '));
    const m = Math.max(1, Math.ceil((nx.at - g.now) / 60));
    expect(view[0]).toContain(m === 1 ? '1 minute' : `${m} minutes`);
    // a colossus about to wake: "within 1 minute", not "1 minutes"
    const g1 = game();
    g1.s.time += nextWorldBoss(g1).at - g1.now - 30;
    expect(beaconView(g1, site(g1, 'ar_beacon'))[0]).toMatch(/within 1 minute\.$/);
    openRift(g, s.x - 40, s.y + 0.5);
    expect(beaconView(g, s)[0]).toContain('a rift is open');
    expect(beaconView(g, s)[0]).toContain('to the west');
    g.s.rift.active = false;
    const boss = spawnWorldBoss(g, Math.floor(g.now / 3000) + 1, g.now + 900);
    boss.x = s.x + 0.5;
    boss.y = s.y + 30;
    const v2 = beaconView(g, s);
    expect(v2[0]).toContain(boss.name);
    expect(v2[0]).toContain('to the south');
  });
});

describe('First hours 4: the Windharp', () => {
  it('three new strings on three days, then the home-call: a herder\'s ring, a purse, the sleeper marked; then its daily tune', () => {
    const g = game();
    g.s.time = inSeason('greyrun') + 600;
    const s = site(g, 'ww_harp');
    standBy(g, s);
    expect(usePlace(g, s)).toBe('need');
    expect(placeFound(g, 'ww_harp')).toBe(true);
    expect(placeStage(g, 'ww_harp')).toBe(0);
    g.giveMat('player', HARP_STRING.id, HARP_STRING.qty * 3);
    for (let k = 0; k < HARP_STAGES - 1; k++) {
      const from = g.chat.length;
      expect(usePlace(g, s)).toBe('string');
      expect(placeStage(g, 'ww_harp')).toBe(k + 1);
      expect(said(g, from)).toContain(HARP_TALE[k]);
      // one string a day
      expect(usePlace(g, s)).toBe('done');
      expect(placeSpent(g, 'ww_harp')).toBe(true);
      g.s.time += RUIN_DAY;
    }
    expect(placeSeen(g, 'ww_sleeper')).toBe(false);
    const gold = g.p.gold;
    const loot = g.loot.length;
    const from = g.chat.length;
    expect(usePlace(g, s)).toBe('sing');
    expect(harpWhole(g)).toBe(true);
    expect(countMat(g.p.inv, HARP_STRING.id)).toBe(0);
    expect(g.p.gold).toBe(gold + HARP_GOLD);
    for (const it of HARP_GOODS) expect(countMat(g.p.inv, it.id)).toBe(it.qty);
    const drop = g.loot.slice(loot).find((l) => l.entry?.kind === 'item');
    const item = drop?.entry?.kind === 'item' ? drop.entry.item : null;
    expect(item?.uniqueId).toBe(HARP_UNIQUE);
    expect(item?.ilvl).toBe(HARP_ILVL);
    expect(said(g, from)).toContain(HARP_TALE[2]);
    // the home-call carries down the ridge to the sleeper
    expect(placeSeen(g, 'ww_sleeper')).toBe(true);
    const sl = site(g, 'ww_sleeper');
    expect(said(g, from).some((t) => t.includes(`to the ${compass(s.x + 0.5, s.y + 0.5, sl.x + 0.5, sl.y + 0.5)}`))).toBe(true);
    expect(g.p.tonics!.some((t) => t.id === HARP_BOON.greyrun)).toBe(true);
    expect(usePlace(g, s)).toBe('done');
    g.s.time += RUIN_DAY;
    const g2 = g.p.gold;
    expect(usePlace(g, s)).toBe('listen');
    expect(g.p.gold).toBe(g2);
  });

  it('keepsakes are uniques given by their landmark only, never dropped', () => {
    for (const id of [BEACON_UNIQUE, HARP_UNIQUE]) {
      expect(UNIQUE[id].place).toBeTruthy();
      expect(PLACE[UNIQUE[id].place!]).toBeTruthy();
    }
    expect(UNIQUES.filter((u) => u.place).length).toBe(2);
    const r = new RNG(4);
    for (let i = 0; i < 4000; i++) {
      const it = rollSpecialDrop(r, 80, 'rift', 150);
      if (it?.uniqueId) expect(UNIQUE[it.uniqueId].place).toBeUndefined();
    }
  });
});

describe('First hours 4: stories that change with the seasons', () => {
  it("the harp plays each season's tune, with that season's boon", () => {
    for (const se of SEASONS) {
      const g = game();
      ensurePlaces(g.s).n = { ww_harp: HARP_STAGES };
      g.s.time = inSeason(se.id, 1);
      const s = site(g, 'ww_harp');
      standBy(g, s);
      const from = g.chat.length;
      expect(usePlace(g, s)).toBe('listen');
      expect(g.p.tonics!.map((t) => t.id)).toEqual([HARP_BOON[se.id]]);
      expect(BOONS[HARP_BOON[se.id]]).toBeTruthy();
      expect(said(g, from).some((t) => t.includes(SEASON_LORE.ww_harp[se.id]))).toBe(true);
      expect(placeBadge(g, s)[1]).toContain('Listen again tomorrow');
    }
    expect(new Set(Object.values(HARP_BOON)).size).toBe(SEASONS.length);
  });

  it('the forge burns hotter in the Cinderwane', () => {
    for (const se of SEASONS) {
      const g = game();
      g.s.time = inSeason(se.id);
      const s = site(g, 'ar_forge');
      standBy(g, s);
      usePlace(g, s);
      expect(g.p.tonics!.map((t) => t.id)).toEqual([se.id === FORGE_SEASON_BOON.season ? FORGE_SEASON_BOON.boon : FORGE_BOON]);
    }
    expect(BOONS[FORGE_SEASON_BOON.boon].buff.value).toBeGreaterThan(BOONS[FORGE_BOON].buff.value);
  });

  it('seasonal offerings: once in each turn of their season, never out of it', () => {
    for (const [id, gift] of Object.entries(SEASON_GIFTS)) {
      const g = game();
      ensurePlaces(g.s).n = { ar_beacon: BEACON_LIT, mf_shrine: 3 };
      const s = site(g, id);
      standBy(g, s);
      // out of season: nothing
      g.s.time = inSeason(SEASONS[(season(gift.season) + 1) % SEASONS.length].id);
      usePlace(g, s);
      expect(countMat(g.p.inv, gift.id), id).toBe(0);
      // in season: once, then not again the next day of the same turn
      g.s.time = inSeason(gift.season, 1);
      usePlace(g, s);
      expect(countMat(g.p.inv, gift.id), id).toBe(gift.qty);
      g.s.time += RUIN_DAY;
      usePlace(g, s);
      expect(countMat(g.p.inv, gift.id), id).toBe(gift.qty);
      // the next turn of that season: again
      g.s.time = inSeason(gift.season, 2);
      usePlace(g, s);
      expect(countMat(g.p.inv, gift.id), id).toBe(gift.qty * 2);
      expect(MAT[gift.id]).toBeTruthy();
    }
  });

  it('the places read differently each season', () => {
    for (const id of ['gw_cairn', 'gw_lookout', 'mf_shrine']) {
      const lines = new Set<string>();
      for (const se of SEASONS) {
        const g = game();
        g.s.time = inSeason(se.id);
        const s = site(g, id);
        standBy(g, s);
        const from = g.chat.length;
        usePlace(g, s);
        const line = SEASON_LORE[id][se.id];
        expect(said(g, from).some((t) => t.includes(line)), `${id} ${se.id}`).toBe(true);
        lines.add(line);
      }
      expect(lines.size).toBe(SEASONS.length);
    }
    for (const id in SEASON_LORE) for (const se of SEASONS) expect(SEASON_LORE[id][se.id], `${id} ${se.id}`).toBeTruthy();
  });
});

describe('First hours 4: landmarks react to the world', () => {
  it('a rift opening near the beacon: it flares, a line of lore, an omen to read once the rift has passed', () => {
    const g = game();
    const s = site(g, 'ar_beacon');
    ensurePlaces(g.s).seen.push('ar_beacon');
    const from = g.chat.length;
    openRift(g, s.x + 10, s.y + 6);
    placesTick(g, true);
    const om = placeOmen(g, 'ar_beacon')!;
    expect(om).toMatchObject({ kind: 'rift', endAt: 0, threat: 'The Hollow Mother' });
    expect(said(g, from)).toContain(OMEN_LORE.ar_beacon.rift);
    // only the landmarks within range react
    for (const id of OMEN_SITES) {
      const p = site(g, id);
      if (Math.hypot(p.x + 0.5 - g.s.rift.x, p.y + 0.5 - g.s.rift.y) > OMEN_RANGE) expect(placeOmen(g, id), id).toBeUndefined();
    }
    expect(placeBadge(g, s)[1]).toContain('Restless');
    // while it is abroad the beacon is used as ever (the omen is read after)
    standBy(g, s);
    expect(usePlace(g, s)).toBe('rake');
    // the same rift does not start it twice
    placesTick(g, true);
    expect(placeOmen(g, 'ar_beacon')).toBe(om);
    // it collapses: the omen has passed and can be read, once
    g.s.rift.active = false;
    g.s.time += 5;
    placesTick(g, true);
    expect(om.endAt).toBeGreaterThan(0);
    expect(om.kept).toBe(false);
    expect(omenReady(g, 'ar_beacon')).toBe(true);
    expect(placeSpent(g, 'ar_beacon')).toBe(false);
    expect(placeBadge(g, s)[1]).toContain('omen has passed');
    g.p.tonics = [];
    expect(usePlace(g, s)).toBe('omen');
    expect(g.p.tonics!.map((t) => t.id)).toEqual([OMEN_BOON]);
    expect(usePlace(g, s)).toBe('need');
    expect(omenReady(g, 'ar_beacon')).toBe(false);
    // it fades away after a while
    g.s.time += OMEN_AFTER + 2;
    placesTick(g, true);
    expect(placeOmen(g, 'ar_beacon')).toBeUndefined();
  });

  it('defended: the player helped beat the rift, and the omen gives Kept Watch', () => {
    const g = game();
    const s = site(g, 'mf_shrine');
    openRift(g, s.x - 5, s.y + 3);
    placesTick(g, true);
    expect(placeOmen(g, 'mf_shrine')?.kind).toBe('rift');
    g.p.stats.rifts++;
    g.s.rift.active = false;
    g.s.time += 3;
    placesTick(g, true);
    expect(placeOmen(g, 'mf_shrine')!.kept).toBe(true);
    standBy(g, s);
    const from = g.chat.length;
    expect(usePlace(g, s)).toBe('omen');
    expect(g.p.tonics!.some((t) => t.id === OMEN_BOON_KEPT)).toBe(true);
    expect(said(g, from).some((t) => t.includes('you were there when it fell'))).toBe(true);
    expect(BOONS[OMEN_BOON_KEPT].buff.dur).toBeGreaterThan(BOONS[OMEN_BOON].buff.dur);
  });

  it('a colossus walking near the harp: it booms; an adventurer close by remembers it; the omen passes when it falls', () => {
    const g = game();
    const s = site(g, 'ww_harp');
    const boss = spawnWorldBoss(g, Math.floor(g.now / 3000) + 1, g.now + 900);
    boss.x = s.x + 60;
    boss.y = s.y + 0.5;
    placesTick(g, true);
    expect(placeOmen(g, 'ww_harp')).toBeUndefined();
    const a = g.s.agents[0];
    a.online = true;
    a.hp = Math.max(1, a.hp);
    a.x = s.x + 3.5;
    a.y = s.y + 0.5;
    const deeds = (a.deeds ?? []).length;
    // it walks closer
    boss.x = s.x + 0.5 + OMEN_RANGE - 2;
    g.s.time += 2;
    placesTick(g, true);
    const om = placeOmen(g, 'ww_harp')!;
    expect(om).toMatchObject({ kind: 'boss', threat: boss.name, endAt: 0 });
    expect(a.deeds!.length).toBe(deeds + 1);
    expect(a.deeds![a.deeds!.length - 1].text).toBe(`Saw The Windharp stir as ${boss.name} passed.`);
    // beaten with the player's help
    boss.dead = true;
    expect(activeWorldBoss(g)).toBeNull();
    g.p.stats.worldBosses = (g.p.stats.worldBosses ?? 0) + 1;
    g.s.time += 2;
    placesTick(g, true);
    expect(om.endAt).toBeGreaterThan(0);
    expect(om.kept).toBe(true);
    // the Chronicle tells of it, from the runtime log
    expect(placeStories(g, 0).join(' ')).toContain(`The Windharp stirred as ${boss.name} passed`);
    expect(Object.keys(OMEN_LORE).sort()).toEqual([...OMEN_SITES].sort());
  });

  it("the look follows the omen: a strong glow in the threat's colour while it is abroad, fainter once it passed, none once read", () => {
    const g = game();
    const s = site(g, 'ar_beacon');
    expect(omenGlow(g, 'ar_beacon')).toBeNull();
    openRift(g, s.x + 4, s.y);
    placesTick(g, true);
    // a cold beacon (never lit) still flares: the sprite burns while the omen is live
    expect(placeStage(g, 'ar_beacon')).toBe(0);
    expect(liveOmen(g, 'ar_beacon')?.kind).toBe('rift');
    const live = omenGlow(g, 'ar_beacon')!;
    expect(live.k).toBe(1);
    expect(live.rgb).toBe('200,120,255');
    g.s.rift.active = false;
    g.s.time += 2;
    placesTick(g, true);
    expect(liveOmen(g, 'ar_beacon')).toBeUndefined();
    expect(omenGlow(g, 'ar_beacon')!.k).toBeLessThan(1);
    standBy(g, s);
    usePlace(g, s);
    expect(omenGlow(g, 'ar_beacon')).toBeNull();
  });
});

describe('First hours 4: adventurers', () => {
  it('those strong enough walk out to the beacon and the harp; a visit leaves a deed; their lines follow it', () => {
    const g = game();
    g.sim.catchUp(1800);
    const on = g.s.agents.filter((a) => a.online);
    expect(on.length).toBeGreaterThan(1);
    expect(WILD_VISITS).toEqual(expect.arrayContaining(['ar_beacon', 'ww_harp']));
    const v = on[0];
    for (const a of on) if (a !== v) a.online = false;
    v.task = { kind: 'idle', until: g.now + 9999 };
    g.sim.rt.get(v.id)!.path = [];
    v.x = TOWN_X + 0.5;
    v.y = TOWN_Y + 0.5;
    v.xp.combat = xpForLevel(ZONES[4].minLevel + 6);
    const rt = placesRuntime(g);
    rt.nextVisitAt = g.now + 9999;
    const went = new Set<string>();
    for (let k = 0; k < 80 && went.size < WILD_VISITS.length; k++) {
      v.task = { kind: 'idle', until: g.now + 9999 };
      v.x = TOWN_X + 0.5;
      v.y = TOWN_Y + 0.5;
      rt.nextWildAt = 0;
      placesSimTick(g);
      if (v.task.ref === PLACE_REF) went.add(g.world.places.find((p) => p.x === v.task.tx && p.y === v.task.ty)!.id);
    }
    expect(went.has('ar_beacon')).toBe(true);
    expect(went.has('ww_harp')).toBe(true);
    // set them down by the beacon: the visit is done once, and remembered
    const s = site(g, 'ar_beacon');
    const [ax, ay] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
    v.task = { kind: 'idle', ref: PLACE_REF, until: g.now + 480, tx: s.x, ty: s.y };
    v.x = ax + 0.5;
    v.y = ay + 0.5;
    g.sim.rt.get(v.id)!.path = [];
    rt.done.delete(v.id);
    const deeds = (v.deeds ?? []).length;
    placeVisitAct(g, v);
    placeVisitAct(g, v);
    expect(rt.done.get(v.id)).toBe('ar_beacon');
    expect(v.deeds!.length).toBe(deeds + 1);
    expect(v.deeds![v.deeds!.length - 1].text).toBe(PLACE_DEEDS.ar_beacon);
    expect(placeStories(g, g.now - 1).join(' ')).toContain('visit');
    expect(placeStories(g, g.now - 1).join(' ')).toContain('The Old Beacon');
  });

  it('a too-green adventurer is never sent to the Reach or the Whitewold', () => {
    const g = game();
    g.sim.catchUp(1800);
    const v = g.s.agents.find((a) => a.online)!;
    for (const a of g.s.agents) if (a !== v) a.online = false;
    v.xp.combat = xpForLevel(ZONES[3].minLevel);
    const rt = placesRuntime(g);
    rt.nextVisitAt = g.now + 9999;
    for (let k = 0; k < 40; k++) {
      v.task = { kind: 'idle', until: g.now + 9999 };
      v.x = TOWN_X + 0.5;
      v.y = TOWN_Y + 0.5;
      rt.nextWildAt = 0;
      placesSimTick(g);
      if (v.task.ref === PLACE_REF) expect(placeZone(PLACE[g.world.places.find((p) => p.x === v.task.tx && p.y === v.task.ty)!.id])).toBeLessThanOrEqual(2);
    }
  });
});

describe('First hours 4: goals, map and saves', () => {
  it('a goal after Reading the Embers points at the beacon and follows it', () => {
    const ids = GOAL_ORDER.map((x) => x.id);
    expect(ids.indexOf('beacon')).toBe(ids.indexOf('embers') + 1);
    expect(GOAL_ORDER.length).toBe(GOALS.length);
    expect(GOAL_TARGETS.beacon).toEqual({ spot: 'ar_beacon' });
    const g = game();
    const t = findGoalTarget('beacon', { px: g.p.x, py: g.p.y, nodes: [], stations: [], monsters: [], spots: markerSpots(g.world) })!;
    expect(t).toMatchObject({ kind: 'spot', ref: 'ar_beacon', label: PLACE.ar_beacon.name });
    g.p.goalsDone = GOALS.filter((x) => x.id !== 'beacon').map((x) => x.id);
    ensurePlaces(g.s).n = { ar_beacon: 2 };
    const s = site(g, 'ar_beacon');
    standBy(g, s);
    g.giveMat('player', BEACON_FLAME.id, 1);
    expect(usePlace(g, s)).toBe('light');
    expect(g.p.goalsDone).toContain('beacon');
  });

  it('walking past pins them on the map like the other places', () => {
    const g = game();
    for (const def of LATE) {
      expect(placeSeen(g, def.id)).toBe(false);
      standBy(g, site(g, def.id));
      placesTick(g, true);
      expect(placeSeen(g, def.id)).toBe(true);
    }
  });

  it('saves: story progress and seasonal offerings round-trip; old saves load; damaged entries are repaired', () => {
    const g = game();
    g.s.time = inSeason('cinderwane');
    ensurePlaces(g.s).n = { ar_beacon: BEACON_LIT, ww_harp: 2 };
    const s = site(g, 'ar_beacon');
    standBy(g, s);
    expect(usePlace(g, s)).toBe('tend');
    expect(g.s.places!.ss).toEqual({ ar_beacon: season('cinderwane') });
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(back.version).toBe(SAVE_VERSION);
    expect(back.places!.n).toEqual({ ar_beacon: BEACON_LIT, ww_harp: 2 });
    expect(back.places!.ss).toEqual({ ar_beacon: season('cinderwane') });
    const g2 = new Game(back, SEED);
    expect(beaconLit(g2)).toBe(true);
    expect(placeStage(g2, 'ww_harp')).toBe(2);
    // an old save (before First hours 4): no beacon or harp progress, no seasonal offerings
    const old = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    old.places = { found: ['ar_forge'], seen: ['ar_forge'], d: { ar_forge: 4 }, stones: 12, n: { ar_forge: 2 } };
    const m = migrate(old);
    expect(m.places).toEqual({ found: ['ar_forge'], seen: ['ar_forge'], d: { ar_forge: 4 }, stones: 12, n: { ar_forge: 2 } });
    const g3 = new Game(m, SEED);
    expect(beaconLit(g3)).toBe(false);
    expect(harpWhole(g3)).toBe(false);
    // damaged
    const bad = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad.places = { found: [], seen: [], d: {}, stones: 0, ss: { ar_beacon: 2.6, gw_cairn: -3, nope: 1, mf_shrine: 'x' } };
    expect(migrate(bad).places!.ss).toEqual({ ar_beacon: 2 });
    const bad2 = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad2.places = { found: [], seen: [], d: {}, stones: 0, ss: [1, 2] };
    expect(migrate(bad2).places!.ss).toBeUndefined();
  });
});
