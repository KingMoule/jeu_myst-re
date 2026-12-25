// Realm 2.0 R1.9 (docs/design/map2.md §2.3, §2.4, §2.11, §4.3, §10 R1.9 "done"): places, pockets, lairs, camps, beacon
// and threshold sites on the organic map. Each unique place once in its land under its solo id; every pocket's heart
// (the Hollow Stair's mouth, a lair at its band top, calm Stillwater Hollow); the world bosses' lairs; the guards of
// the guarded crossings; every one of them reachable from its land's hub once all is woven. Through the harness the
// solo systems run on them: a ruin's search keyed by its id, a land's cairn sharing the Wayfarer's Cairn's day, the
// beacon and work props showing their state, the Hollow Stair entered from its pocket and left back to its mouth.
import { describe, expect, it } from 'vitest';
import { LAND } from '../src/data/lands';
import { PLACE } from '../src/data/places';
import { REALM2_CROSSINGS, REALM2_GUARDS, REALM2_LAIRS, REALM2_PLACES, REALM2_POCKETS, REALM2_REGIONS, REALM2_SEED, type RegionId } from '../src/data/realm2';
import { xpForLevel } from '../src/data/skills';
import { delveEntrance } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { placeAt, usePlace } from '../src/game/places';
import { BigWorld, realm2Realm } from '../src/game/realm/bigworld';
import { realm2Chunk, type RealmChunk } from '../src/game/realm/chunk';
import { realm2Anchors, type RealmSite } from '../src/game/realm/content';
import { signText } from '../src/game/realm/guide';
import { RealmGameWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmPlan, realm2Plan } from '../src/game/realm/plan';
import { searchRuin } from '../src/game/ruins';

const plan = realm2Plan(REALM2_SEED);
const ALL: RegionId[] = REALM2_REGIONS.map((r) => r.id);
const KINDS = new Set(['place', 'stair', 'lair', 'calm', 'guard']);
const anchors = realm2Anchors(plan).filter((a) => KINDS.has(a.kind));
const chunks = new Map<number, RealmChunk>();
const chunkAt = (x: number, y: number) => {
  const id = (y >> 6) * 32 + (x >> 6);
  let c = chunks.get(id);
  if (!c) chunks.set(id, (c = realm2Chunk(plan, x >> 6, y >> 6)));
  return c;
};
/** Every R1.9 site, from its anchor's chunk. */
const sites: RealmSite[] = anchors.map((a) => chunkAt(a.x, a.y).sites.find((s) => s.id === a.id)!).filter(Boolean);
const byId = new Map(sites.map((s) => [s.id, s]));
const regionIndex = (id: RegionId) => REALM2_REGIONS.findIndex((r) => r.id === id);
const campOf = (s: RealmSite) => chunkAt(s.x, s.y).camps.find((c) => c.key === s.id);

describe('Realm 2.0 places, pockets, lairs and guards (R1.9)', () => {
  it('each unique place once, in its land, under its solo id, with its piece; pages by the sleeper, the skiff by water', () => {
    expect(sites.length).toBe(anchors.length);
    for (const def of REALM2_PLACES) {
      const s = byId.get(def.id);
      expect(s, def.id).toBeTruthy();
      // (the wild's places are not in PLACES, the solo generator's list: data/lands.ts)
      expect(PLACE[def.id] ?? LAND[def.id], def.id).toBeTruthy();
      expect(s!.kind).toBe('place');
      expect(REALM2_REGIONS[s!.region].id, def.id).toBe(def.land);
      expect(plan.regionAt(s!.x, s!.y), def.id).toBe(regionIndex(def.land));
      expect(s!.pieces, def.id).toEqual([[s!.x, s!.y]]);
      const d = plan.core.districts[plan.districtAt(s!.x, s!.y)];
      expect(d.pocket, `${def.id} off the pockets`).toBe(false);
      // (a place with a spot of its own stands on the ground it was given: tests/firstlands.test.ts)
      if (def.level !== undefined && !def.at) expect(d.band[0] <= def.level + 2 && d.band[1] >= def.level - 2, `${def.id} band ${d.band}`).toBe(true);
    }
    // once in the whole realm: no other chunk's site takes a place id (the anchors are the only source)
    const ids = anchors.filter((a) => a.kind === 'place').map((a) => a.id);
    expect(new Set(ids).size).toBe(REALM2_PLACES.length);
    expect(ids.includes('ar_beacon')).toBe(false); // the Old Beacon is the root beacon site
    const sleeper = byId.get('ww_sleeper')!;
    for (const p of ['ww_page_a', 'ww_page_b', 'ww_page_c']) {
      const s = byId.get(p)!;
      expect(Math.hypot(s.x - sleeper.x, s.y - sleeper.y), p).toBeLessThan(30);
    }
    const skiff = byId.get('mf_skiff')!;
    const c = chunkAt(skiff.x, skiff.y);
    let wet = false;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const x = skiff.x + dx - c.cx * 64;
        const y = skiff.y + dy - c.cy * 64;
        if (x >= 0 && y >= 0 && x < 64 && y < 64 && (c.tiles[y * 64 + x] === 1 || c.tiles[y * 64 + x] === 2)) wet = true;
      }
    expect(wet, 'the skiff lies by water').toBe(true);
  });

  it("every pocket's heart: the Hollow Stair's open mouth, lairs at their band top, calm Stillwater Hollow", () => {
    for (const p of REALM2_POCKETS) {
      const id = p.heart === 'lair' ? `${p.id}_lair` : p.id;
      const s = byId.get(id);
      expect(s, id).toBeTruthy();
      const d = plan.core.districts[plan.districtAt(s!.x, s!.y)];
      expect(d.id, `${id} in its pocket`).toBe(p.id);
      if (p.heart === 'lair') {
        const camp = campOf(s!);
        expect(camp, `${id} camp`).toBeTruthy();
        expect(camp!.level).toBe(p.band[1]);
        expect(camp!.zone).toBe(REALM2_REGIONS[s!.region].family);
      }
    }
    // the stair's mouth: its 3x3 and the tile two below open (dungeon.ts delveEntrance's rule)
    const st = byId.get('hollow_stair')!;
    const big = new BigWorld(plan);
    for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) expect(big.walkable(st.x + dx, st.y + dy), `stair ${dx},${dy}`).toBe(true);
    // the calm hollow: rare herbs round its heart, no haunt, camp, nest or hurler in its disc
    const calm = byId.get('stillwater_hollow')!;
    const disc = plan.core.pockets.find((q) => plan.core.districts[q.d].id === 'stillwater_hollow')!;
    const c = chunkAt(calm.x, calm.y);
    const herbs = c.nodes.filter((n) => n.def.skill === 'herbalism' && Math.abs(n.x - calm.x) <= 9 && Math.abs(n.y - calm.y) <= 9 && n.def.tier >= 3);
    expect(herbs.length).toBeGreaterThanOrEqual(3);
    const r = Math.sqrt(disc.r2);
    for (let cy = (disc.y - r) >> 6; cy <= (disc.y + r) >> 6; cy++)
      for (let cx = (disc.x - r) >> 6; cx <= (disc.x + r) >> 6; cx++) {
        const ch = chunkAt(cx * 64, cy * 64);
        for (const sp of ch.spawners) expect(plan.districtAt(sp.x, sp.y) === disc.d, `spawner ${sp.def.id} at ${sp.x},${sp.y}`).toBe(false);
        for (const cp of ch.camps) expect(plan.districtAt(cp.x, cp.y) === disc.d, `camp at ${cp.x},${cp.y}`).toBe(false);
      }
  });

  it("the world bosses' lairs in their land's deepest district; the guards on their side of the crossing", () => {
    for (const l of REALM2_LAIRS) {
      const s = byId.get(`${l.boss}_lair`);
      expect(s, l.boss).toBeTruthy();
      expect(REALM2_REGIONS[plan.regionAt(s!.x, s!.y)].id).toBe(l.land);
      const ri = regionIndex(l.land);
      const top = Math.max(...plan.core.regions[ri].districts.map((d) => plan.core.districts[d]).filter((d) => !d.pocket).map((d) => d.band[1]));
      expect(plan.bandAt(s!.x, s!.y)[1], l.boss).toBeGreaterThanOrEqual(top - 4);
    }
    for (const gd of REALM2_GUARDS) {
      const s = byId.get(`${gd.crossing}_guard`);
      expect(s, gd.crossing).toBeTruthy();
      expect(REALM2_REGIONS[plan.regionAt(s!.x, s!.y)].id, gd.crossing).toBe(gd.land);
      const camp = campOf(s!);
      expect(camp, gd.crossing).toBeTruthy();
      expect(camp!.level).toBe(REALM2_CROSSINGS.find((c) => c.id === gd.crossing)!.guard!.band[0]);
      const n = plan.node(gd.crossing)!;
      expect(Math.hypot(s!.x - n.x, s!.y - n.y), gd.crossing).toBeLessThan(60);
    }
    // the Fellstair's guard is the wardens' mark on its signpost
    const big = new BigWorld(plan);
    const fell = plan.node('fellstair')!;
    const sign = signText(big, { id: 'sign_fellstair', kind: 'signpost', x: fell.x, y: fell.y, region: -1, ref: 'fellstair' });
    expect(sign.lines[0]).toBe("Wardens' mark: the moor is hard ground · Lv 24+");
  });

  it("every place, pocket heart, lair and guard is reachable from its land's hub once all is woven", () => {
    const woven = new RealmPlan({ seed: REALM2_SEED, mapW: 2048, mapH: 2048, chunk: 64, genVersion: 1 }, { woven: ALL });
    const big = new BigWorld(woven, realm2Realm(REALM2_SEED));
    const hubs = woven.hubs();
    let longest = 0;
    for (const s of sites) {
      // its land's hub (the land's first), else the nearest
      const hub = hubs.find((h) => h.region === s.region) ?? woven.nearestHub(s.x, s.y, true)!;
      const to = s.pieces?.length ? big.approachTile(s.x, s.y, hub.x, hub.y) : [s.x, s.y];
      expect(to, `${s.id} approach`).toBeTruthy();
      const path = big.findPath(hub.musterX, hub.musterY, to![0], to![1], 60000);
      expect(path, `${s.id} at ${s.x},${s.y} from ${hub.id}`).not.toBeNull();
      longest = Math.max(longest, path!.length);
    }
    expect(longest).toBeGreaterThan(100);
  }, 300000);

  it('through the harness: ruins, rings and cairns as the solo systems have them; beacon and work props show their state', () => {
    const s = harnessState('Tester', 5);
    const g = new Game(s, 5, harnessRealm());
    g.wallClock = () => 1_800_000_000_000;
    const w = g.world as RealmGameWorld;
    const go = (x: number, y: number) => {
      g.p.x = x + 0.5;
      g.p.y = y + 0.5;
      (g as unknown as { followWorld(n: number): void }).followWorld(Infinity);
    };
    // a land's ruin: searched once a day, keyed by its id
    const ruinSite = realm2Anchors(plan).find((a) => a.id === 'A_ruin_1')!;
    go(ruinSite.x, ruinSite.y);
    const ri = w.ruins.findIndex((r) => r.key === 'A_ruin_1');
    expect(ri).toBeGreaterThanOrEqual(0);
    const ruin = w.ruins[ri];
    go(ruin.x, ruin.y);
    expect(searchRuin(g, ri)).toMatch(/found|relic/);
    expect(g.s.ruins!.d['A_ruin_1']).toBe(0);
    expect(searchRuin(g, ri)).toBe('done');
    // its pillars stand as decor; the ring's stones too, and it is a ring for the moon
    expect(w.decor.some((d) => d.kind === 'pillar' && Math.abs(d.x - ruin.x) <= 1 && Math.abs(d.y - ruin.y) <= 1)).toBe(true);
    // a land's cairn: the Wayfarer's Cairn's stone of the day, shared
    const cairnSite = realm2Anchors(plan).find((a) => a.id === 'A_cairn_1')!;
    go(cairnSite.x, cairnSite.y);
    const cairn = w.places.find((p) => p.id === 'realm.A_cairn_1')!;
    expect(cairn.as).toBe('gw_cairn');
    expect(placeAt(g, cairn.x, cairn.y)).toBe(cairn);
    const ap = w.approachTile(cairn.x, cairn.y, cairn.x, cairn.y + 3)!;
    g.p.x = ap[0] + 0.5;
    g.p.y = ap[1] + 0.5;
    expect(usePlace(g, cairn)).toBe('stone');
    expect(g.s.places!.d.gw_cairn).toBe(0);
    expect(usePlace(g, cairn)).toBe('done');
    expect(g.s.places!.seen).toContain('realm.A_cairn_1');
    // the Brindle Vale's unique places stand as the solo ones (the lookout: a climb)
    const look = realm2Anchors(plan).find((a) => a.id === 'gw_lookout')!;
    go(look.x, look.y);
    const lp = w.places.find((p) => p.id === 'gw_lookout')!;
    expect(w.decor.some((d) => d.kind === 'lookout' && d.x === lp.x && d.y === lp.y)).toBe(true);
    const la = w.approachTile(lp.x, lp.y, lp.x, lp.y + 3)!;
    g.p.x = la[0] + 0.5;
    g.p.y = la[1] + 0.5;
    expect(usePlace(g, lp)).toBe('climb');
    // a beacon site: a prop whose click reads its state (cold at launch: the realm has lit none)
    const bs = realm2Anchors(plan).find((a) => a.id === 'old_beacon')!;
    go(bs.x, bs.y);
    const beacon = w.places.find((p) => p.id === 'realm.old_beacon')!;
    expect(beacon.realm).toBe('beacon');
    const info = w.siteInfo(beacon)!;
    expect(info.name).toBe('The Old Beacon');
    expect(info.lines[0]).toMatch(/^Cold/);
    expect(info.lines[1]).toMatch(/root of the Beacon Line/);
    const ba = w.approachTile(beacon.x, beacon.y, beacon.x, beacon.y + 3)!;
    g.p.x = ba[0] + 0.5;
    g.p.y = ba[1] + 0.5;
    expect(usePlace(g, beacon)).toBe('look');
    w.big.plan.setLit('old_beacon', true);
    expect(w.siteInfo(beacon)!.lines[0]).toMatch(/^Lit and linked/);
    w.big.plan.setLit('old_beacon', false);
    // a threshold: its land in the haze, the goods and the deed it will want
    const th = realm2Anchors(plan).find((a) => a.id === 'weave_F')!;
    go(th.x, th.y);
    const work = w.places.find((p) => p.id === 'realm.weave_F')!;
    expect(work.realm).toBe('threshold');
    const wi = w.siteInfo(work)!;
    expect(wi.name).toBe('Raise the Causeway');
    expect(wi.lines.join(' ')).toMatch(/Wrackline lies in the haze beyond/);
    expect(wi.lines.join(' ')).toMatch(/drain a Gulper Wallow/);
    expect(w.decor.some((d) => d.kind === 'banner' && d.x === work.x && d.y === work.y)).toBe(true);
  }, 120000);

  it("the Hollow Stair: entered from its pocket's mouth, left back to it; a pocket lair's leader at its band top + 2", () => {
    const s = harnessState('Delver', 9);
    const g = new Game(s, 9, harnessRealm());
    g.wallClock = () => 1_800_000_000_000;
    const w = g.world as RealmGameWorld;
    g.p.xp.combat = xpForLevel(20);
    g.recalc();
    g.p.hp = g.stats.maxHp;
    const [ex, ey] = delveEntrance(w);
    expect(byId.get('hollow_stair')).toMatchObject({ x: ex, y: ey });
    expect(w.big.plan.core.districts[w.big.plan.districtAt(ex, ey)].id).toBe('hollow_stair');
    g.p.x = ex + 0.5;
    g.p.y = ey + 2.5;
    (g as unknown as { followWorld(n: number): void }).followWorld(Infinity);
    g.clickWorld(ex + 0.5, ey + 0.5);
    for (let t = 0; t < 10 && !g.delve; t += 1 / 30) g.update(1 / 30);
    expect(g.delve, 'below').toBeTruthy();
    expect(g.world).not.toBe(w);
    // the overworld keeps ticking under it (its awake ring round the mouth)
    for (let t = 0; t < 2; t += 1 / 30) g.update(1 / 30);
    const f = g.delve!.floor;
    g.p.x = f.start[0] + 0.5;
    g.p.y = f.start[1] + 1.5;
    g.clickWorld(f.start[0] + 0.5, f.start[1] + 0.5);
    for (let t = 0; t < 10 && g.delve; t += 1 / 30) g.update(1 / 30);
    expect(g.delve).toBeNull();
    expect(g.world).toBe(w);
    expect(Math.abs(g.p.x - (ex + 0.5))).toBeLessThan(1);
    expect(Math.abs(g.p.y - (ey + 1.5))).toBeLessThan(1);
    // the Old Quarry's lair: a camp of the Brindle Vale's kind, its leader at the pocket's top + 2
    const lair = byId.get('old_quarry_lair')!;
    g.p.x = lair.x + 0.5;
    g.p.y = lair.y + 12.5;
    (g as unknown as { followWorld(n: number): void }).followWorld(Infinity);
    for (let t = 0; t < 1; t += 1 / 30) g.update(1 / 30);
    const lead = g.monsters.find((m) => m.leader && Math.abs(m.x - lair.x) < 6 && Math.abs(m.y - lair.y) < 6);
    expect(lead, 'the lair has its leader').toBeTruthy();
    expect(lead!.level).toBe(REALM2_POCKETS.find((p) => p.id === 'old_quarry')!.band[1] + 2);
  }, 120000);
});
