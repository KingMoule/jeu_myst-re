// Realm 2.0, the R1 gate (docs/design/map2.md §10 "Gate", §2.12): "a fun walk from the capital to the first T2 hub".
// A headless walk on the `?realm=big` harness from Brindlehollow to the goal pin's hub, by road, with the side trips
// the land's signature monsters need (they live off the road: R1.3 keeps them out of the start district). It must pass
// a band signpost, cross the bridge, pass a road camp (held, monsters round its fire), meet and fight land A's
// signature monster (and E's when its pair is in), see an elite from beyond its aggro range, and arrive with the pin
// saying so. Then a regional elite (§2.12) shows from ~40 tiles, before it is in range. No errors, no death.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { BASES } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { makeItem } from '../src/game/loot';
import { campHeld } from '../src/game/camps';
import { FAR_SIGHT, farMarks, type FarMark } from '../src/game/farmarks';
import { Game, type Monster } from '../src/game/game';
import { harnessRealm, harnessState, type RealmGameWorld } from '../src/game/realm/harness';
import { firstT2Hub, signText } from '../src/game/realm/guide';
import { realm2Anchors } from '../src/game/realm/content';
import { BigWorld } from '../src/game/realm/bigworld';
import { realm2Kinds } from '../src/game/regionals';
import { T } from '../src/game/world';

const DT = 1 / 30;
/** A camp this close to the road is a road camp; passing it is coming this close to it while it is held. */
const ROAD_CAMP = 18;
const PASS_CAMP = 16;

function gateGame(seed = 7): { g: Game; w: RealmGameWorld } {
  const s = harnessState('Wayfarer', seed);
  const g = new Game(s, seed, harnessRealm());
  g.wallClock = () => 1_800_000_000_000;
  // a seasoned wanderer in fair gear (rare, item level 24, one piece a slot): the road climbs to the T2 hub's band
  g.p.xp.combat = xpForLevel(30);
  const r = new RNG(seed);
  const done = new Set<string>();
  for (const b of BASES) if (!done.has(b.slot) && !b.leather) done.add(b.slot), (g.p.equip[b.slot] = makeItem(r, b.id, 2, 24, 3));
  g.recalc();
  g.p.hp = g.stats.maxHp;
  return { g, w: g.world as RealmGameWorld };
}

describe('the R1 gate walk (Realm 2.0)', () => {
  it('walks the capital to the first T2 hub: signposts, the bridge, a road camp, signature monsters, a far elite, the pin', () => {
    const { g, w } = gateGame();
    const big = w.big;
    const plan = big.plan;
    const errors: unknown[] = [];
    const from = plan.hub('brindlehollow')!;

    // the pin: the first T2 hub by road, with the tiles left by road
    const t2 = firstT2Hub(big, 'brindlehollow')!;
    expect(t2.id).toBe('hollin_cross');
    g.update(DT);
    const pin0 = w.guide.pin!;
    expect(pin0.hub).toBe(t2.id);
    expect(pin0.arrived).toBe(false);
    const road = big.roadBetween('brindlehollow', t2.id)!;
    const pts = road.legs.flatMap((l) => l.points);
    let roadLen = 0;
    for (let i = 1; i < pts.length; i++) roadLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    expect(pin0.dist).toBeGreaterThan(roadLen * 0.9);
    expect(pin0.dist).toBeLessThan(roadLen * 1.2);
    const roadDist = (x: number, y: number) => {
      let b = Infinity;
      for (const [px, py] of pts) b = Math.min(b, Math.hypot(px - x, py - y));
      return b;
    };

    // what the walk saw
    const signsPassed = new Set<string>();
    const signsSeen = new Map<string, number>();
    let bridgeTiles = 0;
    const campsPassed = new Set<number>();
    const elitesFar = new Map<number, { name: string; d: number; aggro: number }>();
    const met = new Map<string, number>();
    const pinDists: number[] = [];
    const marks: FarMark[] = [];
    let ticks = 0;
    const watch = () => {
      if (w.tile(Math.floor(g.p.x), Math.floor(g.p.y)) === T.BRIDGE) bridgeTiles++;
      if (++ticks % 6) return;
      farMarks(g, marks);
      for (const m of marks) {
        if (m.kind === 'sign') {
          signsSeen.set(String(m.ref), Math.max(signsSeen.get(String(m.ref)) ?? 0, m.d));
          if (m.d < 12) signsPassed.add(String(m.ref));
        } else {
          const mon = g.monsters.find((o) => o.id === m.ref);
          const aggro = mon?.def.aggro ?? 0;
          // seen from beyond its reach: farther than its aggro range and well off screen's middle
          if (mon && m.d > Math.max(aggro, 6) + 6 && (elitesFar.get(mon.id)?.d ?? 0) < m.d) elitesFar.set(mon.id, { name: mon.name, d: m.d, aggro });
        }
      }
      for (const c of w.awakeCamps())
        if (campHeld(g, c.i) && Math.hypot(c.x - g.p.x, c.y - g.p.y) < PASS_CAMP && roadDist(c.x, c.y) < ROAD_CAMP) campsPassed.add(c.i);
      for (const m of g.monsters) if (m.def.realm && !m.dead && Math.hypot(m.x - g.p.x, m.y - g.p.y) < 14) met.set(m.def.id, (met.get(m.def.id) ?? 0) + 1);
      if (w.guide.pin) pinDists.push(w.guide.pin.dist);
    };
    const run = (secs: number, done: () => boolean): boolean => {
      for (let t = 0; t < secs; t += DT) {
        try {
          g.update(DT);
        } catch (e) {
          errors.push(e);
          return false;
        }
        watch();
        if (done()) return true;
      }
      return false;
    };
    /** Walk to a tile (the nearest walkable one), resting to full on the way when hurt. */
    /**
     * Walk to a tile (the nearest walkable one; long trips off the road too: the big world plans them). Hurt on the
     * way (under half health), the wanderer turns on whatever is after them, then rests and walks on.
     */
    const walk = (x: number, y: number, secs = 90): boolean => {
      if (!w.walkable(x, y)) {
        const a = w.approachTile(x, y, g.p.x, g.p.y);
        if (a) [x, y] = a;
      }
      for (let round = 0; round < 8; round++) {
        if (!g.walkTo(x, y)) return false;
        if (run(secs, () => g.path.length === 0 || g.p.hp < g.stats.maxHp * 0.5)) {
          if (g.path.length === 0) return true;
        } else return false;
        for (let k = 0; k < 6; k++) {
          let foe: Monster | null = null;
          let bd = 6;
          for (const m of g.monsters) {
            const d = Math.hypot(m.x - g.p.x, m.y - g.p.y);
            if (!m.dead && m.target === 'player' && d < bd) ((foe = m), (bd = d));
          }
          if (!foe) break;
          const target = foe;
          g.path = [];
          g.action = { type: 'attack', monster: target };
          run(30, () => target.dead || g.p.hp <= 0);
        }
        g.p.hp = g.stats.maxHp; // (a rest by the road)
      }
      return false;
    };
    const walkLine = (x: number, y: number) => walk(x, y, 240);
    /** Fight the nearest live monster of a kind (within `r` tiles); true when it died. */
    const fight = (id: string, r = 20): boolean => {
      let best: Monster | null = null;
      let bd = r;
      for (const m of g.monsters) {
        const d = Math.hypot(m.x - g.p.x, m.y - g.p.y);
        if (!m.dead && m.def.id === id && d < bd) ((best = m), (bd = d));
      }
      if (!best) return false;
      const target = best;
      g.clickWorld(target.x, target.y - 0.3 * target.size);
      g.action = { type: 'attack', monster: target };
      run(60, () => target.dead || g.p.hp <= 0);
      g.p.hp = g.stats.maxHp; // (a rest by the road)
      return target.dead;
    };
    /** The nearest spawner of a kind to the road (signature kinds stand off it), on a probe world of its own. */
    const probe = new BigWorld(plan);
    const haunt = (id: string): { x: number; y: number; level: number } | null => {
      let best: { x: number; y: number; level: number } | null = null;
      let bd = Infinity;
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const c0 = Math.max(0, (Math.min(...xs) - 200) >> 6);
      const c1 = Math.min(31, (Math.max(...xs) + 200) >> 6);
      const d0 = Math.max(0, (Math.min(...ys) - 200) >> 6);
      const d1 = Math.min(31, (Math.max(...ys) + 200) >> 6);
      for (let cy = d0; cy <= d1; cy++)
        for (let cx = c0; cx <= c1; cx++)
          for (const s of probe.spawnersIn(cx * 64, cy * 64, cx * 64 + 64, cy * 64 + 64)) {
            if (s.def.id !== id) continue;
            const d = roadDist(s.x, s.y);
            if (d < bd) ((bd = d), (best = { x: s.x, y: s.y, level: s.level }));
          }
      return best;
    };
    /** Walk the road from the point nearest the player to road point `to` (index into pts). */
    let at = 0;
    const along = (to: number) => {
      for (let i = at; i <= to; i++) {
        if (i !== to && Math.hypot(pts[i][0] - g.p.x, pts[i][1] - g.p.y) < 18) continue;
        expect(walk(pts[i][0], pts[i][1]), `road point ${i}`).toBe(true);
      }
      at = to;
    };
    const nearestPt = (x: number, y: number) => {
      let k = 0;
      for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - x, pts[i][1] - y) < Math.hypot(pts[k][0] - x, pts[k][1] - y)) k = i;
      return k;
    };

    // land A's signature monster (off the road: a side trip from the road's nearest point)
    const sigA = realm2Kinds('A').find((d) => !d.regional)!;
    const hA = haunt(sigA.id);
    expect(hA, `a ${sigA.id} haunt`).toBeTruthy();
    const offA = nearestPt(hA!.x, hA!.y);
    along(offA);
    const backA = [g.p.x, g.p.y];
    expect(walkLine(hA!.x, hA!.y + 3)).toBe(true);
    run(3, () => false);
    expect(fight(sigA.id), `fought a ${sigA.name}`).toBe(true);
    expect(walkLine(Math.round(backA[0]), Math.round(backA[1]))).toBe(true);

    // land E's signature monster, when its pair is in (built in parallel): another side trip before the hub
    const sigE = realm2Kinds('E').find((d) => !d.regional);
    const hE = sigE ? haunt(sigE.id) : null;
    const offE = hE ? nearestPt(hE.x, hE.y) : pts.length - 1;
    along(Math.max(at, offE));
    if (sigE) {
      expect(hE, `a ${sigE.id} haunt`).toBeTruthy();
      const back = [g.p.x, g.p.y];
      expect(walkLine(hE!.x, hE!.y + 3)).toBe(true);
      run(3, () => false);
      expect(fight(sigE.id), `fought a ${sigE.name}`).toBe(true);
      expect(walkLine(Math.round(back[0]), Math.round(back[1]))).toBe(true);
    }
    // the rest of the road, into the hub's yard
    along(pts.length - 1);
    expect(walk(t2.musterX, t2.musterY)).toBe(true);
    run(2, () => false);

    // arrived: the pin says so; on the way it counted down
    expect(errors.map((e) => String((e as Error).stack ?? e))).toEqual([]);
    expect(g.p.stats.deaths).toBe(0);
    expect(g.zoneName()).toBe(t2.name);
    expect(w.guide.pin!.arrived).toBe(true);
    expect(w.guide.pin!.dist).toBe(0);
    expect(pinDists[0]).toBeGreaterThan(pinDists[Math.floor(pinDists.length * 0.9)]);
    // a band signpost passed (its plate: its place, then the hubs each way with their bands)
    expect(signsPassed.size).toBeGreaterThanOrEqual(1);
    const bridgeSign = w.guide.signs.find((s) => s.id === 'sign_brindle_bridge') ?? null;
    expect(signsPassed.has('sign_brindle_bridge') || bridgeSign !== null).toBe(true);
    const signs = [...signsPassed].map((id) => signText(big, { id, kind: 'signpost', x: 0, y: 0, region: -1, ref: id.slice(5) }));
    expect(signs.some((s) => s.lines.some((l) => /Lv \d+-\d+/.test(l)))).toBe(true);
    // seen from afar: its plate first shows at the edge of sight
    expect(Math.max(...signsSeen.values())).toBeGreaterThan(FAR_SIGHT - 6);
    // the bridge crossed
    expect(bridgeTiles).toBeGreaterThan(0);
    // a road camp passed, held
    expect(campsPassed.size).toBeGreaterThanOrEqual(1);
    // the signature monsters met
    expect(met.get(sigA.id) ?? 0).toBeGreaterThan(0);
    if (sigE) expect(met.get(sigE.id) ?? 0).toBeGreaterThan(0);
    // an elite seen beyond its aggro range
    expect(elitesFar.size).toBeGreaterThanOrEqual(1);
    for (const e of elitesFar.values()) expect(e.d).toBeGreaterThan(e.aggro);
    // (the numbers, for the gate's report)
    console.log(
      `[gate] road ${Math.round(roadLen)} tiles; pin ${pin0.dist}; signs passed ${[...signsPassed].join(', ')}; bridge tiles ${bridgeTiles}; road camps ${campsPassed.size};` +
        ` met ${[...met.keys()].join(', ')}; elites seen far ${elitesFar.size} (${[...elitesFar.values()].slice(0, 3).map((e) => `${e.name} @${Math.round(e.d)}`).join(', ')}...);` +
        ` kills ${g.p.stats.kills}; game time ${Math.round(g.s.time)} s; from ${from.name} to ${t2.name}`,
    );
  }, 240000);

  it("a regional elite shows from ~40 tiles, before it is in range (§2.12)", () => {
    const { g, w } = gateGame(11);
    const plan = w.big.plan;
    const anchors = realm2Anchors(plan).filter((a) => a.kind === 'elite');
    expect(anchors.length).toBeGreaterThan(0);
    // E's elite when its pair is in, else the first one placed
    const a = anchors.find((x) => plan.regions()[x.region].id === 'E') ?? anchors[0];
    // a dev hop to 70 tiles from its anchor, the ring filled round it
    const sp = w.big.spawnersIn(a.x - 40, a.y - 40, a.x + 40, a.y + 40).find((s) => s.kind === 'elite')!;
    expect(sp).toBeTruthy();
    // a walkable tile 60 tiles out with a path in (one of 16 ways round)
    let sx = -1;
    let sy = -1;
    for (let k = 0; k < 16 && sx < 0; k++) {
      const x = Math.round(sp.x + Math.cos((k * Math.PI) / 8) * 60);
      const y = Math.round(sp.y + Math.sin((k * Math.PI) / 8) * 60);
      if (w.big.walkable(x, y) && !w.big.safeAt(x, y) && w.big.findPath(x, y, sp.x, sp.y)) (sx = x), (sy = y);
    }
    expect(sx).toBeGreaterThanOrEqual(0);
    g.p.x = sx + 0.5;
    g.p.y = sy + 0.5;
    for (let k = 0; k < 60; k++) g.update(DT);
    const elite = () => g.monsters.find((m) => m.def.id === sp.def.id && !m.dead);
    const m0 = elite();
    expect(m0, 'the elite is out').toBeTruthy();
    expect(m0!.name).toBe(sp.def.regional!.title);
    expect(m0!.elite).toBeTruthy();
    // walk toward it: the mark shows first from afar, long before its aggro range
    const marks: FarMark[] = [];
    let first = 0;
    for (let k = 0; k < 40 && !first; k++) {
      const m = elite()!;
      const d = Math.hypot(m.x - g.p.x, m.y - g.p.y);
      farMarks(g, marks);
      if (marks.some((x) => x.kind === 'elite' && x.ref === m.id)) first = d;
      else {
        const f = Math.min(1, 3 / d);
        const tx = Math.round(g.p.x + (m.x - g.p.x) * f);
        const ty = Math.round(g.p.y + (m.y - g.p.y) * f);
        if (g.walkTo(tx, ty)) for (let t = 0; t < 60 && g.path.length; t++) g.update(DT);
        else (g.p.x = tx + 0.5), (g.p.y = ty + 0.5);
      }
    }
    expect(first).toBeGreaterThan(FAR_SIGHT - 5);
    expect(first).toBeLessThanOrEqual(FAR_SIGHT);
    expect(first).toBeGreaterThan(m0!.def.aggro * 3);
    const mk = marks.find((x) => x.kind === 'elite' && x.ref === elite()!.id)!;
    expect(mk.label).toBe(sp.def.regional!.title);
    expect(mk.sub).toContain(sp.def.name);
  }, 120000);

  it('the camps of a sleeping chunk leave, and come back full when it wakes', () => {
    const { g, w } = gateGame(3);
    const held0 = w.awakeCamps().filter((c) => campHeld(g, c.i));
    expect(held0.length).toBeGreaterThan(0);
    const members0 = g.monsters.filter((m) => m.camp !== undefined).length;
    expect(members0).toBeGreaterThan(0);
    const x0 = g.p.x;
    const y0 = g.p.y;
    const hc = w.big.plan.hub('hollin_cross')!;
    g.p.x = hc.musterX + 0.5;
    g.p.y = hc.musterY + 0.5;
    for (let k = 0; k < 60; k++) g.update(DT);
    for (const c of held0) expect(campHeld(g, c.i)).toBe(false);
    for (const m of g.monsters) if (m.camp !== undefined) expect(held0.some((c) => c.i === m.camp)).toBe(false);
    g.p.x = x0;
    g.p.y = y0;
    for (let k = 0; k < 60; k++) g.update(DT);
    // same indices (no new copies), held again
    for (const c of held0) expect(campHeld(g, c.i)).toBe(true);
    expect(w.camps.filter((c) => held0.some((h) => h.x === c.x && h.y === c.y)).length).toBe(held0.length);
  }, 120000);
});
