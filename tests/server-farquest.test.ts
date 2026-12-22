// The quests a player of the shared realm is offered wherever they stand (tests/realmfar.test.ts) can be finished there with
// what is open today: each played to its claim on a host, by the ops and clicks a page sends. The goods are handed over; that
// the open lands give them is the last test's.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { QUEST } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { SKIFF_GOODS } from '../src/data/places';
import { xpForLevel } from '../src/data/skills';
import { applyElite } from '../src/game/elites';
import { GOAL_ORDER } from '../src/game/goals';
import { addMat, countMat } from '../src/game/inventory';
import { ensurePlaces } from '../src/game/places';
import { questStatus, sanitizeQuests } from '../src/game/quests';
import type { DayPart } from '../src/render/daylight';
import type { RealmHost } from '../server/realm';
import { at as clockAt } from './questkit';
import { BRYN, WICK, as, open, put, type Opened } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-far-'))), dirs[dirs.length - 1]);
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const LIMIT = 90_000;
const ticks = (h: RealmHost, n: number) => {
  for (let i = 0; i < n; i++) h.tick();
};
const op = (h: RealmHost, pid: string, name: string, ...args: unknown[]) => expect(h.op(pid, name, args), name).toEqual({ err: null });
const stage = (h: RealmHost, pid: string, id: string) => as(h, pid, (g) => (g.p.quests!.a[id] ? g.p.quests!.a[id].s : questStatus(g, id)));
const hour = (h: RealmHost, part: DayPart) => void (h.game.wallClock = () => clockAt(part));
const give = (h: RealmHost, pid: string, mats: Record<string, number>) => as(h, pid, (g) => { for (const id in mats) expect(addMat(g.p.inv, id, mats[id]), id).toBe(0); });
/** Beside (x, y), its ground awake. */
function beside(h: RealmHost, pid: string, x: number, y: number) {
  const [ax, ay] = h.game.world.approachTile(x, y, x, y + 3) ?? [x, y];
  put(h, pid, ax, ay);
  ticks(h, 60);
}
/** To the capital's station `id`. */
function station(h: RealmHost, pid: string, id: string) {
  const hub = h.world.big.plan.hub('brindlehollow')!;
  put(h, pid, hub.musterX, hub.musterY);
  ticks(h, 60);
  const st = h.game.world.stationNear!(id, hub.x, hub.y)!;
  beside(h, pid, st.x, st.y);
}
/** A click on what stands at (x, y), and what it does. */
function click(h: RealmHost, pid: string, x: number, y: number) {
  expect(h.intent(pid, { t: 'use', x, y } as never), `click at ${x},${y}`).toBeNull();
  ticks(h, 40);
}
function clickPlace(h: RealmHost, pid: string, id: string) {
  const s = h.game.world.placeSpot!(id, true)!;
  beside(h, pid, s.x, s.y);
  click(h, pid, s.x, s.y);
}
async function host(...pids: string[]): Promise<Opened> {
  const o = await open(dir());
  hour(o.host, 'Day');
  for (const p of pids) {
    await o.host.join(p, p === WICK ? 'Wick' : 'Bryn');
    as(o.host, p, (g) => {
      g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
      for (const k in g.p.xp) g.p.xp[k as keyof typeof g.p.xp] = xpForLevel(60);
      g.p.quests = sanitizeQuests(g.p);
      g.p.inv = g.p.inv.map(() => null);
      g.p.gold = 50_000;
      g.recalc();
      g.p.hp = g.stats.maxHp;
    });
  }
  return o;
}
/** Its reward claimed, from where they stand. */
function paid(o: Opened, pid: string, id: string) {
  expect(as(o.host, pid, (g) => questStatus(g, id)), id).toBe('ready');
  const gold = as(o.host, pid, (g) => g.p.gold);
  op(o.host, pid, 'questClaim', id);
  expect(as(o.host, pid, (g) => g.p.gold) - gold, id).toBe(QUEST[id].reward.gold);
  expect(stage(o.host, pid, id)).toBe('done');
  expect(o.errors).toEqual([]);
}
const recipe = (out: string) => RECIPES.find((r) => r.outMat?.id === out)!;

describe('taken far from their places, the quests of the realm can be finished', () => {
  it('the riddles of one place: taken from the capital, answered at the place at its hour, claimed', async () => {
    const o = await host(WICK);
    const h = o.host;
    station(h, WICK, 'hearth');
    const riddles: [string, string, DayPart, Record<string, number>][] = [
      ['q_red_hour', 'gw_cairn', 'Dusk', {}],
      ['q_drowned_asks', 'mf_shrine', 'Night', { herb_mirewort: 1, fish_pike: 1, essence: 1 }],
      ['q_twice_lost', 'mf_skiff', 'Dawn', { herb_mirewort: 2, food_fenjerky: 1 }],
    ];
    for (const [id] of riddles) op(h, WICK, 'questAccept', id);
    for (const [id, place, part, goods] of riddles) {
      as(h, WICK, (g) => void (g.p.inv = g.p.inv.map(() => null)));
      give(h, WICK, goods);
      hour(h, part);
      clickPlace(h, WICK, place);
      paid(o, WICK, id);
    }
    await o.close();
  }, LIMIT);

  it('The Threefold Edge: the bars at the Banked Forge, then a blade at a town forge', async () => {
    const o = await host(WICK);
    const h = o.host;
    station(h, WICK, 'hearth');
    op(h, WICK, 'questAccept', 'q_threefold');
    give(h, WICK, { bar_copper: 1, bar_iron: 1, bar_cobalt: 1 });
    clickPlace(h, WICK, 'ar_forge');
    expect(stage(h, WICK, 'q_threefold')).toBe(1);
    const r = RECIPES.find((x) => x.outGear?.base === 'sword' && x.outGear.tier === 1)!;
    give(h, WICK, Object.fromEntries(r.inputs.map((i) => [i.id, i.qty])));
    station(h, WICK, 'forge');
    op(h, WICK, 'craftStart', r.id, 1);
    ticks(h, 15 * h.hz);
    paid(o, WICK, 'q_threefold');
    await o.close();
  }, LIMIT);

  it('The Looping Hand: a shard at any ruins of the open lands, at Dusk', async () => {
    const o = await host(WICK);
    const h = o.host;
    const d = h.world.big.plan.hub('lampwrights_landing')!;
    beside(h, WICK, d.musterX, d.musterY);
    op(h, WICK, 'questAccept', 'q_looping_hand');
    give(h, WICK, { ruin_relic: 1 });
    hour(h, 'Dusk');
    const ruin = h.world.big.sitesIn(d.x - 400, d.y - 400, d.x + 400, d.y + 400).find((s) => s.kind === 'ruin' && h.world.big.plan.isWoven(s.region))!;
    beside(h, WICK, ruin.x, ruin.y);
    click(h, WICK, ruin.x, ruin.y);
    paid(o, WICK, 'q_looping_hand');
    await o.close();
  }, LIMIT);

  it("The Mason's Debt: cut in the fen, dressed, sold on the book to another player, an elite, laid, read at Dusk", async () => {
    const o = await host(WICK, BRYN);
    const h = o.host;
    const id = 'q_masons_debt';
    const d = h.world.big.plan.hub('lampwrights_landing')!;
    beside(h, WICK, d.musterX, d.musterY);
    op(h, WICK, 'questAccept', id);
    const R = 260;
    const crags = h.world.big.nodesIn(d.x - R, d.y - R, d.x + R, d.y + R).filter((n) => n.def.id === 'crag_slate' && h.world.big.plan.isWoven(h.world.big.regionAt(n.x, n.y)));
    expect(crags.length).toBeGreaterThan(2);
    for (let i = 0; i < 40 && stage(h, WICK, id) === 0; i++) {
      const n = crags[i % crags.length];
      beside(h, WICK, n.x, n.y);
      as(h, WICK, (g) => void (g.p.hp = g.stats.maxHp));
      if (h.intent(WICK, { t: 'gather', x: n.x, y: n.y } as never) === null) ticks(h, 20 * h.hz);
    }
    expect(stage(h, WICK, id)).toBe(1);
    const r = recipe('blk_slate');
    give(h, WICK, Object.fromEntries(r.inputs.map((i) => [i.id, i.qty * 8])));
    station(h, WICK, 'yard');
    op(h, WICK, 'craftStart', r.id, 6);
    ticks(h, 40 * h.hz);
    expect(stage(h, WICK, id)).toBe(2);
    station(h, BRYN, 'market');
    station(h, WICK, 'market');
    op(h, WICK, 'marketSell', 'blk_slate', 30, 2);
    h.op(BRYN, 'marketBuy', ['blk_slate', 30, 2]);
    expect(stage(h, WICK, id)).toBe(3);
    // (any elite: one is made of a beast near by, and falls to a real blow)
    const m = h.game.monsters.find((x) => !x.dead && !x.boss && !x.elite && !x.leader)!;
    applyElite(m, ['hardened'], 'Old Tusk');
    m.hp = 1;
    put(h, WICK, Math.floor(m.x), Math.floor(m.y));
    expect(h.intent(WICK, { t: 'atk', id: m.id } as never)).toBeNull();
    for (let i = 0; i < 20 && !m.dead; i++) ticks(h, h.hz);
    expect(stage(h, WICK, id)).toBe(4);
    give(h, WICK, { blk_slate: 4 });
    station(h, WICK, 'yard');
    h.op(WICK, 'deliverBlocks', ['wk_fen_footing', 4]);
    expect(stage(h, WICK, id)).toBe(5);
    hour(h, 'Dusk');
    const yard = h.game.world.stationNear!('yard', 0, 0)!;
    click(h, WICK, yard.x, yard.y - 1);
    paid(o, WICK, id);
    await o.close();
  }, LIMIT);

  it('the open lands give what they ask for; the jerky comes with the ferryman\'s satchel, a goal before the quest that asks for it', async () => {
    const o = await host(WICK);
    const h = o.host;
    const found = new Set<string>();
    const R = 200;
    for (const hub of ['brindlehollow', 'lampwrights_landing', 'scorchwell']) {
      const { x, y } = h.world.big.plan.hub(hub)!;
      for (const n of h.world.big.nodesIn(x - R, y - R, x + R, y + R)) if (h.world.big.plan.isWoven(h.world.big.regionAt(n.x, n.y))) found.add(n.def.yields);
    }
    for (const id of ['herb_mirewort', 'fish_pike', 'ore_copper', 'ore_iron', 'ore_cobalt', 'st_fenslate']) expect([...found], id).toContain(id);
    expect(SKIFF_GOODS.find((x) => x.id === 'food_fenjerky')!.qty).toBeGreaterThanOrEqual(1);
    expect(QUEST.q_twice_lost.needs!.goals).toContain('ferryman');
    // the satchel, on the realm: the jerky, and the shrine marked though its land's chunk sleeps
    expect(h.game.world.places.map((p) => p.id)).not.toContain('mf_shrine');
    clickPlace(h, WICK, 'mf_skiff');
    expect(h.game.world.places.map((p) => p.id)).not.toContain('mf_shrine');
    as(h, WICK, (g) => {
      expect(countMat(g.p.inv, 'food_fenjerky')).toBeGreaterThanOrEqual(1);
      expect(ensurePlaces(g.actor.mine).seen).toContain('mf_shrine');
    });
    await o.close();
  }, LIMIT);
});
