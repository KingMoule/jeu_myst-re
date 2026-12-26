// QA scenarios of the Toll-Keeper's Hut and its quest (v0.268.0) on the server's realm, two players: the warning before its
// ground, full bags at the sill, the day turning, leaving and dying with a mark out, old saves, the haul walked for real.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HUT } from '../src/data/firstlands';
import { xpForLevel } from '../src/data/skills';
import { mine } from '../src/game/actor';
import { landCard } from '../src/game/firstlands';
import { HUT_WARN, hutBoard, hutMark } from '../src/game/firstlands/hut';
import { GOAL_ORDER } from '../src/game/goals';
import { markerTarget, shownMarker } from '../src/game/goaltarget';
import { mailboxOf } from '../src/game/mail';
import { TOWN_SENDER } from '../src/game/parcels';
import { ensurePlaces, placesTick } from '../src/game/places';
import { untilNextDay } from '../src/game/ruins';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { townWire } from '../src/game/townkit';
import { type Hand, begin, both, bryn, claims, hour, o, realm, restart, steps, tick, wick } from './landkit';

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
realm('hm-qahut-');

const id = 'q_one_gold_down';
const hut = (h: Hand, act: string) => h.land('fl_hut', act).err;
const mark = (h: Hand) => h.me(hutMark);
const site = () => wick.me((g) => g.world.placeSpot!('fl_hut', true)!);
const why = (h: Hand, act: string) => h.me((g) => landCard(g, 'fl_hut')!.acts.find((a) => a.act === act)?.why);
const kills = (h: Hand, n: number) => expect(h.hunt('wolf', n, 'fl_hut', 200)).toBe(n);
/** What this player is told while `fn` runs. */
function hear(h: Hand, fn: () => void): string[] {
  const g = o.host.game;
  const out: string[] = [];
  const me = h.me((x) => x.actor.ref);
  let on = true;
  for (const ev of ['toast', 'system']) g.on(ev, (t: unknown) => void (on && g.actor.ref === me && out.push(String(t))));
  g.on('chat', (m: { text?: string }) => void (on && g.actor.ref === me && m?.text && out.push(m.text)));
  fn();
  on = false;
  return out;
}
const clear = () => {
  hour('Day');
  for (const h of both)
    h.me((g) => {
      g.p.inv.fill(null);
      g.p.gold = 100;
      g.p.quests = undefined;
      g.p.xp.combat = xpForLevel(14);
      delete mine(g).places;
    });
};
beforeEach(clear);

describe('the ground before the hut', () => {
  const from = (h: Hand, tiles: number, level: number) => {
    const s = site();
    // (awake first, then on the trail)
    h.put(s.x + 0.5, s.y + 60);
    h.me((g) => void (g.p.xp.combat = xpForLevel(level)));
    return hear(h, () => {
      h.put(s.x + 0.5 - tiles, s.y + 0.5);
      for (let i = 0; i < 4; i++) (tick(), (o.host.game.monsters.length = 0), h.me((g) => placesTick(g, true)));
    }).filter((t) => /Hard ground ahead/.test(t));
  };
  it('warns a low level on the trail, before any beast of it has seen them, and once', () => {
    expect(HUT_WARN.tiles).toBeGreaterThanOrEqual(20);
    expect(from(wick, 40, 3)).toEqual([]);
    expect(from(wick, 22, 3)).toEqual([expect.stringContaining('Lv 5-14, and you are Lv 3')]);
    // back and forth: not again for a while; then again
    expect(from(wick, 22, 3)).toEqual([]);
    o.host.game.s.time += HUT_WARN.again + 1;
    expect(from(wick, 22, 3)).toHaveLength(1);
  });
  it('who walks up is warned with the first bite still far off, and who stops there is left alone', async () => {
    const s = site();
    const walk = (stop: boolean) => {
      wick.put(s.x - 40 + 0.5, s.y + 0.5);
      wick.me((g) => ((g.p.xp.combat = xpForLevel(3)), (g.p.hp = g.stats.maxHp)));
      o.host.game.s.time += HUT_WARN.again + 1;
      let said = -1;
      let bitten = -1;
      const told = hear(wick, () => {
        wick.me((g) => void (g.path = g.world.findPath(Math.floor(g.p.x), Math.floor(g.p.y), s.x - 2, s.y) ?? []));
        for (let i = 0; i < 600 && bitten < 0; i++) {
          tick();
          const at = wick.me((g) => ({ hp: g.p.hp, max: g.stats.maxHp, d: Math.hypot(g.p.x - s.x, g.p.y - s.y), n: g.now, left: g.path.length }));
          if (said < 0 && at.d <= HUT_WARN.tiles - 0.5) {
            said = i;
            if (stop) wick.me((g) => void (g.path = []));
          }
          if (at.hp < at.max) bitten = i;
        }
      });
      return { said, bitten, told: told.filter((t) => /Hard ground/.test(t)).length };
    };
    // (a fresh host: the case above emptied that ground)
    await restart();
    const on = walk(false);
    const off = walk(true);
    expect([on.told, off.told]).toEqual([1, 1]);
    // twenty ticks a second: three seconds of notice at the least, and half a minute untouched where they stopped
    expect(on.bitten, JSON.stringify(on)).toBeGreaterThan(on.said + 60);
    expect(off.bitten).toBe(-1);
  });
  it('says nothing to who can stand there, nor to the one beside them', () => {
    const s = site();
    wick.put(s.x + 90, s.y);
    expect(from(bryn, 22, 60)).toEqual([]);
    expect(from(bryn, 22, HUT_WARN.below)).toEqual([]);
    expect(from(bryn, 22, HUT_WARN.below - 1)).toHaveLength(1);
  });
});

describe('the mark', () => {
  it('gold of exactly 1 pays, 0 and a fraction do not', () => {
    wick.me((g) => void (g.p.gold = 1));
    expect([hut(wick, 'out'), wick.me((g) => g.p.gold), mark(wick)]).toEqual([null, 0, { at: 'out', kills: 0 }]);
    for (const gold of [0, 0.99]) {
      bryn.me((g) => void (g.p.gold = gold));
      expect([hut(bryn, 'out'), bryn.me((g) => g.p.gold), mark(bryn).at]).toEqual(['refused', gold, 'none']);
    }
  });

  it('the day turns while it is out: it stays, it comes back, it pays that day, and the next day again', async () => {
    const g = o.host.game;
    expect(hut(wick, 'out')).toBeNull();
    kills(wick, 3);
    g.s.time += untilNextDay(g.now) + 1;
    expect(mark(wick)).toEqual({ at: 'out', kills: 3 });
    kills(wick, 2);
    expect([hut(wick, 'back'), wick.has(HUT.gives.id)]).toEqual([null, HUT.gives.qty]);
    expect(why(wick, 'out')).toMatch(/tomorrow/);
    // the day's rest is kept over a restart of the realm, and ends with the day
    await restart();
    expect(why(wick, 'out')).toMatch(/tomorrow/);
    o.host.game.s.time += untilNextDay(o.host.game.now) + 1;
    expect([why(wick, 'out'), hut(wick, 'out')]).toEqual([undefined, null]);
    kills(wick, 5);
    expect([hut(wick, 'back'), wick.has(HUT.gives.id)]).toEqual([null, HUT.gives.qty * 2]);
  });

  it('leaving with it out keeps it; the other one\'s kills and deaths are not theirs', async () => {
    const board = wick.me(hutBoard);
    for (const h of both) expect(hut(h, 'out')).toBeNull();
    kills(wick, 2);
    expect([mark(wick), mark(bryn)]).toEqual([{ at: 'out', kills: 2 }, { at: 'out', kills: 0 }]);
    await o.host.leave(wick.pid);
    bryn.me((g) => g.playerDie('a wolf'));
    tick(5);
    await o.host.join(wick.pid, 'Wick');
    expect([mark(wick), mark(bryn).at]).toEqual([{ at: 'out', kills: 2 }, 'struck']);
    expect(wick.me(hutBoard)).toEqual({ out: board.out + 2, back: board.back });
    // struck, then out and in again: still struck, still one gold for a new one, and no second line for a second death
    await o.host.leave(bryn.pid);
    await o.host.join(bryn.pid, 'Bryn');
    expect(mark(bryn).at).toBe('struck');
    bryn.me((g) => g.playerDie('a wolf'));
    expect([hut(bryn, 'out'), mark(bryn)]).toEqual([null, { at: 'out', kills: 0 }]);
  });

  it('full bags at the sill: the tonics wait in the mailbox, and that is said', () => {
    expect(hut(wick, 'out')).toBeNull();
    kills(wick, 5);
    wick.me((g) => {
      for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'mat', id: 'log_oak', qty: 99_999 } as never;
    });
    const box = () => wick.me((g) => mailboxOf(g).mats[HUT.gives.id] ?? 0);
    const had = box();
    const told = hear(wick, () => expect(hut(wick, 'back')).toBeNull());
    expect([box() - had, wick.has(HUT.gives.id)]).toEqual([HUT.gives.qty, 0]);
    expect(told.join('\n')).toMatch(/bags are full.*mailbox/);
  });

  it('an old save: no places, or damaged ones, and a player far over the level', () => {
    wick.me((g) => void (g.p.xp.combat = xpForLevel(60)));
    for (const bad of [undefined, { found: [], seen: [], d: {}, stones: 0 }, { found: [], seen: [], d: { fl_hut: 'x' }, stones: 0, n: { fl_hut: -4 } }, { found: [], seen: [], d: {}, stones: 0, n: { fl_hut: 1e9 } }]) {
      wick.me((g) => {
        if (bad) (mine(g) as { places?: unknown }).places = structuredClone(bad);
        else delete mine(g).places;
        if (bad) ensurePlaces(mine(g));
      });
      expect([hut(wick, 'out'), mark(wick)]).toEqual([null, { at: 'out', kills: 0 }]);
    }
    kills(wick, 5);
    expect(hut(wick, 'back')).toBeNull();
    // the realm's counts of an older version, or broken ones
    const g = o.host.game;
    for (const toll of [undefined, { out: -1, back: 2 }, { out: 3 }]) {
      (g.s.places as { toll?: unknown }).toll = toll;
      ensurePlaces(g.s);
      expect(wick.me(hutBoard)).toEqual(HUT.chalked);
    }
  });
});

describe('the quest', () => {
  it('its marker leads to the hut from the town, while that ground sleeps', () => {
    begin(id);
    const s = site();
    const g = o.host.game;
    for (const h of both) h.put(s.x - 420, s.y);
    for (let i = 0; i < 400 && g.world.places.some((p) => p.id === 'fl_hut'); i++) tick();
    expect(g.world.places.some((p) => p.id === 'fl_hut'), 'the hut sleeps').toBe(false);
    wick.me((x) => {
      x.p.quests!.pin = id;
      x.p.goalsDone = GOAL_ORDER.map((q) => q.id); // (the guided path comes before any pin)
      for (const i of [0, 3, 5]) {
        x.p.quests!.a[id].s = i;
        const spec = shownMarker(x)?.spec;
        expect(spec, `step ${i}`).toBeTruthy();
        const to = markerTarget(x, spec!)!;
        expect(to, `step ${i}`).toBeTruthy();
        expect(Math.hypot(to!.x - s.x, to!.y - s.y), `step ${i}: ${JSON.stringify([spec, to])}`).toBeLessThan(3);
      }
    });
    expect(g.world.places.some((p) => p.id === 'fl_hut'), 'and sleeps on').toBe(false);
  });

  it('bandits and snagroots in any mix, as the step says', () => {
    begin(id);
    wick.me((g) => void Object.assign(g.p.quests!.a[id], { s: 2, c: 0 }));
    expect(wick.hunt('snagroot', 4, 'fl_hut', 250)).toBe(4);
    expect(wick.hunt('bandit', 3, 'fl_hut', 250)).toBe(3);
    expect(wick.s(id)).toBe(2);
    expect(wick.hunt('bandit', 1, 'fl_hut', 250)).toBe(1);
    expect(wick.s(id)).toBe(3);
  });

  it('the parcel to Hollin Cross is walked for real, then the taper and the claim', async () => {
    begin(id);
    for (const h of both) h.me((g) => void Object.assign(g.p.quests!.a[id], { s: 4, c: 0 }));
    prepareTown(o.host.game); // (a test's host leaves the open lands unread)
    const second = () => ((o.host.game.s.time += 1), wick.me((g) => townTick(g)));
    for (const h of both) {
      h.by('courier');
      second();
      // (Kit's own button for the town's bag that the quest asks for)
      expect(h.op('parcelTake', 0, 'hollin_cross').err).toBeNull();
      expect(o.host.game.s.town!.parcels!.filter((p) => p.to === 'hollin_cross' && p.by === TOWN_SENDER)).toHaveLength(1);
      // (it is not carried until it is there)
      second();
      expect(h.s(id)).toBe(4);
      const post = h.me((g) => townWire(g).posts!.find((p) => p[0] === 'hollin_cross')!);
      h.put(post[2], post[3]);
      o.host.game.monsters.length = 0;
      second();
      tick(3);
      expect(h.s(id), 'delivered').toBe(5);
    }
    hour('Night', 1);
    for (const h of both) (h.give('gift_taper', 1), expect([hut(h, 'taper'), h.has('gift_taper')]).toEqual([null, 0]));
    steps(id, 6, 6);
    await restart();
    hour('Night', 1);
    for (const h of both) expect(h.press('gate_wardens', id)).toBeNull();
    claims(id);
  });
});
