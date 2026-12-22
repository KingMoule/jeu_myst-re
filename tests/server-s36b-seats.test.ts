// S3.6b (docs/design/server-s3.md "Build plan S3.6b" §2): the seats of the realm host: who hears what, whose walk is
// planned next, how long a lost connection or an idle player keeps a seat, and what errors in a row cost. On the host, with
// a clock of the test's own (`now`); the sockets are tests/server-s36b-ws.test.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { MAX_TICK_ERRORS, NameError, type RealmHost } from '../server/realm';
import type { PlayerDoc } from '../server/realmdocs';
import { BENCH_MS, BrokenCharacter, GRACE_MS, IDLE_MS, RealmFull, STRIKES, VIEW_CLEAR_MS, heardBy, isOut, newSeat, strike, type OutReason, type Seat } from '../server/seats';
import type { Storage } from '../server/storage';
import type { ChatMsg } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { applyElite } from '../src/game/elites';
import { mailboxOf, tellSeller } from '../src/game/mail';
import { OPS, type OpDef } from '../src/game/ops';
import { BRYN, WICK, as, doc, layOut, open, put, v1, wealth } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-s36bs-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
/** Wick and Bryn in one realm with a clock the test moves. */
async function two(o: Parameters<typeof open>[1] = {}) {
  const dir = join(root, `d${++n}`);
  await layOut(dir, v1());
  const clock = { t: 1_800_000_000_000 };
  const r = await open(dir, { maxPlayers: 2, now: () => clock.t, ...o });
  await r.host.join(WICK);
  await r.host.join(BRYN, 'Bryn');
  return { ...r, dir, clock };
}

const CASS = 'p_cccccccccc';
type Two = Awaited<ReturnType<typeof two>>;
const seats = (h: RealmHost) => (h as unknown as { seats: { in: Map<string, Seat>; parked: Map<string, PlayerDoc> } }).seats;
const seatOf = (h: RealmHost, pid: string) => seats(h).in.get(pid)!;
const playerDoc = (h: RealmHost, pid: string) => (h as unknown as { playerDoc(s: Seat): PlayerDoc }).playerDoc(seatOf(h, pid));
const read = async (st: Storage, name: string) => (await st.readDoc<any>(doc(name)))!.doc;
/** The save that a leave under way has asked for. */
const saved = (h: RealmHost) => {
  const x = h as unknown as { nextSave: Promise<void> | null; saving: Promise<void> | null };
  return x.nextSave ?? x.saving ?? Promise.resolve();
};
const ticks = (h: RealmHost, k: number) => {
  for (let i = 0; i < k; i++) h.tick();
};
/** Who the server put out, and why. */
const outs = (h: RealmHost) => {
  const said: [string, OutReason][] = [];
  h.onOut = (pid, why) => void said.push([pid, why]);
  return said;
};
const boom = (why: string) => (): never => {
  throw new Error(why);
};
/** Their `rt.path` throws in every tick, until `mendPath`. */
const breakPath = (s: Seat) => Object.defineProperty(s.actor.rt, 'path', { get: boom('bad path'), configurable: true });
const mendPath = (s: Seat) => Object.defineProperty(s.actor.rt, 'path', { value: [], writable: true, configurable: true });
/** What the player heard since the last call, and what a new view of theirs would be given: the texts. */
const heard = (h: RealmHost, pid: string) => (h.takeEvents(pid) as unknown[][]).filter((e) => e[0] === 'c').map((e) => e[2] as string);
const tail = (h: RealmHost, pid: string) => h.chatTail(pid).map((l) => l[2]);
/** What both characters and the realm own right now. */
const owned = (h: RealmHost) => wealth({ state: h.realmDoc().world, people: [playerDoc(h, WICK), playerDoc(h, BRYN)] as never });
/** One piece of path work a tick: path work reads a clock that goes one step at each look. */
async function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  let t = 0;
  const spy = vi.spyOn(performance, 'now').mockImplementation(() => ++t);
  try {
    return await fn();
  } finally {
    spy.mockRestore();
  }
}
/** A tick in which Wick stands where they are (a pace of nothing), so their path stays whole. */
const stillTick = (w: Two) => {
  seatOf(w.host, WICK).actor.rt.stats.moveSpeed = -100;
  w.host.tick();
};
const farGoal = (h: RealmHost) => h.big.plan.hub('hollin_cross')!;
const walkFar = (h: RealmHost) => h.walk(WICK, farGoal(h).musterX, farGoal(h).musterY);
const walkNear = (h: RealmHost) => {
  const at = as(h, BRYN, (g) => ({ x: g.p.x, y: g.p.y }));
  return h.walk(BRYN, at.x + 6, at.y + 2);
};

describe('S3.6b: the rules by themselves', () => {
  it('who hears a line, by its kind, by whose deed it is, by whether it is about them', () => {
    const m = (kind: ChatMsg['kind'], own?: true): ChatMsg => ({ t: 0, from: 'x', text: 'y', kind, own });
    for (const k of ['event', 'trade', 'world'] as const) expect([heardBy(m(k), false), heardBy(m(k), true), heardBy(m(k, true), false)]).toEqual(['all', 'all', 'them']);
    for (const k of ['system', 'loot', 'me', 'party', 'guild'] as const) expect([heardBy(m(k), false), heardBy(m(k), true)]).toEqual(['them', 'all']);
    expect([heardBy(m('whisper'), false), heardBy(m('whisper'), true)]).toEqual(['them', 'none']);
  });

  it('errors in a row: ten ticks one after the other put a player out; two in one tick are one; a good tick between starts again', () => {
    const s = newSeat('p_x', 1, 0, []);
    for (let t = 0; t < STRIKES - 1; t++) strike(s, 'tick', t), strike(s, 'tick', t);
    expect([s.strikes.tick, isOut(s)]).toEqual([STRIKES - 1, false]);
    strike(s, 'tick', STRIKES);
    expect([s.strikes.tick, isOut(s)]).toEqual([1, false]);
    for (let t = 1; t < STRIKES; t++) strike(s, 'tick', STRIKES + t);
    expect(isOut(s)).toBe(true);
  });
});

describe('S3.6b: two players on one host', () => {
  it('both are in and each view has its own chat', async () => {
    const w = await two();
    expect([w.host.seated(WICK), w.host.seated(BRYN)]).toEqual([true, true]);
    expect(as(w.host, BRYN, (g) => g.p.name)).toBe('Bryn');
    expect(Array.isArray(w.host.chatTail(BRYN))).toBe(true);
    await w.close();
  }, 30_000);

  it('chat: a system, loot or party line of Wick\'s is in Wick\'s events and tail and never in Bryn\'s; an event, trade or world line set off by Wick is in both; a line marked `own` is only in Wick\'s; a line of the realm\'s is in both; a whisper of the realm\'s to nobody is in neither', async () => {
    const w = await two();
    const g = w.host.game;
    heard(w.host, WICK), heard(w.host, BRYN);
    const mine = ['system', 'loot', 'party'] as const;
    const aloud = ['event', 'trade', 'world'] as const;
    as(w.host, WICK, () => {
      for (const k of [...mine, ...aloud]) g.say('Wick', `wick ${k}`, k);
      g.say('', 'wick own', 'trade', '#ffd700', true);
    });
    g.say('Realm', 'realm world', 'world');
    g.say('Realm', 'realm system', 'system');
    g.say('Realm', 'realm whisper', 'whisper');
    const said = ['wick system', 'wick loot', 'wick party', 'wick event', 'wick trade', 'wick world', 'wick own', 'realm world', 'realm system'];
    const all = ['wick event', 'wick trade', 'wick world', 'realm world', 'realm system'];
    expect([heard(w.host, WICK), heard(w.host, BRYN)]).toEqual([said, all]);
    const ours = (pid: string) => tail(w.host, pid).filter((t) => /^(wick|realm) /.test(t));
    expect([ours(WICK), ours(BRYN)]).toEqual([said, all]);
    await w.close();
  }, 30_000);
  it('chat: "You slew", "You claimed" and the seller\'s receipt are read by the player they speak of alone; another reads who claimed a bounty, by name', async () => {
    const w = await two();
    ticks(w.host, 20);
    const g = w.host.game;
    const wick = seatOf(w.host, WICK).actor;
    const post = w.host.world.stations.find((s) => s.id === 'market')!;
    for (const pid of [WICK, BRYN]) put(w.host, pid, post.x, post.y);
    const m = g.spawnBoss(post.x, post.y, 5, 'Old Grumbler', '#aa3333', '#ffcc33');
    m.boss = false;
    applyElite(m, ['volatile'], 'the Test');
    m.bounty = { band: 't1', slot: 1, hits: new Map(), deaths: 0 } as never;
    heard(w.host, WICK), heard(w.host, BRYN);
    as(w.host, WICK, () => g.hitMonster(m, 1e9, wick.ref));
    tellSeller(g, { seller: wick.ref, price: 5, item: { name: 'Thing' } } as never, 'Someone');
    const [mine, theirs] = [heard(w.host, WICK), heard(w.host, BRYN)];
    expect(['You slew', 'You ', 'bought your [Thing]'].map((t) => mine.some((l) => l.includes(t)))).toEqual([true, true, true]);
    expect(theirs.filter((l) => /\b[Yy]our?\b/.test(l))).toEqual([]);
    expect([mine, theirs].map((l) => l.filter((t) => t.includes('bounty')).length)).toEqual([1, 1]);
    expect(theirs.some((l) => l.includes('Wick') && l.includes('bounty'))).toBe(true);
    await w.close();
  }, 30_000);
  it('chat: who joins reads the last 40 lines everyone heard, and none of the lines of those who were there or left (one of them the same player in an earlier stay)', async () => {
    const w = await two({ maxPlayers: 3 });
    const g = w.host.game;
    as(w.host, BRYN, () => g.say('Bryn', 'bryn before, private', 'system'));
    as(w.host, BRYN, () => g.say('', 'bryn before, own', 'trade', '#ffd700', true));
    await w.host.leave(BRYN);
    // 50 lines for everyone, with a private one of Wick's among every ten
    for (let i = 0; i < 50; i++) {
      g.say('Realm', `all ${i}`, 'world');
      if (i % 10 === 9) as(w.host, WICK, () => g.say('Wick', `wick private ${i}`, 'system'));
    }
    const last40 = Array.from({ length: 40 }, (_, i) => `all ${i + 10}`);
    await w.host.join(BRYN);
    expect(tail(w.host, BRYN)).toEqual(last40);
    await w.host.join(CASS, 'Cass');
    expect(tail(w.host, CASS)).toEqual(last40);
    await w.close();
  }, 30_000);
  it('chat: a purchase whisper to Wick set off while Wick acted, and said in a later tick, reaches Wick alone; if Wick has left by then nobody hears it', async () => {
    const w = await two();
    const g = w.host.game;
    // (a chunked realm has no sim in its ticks yet: here the tick runs it, where the solo game's does, so the line is said)
    const real = g.worldTick.bind(g);
    g.worldTick = (dt: number) => (real(dt), g.sim.update(dt));
    const buy = (text: string) => as(w.host, WICK, () => g.sim.queueLine('Seller', text, 1, 'whisper'));
    const got = (pid: string) => [heard(w.host, pid), tail(w.host, pid)].map((l) => l.filter((t) => t.startsWith('thanks')));
    heard(w.host, WICK), heard(w.host, BRYN);
    buy('thanks for buying');
    w.host.tick();
    expect([got(WICK), got(BRYN)]).toEqual([[[], []], [[], []]]);
    ticks(w.host, 25);
    expect([got(WICK), got(BRYN)]).toEqual([[['thanks for buying'], ['thanks for buying']], [[], []]]);
    buy('thanks, too late');
    await w.host.leave(WICK);
    ticks(w.host, 25);
    expect(got(BRYN)).toEqual([[], []]);
    expect(g.chat.some((m) => m.text === 'thanks, too late')).toBe(false);
    await w.host.join(WICK);
    expect(got(WICK)).toEqual([[], []]);
    expect(w.errors).toEqual([]);
    await w.close();
  }, 30_000);
  it('walks: Wick plans one across the realm, then Bryn a near one, with a budget of one piece a tick: Bryn walks by the third tick, and Wick\'s whole path is the one Wick gets alone', async () => {
    await oneAtATime(async () => {
      const path = (w: Two, pid: string) => seatOf(w.host, pid).actor.rt.path;
      const toTheEnd = (w: Two) => {
        for (let i = 0; i < 100 && w.host.status().paths.queued; i++) stillTick(w);
        expect(w.host.status().paths.queued).toBe(0);
        return JSON.stringify(path(w, WICK));
      };
      const alone = await two({ pathBudgetMs: 1.5 });
      await alone.host.leave(BRYN);
      walkFar(alone.host);
      stillTick(alone);
      expect(alone.host.status().paths.pieces).toBe(1); // (the budget is one piece)
      const whole = toTheEnd(alone);
      expect(alone.host.status().paths.pieces).toBeGreaterThan(3);
      expect(JSON.parse(whole).length).toBeGreaterThan(100); // (none of it walked away)
      await alone.close();

      const w = await two({ pathBudgetMs: 1.5 });
      walkFar(w.host);
      walkNear(w.host);
      for (let i = 0; i < 3; i++) stillTick(w);
      expect(path(w, BRYN).length).toBeGreaterThan(0);
      expect(w.host.status().paths.queued).toBeGreaterThan(0); // (Wick's is not done yet)
      expect(toTheEnd(w)).toBe(whole);
      expect(w.errors).toEqual([]);
      await w.close();
    });
  }, 30_000);
  it('walks: a planner that throws for Wick\'s walk costs Wick the walk and one strike; Bryn\'s walk is planned in the same tick', async () => {
    const w = await two({ pathBudgetMs: 1e9 });
    const big = w.host.big;
    const real = big.planPath.bind(big);
    const goal = farGoal(w.host);
    big.planPath = (sx, sy, tx, ty, max) => (tx === Math.floor(goal.musterX) && ty === Math.floor(goal.musterY) ? boom('bad plan')() : real(sx, sy, tx, ty, max));
    try {
      walkFar(w.host);
      walkNear(w.host);
      w.host.tick();
    } finally {
      delete (big as { planPath?: unknown }).planPath;
    }
    expect(seatOf(w.host, WICK).actor.rt.path).toEqual([]);
    expect(seatOf(w.host, BRYN).actor.rt.path.length).toBeGreaterThan(0);
    expect(w.host.status().paths.queued).toBe(0);
    expect([seatOf(w.host, WICK).strikes.tick, seatOf(w.host, BRYN).strikes.tick]).toEqual([1, 0]);
    expect(w.lines.filter((l) => l.startsWith('error:'))).toEqual([`error: realm walk: bad plan (${WICK})`]);
    await w.close();
  }, 30_000);
  it('errors in ticks: `rt.path` of Wick throws: after ten ticks Wick is put out (`onOut` said "broken" once), parked and saved with all they own (`wealth` as before), Bryn has every tick, the realm still runs; the log has one line of the error and one of the putting out', async () => {
    const w = await two();
    const g = w.host.game;
    const said = outs(w.host);
    as(w.host, WICK, () => (g.p.gold = 4321));
    const before = owned(w.host);
    const bryn = as(w.host, BRYN, () => g.p);
    const played = bryn.stats.playSeconds;
    const now = g.now;
    breakPath(seatOf(w.host, WICK));
    ticks(w.host, STRIKES - 1);
    expect([w.host.seated(WICK), said]).toEqual([true, []]);
    w.host.tick();
    expect([w.host.seated(WICK), seats(w.host).parked.has(WICK), said]).toEqual([false, true, [[WICK, 'broken']]]);
    await saved(w.host);
    const people = [await read(w.storage, `players/${WICK}`), playerDoc(w.host, BRYN)];
    expect(people[0].character.gold).toBe(4321);
    expect(wealth({ state: (await read(w.storage, 'state')).world, people })).toBe(before);
    ticks(w.host, 5);
    expect(bryn.stats.playSeconds - played).toBeCloseTo((STRIKES + 5) / w.host.hz, 5);
    expect(g.now - now).toBeCloseTo((STRIKES + 5) / w.host.hz, 5);
    expect([w.host.state, w.host.seated(BRYN), said.length]).toEqual(['running', true, 1]);
    expect(w.lines.filter((l) => l.startsWith('error:'))).toEqual([
      `error: realm tick: bad path (${WICK})`,
      `error: realm ${w.host.id}: ${WICK} is put out after ${STRIKES} errors in a row; the character is saved as it is`,
    ]);
    expect(w.errors.length).toBe(1);
    await w.close();
  }, 30_000);
  it('errors in ticks: nine in a row, a good tick, nine more: Wick stays', async () => {
    const w = await two();
    const said = outs(w.host);
    const wick = seatOf(w.host, WICK);
    for (let round = 0; round < 2; round++) {
      breakPath(wick);
      ticks(w.host, STRIKES - 1);
      expect(wick.strikes.tick).toBe(STRIKES - 1);
      mendPath(wick);
      w.host.tick();
    }
    expect([w.host.seated(WICK), said]).toEqual([true, []]);
    await w.close();
  }, 30_000);
  it('errors in ops and intents: each is answered `bad`; ten in a row put Wick out at the next tick, one that works between them starts the count again', async () => {
    const w = await two();
    const g = w.host.game;
    const said = outs(w.host);
    const def = (OPS as unknown as Record<string, OpDef>).sortBags;
    const run = def.run;
    let bad = true;
    def.run = (...a: Parameters<OpDef['run']>) => (bad ? boom('bad op')() : run(...a));
    g.quickDrink = boom('bad intent');
    try {
      /** `k` that throw, ops and intents in turn, a tick after each. */
      const fail = (k: number) => {
        for (let i = 0; i < k; i++) {
          if (i % 2) expect(w.host.intent(WICK, { t: 'quaff' })).toBe('bad');
          else expect(w.host.op(WICK, 'sortBags', [])).toEqual({ err: 'bad' });
          w.host.tick();
        }
      };
      fail(STRIKES - 1);
      expect(w.host.intent(WICK, { t: 'stop' })).toBeNull();
      fail(STRIKES - 1);
      bad = false;
      expect(w.host.op(WICK, 'sortBags', []).err).not.toBe('bad');
      bad = true;
      fail(STRIKES - 1);
      expect([w.host.seated(WICK), said]).toEqual([true, []]);
      expect(w.host.op(WICK, 'sortBags', [])).toEqual({ err: 'bad' });
      expect([w.host.seated(WICK), said]).toEqual([true, []]); // (never but after a tick)
      w.host.tick();
      expect([w.host.seated(WICK), w.host.seated(BRYN), said]).toEqual([false, true, [[WICK, 'broken']]]);
    } finally {
      def.run = run;
      delete (g as { quickDrink?: unknown }).quickDrink;
    }
    await w.close();
  }, 30_000);
  it('an error raised as Wick while Bryn\'s op, intent or view is under way is in the log with Wick\'s id and costs neither of them a strike: no client can put another player out', async () => {
    const w = await two();
    const g = w.host.game;
    const def = (OPS as unknown as Record<string, OpDef>).sortBags;
    const run = def.run;
    const wick = seatOf(w.host, WICK);
    const harm = () => g.withActor(wick.actor, boom('bad share'));
    def.run = () => harm();
    g.quickDrink = () => void harm();
    try {
      for (let i = 0; i < STRIKES + 5; i++) {
        w.host.op(BRYN, 'sortBags', []);
        expect(w.host.intent(BRYN, { t: 'quaff' })).not.toBe('bad');
        expect(w.host.view(BRYN, () => (harm(), 'frame'))).toBe('frame');
        w.host.tick();
      }
    } finally {
      def.run = run;
      delete (g as { quickDrink?: unknown }).quickDrink;
    }
    for (const pid of [WICK, BRYN]) expect(seatOf(w.host, pid).strikes).toEqual({ tick: 0, op: 0, view: 0 });
    expect(w.lines.filter((l) => l.includes('bad share') && l.includes(WICK)).length).toBe(1);
    await w.close();
  }, 30_000);
  it('errors in frames: ten frames that throw put Wick out, however many snapshots, and frames of the last ten seconds, worked in between', async () => {
    const w = await two();
    const said = outs(w.host);
    const fail = (k: number) => {
      for (let i = 0; i < k; i++) {
        expect(w.host.view(WICK, boom('bad frame'))).toBeNull();
        expect(w.host.view(WICK, () => 'snap', true)).toBe('snap');
        w.host.tick();
      }
    };
    fail(STRIKES - 1);
    // frames that work clear them once they have for VIEW_CLEAR_MS, not before, and a snapshot never
    w.clock.t += VIEW_CLEAR_MS - 1;
    expect(w.host.view(WICK, () => 'delta')).toBe('delta');
    expect(seatOf(w.host, WICK).strikes.view).toBe(STRIKES - 1);
    w.clock.t += 1;
    expect(w.host.view(WICK, () => 'snap', true)).toBe('snap');
    expect(seatOf(w.host, WICK).strikes.view).toBe(STRIKES - 1);
    expect(w.host.view(WICK, () => 'delta')).toBe('delta');
    expect(seatOf(w.host, WICK).strikes.view).toBe(0);
    fail(STRIKES - 1);
    expect([w.host.seated(WICK), said]).toEqual([true, []]);
    fail(1);
    expect([w.host.seated(WICK), w.host.seated(BRYN), said]).toEqual([false, true, [[WICK, 'broken']]]);
    await w.close();
  }, 30_000);
  it('put out for errors: a join within BENCH_MS is refused with BrokenCharacter and reads no document; after it they are let in as they left', async () => {
    const w = await two();
    const g = w.host.game;
    as(w.host, WICK, () => (g.p.gold = 4321));
    const whole = (c: ReturnType<typeof playerDoc>['character']) => JSON.stringify([c.name, c.gold, c.inv, c.stash, c.equip, c.xp, c.x, c.y]);
    const left = whole(playerDoc(w.host, WICK).character);
    for (let i = 0; i < STRIKES; i++) w.host.view(WICK, boom('bad frame'));
    w.host.tick();
    expect(w.host.seated(WICK)).toBe(false);
    await saved(w.host);
    expect(seats(w.host).parked.has(WICK)).toBe(false); // (a join now would read their document)
    const reads = vi.spyOn(w.storage, 'readDoc');
    try {
      w.clock.t += BENCH_MS - 1;
      await expect(w.host.join(WICK)).rejects.toBeInstanceOf(BrokenCharacter);
      expect(reads).not.toHaveBeenCalled();
      w.clock.t += 1;
      expect(whole(await w.host.join(WICK))).toBe(left);
      expect(reads).toHaveBeenCalled();
    } finally {
      reads.mockRestore();
    }
    await w.close();
  }, 30_000);
  it('an error of the realm\'s own phase still counts against the realm: ten ticks in a row and it is `failed`, nobody is put out for it', async () => {
    const w = await two();
    const g = w.host.game;
    const said = outs(w.host);
    const h = w.host as unknown as { loopTurn(): void; timer: ReturnType<typeof setTimeout> };
    /** One turn of the server's loop, one step later (the turn it would set for the next is taken back). */
    const turn = () => {
      w.clock.t += 1000 / w.host.hz;
      h.loopTurn();
      clearTimeout(h.timer);
    };
    g.worldTick = boom('realm broke');
    try {
      for (let i = 0; i < MAX_TICK_ERRORS - 1; i++) turn();
      expect(w.host.state).toBe('running');
      turn();
      expect(w.host.state).toBe('failed');
    } finally {
      delete (g as { worldTick?: unknown }).worldTick;
    }
    expect([w.host.seated(WICK), w.host.seated(BRYN), said]).toEqual([true, true, []]);
    expect([WICK, BRYN].map((p) => seatOf(w.host, p).strikes.tick)).toEqual([0, 0]);
    expect(w.lines.filter((l) => l === 'error: realm tick: realm broke').length).toBe(MAX_TICK_ERRORS);
    await w.close();
  }, 30_000);
  it('a lost connection (`drop`): the character stays, seated, saved with the others, ticking (a cooldown runs down) for GRACE_MS, then they leave as anyone does; `join` within it gives the same character object, and they do not leave at the end of the first 15 s', async () => {
    const w = await two();
    const g = w.host.game;
    const said = outs(w.host);
    const ch = as(w.host, WICK, () => g.p);
    // back within the grace: the same character, and the first 15 s end with them there
    await w.host.drop(WICK);
    w.clock.t += 10_000;
    expect(await w.host.join(WICK)).toBe(ch);
    w.clock.t += GRACE_MS - 10_000;
    w.host.tick();
    expect(w.host.seated(WICK)).toBe(true);
    // lost for good: there for GRACE_MS, ticking and saved
    await w.host.drop(WICK);
    const rt = seatOf(w.host, WICK).actor.rt;
    rt.eatTimer = 10;
    w.clock.t += GRACE_MS - 1;
    ticks(w.host, w.host.hz);
    expect(w.host.seated(WICK)).toBe(true);
    expect(rt.eatTimer).toBeCloseTo(9, 5);
    as(w.host, WICK, () => (g.p.gold = 4321));
    as(w.host, BRYN, () => (g.p.gold = 765));
    await w.host.save('periodic');
    expect([(await read(w.storage, `players/${WICK}`)).character.gold, (await read(w.storage, `players/${BRYN}`)).character.gold]).toEqual([4321, 765]);
    as(w.host, WICK, () => (g.p.gold = 999));
    w.clock.t += 1;
    w.host.tick();
    expect([w.host.seated(WICK), w.host.seated(BRYN), seats(w.host).parked.has(WICK)]).toEqual([false, true, true]);
    await saved(w.host);
    expect((await read(w.storage, `players/${WICK}`)).character.gold).toBe(999);
    expect(said).toEqual([]);
    expect(w.errors).toEqual([]);
    await w.close();
  }, 30_000);
  it('two trade while one is cut: what Bryn buys of Wick\'s in the grace, and after it, is paid to Wick once each, in the bags or in the mail; no goods made or lost, on the disk too', async () => {
    const w = await two();
    ticks(w.host, 20);
    const post = w.host.world.stations.find((s) => s.id === 'market')!;
    for (const pid of [WICK, BRYN]) put(w.host, pid, post.x, post.y);
    const mk = w.host.game.s.market;
    mk.orders = mk.orders.filter((x) => x.mat !== 'log_ash');
    as(w.host, WICK, (g) => ((g.p.gold = 0), (mailboxOf(g).gold = 0), (g.p.inv = g.p.inv.map(() => null)), addMat(g.p.inv, 'log_ash', 10)));
    as(w.host, BRYN, (g) => ((g.p.gold = 10_000), (g.p.inv = g.p.inv.map(() => null))));
    const logs = (c: { inv: ({ kind: string; id?: string; qty?: number } | null)[] }) => c.inv.reduce((n, e) => n + (e?.id === 'log_ash' ? e.qty! : 0), 0);
    expect(w.host.op(WICK, 'marketSell', ['log_ash', 900, 10]).err).toBeNull();
    void w.host.drop(WICK);
    expect(w.host.op(BRYN, 'marketBuy', ['log_ash', 900, 4]).err).toBeNull();
    const half = as(w.host, WICK, (g) => g.p.gold);
    expect(half).toBeGreaterThan(0);
    w.clock.t += GRACE_MS;
    w.host.tick();
    expect(w.host.seated(WICK)).toBe(false);
    expect(w.host.op(BRYN, 'marketBuy', ['log_ash', 900, 4]).err).toBeNull();
    await w.close();
    const o = await open(w.dir, { maxPlayers: 2 });
    await o.host.join(WICK);
    await o.host.join(BRYN);
    const paid = as(o.host, WICK, (g) => g.p.gold + mailboxOf(g).gold);
    expect(paid).toBeCloseTo(half * 2, 5);
    expect([as(o.host, WICK, (g) => logs(g.p)), as(o.host, BRYN, (g) => logs(g.p)), as(o.host, BRYN, (g) => g.p.gold)]).toEqual([0, 8, 10_000 - 8 * 900]);
    expect(o.host.game.s.market.orders.filter((x) => x.price === 900).map((x) => x.qty)).toEqual([2]);
    await o.close();
  }, 30_000);
  it('a lost connection: `drop` twice does not begin the 15 s again; `leave` within the grace leaves at once; `drop` of somebody not seated does nothing; `graceMs: 0` leaves at once', async () => {
    const w = await two();
    const said = outs(w.host);
    await w.host.drop(WICK);
    w.clock.t += 10_000;
    await w.host.drop(WICK);
    w.clock.t += GRACE_MS - 10_000;
    w.host.tick();
    expect([w.host.seated(WICK), w.host.seated(BRYN)]).toEqual([false, true]);
    await saved(w.host);
    // nobody to drop: gone already, or never here
    const count = w.host.status().saves.count;
    await w.host.drop(WICK);
    await w.host.drop(CASS);
    await saved(w.host);
    expect([w.host.status().saves.count, w.host.seated(BRYN), seats(w.host).in.size, seats(w.host).parked.size]).toEqual([count, true, 1, 0]);
    // a goodbye within the grace
    await w.host.drop(BRYN);
    expect(w.host.seated(BRYN)).toBe(true);
    await w.host.leave(BRYN);
    expect(w.host.seated(BRYN)).toBe(false);
    expect(said).toEqual([]);
    await w.close();

    const none = await two({ graceMs: 0 });
    const gone = none.host.drop(WICK);
    expect([none.host.seated(WICK), none.host.seated(BRYN)]).toEqual([false, true]); // (before any tick)
    await gone;
    await none.close();
  }, 30_000);
  it('idle: with both seats taken and nobody idle for IDLE_MS `makeRoom` is false and nobody leaves; with Bryn idle that long it is true, Bryn is out ("idle"), saved whole, and `full` is false for a third; an op or an intent of theirs, refused or not, counts as being there; with nobody waiting an idle player stays for ever', async () => {
    const w = await two();
    const g = w.host.game;
    const said = outs(w.host);
    w.clock.t += IDLE_MS - 1;
    expect([w.host.makeRoom(), w.host.seated(WICK), w.host.seated(BRYN), w.host.full(CASS), said]).toEqual([false, true, true, true, []]);
    // (coming back, or on a second device, counts as being there)
    const back = await two();
    back.clock.t += IDLE_MS;
    for (const pid of [WICK, BRYN]) await back.host.join(pid);
    expect(back.host.makeRoom()).toBe(false);
    await back.close();
    // a refused intent of Wick's: they are there; Bryn, who joined after, is not
    expect(w.host.intent(WICK, { t: 'atk', id: -1 })).toBe('gone');
    w.clock.t += 1;
    as(w.host, BRYN, () => (g.p.gold = 4321));
    const before = owned(w.host);
    expect(w.host.makeRoom()).toBe(true);
    expect([w.host.seated(WICK), w.host.seated(BRYN), w.host.full(CASS), said]).toEqual([true, false, false, [[BRYN, 'idle']]]);
    await saved(w.host);
    const people = [playerDoc(w.host, WICK), await read(w.storage, `players/${BRYN}`)];
    expect(people[1].character.gold).toBe(4321);
    expect(wealth({ state: (await read(w.storage, 'state')).world, people })).toBe(before);
    await w.close();

    // each of these alone is being there: a refused op and a refused intent, then one of each that works
    const v = await two();
    const acts: [() => unknown, () => unknown][] = [
      [() => expect(v.host.op(WICK, 'nothing_like_it', []).err).toBe('bad'), () => expect(v.host.intent(BRYN, { t: 'atk', id: -1 })).toBe('gone')],
      [() => expect(v.host.op(WICK, 'sortBags', []).err).not.toBe('bad'), () => expect(v.host.intent(BRYN, { t: 'stop' })).toBeNull()],
    ];
    for (const [wick, bryn] of acts) {
      v.clock.t += IDLE_MS;
      wick();
      bryn();
      expect(v.host.makeRoom()).toBe(false);
    }
    // nobody waits: they stay
    const stay = outs(v.host);
    v.clock.t += 100 * IDLE_MS;
    ticks(v.host, 40);
    expect([v.host.seated(WICK), v.host.seated(BRYN), stay]).toEqual([true, true, []]);
    await v.close();
  }, 30_000);
  it('a character that cannot be opened (a document of a newer version, another player\'s id in it, `addActor` that throws) refuses the join with BrokenCharacter, leaves nobody seated and nothing parked anew; a disk that fails (an error with a `code`), a wrong name and a full realm are refused as what they are', async () => {
    const w = await two({ maxPlayers: 8 });
    const g = w.host.game;
    const base = playerDoc(w.host, BRYN);
    const [NEWER, OTHERS, TIED] = ['p_dddddddddd', 'p_eeeeeeeeee', 'p_ffffffffff'];
    await w.storage.writeDoc(doc(`players/${NEWER}`), { ...base, id: NEWER, v: 99 });
    await w.storage.writeDoc(doc(`players/${OTHERS}`), base); // (Bryn's id in it)
    await w.storage.writeDoc(doc(`players/${TIED}`), { ...base, id: TIED });
    const parked = [...seats(w.host).parked.keys()];
    const nobody = (pid: string) => expect([w.host.seated(pid), seats(w.host).in.size, g.roster.length, [...seats(w.host).parked.keys()]]).toEqual([false, 2, 2, parked]);
    const refused = async (pid: string, name?: string) => {
      await expect(w.host.join(pid, name)).rejects.toBeInstanceOf(BrokenCharacter);
      nobody(pid);
    };
    await refused(NEWER);
    await refused(OTHERS);
    // `addActor` throws half way: a character read from its document, and a new one
    g.sim.ties.onJoin = boom('bad tie');
    try {
      await refused(TIED);
      await refused('p_gggggggggg', 'Gwen');
    } finally {
      delete (g.sim.ties as { onJoin?: unknown }).onJoin;
    }
    // a disk that fails
    const disk = Object.assign(new Error('disk'), { code: 'EIO' });
    const reads = vi.spyOn(w.storage, 'readDoc').mockRejectedValueOnce(disk);
    try {
      await expect(w.host.join(TIED)).rejects.toBe(disk);
    } finally {
      reads.mockRestore();
    }
    nobody(TIED);
    // a wrong name
    for (const name of [undefined, 'x', 'Wick']) await expect(w.host.join(CASS, name)).rejects.toBeInstanceOf(NameError);
    nobody(CASS);
    // (the same document, with nothing wrong, is let in)
    await w.host.join(TIED);
    expect(w.host.seated(TIED)).toBe(true);
    await w.close();

    const small = await two();
    await expect(small.host.join(CASS, 'Cass')).rejects.toBeInstanceOf(RealmFull);
    await small.close();
  }, 30_000);
  it('`leave` of a player whose `freeSeat` throws still parks and saves them, and frees the seat', async () => {
    const w = await two();
    const g = w.host.game;
    as(w.host, WICK, () => (g.p.gold = 4321));
    expect(w.host.full(CASS)).toBe(true);
    const parties = g.sim.parties;
    Object.defineProperty(parties, 'playerParty', { get: boom('bad party'), configurable: true });
    try {
      const gone = w.host.leave(WICK);
      expect([w.host.seated(WICK), seats(w.host).parked.has(WICK), g.roster.length, w.host.full(CASS)]).toEqual([false, true, 1, false]);
      await gone;
    } finally {
      delete (parties as { playerParty?: unknown }).playerParty;
    }
    expect(w.lines).toContain(`error: realm ${w.host.id}: ${WICK} leaves: bad party`);
    expect((await read(w.storage, `players/${WICK}`)).character.gold).toBe(4321);
    await w.host.join(CASS, 'Cass');
    expect(w.host.seated(CASS)).toBe(true);
    await w.close();
  }, 30_000);
});
