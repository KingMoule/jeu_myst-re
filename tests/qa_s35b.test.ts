// QA of S3.5b (a croft for each player on the realm; docs/design/server-s3.md "Build plan S3.5b"): value over the stalls, the
// time away, a kill -9 and clocks that jump; what one player's op can do to another's croft; what the frames tell of it.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HIVE_CAP, STALL_COARSE_EVERY, STRUCTS } from '../src/data/homestead';
import type { Actor } from '../src/game/actor';
import { xpForLevel } from '../src/data/skills';
import { GOALS } from '../src/game/goals';
import { addMat } from '../src/game/inventory';
import { OPS, type OpDef } from '../src/game/ops';
import { Sim } from '../src/game/sim';
import type { RealmHost } from '../server/realm';
import { CLOCK, as, open, put, viewer, type Opened } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-qa35-'))), dirs[dirs.length - 1]);
afterEach(() => {
  vi.restoreAllMocks();
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const LIMIT = 120_000;
const pid = (i: number) => 'p_' + 'abcdefghijklmnop'[i].repeat(10);
const nm = (i: number) => 'Owner' + 'abcdefghijklmnop'[i];
const actor = (h: RealmHost, p: string) => (h as unknown as { seats: { in: Map<string, { actor: Actor }> } }).seats.in.get(p)!.actor;
const croft = (h: RealmHost, p: string) => actor(h, p).mine.homestead!;
const json = (v: unknown) => JSON.stringify(v);
const purse = (h: RealmHost, p: string) => as(h, p, (g) => g.p.gold);
const atGate = (h: RealmHost, p: string) => put(h, p, h.game.world.croft!.gx, h.game.world.croft!.by + 4);
const ok = (h: RealmHost, p: string, op: string, ...args: unknown[]) => expect(h.op(p, op, args), op).toEqual({ err: null });

/** Joins, claims, and lays `n` of `good` on the stall at `price`; no goal left to pay them. */
async function owner(h: RealmHost, i: number, good: string, n: number, price: number) {
  const p = pid(i);
  await h.join(p, nm(i));
  atGate(h, p);
  as(h, p, (g) => {
    g.p.gold = 1000;
    g.p.goalsDone = GOALS.map((x) => x.id);
    g.p.inv = g.p.inv.map(() => null);
    addMat(g.p.inv, good, n);
  });
  ok(h, p, 'homeClaim');
  ok(h, p, 'homeStock', good);
  ok(h, p, 'homePrice', price);
  return p;
}
/** Coin and `goods` of the adventurers and of the crofts' owners who are in, stalls included. */
function all(h: RealmHost, ps: string[], goods: string[]) {
  let gold = 0;
  const mats: Record<string, number> = Object.fromEntries(goods.map((id) => [id, 0]));
  for (const a of h.game.s.agents) {
    gold += a.gold;
    for (const id of goods) mats[id] += a.bag[id] ?? 0;
  }
  for (const p of ps) {
    gold += purse(h, p);
    const c = croft(h, p);
    if (c.stall && c.stall.id in mats) mats[c.stall.id] += c.stall.n;
    for (const id of goods) mats[id] += c.store[id] ?? 0;
  }
  return { gold: Math.round(gold * 100) / 100, mats };
}
/** Every run of the crofts' part of a tick, with rich adventurers at the gate, moves coin and goods and makes none. */
function watched(h: RealmHost, ps: () => string[], goods: string[]) {
  const proto = Sim.prototype as unknown as { realmCrofts(): void };
  const real = proto.realmCrofts;
  const c = h.game.world.croft!;
  const seen = { runs: 0, off: [] as string[] };
  vi.spyOn(proto, 'realmCrofts').mockImplementation(function (this: unknown) {
    const near = h.game.s.agents.slice(0, 8);
    const was = near.map((a) => ({ x: a.x, y: a.y, online: a.online, task: a.task }));
    for (const a of near) {
      a.gold = Math.max(a.gold, 900);
      for (const id of goods) a.beliefs[id] = 60;
      Object.assign(a, { x: c.gx + 0.5, y: c.gy + 8, online: true, task: { kind: 'idle', until: 0 } });
    }
    const a = json(all(h, ps(), goods));
    try {
      real.call(this);
    } finally {
      near.forEach((x, i) => Object.assign(x, was[i]));
    }
    const b = json(all(h, ps(), goods));
    seen.runs++;
    if (a !== b) seen.off.push(`${a} -> ${b}`);
  });
  return seen;
}
const GOODS = ['honeycomb', 'crop_moonbarley', 'crop_hearthroot', 'croft_egg'];
const sound = (o: Opened) => {
  expect(o.errors).toEqual([]);
  expect(o.host.status().folk.errors).toBe(0);
};

describe('value', () => {
  it('sixteen stalls sell live for ten minutes: coin and goods only move, each owner has exactly what their own stall sold', async () => {
    const o = await open(dir(), { folk: 40 });
    const h = o.host;
    const ps: string[] = [];
    for (let i = 0; i < 16; i++) ps.push(await owner(h, i, GOODS[i % 4], 20, 5 + i));
    const seen = watched(h, () => ps, GOODS);
    for (let i = 0; i < 600 * h.hz; i++) h.tick();
    expect(seen.runs).toBeGreaterThan(100);
    expect(seen.off).toEqual([]);
    let sold = 0;
    for (const [i, p] of ps.entries()) {
      const c = croft(h, p);
      expect((c.sold?.n ?? 0) + (c.stall?.n ?? 0) + (c.swapped?.n ?? 0), nm(i)).toBe(20);
      expect(c.sold?.gold ?? 0).toBe((c.sold?.n ?? 0) * (5 + i));
      sold += c.sold?.n ?? 0;
    }
    expect(sold).toBeGreaterThan(40);
    sound(o);
    vi.restoreAllMocks();
    await o.close();
  }, LIMIT);

  it('fifty goings and comings ten seconds apart sell no more than the time that passed', async () => {
    const o = await open(dir(), { folk: 40 });
    const h = o.host;
    const p = await owner(h, 0, 'honeycomb', 60, 2);
    for (const a of h.game.s.agents) ((a.gold = 5000), (a.beliefs.honeycomb = 50));
    let sales = 0;
    for (let i = 0; i < 50; i++) {
      await h.leave(p);
      h.game.s.time += 10;
      const before = h.game.s.agents.map((a) => a.gold);
      await h.join(p);
      sales += h.game.s.agents.filter((a, k) => a.gold !== before[k]).length;
    }
    expect(sales).toBeLessThanOrEqual(Math.ceil(500 / STALL_COARSE_EVERY));
    sound(o);
    await o.close();
  }, LIMIT);

  it('an absence of ten days counts as one; a document from the future counts as nothing', async () => {
    for (const [gone, most] of [[10 * 86_400, 86_400 / STALL_COARSE_EVERY], [-5000, 0]]) {
      const o = await open(dir(), { folk: 40 });
      const h = o.host;
      const p = await owner(h, 0, 'honeycomb', 60, 50);
      await h.leave(p);
      h.game.s.time += gone;
      let took = 0;
      for (const a of h.game.s.agents) ((a.gold = 60), (a.beliefs.honeycomb = 50));
      const before = json(h.game.s.agents.map((a) => a.gold));
      const gold = h.game.s.agents.reduce((n, a) => n + a.gold, 0);
      await h.join(p);
      took = h.game.s.agents.filter((a) => a.gold < 60).length;
      expect(took).toBeLessThanOrEqual(most);
      if (!most) expect(json(h.game.s.agents.map((a) => a.gold))).toBe(before);
      const c = croft(h, p);
      expect(purse(h, p) - (1000 - 0)).toBeLessThanOrEqual((c.sold?.gold ?? 0)); // (the claim may have cost something)
      expect(gold - h.game.s.agents.reduce((n, a) => n + a.gold, 0)).toBe(c.sold?.gold ?? 0);
      expect((c.stall?.n ?? 0) + (c.sold?.n ?? 0) + (c.swapped?.n ?? 0)).toBe(60);
      sound(o);
      await o.close();
    }
  }, LIMIT);

  it('kill -9: the folder of the last save, opened, has the croft, the coin and the goods of that save, once', async () => {
    const d = dir();
    const o = await open(d, { folk: 40 });
    const h = o.host;
    const ps = [await owner(h, 0, 'honeycomb', 60, 5), await owner(h, 1, 'croft_egg', 60, 4)];
    watched(h, () => ps, GOODS);
    for (let i = 0; i < 90 * h.hz; i++) h.tick();
    await h.save('qa');
    const kept = json({ all: all(h, ps, GOODS), crofts: ps.map((p) => croft(h, p)), gold: ps.map((p) => purse(h, p)) });
    const copy = dir();
    cpSync(d, copy, { recursive: true, filter: (f) => !f.endsWith('server.lock') });
    for (let i = 0; i < 90 * h.hz; i++) h.tick(); // (sales the save never saw)
    vi.restoreAllMocks();
    sound(o);
    await o.close();
    for (let k = 0; k < 2; k++) {
      const o2 = await open(copy, { folk: 40 });
      for (const p of ps) await o2.host.join(p);
      expect(json({ all: all(o2.host, ps, GOODS), crofts: ps.map((p) => croft(o2.host, p)), gold: ps.map((p) => purse(o2.host, p)) })).toBe(kept);
      sound(o2);
      await o2.close();
    }
  }, LIMIT);

  it('the rack, the hive and the coop when the wall clock jumps: no more than they hold, nothing lost by going back', async () => {
    const o = await open(dir());
    const h = o.host;
    const p = pid(0);
    await h.join(p, nm(0));
    atGate(h, p);
    as(h, p, (g) => {
      g.p.gold = 90_000;
        for (const s of ['cultivation', 'cooking', 'combat'] as const) g.p.xp[s] = xpForLevel(30);
      g.p.goalsDone = GOALS.map((x) => x.id);
      g.p.inv = g.p.inv.map(() => null);
      for (const [id, n] of [['plank_pine', 40], ['bar_copper', 9], ['hide', 9], ['fish_minnow', 20], ['herb_dawnpetal', 6], ['crop_hearthroot', 8]] as const) expect(addMat(g.p.inv, id, n)).toBe(0);
    });
    for (const [op, ...a] of [['homeClaim'], ['homeBuild', 'smokehouse'], ['homeHive'], ['homeCoop'], ['homeHang', 'fish_minnow']] as [string, ...unknown[]][]) ok(h, p, op, ...a);
    const portions = () => (croft(h, p).rack?.n ?? 0) + Object.values(croft(h, p).ready).reduce((a, b) => a + b, 0) + as(h, p, (g) => g.p.inv.reduce((n, e) => n + (e && e.kind !== 'item' && /minnow/.test(e.id) ? e.qty : 0), 0));
    const ten = 10 * 365 * 86_400_000;
    for (const at of [-ten, 0, ten, -ten, 0]) {
      h.game.wallClock = () => CLOCK + at;
      for (let i = 0; i < 2 * h.hz; i++) h.tick();
      for (const op of ['homeTakeDown', 'homeHoney', 'homeEggs']) h.op(p, op, []);
      expect(portions()).toBe(20);
      expect(json(croft(h, p))).not.toMatch(/null,?"(at|n|combs|eggs)|NaN|:-\d/);
    }
    const got = (id: string) => as(h, p, (g) => g.p.inv.reduce((n, e) => n + (e && e.kind !== 'item' && e.id === id ? e.qty : 0), 0));
    expect(got('honeycomb')).toBeLessThanOrEqual(3 * HIVE_CAP); // (three jumps ahead)
    expect(got('honeycomb')).toBeGreaterThan(0);
    sound(o);
    await o.close();
  }, LIMIT);
});

describe("another's croft", () => {
  /** Two crofts with something in every part, the owners side by side. */
  async function two() {
    const o = await open(dir());
    const h = o.host;
    const ps = [pid(0), pid(1)];
    for (const [i, p] of ps.entries()) {
      await h.join(p, nm(i));
      atGate(h, p);
      as(h, p, (g) => {
        g.p.gold = 90_000;
        for (const s of ['cultivation', 'cooking', 'combat'] as const) g.p.xp[s] = xpForLevel(30);
        g.p.inv = g.p.inv.map(() => null);
        for (const [id, n] of [['plank_pine', 60], ['bar_copper', 20], ['hide', 20], ['fish_minnow', 13], ['herb_dawnpetal', 6], ['crop_hearthroot', 28], ['log_oak', 40]] as const) expect(addMat(g.p.inv, id, n)).toBe(0);
      });
      for (const [op, ...a] of [['homeClaim'], ...STRUCTS.map((s) => ['homeBuild', s.id]), ['homeHive'], ['homeCoop'], ['homeHang', 'fish_minnow'], ['homeStock', 'crop_hearthroot'], ['homeStoreAll']] as [string, ...unknown[]][]) ok(h, p, op, ...a);
    }
    return { o, h, a: ps[0], b: ps[1] };
  }

  it('no op, with any argument, changes it, whoever is looked at; nor one’s own while looking', async () => {
    const { o, h, a, b } = await two();
    const ops = Object.keys(OPS).filter((k) => /^home[A-Z]|^(storeMat|swapWall|setOnShelf|takeFromShelf)$/.test(k) && k !== 'homeLook');
    expect(ops.length).toBeGreaterThan(25);
    const hostile = ['log_oak', nm(1), pid(1), '__proto__', 'constructor', '', 0, -1, 1, 1e9, NaN, null, undefined, {}, [], ...STRUCTS.map((s) => s.id)];
    const theirs = json(croft(h, b));
    const gold = purse(h, b);
    for (const look of [true, false]) {
      ok(h, a, 'homeLook', ...(look ? [nm(1)] : []));
      const own = json(croft(h, a));
      for (const op of ops)
        for (const x of hostile) {
          const n = (OPS as unknown as Record<string, OpDef>)[op].args.length;
          const r = h.op(a, op, n === 2 ? [x, 1] : n ? [x] : []);
          if (look) expect(r.err, op).toBeTruthy();
          if (h.op(a, op, [x, x, x, x]).err === null && look) expect.fail(op);
        }
      if (look) expect(json(croft(h, a))).toBe(own);
      expect(json(croft(h, b))).toBe(theirs);
      expect(purse(h, b)).toBe(gold);
    }
    expect(({} as Record<string, unknown>).lv).toBeUndefined();
    sound(o);
    await o.close();
  }, LIMIT);

  it('a name that is nobody’s, one’s own or a trick is refused; the look ends when its owner leaves, and one’s own croft answers again', async () => {
    const { o, h, a, b } = await two();
    for (const n of ['', nm(0), 'Nobody', '__proto__', 'constructor', nm(1) + ' ', 'x'.repeat(5000), 7, {}, [], true]) expect(h.op(a, 'homeLook', [n]).err, String(n).slice(0, 20)).toBeTruthy();
    ok(h, a, 'homeLook', nm(1).toUpperCase());
    expect(h.op(a, 'homeStoreAll', []).err).toBe('range');
    const kept = json(croft(h, a));
    await h.leave(b);
    for (let i = 0; i < 4; i++) h.tick();
    expect(json(croft(h, a))).toBe(kept);
    ok(h, a, 'homeTake', 'log_oak', 1);
    expect(croft(h, a).store.log_oak).toBe(39);
    expect(h.op(a, 'homeLook', [nm(1)]).err).toBeTruthy();
    sound(o);
    await o.close();
  }, LIMIT);

  it('the frames of one who looks never hold what is kept in it, also while its owner builds and stores', async () => {
    const { o, h, a, b } = await two();
    croft(h, b).store.log_oak = 7391;
    croft(h, b).ready.food_minnow = 7393;
    croft(h, b).sold = { n: 7394, gold: 7395 };
    croft(h, b).hive = { at: CLOCK, combs: 11 };
    croft(h, b).visits = 3;
    const v = viewer(h, a);
    const out = [json(v.snap())];
    ok(h, a, 'homeLook', nm(1));
    for (let i = 0; i < 60; i++) {
      if (i === 10) ok(h, b, 'homeTake', 'log_oak', 1);
      if (i === 20) ok(h, b, 'homeUnstall');
      out.push(json(v.frame()));
    }
    const text = out.join('\n');
    expect(text).toContain(`"owner":"${nm(1)}"`);
    expect(text.match(/.{0,60}([:,]739[0-5][,}]|"combs":11).{0,20}/g) ?? []).toEqual([]);
    sound(o);
    await o.close();
  }, LIMIT);
});
