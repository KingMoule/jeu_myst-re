// The town saved, sent and shown at the server's hour (docs/design/town/people.md §7, ticket P9).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FAIR_MATS, MARK_IDS, MARKS, POT_TAKES, TOWNSFOLK, TOWNSFOLK_HUB, TOWN_BODIES } from '../src/data/townsfolk';
import type { XY } from '../src/data/towns/types';
import { Game } from '../src/game/game';
import { CHUNK } from '../src/game/realm/chunk';
import { BigWorld, realm2Realm } from '../src/game/realm/bigworld';
import { HARNESS_START, RealmGameWorld, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmPlan } from '../src/game/realm/plan';
import { cellBlocks, townOf } from '../src/game/realm/town';
import { DAWN_AT, DUSK_AT, NIGHT_AT, whereIs } from '../src/game/realm/townsfolk';
import { DUSK_LEAD_MS, makeTownWire, prepareTown, townTick } from '../src/game/realm/townview';
import { MIRROR_EVERY, PROTO, ViewEncoder, takeGs } from '../src/game/realm/wire';
import { migrate, newGame, saveJson } from '../src/game/save';
import { SEASON_LEN, currentSeason, seasonAt } from '../src/game/seasons';
import { parcelBar, parcelTake, sendParcel } from '../src/game/parcels';
import { realmDay } from '../src/game/ruins';
import { noteGiver } from '../src/game/supper';
import { talliesLeft } from '../src/game/tally';
import { BOWL, NEWS_KEEP, NEWS_LIFE, PARCEL_LIFE, POT_FULL, SLATE_NAMES, SUPPER_READ, residentsTown, setTownWire, townWire, type MarkSave, type NewsKind, type NewsRow, type TownSave, type TownWire } from '../src/game/townkit';
import { markGive, newTown, potEat, potGive } from '../src/game/townwork';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { RealmView, bindGame, clickIntent } from '../src/net/realmview';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { addMat, countMat } from '../src/game/inventory';
import { peopled } from './r2live-kit';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import type { RealmHost } from '../server/realm';
import { BRYN, CLOCK, WICK, as, doc, layOut, open, v1, viewer } from './s36-kit';

/** Something the pot takes. */
const MEAL = POT_TAKES[0];
/** The town as it is drawn (its cells). */
const drawn = townOf(TOWNSFOLK_HUB)!;
const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-town-'))), dirs[dirs.length - 1]);
afterEach(() => void vi.restoreAllMocks());
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const seconds = (h: RealmHost, n: number) => {
  for (let i = 0; i < n * h.hz; i++) h.tick();
};
/** The bodies hold the news (realm/folk.ts): a realm without adventurers has none, so one without the caps stands in. */
const withNews = (g: Game) => {
  const folk = {
    news: [] as NewsRow[],
    tell(kind: NewsKind, at: string, what: string, who: string[], n?: number) {
      const row: NewsRow = { id: (folk.news[folk.news.length - 1]?.id ?? 0) + 1, t: g.now, kind, at, what, who };
      if (n !== undefined) row.n = n;
      folk.news = [...folk.news, row].slice(-NEWS_KEEP);
      return true;
    },
  };
  Object.defineProperty(g.sim, 'folk', { configurable: true, value: folk });
  return folk;
};

describe('the save', () => {
  it('an old realm save loads, runs, tells the town, and is saved back without a `town` until something is given', async () => {
    const home = dir();
    await layOut(home, v1());
    const o = await open(home);
    await o.host.join(WICK);
    // (two minutes' ticks, and a Dusk begins and has its names read in them: wear, prices, an evening nobody gave for)
    const dusk = (Math.floor(CLOCK / DAY_CYCLE_MS) + DUSK_AT) * DAY_CYCLE_MS;
    const from = o.host.game.now;
    o.host.game.wallClock = () => dusk - 30_000 + (o.host.game.now - from) * 1000;
    seconds(o.host, 130);
    expect(townWire(o.host.game).supper).toEqual({ at: Math.floor(from + 30), look: 0, names: [] });
    expect(townWire(o.host.game).marks.map((m) => m[1])).toEqual(MARK_IDS.map((id) => MARKS[id].start));
    await o.host.save('test');
    const read = async () => (await o.storage.readDoc(doc('state')))!.doc as any;
    expect('town' in (await read()).world).toBe(false);
    expect('town' in ((await o.storage.readDoc(doc(`players/${WICK}`)))!.doc as any).character).toBe(false);
    potGive((o.host.game.s.town ??= newTown()), MEAL, 3, 'Wick');
    seconds(o.host, 2);
    await o.host.save('test');
    expect((await read()).world.town.pot.by).toEqual(['Wick']);
    expect(townWire(o.host.game).pot[1]).toEqual(['Wick']);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it("a restart keeps the pot, the marks, their names, the fair prices and a player's bowl", async () => {
    const home = dir();
    await layOut(home, v1());
    let o = await open(home);
    await o.host.join(WICK);
    const town = (o.host.game.s.town = newTown());
    potGive(town, MEAL, 60, 'Wick');
    markGive(town, 'gate', 7, 'Wick', false, 3);
    markGive(town, 'lamps', 1000, 'Bryn', false, 3);
    town.fair = { [FAIR_MATS[0]]: 6.25 };
    as(o.host, WICK, (g) => expect(potEat(town, (g.p.town ??= {}), 3)).toBe('ok'));
    const was = copy(town);
    await o.close();
    o = await open(home);
    expect(o.host.game.s.town).toEqual(was);
    await o.host.join(WICK);
    expect(as(o.host, WICK, (g) => g.p.town)).toEqual({ bowl: 3 });
    o.host.tick();
    expect(townWire(o.host.game).marks.find((m) => m[0] === 'gate')![3]).toEqual(['Wick']);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it('a damaged record is mended, never thrown; a sound one is left as it was', () => {
    const load = (town: unknown, mine?: unknown) => {
      const s = newGame('Probe', 7) as any;
      if (town !== undefined) s.town = town;
      if (mine !== undefined) s.player.town = mine;
      return migrate(JSON.parse(JSON.stringify(s)));
    };
    const full = newTown();
    potGive(full, MEAL, 9, 'Wick');
    for (const id of MARK_IDS) for (let k = 0; k < 24; k++) markGive(full, id, 24 - k > 12 ? 2 : 1, `Name Nr ${k}`, false, 8);
    full.day = 9;
    full.fair = Object.fromEntries(FAIR_MATS.map((m) => [m, 7.123456789012345]));
    expect(load(full).town).toEqual(copy(full));
    expect(load(undefined)).not.toHaveProperty('town');
    for (const bad of [null, 5, 'x', [], [1]]) expect(load(bad)).not.toHaveProperty('town');
    expect(load({}).town).toEqual(newTown());
    const junk: unknown[] = [null, -1, 1e99, 'x', [], {}, [null], [['a']], [[1, 2]], { gate: null }, { gate: { pts: 'x', names: 4, npc: null, first: null } }, { pts: null, by: [1, 'a', 'a', null] }];
    for (const k of ['pot', 'marks', 'day', 'fair'] as (keyof TownSave)[])
      for (const v of junk) {
        const t = load({ ...full, [k]: v }).town!;
        expect(t.pot.pts >= 0 && t.pot.pts <= POT_FULL && t.pot.by.every((x) => typeof x === 'string')).toBe(true);
        for (const id of MARK_IDS) {
          const m: MarkSave = t.marks[id];
          expect(m.pts >= 0 && m.pts <= MARKS[id].whole && m.npc >= 0 && Array.isArray(m.names)).toBe(true);
        }
        expect(Number.isInteger(t.day) && t.day >= -1 && Object.values(t.fair).every((x) => x > 0)).toBe(true);
      }
    // (whole once is whole once: a mended gate with a broken date is not a broken gate)
    expect(load({ marks: { gate: { pts: 'x', first: null } } }).town!.marks.gate).toMatchObject({ first: 0, pts: MARKS.gate.whole / 3 });
    expect([load(undefined, 5), load(undefined, { bowl: 'x' }), load(undefined, { bowl: 4 })].map((s) => s.player.town)).toEqual([undefined, {}, { bowl: 4 }]);
  });

  it('a tally whose day is damaged comes back with none waiting, and the next on the day after', () => {
    for (const day of [undefined, null, 'x', -1, 2.5]) {
      const s = newGame('Probe', 7) as any;
      s.time = 86_400 * 5 + 7;
      s.player.town = { bowl: 5, tally: { day, left: 2, run: { mob: 'boar', lv: 20, n: 12 } } };
      const back = migrate(copy(s));
      expect(back.player.town, String(day)).toEqual({ bowl: 5, tally: { day: 5, left: 0 } });
      const at = { p: back.player } as Game;
      expect([talliesLeft(at, s.time), talliesLeft(at, s.time + 86_400)]).toEqual([0, 1]);
    }
  });

  it('with every name the record can hold it stays small', () => {
    const t = newTown();
    potGive(t, MEAL, 40, 'Sixteen Letters.');
    for (const id of MARK_IDS) t.marks[id] = { pts: 13.333333333333334, first: 210, npc: 3.3333333333333335, names: Array.from({ length: 8 }, (_, i) => [`Sixteen Letter ${i}`, 12]) };
    t.pot.by = Array.from({ length: 5 }, (_, i) => `Sixteen Letter ${i}`);
    t.fair = Object.fromEntries(FAIR_MATS.map((m) => [m, 7.123456789012345]));
    expect(JSON.stringify(t).length).toBeLessThan(1500);
  });
});

describe('the wire', () => {
  /** The live realm's own land, its chunks made as they are asked for. */
  let g: Game;
  let big: BigWorld;
  beforeAll(() => {
    const cfg = realm2Realm();
    big = new BigWorld(new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }), cfg);
    const world = new RealmGameWorld(big, HARNESS_START);
    g = new Game(harnessState('Probe', 7), 7, cfg, world);
    g.wallClock = () => CLOCK;
    prepareTown(g);
  }, 120_000);

  it('every ground of a good holds it in a woven land, nearest by road first; Greyfell is in none', () => {
    const { plan } = big;
    const { grounds, haunts } = townWire(g) as Required<TownWire>;
    expect(Object.keys(grounds).length).toBeGreaterThan(12);
    for (const [mat, rows] of Object.entries(grounds)) {
      expect(rows.length).toBeLessThanOrEqual(3);
      expect(rows.map((r) => r[4])).toEqual(rows.map((r) => r[4]).sort((a, b) => a - b));
      for (const [name, x, y, band, road] of rows) {
        const d = plan.districts()[plan.districtAt(x, y)];
        expect([plan.regions()[d.region].woven, plan.regionName(d.region), d.pocket], `${mat} ${x},${y}`).toEqual([true, name, false]);
        expect(big.nodesIn(x, y, x + 1, y + 1).map((n) => n.def.yields)).toContain(mat);
        expect(band[0]).toBeLessThanOrEqual(band[1]);
        const hub = residentsTown(g)!;
        expect(road).toBeGreaterThan(Math.hypot(x - hub.x, y - hub.y) - 16);
      }
      expect(rows.map((r) => r[0])).not.toContain('Greyfell');
    }
    expect(JSON.stringify(grounds)).not.toMatch(/Greyfell/);
    // the beasts are the ones the open lands' own lairs hold
    expect(Object.keys(haunts).sort()).toEqual(townWire(g).beasts.map((b) => b[0]));
    for (const [id, [x, y, level]] of Object.entries(haunts)) {
      const cx = Math.floor(x / CHUNK) * CHUNK;
      const cy = Math.floor(y / CHUNK) * CHUNK;
      const s = big.spawnersIn(cx, cy, cx + CHUNK, cy + CHUNK).find((q) => q.def.id === id)!;
      expect([s.kind, s.x, s.y, s.level]).toEqual(['elite', x, y, level]);
    }
  });

  it('where a tally is hunted and where a parcel goes: told before the first tick, in open lands, nearest first', () => {
    const { hunts, posts } = townWire(g) as Required<TownWire>;
    // (the numbers of tests/townreach.test.ts, which reads every chunk of the plan)
    expect(Object.keys(hunts)).toHaveLength(22);
    expect(hunts.bandit[0]).toEqual(['Briarholt', 987, 1077, 21, 27, 465]);
    expect(posts.map((p) => [p[0], p[4], p[5]])).toEqual([
      ['hollin_cross', 388, 13], ['sallowmere', 676, 8], ['sallowmere_stockade', 890, 15], ['scorchwell', 912, 30], ['lampwrights_landing', 1224, 16], ['beaconhold', 1678, 24], ['gullwick', 1776, 24],
    ]);
    expect(JSON.stringify([hunts, posts])).not.toMatch(/Greyfell/);
    expect(JSON.stringify(hunts).length).toBeLessThan(4000);
  });

  it('a beast is up, fallen, then due back in its last ten minutes', () => {
    const world = g.world as unknown as RealmGameWorld;
    const [id, [x, y]] = Object.entries(townWire(g).haunts!)[0];
    const s = big.spawnersIn(Math.floor(x / CHUNK) * CHUNK, Math.floor(y / CHUNK) * CHUNK, Math.floor(x / CHUNK) * CHUNK + CHUNK, Math.floor(y / CHUNK) * CHUNK + CHUNK).find((q) => q.def.id === id)!;
    const state = () => makeTownWire(g).beasts.find((b) => b[0] === id)![1];
    expect(state()).toBe(1);
    world.restoredElites.set(s.idx, g.now + 1000);
    expect(state()).toBe(0);
    world.restoredElites.set(s.idx, g.now + 599);
    expect(state()).toBe(2);
    world.restoredElites.delete(s.idx);
    expect(state()).toBe(1);
  });

  it('frozen, one object until something changed, and then the parts that did not are the same ones', () => {
    const a = makeTownWire(g);
    expect(makeTownWire(g)).toBe(a);
    expect([a, a.pot, a.marks, a.marks[0], a.grounds].every(Object.isFrozen)).toBe(true);
    potGive((g.s.town = newTown()), MEAL, 1, 'Wick');
    const b = makeTownWire(g);
    expect(b).not.toBe(a);
    expect([b.marks === a.marks, b.grounds === a.grounds, b.pot === a.pot]).toEqual([true, true, false]);
    delete g.s.town;
  });

  it('gather: the well on a season\'s first Dusk; beside a mark on the day it was first made whole; else nowhere; all on open ground, settled before Dusk', () => {
    const town = residentsTown(g)!;
    const { meet } = town.plan;
    const from = g.s.time;
    const cycle = DAY_CYCLE_MS / 1000;
    // a season's start 300 s before a Dusk
    const start = (currentSeason(g).idx + 1) * SEASON_LEN;
    const dusk0 = (Math.floor(CLOCK / DAY_CYCLE_MS) + DUSK_AT) * DAY_CYCLE_MS;
    g.wallClock = () => dusk0 + (g.now - start - 300) * 1000;
    const told: [number, XY | undefined][] = [];
    const go = (t: number) => {
      g.s.time = t;
      townTick(g);
      told.push([Math.round(t - start), townWire(g).gather]);
      return townWire(g).gather;
    };
    expect(go(start + 100)).toBeUndefined();
    expect(go(start + 300 - DUSK_LEAD_MS / 1000 - 2)).toBeUndefined();
    expect(go(start + 300 - DUSK_LEAD_MS / 1000 + 1)).toEqual(meet.well);
    expect(go(start + 300 + cycle - 60)).toEqual(meet.well); // (kept until the next)
    expect(go(start + 300 + cycle)).toBeUndefined();
    const whole = (id: 'gate' | 'awnings' | 'lamps') => markGive((g.s.town ??= newTown()), id, 1000, 'Wick', false, Math.floor(g.now / 86400));
    const spots: XY[] = [meet.well];
    whole('gate');
    expect(go(start + 310 + cycle)).toBeUndefined(); // (a Dusk that has begun stays as it is)
    spots.push(go(start + 300 + 2 * cycle)!);
    expect(Math.hypot(spots[1][0] - 48, spots[1][1])).toBeLessThan(8);
    g.s.town = undefined;
    // the next realm day: nothing any more
    expect(go(start + 300 + 45 * cycle)).toBeUndefined();
    whole('awnings');
    expect(go(start + 300 + 46 * cycle)).toEqual(meet.cartmarket);
    spots.push(meet.cartmarket);
    g.s.town = undefined;
    // a course of the Waystone
    expect(go(start + 300 + 85 * cycle)).toBeUndefined();
    g.s.works = { laid: { wk_brindle_way: 40 }, marks: {} } as never;
    go(start + 310 + 85 * cycle);
    const yard = go(start + 300 + 86 * cycle)!;
    expect(yard).toBeDefined();
    spots.push(yard);
    for (const at of spots) {
      expect(cellBlocks(drawn.cell(at[0], at[1])), `${at}`).toBe(false);
      for (const { body } of TOWN_BODIES) {
        const w = whereIs(drawn, body.key, dusk0 + 4 * 60_000, 'greyrun', at);
        if (!w.home) expect(cellBlocks(drawn.cell(Math.floor(w.x + 0.5), Math.floor(w.y + 0.5)))).toBe(false);
      }
    }
    delete g.s.town;
    delete g.s.works;
    g.s.time = from;
    g.wallClock = () => CLOCK;
  });

  describe('slice B2 (ticket B2-3)', () => {
    const CYCLE = DAY_CYCLE_MS / 1000;
    const agent = () => ({ id: 'a1', name: 'Bram', gold: 5000, online: false, x: 0, y: 0 }) as never;
    /** The realm's state in a game started now, two minutes before a Dusk: its clocks go on together from there. */
    let wall0: number;
    let t0: number;
    const clocks = (q: Game) => void (q.wallClock = () => wall0 + (q.now - t0) * 1000);
    const start = (state: Game['s']) => {
      const cfg = realm2Realm();
      const q = new Game(state, 7, cfg, new RealmGameWorld(big, HARNESS_START));
      clocks(q);
      prepareTown(q);
      return q;
    };
    const fresh = () => {
      const state = harnessState('Probe', 7);
      state.time = t0 = 86_400 * 41 + 3 * 3600;
      wall0 = (20_000 + DUSK_AT) * DAY_CYCLE_MS - 120_000;
      return start(state);
    };
    const restart = (q: Game) => start(migrate(JSON.parse(saveJson(q.s))));
    /** To `s` seconds after the Dusk begins (before it: negative). */
    const go = (q: Game, s: number) => {
      while (q.now < t0 + 120 + s) (q.s.time = Math.min(q.now + 1, t0 + 120 + s)), townTick(q);
      return townWire(q).supper;
    };
    const hearth = (q: Game) => {
      const t = residentsTown(q)!;
      const door = t.plan.plots.find((p) => p.service === 'hearth')!.door!;
      [q.p.x, q.p.y] = [t.x + door[0] + 0.5, t.y + door[1] + 0.5];
    };

    it('a parcel: on the wire within a second, whoever carries it unnamed; a restart and a page just in know its hub; it is paid at the post by the tick; the last one gone, so is the part', () => {
      let q = fresh();
      townTick(q);
      expect(townWire(q)).not.toHaveProperty('parcels');
      // (one arrival in three has something to send)
      for (let k = 0; !q.s.town?.parcels && k < 40; k++) (q.s.time += 60), sendParcel(q, agent(), townWire(q).posts!);
      const row = q.s.town!.parcels![0];
      q.s.time += 1;
      townTick(q);
      expect(townWire(q).parcels).toEqual([[row.id, 'Bram', 'sallowmere', row.gold, Math.floor(row.at), 0, 0]]);
      // before any tick of a new start, and on a page from its snapshot alone
      q = restart(q);
      expect(parcelBar(q, townWire(q).parcels![0], q.now)).not.toBe('gone');
      const gs: Record<string, unknown> = {};
      takeGs(gs, copy((new ViewEncoder(q, () => ({}), {}, { mirror: () => ({ town: townWire(q) }) }).snap() as any).gs));
      const page = new Game(harnessState('Probe', 7), 7, harnessRealm(), new RealmGameWorld(big, HARNESS_START));
      page.p.xp = q.p.xp;
      setTownWire(page, gs.town as TownWire);
      expect(parcelBar(page, townWire(page).parcels![0], q.now)).toBe(parcelBar(q, townWire(q).parcels![0], q.now));
      vi.spyOn(q, 'level').mockReturnValue(30);
      expect(parcelTake(q, row.id)).toBe('ok');
      q.s.time += 1;
      townTick(q);
      expect(townWire(q).parcels![0][5]).toBe(1);
      expect(JSON.stringify(townWire(q).parcels)).not.toMatch(/player|p:/);
      const [, , x, y] = townWire(q).posts!.find((p) => p[0] === 'sallowmere')!;
      [q.p.x, q.p.y] = [x, y];
      const { gold } = q.p;
      q.s.time += 1;
      townTick(q);
      expect([q.p.gold - gold, q.s.town!.parcels]).toEqual([row.gold, []]);
      expect(townWire(q)).not.toHaveProperty('parcels');
    });

    it('the supper: not in the lead, held as the Dusk begins, read once a minute in, told until Night; the next Dusk another', () => {
      const q = fresh();
      const town = (q.s.town = newTown());
      town.pot.pts = 24 * BOWL;
      noteGiver(town, 'player', 'Probe');
      hearth(q);
      expect(go(q, -1)).toBeUndefined();
      expect(town.supper!.dusk).toBe(-1);
      expect(go(q, 0)).toEqual({ at: t0 + 120, look: 2, names: ['Probe'] });
      go(q, SUPPER_READ - 1);
      expect(q.p.town).toBeUndefined();
      expect(go(q, SUPPER_READ)).toBeDefined();
      expect([q.p.town!.bowl, town.pot.pts, town.supper!.givers]).toEqual([realmDay(q.now), 23 * BOWL, []]);
      // (a gift after the reading is the next supper's)
      noteGiver(town, 'player', 'Probe');
      expect(go(q, (NIGHT_AT - DUSK_AT) * CYCLE - 1)).toBeDefined();
      expect(town.supper!.givers).toHaveLength(1);
      expect(go(q, (NIGHT_AT - DUSK_AT) * CYCLE)).toBeUndefined();
      expect(go(q, CYCLE)).toEqual({ at: t0 + 120 + CYCLE, look: 1, names: ['Probe'] });
    });

    it('a restart in the first minute: held no second time, and read; one after the hour of the reading: not read, the givers wait for the next', () => {
      let q = fresh();
      q.s.town = newTown();
      q.s.town.pot.pts = 5 * BOWL;
      noteGiver(q.s.town, 'player', 'Probe');
      go(q, 10);
      q = restart(q);
      hearth(q);
      expect(go(q, 11)).toEqual({ at: t0 + 120, look: 1, names: [] }); // (told again, no name twice)
      expect(q.s.town!.supper!.givers).toHaveLength(1);
      go(q, SUPPER_READ);
      expect([q.p.town!.bowl, q.s.town!.supper!.givers]).toEqual([realmDay(q.now), []]);
      // (down from before the Dusk until after the reading)
      q = fresh();
      q.s.town = newTown();
      noteGiver(q.s.town, 'player', 'Probe');
      go(q, -10);
      q.s.time = t0 + 120 + SUPPER_READ + 5;
      q = restart(q);
      go(q, SUPPER_READ + 30);
      expect([townWire(q).supper!.look, q.s.town!.supper!.givers.length]).toEqual([0, 1]);
    });

    it('nobody ever gave: the evening is told, and the save still has no town', () => {
      const q = fresh();
      expect(go(q, 1)).toEqual({ at: t0 + 120, look: 0, names: [] });
      go(q, SUPPER_READ + 5);
      expect(q.s.town).toBeUndefined();
    });

    it('each of the three rests by itself: with one that throws the others go on', () => {
      const q = fresh();
      q.s.town = newTown();
      const thrown = () => {
        q.s.time += 1;
        try {
          townTick(q);
          return '';
        } catch (e) {
          return (e as Error).message;
        }
      };
      thrown();
      // the parcels: the wire tells of a gift all the same
      q.s.town.parcels = [{ id: 1, by: 'a99', name: 'Bram', to: 'sallowmere', gold: 64, at: q.now }];
      const spy = vi.spyOn(q.s.town.parcels!, 'slice').mockImplementation(() => {
        throw new Error('bad parcels');
      });
      expect(thrown()).toContain('bad parcels');
      potGive(q.s.town, MEAL, 1, 'Wick');
      expect(thrown()).toBe('');
      expect(townWire(q).pot[1]).toEqual(['Wick']);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
      for (let k = 0; k < 60; k++) thrown();
      // the wire: a parcel whose day is out goes back all the same
      q.s.town.parcels = [{ id: 1, by: 'a99', name: 'Bram', to: 'sallowmere', gold: 64, at: q.now - PARCEL_LIFE + 3 }];
      const { marks } = q.s.town;
      q.s.town.marks = null as never;
      expect(thrown()).not.toBe('');
      for (let k = 0; k < 4; k++) expect(thrown()).toBe('');
      expect(q.s.town.parcels).toEqual([]);
      q.s.town.marks = marks;
    });

    it('a mark tells who mended it last as a fifth part; the pot its slate, players of the day first; what did not change is the same object, and what the plan decides is in no later message', () => {
      const q = fresh();
      const town = (q.s.town = newTown());
      markGive(town, 'gate', 1, 'Bram', false, 41);
      for (let k = 0; k < 9; k++) potGive(town, MEAL, 1, `Name ${k}`);
      Object.assign(town.pot, { players: ['Wick'], day: realmDay(q.now) });
      townTick(q);
      const a = townWire(q);
      expect(a.marks.map((m) => [m[0], m.length, m[4]])).toEqual(MARK_IDS.map((id) => (id === 'gate' ? [id, 5, 'Bram'] : [id, 4, undefined])));
      expect([a.pot[1][0], a.pot[1].length]).toEqual(['Wick', SLATE_NAMES]);
      const enc = new ViewEncoder(q, () => ({}), {}, { mirror: () => ({ town: townWire(q) }) });
      expect(Object.keys((enc.snap() as any).gs.town)).toEqual(expect.arrayContaining(['hunts', 'posts', 'grounds', 'haunts']));
      let sent = '';
      for (let s = 0; s < 200; s++) {
        q.s.time += 1;
        if (s % 7 === 0) potGive(town, MEAL, 1, `Name ${s % 3}`);
        townTick(q);
        for (let k = 0; k < MIRROR_EVERY; k++) sent += JSON.stringify((enc.delta() as any).gs ?? '');
      }
      expect(sent).toMatch(/"pot".*"supper"/);
      expect(sent).not.toMatch(/"hunts"|"posts"|"grounds"|"haunts"/);
      const b = townWire(q);
      expect([b.hunts === a.hunts, b.posts === a.posts, b.marks === a.marks, b.pot === a.pot]).toEqual([true, true, true, false]);
    });

    it('160 adventurers, a minute of the realm round a Dusk: under 60 B/s a player', () => {
      const q = peopled(160);
      const dusk = (20_000 + DUSK_AT) * DAY_CYCLE_MS;
      const from = q.now;
      q.wallClock = () => dusk - 10_000 + (q.now - from) * 1000;
      prepareTown(q);
      const enc = new ViewEncoder(q, () => ({}), {}, { mirror: () => ({ town: townWire(q) }) });
      enc.snap();
      let bytes = 0;
      for (let k = 0; k < 60 * 10; k++) {
        q.update(0.1);
        townTick(q);
        const { gs } = enc.delta() as any;
        if (gs) bytes += JSON.stringify({ gs }).length;
      }
      expect(townWire(q).supper).toBeDefined();
      console.log(`gs.town among 160 adventurers: ${(bytes / 60).toFixed(1)} B/s a client`);
      expect(bytes / 60).toBeLessThan(60);
    }, 60_000);

    it('what its second costs', () => {
      const q = fresh();
      const town = (q.s.town = newTown());
      town.parcels = [1, 2, 3].map((id) => ({ id, by: `a${id}`, name: 'Sixteen Letter 1', to: 'gullwick', gold: 152, at: q.now }));
      const cost = (busy: boolean) => {
        const ms: number[] = [];
        for (let k = 0; k < 600; k++) {
          q.s.time += 1;
          if (busy) potGive(town, MEAL, 1, `Name ${k % 9}`);
          const a = performance.now();
          townTick(q);
          ms.push(performance.now() - a);
        }
        ms.sort((a, b) => a - b);
        return { median: ms[300], p99: ms[594], mean: ms.reduce((a, b) => a + b) / 600 };
      };
      const says = (c: ReturnType<typeof cost>) => `mean ${c.mean.toFixed(3)} ms, median ${c.median.toFixed(3)}, p99 ${c.p99.toFixed(3)}`;
      const [still, busy] = [cost(false), cost(true)];
      console.log(`the town's second: nothing new ${says(still)}; a gift every second ${says(busy)}`);
      expect(still.median).toBeLessThan(1);
      expect(busy.median).toBeLessThan(3);
    });
  });

  it('16 clients for ten busy minutes: under 60 B/s each; the same frozen object for all; every page ends with what the server tells', () => {
    const cfg = harnessRealm();
    const q = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
    q.wallClock = () => CLOCK + q.now * 1000;
    prepareTown(q);
    const folk = withNews(q);
    const town = (q.s.town = newTown());
    const pages = Array.from({ length: 16 }, () => {
      const enc = new ViewEncoder(q, () => ({}), {}, { mirror: () => ({ town: townWire(q) }) });
      const gs: Record<string, unknown> = {};
      const first = JSON.stringify((enc.snap() as any).gs);
      takeGs(gs, JSON.parse(first));
      return { enc, gs, first: first.length, bytes: 0 };
    });
    expect(pages[0].first).toBeLessThan(8000);
    const from = q.s.time;
    for (let s = 1; s <= 600; s++) {
      q.s.time = from + s;
      // busier than the design's hour (40 gifts, 3 crafts): a gift every ten seconds, a piece made every minute
      if (s % 10 === 0) {
        const who = `Sixteen Letter ${s % 7}`;
        if (s % 20) potGive(town, MEAL, 2, who);
        else markGive(town, 'awnings', 1, who, false, 1);
        folk.tell('gave', s % 20 ? 'pot' : 'awnings', MEAL, [who], 2);
      }
      // a parcel handed over, taken and brought every two minutes
      if (s % 120 === 10) (town.parcels ??= []).push({ id: s, by: 'a1', name: 'Sixteen Letter 5', to: 'lampwrights_landing', gold: 108, at: q.now });
      if (s % 120 === 50) town.parcels![0].who = 'p:3';
      if (s % 120 === 110) town.parcels!.shift();
      if (s % 60 === 5) folk.tell('craft', 'forge', 'Balanced Steel Hatchet of the Fen', ['Sixteen Letter 3']);
      townTick(q);
      const seen = new Set<string>();
      for (const p of pages) {
        let told: any;
        for (let k = 0; k < MIRROR_EVERY; k++) told = (p.enc.delta() as any).gs ?? told;
        const text = told ? JSON.stringify({ gs: told }) : '';
        seen.add(text);
        p.bytes += text.length;
        if (told) takeGs(p.gs, JSON.parse(text).gs);
      }
      expect(seen.size).toBe(1);
    }
    expect(folk.news.length).toBe(8);
    const rate = pages[0].bytes / 600;
    console.log(`gs.town: ${rate.toFixed(1)} B/s a client, ${pages[0].first} B in the snapshot`);
    for (const p of pages) {
      expect(p.bytes / 600).toBeLessThan(60);
      expect(p.gs.town).toEqual(copy(townWire(q)));
    }
    // the news go by themselves once they are old
    q.s.time += NEWS_LIFE + 60;
    townTick(q);
    expect(townWire(q).news).toEqual([]);
  }, 60_000);

  it("the day's wear: only while a player is in, said once by the realm, and a row of news", async () => {
    const o = await open(dir());
    const g = o.host.game;
    const folk = withNews(g);
    const town = (g.s.town = newTown());
    markGive(town, 'gate', 1000, 'Wick', false, 0);
    town.day = 0;
    town.marks.gate.pts = (MARKS.gate.whole * 2) / 3 + 0.1;
    g.s.time = 86400 * 3 + 5;
    townTick(g);
    expect([town.day, folk.news.length]).toEqual([0, 0]);
    await o.host.join(WICK, 'Wick');
    g.s.time += 60;
    townTick(g);
    expect(town.day).toBe(3);
    expect(folk.news.map((r) => [r.kind, r.at, r.what])).toEqual([['mark', 'gate', 'worn']]);
    expect(g.chat.filter((c) => c.kind === 'event' && /Bridge Gate/.test(c.text))).toHaveLength(1);
    expect(townWire(g).marks[0][2]).toBe(1);
    await o.close();
  }, 60_000);

  it('an error in it rests the town a minute, is said in the log, and the realm plays on', async () => {
    const o = await open(dir());
    const g = o.host.game;
    seconds(o.host, 1);
    const was = townWire(g);
    g.s.town = { pot: 5 } as never;
    seconds(o.host, 58);
    expect(o.lines.filter((l) => l.includes('the town:'))).toHaveLength(1);
    expect(townWire(g)).toBe(was);
    expect(o.host.state).toBe('running');
    delete g.s.town;
    potGive((g.s.town = newTown()), MEAL, 1, 'Wick');
    seconds(o.host, 61);
    expect(townWire(g).pot[1]).toEqual(['Wick']);
    await o.close();
  }, 60_000);

  it("no key names another player's bowl or bags; `gs.town` reaches `townWire(g)` on the page and never `g.s.town`", async () => {
    const o = await open(dir());
    const { host } = o;
    await host.join(WICK, 'Wick');
    await host.join(BRYN, 'Bryn');
    const town = (host.game.s.town = newTown());
    potGive(town, MEAL, 60, 'Bryn');
    as(host, BRYN, (g) => potEat(town, (g.p.town ??= {}), 7171));
    seconds(host, 2);
    const { wall, view, page } = pageOf(host, WICK);
    expect(wall).toBe(CLOCK);
    const sent = [JSON.stringify(view.snap())];
    const v = page.view;
    v.apply({ t: 'snap', d: JSON.parse(sent[0]) });
    const bound = page.bind();
    potGive(town, MEAL, 2, 'Wick');
    for (let k = 0; k < 40; k++) {
      const d = JSON.stringify(view.frame());
      sent.push(d);
      v.apply({ t: 'd', d: JSON.parse(d) });
    }
    for (const text of sent) expect(text).not.toMatch(/"bowl"|7171|"npc"/);
    expect(townWire(bound).pot).toEqual([Math.floor(town.pot.pts), ['Wick', 'Bryn']]);
    expect(copy(townWire(bound))).toEqual(copy(townWire(host.game)));
    expect(bound.s.town).toBeUndefined();
    expect(JSON.parse(saveJson(bound.s))).not.toHaveProperty('town');
    // (their own is theirs to see)
    as(host, WICK, (g) => ((g.p.town = { bowl: 7172 }), g.emit('inv')));
    for (let k = 0; k < 6; k++) v.apply({ t: 'd', d: copy(view.frame()) as never });
    expect(bound.p.town).toEqual({ bowl: 7172 });
    await o.close();
  }, 60_000);
});

/** Realm time when everybody is out and at work. */
const NOON = CLOCK + Math.round((((DAWN_AT + 0.3 - dayPhase(CLOCK)) % 1) + 1) % 1 * DAY_CYCLE_MS);

/** A page of `pid`'s: its view, told what the socket's welcome says, and its game. */
function pageOf(host: RealmHost, pid: string, travel: () => unknown = () => {}) {
  const wall = host.game.wallClock();
  travel();
  const view = new RealmView();
  view.apply({ t: 'welcome', d: { proto: PROTO, build: 'x', realm: { id: 'realm2', seed: 0, genVersion: 0 }, pid, hz: 20, sendHz: 10, time: host.game.now, wall } });
  const bind = () => {
    const cfg = host.config;
    const g = new Game(harnessState('Probe', cfg.seed), cfg.seed, cfg, buildHarnessWorld(cfg));
    bindGame(g, view, { send: () => {} } as never);
    view.onChange?.('snap');
    return g;
  };
  return { wall, view: viewer(host, pid), page: { view, bind } };
}

describe('the clock', () => {
  it('a page two hours wrong: whereIs within 0.1 tile of the server; the sleep of a page, or a server that says no hour, breaks nothing', async () => {
    const o = await open(dir());
    const { host } = o;
    await host.join(WICK, 'Wick');
    // (the page's own clock is wrong by two hours, and the welcome was 40 ms on its way)
    let now = CLOCK;
    host.game.wallClock = () => now;
    seconds(host, 1);
    vi.spyOn(Date, 'now').mockImplementation(() => now - 2 * 3600_000);
    const { view, page } = pageOf(host, WICK, () => (now += 40));
    page.view.apply({ t: 'snap', d: copy(view.snap()) as never });
    const g = page.bind();
    expect(Math.abs(g.wallClock() - host.game.wallClock())).toBe(40);
    for (let s = 0; s < DAY_CYCLE_MS / 1000; s += 7)
      for (const { body } of TOWN_BODIES) {
        const a = whereIs(drawn, body.key, host.game.wallClock() + s * 1000, currentSeason(host.game).def.id);
        const b = whereIs(drawn, body.key, g.wallClock() + s * 1000, seasonAt(g.now).def.id);
        // (a step through their own door is a jump: 40 ms cannot fall on it more than once in a while)
        if (a.home === b.home) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.1);
      }
    page.view.apply({ t: 'welcome', d: { proto: PROTO, build: 'x', realm: { id: 'realm2', seed: 0, genVersion: 0 }, pid: WICK, hz: 20, sendHz: 10, time: 0 } });
    expect(g.wallClock()).toBe(Date.now());
    await o.close();
  }, 60_000);
});

describe('a page and a server of two builds', () => {
  let app: ServerApp;
  beforeAll(async () => {
    const home = dir();
    const cfg = { ...defaultConfig(home, join(home, 'app')), port: 0, folk: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true };
    app = await startServer(cfg, { log: () => {}, deps: { realm: { warm: 'none', loop: false } } });
    await app.realmReady;
  }, 60_000);
  afterAll(() => app.close());

  const invite = (label: string): Promise<string> => {
    const text = JSON.stringify({ label });
    const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(app.storage.dataDir), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
    return new Promise((ok, no) => {
      const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers }, (res) => {
        let t = '';
        res.on('data', (c) => (t += c));
        res.on('end', () => ok(String(JSON.parse(t).link).split('#k=')[1]));
      });
      req.on('error', no);
      req.end(text);
    });
  };
  /** What the server answers a page of this build, over a real socket. */
  const hello = async (key: string, build: string): Promise<any[]> => {
    const { ticket } = (await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': key } })).json()) as { ticket: string };
    const got: any[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${ticket}`);
    ws.onmessage = (e) => void got.push(JSON.parse(String(e.data)));
    await new Promise((ok) => (ws.onopen = ok));
    ws.send(JSON.stringify({ t: 'hello', d: { proto: PROTO, build, name: 'Wick' } }));
    await vi.waitFor(() => expect(got.some((m) => m.t === 'bye' || m.t === 'snap')).toBe(true), { timeout: 10_000 });
    ws.close(1000);
    return got;
  };

  it('another build is refused before anything of the town is said; the same one is told the hour and the town', async () => {
    const key = await invite('a');
    const refused = await hello(key, '0.0.1');
    expect(refused.map((m) => [m.t, m.d.reason])).toEqual([['bye', 'update']]);
    app.realm!.tick();
    const before = Date.now();
    const got = await hello(key, VERSION);
    const wall = got.find((m) => m.t === 'welcome').d.wall;
    expect(wall).toBeGreaterThanOrEqual(before);
    expect(wall).toBeLessThanOrEqual(Date.now());
    expect(got.find((m) => m.t === 'snap').d.gs.town.marks).toHaveLength(3);
  }, 60_000);

  it('a click on a resident goes up as a use (a door tile first), brings the player to them and opens their card on the page; a gift and a bowl come back by the wire', async () => {
    const key = await invite('b');
    const host = app.realm!;
    host.game.wallClock = () => NOON;
    host.tick();
    const env: RealmClientEnv = {
      api: (path, init) => fetch(app.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
      wsUrl: (t) => `ws://127.0.0.1:${app.port}/ws?t=${encodeURIComponent(t)}`,
      WebSocket: globalThis.WebSocket,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
    };
    const client = new RealmClient(env, VERSION);
    client.name = 'Bryn';
    await client.connect();
    const v = client.view;
    await vi.waitFor(() => expect(v.snaps).toBe(1), { timeout: 10_000 });
    const { pid } = v.welcome!;
    const g = new Game(harnessState('Probe', host.config.seed), 7, host.config, buildHarnessWorld(host.config));
    let clock = 1000;
    v.clock = () => clock;
    bindGame(g, v, { send: (it) => client.send(it), op: (o, a, x) => client.op(o, a, x) });
    v.onChange?.('snap');
    // (its clock is the server's within what the welcome's journey took: the noon is pinned here)
    g.wallClock = () => NOON;
    const t = residentsTown(g)!;
    const at = (body: string): [number, number] => {
      const w = whereIs(drawn, body, NOON, currentSeason(host.game).def.id);
      expect(w.home).toBe(false);
      return [t.x + w.x + 0.5, t.y + w.y + 0.5];
    };
    // every resident out of doors, in the open or on a front row; the doors stay the services'
    let open = 0;
    for (const { body } of TOWN_BODIES) {
      if (whereIs(drawn, body.key, NOON, currentSeason(host.game).def.id).home) continue;
      const [x, y] = at(body.key);
      if (!g.residentUnder(x, y - 0.5)) continue; // (a body of no seat: nobody to talk to yet)
      expect(clickIntent(g, v, x, y - 0.5), body.key).toEqual({ t: 'use', x, y: y - 0.5 });
      open++;
    }
    expect(open).toBeGreaterThan(4);
    const [ix, iy] = at(TOWNSFOLK.innkeeper.bodies[0].key);
    const far = [[8, 0], [-8, 0], [0, 8], [6, 6], [-6, 6], [0, -8]].map(([dx, dy]) => [Math.floor(ix) + dx, Math.floor(iy) + dy]).find(([x, y]) => host.world.walkable(x, y) && host.game.world.findPath(x + 0.5, y + 0.5, Math.floor(ix), Math.floor(iy)))!;
    as(host, pid, (sg) => {
      [sg.p.x, sg.p.y] = [far[0] + 0.5, far[1] + 0.5];
      sg.path = [];
      addMat(sg.p.inv, MEAL, 60);
      sg.emit('inv');
    });
    const cards: unknown[] = [];
    g.on('resident', (seat: unknown) => cards.push(seat));
    const play = async (done: () => boolean) => {
      for (let k = 0; k < 600 && !done(); k++) {
        host.tick();
        clock += 0.05;
        g.update(0.05);
        await new Promise((ok) => setTimeout(ok, k % 2));
      }
      expect(done()).toBe(true);
    };
    await play(() => countMat(g.p.inv, MEAL) === 60 && Math.hypot(g.p.x - far[0] - 0.5, g.p.y - far[1] - 0.5) < 0.1);
    g.clickWorld(ix, iy - 0.5);
    await play(() => cards.length > 0);
    expect(cards).toEqual(['innkeeper']);
    expect(Math.hypot(g.p.x - ix, g.p.y - iy)).toBeLessThan(3);
    // the card's buttons: a gift, then a bowl
    g.remoteOp!('potGive', [MEAL, 60]);
    await play(() => townWire(g).pot[0] > 0);
    expect([townWire(g).pot[1], countMat(g.p.inv, MEAL)]).toEqual([['Bryn'], countMat(as(host, pid, (sg) => sg.p.inv), MEAL)]);
    expect(countMat(g.p.inv, MEAL)).toBeLessThan(60);
    const before = townWire(g).pot[0];
    g.remoteOp!('potEat', []);
    await play(() => g.p.town?.bowl !== undefined && townWire(g).pot[0] < before);
    expect(g.s.town).toBeUndefined();
    client.close();
  }, 60_000);

  it('a view told of no town, of half a town or of one with keys it does not know keeps going', () => {
    const gs: Record<string, unknown> = {};
    takeGs(gs, { season: null });
    expect(gs).toEqual({ season: null });
    takeGs(gs, { town: { heads: 3, news: { d: [4], u: [{ id: 5 }] }, gather: null, later: [1] } });
    expect(gs.town).toEqual({ heads: 3, news: [{ id: 5 }], later: [1] });
    takeGs(gs, { town: { gather: [1, 2] } });
    takeGs(gs, { town: { gather: null, news: [] } });
    expect(gs.town).toEqual({ heads: 3, news: [], later: [1] });
  });
});
