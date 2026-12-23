// QA of feat/marks: the marks of danger on the ground of the shared realm, where they could go wrong: two pages at one
// creature, one that comes in the middle of a cast or goes, a target lost, a kill, a late page, a clock that jumps,
// a crowd casting at once.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { hazardMonsters, initBehavior } from '../src/game/behaviors';
import { Game, type Monster } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { makeRegional } from '../src/game/regionals';
import { RealmView, bindGame } from '../src/net/realmview';
import { BRYN, WICK, as, open, put, viewer, type Opened } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qamarks-'));
let o: Opened;
let at: [number, number];
beforeAll(async () => {
  o = await open(join(root, 'r'), { folk: 0 });
  await o.host.join(WICK, 'Wick');
  at = o.host.world.approachTile(856, 931, 858, 931)!;
}, 60_000);
beforeEach(async () => {
  await back();
  o.host.game.monsters = [];
  for (const pid of [WICK, BRYN]) stand(pid);
  for (let k = 0; k < 10; k++) o.host.tick();
}, 60_000);
afterAll(async () => {
  await o.close();
  rmSync(root, { recursive: true, force: true });
});

const IDS = ['lampmoth', 'thrumgill', 'ashrunner', 'ashbanner_vell', 'old_clatterjack', 'slagheaver', 'shingle_urchin', 'hollin_stag', 'mossweaver', 'bramblekite', 'snagroot', 'stonebrow_ram', 'fen_leaper', 'kindlehound', 'sootshell'];
/** Every field of a trick, but whose names are in it (each page has its own). */
const KEYS = ['leapOff', 'leapX', 'leapY', 'embers', 'hurl', 'swoopOff', 'swoopX', 'swoopY', 'webOff', 'webX', 'webY', 'webs', 'rootOff', 'rootUntil', 'dragOff', 'smokeOff', 'smoke', 'charge', 'rallyOff', 'rallySpots', 'volley', 'surge', 'sweep', 'thornOff', 'thornUntil', 'thornBurst', 'shellUntil', 'lungeOff', 'lungeX', 'lungeY', 'dustOff', 'dustUntil', 'thrum', 'ring', 'banner'] as const;
const nums = (v: unknown): (string | number)[] =>
  Array.isArray(v) ? v.flatMap(nums) : v && typeof v === 'object' ? Object.entries(v).filter(([k, x]) => k !== 'hit' && x !== undefined).flatMap(([k, x]) => [k, ...nums(x)]) : [typeof v === 'number' ? v : String(v)];
const marks = (m: Monster) => KEYS.flatMap((k) => (m[k] === undefined ? [] : [k, ...nums(m[k])]));
const alike = (a: (string | number)[], b: (string | number)[], by = 0.0151) => a.length === b.length && a.every((v, i) => (typeof v === 'number' ? Math.abs(v - (b[i] as number)) <= by : v === b[i]));

/** Bryn is in the realm. */
const back = async () => void (o.host.game.roster.length < 2 && (await o.host.join(BRYN, 'Bryn')));
function stand(pid: string, dx = 0, dy = 0) {
  put(o.host, pid, at[0] + dx, at[1] + dy);
  as(o.host, pid, (g) => {
    g.p.xp.combat = xpForLevel(60);
    g.p.hp = g.stats.maxHp = 1e6;
    g.invuln = 0;
  });
}
const refOf = (pid: string) => as(o.host, pid, (g) => g.actor.ref);
function spawn(id: string, dx = 1.5, dy = 0) {
  const m = o.host.game.spawnLoose(MONSTER[id], 30, at[0] + 0.5 + dx, at[1] + 0.5 + dy);
  initBehavior(m);
  makeRegional(m);
  m.maxHp = m.hp = 1e8;
  m.target = refOf(WICK);
  return m;
}
/** A page of `pid`; its messages are kept `late` sends, its clock jumps by `skew` after one. */
function pageOf(pid: string) {
  const vw = viewer(o.host, pid);
  const v = new RealmView();
  let clk = 0;
  v.clock = () => clk;
  v.apply(JSON.parse(JSON.stringify({ t: 'snap', d: vw.snap() })));
  const cfg = harnessRealm();
  const st = harnessState(pid, 7);
  st.player = v.player!;
  st.time = v.time;
  const page = new Game(st, 7, cfg, buildHarnessWorld(cfg));
  const { step } = bindGame(page, v, { send: () => {} });
  const mail: string[] = [];
  const P = {
    page,
    late: 0,
    raw: '',
    /** The next message made (the one of `late` sends ago is handed over), then a jump of the clock by `skew`. */
    recv(skew = 0) {
      P.raw = JSON.stringify({ t: 'd', d: vw.frame(0) });
      mail.push(P.raw);
      clk += 0.1;
      while (mail.length > P.late) v.apply(JSON.parse(mail.shift()!));
      clk += skew;
      step(0.1);
    },
    step: (dt: number) => ((clk += dt), step(dt)),
    seen: (m: Monster) => page.monsters.find((q) => q.id === m.id),
    hz: () => hazardMonsters(page).map((q) => q.id),
  };
  return P;
}
const run = (keep: Monster[], pids = [WICK, BRYN]) => {
  const g = o.host.game;
  for (const pid of pids) stand(pid, 0, pid === BRYN ? 1 : 0);
  g.monsters = g.monsters.filter((q) => keep.includes(q));
  o.host.tick();
  o.host.tick();
};
/** Until the creature has a mark up. */
const cast = (m: Monster, each: () => void) => {
  for (let f = 0; f < 300 && !hazardMonsters(o.host.game).includes(m); f++) ((m.target ??= refOf(WICK)), each());
  expect(hazardMonsters(o.host.game)).toContain(m);
};

describe('the marks on the shared realm, attacked', () => {
  it('two players at one creature see the same marks at the same moment, as the server has them', () => {
    for (const id of IDS) {
      const m = spawn(id);
      const [a, b] = [pageOf(WICK), pageOf(BRYN)];
      let n = 0;
      for (let f = 0; f < 150; f++) {
        run([m]);
        m.target ??= refOf(WICK);
        a.recv();
        b.recv();
        const on = hazardMonsters(o.host.game).includes(m);
        expect([id, f, a.hz(), b.hz()]).toEqual([id, f, on ? [m.id] : [], on ? [m.id] : []]);
        const [p, q] = [marks(a.seen(m)!), marks(b.seen(m)!)];
        expect(q).toEqual(p);
        if (!alike(marks(m), p)) expect([id, f, p]).toEqual([id, f, marks(m)]);
        n += on ? 1 : 0;
      }
      expect(n, id).toBeGreaterThan(5);
    }
  }, 120_000);

  it('one that comes into sight in the middle of a cast is told with its mark, and takes it along when it goes; none is told of afar', () => {
    for (const id of IDS) {
      const m = spawn(id);
      const b = pageOf(BRYN);
      const away = () => (run([m], [WICK]), stand(BRYN, -90), b.recv());
      for (let f = 0; f < 3; f++) away();
      cast(m, () => {
        away();
        expect(b.seen(m)).toBeUndefined();
        expect(b.hz()).toEqual([]);
        expect(b.raw).not.toMatch(/"(surge|thrum|hurl|volley|leapOff|webOff|dustOff|rootOff)":/);
      });
      stand(BRYN, 0, 1);
      b.recv();
      expect([id, b.hz()]).toEqual([id, [m.id]]);
      expect(alike(marks(m), marks(b.seen(m)!)), id).toBe(true);
      stand(BRYN, -90);
      b.recv();
      expect([id, b.hz()]).toEqual([id, []]);
    }
  }, 120_000);

  it('its target dies, travels or logs out in the middle: the page and the server agree at every send, and nothing is left', async () => {
    for (const how of ['dies', 'travels', 'leaves'])
      for (const id of IDS) {
        await back();
        const m = spawn(id);
        m.target = refOf(BRYN);
        const a = pageOf(WICK);
        for (let f = 0; f < 300 && !hazardMonsters(o.host.game).includes(m); f++) (run([m]), (m.target = refOf(BRYN)), a.recv());
        expect(a.hz()).toEqual([m.id]);
        if (how === 'dies') as(o.host, BRYN, (g) => g.playerDie('a test'));
        else if (how === 'travels') stand(BRYN, -90);
        else await o.host.leave(BRYN);
        for (let f = 0; f < 250; f++) {
          // (nobody else for it to go for)
          stand(WICK, -14);
          o.host.game.monsters = o.host.game.monsters.filter((q) => q === m);
          o.host.tick();
          o.host.tick();
          if (m.target === refOf(WICK)) m.target = null;
          a.recv();
          const on = hazardMonsters(o.host.game).includes(m);
          expect([how, id, f, a.hz()]).toEqual([how, id, f, on && a.seen(m) ? [m.id] : []]);
          if (a.seen(m)) expect(alike(marks(m), marks(a.seen(m)!)), `${how} ${id} ${f}`).toBe(true);
        }
        expect([how, id, a.hz()]).toEqual([how, id, []]);
      }
  }, 240_000);

  it('killed at any moment of its cast it leaves no mark, on a page in time, on a late one and on one whose clock jumps', () => {
    for (const id of IDS)
      for (const wait of [0, 3, 9, 16, 21]) {
        const m = spawn(id);
        const [a, b, c] = [pageOf(WICK), pageOf(BRYN), pageOf(WICK)];
        b.late = 3;
        let k = 0;
        const all = () => (run([m]), a.recv(), b.recv(), c.recv([0, 40, -40.1, 0.7, -0.6][k++ % 5]));
        cast(m, all);
        for (let f = 0; f < wait; f++) all();
        as(o.host, WICK, (g) => g.killMonster(m, g.actor.ref));
        a.recv();
        c.recv(30);
        for (let f = 0; f < 4; f++) b.recv();
        for (const P of [a, b, c]) {
          expect([id, wait, P.hz()]).toEqual([id, wait, []]);
          for (let f = 0; f < 10; f++) P.step(0.1);
          expect(P.hz()).toEqual([]);
        }
      }
  }, 240_000);

  it('a page 300 ms late shows what the server had then; one whose clock jumps is right again within half a second', () => {
    for (const id of IDS) {
      const m = spawn(id);
      const [b, c] = [pageOf(BRYN), pageOf(WICK)];
      b.late = 3;
      const past: (string | number)[][] = [];
      for (let f = 0; f < 150; f++) {
        run([m]);
        m.target ??= refOf(WICK);
        past.push(marks(m));
        b.recv();
        c.recv(f % 25 === 10 ? 60 : f % 25 === 20 ? -60 : 0);
        if (f > 3) expect(alike(past[f - 3], marks(b.seen(m)!)), `late ${id} ${f}`).toBe(true);
        // (its clock jumped at 10 and 20 of every 25: at most half a second ahead)
        if ((f % 25) % 10 > 6) expect(alike(past[f], marks(c.seen(m)!)), `jump ${id} ${f}`).toBe(true);
      }
    }
  }, 120_000);

  it('thirty casting at once: the cost of a tick, a message and a step of the page', () => {
    const cost = (n: number) => {
      o.host.game.monsters = [];
      const list = Array.from({ length: n }, (_, i) => spawn(IDS[i % IDS.length], 1 + (i % 6), Math.floor(i / 6) - 2));
      const a = pageOf(WICK);
      let most = 0;
      const t = [0, 0, 0];
      for (let f = 0; f < 200; f++) {
        let t0 = performance.now();
        run(list);
        for (const m of list) m.target ??= refOf(WICK);
        t[0] += performance.now() - t0;
        t0 = performance.now();
        a.recv();
        t[1] += performance.now() - t0;
        t0 = performance.now();
        for (let k = 0; k < 6; k++) a.step(1 / 60);
        t[2] += (performance.now() - t0) / 6;
        most = Math.max(most, a.hz().length);
      }
      return { most, ms: t.map((v) => v / 200), bytes: a.raw.length };
    };
    cost(30);
    const [none, thirty] = [cost(0), cost(30)];
    console.log('COST', JSON.stringify({ none, thirty }));
    expect(thirty.most).toBeGreaterThan(12);
    expect(thirty.ms[2]).toBeLessThan(5);
    expect(thirty.ms[0]).toBeLessThan(40);
  }, 120_000);
});
