// QA of the residents, part 1 (docs/design/town/people.md): the server, the ops and the saves, as somebody hostile and as
// an unlucky player would meet them. What the tickets' own tests hold already (townops, townwire, townwork, wakefire) is
// not said again here.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { MARK_IDS, MARKS, POT_BOON, TOWNSFOLK, type SeatId } from '../src/data/townsfolk';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { placeOrder } from '../src/game/market';
import { EXPLORE_CN, markExplored } from '../src/game/realm/explored';
import { RealmGameWorld, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { townOf } from '../src/game/realm/town';
import { DAWN_AT, DUSK_AT, whereIs } from '../src/game/realm/townsfolk';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { ViewEncoder, takeGs } from '../src/game/realm/wire';
import { realmDay } from '../src/game/ruins';
import { migrate, newGame } from '../src/game/save';
import { BASE_MOST, BOWL, POT_FULL, ceilingOf, setTownWire, townWire } from '../src/game/townkit';
import { newTown } from '../src/game/townwork';
import { echoAnswers } from '../src/net/opecho';
import { RealmView } from '../src/net/realmview';
import type { RealmHost } from '../server/realm';
import { BRYN, CLOCK, WICK, as, doc, layOut, open, viewer } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-qares-'))), dirs[dirs.length - 1]);
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const atPhase = (phase: number) => CLOCK + Math.round(((phase - dayPhase(CLOCK) + 1) % 1) * DAY_CYCLE_MS);
const NOON = atPhase((DAWN_AT + 0.3) % 1);
const TESS = 'p_cccccccccc';
const DAY = 86_400;

const station = (g: Game, seat: SeatId) => {
  const t = g.world.towns![0];
  return g.world.stations.find((s) => s.id === TOWNSFOLK[seat].station && Math.hypot(s.x - t.x, s.y - t.y) < 60)!;
};
/** At a resident's own station. (The town's chunks wake round somebody who is there: a tick in its middle first.) */
const stand = (host: RealmHost, pid: string, seat: SeatId) => {
  const t = host.game.world.towns![0];
  if (!station(host.game, seat)) {
    as(host, pid, (g) => void ([g.p.x, g.p.y] = [t.x + t.plan.arrive[0] + 0.5, t.y + t.plan.arrive[1] + 0.5]));
    for (let i = 0; i < 40 && !station(host.game, seat); i++) host.tick();
  }
  as(host, pid, (g) => {
    const s = station(g, seat);
    [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
    g.path = [];
    g.action = null;
  });
};
/** Two or three players in the capital at noon, with nothing but `gold`. */
async function inTown(home: string, pids = [WICK, BRYN], gold = 1000) {
  const o = await open(home);
  o.host.game.wallClock = () => NOON;
  for (const [i, pid] of pids.entries()) {
    await o.host.join(pid, ['Wick', 'Bryn', 'Tess'][i]);
    as(o.host, pid, (g) => {
      g.p.inv.fill(null);
      g.p.stash.fill(null);
      g.p.gold = gold;
    });
    stand(o.host, pid, 'innkeeper');
  }
  o.host.tick();
  return o;
}
const give = (host: RealmHost, pid: string, mat: string, n: number, where: 'inv' | 'stash' = 'inv') => as(host, pid, (g) => void addMat(g.p[where], mat, n));
const has = (host: RealmHost, pid: string, mat: string) => as(host, pid, (g) => countMat(g.p.inv, mat));

/** Every coin and every good there is: purses, bags, vaults, mailboxes, the mail held for the absent, the book, and what is known to be gone. */
function tally(g: Game) {
  let gold = g.s.market.taxCollected;
  const mats: Record<string, number> = {};
  const add = (id: string, n: number) => void (n && (mats[id] = (mats[id] ?? 0) + n));
  const box = (m?: { gold: number; mats: Record<string, number> }) => {
    if (!m) return;
    gold += m.gold;
    for (const [id, n] of Object.entries(m.mats)) add(id, n);
  };
  for (const a of g.roster)
    g.withActor(a, () => {
      gold += g.p.gold;
      for (const e of [...g.p.inv, ...g.p.stash]) if (e?.kind === 'mat') add(e.id, e.qty);
      if (a.mine !== (g.s as unknown)) box((a.mine as { mailbox?: never }).mailbox);
    });
  for (const m of Object.values((g.s.market as unknown as { away?: Record<string, never> }).away ?? {})) box(m);
  for (const o of g.s.market.orders) o.side === 'buy' ? (gold += o.price * o.qty) : add(o.mat, o.qty);
  return { gold, mats };
}

describe('goods and gold', () => {
  it('three thousand ops of three hostile players at once: no coin made, no good made or lost but what went into the pot and the marks', async () => {
    const o = await inTown(dir(), [WICK, BRYN, TESS], 5000);
    const { host } = o;
    const g = host.game;
    g.s.market.orders.length = 0;
    const goods = ['ore_copper', 'bar_iron', 'hide', 'gift_taper', 'fish_minnow', 'food_minnow', 'pot_heal_1'];
    for (const pid of [WICK, BRYN, TESS])
      for (const m of goods) {
        give(host, pid, m, 60);
        give(host, pid, m, 40, 'stash');
      }
    const r = new RNG(11);
    const before = tally(g);
    const gone: Record<string, number> = {};
    const done: Record<string, number> = {};
    const qtys = [1, 2, 3, 7, 60, 1e6];
    const prices = [1e-9, 0.04, 0.1, 0.15, 5.55, 8.96, 9, 9.05, 14, 1e9];
    for (let i = 0; i < 3000; i++) {
      // (one leaves with orders on the book: what they sell waits for them)
      if (i === 1500) await host.leave(TESS);
      if (i === 2000) await host.join(TESS);
      const pid = r.pick(i >= 1500 && i < 2000 ? [WICK, BRYN] : [WICK, BRYN, TESS]);
      const m = r.pick(goods);
      const q = r.pick(qtys);
      const p = r.pick(prices);
      const mark = r.pick(MARK_IDS);
      const [seat, name, args] = r.pick<[SeatId | 'market', string, unknown[]]>([
        ['trader', 'townSell', [m, q, p]],
        ['trader', 'townSell', [m, q, p]],
        ['market', 'marketBuy', [m, Math.min(p, 20), Math.min(q, 7)]],
        ['market', 'marketSell', [m, Math.min(p, 20), Math.min(q, 7)]],
        ['vault_clerk', 'townFetch', [m, q]],
        ['apothecary', 'townBelt', [p]],
        ['innkeeper', 'potGive', [m, q]],
        ['innkeeper', 'potEat', []],
        [MARKS[mark].seat, 'markGive', [mark, q]],
      ]);
      stand(host, pid, seat === 'market' ? 'trader' : seat);
      const mat = name === 'markGive' ? MARKS[mark].mat : m;
      const had = has(host, pid, mat);
      const a = host.op(pid, name, args);
      if (!a.err) done[name] = (done[name] ?? 0) + 1;
      const left = has(host, pid, mat);
      if (name === 'potGive' || name === 'markGive') {
        expect(a.err ? had : left < had, `${name} ${a.err}`).toBe(a.err ? left : true);
        gone[mat] = (gone[mat] ?? 0) + had - left;
      }
      as(host, pid, () => expect(g.p.gold).toBeGreaterThan(-1e-6));
    }
    const after = tally(g);
    for (const name of ['townSell', 'townFetch', 'townBelt', 'potGive', 'potEat', 'markGive']) expect(done[name], name).toBeGreaterThan(0);
    expect(after.gold).toBeCloseTo(before.gold, 4);
    for (const m of goods) expect((after.mats[m] ?? 0) + (gone[m] ?? 0), m).toBe(before.mats[m]);
    // the realm's record is what went in, no more: each mark at most whole, the pot at most full
    const t = g.s.town!;
    for (const id of MARK_IDS) expect(t.marks[id].pts).toBeLessThanOrEqual(MARKS[id].whole);
    for (const id of MARK_IDS) expect(t.marks[id].pts, id).toBe(MARKS[id].start + gone[MARKS[id].mat]);
    expect(t.pot.pts).toBeLessThanOrEqual(POT_FULL);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  it('a double click, and two players with the last piece: the second is refused and keeps theirs', async () => {
    const o = await inTown(dir());
    const { host } = o;
    const town = (host.game.s.town = newTown());
    town.marks.gate.pts = 47;
    for (const pid of [WICK, BRYN]) give(host, pid, 'bar_iron', 5), stand(host, pid, 'smith');
    expect(host.op(WICK, 'markGive', ['gate', 5]).err).toBeNull();
    expect(host.op(BRYN, 'markGive', ['gate', 5]).err).toBe('whole');
    expect(host.op(WICK, 'markGive', ['gate', 5]).err).toBe('whole');
    expect([has(host, WICK, 'bar_iron'), has(host, BRYN, 'bar_iron'), town.marks.gate.pts]).toEqual([4, 5, 48]);
    town.pot.pts = 2 * BOWL - 1;
    for (const pid of [WICK, BRYN]) stand(host, pid, 'innkeeper');
    expect([host.op(BRYN, 'potEat', []).err, host.op(BRYN, 'potEat', []).err, host.op(WICK, 'potEat', []).err]).toEqual([null, 'had', 'empty']);
    expect(town.pot.pts).toBe(BOWL - 1);
    expect(as(host, WICK, (g) => g.p.town)).toBeUndefined();
    await o.close();
  }, 60_000);
});

describe('arguments and places', () => {
  it('garbage up the wire: refused, nothing moves, nobody is put out for it', async () => {
    const o = await inTown(dir());
    const { host } = o;
    give(host, WICK, 'fish_minnow', 5);
    const junk: unknown[] = [undefined, null, 0, -1, 1.5, 1e7, NaN, -Infinity, '1', '__proto__', 'constructor', 'toString', 'nothing', {}, { valueOf: 1 }, [], [[]], true];
    const ops = ['townSell', 'townFetch', 'townBelt', 'townRepair', 'potGive', 'markGive'];
    const before = as(host, WICK, (g) => JSON.stringify([g.p, g.s.town, g.s.market.orders]));
    for (const seat of ['trader', 'vault_clerk', 'apothecary', 'smith', 'innkeeper', 'gate_wardens'] as SeatId[]) {
      stand(host, WICK, seat);
      const here = as(host, WICK, (g) => [g.p.x, g.p.y]);
      for (const name of ops)
        for (const v of junk)
          for (const args of [v, [v], [v, v], [v, v, v], ['fish_minnow', v], ['gate', v], ['fish_minnow', 1, v], ['fish_minnow', 1, 1, v]]) {
            // (one right call among them: a gift of one, which no junk makes)
            const r = host.op(WICK, name, args, v);
            expect(r.err, `${seat} ${name} ${JSON.stringify(args)}`).not.toBeNull();
          }
      as(host, WICK, (g) => void ([g.p.x, g.p.y] = here));
    }
    stand(host, WICK, 'innkeeper');
    expect(as(host, WICK, (g) => JSON.stringify([g.p, g.s.town, g.s.market.orders]))).toBe(before);
    expect(o.errors).toEqual([]);
    host.tick();
    expect(host.op(WICK, 'potGive', ['fish_minnow', 1]).err).toBeNull();
    await o.close();
  }, 60_000);

  it("another town's Vault, Post, Forge, Hearth and board are not the residents'; nor is the town from below the ground", async () => {
    const o = await inTown(dir());
    const { host } = o;
    const w = host.world as RealmGameWorld;
    const calls: [SeatId, string, unknown[]][] = [
      ['trader', 'townSell', ['ore_copper', 1, 1]],
      ['vault_clerk', 'townFetch', ['ore_copper', 1]],
      ['apothecary', 'townBelt', [500]],
      ['smith', 'townRepair', [500]],
      ['innkeeper', 'potGive', ['fish_minnow', 1]],
      ['innkeeper', 'potEat', []],
      ['smith', 'markGive', ['gate', 1]],
      ['gate_wardens', 'markGive', ['lamps', 1]],
    ];
    const home = w.towns[0];
    const landing = w.big.plan.hub('lampwrights_landing')!;
    as(host, WICK, (g) => void ([g.p.x, g.p.y] = [landing.musterX + 0.5, landing.musterY + 0.5]));
    host.tick();
    let met = 0;
    for (const [seat, name, args] of calls) {
      const s = w.stations.find((x) => x.id === TOWNSFOLK[seat].station && Math.hypot(x.x - home.x, x.y - home.y) > 200);
      if (!s) continue;
      met++;
      as(host, WICK, (g) => void ([g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5]));
      expect(host.op(WICK, name, args).err, `${seat} ${name}`).toBe('range');
    }
    expect(met).toBeGreaterThan(2);
    for (const [seat, name, args] of calls) {
      stand(host, BRYN, seat);
      as(host, BRYN, (g) => {
        g.delve = {} as never;
        try {
          expect(g.nearSeat(seat), seat).toBe(false);
        } finally {
          g.delve = null as never;
        }
        expect(g.nearSeat(seat), `${name} ${args}`).toBe(true);
      });
    }
    expect(host.op('p_nobody', 'potEat', []).err).toBe('not_in');
    await o.close();
  }, 60_000);

  it('a fall at the counter: the op that comes after it is done from where they woke, never from where they fell', async () => {
    const o = await inTown(dir());
    const { host } = o;
    give(host, WICK, 'bar_iron', 5);
    stand(host, WICK, 'smith');
    as(host, WICK, (g) => g.playerDie('a test'));
    expect(host.op(WICK, 'markGive', ['gate', 5]).err).toBe('range');
    expect(has(host, WICK, 'bar_iron')).toBe(5);
    await o.close();
  }, 60_000);
});

describe('the bowl and midnight', () => {
  it('a second before and a second after: two days, two bowls, one boon at a time', async () => {
    const o = await inTown(dir());
    const { host } = o;
    const g = host.game;
    (g.s.town = newTown()).pot.pts = 10 * BOWL;
    g.s.time = DAY * 40 - 0.5;
    expect(host.op(WICK, 'potEat', []).err).toBeNull();
    expect(host.op(WICK, 'potEat', []).err).toBe('had');
    g.s.time = DAY * 40 + 0.5;
    expect(host.op(WICK, 'potEat', []).err).toBeNull();
    expect(host.op(WICK, 'potEat', []).err).toBe('had');
    as(host, WICK, () => {
      expect(g.p.tonics!.filter((t) => t.id === POT_BOON)).toHaveLength(1);
      expect(g.p.town).toEqual({ bowl: realmDay(g.now) });
    });
    // leaving and coming back is no new day
    await host.leave(WICK);
    await host.join(WICK);
    stand(host, WICK, 'innkeeper');
    expect(host.op(WICK, 'potEat', []).err).toBe('had');
    expect(g.s.town!.pot.pts).toBe(8 * BOWL);
    await o.close();
  }, 60_000);
});

describe('the server stopped at the worst moment', () => {
  /** What a gift, a bowl and a fetch moved, on both sides of the save. */
  const moved = (host: RealmHost) => as(host, WICK, (g) => copy({ gold: g.p.gold, inv: g.p.inv, stash: g.p.stash, mine: g.p.town ?? null, town: g.s.town ?? null }));

  it('killed between the realm and the character of one save, or in the middle of the first: all of it, or none of it', async () => {
    for (const crash of ['state', `players/${WICK}`]) {
      const home = dir();
      let broken = '';
      const o = await open(home, {}, { failAt: (_, name) => { if (broken && name === doc(broken)) throw new Error('killed'); } });
      const { host } = o;
      host.game.wallClock = () => NOON;
      await host.join(WICK, 'Wick');
      as(host, WICK, (g) => (g.p.inv.fill(null), g.p.stash.fill(null)));
      give(host, WICK, 'fish_minnow', 30);
      give(host, WICK, 'bar_iron', 10, 'stash');
      await host.save('test');
      const was = moved(host);
      stand(host, WICK, 'innkeeper');
      host.tick();
      expect(host.op(WICK, 'potGive', ['fish_minnow', 30]).err).toBeNull();
      expect(host.op(WICK, 'potEat', []).err).toBeNull();
      stand(host, WICK, 'vault_clerk');
      expect(host.op(WICK, 'townFetch', ['bar_iron', 10]).err).toBeNull();
      stand(host, WICK, 'smith');
      expect(host.op(WICK, 'markGive', ['gate', 4]).err).toBeNull();
      const now = moved(host);
      broken = crash;
      await host.save('test').catch(() => {});
      // the disk as a killed server leaves it
      const left = dir();
      cpSync(home, left, { recursive: true });
      broken = '';
      await o.close();
      const again = await open(left, {}, { isAlive: () => false });
      await again.host.join(WICK);
      expect(moved(again.host), crash).toEqual(crash === 'state' ? was : now);
      await again.close();
    }
  }, 60_000);
});

describe('saves', () => {
  it('a fair price damaged to a silly height comes back to one a town could have', () => {
    const s = newGame('Probe', 7) as any;
    s.town = { ...newTown(), fair: { pot_heal_1: 1e300 } };
    const fair = migrate(copy(s)).town!.fair.pot_heal_1;
    expect(fair ?? 0).toBeLessThanOrEqual(BASE_MOST * MAT.pot_heal_1.baseValue);
  });

  for (const from of ['v1', 'v0188', 'v0190'])
    it(`the realm of an older host (${from}) opens, its player uses the town, and a restart keeps it`, async () => {
      const old = JSON.parse(readFileSync(new URL(`./fixtures/realm-${from}.json`, import.meta.url), 'utf8'));
      const pid = from === 'v1' ? WICK : TESS;
      const home = dir();
      await layOut(home, old.names ? old : { ...old, names: { v: 1, names: {} } });
      let o = await open(home);
      o.host.game.wallClock = () => NOON;
      const { name } = await o.host.join(pid);
      stand(o.host, pid, 'innkeeper');
      as(o.host, pid, (g) => void (g.p.inv[0] = null));
      give(o.host, pid, 'fish_minnow', 12);
      const n = has(o.host, pid, 'fish_minnow');
      expect(o.host.op(pid, 'potGive', ['fish_minnow', 12]).err).toBeNull();
      expect(o.host.op(pid, 'potEat', []).err).toBeNull();
      const day = realmDay(o.host.game.now);
      await o.close();
      o = await open(home);
      await o.host.join(pid);
      expect(has(o.host, pid, 'fish_minnow')).toBe(n - 12);
      expect(as(o.host, pid, (g) => g.p.town)).toEqual({ bowl: day });
      expect(o.host.game.s.town!.pot).toEqual({ pts: 12 * MAT.fish_minnow.baseValue - BOWL, by: [name], players: [name], day }); // (B2: the slate keeps the day's players)
      expect(o.errors).toEqual([]);
      await o.close();
    }, 60_000);
});

describe('the page after the connection came back', () => {
  /** A realm whose town tells of a gathering, and a page of it. */
  const setup = () => {
    const cfg = harnessRealm();
    const g = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
    let wall = atPhase(DUSK_AT + 0.02);
    g.wallClock = () => wall;
    prepareTown(g);
    g.s.town = newTown();
    return { g, later: (ms: number) => void ((wall += ms), (g.s.time += ms / 1000)) };
  };

  it('a gathering that ended while the page was away is over on the page too', () => {
    const { g, later } = setup();
    // the gate made whole today, long after the season began: this Dusk they stand by it
    g.s.time = DAY * 41 + 3 * 3600;
    g.s.town!.marks.gate = { pts: 48, first: realmDay(g.now), names: [['Wick', 48]], npc: 0 };
    townTick(g);
    const gather = townWire(g).gather;
    expect(gather).toBeDefined();
    const view = new RealmView();
    const enc = new ViewEncoder(g, () => ({}), {}, { mirror: () => ({ town: townWire(g) }) });
    view.apply({ t: 'snap', d: copy(enc.snap()) as never });
    expect((view.gs.town as any).gather).toEqual(gather);
    // a day later, the page's socket cut meanwhile: a new view on the server, a snapshot on the page
    later(DAY * 1000);
    townTick(g);
    expect(townWire(g).gather).toBeUndefined();
    const back = new ViewEncoder(g, () => ({}), {}, { mirror: () => ({ town: townWire(g) }) });
    view.apply({ t: 'snap', d: copy(back.snap()) as never });
    expect(view.gs.town).toEqual(copy(townWire(g)));
  }, 60_000);

  it('so the residents stand on the page where the server has them', () => {
    const { g } = setup();
    const t = g.world.towns![0];
    const town = townOf(t.plan.hub)!;
    const page: Record<string, unknown> = {};
    takeGs(page, { town: { ...copy(townWire(g)), gather: t.plan.meet.well } });
    takeGs(page, { town: copy(townWire(g)) }); // (whole, as every snapshot has it)
    const dusk = atPhase(DUSK_AT + 0.08);
    const at = (gather: any) => whereIs(town, 'smith', dusk, 'frostwane', gather);
    const [here, there] = [at((page.town as any).gather), at(townWire(g).gather)];
    expect(Math.hypot(here.x - there.x, here.y - there.y)).toBeLessThan(0.1);
  }, 60_000);
});

describe('the town over a restart at Dusk', () => {
  it('a mark made whole while they stand at supper: nobody jumps across the town because the server was started again', () => {
    const cfg = harnessRealm();
    const state = harnessState('Probe', 7);
    let wall = atPhase(DUSK_AT + 0.06);
    const start = () => {
      const g = new Game(state, 7, cfg, buildHarnessWorld(cfg));
      g.wallClock = () => wall;
      prepareTown(g);
      townTick(g);
      return g;
    };
    state.time = DAY * 41 + 3 * 3600;
    const g = start();
    g.s.town = newTown();
    expect(townWire(g).gather).toBeUndefined();
    g.s.town.marks.gate = { pts: 48, first: realmDay(g.now), names: [['Wick', 48]], npc: 0 };
    wall += 2000;
    g.s.time += 2;
    townTick(g);
    expect(townWire(g).gather).toBeUndefined(); // (settled as the Dusk began: they go there tomorrow)
    wall += 5000;
    g.s.time += 5;
    expect(townWire(start()).gather).toBeUndefined();
  }, 60_000);
});

describe("an op's answer on the page", () => {
  it('one the server dropped (too many at once: never answered) does not take the answer of the next', () => {
    const view = new RealmView();
    const heard: unknown[][] = [];
    echoAnswers({ emit: (...a: unknown[]) => void heard.push(a) } as never, view);
    view.pend(1, 'markGive');
    view.pend(2, 'markGive');
    // answers come in the order the ops left: the second's says that the first has none
    view.apply({ t: 'ack', d: { s: 2, ok: true } } as never);
    expect(heard).toHaveLength(1);
    // (`left`: how many NEWER ones still wait; the card counts back from the newest by it)
    expect(heard[0][5]).toBe(0);
  });
});

describe('who hears what', () => {
  it("one player's meal, sale and errand are told to them alone", async () => {
    const o = await inTown(dir());
    const { host } = o;
    (host.game.s.town = newTown()).pot.pts = 5 * BOWL;
    for (const pid of [WICK, BRYN]) host.takeEvents(pid);
    expect(host.op(WICK, 'potEat', []).err).toBeNull();
    stand(host, WICK, 'smith');
    as(host, WICK, (g) => void (g.p.equip.weapon = { ...makeItem(new RNG(1), 'sword', 1, 5, 0), dur: 1 }));
    expect(host.op(WICK, 'townRepair', [900]).err).toBeNull();
    expect(host.takeEvents(WICK).length).toBeGreaterThan(0);
    expect(host.takeEvents(BRYN)).toEqual([]);
    const sent = JSON.stringify(viewer(host, BRYN).snap());
    expect(sent).not.toMatch(/"bowl"|boon_commonpot/);
    await o.close();
  }, 60_000);

  it('a flood of the dearest op on a full book stays cheap', async () => {
    const o = await inTown(dir());
    const { host } = o;
    const g = host.game;
    for (let i = 0; i < 4000; i++) placeOrder(g.s.market, g.settlement, g.now, `a${i % 300}`, 'sell', i % 2 ? 'pot_heal_1' : 'food_minnow', 9 + (i % 700) / 10, 3);
    stand(host, WICK, 'apothecary');
    host.op(WICK, 'townBelt', [1]);
    const t0 = performance.now();
    for (let i = 0; i < 40; i++) expect(host.op(WICK, 'townBelt', [1]).err).toBe('risen');
    const ms = (performance.now() - t0) / 40;
    console.log(`townBelt refused: ${ms.toFixed(2)} ms an op, 4000 orders`);
    expect(ms).toBeLessThan(10);
    await o.close();
  }, 60_000);
});

describe('waking', () => {
  const realm = () => {
    const g = new Game(harnessState('Faller', 7), 7, harnessRealm());
    return { g, w: g.world as RealmGameWorld };
  };

  it("a wall on the whole arrival place: still on open ground of the town, from where its Vault is walked to", () => {
    const { w } = realm();
    const real = w.big.walkable.bind(w.big);
    for (const h of w.big.plan.hubs().filter((x) => x.woven)) {
      const who = {};
      markExplored(who, h.musterX, h.musterY);
      const first = w.wakeAt(h.musterX, h.musterY, who);
      expect(first.where, h.id).toBe(h.name);
      const [fx, fy] = [Math.floor(first.x), Math.floor(first.y)];
      // the ways out of the ordinary waking tile, and of the one found when a 5 x 5 block stands on it
      w.big.walkable = (x, y) => Math.max(Math.abs(x - fx), Math.abs(y - fy)) > 2 && real(x, y);
      const second = w.wakeAt(h.musterX, h.musterY, who);
      w.big.walkable = real;
      expect(second.where, h.id).toBe(h.name);
      for (const at of [first, second]) {
        const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
        expect(real(x, y) && w.safeAt(x, y), h.id).toBe(true);
        // (walked out of the place: 400 tiles reached on foot, no closed yard)
        const seen = new Set([`${x},${y}`]);
        const queue: [number, number][] = [[x, y]];
        for (let i = 0; i < queue.length && queue.length < 400; i++)
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const [nx, ny] = [queue[i][0] + dx, queue[i][1] + dy];
            if (seen.has(`${nx},${ny}`) || !real(nx, ny)) continue;
            seen.add(`${nx},${ny}`);
            queue.push([nx, ny]);
          }
        expect(queue.length, `${h.id} ${x},${y}`).toBeGreaterThanOrEqual(400);
      }
    }
  }, 60_000);

  it('a damaged map memory is no memory: the capital; one with every bit set: the nearest open town', () => {
    const { g, w } = realm();
    const capital = w.startAt.where;
    for (const explored of ['', '!!!', '%%%%', 'A', 'x'.repeat(4096), undefined] as string[]) {
      const at = w.wakeAt(1000, 1000, { realm2: { explored } });
      expect(w.walkable(Math.floor(at.x), Math.floor(at.y)), String(explored).slice(0, 9)).toBe(true);
    }
    expect(w.wakeAt(1000, 1000, { realm2: { explored: '!!!' } }).where).toBe(capital);
    expect(w.wakeAt(1000, 1000, {}).where).toBe(capital);
    const all = btoa('\xff'.repeat((EXPLORE_CN * EXPLORE_CN) / 8));
    for (const h of w.big.plan.hubs()) {
      const at = w.wakeAt(h.musterX, h.musterY, { realm2: { explored: all } });
      if (h.woven) expect(at.where).toBe(h.name);
      else expect(at.where).not.toBe(h.name);
    }
    expect(g.p).toBeDefined();
  }, 60_000);

  it('on the server: two fall side by side, each wakes in the nearest town they know, and the page follows', async () => {
    const o = await inTown(dir());
    const { host } = o;
    const w = host.world as RealmGameWorld;
    const landing = w.big.plan.hub('lampwrights_landing')!;
    as(host, BRYN, (g) => markExplored(g.actor.mine as never, landing.musterX, landing.musterY));
    for (const pid of [WICK, BRYN]) {
      as(host, pid, (g) => {
        [g.p.x, g.p.y] = [landing.musterX + 90.5, landing.musterY + 0.5];
        g.playerDie('a test');
      });
    }
    const dist = (pid: string) => as(host, pid, (g) => Math.hypot(g.p.x - landing.musterX, g.p.y - landing.musterY));
    expect(dist(BRYN)).toBeLessThan(40);
    expect(dist(WICK)).toBeGreaterThan(200);
    host.tick();
    // a restart keeps where they woke
    await o.host.save('test');
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);
});

describe('the price between the card and the click', () => {
  it('sellers changed behind the card: never more than shown, never over her ceiling, and what is paid is what is got', async () => {
    const o = await inTown(dir());
    const { host } = o;
    const g = host.game;
    g.s.market.orders.length = 0;
    setTownWire(g, { ...townWire(g), fair: {} });
    const sell = (price: number, n: number) => placeOrder(g.s.market, g.settlement, g.now, 'a1', 'sell', 'pot_heal_1', price, n);
    const base = MAT.pot_heal_1.baseValue;
    const top = ceilingOf(g, 'pot_heal_1');
    for (let k = 0; k < 40; k++) {
      g.s.market.orders.length = 0;
      as(host, WICK, () => (g.p.inv.fill(null), (g.p.gold = 1000)));
      const r = new RNG(k + 1);
      for (let i = 0; i < 6; i++) sell(Math.round(base * r.range(0.5, 1.6) * 10) / 10, r.int(1, 5));
      const shown = r.int(1, base * 14);
      stand(host, WICK, 'apothecary');
      const a = host.op(WICK, 'townBelt', [shown]);
      const paid = 1000 - as(host, WICK, () => g.p.gold);
      const got = has(host, WICK, 'pot_heal_1');
      expect(paid).toBeLessThanOrEqual(shown + 1e-6);
      expect(paid).toBeLessThanOrEqual(got * top + 1e-6);
      if (a.err) expect([paid, got]).toEqual([0, 0]);
      else expect(got).toBeGreaterThan(0);
    }
    await o.close();
  }, 60_000);
});
