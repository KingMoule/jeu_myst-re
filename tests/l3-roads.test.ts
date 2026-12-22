// L3: a far click is a journey. On the server's realm a walk between two places by the roads keeps to the road, and any
// walk gives the camps on its way a wide berth; a camp is entered by whoever goes there.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REALM2_SEED } from '../src/data/realm2';
import { xpForLevel } from '../src/data/skills';
import { BigWorld, CAMP_BERTH, realm2Realm } from '../src/game/realm/bigworld';
import { realm2Plan } from '../src/game/realm/plan';
import { T } from '../src/game/world';
import { justArrived } from '../src/game/goalmarker';
import { WICK, as, open, put, viewer } from './s36-kit';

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
