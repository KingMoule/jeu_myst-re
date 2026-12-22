// S3.5b: a croft each on the server's realm (docs/design/server-s3.md "Build plan S3.5b"): closed as shipped; with the switch
// flipped (before the realm is made): the plot on the map, the ops, two players apart, the documents, a restart.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { STRUCT } from '../src/data/homestead';
import { REALM_OPEN } from '../src/data/realmclosed';
import { addMat, countMat } from '../src/game/inventory';
import { OPS, type OpDef } from '../src/game/ops';
import { charOf, type Actor } from '../src/game/actor';
import type { Game } from '../src/game/game';
import type { HomesteadSave } from '../src/game/homestead';
import { chunkHash, realm2Chunk } from '../src/game/realm/chunk';
import { CROFT_HUB, croftSolid, realmCroft, stampCroft } from '../src/game/realm/croftsite';
import { realm2Plan } from '../src/game/realm/plan';
import type { RealmHost } from '../server/realm';
import { openPlayer, type PlayerDoc } from '../server/realmdocs';
import { BRYN, WICK, as, doc, layOut, open, put, v1, viewer, type Opened } from './s36-kit';

const dirs: string[] = [];
const dir = () => {
  const d = mkdtempSync(join(tmpdir(), 'hm-s35b-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  REALM_OPEN.croft = false;
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const HOME_OPS = Object.keys(OPS).filter((k) => /^home[A-Z]/.test(k));
/** The S2 fixture's realm with Wick and Bryn both in it, at rest, each with the claim's gold. */
async function two(d: string): Promise<Opened> {
  const o = await open(d);
  await o.host.join(WICK, 'Wick');
  await o.host.join(BRYN, 'Bryn');
  return o;
}
/** Arguments of a shape the server takes for this op. */
const argsFor = (op: string) =>
  (OPS as unknown as Record<string, OpDef>)[op].args.map((a) => (a.startsWith('enum:') ? a.slice(5).split('|')[0] : a === 'idx' ? 0 : a === 'all' || a === 'price' ? 1 : a === 'mat' ? 'log_pine' : 'Wick'));
const seat = (h: RealmHost, pid: string) => (h as unknown as { seats: { in: Map<string, { actor: Actor }> } }).seats.in.get(pid)!.actor;
const croft = (h: RealmHost, pid: string) => seat(h, pid).mine.homestead;
/** The player stands in the yard, with gold and goods. */
const atHome = (h: RealmHost, pid: string) => {
  const c = h.game.world.croft!;
  put(h, pid, c.gx, c.by + 4);
  as(h, pid, (g: Game) => {
    g.p.gold = 60_000;
    g.p.inv = g.p.inv.map(() => null);
    for (const m of STRUCT.storehouse.levels[0].mats) addMat(g.p.inv, m.id, m.qty);
    for (const id of ['log_pine', 'log_ash']) addMat(g.p.inv, id, 60);
  });
};

describe('closed, as shipped', () => {
  it('no plot on the map, and every croft op answers `range` and leaves nothing', async () => {
    expect(REALM_OPEN.croft).toBe(false);
    const d = dir();
    await layOut(d, v1());
    const o = await two(d);
    const g = o.host.game;
    expect([g.world.croft, g.world.stations.some((s) => s.id === 'homestead')]).toEqual([null, false]);
    const near = HOME_OPS.filter((k) => (OPS as unknown as Record<string, { near?: unknown; args: unknown[] }>)[k].near);
    expect(near.length).toBeGreaterThan(15);
    expect(o.host.op(WICK, 'homeClaim', [])).toMatchObject({ err: 'range' });
    expect(o.host.op(WICK, 'homeStoreAll', [])).toMatchObject({ err: 'range' });
    expect(croft(o.host, WICK)).toBeUndefined();
    const gs = (viewer(o.host, WICK).snap() as { gs: object }).gs;
    expect(['homestead' in gs, 'crofts' in gs]).toEqual([false, false]);
    await o.close();
  }, 60_000);
});

describe('the plot (the switch flipped)', () => {
  const plan = realm2Plan(1122);
  it('its chunk alone changes: open ground, the same nodes under the same ids, the gate and the yard reached', () => {
    const hub = plan.hub(CROFT_HUB)!;
    const [cx, cy] = [(hub.x + 9) >> 6, (hub.y + 36) >> 6];
    const shut = realm2Chunk(plan, cx, cy);
    const other = chunkHash(realm2Chunk(plan, cx, cy - 1));
    expect(realmCroft(plan)).toBeNull();
    REALM_OPEN.croft = true;
    const c = realmCroft(plan)!;
    const now = realm2Chunk(plan, cx, cy);
    expect(chunkHash(realm2Chunk(plan, cx, cy - 1))).toBe(other);
    expect(chunkHash(now)).not.toBe(chunkHash(shut));
    expect(now.nodes.map((n) => [n.idx, n.def.id])).toEqual(shut.nodes.map((n) => [n.idx, n.def.id]));
    expect(now.tiles).toEqual(shut.tiles);
    const moved = now.nodes.filter((n, i) => n.x !== shut.nodes[i].x || n.y !== shut.nodes[i].y);
    expect(moved.length).toBeLessThanOrEqual(2);
    expect(new Set(now.nodes.map((n) => `${n.x},${n.y}`)).size).toBe(now.nodes.length);
    for (let y = c.by - 1; y <= c.by + c.h; y++)
      for (let x = c.bx - 1; x <= c.bx + c.w; x++) {
        const k = (y - cy * 64) * 64 + x - cx * 64;
        expect(now.solid[k], `${x},${y}`).toBe(croftSolid(c, x, y) ? 1 : 0);
        // nothing but its own trees and nodes stood there
        expect([0, 4, 6, 8, 11]).toContain(now.tiles[k]);
        expect(plan.safeAt(x, y)).toBe(true);
        expect([...now.spawners, ...now.camps, ...now.sites].some((s) => s.x === x && s.y === y)).toBe(false);
      }
    // (nothing else of the chunk moved)
    const a = JSON.stringify([shut.spawners, shut.warrens, shut.camps, shut.sites]);
    expect(JSON.stringify([now.spawners, now.warrens, now.camps, now.sites])).toBe(a);
    const again = realm2Chunk(plan, cx, cy);
    stampCroft({ plan, c: again, reach: new Uint8Array(4096).fill(1), roads: new Uint8Array(4096) });
    expect(chunkHash(again)).toBe(chunkHash(now));
  }, 60_000);

  it('a player walks from the town to its yard; the world knows the croft, its fence and its station', async () => {
    REALM_OPEN.croft = true;
    const d = dir();
    await layOut(d, v1());
    const o = await two(d);
    const w = o.host.game.world;
    const c = w.croft!;
    expect(w.stations.find((s) => s.id === 'homestead')).toMatchObject({ bx: c.bx, by: c.by, w: 9, h: 7 });
    const at = w.startAt as { x: number; y: number };
    expect(w.findPath(at.x, at.y, c.gx, c.by + 4, 20_000)?.length).toBeGreaterThan(20);
    expect([w.inCroft(c.bx, c.by), w.walkable(c.bx, c.by), w.walkable(c.gx, c.gy), w.inCroft(c.bx - 1, c.by)]).toEqual([true, false, true, false]);
    // (the gate is three tiles wide, as it is drawn)
    expect([-2, -1, 0, 1, 2].map((i) => w.walkable(c.gx + i, c.gy))).toEqual([false, true, true, true, false]);
    await o.close();
  }, 60_000);
});

describe('two crofts on one plot (the switch flipped)', () => {
  it('claims, building and the storehouse by ops: each their own, sent to them alone, kept over a restart and for one who is away', async () => {
    REALM_OPEN.croft = true;
    const d = dir();
    await layOut(d, v1());
    let o = await two(d);
    let h = o.host;
    for (const p of [WICK, BRYN]) atHome(h, p);
    put(h, WICK, h.game.world.croft!.gx, h.game.world.croft!.gy + 30);
    expect(h.op(WICK, 'homeClaim', [])).toMatchObject({ err: 'range' });
    atHome(h, WICK);
    expect(h.op(WICK, 'homeClaim', [])).toEqual({ err: null });
    expect(h.op(WICK, 'homeBuild', ['storehouse'])).toEqual({ err: null });
    expect(h.op(WICK, 'homeStoreAll', [])).toEqual({ err: null });
    const store = { ...croft(h, WICK)!.store };
    expect(Object.keys(store).length).toBeGreaterThan(0);
    expect(croft(h, BRYN)).toBeUndefined();
    // what is in one's storehouse is out of the other's reach, before and after a claim of theirs
    const id = Object.keys(store)[0];
    expect(h.op(BRYN, 'homeTake', [id, 1]).err).toBeTruthy();
    expect(h.op(BRYN, 'homeClaim', [])).toEqual({ err: null });
    expect(h.op(BRYN, 'homeTake', [id, 1]).err).toBeTruthy();
    expect(croft(h, WICK)!.store).toEqual(store);
    // the wire
    const gs = (pid: string) => (viewer(h, pid).snap() as { gs: { homestead: HomesteadSave } }).gs.homestead;
    expect(gs(WICK).store).toEqual(store);
    expect(gs(BRYN).store).toEqual({});
    // Bryn leaves; the realm is saved and comes back
    await h.leave(BRYN);
    await o.close();
    const st = (await (async () => {
      const x = await open(d);
      const out = { state: (await x.storage.readDoc(doc('state'))) as any, wick: (await x.storage.readDoc(doc(`players/${WICK}`))) as any };
      await x.close();
      return out;
    })());
    expect('homestead' in ((st.state?.data ?? st.state).world ?? {})).toBe(false);
    o = await two(d);
    h = o.host;
    expect(croft(h, WICK)).toMatchObject({ lv: { storehouse: 1 }, store });
    expect(croft(h, BRYN)).toMatchObject({ lv: {}, store: {} });
    expect([croft(h, WICK)!.left, croft(h, BRYN)!.left]).toEqual([undefined, undefined]);
    expect(h.op(WICK, 'homeTake', [id, 1])).toEqual({ err: null });
    expect(as(h, WICK, (g) => countMat(g.p.inv, id))).toBeGreaterThan(0);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it('the document says when it was written (`left`), the live croft never does', async () => {
    REALM_OPEN.croft = true;
    const d = dir();
    await layOut(d, v1());
    const o = await two(d);
    atHome(o.host, WICK);
    o.host.op(WICK, 'homeClaim', []);
    const pd = (o.host as unknown as { playerDoc(s: unknown): PlayerDoc }).playerDoc((o.host as unknown as { seats: { in: Map<string, unknown> } }).seats.in.get(WICK));
    expect((pd.world as { homestead: HomesteadSave }).homestead.left).toBe(o.host.game.now);
    expect(croft(o.host, WICK)!.left).toBeUndefined();
    expect(charOf(o.host.game, seat(o.host, WICK)).gold).toBeLessThan(60_000);
    await o.close();
  }, 60_000);
});

describe('looking in on another (the switch flipped)', () => {
  it('a face of what stands there and nothing kept in it; no croft op runs meanwhile; it ends with a step away or their leaving', async () => {
    REALM_OPEN.croft = true;
    const d = dir();
    await layOut(d, v1());
    const o = await two(d);
    const h = o.host;
    for (const p of [WICK, BRYN]) atHome(h, p);
    type Visits = { owners: string[]; face: { owner: string; home: HomesteadSave } | null } | null;
    const visits = (pid: string) => (viewer(h, pid).snap() as { gs: { crofts: Visits } }).gs.crofts;
    expect(h.op(BRYN, 'homeLook', ['Wick']).err).toBeTruthy(); // (Wick has none yet)
    h.op(WICK, 'homeClaim', []);
    h.op(WICK, 'homeBuild', ['storehouse']);
    h.op(WICK, 'homeStoreAll', []);
    Object.assign(croft(h, WICK)!, { ready: { hide: 3 }, stall: { id: 'crop_hearthroot', n: 9, price: 4 }, hive: { at: 1, combs: 2 }, coop: { at: 1, eggs: 3 }, wall: ['no_such_trophy'], sold: { n: 7, gold: 28 } });
    const was = JSON.stringify(croft(h, WICK));
    expect(visits(BRYN)).toEqual({ owners: ['Wick'], face: null });
    expect(visits(WICK)).toEqual({ owners: [], face: null });
    expect(h.op(BRYN, 'homeLook', ['wick'])).toEqual({ err: null });
    const face = visits(BRYN)!.face!;
    expect(face.owner).toBe('Wick');
    // (all of it: what they keep, wait for or have earned is nobody else's to read)
    const { at, visits: v } = croft(h, WICK)!;
    expect(face.home).toEqual({ at, visits: v, lv: { storehouse: 1 }, store: {}, ready: {}, wall: [], stall: { id: 'crop_hearthroot', n: 9, price: 4 }, hive: { at: 1, combs: 0 }, coop: { at: 1, eggs: 0 } });
    // nobody looks in on themselves
    expect(h.op(WICK, 'homeLook', ['Wick'])).toMatchObject({ err: 'refused' });
    // whatever they press now touches neither croft, nor their purse
    const gold = as(h, BRYN, (g) => g.p.gold);
    const own = [...HOME_OPS.filter((k) => k !== 'homeLook'), 'setOnShelf', 'takeFromShelf', 'storeMat', 'swapWall'];
    expect(own.length).toBeGreaterThan(20);
    for (const op of own) expect(h.op(BRYN, op, argsFor(op)), op).toMatchObject({ err: 'range' });
    expect(JSON.stringify(croft(h, WICK))).toBe(was);
    expect([croft(h, BRYN), as(h, BRYN, (g) => g.p.gold)]).toEqual([undefined, gold]);
    // back to one's own; a step away ends it too, and away from the plot nothing is told
    expect(h.op(BRYN, 'homeLook', [])).toEqual({ err: null });
    expect(visits(BRYN)!.face).toBeNull();
    h.op(BRYN, 'homeLook', ['Wick']);
    put(h, BRYN, h.game.world.croft!.gx, h.game.world.croft!.gy + 30);
    expect(visits(BRYN)).toBeNull();
    atHome(h, BRYN);
    expect(visits(BRYN)!.face).toBeNull();
    h.op(BRYN, 'homeLook', ['Wick']);
    await h.leave(WICK);
    expect(visits(BRYN)).toEqual({ owners: [], face: null });
    expect(h.op(BRYN, 'homeClaim', [])).toEqual({ err: null });
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);
});

describe('the documents', () => {
  const base = (): PlayerDoc => ({ v: 2, id: WICK, n: 0, seq: 0, saveVersion: 0, character: {}, world: {} }) as unknown as PlayerDoc;
  it('one with no croft opens with none; a good one comes back as it is; a damaged one is repaired, or left out and named', () => {
    const src = v1();
    const at = { time: 5000, agents: [] };
    const p = { ...base(), saveVersion: src.state.saveVersion ?? src.players[WICK].saveVersion, character: src.players[WICK].character } as PlayerDoc;
    const run = (homestead?: unknown) => openPlayer({ ...p, world: homestead === undefined ? {} : { homestead } } as unknown as PlayerDoc, at);
    expect('homestead' in run().world).toBe(false);
    const good = { at: 4000, lv: { storehouse: 2 }, store: { hide: 7 }, ready: {}, visits: 3, stall: { id: 'crop_hearthroot', n: 9, price: 4 }, left: 4500 };
    const back = run(good);
    expect(JSON.parse(JSON.stringify(back.world.homestead))).toEqual(good);
    expect(back.lost).toEqual([]);
    const bent = run({ ...good, store: { hide: -4, nonsense: 5 }, left: 'x', visits: 'many' }).world.homestead!;
    expect([bent.lv, bent.store, bent.left, bent.visits]).toEqual([{ storehouse: 2 }, {}, undefined, 0]);
    for (const j of [null, 5, 'x', [1]]) {
      const r = run(j);
      expect(r.world.homestead, JSON.stringify(j)).toBeUndefined();
      expect(r.lost, JSON.stringify(j)).toEqual(['homestead']);
      expect(r.character.name).toBe('Wick');
    }
  });
});
