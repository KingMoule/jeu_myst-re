// L3: a far click is a journey. On the server's realm a walk between two places by the roads keeps to the road, and any
// walk gives the camps on its way a wide berth; a camp is entered by whoever goes there.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { REALM2_SEED } from '../src/data/realm2';
import { xpForLevel } from '../src/data/skills';
import { BigWorld, CAMP_BERTH, realm2Realm } from '../src/game/realm/bigworld';
import { realm2Plan } from '../src/game/realm/plan';
import { T } from '../src/game/world';
import { ensureNeeds, playerPay } from '../src/game/needs';
import { justArrived } from '../src/game/goalmarker';
import { CLOCK, WICK, as, open, put, viewer } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-l3-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const w = new BigWorld(realm2Plan(REALM2_SEED), realm2Realm());
const roadOf = (a: string, b: string) => w.roadBetween(a, b)!.legs.flatMap((l) => l.points);
/** The walk along a road by clicks `far` tiles ahead: where each click falls. */
function clicks(pts: readonly (readonly [number, number])[], far: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; ) {
    const from = i;
    while (i < pts.length - 1 && Math.hypot(pts[i][0] - pts[from][0], pts[i][1] - pts[from][1]) < far) i++;
    while (i < pts.length - 1 && !w.walkable(pts[i][0], pts[i][1])) i++;
    out.push([pts[i][0], pts[i][1]]);
  }
  return out;
}
const paved = (x: number, y: number, r: number) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (w.tile(x + dx, y + dy) === T.ROAD || w.tile(x + dx, y + dy) === T.BRIDGE) return true;
  return false;
};

describe('far clicks on the roads', () => {
  it('Brindlehollow to Sallowmere: on the road or beside it, clear of every camp, a legal path', () => {
    const pts = roadOf('brindlehollow', 'sallowmere');
    const camps = w.campsIn(300, 900, 700, 1600);
    let [x, y] = pts[0];
    let n = 0;
    let off = 0;
    for (const [tx, ty] of clicks(pts, 90)) {
      const p = w.findPath(x, y, tx, ty)!;
      expect(p, `${x},${y} to ${tx},${ty}`).toBeTruthy();
      let [px, py] = [x, y];
      for (const [qx, qy] of p) {
        expect(Math.max(Math.abs(qx - px), Math.abs(qy - py))).toBe(1);
        expect(w.walkable(qx, qy)).toBe(true);
        for (const c of camps) expect(Math.hypot(qx - c.x, qy - c.y), `camp ${c.x},${c.y}`).toBeGreaterThanOrEqual(CAMP_BERTH);
        n++;
        if (!paved(qx, qy, 3)) off++;
        [px, py] = [qx, qy];
      }
      expect([px, py]).toEqual([tx, ty]);
      [x, y] = [tx, ty];
    }
    expect(n).toBeGreaterThan(500);
    expect(off / n).toBeLessThan(0.15);
  });

  it('a camp is a place like any other for whoever goes there, or sets out from it', () => {
    const c = w.campsIn(420, 1240, 460, 1280)[0];
    expect([c.x, c.y]).toEqual([439, 1258]);
    const [x, y] = w.approachTile(c.x, c.y, 420, 1230)!;
    for (const [from, to] of [[[409, 1200], [x, y]], [[x, y], [409, 1200]]]) {
      const p = w.findPath(from[0], from[1], to[0], to[1])!;
      expect(p[p.length - 1]).toEqual(to);
    }
  });

  it('a short walk goes straight where the player points, and no far one is led round for more than it is worth', () => {
    const plain = (a: readonly number[], b: readonly number[]) => w.findPathLocal(a[0], a[1], b[0], b[1], 60000, 60);
    let short = 0;
    let far = 0;
    let most = 0;
    for (const c of w.campsIn(300, 700, 1100, 1500))
      for (const d of [10, 16, 30, 45, 70])
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
          const a = [c.x - dx * d, c.y - dy * d + 3 * dx];
          const b = [c.x + dx * d, c.y + dy * d + 3 * dx];
          if (!w.walkable(a[0], a[1]) || !w.walkable(b[0], b[1])) continue;
          const p = w.findPath(a[0], a[1], b[0], b[1]);
          const q = plain(a, b);
          if (!p || !q) continue;
          if (q.length < 40) {
            short++;
            expect(p.length, `${a} to ${b}`).toBe(q.length);
          } else {
            far++;
            most = Math.max(most, p.length / q.length);
          }
        }
    console.log(`L3: ${short} short walks as they are, ${far} far ones at most ${most.toFixed(2)}x`);
    expect(short).toBeGreaterThan(50);
    expect(far).toBeGreaterThan(50);
    expect(most).toBeLessThan(1.7);
  }, 60_000);

  it('walked for real at combat 10, starter gear and ten minnows: they arrive', async () => {
    const o = await open(join(root, 'a'), { folk: 0 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    const v = viewer(h, WICK);
    v.snap();
    const pts = roadOf('brindlehollow', 'sallowmere');
    let arrived = 0;
    for (let k = 0; k < 5; k++) {
      put(h, WICK, 528, 1000);
      as(h, WICK, (g) => ((g.p.xp.combat = xpForLevel(10)), g.recalc(), (g.p.hp = g.stats.maxHp), (g.p.inv[0] = { kind: 'mat', id: 'food_minnow', qty: 10 })));
      const deaths = as(h, WICK, (g) => g.p.stats.deaths);
      const died = () => as(h, WICK, (g) => g.p.stats.deaths) > deaths;
      for (const [x, y] of clicks(pts, 90)) {
        expect(h.intent(WICK, { t: 'walk', x, y })).toBeNull();
        for (let i = 0; i < 600 && !died() && as(h, WICK, (g) => Math.hypot(g.p.x - x, g.p.y - y)) > 2; i++) {
          if (as(h, WICK, (g) => g.p.hp / g.stats.maxHp) < 0.5) h.intent(WICK, { t: 'eat' });
          v.frame();
        }
        if (died()) break;
      }
      if (!died()) arrived++;
    }
    expect(arrived).toBeGreaterThanOrEqual(4);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 120_000);
});

describe('a first arrival', () => {
  it('is the first view a new character is sent, and no later one: they looked round, left, and came back', async () => {
    const dir = join(root, 'b');
    const o = await open(dir, { folk: 0 });
    await o.host.join(WICK, 'Wick');
    expect(as(o.host, WICK, (g) => justArrived(g.p))).toBe(true);
    for (let i = 0; i < 100; i++) o.host.tick();
    await o.host.leave(WICK);
    await o.host.join(WICK);
    expect(as(o.host, WICK, (g) => justArrived(g.p))).toBe(false);
    await o.close();
    const b = await open(dir, { folk: 0 });
    await b.host.join(WICK);
    expect(as(b.host, WICK, (g) => justArrived(g.p))).toBe(false);
    await b.close();
  }, 60_000);
});

describe('the realm\'s Needs', () => {
  it('every notice has a poster who can pay it, from the start on; one who goes broke has it taken down', async () => {
    const o = await open(join(root, 'n'), { folk: 160 });
    const g = o.host.game;
    const N = ensureNeeds(g.s);
    const poor = () => N.open.filter((n) => !(g.sim.byId(n.by)!.gold >= playerPay(n, g.now)));
    expect(N.open.length).toBeGreaterThan(1);
    expect(poor()).toEqual([]);
    const n = N.open.find((x) => !x.q)!;
    // (broke for all of it: at some hours of the day they sell something just then, and can pay again)
    for (let i = 0; i < 6 * 20; i++) (g.sim.byId(n.by)!.gold = 0), o.host.tick(); // (the board is looked over every 5 s)
    expect(N.open.some((x) => x.id === n.id)).toBe(false);
    await o.close();
  }, 60_000);

  it('a crowded realm still has notices up: several goods, and a new one is left to the players for a while', async () => {
    // (how many are in the game goes by the hour on the wall, where the machine stands: noon there for all runs, or the
    // board stands at 3 to 6 by the hour and the time zone)
    const noon = new Date(CLOCK).setHours(12, 0, 0, 0);
    const day = vi.spyOn(Date, 'now').mockReturnValue(noon);
    const o = await open(join(root, 'm'), { folk: 320 });
    day.mockRestore();
    const g = o.host.game;
    g.wallClock = () => noon;
    const N = ensureNeeds(g.s);
    for (let i = 0; i < 20 * 240; i++) o.host.tick();
    expect(N.open.length).toBeGreaterThanOrEqual(4);
    const goods = N.open.map((n) => n.mat ?? n.base);
    for (const m of goods) expect(goods.filter((x) => x === m).length).toBeLessThanOrEqual(2);
    // (none is filled by the realm's own while it is new)
    for (const n of N.open) n.postedAt = g.now;
    const by = N.bySim;
    for (let i = 0; i < 20 * 120; i++) o.host.tick();
    expect(N.bySim).toBe(by);
    await o.close();
  }, 60_000);
});
