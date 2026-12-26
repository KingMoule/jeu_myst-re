// The Three-Door Sett and the Miscounted Row on the realm's host, two players at them: ops as the server runs them, what
// a page reads of its own day, a death, a day turned with the beast up, full bags, a restart, adventurers standing by.
import { describe, expect, it, vi } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { mine, refOf } from '../src/game/actor';
import { landAct, landCard } from '../src/game/firstlands';
import { Game, type Monster } from '../src/game/game';
import { bagSize } from '../src/game/inventory';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import type { AgentState } from '../src/game/state';
import { type Folk, startFolk } from '../src/game/realm/folk';
import { RUIN_DAY } from '../src/game/ruins';
import { WAKE_STAY, wokenAt } from '../src/game/wild/wake';
import { oddCairn } from '../src/game/wildplaces/row';
import { settRooms, type SettRoom } from '../src/game/wildplaces/sett';
import type { PlacesSave } from '../src/game/places';
import { RealmView, bindGame } from '../src/net/realmview';
import { type Hand, both, bryn, o, realm, restart, tick, wick } from './landkit';
import { viewer } from './s36-kit';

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

realm('hm-woken-');

type PlaceId = 'wl_sett' | 'wl_row';
const PLACES: readonly PlaceId[] = ['wl_sett', 'wl_row'];
const secs = (n: number, each?: () => void) => {
  for (let i = 0; i < n * o.host.hz; i++) (each?.(), tick());
};
const game = () => o.host.game;
const loose = () => game().monsters.filter((m) => m.woken && !m.dead);
/** Both by the place, whole, of its level, their day new. */
function stage(id: PlaceId, cl = 60) {
  for (const h of both) {
    h.me((g) => {
      g.p.xp.combat = xpForLevel(cl);
      g.recalc();
      g.invuln = 0;
      delete mine(g).places;
    });
  }
  beside(id);
  game().monsters.length = 0;
  tick();
}
function beside(id: PlaceId, who: readonly Hand[] = both) {
  for (const h of who) {
    const p = h.me((g) => g.world.placeSpot!(id, true)!);
    h.put(p.x + 0.5, p.y + 1.5);
  }
  for (let i = 0; i < 60 && !game().world.places.some((s) => String(s.id) === id); i++) tick();
}
const door = (h: Hand, room: SettRoom) => h.me((g) => `door${settRooms(g).indexOf(room) + 1}`);
const wakes = (h: Hand, id: PlaceId) => (id === 'wl_sett' ? door(h, 'tenant') : h.me((g) => `cairn${oddCairn(g) + 1}`));
const spent = (h: Hand, id: PlaceId) => h.me((g) => mine(g).places?.d[id] !== undefined);
const press = (h: Hand, id: PlaceId, act: string) => o.host.op(h.pid, 'landAct', [id, act]);

const seen = new WeakSet<object>();
/** An adventurer of this level live by a beast, and after it. */
function atWork(m: Monster, level: number) {
  const g = game();
  if (!g.sim.folk) startFolk(g, 4);
  const f = g.sim.folk as Folk;
  const a = g.s.agents.find((q) => !g.sim.rt.get(q.id)?.target)!;
  a.xp.combat = xpForLevel(level);
  g.sim.rt.delete(a.id);
  a.x = m.x + 1;
  a.y = m.y + 2;
  g.sim.setOnline(a, true);
  a.quitAt = 1e12;
  g.sim.grid.move(a);
  const b = f.body(a) ?? (f as unknown as { errand(a: AgentState): object }).errand(a);
  f.bodies.set(a.id, b as never);
  Object.assign(b, { act: 'fight', phase: 'work', until: 1e12, way: [], x: a.x, y: a.y, live: true, yields: '', deaths: a.deaths, wait: 0, stuck: 0 });
  const rt = g.sim.runtimeOf(a);
  Object.assign(rt, { path: [], target: m, node: null });
  a.hp = rt.stats.maxHp;
}

describe.each(PLACES)('%s on the host', (id) => {
  it('a page works out for its player the very card the server acts on', () => {
    stage(id);
    for (const h of both) {
      const view = new RealmView();
      view.apply({ t: 'snap', d: JSON.parse(JSON.stringify(viewer(o.host, h.pid).snap())) });
      const cfg = harnessRealm();
      const state = harnessState(view.player!.name);
      state.player = view.player!;
      state.time = view.time;
      const page = new Game(state, undefined, cfg, buildHarnessWorld(cfg, HARNESS_START, view.sites.plan as never));
      bindGame(page, view, { send: () => {} });
      expect(landCard(page, id)).toEqual(h.me((g) => landCard(g, id)));
    }
  });

  it('both press in one tick: one beast, and the second is told and keeps the day', () => {
    stage(id);
    expect(press(wick, id, wakes(wick, id)).err).toBeNull();
    const no = press(bryn, id, wakes(bryn, id));
    expect(no.err).toBeTruthy();
    expect(no.msg).toBe(bryn.me((g) => landCard(g, id)!.acts[0].why));
    expect([spent(wick, id), spent(bryn, id), loose().length]).toEqual([true, false, 1]);
    tick(5);
    const m = wokenAt(game(), id)!;
    secs(3);
    wick.me((g) => g.hitMonster(m, 1e9, refOf(g)));
    expect(m.dead).toBe(true);
    beside(id);
    expect(press(bryn, id, wakes(bryn, id)).err).toBeNull();
    expect(loose().length).toBe(1);
    expect(o.errors).toEqual([]);
  });

  it('the day turns with it up: still the one beast, and a new day once it is gone', () => {
    stage(id);
    expect(press(wick, id, wakes(wick, id)).err).toBeNull();
    const m = wokenAt(game(), id)!;
    game().s.time += RUIN_DAY;
    tick();
    // (its stay ran out with the hour set on by hand, unless somebody is at it: they are)
    expect(m.dead).toBe(false);
    for (const h of both) expect(press(h, id, wakes(h, id)).err).toBeTruthy();
    expect(loose()).toEqual([m]);
    wick.me((g) => g.hitMonster(m, 1e9, refOf(g)));
    secs(3);
    wick.me((g) => !m.dead && g.hitMonster(m, 1e9, refOf(g)));
    expect(m.dead).toBe(true);
    beside(id);
    expect(press(wick, id, wakes(wick, id)).err).toBeNull();
    expect(o.errors).toEqual([]);
  });

  it('it kills whoever called it up: they wake in town, it goes, and the day stays spent', () => {
    stage(id);
    bryn.put(20.5, 20.5);
    expect(press(wick, id, wakes(wick, id)).err).toBeNull();
    const m = wokenAt(game(), id)!;
    const off = () => wick.me((g) => Math.hypot(g.p.x - m.homeX, g.p.y - m.homeY));
    for (let i = 0; i < 60 * o.host.hz && off() < 20; i++) {
      m.hp = m.maxHp;
      wick.me((g) => (g.p.hp = Math.min(g.p.hp, 5)));
      tick();
    }
    expect(off()).toBeGreaterThan(20);
    secs(WAKE_STAY + 3);
    expect(m.dead || !game().monsters.includes(m)).toBe(true);
    expect(loose()).toEqual([]);
    expect(spent(wick, id)).toBe(true);
    beside(id);
    expect(press(wick, id, wakes(wick, id)).err).toBeTruthy();
    expect(o.errors).toEqual([]);
  });

  it('the server starts again with it up: gone, unpaid, the day spent, the other one free to call theirs', async () => {
    stage(id);
    expect(press(wick, id, wakes(wick, id)).err).toBeNull();
    secs(3);
    await restart();
    tick(5);
    expect(loose()).toEqual([]);
    beside(id);
    expect([spent(wick, id), spent(bryn, id)]).toEqual([true, false]);
    expect(press(wick, id, wakes(wick, id)).err).toBeTruthy();
    expect(press(bryn, id, wakes(bryn, id)).err).toBeNull();
    expect(loose().length).toBe(1);
    expect(o.errors).toEqual([]);
  }, 60_000);

  // (45 is under what they dare at the Row: they leave it be)
  it.each([99, 45])('an adventurer (level %i) goes for it: it ends one way or another, and the other player\'s own day is free', (level) => {
    stage(id);
    expect(press(wick, id, wakes(wick, id)).err).toBeNull();
    const m = wokenAt(game(), id)!;
    // (both players in sight of it, out of its fight)
    let [px, py] = [m.homeX, m.homeY];
    for (let d = 18; d < 30 && !(game().world.walkable(Math.floor(px), Math.floor(py)) && px !== m.homeX); d++) [px, py] = [m.homeX + d, m.homeY];
    for (const h of both) h.put(px, py);
    atWork(m, level);
    let shouts = 0;
    for (let i = 0; i < 300 * o.host.hz && !m.dead; i++) {
      for (const h of both) h.me((g) => (g.invuln = 9));
      tick();
      for (const f of game().floaters) if (f.text === 'cornered!' && !seen.has(f)) (seen.add(f), shouts++);
    }
    expect([m.dead, shouts < 10]).toEqual([true, true]);
    expect(loose()).toEqual([]);
    tick(5);
    beside(id);
    expect(press(bryn, id, wakes(bryn, id)).err).toBeNull();
    expect(o.errors).toEqual([]);
  }, 60_000);
});

it('the hoard with full bags waits in the mailbox, for both of them', () => {
  stage('wl_sett');
  for (const h of both) {
    const [had, got] = h.me((g) => {
      for (let i = 0; i < bagSize(g.p.inv); i++) g.p.inv[i] = { kind: 'mat', id: 'ore_copper', qty: 999 };
      const goods = () => JSON.stringify([g.p.inv.filter((e) => e?.kind === 'mat' && e.id !== 'ore_copper'), mine(g).mailbox?.mats]);
      return [goods(), goods];
    });
    expect(press(h, 'wl_sett', door(h, 'hoard')).err).toBeNull();
    expect(h.me(got)).not.toBe(had);
  }
  for (const h of both) h.me((g) => g.p.inv.fill(null));
  expect(o.errors).toEqual([]);
});

it("a place's state from before, or damaged, does not stand in the way", () => {
  stage('wl_sett');
  for (const places of [undefined, { found: ['gw_cairn'], seen: ['gw_cairn'], d: {}, stones: 2 }, { found: ['wl_sett'], seen: [], d: { wl_sett: 1 }, stones: 0 }]) {
    wick.me((g) => {
      if (places) mine(g).places = structuredClone(places) as PlacesSave;
      else delete mine(g).places;
      expect(landAct(g, 'wl_sett', door(wick, 'empty'))).toBe(true);
      expect(mine(g).places!.found).toContain('wl_sett');
    });
  }
});
