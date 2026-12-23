// Q11b QA (quests chapter 3, slice B: "The Long Round", "The Looping Hand", uniques owed, the Notices tab, the claim's
// chat line). What the author's tests leave out: every round by real deeds with a save and an absence between the
// steps, a resting bid that fills while the player is away, the draw pinned (it may never change), a chest on full bags,
// the eleven uniques paid one by one, hostile books, every ruin and wrong place by real clicks, the HUD line and marker
// of each step, two witnesses against one, and the round's id through a realm server (port 0) that does not post it.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { QUEST, QUESTS } from '../src/data/quests';
import { ROUND_HANDS, ROUND_ROADS } from '../src/data/questround';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { SOLO_REF } from '../src/game/actor';
import { campRuntime, spawnCamp } from '../src/game/camps';
import { CV_MUSTER, activeCaravan, caravanRuntime, slotStart } from '../src/game/caravans';
import { beginDelve, descend, leaveDelve } from '../src/game/dungeon';
import { applyElite } from '../src/game/elites';
import { FACTOR_GOODS, factorSell } from '../src/game/factor';
import { Game } from '../src/game/game';
import { findTarget } from '../src/game/goalmarker';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { ROUND_ID, longRound, roundHand, roundPosted, roundRoad } from '../src/game/longround';
import { makeItem } from '../src/game/loot';
import { placeOrder } from '../src/game/market';
import { ensureNeeds, playerFill } from '../src/game/needs';
import { WEEK_LEN, noticePosted, weekIndex } from '../src/game/notices';
import { OPS, act, opArgs } from '../src/game/ops';
import { markerSpots } from '../src/game/places';
import { claimMailbox, marketBuy } from '../src/game/playerops';
import { OWED_ODDS, PITY_CAP, claimedUniques, owedUniques } from '../src/game/questrewards';
import { abandon, accept, claim, defOf, markerSpec, offer, pinQuest, questHud, questStatus, questView, readWelcome, tickQuests } from '../src/game/quests';
import { newGame, saveJson } from '../src/game/save';
import { SAVE_VERSION } from '../src/game/state';
import { WB_STAY, spawnWorldBoss } from '../src/game/worldboss';
import { deliverBlocks } from '../src/game/works';
import { BOOK_TABS, bookHtml, hudQuest, questbookModel } from '../src/ui/questbook';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { bindGame } from '../src/net/realmview';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import type { RealmHost } from '../server/realm';
import { as, second } from './s33b-kit';
import { SEED, clickPlace, hear, hero, reload, setPart, standAt } from './questkit';
import { oneActs } from './s36-kit';

const LOOP = 'q_looping_hand';
const run = (g: Game) => g.p.quests!.a[ROUND_ID];
const gear = (g: Game) => [...g.p.inv.flatMap((e) => (e && e.kind === 'item' ? [e.item] : [])), ...g.s.market.mailbox.items];
const toWeek = (g: Game, w: number, s = 60) => void (g.s.time = w * WEEK_LEN + s);
/** The first week from `from` with this road and hand. */
function weekOf(g: Game, road: string, hand: string, from = 0): number {
  for (let w = from; w < from + 400; w++) if (roundRoad(g.s.seed, w)!.id === road && roundHand(g.s.seed, w)!.id === hand) return w;
  throw new Error(`no week of ${road} and ${hand}`);
}
/** Past the goals, able in every craft, down to checkpoint 10. */
function veteran(raw?: ReturnType<typeof newGame>): Game {
  const g = hero(60, raw);
  for (const k of ['smithing', 'cooking', 'alchemy', 'stonewright'] as const) g.p.xp[k] = xpForLevel(55);
  g.p.deepest = 12;
  g.p.checkpoint = 10;
  g.p.gold = 20_000;
  g.invuln = 1e9;
  return g;
}
function fillBags(g: Game) {
  const r = new RNG(5);
  for (let i = 0; i < 400; i++) if (!addItem(g.p.inv, makeItem(r, 'sword', 1, 5, 0))) break;
  expect(g.p.inv.every((e) => !!e)).toBe(true);
}

// ------------------------------------------------------------------ the real deeds

/** Made at its own station by the game's craft action, `n` times. */
function make(g: Game, out: string, n: number) {
  const rcp = RECIPES.find((x) => x.outMat?.id === out && !x.patron)!;
  const st = g.world.stations.find((s) => s.id === rcp.station)!;
  const [x, y] = g.world.approachTile(st.x, st.y, g.p.x, g.p.y)!;
  standAt(g, x, y);
  for (const i of rcp.inputs) addMat(g.p.inv, i.id, i.qty * n);
  g.craftStart(rcp.id, n);
  expect(g.action?.type, out).toBe('craft');
  for (let t = 0; t < 400 && g.action?.type === 'craft'; t++) g.update(0.1);
}
/** Bought from an adventurer's order on the Trading Post. */
function buy(g: Game, id: string, n: number) {
  const a = g.s.agents[0];
  placeOrder(g.s.market, g.settlement, g.now, a.id, 'sell', id, 0.5, n);
  expect(marketBuy(g, id, MAT[id].baseValue * 3, n)).toBe(n);
}
function stairs(g: Game, sigil: string) {
  if (!countMat(g.p.inv, sigil)) addMat(g.p.inv, sigil, 1);
  const had = countMat(g.p.inv, sigil);
  beginDelve(g, 10, sigil);
  expect(countMat(g.p.inv, sigil), 'the sigil is spent').toBe(had - 1);
  for (let k = 0; k < 3; k++) {
    const m = g.monsters.find((x) => x.id === g.delve!.wardenId)!;
    for (let i = 0; i < 30 && !m.dead; i++) g.hitMonster(m, 1e9, SOLO_REF);
    expect(descend(g)).toBe(true);
  }
  leaveDelve(g);
}
function lair(g: Game) {
  const c = g.world.camps.find((x) => x.zone === 4)!;
  const live = campRuntime(g).live.get(c.i) ?? spawnCamp(g, c);
  for (const m of [...live.members]) for (let k = 0; k < 30 && !m.dead; k++) g.hitMonster(m, 1e9, SOLO_REF);
}
function colossus(g: Game) {
  const m = spawnWorldBoss(g, 4, g.now + WB_STAY)!;
  for (let k = 0; k < 30 && !m.dead; k++) g.hitMonster(m, 1e9, SOLO_REF);
}
function guardian(g: Game) {
  g.s.rift.active = true;
  const m = g.spawnBoss(g.p.x + 3, g.p.y, 20, 'The Hollow Warden', '#aa44aa', '#ffccff');
  g.s.rift.contrib = { [SOLO_REF]: 600 };
  g.sim.onRiftBossKilled(m);
}
function elites(g: Game, n: number) {
  const def = g.monsters.find((x) => !x.def.regional && !x.boss)!.def;
  for (let i = 0; i < n; i++) {
    const m = g.spawnLoose(def, 20, g.p.x + 2, g.p.y);
    applyElite(m, ['hardened'], 'X the Stubborn');
    for (let k = 0; k < 30 && !m.dead; k++) g.hitMonster(m, 1e9, SOLO_REF);
  }
}
function blocks(g: Game, n: number) {
  const st = g.world.stations.find((s) => s.id === 'yard')!;
  const [x, y] = g.world.approachTile(st.x, st.y, g.p.x, g.p.y)!;
  standAt(g, x, y);
  addMat(g.p.inv, 'blk_field', n);
  expect(deliverBlocks(g, 'wk_brindle_way', n)).toBe(n);
}
const DEEDS: Record<string, ((g: Game, bought: boolean) => void)[]> = {
  thorn: [(g, b) => (b ? buy : make)(g, 'sigil_thorn', 1), (g) => stairs(g, 'sigil_thorn')],
  gilt: [(g, b) => (b ? buy : make)(g, 'sigil_gilt', 1), (g) => stairs(g, 'sigil_gilt')],
  rime: [(g, b) => (b ? buy : make)(g, 'food_gourdfeast', 2), (g) => (lair(g), lair(g))],
  giant: [(g, b) => (b ? buy : make)(g, 'pot_ward', 2), (g) => (colossus(g), guardian(g))],
  need: [
    (g) => {
      const a = g.s.agents[0];
      for (let i = 0; i < 2; i++) {
        a.gold = 5000;
        ensureNeeds(g.s).open.push({ id: 90_700 + i, kind: 'inputs', by: a.id, name: a.name, hub: 'town', mat: 'log_oak', qty: 3, why: 'test', pay0: 30, postedAt: g.now, expiresAt: g.now + 999 });
        addMat(g.p.inv, 'log_oak', 3);
        expect(playerFill(g, 90_700 + i)).toBe('ok');
      }
    },
  ],
  factor: [
    (g) => {
      const st = g.world.stations.find((s) => s.id === 'scorch_factor')!;
      standAt(g, st.x, st.y);
      const good = FACTOR_GOODS[0];
      addMat(g.p.inv, good, 10);
      expect(factorSell(g, good, 10)).toBe(10);
    },
  ],
  ruins: [
    (g) => {
      let n = 0;
      // (adventurers may have picked some over today: any two still fresh will do)
      for (let i = 0; i < g.world.ruins.length && n < 2; i++) {
        const s = g.world.ruins[i];
        standAt(g, s.x, s.y);
        const before = run(g)?.c ?? 0;
        expect(g.useSite(s.x + 0.5, s.y + 0.5)).toBe(true);
        g.update(1 / 30);
        if (!run(g) || run(g).c > before || questStatus(g, ROUND_ID) === 'ready') n++;
      }
      expect(n, 'two fresh ruins').toBe(2);
    },
  ],
  wagon: [(g) => g.act('caravan', 'far')],
  edge: [(g, b) => (b ? buy : make)(g, 'hone_slate', 2), (g) => elites(g, 3)],
  stone: [(g) => blocks(g, 6)],
};

afterEach(() => void vi.restoreAllMocks());

describe('the Long Round, every pair', () => {
  const PAIRS = ROUND_ROADS.flatMap((r) => ROUND_HANDS.map((h) => [r.id, h.id] as const));

  it.each(PAIRS)('%s then %s: taken, done by the real deeds (saved and loaded between), paid once, never again that week', (road, hand) => {
    const n = PAIRS.findIndex((p) => p[0] === road && p[1] === hand);
    let g = veteran();
    toWeek(g, weekOf(g, road, hand));
    const w = weekIndex(g.now);
    expect(accept(g, ROUND_ID)).toBe(true);
    pinQuest(g, ROUND_ID);
    const deeds = [...DEEDS[road], ...DEEDS[hand]];
    expect(defOf(g, ROUND_ID)!.steps).toHaveLength(deeds.length);
    deeds.forEach((d, s) => {
      expect([run(g).s, run(g).c, questStatus(g, ROUND_ID)]).toEqual([s, 0, 'active']);
      // the HUD line says the step; a step with an exact mark has a target, one with none says so
      const st = defOf(g, ROUND_ID)!.steps[s];
      expect(questHud(g).questLine).toContain(st.text);
      expect(hudQuest(g)).toMatchObject({ place: 'slot', title: 'The Long Round', step: st.text });
      const m = markerSpec(g);
      const at = m?.spec ? findTarget(m.spec, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots: markerSpots(g.world), zoneAt: (x: number, y: number) => g.world.zoneAt(x, y), mapW: g.world.mapW, mapH: g.world.mapH }) : null;
      if (st.mark === 'none') expect(m?.spec).toBeUndefined();
      else expect(at, `${road} ${hand} step ${s}`).not.toBeNull();
      d(g, n % 2 === 1);
      g.invuln = 1e9;
      g = reload(g);
      g.invuln = 1e9;
    });
    expect(questStatus(g, ROUND_ID)).toBe('ready');
    const had = gear(g).length;
    const xp = g.p.xp[longRound(g, w)!.road.skill];
    const pays = defOf(g, ROUND_ID)!.reward.xp![0].n;
    expect(claim(g, ROUND_ID)).toBe(true);
    expect(gear(g).length).toBe(had + 1);
    expect(g.p.xp[longRound(g, w)!.road.skill]).toBe(xp + pays);
    for (const h of [g, reload(g)]) expect([questStatus(h, ROUND_ID), claim(h, ROUND_ID), accept(h, ROUND_ID) === true, h.p.quests!.rc[ROUND_ID]]).toEqual(['done', false, false, w]);
    toWeek(g, w + 1);
    expect(accept(g, ROUND_ID)).toBe(true);
  }, 60_000);

  it('eight hours away at each step, and two days away over the end of its week: the same step, count and road', () => {
    for (const [road, hand] of [['gilt', 'ruins'], ['giant', 'wagon']] as const) {
      let g = veteran();
      const w = weekOf(g, road, hand);
      toWeek(g, w);
      expect(accept(g, ROUND_ID)).toBe(true);
      const deeds = [...DEEDS[road], ...DEEDS[hand]];
      deeds.forEach((d, s) => {
        const was = JSON.stringify(run(g));
        if (s === 2) toWeek(g, w + 1, -3600);
        g.sim.catchUp(s === 2 ? 2 * 86400 : 8 * 3600, { step: 900 });
        g = reload(g);
        g.invuln = 1e9;
        expect(JSON.stringify(run(g))).toBe(was);
        expect(defOf(g, ROUND_ID)!.clue).toBe(longRound(g, w)!.def.clue);
        d(g, false);
      });
      expect(weekIndex(g.now)).toBe(w + 1);
      expect([claim(g, ROUND_ID), g.p.quests!.rc[ROUND_ID], questStatus(g, ROUND_ID)]).toEqual([true, w, 'available']);
    }
  }, 60_000);

  it('a bid left on the post counts when an adventurer fills it, days later; goods held before the round was taken do not', () => {
    for (const road of ['gilt', 'thorn'] as const) {
      const id = road === 'gilt' ? 'sigil_gilt' : 'sigil_thorn';
      const g = veteran();
      addMat(g.p.inv, id, 1);
      toWeek(g, weekOf(g, road, 'need'));
      g.s.market.orders.filter((o) => o.mat === id).forEach((o) => void (o.qty = 0));
      g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== id);
      expect(accept(g, ROUND_ID)).toBe(true);
      expect(run(g).s).toBe(0);
      expect(marketBuy(g, id, MAT[id].baseValue * 1.5, 1)).toBe(0);
      expect(run(g).s).toBe(0);
      placeOrder(g.s.market, g.settlement, g.now + 86400, g.s.agents[0].id, 'sell', id, MAT[id].baseValue, 1);
      expect(run(g).s, id).toBe(1);
    }
  });

  it('a caravan really walked home beside it counts for the hand', () => {
    const g = veteran();
    toWeek(g, weekOf(g, 'giant', 'wagon'));
    expect(accept(g, ROUND_ID)).toBe(true);
    for (const d of DEEDS.giant) d(g, false);
    expect(run(g).s).toBe(2);
    let slot = 0;
    while (slotStart(g.s.seed, slot) < g.now + 60) slot++;
    g.s.time = slotStart(g.s.seed, slot) - 5;
    caravanRuntime(g).done = slot - 1;
    for (let t = 0; t < 60 && !activeCaravan(g); t++) g.update(0.25);
    const cv = activeCaravan(g)!;
    expect(cv).toBeTruthy();
    cv.hp = cv.maxHp = 1e9;
    for (let t = 0; t < 1500 + CV_MUSTER && activeCaravan(g); t += 0.25) {
      [g.p.x, g.p.y, g.p.hp] = [cv.x + 0.6, cv.y, g.stats.maxHp];
      g.update(0.25);
    }
    expect(activeCaravan(g)).toBeNull();
    expect(questStatus(g, ROUND_ID)).toBe('ready');
  }, 60_000);

  /** The rows of the first release: a row added later (`since`) is judged by the next test. */
  const FIRST_ROADS = ROUND_ROADS.filter((r) => !r.since);
  const FIRST_HANDS = ROUND_HANDS.filter((r) => !r.since);
  it('the draw is pinned: a change to it would change the round players are walking', () => {
    const line = (seed: number) => Array.from({ length: 16 }, (_, w) => `${roundRoad(seed, w, FIRST_ROADS)!.id}+${roundHand(seed, w, FIRST_HANDS)!.id}`).join(' ');
    expect({ [SEED]: line(SEED), 1337: line(1337) }).toMatchInlineSnapshot(`
      {
        "1337": "gilt+factor thorn+factor rime+factor giant+ruins thorn+factor rime+factor thorn+need rime+ruins gilt+ruins giant+ruins thorn+wagon rime+factor gilt+factor giant+wagon thorn+ruins rime+factor",
        "4242": "thorn+wagon rime+wagon gilt+wagon thorn+factor giant+need gilt+ruins giant+wagon thorn+factor gilt+need giant+ruins gilt+ruins thorn+ruins rime+ruins gilt+factor thorn+wagon rime+factor",
      }
    `);
  });
  it('the rows added later change no week before 3, in any realm, and are drawn after it', () => {
    const roads = new Set<string>();
    const hands = new Set<string>();
    for (let seed = 1; seed <= 500; seed++)
      for (let w = 0; w < 30; w++) {
        const now = [roundRoad(seed, w)!.id, roundHand(seed, w)!.id];
        if (w < 3) expect(now, `seed ${seed} week ${w}`).toEqual([roundRoad(seed, w, FIRST_ROADS)!.id, roundHand(seed, w, FIRST_HANDS)!.id]);
        else (roads.add(now[0]), hands.add(now[1]));
      }
    expect([roads.has('edge'), hands.has('stone')]).toEqual([true, true]);
  });
  it('never the same road twice running over a thousand years, in any realm', () => {
    for (const seed of [0, 1, SEED, 2 ** 31, 2 ** 32 - 1]) {
      let last = '';
      for (let w = 0; w < 10_000; w++) {
        const id = roundRoad(seed, w)!.id;
        if (id === last) throw new Error(`seed ${seed} week ${w}: ${id} twice`);
        last = id;
      }
    }
  });
  it('set aside with progress over a week\'s end: nothing of last week\'s road counts for the new one', () => {
    const g = veteran();
    const w = weekOf(g, 'gilt', 'need');
    toWeek(g, w);
    accept(g, ROUND_ID);
    DEEDS.gilt[0](g, false);
    expect(abandon(g, ROUND_ID)).toBe(true);
    DEEDS.gilt[1](g, false);
    expect(run(g)).toMatchObject({ s: 1, c: 0, x: 1 });
    toWeek(g, w + 1);
    expect(accept(g, ROUND_ID)).toBe(true);
    expect(run(g)).toMatchObject({ s: 0, c: 0, t: g.now });
    expect(defOf(g, ROUND_ID)!.steps[0]).toEqual(longRound(g, w + 1)!.road.steps[0]);
  });
});

describe('what is owed', () => {
  const ALL = QUESTS.map((q) => q.id);
  const owing = () => {
    const g = veteran();
    g.p.quests = { v: 1, a: {}, d: [...ALL], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    return g;
  };
  /** One week's round, done and claimed: the piece it paid. */
  function week(g: Game, w: number) {
    toWeek(g, w);
    expect(accept(g, ROUND_ID)).toBe(true);
    run(g).s = defOf(g, ROUND_ID)!.steps.length;
    const had = gear(g);
    expect(claim(g, ROUND_ID)).toBe(true);
    const got = gear(g).filter((i) => !had.includes(i));
    expect(got).toHaveLength(1);
    return got[0];
  }
  const card = (g: Game) => questbookModel(g).board.find((s) => s.id === ROUND_ID)!.card!;

  it('week after week the chest pays only what the card named, each once, until the card says nothing is owed', () => {
    const g = owing();
    const due0 = owedUniques(g).map((u) => u.id);
    const paid: string[] = [];
    let w = 0;
    let dry = 0;
    let longest = 0;
    for (; w < 400 && paid.length < due0.length; w++) {
      toWeek(g, w);
      const named = card(g).owed!.map((o) => o.name);
      expect(named).toEqual(owedUniques(g).map((u) => u.name));
      const pct = Math.round(Math.min(PITY_CAP, OWED_ODDS + 0.05 * g.p.quests!.pity) * 100);
      expect(card(g).reward.join()).toContain(`a reward chest (${pct}% chance of a unique owed to you)`);
      const it = week(g, w);
      dry = it.uniqueId ? 0 : dry + 1;
      longest = Math.max(longest, dry);
      if (it.uniqueId) {
        expect(named).toContain(it.name);
        expect(paid).not.toContain(it.uniqueId);
        paid.push(it.uniqueId);
      } else g.p.inv[g.p.inv.findIndex((e) => e?.kind === 'item' && e.item === it)] = null;
    }
    expect(paid.sort()).toEqual([...due0].sort());
    toWeek(g, w);
    expect(owedUniques(g)).toEqual([]);
    expect(card(g).reward).toContain('a reward chest');
    const html = bookHtml(questbookModel(g), 'notices', () => null);
    expect(html).toContain('Nothing is owed to you now');
    expect(html).not.toContain('The chest may hold one of these');
    const pity = g.p.quests!.pity;
    for (let k = 1; k <= 60; k++) {
      const it = week(g, w + k);
      expect(it.uniqueId && claimedUniques(g).has(it.uniqueId)).toBeFalsy();
      g.p.inv[g.p.inv.findIndex((e) => e?.kind === 'item' && e.item === it)] = null;
    }
    expect(g.p.quests!.pity).toBe(pity);
    if (process.env.DIAG) console.log(`eleven uniques paid in ${w} weeks, longest wait ${longest}`);
  });

  it('full bags: the piece goes to the mailbox, is held (not owed) there, and comes out once; a reload cannot reroll the chest', () => {
    const g = owing();
    fillBags(g);
    g.p.quests!.pity = 9;
    let w = 0;
    let it = week(g, w);
    while (!it.uniqueId) {
      g.s.market.mailbox.items = [];
      it = week(g, ++w);
    }
    expect(g.s.market.mailbox.items).toEqual([it]);
    expect(owedUniques(g).map((u) => u.id)).not.toContain(it.uniqueId);
    const b = reload(g);
    b.p.inv[0] = null;
    claimMailbox(b);
    expect(b.s.market.mailbox.items).toEqual([]);
    expect(b.p.inv[0]).toMatchObject({ kind: 'item', item: { uniqueId: it.uniqueId } });
    expect(owedUniques(b).map((u) => u.id)).not.toContain(it.uniqueId);

    // the same claim, loaded three times
    const c = owing();
    toWeek(c, 7);
    accept(c, ROUND_ID);
    run(c).s = 3;
    const rolls = [0, 1, 2].map(() => {
      const h = reload(c);
      expect(claim(h, ROUND_ID)).toBe(true);
      const { id: _id, ...piece } = gear(h).at(-1)! as any;
      return JSON.stringify(piece);
    });
    expect(new Set(rolls).size).toBe(1);
  });

  it('a hostile book: junk pity, junk claims, a run of a far week or past its steps; it loads, draws every tab, and pays at most once', () => {
    const books: any[] = [
      { v: 1, a: {}, d: ['constructor', '__proto__', 'rq_round', 'q_palisade', 'q_palisade', 7, null], pity: 'x', rc: { rq_round: null, constructor: 3 } },
      { v: 1, a: { [ROUND_ID]: { s: 64, c: 1e308, t: 1e300 } }, d: ['q_palisade'], pity: 1e308, rc: { rq_round: -5 } },
      { v: 1, a: { [ROUND_ID]: { s: 1, c: 'x', t: null, who: 'nobody', x: 1 } }, d: {}, pity: -1, rc: 'no', seen: { a: 1 }, pin: ROUND_ID },
      { v: 1, a: { [ROUND_ID]: { s: 1.7, c: 0.5, t: 0 }, constructor: { s: 0, c: 0, t: 0 } }, d: ['q_threefold'], pity: NaN, rc: [] },
    ];
    for (const b of books) {
      const g0 = veteran();
      g0.p.quests = b;
      const g = reload(g0);
      expect(Number.isFinite(g.p.quests!.pity) && g.p.quests!.pity >= 0).toBe(true);
      const draw = () => {
        for (const [tab] of BOOK_TABS) for (const phone of [true, false]) expect(bookHtml(questbookModel(g), tab, () => (phone ? true : null))).not.toMatch(/undefined|NaN|Infinity/);
        tickQuests(g);
        g.update(0.05);
      };
      expect(draw).not.toThrow();
      const n = gear(g).length;
      claim(g, ROUND_ID);
      claim(g, ROUND_ID);
      expect(gear(g).length - n).toBeLessThanOrEqual(1);
      expect(draw).not.toThrow();
      expect(() => reload(g)).not.toThrow();
    }
  });

  it('reading it draws no die and writes nothing, and no tick asks for it', () => {
    const g = owing();
    const before = [saveJson(g.s), (g.r as any).state, (g.sim as any).r.state];
    questbookModel(g);
    owedUniques(g);
    expect([saveJson(g.s), (g.r as any).state, (g.sim as any).r.state]).toEqual(before);
    expect(before[0]).not.toMatch(/"owed\w*":/);
    // (the vault is only read by the book and the chest)
    let reads = 0;
    const { stash } = g.p;
    Object.defineProperty(g.p, 'stash', { configurable: true, get: () => (reads++, stash) });
    accept(g, ROUND_ID);
    pinQuest(g, ROUND_ID);
    reads = 0;
    for (let i = 0; i < 40; i++) (tickQuests(g), hudQuest(g), markerSpec(g));
    expect(reads).toBe(0);
  });

  it('two players: the same week, their own rounds, odds and uniques', () => {
    const g = owing();
    const a = g.actor;
    const b = second(g, 'Bryn');
    as(g, b, () => {
      g.p.goalsDone = [...a.ch.goalsDone];
      g.p.xp.combat = xpForLevel(50);
      g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles', 'q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 4, w: 1 };
    });
    const names = (x: typeof a) => as(g, x, () => card(g).owed!.length);
    expect([names(a), names(b)]).toEqual([11, 1]);
    for (const x of [a, b]) as(g, x, () => expect(accept(g, ROUND_ID)).toBe(true));
    as(g, a, () => (run(g).s = 3));
    const book = JSON.stringify(b.ch.quests);
    as(g, a, () => expect(claim(g, ROUND_ID)).toBe(true));
    expect(JSON.stringify(b.ch.quests)).toBe(book);
    as(g, b, () => expect([questStatus(g, ROUND_ID), claim(g, ROUND_ID)]).toEqual(['active', false]));
    as(g, a, () => expect(questStatus(g, ROUND_ID)).toBe('done'));
  });
});

describe('The Looping Hand', () => {
  const miss = QUEST[LOOP].steps[0].miss!;
  const click = (g: Game, i: number) => {
    const s = g.world.ruins[i];
    standAt(g, s.x, s.y);
    expect(g.useSite(s.x + 0.5, s.y + 0.5)).toBe(true);
    g.update(1 / 30);
  };

  it('every fact stands on a card, in the clue\'s own words', () => {
    const d = QUEST[LOOP];
    expect(d.clue).toContain('its letters still sharp');
    expect(MAT.ruin_relic.desc).toContain('doorway');
    expect(MAT.ruin_relic.desc).toContain('still sharp');
    for (const f of d.facts!) expect(d.clue).toContain(f.via);
    // nothing on the offer prints the answer
    const g = hero(40);
    readWelcome(g);
    const mine = bookHtml(questbookModel(g), 'available', () => null).split('data-qcard=').find((x) => x.startsWith(`"${LOOP}"`))!;
    expect(mine).toContain('The Looping Hand');
    expect(mine).not.toMatch(/Lintel|Old-realm ruins|Dusk/);
  });

  it('any of the realm\'s ruins takes the answer by a real click at Dusk; at any other hour it says the hour, once a click', () => {
    const n = hero(40).world.ruins.length;
    expect(n).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < n; i++) {
      const g = hero(40);
      accept(g, LOOP);
      addMat(g.p.inv, 'ruin_relic', 1);
      const heard = hear(g);
      for (const part of ['Dawn', 'Day', 'Night'] as const) {
        heard.length = 0;
        setPart(g, part);
        click(g, i);
        expect(heard.filter((x) => (Object.values(miss) as string[]).includes(x)), `${i} ${part}`).toEqual([miss.time]);
      }
      const shards = countMat(g.p.inv, 'ruin_relic');
      setPart(g, 'Dusk');
      click(g, i);
      expect([questStatus(g, LOOP), countMat(g.p.inv, 'ruin_relic')]).toEqual(['ready', shards - 1]);
    }
  });

  it('every named place with a shard: one wrong-place answer a click; without one, silence', () => {
    const lines = Object.values(miss) as string[];
    const at = (shard: boolean) => {
      const g = hero(40);
      accept(g, LOOP);
      setPart(g, 'Dusk');
      const out: Record<string, string[]> = {};
      for (const p of g.world.places ?? []) {
        // (a satchel, a cache or an elite's hoard may hold anything: the bags are set again before each)
        g.p.inv.fill(null);
        if (shard) addMat(g.p.inv, 'ruin_relic', 1);
        const heard = hear(g);
        clickPlace(g, p.id);
        out[p.id] = heard.filter((x) => lines.includes(x));
        expect(questStatus(g, LOOP)).toBe('active');
        expect(countMat(g.p.inv, 'ruin_relic')).toBe(shard ? 1 : 0);
      }
      return out;
    };
    const without = at(false);
    expect(Object.keys(without).length).toBeGreaterThan(5);
    expect(Object.values(without).flat()).toEqual([]);
    const withOne = at(true);
    expect(Object.values(withOne).flat().length).toBeGreaterThan(5);
    for (const [id, l] of Object.entries(withOne)) {
      expect(l.length, id).toBeLessThanOrEqual(1);
      for (const x of l) expect(x).toBe(miss.place);
    }
  });
});

describe('the claim\'s own line', () => {
  /** A claim that pays a unique (always remarked on), with `n` adventurers in sight. */
  const heardWith = (n: number, seed: number) => {
    const g = hero(60, newGame('Q', seed));
    g.s.nextAgentAt = Infinity;
    for (const a of g.s.agents) a.online = false;
    g.s.agents.slice(0, n).forEach((a) => Object.assign(a, { online: true, toggleAt: g.now + 1e9, quitAt: Infinity, hp: 999, x: g.p.x + 2, y: g.p.y, lastChat: -999 }));
    g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    g.p.quests.a[ROUND_ID] = { s: defOf(g, ROUND_ID)!.steps.length, c: 0, t: g.now - 100 } as any;
    const queued: string[] = [];
    const h = (g.sim.director as any).h;
    const real = h.queue.bind(h);
    vi.spyOn(h, 'queue').mockImplementation((...q: unknown[]) => (queued.push(String(q[0])), real(...q)));
    const pushed = (g.sim as any).replyQueue.length;
    expect(claim(g, ROUND_ID)).toBe(true);
    return { quest: g.sim.director.questLines, said: (g.sim as any).replyQueue.slice(pushed).map((x: any) => x.from as string) };
  };
  it('one witness: one line in all; four: the quest\'s own is said too, by one who has not just spoken', () => {
    let both = 0;
    let remarked = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const one = heardWith(1, seed);
      expect(one.said.length, `seed ${seed}`).toBe(1);
      const four = heardWith(4, seed);
      expect(four.quest, `seed ${seed}`).toBe(1);
      expect(new Set(four.said).size, 'nobody speaks twice').toBe(four.said.length);
      if (one.quest === 0) remarked++;
      if (four.said.length > 1) both++;
    }
    expect(both).toBeGreaterThan(5);
    expect(remarked).toBeGreaterThan(5);
  });
  it('a claim during the absence\'s coarse steps says nothing', () => {
    const g = hero(60);
    g.p.quests = { v: 1, a: { [ROUND_ID]: { s: 3, c: 0, t: g.now } as any }, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    const q = (g.sim as any).replyQueue.length;
    (g.sim as any).quiet = true;
    expect(claim(g, ROUND_ID)).toBe(true);
    expect([g.sim.director.questLines, (g.sim as any).replyQueue.length]).toEqual([0, q]);
  });
});

describe('old saves', () => {
  it('no new save version; the round and the riddle wait for their conditions and add no key of their own', () => {
    expect(SAVE_VERSION).toBe(2);
    const g = hero(60);
    const keys = Object.keys(g.s).sort();
    for (const id of [ROUND_ID, LOOP]) accept(g, id);
    questbookModel(g);
    const b = reload(g);
    expect(Object.keys(b.s).sort()).toEqual(expect.arrayContaining(keys));
    // (`ch`, the answers kept, is the residents' slice's key: in every book's shape, unset until an answer is kept)
    expect(Object.keys(b.p.quests!).sort()).toEqual(['a', 'ch', 'd', 'j', 'pin', 'pity', 'rc', 'seen', 'title', 'titles', 'v', 'w']);
    expect(b.p.quests!.ch).toBeUndefined();
    const young = hero(20);
    expect([questStatus(young, ROUND_ID), questStatus(young, LOOP)]).toEqual(['locked', 'locked']);
    expect(offer(young).map((d) => d.id)).not.toContain(LOOP);
  });
});

describe('through a realm server (port 0, the loop off)', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-q11b-'));
  let app: ServerApp;
  let host: RealmHost;
  let client: RealmClient;
  let cg: Game;
  const answers: { ok: boolean; err?: string }[] = [];
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const flow = async () => {
    for (let k = 0; k < 4; k++) (host.tick(), await sleep(1), cg?.update(1 / 20));
    for (let k = 0; k < 20; k++) await sleep(2);
    cg?.update(1 / 60);
  };
  const ask = async (fn: () => unknown) => {
    const n = answers.length;
    fn();
    for (let k = 0; k < 3000 && answers.length === n; k++) await sleep(2);
    expect(answers.length, 'an answer came').toBe(n + 1);
    await flow();
    return answers[n];
  };

  beforeAll(async () => {
    const home = join(root, 'home');
    app = await startServer({ ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), realm: true }, { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 1, graceMs: 0 }, realmHelloMs: 2000 } });
    await app.realmReady;
    host = oneActs(app.realm!);
    host.game.wallClock = () => 1_700_000_000_000;
    const adminKey = readFileSync(adminKeyFile((app.storage as unknown as { dataDir: string }).dataDir), 'utf8').trim();
    const body = JSON.stringify({ label: 'q11b' });
    const r = await new Promise<any>((ok, fail) => {
      const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers: { 'X-HM-Admin': adminKey, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
        let t = '';
        res.on('data', (c) => (t += c));
        res.on('end', () => ok(JSON.parse(t)));
      });
      req.on('error', fail);
      req.end(body);
    });
    const key = String(r.link).split('#k=')[1];
    const env: RealmClientEnv = {
      api: (path, init) => fetch(app.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
      wsUrl: (t) => `ws://127.0.0.1:${app.port}/ws?t=${encodeURIComponent(t)}`,
      WebSocket: globalThis.WebSocket,
      setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)),
    };
    client = new RealmClient(env, VERSION);
    client.name = 'Quester';
    await client.connect();
    const v = client.view;
    const cfg = harnessRealm();
    const state = harnessState(v.player!.name);
    state.player = v.player!;
    state.time = v.time;
    cg = new Game(state, 7, cfg, buildHarnessWorld(cfg, HARNESS_START, v.sites.plan as never));
    bindGame(cg, v, client);
    const prev = v.onOpAnswer;
    v.onOpAnswer = (o, ok, err, msg) => (answers.push({ ok, err }), prev?.(o, ok, err, msg));
    const g = host.game;
    g.p.goalsDone = hero(1).p.goalsDone;
    g.p.xp.combat = xpForLevel(60);
    g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles', 'q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    g.emit('goals');
    g.emit('quests');
    await flow();
  }, 120_000);
  afterAll(async () => {
    client?.close();
    await app?.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('the round is not posted there: no offer, no card, every tab draws, and its ops are refused without a crash', async () => {
    const g = host.game;
    for (const x of [g, cg]) {
      expect([roundPosted(x), noticePosted(x, ROUND_ID), questStatus(x, ROUND_ID)]).toEqual([false, false, 'locked']);
      expect(offer(x).map((d) => d.id)).not.toContain(ROUND_ID);
      const m = questbookModel(x);
      expect(m.board.map((s) => s.id)).not.toContain(ROUND_ID);
      for (const [tab] of BOOK_TABS) expect(bookHtml(m, tab, () => null)).not.toContain('data-qcard="rq_round"');
    }
    const book = () => JSON.stringify(g.p.quests, (k, v) => (k === 'p' ? undefined : v));
    const was = book();
    for (const o of ['questAccept', 'questClaim', 'questAbandon', 'questPin'] as const) {
      expect(opArgs(OPS[o], [ROUND_ID], g)).toEqual([ROUND_ID]);
      expect(await ask(() => act(cg, o, ROUND_ID)), o).toMatchObject({ ok: false });
      for (const bad of ['constructor', '__proto__', 'rq_round_3', 'rq_', 7, [ROUND_ID], { id: ROUND_ID }]) expect(await ask(() => cg.remoteOp!(o, [bad])), `${o} ${String(bad)}`).toMatchObject({ ok: false, err: 'bad' });
    }
    expect(book()).toBe(was);
  }, 120_000);

  it('a run of the round brought there (a moved save) keeps its deeds, is claimed once, and is not offered again', async () => {
    const g = host.game;
    const w = weekIndex(g.now);
    g.p.quests!.a[ROUND_ID] = { s: 3, c: 0, t: g.now } as any;
    g.emit('quests');
    await flow();
    expect(await ask(() => act(cg, 'questClaim', ROUND_ID))).toMatchObject({ ok: true });
    for (const o of ['questClaim', 'questAccept', 'questClaim'] as const) expect(await ask(() => act(cg, o, ROUND_ID))).toMatchObject({ ok: false });
    expect(g.p.quests!.rc[ROUND_ID]).toBe(w);
    expect(questView(cg, ROUND_ID)?.status).toBe('done');
  }, 60_000);
});
