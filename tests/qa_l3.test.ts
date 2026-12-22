// QA of L3 (feat/l3): far walks on many roads and round camps, the elites' time away in a document of either numbering, and
// a Need whose poster has no coin left. Defects are `it.fails`.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { REALM2_SEED } from '../src/data/realm2';
import { addMat, countMat } from '../src/game/inventory';
import { ensureNeeds, postNeed } from '../src/game/needs';
import { BigWorld, CAMP_BERTH, realm2Realm } from '../src/game/realm/bigworld';
import { realm2Plan } from '../src/game/realm/plan';
import { openStorage } from '../server/storage';
import { WICK, as, doc, open, put } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qal3-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let dirs = 0;
const fresh = () => join(root, `d${++dirs}`);

describe('far walks', () => {
  it('400 trips between places by the roads: each is found and legal, hardly any cuts a camp, the page plans the same', () => {
    const w = new BigWorld(realm2Plan(REALM2_SEED), realm2Realm());
    const page = new BigWorld(realm2Plan(REALM2_SEED), realm2Realm());
    const r = new RNG(5);
    const roads = w.plan.routes().edges.filter((e) => e.open && e.kind !== 'ferry' && e.len > 60);
    const spot = () => {
      for (;;) {
        const e = roads[r.int(0, roads.length - 1)];
        const [x, y] = e.points[r.int(0, e.points.length - 1)];
        if (w.walkable(x, y)) return [x, y];
      }
    };
    let through = 0;
    let trips = 0;
    while (trips < 400) {
      const [a, b] = [spot(), spot()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d < 10 || d > 350) continue;
      trips++;
      const p = w.findPath(a[0], a[1], b[0], b[1])!;
      expect(p, `${a} to ${b}`).toBeTruthy();
      let [x, y] = a;
      for (const [i, j] of p) {
        if (Math.max(Math.abs(i - x), Math.abs(j - y)) !== 1 || !w.walkable(i, j)) expect.fail(`${a} to ${b}: ${x},${y} to ${i},${j}`);
        [x, y] = [i, j];
      }
      expect([x, y]).toEqual(b);
      const camps = w.campsIn(Math.min(a[0], b[0]) - 200, Math.min(a[1], b[1]) - 200, Math.max(a[0], b[0]) + 200, Math.max(a[1], b[1]) + 200);
      const far = camps.filter((c) => [a, b].every((q) => Math.hypot(c.x - q[0], c.y - q[1]) >= CAMP_BERTH));
      if (p.some(([i, j]) => far.some((c) => Math.hypot(c.x - i, c.y - j) < 7))) through++;
      if (d < 40) expect(page.findPath(a[0], a[1], b[0], b[1], 6000)).toEqual(p);
    }
    expect(through).toBeLessThan(trips * 0.06);
  }, 60_000);
});

describe('elites away', () => {
  const HOME: Record<string, [number, number]> = { hackthorn: [1263, 837], old_clatterjack: [1683, 1010], wat_coppersmile: [672, 1029], gristlejaw: [439, 1189] };
  it('all four, by the numbers of v0.211.0 or of this map, stay away over a start, and over the next one too', async () => {
    for (const ids of [[111384, 129563, 133691, 149065], [111384, 129560, 133687, 149047]]) {
      const d = fresh();
      const o = await open(d, { folk: 0 });
      await o.host.join(WICK, 'Wick');
      o.host.tick();
      await o.close();
      const st = await openStorage({ dataDir: d, saveVersionsKeep: 2 });
      const state = (await st.readDoc<any>(doc('state')))!.doc;
      state.timers.elites = ids.map((id) => [id, state.world.time + 1500]);
      await st.writeDoc(doc('state'), state);
      await st.close();
      for (let start = 0; start < 2; start++) {
        const b = await open(d, { folk: 0 });
        await b.host.join(WICK);
        for (const [id, [x, y]] of Object.entries(HOME)) {
          const t = b.host.world.approachTile(x, y, x + 2, y + 2)!;
          put(b.host, WICK, t[0], t[1]);
          as(b.host, WICK, (g) => (g.invuln = 1e9));
          for (let i = 0; i < 40; i++) b.host.tick();
          expect(b.host.game.monsters.some((m) => m.def.id === id && !m.dead), `${id}, start ${start}`).toBe(false);
        }
        expect(b.errors).toEqual([]);
        await b.close();
      }
    }
  }, 60_000);
});

describe('a Need nobody can pay', () => {
  it('takes nothing of whoever fills it: they are told it is gone, and the notice comes down', async () => {
    const o = await open(fresh(), { folk: 60 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    for (let i = 0; i < 400; i++) h.tick();
    const s = h.world.stations.find((q) => q.id === 'contracts')!;
    put(h, WICK, s.x, s.y);
    // A live board can have no unreserved supply notice after 400 ticks. Stage the
    // notice with the real posting path before its poster runs out of money.
    const poster = h.game.s.agents[0];
    const n = postNeed(h.game, {
      id: 0, kind: 'supplies', by: poster.id, name: poster.name, hub: 'town',
      mat: 'pot_heal_2', qty: 2, why: 'test', pay0: 50,
      postedAt: h.game.now, expiresAt: h.game.now + 3600,
    }, false);
    h.game.sim.byId(n.by)!.gold = 0;
    as(h, WICK, (g) => addMat(g.p.inv, n.mat!, n.qty!));
    const has = () => as(h, WICK, (g) => [g.p.gold, countMat(g.p.inv, n.mat!)]);
    const before = has();
    expect(h.op(WICK, 'playerFill', [n.id]).err).toBe('gone');
    expect(has()).toEqual(before);
    expect(ensureNeeds(h.game.s).open.some((x) => x.id === n.id)).toBe(false);
    await o.close();
  }, 60_000);
});
