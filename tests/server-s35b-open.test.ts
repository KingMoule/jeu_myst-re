// S3.5b W3.1 (docs/design/server-s3.md "Build plan S3.5b"): the crofts are open on the server's realm, as shipped. The croft's
// goals and "A Table Laid for Strangers" are played to their end on a host by ops alone; a claim not bought holds nothing else back.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COOP_COST, HIVE_COST, STALL_REACH_REALM, STRUCT } from '../src/data/homestead';
import { QUEST, REALM_QUEST } from '../src/data/quests';
import { WEB_QUESTS } from '../src/data/questweb';
import { VALE_QUESTS } from '../src/data/questvale';
import { VALE2_QUESTS } from '../src/data/questvale2';
import { FAR_QUESTS } from '../src/data/questfar';
import { REALM_OPEN } from '../src/data/realmclosed';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import type { Actor } from '../src/game/actor';
import { currentGoal } from '../src/game/goalmarker';
import { GOAL_ORDER, GOALS, goalOpen, goalText } from '../src/game/goals';
import { addMat, countMat } from '../src/game/inventory';
import { ensureNeeds, roleNeed } from '../src/game/needs';
import { STAND_IN, defOf, questStatus } from '../src/game/quests';
import { Sim } from '../src/game/sim';
import type { RealmHost } from '../server/realm';
import { BRYN, CLOCK, WICK, as, open, put, type Opened } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-open-'))), dirs[dirs.length - 1]);
afterEach(() => {
  vi.restoreAllMocks();
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});

const LIMIT = 60_000;
const TABLE = 'q_laid_table';
const BARLEY = 'crop_moonbarley';
const COMB = 'honeycomb';
const CAKE = 'food_honeycake';
const FIVE = ['claim', 'raise', 'kitchen', 'skep', 'coop'];

const seat = (h: RealmHost, pid: string) => (h as unknown as { seats: { in: Map<string, { actor: Actor }> } }).seats.in.get(pid)!.actor;
const croft = (h: RealmHost, pid: string) => seat(h, pid).mine.homestead!;
const ticks = (h: RealmHost, n: number) => {
  for (let i = 0; i < n; i++) h.tick();
};
const done = (h: RealmHost, pid: string) => as(h, pid, (g) => [...g.p.goalsDone]);
const has = (h: RealmHost, pid: string, id: string) => as(h, pid, (g) => countMat(g.p.inv, id));
const home = (h: RealmHost, pid: string) => put(h, pid, h.game.world.croft!.gx, h.game.world.croft!.by + 4);
/** At the door of a station of the capital. */
const goTo = (h: RealmHost, pid: string, id: string) => {
  const w = h.game.world;
  const st = w.stations.find((s) => s.id === id)!;
  const [x, y] = w.approachTile(st.x, st.y, st.x, st.y + 3) ?? [st.x, st.y];
  put(h, pid, x, y);
};
const op = (h: RealmHost, pid: string, name: string, ...args: unknown[]) => expect(h.op(pid, name, args), name).toEqual({ err: null });
/** The wall clock (beds, bees and hens go by it) moves on. */
const later = (h: RealmHost, secs: number) => {
  const t = h.game.wallClock() + secs * 1000;
  h.game.wallClock = () => t;
};
/** Gold, skills and the goods asked for: what is under test is what the ops do with them. */
function outfit(h: RealmHost, pid: string, mats: Record<string, number>) {
  as(h, pid, (g) => {
    g.p.gold = 60_000;
    g.p.inv = g.p.inv.map(() => null);
    for (const s of ['cultivation', 'cooking', 'combat'] as const) g.p.xp[s] = Math.max(g.p.xp[s], xpForLevel(30));
    for (const [id, n] of Object.entries(mats)) expect(addMat(g.p.inv, id, n), id).toBe(0);
  });
}
const sum = (...lists: { id: string; qty: number }[][]) => {
  const out: Record<string, number> = {};
  for (const m of lists.flat()) out[m.id] = (out[m.id] ?? 0) + m.qty;
  return out;
};
async function host(folk = 0): Promise<Opened> {
  const o = await open(dir(), { folk });
  o.host.game.wallClock = () => CLOCK;
  return o;
}

describe('the crofts are open on the realm', () => {
  it('as shipped: the plot is there, and its goals and quest are not among the closed', async () => {
    expect(REALM_OPEN.croft).toBe(true);
    const o = await host();
    expect(o.host.game.world.croft).toBeTruthy();
    for (const id of FIVE) expect(goalOpen(GOALS.find((x) => x.id === id)!, GOALS.map((x) => x.id), true), id).toBe(true);
    const claim = GOALS.find((x) => x.id === 'claim')!;
    expect(goalText(claim, true).hint).toBe('Thistledown Croft, an overgrown plot outside the south wall, has no owner yet. Walk out to it and buy the claim (500 gold).');
    expect(goalText(claim, false).hint).toBe(claim.hint);
    // (what the hint says of the way there)
    const hub = o.host.game.world.startAt as { x: number; y: number };
    expect(o.host.game.world.croft!.by).toBeGreaterThan(hub.y);
    await o.close();
  }, LIMIT);

  it('each of the five goals is met by ops alone on a host, and only for the one who did it', async () => {
    const o = await host();
    const h = o.host;
    await h.join(WICK, 'Wick');
    await h.join(BRYN, 'Bryn');
    outfit(h, WICK, { ...sum(STRUCT.storehouse.levels[0].mats, HIVE_COST.mats, COOP_COST.mats), seed_hearthroot: 2 });
    for (const p of [WICK, BRYN]) {
      as(h, p, (g) => void (g.p.goalsDone = GOALS.map((x) => x.id).filter((id) => !FIVE.includes(id))));
      home(h, p);
    }
    const met = () => (ticks(h, 2 * h.hz), done(h, WICK).filter((id) => FIVE.includes(id)));
    expect(met()).toEqual([]);
    op(h, WICK, 'homeClaim');
    expect(met()).toEqual(['claim']);
    op(h, WICK, 'homeBuild', 'storehouse');
    expect(met()).toEqual(['claim', 'raise']);
    op(h, WICK, 'homeSow', 0, 'seed_hearthroot');
    op(h, WICK, 'homeHive');
    op(h, WICK, 'homeCoop');
    expect(met()).toEqual(['claim', 'raise']);
    later(h, 86_400);
    op(h, WICK, 'homeHarvest', 0);
    expect(met()).toEqual(['claim', 'raise', 'kitchen']);
    op(h, WICK, 'homeHoney');
    op(h, WICK, 'homeEggs');
    expect(met()).toEqual(FIVE);
    expect(done(h, BRYN).filter((id) => FIVE.includes(id))).toEqual([]);
    expect(o.errors).toEqual([]);
    await o.close();
  }, LIMIT);

  it('skipped, the claim stays the goal shown, as in solo, and holds back no other goal', () => {
    const before = GOAL_ORDER.slice(0, GOAL_ORDER.findIndex((x) => x.id === 'claim')).map((x) => x.id);
    expect(currentGoal(before, true)?.id).toBe('claim');
    expect(currentGoal(before, false)?.id).toBe('claim');
    expect(currentGoal([...before, 'claim'], true)?.id).not.toBe('claim');
    // everything but the croft's five can be met without it
    const rest = GOALS.filter((x) => goalOpen(x, GOALS.map((y) => y.id), true) && !FIVE.includes(x.id));
    const got: string[] = [];
    for (let more = true; more; ) {
      more = false;
      for (const x of rest) if (!got.includes(x.id) && goalOpen(x, got, true)) (got.push(x.id), (more = true));
    }
    expect(got.length).toBe(rest.length);
    expect(got.length).toBeGreaterThan(20);
  });
});

/** For the crofts' part of each tick, six adventurers stand by the gate, at ease, and think a comb worth much. */
function buyersAtTheGate(h: RealmHost) {
  const proto = Sim.prototype as unknown as { realmCrofts(): void };
  const real = proto.realmCrofts;
  const c = h.game.world.croft!;
  vi.spyOn(proto, 'realmCrofts').mockImplementation(function (this: unknown) {
    const near = h.game.s.agents.slice(0, 6);
    const was = near.map((a) => ({ x: a.x, y: a.y, online: a.online, task: a.task }));
    for (const a of near) {
      a.gold = Math.max(a.gold, 500);
      a.beliefs[COMB] = 100;
      Object.assign(a, { x: c.gx + 0.5, y: c.gy + 1 - STALL_REACH_REALM / 2, online: true, task: { kind: 'idle', until: 0 } });
    }
    try {
      real.call(this);
    } finally {
      near.forEach((a, i) => Object.assign(a, was[i]));
    }
  });
}

describe('A Table Laid for Strangers on a host', () => {
  it('its words there name no gathering; all else of it, and every other quest, is the solo one', async () => {
    const { steps, gloss, nudges, ...rest } = REALM_QUEST[TABLE];
    expect(JSON.stringify([steps, gloss, nudges, rest.clue])).not.toMatch(/gathering:|patron|no gathering/i);
    expect(QUEST[TABLE].steps[4].text).toBe("Bring a gift to a patron's gathering, or fill an adventurer's Need on the Contract Board.");
    const { steps: s0, gloss: g0, nudges: n0, ...rest0 } = QUEST[TABLE];
    expect(rest).toEqual(rest0);
    expect(steps.map((s) => ({ ...s, text: '' }))).toEqual(s0.map((s) => ({ ...s, text: '' })));
    expect([gloss!.length, nudges!.length]).toEqual([g0!.length - 1, n0!.length]);
    // (those of questweb.ts and questvale.ts only tell where this world has a thing: questweb.test.ts)
    const WEB = [...WEB_QUESTS, ...VALE_QUESTS, ...VALE2_QUESTS, ...FAR_QUESTS].map((q) => q.id);
    const bare = ({ nudges: _n, steps: st, ...q }: (typeof QUEST)[string]) => ({ ...q, steps: st.map((x) => ({ ...x, text: '' })) });
    for (const id of WEB) expect(bare(REALM_QUEST[id]), id).toEqual(bare(QUEST[id]));
    for (const id in QUEST) if (id !== TABLE && !WEB.includes(id)) expect(REALM_QUEST[id], id).toBe(QUEST[id]);
    const o = await host();
    expect(defOf(o.host.game, TABLE)).toBe(REALM_QUEST[TABLE]);
    await o.close();
  }, LIMIT);

  it('by ops, from the notice to the claim; whoever holds the guest\'s part is fed; paid once', async () => {
    const o = await host(40);
    const h = o.host;
    await h.join(WICK, 'Wick');
    outfit(h, WICK, { ...sum(HIVE_COST.mats), seed_moonbarley: 8 });
    const at = () => as(h, WICK, (g) => (g.p.quests!.a[TABLE] ? [g.p.quests!.a[TABLE].s, g.p.quests!.a[TABLE].c] : questStatus(g, TABLE)));
    home(h, WICK);
    op(h, WICK, 'homeClaim');
    op(h, WICK, 'homeHive');
    // (not before their own hive has given)
    as(h, WICK, (g) => void (g.p.goalsDone = GOALS.map((x) => x.id).filter((id) => id !== 'skep')));
    expect(h.op(WICK, 'questAccept', [TABLE]).err).toBe('refused');
    later(h, 3600);
    op(h, WICK, 'homeHoney');
    ticks(h, 2 * h.hz);
    expect(done(h, WICK)).toContain('skep');
    op(h, WICK, 'questAccept', TABLE);
    expect(at()).toEqual([0, 0]);

    for (let i = 0; i < 6 && as(h, WICK, (g) => g.p.quests!.a[TABLE].s) === 0; i++) {
      op(h, WICK, 'homeSowAll', 'seed_moonbarley');
      later(h, 7200);
      op(h, WICK, 'homeHarvestAll');
    }
    expect(at()).toEqual([1, 0]);
    for (let i = 0; i < 4 && as(h, WICK, (g) => g.p.quests!.a[TABLE].s) === 1; i++) (later(h, 86_400), op(h, WICK, 'homeHoney'));
    expect(at()).toEqual([2, 0]);

    // (more combs for the cakes and the stall)
    for (let i = 0; i < 2; i++) (later(h, 86_400), op(h, WICK, 'homeHoney'));
    expect(has(h, WICK, COMB)).toBeGreaterThanOrEqual(16);
    expect(has(h, WICK, BARLEY)).toBeGreaterThanOrEqual(4);
    goTo(h, WICK, 'hearth');
    op(h, WICK, 'craftStart', RECIPES.find((r) => r.outMat?.id === CAKE)!.id, 4);
    ticks(h, 15 * h.hz);
    expect(has(h, WICK, CAKE)).toBe(4);
    expect(at()).toEqual([3, 0]);

    home(h, WICK);
    op(h, WICK, 'homeStock', COMB);
    op(h, WICK, 'homePrice', 10);
    buyersAtTheGate(h);
    for (let i = 0; i < 20 && as(h, WICK, (g) => g.p.quests!.a[TABLE].s) === 3; i++) ticks(h, 60 * h.hz);
    vi.restoreAllMocks();
    expect(croft(h, WICK).sold!.n).toBeGreaterThanOrEqual(4);
    expect(at()).toEqual([4, 0]);

    // an adventurer's Need on the board
    const poster = h.game.s.agents[1];
    poster.gold = 5000;
    ensureNeeds(h.game.s).open.push({ id: 700_000, kind: 'inputs', by: poster.id, name: poster.name, hub: 'town', mat: 'log_oak', qty: 3, why: 'test', pay0: 30, postedAt: h.game.now, expiresAt: h.game.now + 999 });
    as(h, WICK, (g) => void addMat(g.p.inv, 'log_oak', 3));
    goTo(h, WICK, 'contracts');
    op(h, WICK, 'playerFill', 700_000);
    expect(at()).toEqual([5, 0]);

    // three cakes to whoever holds the part: their Need on the board, or the cook at the Hearth
    ticks(h, 2 * h.hz);
    const who = as(h, WICK, (g) => g.p.quests!.a[TABLE].who);
    expect(who).toBeTruthy();
    if (who === STAND_IN) (goTo(h, WICK, 'hearth'), op(h, WICK, 'questHandOver', TABLE));
    else op(h, WICK, 'playerFill', as(h, WICK, () => roleNeed(h.game.s, TABLE, seat(h, WICK).ref))!.id);
    expect(has(h, WICK, CAKE)).toBe(1);
    expect(at()).toEqual([QUEST[TABLE].steps.length, 0]);
    const gold = as(h, WICK, (g) => g.p.gold);
    op(h, WICK, 'questClaim', TABLE);
    expect(as(h, WICK, (g) => g.p.gold) - gold).toBe(QUEST[TABLE].reward.gold);
    expect(h.op(WICK, 'questClaim', [TABLE]).err).toBeTruthy();
    expect(at()).toBe('done');
    expect(o.errors).toEqual([]);
    expect(h.status().folk.errors).toBe(0);
    await o.close();
  }, LIMIT);
});
