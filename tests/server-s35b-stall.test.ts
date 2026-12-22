// S3.5b W2.2 (docs/design/server-s3.md "Build plan S3.5b" §2): the gate stall on a peopled realm. Live, it sells to
// adventurers in reach of the gate; away, it is counted once as its owner joins; the coin is the buyers' own.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST_LINES, STALL_MAX, STALL_REACH_REALM } from '../src/data/homestead';
import { MAT } from '../src/data/items';
import { REALM_OPEN } from '../src/data/realmclosed';
import { charOf, type Actor } from '../src/game/actor';
import { GOALS } from '../src/game/goals';
import { addMat } from '../src/game/inventory';
import { Sim } from '../src/game/sim';
import type { AgentState } from '../src/game/state';
import type { RealmHost } from '../server/realm';
import { BRYN, WICK, as, open, put, type Opened } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-stall-'))), dirs[dirs.length - 1]);
afterEach(() => {
  vi.restoreAllMocks();
  REALM_OPEN.croft = false;
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});

const LIMIT = 60_000;
const ROOT = 'crop_hearthroot';
const EGG = 'croft_egg';
const AWAY = 6 * 3600;

const ticks = (h: RealmHost, n: number) => {
  for (let i = 0; i < n; i++) h.tick();
};
const seat = (h: RealmHost, pid: string) => (h as unknown as { seats: { in: Map<string, { actor: Actor }> } }).seats.in.get(pid)!.actor;
const croft = (h: RealmHost, pid: string) => seat(h, pid).mine.homestead!;
const purse = (h: RealmHost, pid: string) => charOf(h.game, seat(h, pid)).gold;
const folk = (h: RealmHost) => h.game.s.agents;
const theirGold = (h: RealmHost) => folk(h).reduce((t, a) => t + a.gold, 0);
const theirs = (h: RealmHost, mat: string) => folk(h).reduce((t, a) => t + (a.bag[mat] ?? 0), 0);
/** No error of the host's, none of an adventurer's. */
const sound = (o: Opened) => {
  expect(o.errors).toEqual([]);
  expect(o.host.status().folk.errors).toBe(0);
};

/** A player claims their croft and lays a full stall of `good` at `price`, all by ops. */
async function stall(h: RealmHost, pid: string, name: string, good: string, price: number) {
  await h.join(pid, name);
  const c = h.game.world.croft!;
  put(h, pid, c.gx, c.by + 4);
  as(h, pid, (g) => {
    g.p.gold = 60_000;
    g.p.goalsDone = GOALS.map((x) => x.id); // (no goal's reward: the only coin that reaches them is the stall's)
    g.p.inv = g.p.inv.map(() => null);
    addMat(g.p.inv, good, STALL_MAX);
  });
  for (const [op, args] of [['homeClaim', []], ['homeStock', [good]], ['homePrice', [price]]] as [string, unknown[]][])
    expect(h.op(pid, op, args), op).toEqual({ err: null });
  expect(croft(h, pid).stall).toEqual({ id: good, n: STALL_MAX, price });
}

/**
 * For the crofts' part of each tick only: every adventurer `at` answers for stands that many tiles north of the gate,
 * online and at ease, and is put back after it, so their own lives go on as they were. `look` goes round the part.
 */
function atTheGate(h: RealmHost, at: (a: AgentState) => number | null, look: (run: () => void) => void = (run) => run()) {
  const proto = Sim.prototype as unknown as { realmCrofts(): void };
  const real = proto.realmCrofts;
  vi.spyOn(proto, 'realmCrofts').mockImplementation(function (this: unknown) {
    const c = h.game.world.croft!;
    const was = folk(h).map((a) => [a, { x: a.x, y: a.y, online: a.online, task: a.task }] as const);
    for (const a of folk(h)) {
      const d = at(a);
      if (d === null) continue;
      Object.assign(a, { x: c.gx + 0.5, y: c.gy + 1 - d, online: true, task: { kind: 'idle', until: 0 } });
    }
    try {
      look(() => real.call(this));
    } finally {
      for (const [a, w] of was) Object.assign(a, w);
    }
  });
}

/** The lines the player `pid` hears in the next ten seconds (under the stall's first live look, STALL_GAP). */
function heard(h: RealmHost, pid: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 10 * h.hz; i++) {
    h.tick();
    for (const e of h.takeEvents(pid) as unknown[][]) if (e[0] === 'c') out.push(String(e[2]));
  }
  return out;
}

/** Wick leaves a full stall, six hours of realm time pass (over a restart, if asked), and comes back. */
async function sixHours(restart: boolean) {
  REALM_OPEN.croft = true;
  const d = dir();
  let o = await open(d, { folk: 40 });
  await stall(o.host, WICK, 'Wick', ROOT, 5);
  const gold = purse(o.host, WICK);
  await o.host.leave(WICK);
  if (restart) {
    sound(o);
    await o.close();
    o = await open(d, { folk: 40 });
  }
  const h = o.host;
  h.game.s.time += AWAY;
  // (whoever looks has the coin, and thinks a root worth just what is asked)
  for (const a of folk(h)) ((a.gold = 10_000), (a.beliefs[ROOT] = 5));
  const before = { gold: theirGold(h), roots: theirs(h, ROOT) };

  await h.join(WICK);
  const c = croft(h, WICK);
  const sold = { ...c.sold! };
  const swapped = c.swapped?.n ?? 0; // (a grower may have swapped seed for some: goods, no coin)
  expect(sold.n).toBeGreaterThan(0);
  expect(sold.gold).toBe(sold.n * 5);
  expect((c.stall?.n ?? 0) + sold.n + swapped).toBe(STALL_MAX);
  expect(purse(h, WICK) - gold).toBe(sold.gold);
  expect(before.gold - theirGold(h)).toBeCloseTo(sold.gold, 6);
  expect(theirs(h, ROOT) - before.roots).toBe(sold.n + swapped);

  const told = POST_LINES.away[0].replace('{crop}', MAT[ROOT].name).replace('{n}', String(sold.n)).replace('{gold}', String(sold.gold));
  expect(heard(h, WICK).filter((t) => t === told)).toHaveLength(1);
  expect(c.sold).toEqual(sold);

  // out and in again at once: nothing more is sold, and nothing is told again
  const after = { gold: purse(h, WICK), folk: theirGold(h), left: c.stall?.n ?? 0 };
  await h.leave(WICK);
  await h.join(WICK);
  expect([purse(h, WICK), croft(h, WICK).stall?.n ?? 0, croft(h, WICK).sold]).toEqual([after.gold, after.left, sold]);
  expect(theirGold(h)).toBeCloseTo(after.folk, 6);
  expect(heard(h, WICK).filter((t) => t === told)).toEqual([]);
  sound(o);
  await o.close();
}

describe('the gate stall on a peopled realm (the switch flipped)', () => {
  it('a stocked stall sells to an adventurer in reach, none beyond it', async () => {
    REALM_OPEN.croft = true;
    const o = await open(dir(), { folk: 40 });
    const h = o.host;
    await stall(h, WICK, 'Wick', ROOT, 5);
    for (const a of folk(h)) a.gold = 10_000;
    const gold = purse(h, WICK);
    let buyer: AgentState | null = null;
    const paid = new Map<AgentState, number>();
    atTheGate(
      h,
      (a) => ((a.beliefs[ROOT] = 50), a === buyer ? STALL_REACH_REALM - 0.5 : STALL_REACH_REALM + 0.5),
      (run) => {
        const was = folk(h).map((a) => [a, a.gold] as const);
        run();
        for (const [a, g] of was) if (a.gold !== g) paid.set(a, (paid.get(a) ?? 0) + g - a.gold);
      },
    );

    // everyone wants it and can pay, all of them half a tile too far
    ticks(h, 180 * h.hz);
    expect(croft(h, WICK).stall).toEqual({ id: ROOT, n: STALL_MAX, price: 5 });
    expect(croft(h, WICK).sold).toBeUndefined();
    expect([paid.size, purse(h, WICK)]).toEqual([0, gold]);

    // one of them half a tile inside
    buyer = folk(h)[0];
    ticks(h, 180 * h.hz);
    const sold = croft(h, WICK).sold!;
    expect(sold.n).toBeGreaterThan(0);
    expect([...paid.keys()].map((a) => a.id)).toEqual([buyer.id]);
    expect(paid.get(buyer)).toBeCloseTo(sold.gold, 6);
    expect(purse(h, WICK) - gold).toBe(sold.gold);
    expect((croft(h, WICK).stall?.n ?? 0) + sold.n).toBe(STALL_MAX);
    sound(o);
    await o.close();
  }, LIMIT);

  it('two owners: each is paid for their own goods, coin drift 0 over 20 min', async () => {
    REALM_OPEN.croft = true;
    // (5 Hz: the same twenty minutes of realm time in a quarter of the ticks)
    const o = await open(dir(), { folk: 40, hz: 5 });
    const h = o.host;
    const owners = [
      { pid: WICK, name: 'Wick', good: ROOT, price: 5, start: 0, gain: 0, carried: 0 },
      { pid: BRYN, name: 'Bryn', good: EGG, price: 7, start: 0, gain: 0, carried: 0 },
    ];
    for (const w of owners) await stall(h, w.pid, w.name, w.good, w.price);
    for (const w of owners) w.start = purse(h, w.pid);
    for (const a of folk(h)) a.gold = 10_000;
    const near = new Set(folk(h).slice(0, 6));
    let drift = 0;
    const coin = () => theirGold(h) + owners.reduce((t, w) => t + purse(h, w.pid), 0);
    atTheGate(
      h,
      (a) => {
        for (const w of owners) a.beliefs[w.good] = w.price * 3;
        return near.has(a) ? 20 : null;
      },
      (run) => {
        const was = { coin: coin(), purses: owners.map((w) => purse(h, w.pid)), goods: owners.map((w) => theirs(h, w.good)) };
        run();
        drift += Math.abs(coin() - was.coin);
        owners.forEach((w, i) => {
          w.gain += purse(h, w.pid) - was.purses[i];
          w.carried += theirs(h, w.good) - was.goods[i];
        });
      },
    );

    ticks(h, 20 * 60 * h.hz);
    expect(drift).toBeCloseTo(0, 6);
    for (const w of owners) {
      const c = croft(h, w.pid);
      expect(c.sold!.n, w.name).toBeGreaterThan(0);
      expect(c.sold!.gold, w.name).toBe(c.sold!.n * w.price);
      expect((c.stall?.n ?? 0) + c.sold!.n, w.name).toBe(STALL_MAX);
      expect([w.gain, purse(h, w.pid) - w.start, w.carried], w.name).toEqual([c.sold!.gold, c.sold!.gold, c.sold!.n]);
    }
    sound(o);
    await o.close();
  }, LIMIT);

  it('leave 6 h of realm time, come back: sold once, told once, the purses paid it', async () => {
    await sixHours(false);
  }, LIMIT);

  it('a restart between leave and join: the same', async () => {
    await sixHours(true);
  }, LIMIT);
});
