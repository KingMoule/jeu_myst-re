// The crew of the season's work (docs/design/works2.md 3.4; src/game/raising.ts, src/render/raisinglooks.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { dist } from '../src/core/util';
import { CALL_REST, RAISE_EVERY, RAISE_LEN, ROPE_MARKS, SITE_RANGE, crewSize } from '../src/data/seasonwork';
import { xpForLevel } from '../src/data/skills';
import { applyElite } from '../src/game/elites';
import { refOf } from '../src/game/actor';
import { Game } from '../src/game/game';
import { campNight } from '../src/game/roadcamps';
import { CREW_NEAR, HEAVE, RAISE_REF, SETTLE, callCrew, canCall, crewThere, haulSpots, heave, hoisted, raising, raisingCall, raisingTick, takeRope } from '../src/game/raising';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { SeasonWorkSave } from '../src/game/seasonsave';
import { FEST_LEN, SEASON_LEN } from '../src/game/seasons';
import type { AgentState } from '../src/game/state';
import { ensureWorks } from '../src/game/works';
import { seasonSite } from '../src/game/worksite';
import { DAY_CYCLE_MS } from '../src/render/daylight';

/** A game's dice start from the wall clock (game.ts and sim.ts `r`): pinned here, so what fails on one machine fails on all. */
function pin(seed: number) {
  const r = new RNG(seed);
  vi.spyOn(Math, 'random').mockImplementation(() => r.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_797_000_000_000 + seed * 7919);
}
beforeEach(() => pin(4242));
afterEach(() => vi.restoreAllMocks());

const H = 3600;
const DT = 1 / 15;
const work = (g: Game) => g.s.works!.season!;
const run = (g: Game, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += DT) {
    g.update(DT);
    each?.();
  }
};
/** A solo realm some minutes into its life, everyone at their own affairs, the player by the site; `over` on a work with stage 1 waiting. */
function staged(over: Partial<SeasonWorkSave> = {}, warm = 600): Game {
  const s = newGame('Tester', 4242);
  s.time = SEASON_LEN + FEST_LEN + 100;
  const g = new Game(s);
  ensureWorks(g.s).season = { idx: 1, at: g.now, pts: [90, 60, 80, 90], ready: 1, raised: 0, chest: 0, next: g.now + 90 * H, lastRaise: 0, ...over };
  toSite(g);
  run(g, warm);
  toSite(g);
  return g;
}
function toSite(g: Game, off = 3) {
  const s = seasonSite(g)!;
  [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5 + off];
  g.path = [];
  g.action = null;
}
const crew = (g: Game): AgentState[] => work(g).raise!.crew.map((id) => g.sim.byId(id)!);
const away = (g: Game, a: AgentState) => dist(a.x, a.y, seasonSite(g)!.x + 0.5, seasonSite(g)!.y + 0.5);
/** Lets the raising run out. */
const runOut = (g: Game) => run(g, work(g).raise!.until - g.now + 6);

describe('a raising: when', () => {
  it('stands where it is seen: nothing tall stands in the row before the site (a herb or a bush is low), and most of the ropes have room', () => {
    const g = staged({}, 0);
    const s = seasonSite(g)!;
    for (let y = s.y - 2; y <= s.y + 2; y++)
      for (let x = s.x - 2; x <= s.x + 2; x++) {
        expect(g.world.walkable(x, y), `${x},${y}`).toBe(true);
        const tall = [...g.world.nodes.filter((n) => y <= s.y + 1 || !n.def.id.startsWith('herb_')), ...g.world.decor.filter((d) => y <= s.y || (d.kind !== 'bush' && d.kind !== 'flower'))];
        expect(tall.some((n) => Math.floor(n.x) === x && Math.floor(n.y) === y), `${x},${y}`).toBe(false);
      }
    expect(haulSpots(g).length).toBeGreaterThanOrEqual(crewSize(21000));
  });

  it('stands on calm ground: no hunter, camp or warren has the ropes in reach, and nothing starts a fight at any of them', () => {
    const g = staged({}, 0);
    const s = seasonSite(g)!;
    const stray = 3 * Math.SQRT2;
    for (const q of g.world.spawners) if (q.def.aggro > 0) expect(dist(q.x, q.y, s.x, s.y), `${q.def.id} ${q.x},${q.y}`).toBeGreaterThanOrEqual(stray + Math.max(4, q.def.aggro) + 4);
    for (const c of [...g.world.camps, ...g.world.warrens]) expect(dist(c.x, c.y, s.x, s.y)).toBeGreaterThan(stray + 5 + 4);
    for (const h of haulSpots(g)) expect(g.quietGround(h.x, h.y), `${h.x},${h.y}`).toBe(true);
  });

  it.each([1, 2, 3, 4, 5])('a newcomer of level 3 hauls through a whole one by day and by night, unhurt, with the crew (dice %i)', (dice) => {
    pin(dice);
    const s = newGame('Tester', dice);
    s.time = SEASON_LEN + FEST_LEN + 100;
    const g = new Game(s);
    g.p.xp.combat = xpForLevel(3);
    let hurt = 0;
    const hit = g.hurtPlayer.bind(g);
    g.hurtPlayer = (...a) => (hurt++, hit(...a));
    for (const dark of [false, true]) {
      ensureWorks(g.s).season = { idx: 1, at: g.now, pts: [90, 60, 80, 90], ready: 1, raised: 0, chest: 0, next: g.now + 90 * H, lastRaise: 0 };
      // (the light goes by the wall clock: it runs on from noon, or from the depth of the night)
      const t0 = g.now;
      g.wallClock = () => DAY_CYCLE_MS * (1_000_000 + (dark ? 0.85 : 0.35)) + (g.now - t0) * 1000;
      expect(campNight(g.wallClock())).toBe(dark);
      toSite(g);
      run(g, 60);
      // the worst of luck: three grazing beasts stand by the site, and they and all others about have risen as elites
      const at = seasonSite(g)!;
      const far = (m: { x: number; y: number }) => dist(m.x, m.y, at.x, at.y);
      const beasts = g.monsters.filter((m) => !m.dead && !m.elite && !(m.def.aggro > 0)).sort((a, b) => far(a) - far(b));
      const ring = [[-5, 2], [5, 2], [0, 6], [-4, 4], [4, 4]].filter(([dx, dy]) => g.world.walkable(at.x + dx, at.y + dy));
      expect([beasts.length >= 3, ring.length >= 3]).toEqual([true, true]);
      for (let i = 0; i < 3; i++) (beasts[i].x = at.x + ring[i][0] + 0.5), (beasts[i].y = at.y + ring[i][1] + 0.5);
      const grazers = beasts.filter((m) => far(m) < 14);
      for (const m of grazers) applyElite(m, ['frenzied'], 'Test');
      toSite(g, 1);
      expect([callCrew(g), takeRope(g)]).toEqual(['ok', 'ok']);
      run(g, 5); // (to their place on the rope)
      hurt = 0;
      const { x, y } = g.p;
      // (others may hunt a boar close by; nothing turns on a hand at the ropes)
      run(g, work(g).raise!.until - g.now - 1, () => {
        const on = g.monsters.find((m) => !m.dead && (m.target === refOf(g) || work(g).raise!.crew.some((id) => m.target === id && g.sim.byId(id)!.task.ref === RAISE_REF)));
        if (on) throw new Error(`${on.name} on ${on.target}`);
      });
      expect([hurt, g.p.x, g.p.y]).toEqual([0, x, y]);
      // (a realm a minute old may have nobody free at the call itself: those near by come as they end a task)
      expect(crewThere(g, raising(g)!).length).toBeGreaterThan(1);
      run(g, 8);
      expect(work(g).raised).toBe(1);
    }
  }, 120_000);

  it('may be called for gold or for a stage that waits, by one who stands there, once an hour', () => {
    const g = staged({ ready: 0, pts: [0, 0, 0, 0] }, 0);
    expect(canCall(g)).toEqual({ ok: false, why: 'empty', wait: 0 });
    expect(callCrew(g)).toBe('empty');
    work(g).chest = 499;
    expect(canCall(g).ok).toBe(false);
    work(g).chest = 500;
    expect(canCall(g)).toEqual({ ok: true, why: null, wait: 0 });
    Object.assign(work(g), { chest: 0, ready: 1 });
    expect(canCall(g).ok).toBe(true);
    toSite(g, 30);
    expect(callCrew(g)).toBe('range');
    toSite(g);
    expect(callCrew(g)).toBe('ok');
    expect(callCrew(g)).toBe('raising');
    expect(work(g)).toMatchObject({ chest: 0, lastRaise: g.now, next: g.now + RAISE_EVERY });
    runOut(g);
    expect(work(g).raise).toBeUndefined();
    work(g).chest = 900;
    expect(canCall(g)).toMatchObject({ ok: false, why: 'rest' });
    expect(canCall(g).wait).toBeGreaterThan(CALL_REST - RAISE_LEN - 60);
    g.s.time += CALL_REST;
    expect(canCall(g).ok).toBe(true);
    delete ensureWorks(g.s).season;
    expect(canCall(g).why).toBe('none');
  });

  it('comes by itself when due, with nobody by; with nothing to raise it is put off', () => {
    const g = staged();
    toSite(g, 40);
    work(g).next = g.now;
    run(g, 6);
    expect(raising(g)).not.toBeNull();
    runOut(g);
    expect(work(g)).toMatchObject({ raised: 1 });
    Object.assign(work(g), { chest: 0, pts: [0, 0, 0, 0], ready: 1, next: g.now });
    run(g, 6);
    expect(work(g).raise).toBeUndefined();
    expect(work(g).next).toBeGreaterThan(g.now + RAISE_EVERY - 20);
  });
});

describe('a raising: the crew', () => {
  it('drops what it does and walks over from where it stands, hauls on one beat, and goes back', () => {
    const g = staged({ chest: 21000 });
    const before = new Map(g.s.agents.map((a) => [a.id, { x: a.x, y: a.y, kind: a.task.kind, until: a.task.until }]));
    expect(callCrew(g)).toBe('ok');
    const them = crew(g);
    expect(them.length).toBe(crewSize(21000));
    // nobody was moved: they walk
    for (const a of them) expect([a.x, a.y]).toEqual([before.get(a.id)!.x, before.get(a.id)!.y]);
    let jump = 0;
    const last = new Map(them.map((a) => [a.id, [a.x, a.y]]));
    let highest = 0;
    let least = 1;
    run(g, 150, () => {
      const r = raising(g)!;
      for (const a of them) {
        const p = last.get(a.id)!;
        jump = Math.max(jump, dist(a.x, a.y, p[0], p[1]));
        last.set(a.id, [a.x, a.y]);
      }
      if (g.now - r.at > 100) (highest = Math.max(highest, heave(r, g.now))), (least = Math.min(least, heave(r, g.now)));
    });
    expect(jump).toBeLessThan(0.6);
    expect([highest > 0.98, least < 0.02]).toEqual([true, true]);
    const there = crewThere(g, raising(g)!);
    expect(there.length).toBeGreaterThanOrEqual(them.length - 1);
    // each on a place of their own, facing the work
    const spots = haulSpots(g);
    for (const a of there) {
      const s = spots[work(g).raise!.crew.indexOf(a.id)];
      expect(dist(a.x, a.y, s.x, s.y)).toBeLessThan(0.6);
      expect(g.sim.rt.get(a.id)!.path[0]).toEqual([seasonSite(g)!.x, seasonSite(g)!.y]);
    }
    expect(new Set(there.map((a) => `${Math.floor(a.x * 2)},${Math.floor(a.y * 2)}`)).size).toBe(there.length);
    const said: string[] = [];
    g.on('chat', (c: { from?: string; text: string }) => said.push(c.text));
    runOut(g);
    expect(work(g).raised).toBe(1);
    run(g, 20);
    for (const a of them) expect(a.task.ref).not.toBe(RAISE_REF);
    // who had time left at it is at it again
    const back = them.filter((a) => before.get(a.id)!.until - (g.now - RAISE_LEN) > 120);
    if (back.length) expect(back.some((a) => a.task.kind === before.get(a.id)!.kind)).toBe(true);
    expect(there.some((a) => a.deeds?.some((d) => /Hauled on the ropes/.test(d.text)))).toBe(true);
  });

  it('tears nobody from a fight, a rift, a trade, a bench or a delve, and takes the nearest', () => {
    const g = staged({ chest: 60000 });
    const live = g.sim.livePool();
    const busy = live.filter((a) => a.task.kind !== 'idle').slice(0, 5);
    const kinds = ['rift', 'trade', 'craft', 'return'] as const;
    busy.slice(0, 4).forEach((a, i) => {
      a.task = { kind: kinds[i], until: g.now + 900 } as AgentState['task'];
      toSiteOf(g, a);
    });
    const foe = g.monsters.find((m) => !m.dead)!;
    const fighter = busy[4];
    fighter.task = { kind: 'fight', until: g.now + 900 } as AgentState['task'];
    g.sim.rt.get(fighter.id)!.target = foe;
    toSiteOf(g, fighter);
    expect(callCrew(g)).toBe('ok');
    const ids = work(g).raise!.crew;
    for (const a of busy) expect(ids).not.toContain(a.id);
    expect(fighter.task.kind).toBe('fight');
    expect(ids.length).toBeGreaterThan(3);
    const d = crew(g).map((a) => away(g, a));
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it('where few are free at the call, others come as they end what they do', () => {
    const g = staged({ chest: 21000 });
    const held = g.sim.livePool().filter((a) => a.online);
    held.forEach((a) => (a.task = { ...a.task, ref: a.task.ref ?? 'elsewhere' }));
    expect(callCrew(g)).toBe('ok');
    expect(work(g).raise!.crew).toEqual([]);
    held.forEach((a) => (a.task = { kind: 'idle', until: 0 }));
    run(g, 60);
    const n = work(g).raise!.crew.length;
    expect(n).toBeGreaterThan(3);
    expect(n).toBeLessThanOrEqual(crewSize(21000));
    expect(new Set(work(g).raise!.crew).size).toBe(n);
  });

  it('is not held up by one who falls, one who leaves, one with no way there', () => {
    const g = staged({ chest: 21000 });
    callCrew(g);
    const [dead, gone, stuck] = crew(g);
    const until = work(g).raise!.until;
    const walk = g.sim.walk.bind(g.sim);
    g.sim.walk = (a, x, y) => (a === stuck ? false : walk(a, x, y));
    g.sim.rt.get(stuck.id)!.path = [];
    [stuck.x, stuck.y] = [seasonSite(g)!.x + 0.5, seasonSite(g)!.y + 14.5];
    gone.online = false;
    dead.hp = 0;
    run(g, until - g.now - 6);
    expect(stuck.task.ref).not.toBe(RAISE_REF);
    expect(raisingCall(g, stuck)).toBe(false);
    const there = crewThere(g, work(g).raise!).map((a) => a.id);
    expect(there).not.toContain(stuck.id);
    expect(there).not.toContain(gone.id);
    expect(there.length).toBeGreaterThan(3);
    run(g, 12);
    expect(work(g)).toMatchObject({ raised: 1 });
    expect(work(g).raise).toBeUndefined();
  });
});

describe('a raising: the player', () => {
  it('takes a rope with one click and no goods, once, and is paid at the end wherever they are', () => {
    const g = staged();
    expect(takeRope(g)).toBe('none');
    callCrew(g);
    toSite(g, SITE_RANGE + 6);
    expect(takeRope(g)).toBe('range');
    toSite(g);
    const at = seasonSite(g)!;
    expect(g.useSite(at.x + 0.5, at.y + 0.5)).toBe(true);
    run(g, 3);
    expect(work(g).raise!.ropes).toEqual(['player']);
    expect(takeRope(g)).toBe('had');
    // (the click walked them into the work: they hold the loose end before it)
    run(g, 5);
    expect(g.p.y - at.y).toBeGreaterThan(2);
    expect(dist(g.p.x, g.p.y, at.x + 0.5, at.y + 0.5)).toBeLessThan(SITE_RANGE);
    const marks = () => g.s.works!.own?.marks ?? 0;
    const had = marks();
    toSite(g, 40);
    runOut(g);
    expect(marks() - had).toBe(ROPE_MARKS);
  });

  it('a game saved in the middle of one goes on with it, and one that ran out while shut is ended', () => {
    const g = staged({ chest: 12000 });
    callCrew(g);
    takeRope(g);
    run(g, 60);
    const load = () => new Game(migrate(JSON.parse(saveJson(g.s))));
    const on = load();
    expect(work(on).raise).toEqual(work(g).raise);
    run(on, 60);
    expect(crewThere(on, raising(on)!).length).toBeGreaterThan(2);
    runOut(on);
    expect(work(on)).toMatchObject({ raised: 1 });
    run(on, 12);
    expect(on.s.agents.filter((a) => a.task.ref === RAISE_REF)).toEqual([]);
    const late = load();
    late.s.time += 2 * H;
    raisingTick(late, false);
    expect(work(late).raise).toBeUndefined();
    expect(work(late).raised).toBe(1);
  });

  it('in their absence it is held and over at once, with a crew and no word', () => {
    const g = staged({}, 0);
    g.sim.catchUp(H); // (a realm awake: in its first minutes only a few are about)
    Object.assign(work(g), { chest: 12000, next: g.now, ready: Math.max(1, work(g).ready), raised: 0 });
    // (read as they are written: a deed list keeps the last eight, and three hours of trade push this one out)
    const hands = new Set<string>();
    const record = g.sim.recordDeed.bind(g.sim);
    g.sim.recordDeed = (a, text) => (/Hauled on the ropes/.test(text) && hands.add(a.id), record(a, text));
    g.sim.catchUp(3 * H);
    expect(work(g).raise).toBeUndefined();
    expect(work(g).raised).toBeGreaterThanOrEqual(1);
    expect(hands.size).toBeGreaterThanOrEqual(crewSize(12000));
    expect(g.s.agents.filter((a) => a.task.ref === RAISE_REF)).toEqual([]);
  });
});

describe('a raising: the beat', () => {
  it('starts once they have gathered, and the course only climbs', () => {
    const r = { at: 1000, until: 1000 + RAISE_LEN, crew: [], ropes: [] };
    expect([heave(r, 1000 + SETTLE - 1), hoisted(r, 1000 + SETTLE - 1)]).toEqual([0, 0]);
    let h = 0;
    for (let t = 1000; t <= r.until; t += 0.1) {
      expect(hoisted(r, t)).toBeGreaterThanOrEqual(h - 1e-9);
      h = hoisted(r, t);
      expect(heave(r, t)).toBeGreaterThanOrEqual(0);
    }
    expect(h).toBe(1);
    expect(heave(r, 1000 + SETTLE + HEAVE * 0.45)).toBe(1);
    expect(CREW_NEAR).toBeGreaterThan(4.4);
  });

  it('realm: the call puts a name down for Dusk, once, and holds nothing', () => {
    const cfg = harnessRealm();
    const g = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
    expect(g.chunked).toBe(true);
    ensureWorks(g.s).season = { idx: 1, at: g.now, pts: [150, 150, 150, 150], ready: 1, raised: 0, chest: 0, next: g.now, lastRaise: 0 };
    toSite(g);
    expect(callCrew(g)).toBe('ok');
    expect(work(g).called).toEqual([g.actor.ref]);
    expect(canCall(g)).toMatchObject({ ok: false, why: 'down' });
    raisingTick(g, false);
    expect(work(g).raise).toBeUndefined();
    expect(callCrew(g)).toBe('down');
  });
});

function toSiteOf(g: Game, a: AgentState) {
  const s = seasonSite(g)!;
  [a.x, a.y] = [s.x + 0.5, s.y + 4.5];
}
