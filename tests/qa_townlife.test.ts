// QA of slice B2 of the town, part 1 (docs/design/town/people.md §8 to §10): the tally, the parcels, Pell, the supper and the
// three quests through the real server host: its ops, its ticks, its saves and its restarts. What the tickets' own tests
// hold already (tally, parcels, weigh, supper, questpeople, townwire) is not said again here.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { SEASONS } from '../src/data/seasons';
import { xpForLevel } from '../src/data/skills';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { WORK, workTotal } from '../src/data/works';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { WEEK_LEN, weekIndex, weekRiddle } from '../src/game/notices';
import { sendParcel } from '../src/game/parcels';
import { accept } from '../src/game/quests';
import { townOf } from '../src/game/realm/town';
import { DAWN_AT, DUSK_AT, NIGHT_AT, whereIs } from '../src/game/realm/townsfolk';
import { townTick } from '../src/game/realm/townview';
import { PROTO } from '../src/game/realm/wire';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import type { AgentState } from '../src/game/state';
import { supperWords } from '../src/game/supper';
import { pell } from '../src/game/townanswers/pell';
import { PARCEL_LIFE, SUPPER_READ, townWire, type ParcelSave } from '../src/game/townkit';
import { coursesDone } from '../src/game/works';
import { VERSION, startServer } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import type { RealmHost } from '../server/realm';
import type { StorageDeps } from '../server/storage';
import { BRYN, CLOCK, WICK, as, layOut, open, viewer, type Opened } from './s36-kit';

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

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-qalife-'))), dirs[dirs.length - 1]);
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const atPhase = (phase: number) => CLOCK + Math.round(((phase - dayPhase(CLOCK) + 1) % 1) * DAY_CYCLE_MS);
const NOON = atPhase((DAWN_AT + 0.3) % 1);
const TESS = 'p_cccccccccc';
const NAMES: Record<string, string> = { [WICK]: 'Wick', [BRYN]: 'Bryn', [TESS]: 'Tess' };

/** A server's realm with a few adventurers (who stay where they are: nothing here ticks them on), the players in it, at noon. */
async function realm(home: string, pids: string[] = [WICK], deps: StorageDeps = {}): Promise<Opened> {
  const o = await open(home, { folk: 6 }, deps);
  o.host.game.wallClock = () => NOON;
  for (const pid of pids) await o.host.join(pid, NAMES[pid]);
  return o;
}
const fit = (host: RealmHost, pid: string, level = 30) =>
  as(host, pid, (g) => {
    g.p.xp.combat = xpForLevel(level);
    g.p.goalsDone = ['gear', 'firstcourse', 'lantern'];
    g.p.inv.fill(null);
  });
const station = (g: Game, who: PersonId) => {
  const t = g.world.towns![0];
  return g.world.stations.find((s) => s.id === PERSON[who].station && Math.hypot(s.x - t.x, s.y - t.y) < 60);
};
/** At a resident's own station (the town's chunks wake round somebody who is there: a tick in its middle first). */
function stand(host: RealmHost, pid: string, who: PersonId) {
  const t = host.game.world.towns![0];
  if (!station(host.game, who)) {
    as(host, pid, (g) => void ([g.p.x, g.p.y] = [t.x + t.plan.arrive[0] + 0.5, t.y + t.plan.arrive[1] + 0.5]));
    for (let i = 0; i < 40 && !station(host.game, who); i++) host.tick();
  }
  as(host, pid, (g) => {
    const s = station(g, who)!;
    [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
    (g.path = []), (g.action = null);
  });
}
const mineOf = (host: RealmHost, pid: string) => as(host, pid, (g) => g.p);
const goldOf = (host: RealmHost, pid: string) => mineOf(host, pid).gold;
/** The town's second, alone: nobody else moves. */
const second = (host: RealmHost, s = 1) => ((host.game.s.time += s), townTick(host.game));

describe('the tally on the server', () => {
  /** A beast struck by these, each for so much of it; the last one's blow. */
  const slay = (host: RealmHost, id: string, lv: number, by: [string, number][]) => {
    const g = host.game;
    const m = g.spawnLoose(MONSTER[id], lv, 0, 0);
    let last = '';
    for (const [pid, share] of by) as(host, pid, () => m.contrib.set((last = g.actor.ref), m.maxHp * share));
    as(host, by[by.length - 1][0], () => g.killMonster(m, last));
  };
  const runOf = (host: RealmHost, pid: string) => mineOf(host, pid).town?.tally?.run;

  it('shared kills, a restart and the turn of the day in the middle: twelve pay once; ten days away leave two', async () => {
    const home = dir();
    let o = await realm(home, [WICK, BRYN]);
    for (const pid of [WICK, BRYN]) fit(o.host, pid, 20), stand(o.host, pid, 'gate_wardens');
    const g = o.host.game;
    g.s.time = 50 * RUIN_DAY + 100;
    expect(o.host.op(WICK, 'tallyPay', []).err).toBe('none');
    expect(o.host.op(WICK, 'tallyTake', []).err).toBeNull();
    expect(o.host.op(WICK, 'tallyTake', []).err).toBe('blocked');
    const { mob, lv } = runOf(o.host, WICK)!;
    expect(lv).toBe(20);
    const other = mob === 'boar' ? 'wolf' : 'boar';
    slay(o.host, mob, lv, [[WICK, 1]]);
    slay(o.host, mob, lv, [[BRYN, 0.6], [WICK, 0.4]]); // (Bryn's blow, Wick's fair share)
    expect(runOf(o.host, WICK)!.n).toBe(2);
    slay(o.host, mob, lv, [[WICK, 0.01], [BRYN, 0.99]]); // (no share worth paying)
    slay(o.host, mob, lv, [[BRYN, 1]]);
    slay(o.host, mob, lv - 6, [[WICK, 1]]);
    slay(o.host, other, lv, [[WICK, 1]]);
    expect(runOf(o.host, WICK)!.n).toBe(2);
    expect(runOf(o.host, BRYN)).toBeUndefined();
    for (let i = 0; i < 9; i++) slay(o.host, mob, lv - 5, [[WICK, 1]]);
    g.s.time = 51 * RUIN_DAY + 5;
    expect(o.host.op(WICK, 'tallyPay', []).err).toBe('missing');
    await o.close();

    o = await realm(home, [WICK]);
    expect(runOf(o.host, WICK)).toEqual({ mob, lv, n: 11 });
    for (let i = 0; i < 3; i++) slay(o.host, mob, lv, [[WICK, 1]]);
    expect(runOf(o.host, WICK)!.n).toBe(12);
    stand(o.host, WICK, 'gate_wardens');
    const had = goldOf(o.host, WICK);
    const at = as(o.host, WICK, (q) => [q.p.x, q.p.y]);
    as(o.host, WICK, (q) => void (q.p.x += 60));
    expect(o.host.op(WICK, 'tallyPay', []).err).toBe('range');
    as(o.host, WICK, (q) => void ([q.p.x, q.p.y] = at));
    expect([o.host.op(WICK, 'tallyPay', []).err, o.host.op(WICK, 'tallyPay', []).err]).toEqual([null, 'none']);
    expect([goldOf(o.host, WICK) - had, o.host.game.s.ledger.goldIn.tally]).toEqual([80, 80]);
    // (the day turned while it ran: today's waits)
    expect(mineOf(o.host, WICK).town!.tally).toEqual({ day: 51, left: 1 });
    await o.close();

    o = await realm(home, [WICK]);
    o.host.game.s.time += 10 * RUIN_DAY;
    stand(o.host, WICK, 'gate_wardens');
    let paid = 0;
    for (let i = 0; i < 4; i++) {
      if (o.host.op(WICK, 'tallyTake', []).err) continue;
      const run = runOf(o.host, WICK)!;
      for (let k = 0; k < 12; k++) slay(o.host, run.mob, run.lv, [[WICK, 1]]);
      if (!o.host.op(WICK, 'tallyPay', []).err) paid++;
    }
    expect(paid).toBe(2);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);
});

describe('a parcel on the server', () => {
  const rows = (g: Game): ParcelSave[] => g.s.town?.parcels ?? [];
  /** One of the adventurers has something to send: their row. */
  const send = (g: Game, a: AgentState): ParcelSave => {
    a.gold = 1000;
    for (let i = 0; i < 90; i++, g.s.time += 60) if (sendParcel(g, a, townWire(g).posts!)) return rows(g)[rows(g).length - 1];
    throw new Error('nothing sent');
  };
  const at = (host: RealmHost, pid: string, hub: string) =>
    as(host, pid, (g) => {
      const p = townWire(g).posts!.find((x) => x[0] === hub)!;
      [g.p.x, g.p.y] = [p[2], p[3]];
      for (const a of g.s.agents) a.gold = Math.min(a.gold, 500); // (nobody by the post has a bag for the way back)
    });

  it('two take the same one: one has it; it is carried over a death, a logout and a restart, and paid once', async () => {
    const home = dir();
    let o = await realm(home, [WICK, BRYN]);
    for (const pid of [WICK, BRYN]) fit(o.host, pid), stand(o.host, pid, 'courier');
    let g = o.host.game;
    const a = g.s.agents[0];
    const row = copy(send(g, a));
    expect(a.gold).toBe(1000 - row.gold);
    second(o.host);
    expect([o.host.op(BRYN, 'parcelTake', [row.id]).err, o.host.op(WICK, 'parcelTake', [row.id]).err, o.host.op(BRYN, 'parcelTake', [row.id]).err]).toEqual([null, 'gone', 'gone']);
    as(o.host, BRYN, () => g.playerDie('a test'));
    await o.host.leave(BRYN);
    at(o.host, WICK, row.to);
    const wick = goldOf(o.host, WICK);
    second(o.host);
    expect([rows(g).length, goldOf(o.host, WICK)]).toEqual([1, wick]); // (somebody else standing there is not the carrier)
    await o.close();

    o = await realm(home, [BRYN]);
    g = o.host.game;
    expect(rows(g)).toEqual([{ ...row, who: as(o.host, BRYN, () => g.actor.ref) }]);
    const sender = g.sim.byId(row.by)!;
    const [had, purse] = [goldOf(o.host, BRYN), sender.gold];
    at(o.host, BRYN, row.to);
    const purse2 = Math.min(purse, 500);
    second(o.host);
    second(o.host);
    expect([goldOf(o.host, BRYN) - had, sender.gold, rows(g)]).toEqual([row.gold, purse2, []]);
    await o.close();

    o = await realm(home, [BRYN]);
    at(o.host, BRYN, row.to);
    second(o.host);
    expect([goldOf(o.host, BRYN) - had, rows(o.host.game)]).toEqual([row.gold, []]);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it('the server killed at any step of the save after it was taken, paid or sent back: the fee is in one place', async () => {
    for (const what of ['take', 'pay', 'expire'] as const) {
      const home = dir();
      // (what a killed server leaves on the disk, step by step of one save)
      const left: [string, string][] = [];
      let watch = false;
      const o = await realm(home, [WICK], {
        failAt: (step, name) => {
          if (!watch) return;
          left.push([`${what} ${name} ${step}`, dir()]);
          cpSync(home, left[left.length - 1][1], { recursive: true });
        },
      });
      const g = o.host.game;
      fit(o.host, WICK), stand(o.host, WICK, 'courier');
      const sender = g.s.agents[0];
      const row = send(g, sender);
      if (what !== 'take') expect(o.host.op(WICK, 'parcelTake', [row.id]).err).toBeNull();
      at(o.host, WICK, row.to);
      if (what === 'take') stand(o.host, WICK, 'courier');
      const all = (h: RealmHost) => goldOf(h, WICK) + h.game.sim.byId(sender.id)!.gold + rows(h.game).reduce((n, p) => n + p.gold, 0);
      const want = all(o.host);
      await o.host.save('test');
      if (what === 'take') expect(o.host.op(WICK, 'parcelTake', [row.id]).err).toBeNull();
      else second(o.host, what === 'pay' ? 1 : PARCEL_LIFE + 1);
      expect(rows(g).length).toBe(what === 'take' ? 1 : 0);
      expect(all(o.host)).toBe(want);
      watch = true;
      await o.host.save('test');
      watch = false;
      await o.close();
      expect(left.length).toBeGreaterThanOrEqual(6);
      const seen = new Set<string>();
      for (const [label, home2] of left) {
        const again = await open(home2, {}, { isAlive: () => false });
        await again.host.join(WICK);
        expect(all(again.host), label).toBe(want);
        const [r] = rows(again.host.game);
        const { town, gold } = mineOf(again.host, WICK);
        // (all of the moment before, or all of the moment after)
        if (r?.who) expect([r.who, town!.parcel!.id], label).toEqual([as(again.host, WICK, (q) => q.actor.ref), r.id]);
        else if (r) expect(town?.parcel, label).toBeUndefined();
        seen.add(JSON.stringify([!!r, r?.who, gold]));
        expect(again.errors).toEqual([]);
        await again.close();
      }
      expect(seen.size, what).toBe(2);
    }
  }, 60_000);

  it('run out while its carrier was away: the fee goes home once; a sender gone for good, it is counted out; the carrier finds none', async () => {
    const home = dir();
    const o = await realm(home, [WICK, BRYN]);
    const g = o.host.game;
    for (const pid of [WICK, BRYN]) fit(o.host, pid), stand(o.host, pid, 'courier');
    const [a, b] = g.s.agents;
    const one = copy(send(g, a));
    const two = copy(send(g, b));
    second(o.host);
    expect([o.host.op(WICK, 'parcelTake', [one.id]).err, o.host.op(BRYN, 'parcelTake', [two.id]).err]).toEqual([null, null]);
    await o.host.leave(WICK);
    rows(g).find((r) => r.id === two.id)!.by = 'a999999'; // (an adventurer the realm no longer has)
    const out = g.s.ledger.goldOut.parcels ?? 0;
    at(o.host, BRYN, two.to);
    as(o.host, BRYN, () => void (g.p.x += 40));
    const bryn = goldOf(o.host, BRYN);
    const purse = a.gold;
    second(o.host, PARCEL_LIFE);
    second(o.host);
    expect(rows(g)).toEqual([]);
    expect(a.gold - purse).toBe(one.gold);
    expect(goldOf(o.host, BRYN)).toBe(bryn);
    expect(g.s.ledger.goldOut.parcels! - out).toBe(two.gold);
    await o.host.join(WICK);
    stand(o.host, WICK, 'courier');
    const three = send(g, a);
    second(o.host);
    expect(three.id).toBe(two.id + 1);
    expect(o.host.op(WICK, 'parcelTake', [three.id]).err).toBeNull();
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);
});

// ------------------------------------------------------------------------------------------------ Pell
/** Beside the person themselves. */
const by = (host: RealmHost, pid: string, who: PersonId) => {
  if (!station(host.game, who)) stand(host, pid, who);
  as(host, pid, (g) => {
    const at = PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x);
    if (!at) throw new Error(`${who} is indoors`);
    [g.p.x, g.p.y] = [at.x, at.y];
    (g.path = []), (g.action = null);
  });
};

describe('what the scales tell', () => {
  const RIGHT = ['The Old Lookout', 'Dusk', 'Tallow Taper'];
  const WRONG = ["Wayfarer's Cairn", 'Night', 'Pine Log'];
  /** Every guess of three lists: right, wrong or not named; all three unnamed left out. */
  const guesses = Array.from({ length: 27 }, (_, i) => [i % 3, Math.floor(i / 3) % 3, Math.floor(i / 9)]).filter((k) => k.some((x) => x < 2));

  it('each guess of a three-fact riddle gives the count; two of the same count give the same bytes: snapshot, frame, answer', async () => {
    const o = await realm(dir());
    const { host } = o;
    const g = host.game;
    fit(host, WICK);
    by(host, WICK, 'registrar');
    expect(host.op(WICK, 'questAccept', ['q_light_owed']).err).toBeNull();
    const bare = JSON.stringify(viewer(host, WICK).snap());
    for (const name of ['Tallow Taper', 'The Old Lookout', 'Linus Thrupp', 'rolled, not poured', 'Dusk']) expect(bare, name).not.toContain(name);
    const told = new Map<number, Set<string>>();
    for (const paid of [false, true])
      for (const k of guesses) {
        const args = ['q_light_owed', ...k.map((x, i) => (x === 0 ? RIGHT[i] : x === 1 ? WRONG[i] : ''))];
        as(host, WICK, () => {
          g.p.town = paid ? { weigh: { day: realmDay(g.now) } } : undefined;
          g.p.inv.fill(null);
          addMat(g.p.inv, 'essence', 5);
        });
        const page = viewer(host, WICK);
        page.snap();
        host.takeEvents(WICK);
        const answer = host.op(WICK, 'weigh', args);
        const right = k.filter((x) => x === 0).length;
        expect([answer.err, mineOf(host, WICK).town!.weigh!.said]).toEqual([null, ['q_light_owed', right, right === 3 ? 1 : 0]]);
        expect(as(host, WICK, () => countMat(g.p.inv, 'essence'))).toBe(paid ? 3 : 5);
        page.touch();
        const key = right + (paid ? 10 : 0);
        if (!told.has(key)) told.set(key, new Set());
        told.get(key)!.add(JSON.stringify([answer, page.frame(0), viewer(host, WICK).snap()]));
      }
    expect([...told].map(([k, bytes]) => [k, bytes.size]).sort((a, b) => a[0] - b[0])).toEqual([0, 1, 2, 3, 10, 11, 12, 13].map((k) => [k, 1]));
    // (short of the price: the same refusal for the right guess and the wrong one, and nothing told)
    as(host, WICK, () => ((g.p.town = { weigh: { day: realmDay(g.now) } }), g.p.inv.fill(null)));
    for (const guess of [RIGHT, WRONG]) expect(host.op(WICK, 'weigh', ['q_light_owed', ...guess])).toEqual({ err: 'missing', msg: undefined });
    expect(mineOf(host, WICK).town!.weigh!.said).toBeUndefined();
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it("the answer about last week's riddle is not said of this week's", async () => {
    const o = await realm(dir());
    const { host } = o;
    const g = host.game;
    fit(host, WICK, 40);
    let week = weekIndex(g.now) + 1;
    while (JSON.stringify(weekRiddle(g, week)!.def.facts) === JSON.stringify(weekRiddle(g, week + 1)!.def.facts)) week++;
    g.s.time = week * WEEK_LEN + 60;
    as(host, WICK, () => void (g.p.xp.combat = xpForLevel(weekRiddle(g, week)!.def.band[1])));
    expect(host.op(WICK, 'questAccept', ['rq_week']).err).toBeNull();
    const facts = weekRiddle(g, week)!.def.facts!;
    const v = (kind: string) => facts.find((f) => f.kind === kind)!.v;
    stand(host, WICK, 'registrar');
    expect(host.op(WICK, 'weigh', ['rq_week', v('place'), v('part'), v('item')]).err).toBeNull();
    const row = () => as(host, WICK, () => pell(g, g.now).rows.find((r) => r.id === 'weigh:rq_week'));
    expect(row()!.sub).toBe('Last weighed: all of it is right.');
    // solved and claimed; the next week's is another riddle
    as(host, WICK, () => {
      g.p.quests!.a.rq_week.s = 1;
    });
    expect(host.op(WICK, 'questClaim', ['rq_week']).err).toBeNull();
    g.s.time += WEEK_LEN;
    as(host, WICK, () => void (g.p.xp.combat = xpForLevel(weekRiddle(g, week + 1)!.def.band[1])));
    expect(host.op(WICK, 'questAccept', ['rq_week']).err).toBeNull();
    expect(row()).toBeDefined();
    expect(row()!.sub).toBeUndefined();
    await o.close();
  }, 60_000);
});

// ------------------------------------------------------------------------------------------------ the supper
describe('the supper on the server', () => {
  it('a pot of nothing: a thin evening with the givers alone; who gave and is away, and who came and gave nothing, are not named and get nothing', async () => {
    const o = await realm(dir(), [WICK, BRYN, TESS]);
    const { host } = o;
    const g = host.game;
    const from = g.now;
    const dusk = atPhase(DUSK_AT);
    g.wallClock = () => dusk - 30_000 + (g.now - from) * 1000;
    for (const pid of [WICK, BRYN, TESS]) fit(host, pid), stand(host, pid, 'innkeeper');
    for (const pid of [WICK, BRYN]) as(host, pid, () => void addMat(g.p.inv, 'fish_minnow', 1)), expect(host.op(pid, 'potGive', ['fish_minnow', 1]).err).toBeNull();
    await host.leave(BRYN);
    g.s.town!.pot.pts = 0;
    const heard: string[] = [];
    while (g.now < from + 30 + SUPPER_READ + 5) {
      second(host);
      const s = townWire(g).supper;
      if (s) expect([s.look, s.names]).toEqual([0, ['Wick']]);
    }
    const s = townWire(g).supper!;
    for (let t = s.at; t < s.at + 400; t += 12) {
      const said = supperWords(s, t, 12);
      if (said) heard.push(JSON.stringify(said));
    }
    expect(heard).toEqual(['{"one":{"who":"Wick"}}', '{"small":{}}']);
    for (const pid of [WICK, TESS]) expect(mineOf(host, pid).town?.bowl, pid).toBeUndefined();
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);
});

// ------------------------------------------------------------------------------------------------ the three quests
describe('the three quests on the server, alone', () => {
  let wall = NOON;
  const DUSK = atPhase(DUSK_AT + 0.05);
  const NIGHT = atPhase(NIGHT_AT + 0.05);
  const reopen = async (home: string, pids: string[] = [WICK]) => {
    const o = await open(home);
    o.host.game.wallClock = () => wall;
    for (const pid of pids) await o.host.join(pid, NAMES[pid]);
    return o;
  };
  const runOf = (host: RealmHost, id: string, pid = WICK) => mineOf(host, pid).quests?.a[id];
  const give = (host: RealmHost, mat: string, n: number, pid = WICK) => as(host, pid, (g) => void addMat(g.p.inv, mat, n));
  const has = (host: RealmHost, mat: string, pid = WICK) => as(host, pid, (g) => countMat(g.p.inv, mat));
  const talk = (host: RealmHost, who: PersonId, id: string, choice = '', pid = WICK) => (by(host, pid, who), host.op(pid, 'townTalk', [who, id, choice]).err);
  /** The page's click on a named place, from beside it. */
  const use = (host: RealmHost, place: string, pid = WICK) => {
    const at = as(host, pid, (g) => {
      const p = g.world.placeSpot!(place, true)!;
      [g.p.x, g.p.y] = [p.x + 0.5, p.y + 1.5];
      return p;
    });
    host.tick();
    host.game.monsters.length = 0;
    expect(host.intent(pid, { t: 'use', x: at.x + 0.5, y: at.y + 0.5 } as never), place).toBeNull();
    for (let i = 0; i < 10; i++) host.tick();
  };
  const slay = (host: RealmHost, id: string, pid = WICK) => as(host, pid, (g) => g.killMonster(g.spawnLoose(MONSTER[id], 14, 0, 0), g.actor.ref));

  const atYard = (host: RealmHost, pid: string) => {
    stand(host, pid, 'smith');
    const yard = host.game.world.stations.find((s) => s.id === 'yard')!;
    as(host, pid, (g) => void ([g.p.x, g.p.y] = [yard.x + 0.5, yard.y + 0.5]));
  };

  type Step = (host: RealmHost) => void;
  /** Every step: set aside (nothing counts), taken up again, the server restarted, done, and done again for nothing. */
  async function walk(home: string, id: string, steps: Step[]) {
    let o = await reopen(home);
    for (const [i, step] of steps.entries()) {
      expect(runOf(o.host, id)!.s, `${id} step ${i}`).toBe(i);
      expect(o.host.op(WICK, 'questAbandon', [id]).err).toBeNull();
      const before = JSON.stringify([runOf(o.host, id), goldOf(o.host, WICK)]);
      for (const who of ['gate_wardens', 'registrar', 'vault_clerk'] as PersonId[]) as(o.host, WICK, (g) => g.act('talk', who, 1, 'leave'));
      expect(JSON.stringify([runOf(o.host, id), goldOf(o.host, WICK)])).toBe(before);
      expect(o.host.op(WICK, 'questAccept', [id]).err).toBeNull();
      await o.close();
      expect(o.errors).toEqual([]);
      o = await reopen(home);
      expect(runOf(o.host, id)!.s, `${id} step ${i} after a restart`).toBe(i);
      const gold = o.host.game.s.ledger.goldIn.quest;
      step(o.host);
      expect(o.host.game.s.ledger.goldIn.quest, `${id} step ${i} pays nothing itself`).toBe(gold);
    }
    return o;
  }
  const claimOnce = (host: RealmHost, id: string, gold: number, pid = WICK) => {
    const had = goldOf(host, pid);
    expect([1, 2, 3].map(() => host.op(pid, 'questClaim', [id]).err)).toEqual([null, 'refused', 'refused']);
    expect(host.op(pid, 'questAccept', [id]).err).toBe('refused');
    expect(goldOf(host, pid) - had).toBe(gold);
  };
  async function begin(home: string, who: PersonId, id: string) {
    wall = NOON;
    const o = await reopen(home);
    if (!mineOf(o.host, WICK).quests) fit(o.host, WICK, 20);
    expect(o.host.op(WICK, 'questAccept', [id]).err).toBeNull();
    void who;
    await o.close();
  }

  it('"A Light Owed", both answers side by side: the same pay; then "A Light Kept" to its end', async () => {
    const home = dir();
    await begin(home, 'registrar', 'q_light_owed');
    const id = 'q_light_owed';
    let o = await walk(home, id, [
      (h) => {
        wall = DUSK;
        give(h, 'gift_taper', 2);
        use(h, 'gw_lookout');
        use(h, 'gw_lookout');
        expect([runOf(h, id)!.s, has(h, 'gift_taper')]).toEqual([1, 1]);
      },
      (h) => {
        for (const who of ['trader', 'innkeeper', 'smith', 'courier', 'gate_wardens', 'registrar'] as PersonId[]) expect(talk(h, who, id), who).toBeNull();
        expect(runOf(h, id)!.s).toBe(1);
        wall = NOON;
        expect(talk(h, 'vault_clerk', id)).toBeNull();
        expect(runOf(h, id)!.s).toBe(1);
        wall = DUSK;
        expect(talk(h, 'vault_clerk', id)).toBeNull();
      },
      (h) => {
        expect(talk(h, 'vault_clerk', id, 'declare')).toBe('refused');
        expect(talk(h, 'innkeeper', id, 'leave')).toBe('refused');
        expect(runOf(h, id)!.s).toBe(2);
        expect(talk(h, 'vault_clerk', id, 'leave')).toBeNull();
        expect(talk(h, 'registrar', id, 'declare')).toBe('refused'); // (not before the reward is taken)
      },
    ]);
    const paid = (host: RealmHost, pid: string) => as(host, pid, (g) => ({ gold: g.p.gold, titles: g.p.quests!.titles, xp: { ...g.p.xp }, gear: g.p.inv.filter((e) => e?.kind === 'item').length }));
    // a second player with the other answer, from the same purse
    await o.host.join(BRYN, 'Bryn');
    fit(o.host, BRYN, 20);
    expect(o.host.op(BRYN, 'questAccept', [id]).err).toBeNull();
    as(o.host, BRYN, (g) => (Object.assign(g.p.quests!.a[id], { s: 2, c: 0 }), (g.p.xp = { ...o.host.as(WICK, () => o.host.game.p.xp) })));
    expect(talk(o.host, 'registrar', id, 'declare', BRYN)).toBeNull();
    for (const pid of [WICK, BRYN]) as(o.host, pid, (g) => (g.p.inv.fill(null), (g.p.gold = 10)));
    for (const pid of [WICK, BRYN]) claimOnce(o.host, id, 150, pid);
    expect(paid(o.host, WICK)).toEqual(paid(o.host, BRYN));
    expect(paid(o.host, WICK)).toMatchObject({ gold: 160, titles: ['Paid in Light'], gear: 1 });
    // left in the box: declared a day later, once, for nothing more
    expect(o.host.op(WICK, 'questAccept', ['q_light_kept']).err).toBe('refused');
    expect([talk(o.host, 'registrar', id, 'declare'), talk(o.host, 'registrar', id, 'declare')]).toEqual([null, 'refused']);
    expect(goldOf(o.host, WICK)).toBe(160);
    as(o.host, WICK, (g) => void (g.actor.mine.places = { found: ['mf_lantern'], seen: ['mf_lantern'], d: {}, stones: 0, n: { mf_lantern: 3 } }));
    o.host.game.s.places = { found: [], seen: [], d: {}, stones: 0, n: { mf_lantern: 3 } } as never;
    await o.host.leave(BRYN);
    await o.close();

    await begin(home, 'registrar', 'q_light_kept');
    const kept = 'q_light_kept';
    o = await walk(home, kept, [
      (h) => {
        wall = NIGHT;
        give(h, 'herb_mirewort', 4);
        use(h, 'mf_lantern');
        expect([runOf(h, kept)!.s, has(h, 'herb_mirewort')]).toEqual([1, 2]);
      },
      (h) => {
        wall = NOON;
        expect(talk(h, 'innkeeper', kept)).toBeNull();
        expect(runOf(h, kept)!.s).toBe(1);
        expect(talk(h, 'apothecary', kept)).toBeNull();
      },
    ]);
    claimOnce(o.host, kept, 260);
    await o.close();
  }, 60_000);

  it('"The Gate That Sticks": bars owned before their step count, no step is paid twice, wrong names never block', async () => {
    const id = 'q_gate_sticks';
    const home = dir();
    await begin(home, 'gate_wardens', id);
    const o = await walk(home, id, [
      (h) => {
        for (let i = 0; i < 12; i++) slay(h, 'bandit');
        expect(runOf(h, id)).toMatchObject({ s: 1, c: 0 });
      },
      (h) => {
        for (const wrong of ['gristlejaw', 'hackthorn', 'old_clatterjack', 'gristlejaw']) expect(talk(h, 'gate_wardens', id, wrong)).toBeNull();
        for (const odd of ['', 'constructor', 'Wat Coppersmile']) expect(talk(h, 'gate_wardens', id, odd)).toBe('refused');
        expect(runOf(h, id)!.s).toBe(1);
        expect(talk(h, 'gate_wardens', id, 'wat_coppersmile')).toBeNull();
        expect(runOf(h, id)!.s).toBe(2);
      },
      (h) => {
        give(h, 'bar_iron', 5);
        for (let i = 0; i < 45; i++) h.tick();
        expect(runOf(h, id)!.s).toBe(2);
        give(h, 'bar_iron', 2);
        for (let i = 0; i < 45; i++) h.tick();
      },
      (h) => {
        stand(h, WICK, 'trader');
        expect(h.op(WICK, 'questHandOver', [id]).err).toBe('refused');
        stand(h, WICK, 'smith');
        expect([1, 2].map(() => h.op(WICK, 'questHandOver', [id]).err)).toEqual([null, 'refused']);
        expect([has(h, 'bar_iron'), h.game.s.town!.marks.gate.pts]).toEqual([1, 6]);
      },
      (h) => {
        atYard(h, WICK);
        give(h, 'blk_field', 15);
        expect([h.op(WICK, 'deliverBlocks', ['wk_brindle_way', 4]).err, runOf(h, id)!.c]).toEqual([null, 4]);
        expect(h.op(WICK, 'deliverBlocks', ['wk_brindle_way', 6]).err).toBeNull();
        expect(h.op(WICK, 'deliverBlocks', ['wk_brindle_way', 5]).err).toBeNull();
        expect(runOf(h, id)!.c).toBe(0);
      },
      (h) => {
        for (let i = 0; i < 2; i++) slay(h, 'wat_coppersmile');
      },
      (h) => {
        give(h, 'food_rootstew', 5);
        wall = NOON;
        expect(talk(h, 'gate_wardens', id)).toBeNull();
        expect([runOf(h, id)!.s, has(h, 'food_rootstew')]).toEqual([6, 5]);
        wall = NIGHT;
        expect(talk(h, 'gate_wardens', id)).toBeNull();
        expect(talk(h, 'gate_wardens', id)).toBe('refused');
        expect(has(h, 'food_rootstew')).toBe(3);
      },
    ]);
    claimOnce(o.host, id, 340);
    // the bars in the bags before the wardens are told: the step is over as it begins
    await o.host.join(BRYN, 'Bryn');
    fit(o.host, BRYN, 20);
    wall = NOON;
    give(o.host, 'bar_iron', 6, BRYN);
    expect(o.host.op(BRYN, 'questAccept', [id]).err).toBeNull();
    for (let i = 0; i < 10; i++) slay(o.host, 'bandit', BRYN);
    expect(talk(o.host, 'gate_wardens', id, 'wat_coppersmile', BRYN)).toBeNull();
    expect(runOf(o.host, id, BRYN)!.s).toBe(3);
    // ... and a whole gate or a finished Waystone shuts nobody out
    o.host.game.s.town!.marks.gate = { pts: 48, names: [['Wick', 48]], npc: 0, first: 1 };
    stand(o.host, BRYN, 'smith');
    expect([o.host.op(BRYN, 'questHandOver', [id]).err, has(o.host, 'bar_iron', BRYN), runOf(o.host, id, BRYN)!.s]).toEqual([null, 0, 4]);
    o.host.game.s.works!.laid.wk_brindle_way = workTotal(WORK.wk_brindle_way);
    expect(coursesDone(o.host.game.s, 'wk_brindle_way')).toBe(3);
    atYard(o.host, BRYN);
    give(o.host, 'blk_field', 10, BRYN);
    for (let i = 0; i < 10 && has(o.host, 'blk_field', BRYN); i++) o.host.op(BRYN, 'deliverBlocks', ['wk_brindle_way', 10]);
    expect(runOf(o.host, id, BRYN)!.s).toBe(5);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it('whoever a step asks for is out of doors at its hour, in every season, for a good part of it', () => {
    const drawn = townOf('brindlehollow')!;
    for (const season of SEASONS.map((x) => x.id))
      for (const [who, from, to] of [['vault_clerk', DUSK_AT, NIGHT_AT], ['gate_wardens', NIGHT_AT, 1], ['apothecary', DAWN_AT, DUSK_AT], ['registrar', DAWN_AT, DUSK_AT], ['smith', DAWN_AT, DUSK_AT]] as [PersonId, number, number][]) {
        const span = (((to - from) % 1) + 1) % 1;
        let out = 0;
        for (let i = 0; i < 100; i++) if (PERSON[who].bodies.some((b) => !whereIs(drawn, b.key, atPhase((from + (span * (i + 0.5)) / 100) % 1), season).home)) out++;
        expect(out, `${season} ${who}`).toBeGreaterThan(50);
      }
  });
});

// ------------------------------------------------------------------------------------------------ saves
describe('older folders and damaged ones', () => {
  // (written by the server of v0.215.0 and of slice B1, two players and 160 adventurers, cut down to six of these)
  for (const from of ['v0215', 'b1'])
    it(`the realm of ${from} opens with everything in it, its players use slice B2, and a restart keeps both`, async () => {
      const old = JSON.parse(readFileSync(new URL(`./fixtures/realm-${from}.json`, import.meta.url), 'utf8'));
      const home = dir();
      await layOut(home, old);
      let o = await open(home);
      for (const pid of [WICK, BRYN]) {
        await o.host.join(pid);
        as(o.host, pid, (g) => {
          // (a character from before Kilncraft gains it at nothing)
          expect(copy(g.p)).toEqual({ ...old.players[pid].character, xp: { ...old.players[pid].character.xp, kilncraft: 0 } });
          expect(copy(g.actor.mine)).toEqual(old.players[pid].world);
        });
      }
      const now = copy(o.host.realmDoc().world) as Record<string, any>;
      expect(now.town).toEqual(old.state.world.town);
      expect(from === 'b1').toBe(!!now.town);
      // (they gain Kilncraft at nothing, and believe its goods, last on the list, at their worth: tests/kilnold.test.ts)
      for (const [i, a] of now.agents.entries()) {
        expect(a.xp.kilncraft).toBe(0);
        delete a.xp.kilncraft;
        a.beliefs.length = old.state.world.agents[i].beliefs.length;
      }
      for (const k of ['time', 'agents', 'ledger', 'contracts', 'works', 'guilds', 'season']) expect(now[k], k).toEqual(old.state.world[k]);
      expect(now.market.orders).toEqual(old.state.world.market.orders);
      await o.close();

      o = await realm(home, [WICK]);
      fit(o.host, WICK, 20);
      stand(o.host, WICK, 'gate_wardens');
      expect(o.host.op(WICK, 'tallyTake', []).err).toBeNull();
      expect(o.host.op(WICK, 'questAccept', ['q_light_owed']).err).toBeNull();
      stand(o.host, WICK, 'registrar');
      expect(o.host.op(WICK, 'weigh', ['q_light_owed', '', 'Dusk', '']).err).toBeNull();
      as(o.host, WICK, (g) => void addMat(g.p.inv, 'fish_minnow', 2));
      stand(o.host, WICK, 'innkeeper');
      expect(o.host.op(WICK, 'potGive', ['fish_minnow', 2]).err).toBeNull();
      const was = copy([o.host.game.s.town, mineOf(o.host, WICK).town, mineOf(o.host, WICK).quests]);
      expect(was[1]).toMatchObject({ ...(from === 'b1' && { bowl: old.players[WICK].character.town.bowl }), tally: { left: 0, run: { n: 0 } }, weigh: { said: ['q_light_owed', 1, 0] } });
      await o.close();
      o = await open(home);
      await o.host.join(WICK);
      expect(copy([o.host.game.s.town, mineOf(o.host, WICK).town, mineOf(o.host, WICK).quests])).toEqual(was);
      expect(o.errors).toEqual([]);
      await o.close();
    }, 60_000);

  it("unknown and damaged town fields, the realm's and a player's: it opens, a Dusk passes, the ops answer, nothing is given", async () => {
    const base = JSON.parse(readFileSync(new URL('./fixtures/realm-b1.json', import.meta.url), 'utf8'));
    const T = base.state.world.time as number;
    const parcel = { id: 3, by: base.state.world.agents[0].id, name: 'Bram', to: 'sallowmere', gold: 64, at: T, who: 'p:1' };
    const junk: unknown[] = [null, -1, 1e308, 'x', '__proto__', [], [null, 'a', [1, 2], [['a']]], {}, { day: 1e308, left: 9, n: -3, id: {}, said: [{}, 'x', 7], run: { mob: '__proto__', lv: 1e9, n: 1e9 }, dusk: 'x', givers: [null, ['p:1'], { 0: 'p:1' }], pts: 'x' }];
    const cases: [string, unknown, unknown][] = junk.flatMap((j): [string, unknown, unknown][] => [
      ['all', j, j],
      ['fields', { ...base.state.world.town, future: j, parcels: j, sent: j, supper: j, pot: { pts: 30, by: j, players: j, day: j } }, { bowl: 1, future: j, tally: j, parcel: j, weigh: j }],
      ['deep', { ...base.state.world.town, parcels: [j, { ...parcel, gold: j }, { ...parcel, to: 'nowhere', id: 8 }, { ...parcel, at: j, id: 9 }, parcel], supper: { dusk: j, givers: [j, ['p:1', j], ['p:1', 'Wick']] } }, { tally: { day: j, left: j, run: j }, parcel: { day: j, n: j, id: 3 }, weigh: { day: j, said: j } }],
    ]);
    for (const [where, town, mine] of cases) {
      const label = `${where} ${JSON.stringify(town)?.slice(0, 60)} ${JSON.stringify(mine)?.slice(0, 120)}`;
      const d = copy(base);
      d.state.world.town = town;
      d.players[WICK].character.town = mine;
      const home = dir();
      await layOut(home, d);
      const o = await realm(home, [WICK]);
      const { host } = o;
      const g = host.game;
      const from = g.now;
      g.wallClock = () => atPhase(DUSK_AT) - 10_000 + (g.now - from) * 1000;
      const gold = goldOf(host, WICK);
      stand(host, WICK, 'gate_wardens');
      for (let i = 0; i < 20; i++) second(host, 5);
      for (let i = 0; i < 5; i++) host.tick();
      expect(host.op(WICK, 'tallyPay', []).err, label).toMatch(/^(none|missing)$/);
      viewer(host, WICK).snap();
      stand(host, WICK, 'courier');
      for (const id of [0, 3, 8, 9]) host.op(WICK, 'parcelTake', [id]);
      expect(goldOf(host, WICK), label).toBe(gold);
      expect(o.errors, label).toEqual([]);
      expect(o.lines.filter((l) => /error/.test(l)), label).toEqual([]);
      await o.close();
    }
  }, 60_000);
});

// ------------------------------------------------------------------------------------------------ hostile
describe('hostile ops', () => {
  const NEW = ['tallyTake', 'tallyPay', 'parcelTake', 'weigh', 'townTalk', 'potGive', 'questAccept', 'questAbandon', 'questClaim', 'questHandOver'];

  it('garbage in every argument of the new ops, at every counter: refused, nothing moves, nobody is put out', async () => {
    const o = await realm(dir(), [WICK, BRYN]);
    const { host } = o;
    const g = host.game;
    fit(host, WICK);
    as(host, WICK, () => void (addMat(g.p.inv, 'essence', 4), addMat(g.p.inv, 'fish_minnow', 4)));
    const big = 'x'.repeat(15_000);
    const junk: unknown[] = [undefined, null, -1, 1.5, 1e300, NaN, -Infinity, '1', '', big, '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'q_nothing', {}, { toString: 1 }, [], [[]], true];
    const snap = () => as(host, WICK, () => JSON.stringify([g.p.gold, g.p.inv, g.p.xp, g.p.town, g.p.quests?.a, g.p.quests?.d, g.p.quests?.ch, g.s.town, g.s.ledger.goldIn]));
    const before = snap();
    let n = 0;
    for (const who of ['gate_wardens', 'courier', 'registrar', 'innkeeper'] as PersonId[]) {
      stand(host, WICK, who);
      for (const name of NEW)
        for (const v of junk)
          for (const args of [v, [v], [v, v], [v, v, v, v], ['q_light_owed', v, v, v], ['registrar', v], ['registrar', 'q_light_owed', v], ['fish_minnow', v], [0, v], [7, 1]]) {
            // (the calls without an argument, `[]` and what reads as it, are the honest ones; so is a quest claimed or left with nothing running)
            if (Array.isArray(args) && args.length === 0) continue;
            const r = host.op(WICK, name, args, v);
            expect(r.err, `${who} ${name} ${JSON.stringify(args)?.slice(0, 80)}`).not.toBeNull();
            n++;
          }
    }
    expect(n).toBeGreaterThan(5000);
    expect(snap()).toBe(before);
    // from too far away, from the other end of the realm and from below the ground
    as(host, WICK, () => void (g.p.x += 200));
    for (const [name, args] of [['tallyTake', []], ['tallyPay', []], ['parcelTake', [0]], ['weigh', ['q_light_owed', '', 'Dusk', '']], ['potGive', ['fish_minnow', 1]]] as [string, unknown[]][]) expect(host.op(WICK, name, args).err, name).toBe('range');
    expect(host.op('p_nobody', 'tallyPay', []).err).toBe('not_in');
    expect(snap()).toBe(before);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it('a thousand a second over a real socket: most are dropped or their sender put out, one tally is paid once, no fact goes out, the realm ticks on', async () => {
    const home = dir();
    const cfg = { ...defaultConfig(home, join(home, 'app')), port: 0, folk: 6, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true };
    const app = await startServer(cfg, { log: () => {}, deps: { realm: { warm: 'none', loop: false } } });
    try {
      await app.realmReady;
      const host = app.realm!;
      const g = host.game;
      g.wallClock = () => NOON;
      const text = JSON.stringify({ label: 'a' });
      const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(app.storage.dataDir), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
      const link: string = await new Promise((ok, no) => {
        const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers }, (res) => {
          let t = '';
          res.on('data', (c) => (t += c));
          res.on('end', () => ok(JSON.parse(t).link));
        });
        req.on('error', no);
        req.end(text);
      });
      const { ticket } = (await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': link.split('#k=')[1] } })).json()) as { ticket: string };
      const got: any[] = [];
      let bytes = '';
      const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${ticket}`);
      ws.onmessage = (e) => ((bytes += e.data), got.push(JSON.parse(String(e.data))));
      let closed = false;
      ws.onclose = () => void (closed = true);
      await new Promise((ok) => (ws.onopen = ok));
      ws.send(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION, name: 'Wick' } }));
      await vi.waitFor(() => expect(got.some((m) => m.t === 'snap')).toBe(true), { timeout: 10_000 });
      const pid = host.player!;
      fit(host, pid, 20);
      stand(host, pid, 'gate_wardens');
      expect(host.op(pid, 'tallyTake', []).err).toBeNull();
      as(host, pid, () => {
        g.p.town!.tally!.run!.n = 12;
        accept(g, 'q_light_owed');
      });
      // (the character itself: a flood may end with its player put out)
      const me = mineOf(host, pid);
      const gold = me.gold;
      const flood = async (make: (i: number) => unknown[]) => {
        for (let i = 0; i < 100 && !closed; i++) ws.send(JSON.stringify({ t: 'op', s: 1000 + i, d: { o: make(i)[0], a: make(i)[1] } }));
        await new Promise((ok) => setTimeout(ok, 100));
        host.tick();
      };
      await flood(() => ['tallyPay', []]);
      expect(me.gold - gold).toBe(80);
      expect(g.s.ledger.goldIn.tally).toBe(80);
      for (let k = 0; k < 12 && !closed; k++) await flood((i) => [['tallyPay', 'weigh', 'parcelTake', 'townTalk'][i % 4], [['q_light_owed', 'a', 'b', 'c'], [], [1e9], ['registrar', 'q_light_owed', 'declare']][i % 4]]);
      expect(me.gold - gold).toBe(80);
      expect(host.state).toBe('running');
      for (let i = 0; i < 20; i++) host.tick();
      for (const name of ['Tallow Taper', 'Linus Thrupp', 'rolled, not poured']) expect(bytes, name).not.toContain(name);
      expect(got.filter((m) => m.t === 'ack' && m.d.err === 'busy').length + (closed ? 1 : 0)).toBeGreaterThan(0);
      ws.close(1000);
    } finally {
      await app.close();
    }
  }, 60_000);
});
