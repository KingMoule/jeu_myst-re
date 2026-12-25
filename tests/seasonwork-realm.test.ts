// The season's work on the realm (docs/design/works2.md 3.4, 3.7, 8; src/game/realm/duskcrew.ts, folk.ts `raise`): a Dusk with a
// raising, played on the server's own realm by two players among its adventurers, and what each one's page is told of it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { DUSK_CREW, RAISE_LEN, ROPE_MARKS, SEASON_WORKS } from '../src/data/seasonwork';
import { xpForLevel } from '../src/data/skills';
import { SEASON_CHAT, SEASON_REFUSED, SEASON_SAID, SEASON_WORK_DESC, seasonSiteLabel } from '../src/data/seasonworktext';
import { TOWNSFOLK_HUB } from '../src/data/townsfolk';
import { mine } from '../src/game/actor';
import { Game } from '../src/game/game';
import { RAISE_REF, crewSpot, crewThere, haulSpots, raising } from '../src/game/raising';
import { DUSK_AT, NIGHT_AT } from '../src/game/realm/townsfolk';
import { townOf } from '../src/game/realm/town';
import { buildHarnessWorld, harnessState } from '../src/game/realm/harness';
import { PROTO } from '../src/game/realm/wire';
import { ROPE_HANDS, TOWN_SITE, handSpot, townRopes } from '../src/game/ropes';
import { SEASON_LEN } from '../src/game/seasons';
import { atSeasonSite, seasonSite } from '../src/game/worksite';
import { residentsTown, townWire } from '../src/game/townkit';
import { ropersOf } from '../src/net/folkview';
import { RealmView, bindGame } from '../src/net/realmview';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { seasonWorkHtml } from '../src/ui/seasonwork';
import { BRYN, WICK, as, open, put, viewer, type Opened } from './s36-kit';

// (one drawn world for every host of this file: making its chunks is most of a boot's time)
vi.mock('../src/game/realm/bigworld', async (load) => {
  const real = await load<typeof import('../src/game/realm/bigworld')>();
  const made = new Map<string, InstanceType<typeof real.BigWorld>>();
  const BigWorld = new Proxy(real.BigWorld, {
    construct(T, [plan, cfg]: ConstructorParameters<typeof real.BigWorld>) {
      const key = JSON.stringify([plan.state(), cfg?.seed]);
      if (!made.has(key)) made.set(key, new T(plan, cfg));
      return made.get(key)!;
    },
  });
  return { ...real, BigWorld };
});

const DUSK_S = ((NIGHT_AT - DUSK_AT) * DAY_CYCLE_MS) / 1000;
const FOLK = 90;
let home = '';
let o: Opened;
/** Game time at which the wall clock's Dusk number `K` begins. */
let zero = 0;
const K = 800_000;
const wall = () => (K + DUSK_AT) * DAY_CYCLE_MS + (o.host.game.now - zero) * 1000;
const g = () => o.host.game;
const work = () => g().s.works!.season!;
const run = (s: number) => {
  for (let i = 0; i < s * o.host.hz; i++) {
    for (const pid of [WICK, BRYN]) if (g().players.has(pid)) as(o.host, pid, (x) => void (x.p.hp = x.stats.maxHp));
    o.host.tick();
  }
};
/** Until `s` seconds of the Dusk that comes have gone by (below 0: before it). */
const dusk = (s: number) => run(zero + s - g().now);
async function boot() {
  o = await open(home, { folk: FOLK });
  g().wallClock = wall;
}
/** The realm at 40 s before a Dusk in the middle of a season's second day, a stage waiting. */
async function evening() {
  home = mkdtempSync(join(tmpdir(), 'hm-sw-'));
  await boot();
  g().s.time = Math.ceil(g().s.time / SEASON_LEN) * SEASON_LEN + 100_000;
  zero = g().now + 40;
  run(6);
  Object.assign(work(), { pts: [90, 60, 80, 90], ready: 1, raised: 0, chest: 0, next: g().now + 1e6, lastRaise: 0 });
}
afterEach(async () => {
  if (!home) return;
  const { errors } = o;
  await o.close();
  rmSync(home, { recursive: true, force: true });
  home = '';
  expect(errors).toEqual([]);
});

const at = (pid: string, dx = 0, dy = 3) => {
  const s = seasonSite(g())!;
  put(o.host, pid, s.x + dx, s.y + dy);
};
const op = (pid: string, name: string) => o.host.op(pid, name, []) as { ok?: unknown; r?: unknown; err?: string };
const own = (pid: string) => as(o.host, pid, (x) => ({ ...mine(x).works?.own }));
const marks = (pid: string) => own(pid).marks ?? 0;
const crew = () => g().sim.agents.filter((a) => a.task.ref === RAISE_REF);
const away = (key: string, x: number, y: number) => {
  const w = g().residentAt(key);
  return w ? Math.hypot(w.x - x, w.y - y) : Infinity;
};

/** A page of the realm as the site's own: what its socket would hand it, read by the page's code. */
function pageOf(pid: string) {
  const sent = viewer(o.host, pid);
  const view = new RealmView();
  view.apply({ t: 'welcome', d: { proto: PROTO, build: 'x', realm: { id: 'realm2', seed: 0, genVersion: 0 }, pid, hz: 20, sendHz: 10, time: g().now, wall: wall() } });
  const texts: string[] = [];
  const take = (t: string, d: unknown) => {
    const s = JSON.stringify({ t, d });
    texts.push(s);
    view.apply(JSON.parse(s));
  };
  take('snap', sent.snap());
  const cfg = o.host.config;
  const page = new Game(harnessState('Page', cfg.seed), cfg.seed, cfg, buildHarnessWorld(cfg));
  const { step } = bindGame(page, view, { send: () => {} } as never);
  view.onChange?.('snap');
  return {
    page,
    texts,
    frames(n: number) {
      for (let i = 0; i < n; i++) {
        take('d', sent.frame());
        step(0.1);
      }
    },
  };
}

describe("the season's work: realm", () => {
  it('the places at the ropes are on open ground, a tile each, the residents\' first', () => {
    const t = townOf(TOWNSFOLK_HUB)!;
    const spots = townRopes(t);
    expect(spots.length).toBeGreaterThanOrEqual(ROPE_HANDS.length + DUSK_CREW);
    expect(new Set(spots.map((s) => `${Math.floor(s.x)},${Math.floor(s.y)}`)).size).toBe(spots.length);
  });
});

describe('a Dusk with a raising', () => {
  it('names down, one gone before it, the crew of six and the residents; marks once for each; everyone goes back', async () => {
    await evening();
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    at(WICK);
    at(BRYN, 1);
    run(1);
    const spots = haulSpots(g());
    for (const s of spots) expect(g().world.walkable(Math.floor(s.x), Math.floor(s.y)), `${s.x},${s.y}`).toBe(true);
    for (const pid of [WICK, BRYN]) expect(op(pid, 'callCrew').err).toBeNull();
    expect(work().called).toHaveLength(2);
    expect(work().raise).toBeUndefined();
    const bryn = g().players.get(BRYN)!.ref;
    // Bryn leaves with a name down; the wire tells Wick of nobody else
    await o.host.leave(BRYN);
    const had = new Map(g().sim.agents.map((a) => [a.id, a.task.ref]));
    dusk(6);
    const r = work().raise!;
    expect(r.until - r.at).toBeCloseTo(RAISE_LEN, 0);
    expect(r.crew.length).toBeGreaterThan(0);
    expect(r.crew.length).toBeLessThanOrEqual(DUSK_CREW);
    expect(crew().map((a) => a.id).sort()).toEqual([...r.crew].sort());
    expect(townWire(g()).gather).toEqual(TOWN_SITE);
    // the counters keep their people: only the four of the ropes come here, each to a rope
    dusk(75);
    const t = residentsTown(g())!;
    for (const [i, key] of ROPE_HANDS.entries()) {
      expect(away(key, spots[i].x, spots[i].y), key).toBeLessThan(0.3);
      const h = handSpot(townOf(TOWNSFOLK_HUB)!, key, TOWN_SITE)!;
      expect(Math.hypot(t.x + h.x - spots[i].x, t.y + h.y - spots[i].y), key).toBeLessThan(0.01);
    }
    r.crew.forEach((id, i) => {
      const a = g().sim.byId(id)!;
      const s = crewSpot(g(), i)!;
      expect(Math.hypot(a.x - s.x, a.y - s.y), a.name).toBeLessThan(0.3);
    });
    expect(crewThere(g(), r)).toHaveLength(r.crew.length);
    // Wick takes a rope, twice asked, and walks off
    expect(atSeasonSite(g())).toBeDefined();
    at(WICK);
    // (their name was down, so a rope is theirs from the start: it is not given twice)
    expect(r.ropes).toHaveLength(2);
    op(WICK, 'takeRope');
    expect(r.ropes).toHaveLength(2);
    at(WICK, 0, 20);
    const before = { ...work() };
    dusk(RAISE_LEN + 30);
    expect(work().raise).toBeUndefined();
    expect(work().called).toBeUndefined();
    expect([before.raised, work().raised]).toEqual([0, 1]);
    expect(marks(WICK)).toBe(ROPE_MARKS); // (a name and a rope count once)
    expect(crew()).toEqual([]);
    for (const id of r.crew) expect(had.get(id)).not.toBe(RAISE_REF);
    // the one who was gone is owed theirs until they come, once
    expect(g().s.works!.owed).toEqual([[bryn, work().idx, ROPE_MARKS]]);
    await o.host.join(BRYN, 'Bryn');
    run(8);
    expect(marks(BRYN)).toBe(ROPE_MARKS);
    expect(g().s.works!.owed ?? []).toEqual([]);
    await o.host.leave(BRYN);
    await o.host.join(BRYN, 'Bryn');
    run(8);
    expect(marks(BRYN)).toBe(ROPE_MARKS);
    // and by night the four are back on their rounds (the wire keeps a Dusk's place until the next, as it does the well's)
    dusk(DUSK_S + 90);
    expect(ROPE_HANDS.filter((key, i) => away(key, spots[i].x, spots[i].y) < 1)).toEqual([]);
  }, 170_000);

  it('the server stops in the middle of it: the raising goes on, ends once, and pays once', async () => {
    await evening();
    await o.host.join(WICK, 'Wick');
    at(WICK);
    run(1);
    op(WICK, 'callCrew');
    dusk(90);
    at(WICK);
    op(WICK, 'takeRope');
    const was = { ...work().raise! };
    expect(was.ropes).toHaveLength(1);
    await o.close();
    await boot();
    await o.host.join(WICK, 'Wick');
    run(5);
    const r = work().raise!;
    expect([r.at, r.until, r.ropes]).toEqual([was.at, was.until, was.ropes]);
    expect(crew().map((a) => a.id).sort()).toEqual([...r.crew].sort());
    expect(r.crew.length).toBeLessThanOrEqual(DUSK_CREW);
    dusk(RAISE_LEN + 30);
    expect([work().raise, work().raised, marks(WICK)]).toEqual([undefined, 1, ROPE_MARKS]);
    expect(crew()).toEqual([]);
    await o.close();
    await boot();
    await o.host.join(WICK, 'Wick');
    run(20);
    expect([work().raise, work().raised, marks(WICK)]).toEqual([undefined, 1, ROPE_MARKS]);
  }, 170_000);

  it('the season turns in the middle of it, one on the ropes dies, one leaves: it ends first, on the old work, and pays each once', async () => {
    await evening();
    const idx = work().idx;
    g().s.time = (idx + 1) * SEASON_LEN - 100; // (the turn: a minute into the Dusk)
    zero = g().now + 40;
    work().at = g().now;
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    at(WICK);
    op(WICK, 'callCrew');
    dusk(20);
    at(BRYN);
    op(BRYN, 'takeRope');
    const bryn = g().players.get(BRYN)!.ref;
    expect(work().raise!.ropes).toHaveLength(2);
    const until = work().raise!.until;
    as(o.host, WICK, (x) => ((x.p.gold = 1000), x.playerDie('a boar')));
    await o.host.leave(BRYN);
    dusk(90);
    expect(g().now).toBeGreaterThan((idx + 1) * SEASON_LEN);
    expect([work().idx, work().raised, !!work().raise]).toEqual([idx, 0, true]);
    run(until + 12 - g().now);
    expect([work().idx, work().raised]).toEqual([idx + 1, 0]);
    expect(own(WICK)).toMatchObject({ idx, marks: ROPE_MARKS });
    expect(as(o.host, WICK, (x) => x.p.gold)).toBe(900);
    expect(g().s.works!.owed).toEqual([[bryn, idx, ROPE_MARKS]]);
    await o.host.join(BRYN, 'Bryn');
    run(8);
    expect(own(BRYN)).toMatchObject({ idx, marks: ROPE_MARKS });
    expect(g().s.works!.owed).toBeUndefined();
  }, 170_000);

  it('goods for two stages: one goes up at this Dusk, the other at the very next, with nobody calling', async () => {
    await evening();
    Object.assign(work(), { pts: [200, 200, 200, 60], ready: 2, next: g().now });
    dusk(RAISE_LEN + 30);
    expect([work().raise, work().raised, work().ready]).toEqual([undefined, 1, 2]);
    run(30);
    expect([work().raise, work().raised]).toEqual([undefined, 1]);
    // (the wall clock goes on to 40 s before the Dusk that follows)
    zero = g().now + 40 - DAY_CYCLE_MS / 1000;
    run(45);
    expect(work().raise).toBeDefined();
    run(RAISE_LEN + 10);
    expect([work().raise, work().raised]).toEqual([undefined, 2]);
  }, 170_000);

  it('stopped through the end of it: it ends as the server starts, nothing lost', async () => {
    await evening();
    await o.host.join(WICK, 'Wick');
    at(WICK);
    run(1);
    op(WICK, 'callCrew');
    dusk(150);
    await o.close();
    zero -= 600; // (ten minutes went by on the wall clock while it was off; the realm's own time stood still)
    await boot();
    await o.host.join(WICK, 'Wick');
    run(130);
    expect([work().raise, work().raised, marks(WICK)]).toEqual([undefined, 1, ROPE_MARKS]);
    expect(crew()).toEqual([]);
  }, 170_000);

  it("a page's view: no other player's ref, the other's rope, the crew hauling, nothing more once it is over", async () => {
    await evening();
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    at(WICK);
    at(BRYN, 1);
    run(1);
    const quiet = pageOf(WICK);
    quiet.frames(30);
    expect(ropersOf(quiet.page)).toEqual([]);
    op(BRYN, 'callCrew');
    dusk(80);
    at(WICK);
    at(BRYN, 1);
    op(BRYN, 'takeRope');
    // (a cold arrival: this page has seen nothing before)
    const p = pageOf(WICK);
    p.frames(40);
    expect(seasonSite(p.page)).toEqual(seasonSite(g()));
    expect(haulSpots(p.page)).toEqual(haulSpots(g()));
    expect(p.texts.join('\n')).not.toContain(BRYN);
    const seen = raising(p.page)!;
    expect([seen.at, seen.until, seen.ropes]).toEqual([work().raise!.at, work().raise!.until, []]);
    expect(ropersOf(p.page).map((a) => a.name)).toEqual(['Bryn']);
    const far = new Map<string, number>();
    for (let i = 0; i < 60; i++) {
      p.frames(1);
      seen.crew.forEach((id, k) => {
        const a = p.page.sim.byId(id)!;
        const s = crewSpot(p.page, k)!;
        far.set(id, Math.max(far.get(id) ?? 0, Math.hypot(a.x - s.x, a.y - s.y)));
      });
    }
    for (const [id, d] of far) expect(d, id).toBeGreaterThan(0.1);
    for (const [id, d] of far) expect(d, id).toBeLessThan(1.2);
    // the window says no word of a festival, a season's end or what the realm keeps shut
    expect(seasonWorkHtml(p.page)).not.toMatch(CLOSED_TALK);
    // Bryn walks off: the rope is let go on Wick's page
    at(BRYN, 0, 20);
    p.frames(5);
    expect(ropersOf(p.page)).toEqual([]);
    dusk(RAISE_LEN + 20);
    p.frames(10);
    expect(raising(p.page)).toBeNull();
    expect(p.texts.slice(-3).join('\n')).not.toContain('"raise"');
  }, 170_000);
});

describe('the site of the realm', () => {
  it('is safe ground, and a newcomer of level 3 is on the ropes from the first to the last, unhurt, as is the crew', async () => {
    await evening();
    await o.host.join(WICK, 'Wick');
    as(o.host, WICK, (x) => void (x.p.xp.combat = xpForLevel(3)));
    for (const h of haulSpots(g())) expect(g().world.safeAt(Math.floor(h.x), Math.floor(h.y)), `${h.x},${h.y}`).toBe(true);
    let hurt = 0;
    const hit = g().hurtPlayer.bind(g());
    g().hurtPlayer = (...a) => (hurt++, hit(...a));
    at(WICK);
    run(1);
    expect(op(WICK, 'callCrew').err).toBeNull();
    dusk(8);
    at(WICK);
    expect(work().raise!.ropes).toEqual([g().players.get(WICK)!.ref]);
    const ids = [g().players.get(WICK)!.ref, ...work().raise!.crew];
    expect(ids.length).toBeGreaterThan(1);
    while (work().raise) {
      run(1);
      const on = g().monsters.find((m) => !m.dead && m.target && ids.includes(String(m.target)));
      expect(on && `${on.name} on ${on.target}`).toBeUndefined();
    }
    expect([hurt, marks(WICK)]).toEqual([0, ROPE_MARKS]);
  }, 170_000);
});

describe('what the realm says of it', () => {
  it('no line is about something the realm keeps shut, or counts down to the end of a season', async () => {
    const said: string[] = [...Object.values(SEASON_CHAT).flat(), ...Object.values(SEASON_WORK_DESC), ...Object.values(SEASON_REFUSED).flatMap((v) => Object.values(v))];
    for (const def of SEASON_WORKS) {
      said.push(SEASON_SAID.begun(def, true, true), SEASON_SAID.crowned(def, 'Wick'), SEASON_SAID.story(def, true, 'Wick'), SEASON_SAID.story(def, false), seasonSiteLabel(def));
      for (const n of [1, 2, 3]) said.push(SEASON_SAID.ready(def, n, 'Wick'), SEASON_SAID.raised(def, n));
    }
    for (const s of said) expect(s).not.toMatch(CLOSED_TALK);
    // and on the realm itself, a work beginning and its window
    await evening();
    await o.host.join(WICK, 'Wick');
    at(WICK);
    run(2);
    const html = as(o.host, WICK, (x) => seasonWorkHtml(x));
    expect(html.length).toBeGreaterThan(100);
    expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/season ends|until the season|days? left|festival/i);
    expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(CLOSED_TALK);
  }, 120_000);
});
