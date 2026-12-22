// S3.5b (docs/design/server-s3.md "Build plan S3.5b" §1, §4): the documents of v0.211.0 (the S2 fixture's realm as that build
// wrote it: opened, both joined, closed, with the switch closed) read by this build with the plot open; a player saved where
// the fence or a slot now stands; a croft claimed and then read by a build with the switch closed again.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STRUCT } from '../src/data/homestead';
import { REALM_OPEN } from '../src/data/realmclosed';
import { atOwnCroft } from '../src/game/croftvisit';
import type { Game } from '../src/game/game';
import type { HomesteadSave } from '../src/game/homestead';
import { addMat } from '../src/game/inventory';
import { OPS, type OpDef } from '../src/game/ops';
import { croftSolid, realmCroft } from '../src/game/realm/croftsite';
import { realm2Plan } from '../src/game/realm/plan';
import type { CroftSite } from '../src/game/world';
import type { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { BRYN, WICK, as, doc, layOut, open, put, v1, wealth, type Opened } from './s36-kit';

const dirs: string[] = [];
const dir = () => {
  const d = mkdtempSync(join(tmpdir(), 'hm-s35bo-'));
  dirs.push(d);
  return d;
};
// (v0.211.0 had the plot closed: each test opens it when it is due)
beforeEach(() => void (REALM_OPEN.croft = false));
afterEach(() => {
  REALM_OPEN.croft = false;
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PIDS = [WICK, BRYN];
type Docs = { state: any; players: Record<string, any> };
async function read(d: string): Promise<Docs> {
  const st = await openStorage({ dataDir: d, saveVersionsKeep: 2 });
  const one = async (name: string) => (await st.readDoc<any>(doc(name)))!.doc;
  const out: Docs = { state: await one('state'), players: {} };
  for (const p of PIDS) out.players[p] = await one(`players/${p}`);
  await st.close();
  return out;
}

/** The host on `d` with both in; `fn` runs, then it closes. The documents as they are then. */
async function session(d: string, fn: (o: Opened) => void | Promise<void> = () => {}): Promise<Docs> {
  const o = await open(d);
  await o.host.join(WICK, 'Wick');
  await o.host.join(BRYN, 'Bryn');
  await fn(o);
  expect(o.errors).toEqual([]);
  await o.close();
  return read(d);
}

/** The documents v0.211.0 would have left: its shape is this build's with the switch closed. */
async function old(d: string, fn?: (o: Opened) => void): Promise<Docs> {
  expect(REALM_OPEN.croft).toBe(false);
  await layOut(d, v1());
  return session(d, fn);
}

/** Where the plot is once open (asked without leaving the switch on). */
function plot(): CroftSite {
  REALM_OPEN.croft = true;
  const c = realmCroft(realm2Plan(1122))!;
  REALM_OPEN.croft = false;
  return c;
}

/** The paths at which two documents differ (a key on one side only counts). */
function differs(a: unknown, b: unknown, at = ''): string[] {
  if (a === b) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return [at];
  const out: string[] = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const path = at ? `${at}.${k}` : k;
    if (k in a && k in b) out.push(...differs((a as any)[k], (b as any)[k], path));
    else out.push(path);
  }
  return out;
}
/** What may differ from one session to the next: the save's number, when it was written, the realm's time and time played. */
const PASSING = /(^|\.)(seq|savedAt|time|playSeconds)$/;

const total = (t: Docs) => wealth({ state: t.state.world, people: Object.values(t.players) as never });

describe('S3.5b: the documents of v0.211.0, the plot open', () => {
  it("every key of both player documents and of the realm's is as it was, but for seq, times and play time", async () => {
    const d = dir();
    const was = await old(d);
    REALM_OPEN.croft = true;
    const now = await session(d, (o) => expect(o.host.game.world.croft).toBeTruthy());
    expect(differs(was.state, now.state).filter((p) => !PASSING.test(p))).toEqual([]);
    for (const p of PIDS) {
      expect(differs(was.players[p], now.players[p]).filter((k) => !PASSING.test(k)), p).toEqual([]);
      expect('homestead' in now.players[p].world, p).toBe(false);
    }
  }, 60_000);

  it('`wealth` equal', async () => {
    const d = dir();
    const was = await old(d);
    REALM_OPEN.croft = true;
    const now = await session(d, (o) => {
      for (let i = 0; i < 100; i++) o.host.tick();
    });
    expect(total(now)).toBe(total(was));
  }, 60_000);

  it('a player saved on a tile now fence or slot is on walkable ground after the join', async () => {
    const c = plot();
    const tiles: { x: number; y: number; fence: boolean }[] = [];
    for (let y = c.by; y < c.by + c.h; y++)
      for (let x = c.bx; x < c.bx + c.w; x++)
        if (croftSolid(c, x, y)) tiles.push({ x, y, fence: x === c.bx || y === c.by || x === c.bx + c.w - 1 || y === c.by + c.h - 1 });
    const d = dir();
    let fence!: (typeof tiles)[number];
    let slot!: (typeof tiles)[number];
    const was = await old(d, (o) => {
      // (one of each that could be stood on before: no tree or rock of the old map there)
      const free = tiles.filter((t) => o.host.world.walkable(t.x, t.y));
      fence = free.find((t) => t.fence)!;
      slot = free.find((t) => !t.fence)!;
      expect([!!fence, !!slot]).toEqual([true, true]);
      put(o.host, WICK, fence.x, fence.y);
      put(o.host, BRYN, slot.x, slot.y);
    });
    const at = (t: Docs, p: string) => [Math.floor(t.players[p].character.x), Math.floor(t.players[p].character.y)];
    expect([at(was, WICK), at(was, BRYN)]).toEqual([
      [fence.x, fence.y],
      [slot.x, slot.y],
    ]);
    REALM_OPEN.croft = true;
    await session(d, (o) => {
      const w = o.host.world;
      expect([w.walkable(fence.x, fence.y), w.walkable(slot.x, slot.y)]).toEqual([false, false]);
      for (const p of PIDS) as(o.host, p, (g) => expect(w.walkable(Math.floor(g.p.x), Math.floor(g.p.y)), p).toBe(true));
    });
  }, 60_000);
});

/** Every op of the croft, with arguments of a shape the server takes. */
const CROFT_OPS = Object.entries(OPS as unknown as Record<string, OpDef>).filter(([k, def]) => def.near === atOwnCroft || k === 'homeLook');
const argsFor = (def: OpDef) =>
  def.args.map((a) => {
    if (a.startsWith('enum:')) return a.slice(5).split('|')[0];
    if (a === 'idx') return 0;
    if (a === 'all' || a === 'price') return 1;
    if (a === 'mat') return 'log_pine';
    return 'Wick';
  });
const croft = (h: RealmHost, pid: string) => as(h, pid, (g) => g.actor.mine.homestead);
/** A croft but for when its document was written. */
const whole = (h: HomesteadSave) => ({ ...h, left: undefined });

describe('S3.5b: closed again after a claim (a build with the switch closed)', () => {
  it('the croft stays in the document whole, ops answer range', async () => {
    const d = dir();
    await old(d);
    REALM_OPEN.croft = true;
    const claimed = await session(d, ({ host }) => {
      const c = host.game.world.croft!;
      put(host, WICK, c.gx, c.by + 4);
      as(host, WICK, (g: Game) => {
        g.p.gold = 60_000;
        g.p.inv = g.p.inv.map(() => null);
        for (const m of STRUCT.storehouse.levels[0].mats) addMat(g.p.inv, m.id, m.qty);
        addMat(g.p.inv, 'log_pine', 60);
      });
      for (const [op, args] of [['homeClaim', []], ['homeBuild', ['storehouse']], ['homeStoreAll', []]] as [string, unknown[]][])
        expect(host.op(WICK, op, args), op).toEqual({ err: null });
      Object.assign(croft(host, WICK)!, { ready: { hide: 3 }, stall: { id: 'crop_hearthroot', n: 9, price: 4 }, hive: { at: 1, combs: 2 } });
    });
    const kept = claimed.players[WICK].world.homestead as HomesteadSave;
    expect(kept).toMatchObject({ lv: { storehouse: 1 }, ready: { hide: 3 }, stall: { n: 9 }, hive: { combs: 2 } });
    expect(Object.keys(kept.store).length).toBeGreaterThan(0);

    REALM_OPEN.croft = false;
    const shut = await session(d, ({ host }) => {
      expect(host.game.world.croft).toBeNull();
      // (in the yard as it was, with what the ops would need)
      const c = plot();
      put(host, WICK, c.gx, c.by + 4);
      const bags = () => as(host, WICK, (g) => JSON.stringify([g.p.gold, g.p.inv]));
      const [had, mine] = [bags(), JSON.stringify(croft(host, WICK))];
      expect(CROFT_OPS.length).toBeGreaterThan(20);
      for (const [op, def] of CROFT_OPS) expect(host.op(WICK, op, argsFor(def)), op).toMatchObject({ err: 'range' });
      for (let i = 0; i < 100; i++) host.tick();
      expect([bags(), JSON.stringify(croft(host, WICK))]).toEqual([had, mine]);
    });
    expect(whole(shut.players[WICK].world.homestead)).toEqual(whole(kept));
    expect('homestead' in shut.players[BRYN].world).toBe(false);
    expect(total(shut)).toBe(total(claimed));

    // and the plot open again: theirs as they left it
    REALM_OPEN.croft = true;
    const again = await session(d);
    expect(whole(again.players[WICK].world.homestead)).toEqual(whole(kept));
  }, 60_000);
});
