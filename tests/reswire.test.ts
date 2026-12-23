// What QA's tests of the residents (qa_residents.test.ts) leave open of the same defects: a difference that names every part
// of the town, what else may be gone from `gs`, and the answers on their way while a snapshot comes.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { takeGs, townChange } from '../src/game/realm/wire';
import { DUSK_AT } from '../src/game/realm/townsfolk';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { realmDay } from '../src/game/ruins';
import { migrate } from '../src/game/save';
import { townWire, type TownWire } from '../src/game/townkit';
import { markGive, newTown } from '../src/game/townwork';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { echoAnswers } from '../src/net/opecho';
import { RealmView, bindGame } from '../src/net/realmview';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const row = (id: number) => ({ id, t: 1, kind: 'gave' as const, at: 'pot', what: 'fish_minnow', who: ['Wick'] });
const snap = (k: number, gs: unknown) => copy({ t: 'snap', d: { k, time: 1, me: { full: { inv: [] }, x: 1, y: 1, hp: 1 }, ents: [], loot: [], w: {}, n: [], gs } }) as never;

describe('the town on the wire', () => {
  const grounds = { bar_iron: [] };
  const gather: [number, number] = [1, 2]; // (what reads as before is the same object: townview.ts)
  const was: TownWire = { beasts: [['a', 1]], pot: [1, []], marks: [['gate', 1, 0, []]], heads: 1, news: [], fair: { hide: 1 }, gather, grounds };
  const all: TownWire = { beasts: [['a', 0]], pot: [2, []], marks: [['gate', 2, 0, []]], heads: 2, news: [row(1)], fair: { hide: 2 }, gather, grounds };

  it('a difference that names every part keeps the ones it does not (the grounds, a gathering that goes on)', () => {
    const gs: Record<string, unknown> = {};
    takeGs(gs, copy({ town: was }));
    takeGs(gs, copy({ town: townChange(was, all)! }));
    expect(gs.town).toEqual(copy(all));
  });

  it('one part less, and the difference is one: the parts it does not name are not sent again', () => {
    const now = { ...all, heads: was.heads };
    const c = townChange(was, now)!;
    expect(Object.keys(c).sort()).toEqual(['beasts', 'fair', 'marks', 'news', 'pot']);
    const gs: Record<string, unknown> = {};
    takeGs(gs, copy({ town: was }));
    takeGs(gs, copy({ town: c }));
    expect(gs.town).toEqual(copy(now));
  });
});

describe('a mark made whole, and a server started again at Dusk', () => {
  const cfg = harnessRealm();
  const CYCLE = DAY_CYCLE_MS / 1000;
  /** A realm two minutes before a Dusk; `restart(s, save)`: shut for `s` seconds (its own clock stands still), its save as `save` leaves it. */
  const realm = () => {
    let wall = (20_000 + DUSK_AT) * DAY_CYCLE_MS - 120_000;
    let g: Game;
    const start = (state: Game['s']) => {
      g = new Game(state, 7, cfg, buildHarnessWorld(cfg));
      g.wallClock = () => wall;
      prepareTown(g);
      townTick(g);
    };
    const state = harnessState('Probe', 7);
    state.time = 86_400 * 41 + 3 * 3600;
    state.town = newTown();
    start(state);
    return {
      go: (s: number) => {
        for (const left = [s]; left[0] > 0; left[0] -= 2) (wall += 2000), (g.s.time += 2), townTick(g);
        return townWire(g).gather;
      },
      mend: () => markGive(g.s.town!, 'gate', 1000, 'Wick', false, realmDay(g.now)),
      restart: (s: number, save: (m: any) => void = () => {}) => {
        wall += s * 1000;
        const raw = copy(g.s);
        save(raw.town!.marks.gate);
        start(migrate(raw));
        return townWire(g).gather;
      },
      told: () => JSON.stringify(townWire(g)),
    };
  };

  it('finished before it: they stand there, and stay however long the server was down', () => {
    const r = realm();
    r.mend();
    expect(r.go(60)).toBeUndefined();
    const at = r.go(90);
    expect(at).toBeDefined();
    expect(r.restart(1)).toEqual(at);
    // (finished a minute and a half before the Dusk: shut for longer than that)
    expect(r.restart(150)).toEqual(at);
    expect(r.told()).not.toContain('dusk');
  }, 60_000);

  it('finished during it: nobody goes there before the next, restarted or not', () => {
    const r = realm();
    expect(r.go(150)).toBeUndefined();
    r.mend();
    expect(r.go(4)).toBeUndefined();
    expect(r.restart(1)).toBeUndefined();
    expect(r.restart(60)).toBeUndefined();
    expect(r.go(CYCLE)).toBeDefined();
  }, 60_000);

  it('a save that does not say, or says nonsense: not before the next Dusk', () => {
    for (const bad of [undefined, null, 'x', -1, 1.5, 1e300, {}]) {
      const raw = copy(harnessState('Probe', 7)) as any;
      raw.town = { ...newTown(), marks: { gate: { pts: 48, first: 3, names: [], npc: 0, dusk: bad } } };
      expect(migrate(raw).town!.marks.gate, String(bad)).not.toHaveProperty('dusk');
    }
    const r = realm();
    r.mend();
    expect(r.go(150)).toBeDefined();
    expect(r.restart(1, (m) => delete m.dusk)).toBeUndefined();
    expect(r.go(CYCLE)).toBeDefined();
  }, 60_000);
});

describe('a page and its snapshots', () => {
  it('a croft the realm no longer has is gone from the page too; without one ever told, nothing is touched', () => {
    const g = new Game(harnessState('Probe', 7), 7, harnessRealm());
    const view = new RealmView();
    bindGame(g, view, { send: () => {} });
    const full = copy(g.p);
    const tell = (k: number, gs: unknown) => {
      const m = snap(k, gs) as { d: { me: { full: unknown } } };
      m.d.me.full = copy(full);
      view.apply(m as never);
    };
    tell(1, { homestead: { at: 1, lv: {}, store: {}, ready: {}, visits: 0 } });
    expect(g.s.homestead).toBeDefined();
    tell(2, {});
    expect(g.s.homestead).toBeUndefined();
    tell(3, {});
    expect(g.s.homestead).toBeUndefined();
  });

  it('an op sent while a snapshot was on its way still gets its answer', () => {
    const view = new RealmView();
    const heard: unknown[][] = [];
    echoAnswers({ emit: (...a: unknown[]) => void heard.push(a) } as never, view);
    view.pend(4, 'townBelt');
    view.apply(snap(1, {}));
    view.apply({ t: 'ack', d: { s: 4, ok: true } } as never);
    expect(heard).toEqual([['op', 'townBelt', true, undefined, undefined, 0]]);
    // (a connection that ended takes them with it)
    view.pend(5, 'townBelt');
    view.unanswered();
    expect(view.pending.size).toBe(0);
  });

  it('a lost one counts for nobody, a newer one for the older', () => {
    const view = new RealmView();
    const left: unknown[] = [];
    echoAnswers({ emit: (...a: unknown[]) => void left.push(a[5]) } as never, view);
    for (const s of [1, 2, 3, 4]) view.pend(s, s === 3 ? 'potEat' : 'markGive');
    view.apply({ t: 'ack', d: { s: 2, ok: false, err: 'busy' } } as never);
    view.apply({ t: 'ack', d: { s: 4, ok: true } } as never);
    expect(left).toEqual([1, 0]);
  });
});
