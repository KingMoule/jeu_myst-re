// QA of L2's second half (feat/l2-folk): the verges (no attacking haunt within 4 tiles of a road) on the other roads, in the
// lands and in a realm that was already running, and clicks at doors. Defects are `it.fails`.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REALM2_REGIONS, REALM2_SEED } from '../src/data/realm2';
import { realm2Chunk } from '../src/game/realm/chunk';
import { realm2Plan } from '../src/game/realm/plan';
import { openStorage } from '../server/storage';
import { WICK, as, doc, open, put } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qal2b-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let dirs = 0;
const fresh = () => join(root, `d${++dirs}`);

describe('the verges', () => {
  it('no land has become empty: each keeps 80% of the haunts v0.211.0 had, all its kinds, and its elite where it stood', () => {
    const was: Record<string, number> = { A: 3697, B: 3113, C: 2961, D: 1770, E: 1024, F: 2349, G: 648, H: 588, I: 1132, J: 667, K: 219, L: 253 };
    const elites: Record<string, string> = { hackthorn: '1263,837', old_clatterjack: '1683,1010', wat_coppersmile: '672,1029', gristlejaw: '439,1189' };
    const plan = realm2Plan(REALM2_SEED);
    const now: Record<string, number> = {};
    const stand: Record<string, string> = {};
    for (let cy = 0; cy < 32; cy++)
      for (let cx = 0; cx < 32; cx++)
        for (const s of realm2Chunk(plan, cx, cy).spawners) {
          const r = REALM2_REGIONS[s.region].id;
          now[r] = (now[r] ?? 0) + 1;
          if (s.kind === 'elite') stand[s.def.id] = `${s.x},${s.y}`;
        }
    for (const [r, n] of Object.entries(was)) expect(now[r] / n, r).toBeGreaterThan(0.8);
    expect(stand).toEqual(elites);
  }, 60_000);
});

describe('a realm that ran v0.211.0, on this map', () => {
  /** Whether Gristlejaw stands when a player comes, its time away saved under `rid`. */
  const stands = async (rid: number) => {
    const d = fresh();
    const o = await open(d, { folk: 0 });
    await o.host.join(WICK, 'Wick');
    o.host.tick();
    await o.close();
    const st = await openStorage({ dataDir: d, saveVersionsKeep: 2 });
    const state = (await st.readDoc<any>(doc('state')))!.doc;
    state.timers.elites = [[rid, state.world.time + 1500]];
    await st.writeDoc(doc('state'), state);
    await st.close();
    const b = await open(d, { folk: 0 });
    await b.host.join(WICK);
    const [x, y] = b.host.world.approachTile(439, 1189, 441, 1191)!;
    put(b.host, WICK, x, y);
    as(b.host, WICK, (g) => (g.invuln = 1e9));
    for (let i = 0; i < 60; i++) b.host.tick();
    const up = b.host.game.monsters.some((m) => m.def.id === 'gristlejaw' && !m.dead);
    expect(b.errors).toEqual([]);
    await b.close();
    return up;
  };

  it('an elite slain on this map stays away over a restart', async () => {
    expect(await stands(149047)).toBe(false);
  }, 60_000);

  // DEFECT (minor, once): clearVerges numbers the haunts anew (content.ts), and server/realm.ts:316 hands the saved times
  // (chunk * 256 + n) to the new numbers: three of the four elites slain just before the update stand again at once.
  it.fails('an elite slain on the old map stays away over the update', async () => {
    expect(await stands(149065)).toBe(false);
  }, 60_000);
});
