// Q11a QA (quests chapter 3, slice A: "Smoke First", "The Half-Cut Notch", the quest chat reader, a riddle's wrong
// place). What the author's tests leave out: old and damaged saves mid chapter 1 and 2, mixed deeds, full bags, eight
// hours away at every step, every named place as a guess (real clicks), a long session with the reader on against off,
// two players in one Game, the HUD line and marker of each step, and the quest ops through a realm server (port 0).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import { SAVE_VERSION, type AgentState } from '../src/game/state';
import { xpForLevel } from '../src/data/skills';
import { BASE } from '../src/data/items';
import { PLACES } from '../src/data/places';
import { QUEST, QUESTS, REALM_CLOSED_QUESTS } from '../src/data/quests';
import { QUEST_BY_ID, QUEST_TALK } from '../src/data/questchat';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { ensurePlaces, markerSpots } from '../src/game/places';
import { findTarget } from '../src/game/goalmarker';
import { activeRaid, startRaid } from '../src/game/raids';
import { postedNotices, weekIndex, weekRiddle, WEEK_ID } from '../src/game/notices';
import { BELL_LINE } from '../src/game/questtalk';
import { abandon, accept, claim, defOf, markerSpec, offer, pinQuest, questHud, questStatus, questView, tickQuests } from '../src/game/quests';
import { questbookModel } from '../src/ui/questbook';
import { OPS, act, opArgs } from '../src/game/ops';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import type { RealmHost } from '../server/realm';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { bindGame } from '../src/net/realmview';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RNG } from '../src/core/rng';
import { as, fresh, second } from './s33b-kit';
import { SEED, clickPlace, hear, hero, reload, setPart } from './questkit';
import { oneActs } from './s36-kit';

const Q1 = 'q_smoke_first';
const Q2 = 'q_twice_lost';
const CH12 = QUESTS.slice(0, 10).map((d) => d.id);
const miss2 = QUEST[Q2].steps[0].miss!;
const run = (g: Game, id: string) => g.p.quests!.a[id];
const book = (g: Game) => JSON.stringify(g.p.quests);
const v1 = () => JSON.parse(unpackSave(JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'))));
const goods2 = (g: Game) => (addMat(g.p.inv, 'herb_mirewort', 2), addMat(g.p.inv, 'food_fenjerky', 1));
const gear = (g: Game) => [...g.p.inv.flatMap((e) => (e && e.kind === 'item' ? [e.item] : [])), ...g.s.market.mailbox.items];

function take(id: string, cl: number): Game {
  const g = hero(cl);
  expect(accept(g, id)).toBe(true);
  return g;
}
/** The deed of each step of Smoke First, as the game sends it (the last: a real click with the leather). */
const DEEDS: ((g: Game) => void)[] = [
  (g) => g.act('craft', 'bait_rootmash', 2),
  (g) => g.act('gather', 'trap_quill', 8),
  (g) => g.act('craft', 'leather_barktan', 4),
  (g) => g.act('craft', 'lth_gloves', 1),
  (g) => g.act('sell', 'ore_copper', 1, 'barter'),
  (g) => (addMat(g.p.inv, 'leather_barktan', 1), clickPlace(g, 'gw_beetree')),
];
const q1At = (step: number) => {
  const g = take(Q1, 18);
  for (const d of DEEDS.slice(0, step)) d(g);
  expect(run(g, Q1).s).toBe(step);
  return g;
};
/** Every slot of the bags taken by a piece of gear. */
function fillBags(g: Game) {
  const r = new RNG(5);
  for (let i = 0; i < 400; i++) if (!addItem(g.p.inv, makeItem(r, 'sword', 1, 5, 0))) break;
  expect(g.p.inv.every((e) => !!e)).toBe(true);
}

afterEach(() => void vi.restoreAllMocks());

describe('old and damaged saves', () => {
  it('the version is the base\'s; the v1 save loads with neither quest, and loading writes no new key', () => {
    expect(SAVE_VERSION).toBe(2);
    const g = new Game(migrate(v1()), SEED);
    for (const id of [Q1, Q2]) expect(saveJson(g.s)).not.toContain(id);
    // (`ch`, the answers kept, is the residents' slice's key: unset in an old save, so never written)
    expect(Object.keys(g.p.quests ?? {}).filter((k) => !['v', 'a', 'd', 'j', 'pin', 'title', 'titles', 'seen', 'rc', 'pity', 'w', 'ch'].includes(k))).toEqual([]);
  });

  it('a save mid any step of chapters 1 and 2 loads to the same book and card; the new two join the offer, nothing else moves', () => {
    for (const id of CH12) {
      for (let s = 0; s <= QUEST[id].steps.length; s++) {
        const g = hero(60);
        g.p.quests = { v: 1, a: { [id]: { s, c: 0, t: 5 } }, d: CH12.filter((x) => x !== id), j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
        const b = reload(reload(g));
        expect(run(b, id), `${id} step ${s}`).toMatchObject({ s, c: 0, t: 5 });
        expect(questStatus(b, id)).toBe(s === QUEST[id].steps.length ? 'ready' : 'active');
        expect([questStatus(b, Q1), questStatus(b, Q2)]).toEqual(['available', 'available']);
        expect(b.p.quests!.d).toEqual(CH12.filter((x) => x !== id));
        expect(() => questbookModel(b)).not.toThrow();
      }
    }
  });

  it('a save with every quest of chapters 1 and 2 claimed is offered exactly the two, slice B\'s riddle and slice C\'s two errands (and its notices), once each', () => {
    const g = hero(60);
    g.p.quests = { v: 1, a: {}, d: [...CH12], j: [], titles: [], seen: [], rc: {}, pity: 2, w: 1 };
    const b = reload(g);
    const notices = postedNotices(b).map((d) => d.id);
    expect(offer(b).map((d) => d.id).filter((id) => !notices.includes(id))).toEqual([Q1, Q2, 'q_looping_hand', 'q_door_below', 'q_laid_table', 'q_feathers_opinion', 'q_names_in_tin', 'q_listen_first', 'q_fire_that_keeps', 'q_breath_let_go']); // (and the item book's, the first of quests5.md, and the item book's second wave)
    expect(b.p.quests!.pity).toBe(2);
  });

  it('damaged runs of the new quests are repaired or dropped, never a crash', () => {
    const g = hero(24);
    const bad: any = { v: 1, a: { [Q1]: { s: 99, c: -4, t: 'x', who: 7 }, [Q2]: { s: 0, c: 1e9, t: 3, x: 'yes' } }, d: 'no', j: [Q1], titles: {}, seen: [3, Q1], rc: [], pity: NaN };
    g.p.quests = bad;
    const b = reload(g);
    expect(run(b, Q1)).toMatchObject({ s: 6, c: 0, t: 0 });
    expect(questStatus(b, Q1)).toBe('ready');
    expect(questStatus(b, Q2)).toBe('active');
    expect(() => (questbookModel(b), tickQuests(b), b.update(0.1))).not.toThrow();
    // claimed and running at once: claimed wins, nothing is paid twice
    const h = hero(24);
    h.p.quests = { v: 1, a: { [Q1]: { s: 6, c: 0, t: 0 } }, d: [Q1], j: [], titles: [], seen: [], rc: {}, pity: 0 };
    const h2 = reload(h);
    expect(questStatus(h2, Q1)).toBe('done');
    expect(claim(h2, Q1)).toBe(false);
  });
});

describe('hostile ids', () => {
  const ODD = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', '', 'Q_SMOKE_FIRST', 'q_smoke_first ', 'q_long_round'];
  it('the quest ops take the two new ids and refuse every odd one, before the runner sees it', () => {
    const g = hero(24);
    for (const o of ['questAccept', 'questAbandon', 'questPin', 'questClaim', 'questHandOver'] as const) {
      for (const id of [Q1, Q2]) expect(opArgs(OPS[o], [id], g), `${o} ${id}`).toEqual([id]);
      for (const id of [...ODD, 7, {}, [Q1], true]) expect(opArgs(OPS[o], [id], g), `${o} ${String(id)}`).toBeNull();
    }
    expect(opArgs(OPS.questSeen, [[Q1, 'constructor']], g)).toBeNull();
  });
  it('a saved book with such a run loads', () => {
    for (const id of ODD) {
      const raw = JSON.parse(saveJson(hero(24).s));
      raw.player.quests = JSON.parse(`{"v":1,"a":{"${id}":{"s":1,"c":0,"t":0},"${Q2}":{"s":0,"c":0,"t":0}},"d":[],"j":[],"titles":[],"seen":[],"rc":{},"pity":0}`);
      const g = new Game(migrate(raw), SEED);
      expect(() => (questbookModel(g), tickQuests(g), g.act('use', 'gw_cairn')), id).not.toThrow();
      expect(questStatus(g, Q2), id).toBe('active');
    }
  });
});

describe('Smoke First, played badly', () => {
  it('step 2: a few quills, then a silver one, or a raid, ends it; the count shows quills of 8 and nothing leaks on', () => {
    const silver = q1At(1);
    silver.act('gather', 'trap_quill', 3);
    expect(questView(silver, Q1)).toMatchObject({ have: 3, need: 8 });
    const g = reload(silver);
    expect(questView(g, Q1)).toMatchObject({ have: 3, need: 8 });
    g.act('gather', 'trap_silverquill', 1);
    expect(run(g, Q1)).toMatchObject({ s: 2, c: 0 });
    const raid = q1At(1);
    raid.act('gather', 'trap_quill', 5);
    startRaid(raid, raid.world.warrens.find((w) => w.tier === 1)!.i);
    for (const m of activeRaid(raid)!.pack) raid.hitMonster(m, m.maxHp * 50, 'player');
    raid.update(0.05);
    expect(run(raid, Q1)).toMatchObject({ s: 2, c: 0 });
  });

  it('near deeds never count: a cooked other mash, quills bought, another leather, a cap of iron, a vendor or stall trade, leather at another tree', () => {
    const wrong: [number, Parameters<Game['act']>][] = [
      [0, ['craft', 'bait_other', 5]],
      [0, ['buy', 'bait_rootmash', 9, 'vendor']],
      [0, ['buy', 'bait_rootmash', 9, 'barter']],
      [1, ['buy', 'trap_quill', 8, 'book']],
      [1, ['buy', 'trap_silverquill', 1, 'vendor']],
      [1, ['use', 'warren', 1]],
      [2, ['buy', 'leather_barktan', 4, 'book']],
      [3, ['craft', 'lth_boots', 1]],
      [4, ['sell', 'ore_copper', 5, 'vendor']],
      [4, ['sell', 'ore_copper', 5, 'book']],
      [4, ['buy', 'ore_copper', 5, 'factor']],
      [4, ['sell', 'ore_copper', 5, 'stall']],
      [4, ['use', 'roadcamp', 1]],
      [5, ['use', 'gw_cairn', 1]],
    ];
    for (const [s, a] of wrong) {
      const g = q1At(s);
      addMat(g.p.inv, 'leather_barktan', 2);
      g.act(...a);
      expect(run(g, Q1), `${s} ${a.join(' ')}`).toMatchObject({ s, c: 0 });
    }
  });

  it('a raid the player had no part in, or that slinks off, does not end step 2', () => {
    const g = q1At(1);
    startRaid(g, g.world.warrens.find((w) => w.tier === 1)!.i);
    for (const m of activeRaid(g)!.pack) g.hitMonster(m, m.maxHp * 50, g.s.agents[0].id);
    g.update(0.05);
    expect(activeRaid(g)).toBeNull();
    expect(run(g, Q1)).toMatchObject({ s: 1, c: 0 });
  });

  it('eight hours away at every step: the run is the same, nothing is said of it, and it plays on to the claim', () => {
    const lines = new Set([...Object.values(QUEST_BY_ID).flatMap((b) => [...b.claim, ...(b.accept ?? [])]), ...Object.values(QUEST_TALK).flatMap((b) => Object.values(b.open).flat())].map((t) => t.split('{p}').join('Q').split('{quest}').join('Smoke First')));
    let g = take(Q1, 18);
    for (let s = 0; s <= 6; s++) {
      const heard: string[] = [];
      g.on('chat', (m: { text: string }) => void heard.push(m.text));
      const before = book(g);
      const n = g.sim.director.questLines;
      g.sim.catchUp(8 * 3600);
      expect(book(g), `step ${s}`).toBe(before);
      expect(g.sim.director.questLines).toBe(n);
      expect(heard.filter((t) => lines.has(t))).toEqual([]);
      g = reload(g);
      if (s < 6) DEEDS[s](g);
    }
    expect(questStatus(g, Q1)).toBe('ready');
    expect(claim(g, Q1)).toBe(true);
  }, 120_000);

  it('the Bee Tree with full bags: the leather goes, the step ends, nothing is lost', () => {
    const g = q1At(5);
    addMat(g.p.inv, 'leather_barktan', 1);
    addMat(g.p.inv, 'log_pine', 3);
    fillBags(g);
    clickPlace(g, 'gw_beetree');
    expect(questStatus(g, Q1)).toBe('ready');
    expect(countMat(g.p.inv, 'leather_barktan')).toBe(0);
  });
});

describe('the rewards', () => {
  for (const [id, cl] of [[Q1, 18], [Q2, 28]] as const) {
    it(`${id}: full bags send the piece to the mailbox; never below the rarity worn; one payment however it is claimed or reloaded`, () => {
      const ready = () => {
        const g = take(id, cl);
        run(g, id).s = QUEST[id].steps.length;
        return g;
      };
      const g = ready();
      fillBags(g);
      const box = g.s.market.mailbox.items.length;
      const bags = JSON.stringify(g.p.inv);
      expect(claim(g, id)).toBe(true);
      expect(g.s.market.mailbox.items.length).toBe(box + 1);
      expect(JSON.stringify(g.p.inv)).toBe(bags);
      const gold = g.p.gold;
      for (const h of [g, reload(g)]) {
        expect(claim(h, id)).toBe(false);
        expect(accept(h, id)).not.toBe(true);
        expect(questStatus(h, id)).toBe('done');
        expect(h.p.gold).toBe(gold);
      }
      // the same claim after a reload rolls the same piece
      const a = ready();
      const b = reload(a);
      const pay = (h: Game) => {
        const had = new Set(gear(h).map((i) => i.uid));
        claim(h, id);
        const it = gear(h).filter((i) => !had.has(i.uid));
        expect(it).toHaveLength(1);
        return it[0];
      };
      const [x, y] = [pay(a), pay(b)];
      expect({ ...x, uid: '' }).toEqual({ ...y, uid: '' });
      // epics worn everywhere: the chest is no step down
      const e = ready();
      const r = new RNG(3);
      for (const [slot, base] of [['weapon', 'sword'], ['head', 'lth_hood'], ['hands', 'lth_gloves'], ['feet', 'lth_boots']] as const) {
        expect(BASE[base].slot).toBe(slot);
        e.p.equip[slot] = makeItem(r, base, 2, 20, 3);
      }
      const got = pay(e);
      if (id === Q2) expect(got.rarity).toBeGreaterThanOrEqual(3);
      expect(got.rarity).toBeGreaterThanOrEqual(e.p.equip[BASE[got.base].slot]?.rarity ?? 2);
      expect(got.ilvl).toBeGreaterThanOrEqual(QUEST[id].band[1]);
    });
  }
});

describe('the riddle, guessed at', () => {
  it('every named place, clicked for real: silent without the goods, one answer a click with them, and nothing taken', () => {
    const ids = PLACES.map((p) => p.id).filter((id) => id !== 'mf_skiff');
    let answered = 0;
    for (const carry of [false, true]) {
      for (const id of ids) {
        const g = take(Q2, 60);
        if (!g.world.places!.some((p) => p.id === id)) continue;
        ensurePlaces(g.s).found.push('mf_skiff');
        if (carry) goods2(g);
        const heard = hear(g);
        const acts: string[] = [];
        g.on('act', (k: string, a: string) => k === 'use' && acts.push(a));
        setPart(g, 'Dawn');
        const jerky = countMat(g.p.inv, 'food_fenjerky');
        clickPlace(g, id);
        const own = heard.filter((t) => (Object.values(miss2) as string[]).includes(t));
        // (a place may take Mirewort itself, or not answer a click at all: then there is no guess to answer)
        const still = countMat(g.p.inv, 'herb_mirewort') >= 2 && countMat(g.p.inv, 'food_fenjerky') >= 1;
        answered += own.length;
        expect(own, `${id} ${carry}`).toEqual(carry && still && acts.length ? [miss2.place] : []);
        expect(questStatus(g, Q2)).toBe('active');
        expect(countMat(g.p.inv, 'food_fenjerky')).toBeGreaterThanOrEqual(jerky);
      }
    }
    if (process.env.DIAG) console.log(`${answered} of ${ids.length} places answered`);
    expect(answered).toBeGreaterThanOrEqual(ids.length / 2);
  }, 120_000);

  it('beside the week\'s riddle, both goods carried: one answer a click, and either riddle\'s own place never sounds like the other\'s miss', () => {
    const g = take(Q2, 60);
    ensurePlaces(g.s).found.push('mf_skiff');
    g.p.quests!.d.push('q_bread_bristles');
    expect(accept(g, WEEK_ID)).toBe(true);
    const r = weekRiddle(g, weekIndex(g.now))!;
    goods2(g);
    addMat(g.p.inv, r.item, 1);
    const both = [miss2.place, r.def.steps[0].miss!.place];
    const heard = hear(g);
    const other = PLACES.map((p) => p.id).find((id) => id !== r.site.place && id !== 'mf_skiff' && g.world.places!.some((p) => p.id === id))!;
    g.act('use', other);
    expect(heard.filter((t) => both.includes(t))).toHaveLength(1);
    heard.length = 0;
    if (r.site.place !== 'mf_skiff') g.act('use', r.site.place);
    expect(heard.filter((t) => both.includes(t) && t === miss2.place)).toEqual([]);
  });

  it('set aside, solved or claimed, it answers no more; a station, a road camp or a ruin is no guess', () => {
    const g = take(Q2, 24);
    ensurePlaces(g.s).found.push('mf_skiff');
    goods2(g);
    const heard = hear(g);
    for (const id of ['forge', 'market', 'roadcamp', 'ring', undefined]) g.act('use', id);
    abandon(g, Q2);
    g.act('use', 'gw_cairn');
    expect(heard).not.toContain(miss2.place);
    accept(g, Q2);
    setPart(g, 'Dawn');
    clickPlace(g, 'mf_skiff');
    expect(questStatus(g, Q2)).toBe('ready');
    goods2(g);
    g.act('use', 'gw_cairn');
    claim(g, Q2);
    g.act('use', 'gw_cairn');
    expect(heard).not.toContain(miss2.place);
    expect(heard.filter((t) => t.startsWith('Far out') || t.includes("bell rings twice"))).toHaveLength(1);
  });

  it('the first click on a skiff never searched gives its satchel: the jerky in it never solves the riddle alone', () => {
    const g = take(Q2, 24);
    setPart(g, 'Dawn');
    const heard = hear(g);
    clickPlace(g, 'mf_skiff');
    expect(questStatus(g, Q2)).toBe('active');
    expect(heard.filter((t) => (Object.values(miss2) as string[]).includes(t))).toHaveLength(1);
    addMat(g.p.inv, 'herb_mirewort', 2);
    clickPlace(g, 'mf_skiff');
    expect(questStatus(g, Q2)).toBe('ready');
  });

  it('eight hours away, carrying the goods at the skiff and again once solved: nothing taken, solved, rung or said', () => {
    let g = take(Q2, 24);
    ensurePlaces(g.s).found.push('mf_skiff');
    goods2(g);
    setPart(g, 'Dawn');
    for (const solved of [false, true]) {
      if (solved) clickPlace(g, 'mf_skiff');
      const before = book(g);
      const heard = hear(g);
      const n = g.sim.director.questLines;
      g.sim.catchUp(8 * 3600);
      expect(book(g)).toBe(before);
      expect(heard.filter((x) => x.includes('bell rings twice') || x.startsWith('!'))).toEqual([]);
      expect(g.sim.director.questLines).toBe(n);
      expect(countMat(g.p.inv, 'food_fenjerky')).toBe(solved ? 0 : 1);
      g = reload(g);
      expect(questStatus(g, Q2)).toBe(solved ? 'ready' : 'active');
    }
    expect(claim(g, Q2)).toBe(true);
  }, 60_000);

  it('the riddles of chapters 1 and 2 stay silent at every other place with every good carried', () => {
    for (const id of CH12) {
      QUEST[id].steps.forEach((st, s) => {
        if (!st.holding || !('act' in st.goal) || st.goal.act !== 'use') return;
        const g = hero(60);
        g.p.quests = { v: 1, a: { [id]: { s, c: 0, t: 0 } }, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0 };
        for (const h of st.holding) addMat(g.p.inv, h.id, h.qty);
        const heard = hear(g);
        const goal = st.goal;
        for (const p of PLACES) if (p.id !== (goal as { id?: string }).id) g.act('use', p.id);
        expect(heard, `${id} ${s}`).toEqual([]);
      });
    }
  });
});

describe('the reader', () => {
  it('a long session (twelve hours away, eight quests and the notices taken and claimed live): the whole save and both rngs are the same with it and without it', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    const session = (reader: boolean) => {
      const g = hero(60, newGame('Q', 777));
      g.r = new RNG(9);
      if (!reader) (g as any).listeners.quest = [];
      g.sim.catchUp(12 * 3600, { step: 600 });
      const said: { from: string; text: string }[] = [];
      g.on('chat', (m: { from: string; text: string }) => void said.push(m));
      const live = (s: number) => {
        for (let i = 0; i < s * 20; i++) g.update(0.05);
      };
      g.p.quests = { v: 1, a: {}, d: ['q_bread_bristles'], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
      for (const id of ['q_red_hour', 'q_drowned_asks', 'q_threefold', Q1, Q2, ...postedNotices(g).map((d) => d.id)]) {
        for (const a of g.sim.online().slice(0, 3)) [a.x, a.y] = [g.p.x + 2, g.p.y];
        expect(accept(g, id)).toBe(true);
        live(31);
        run(g, id).s = defOf(g, id)!.steps.length;
        expect(claim(g, id)).toBe(true);
        live(31);
      }
      return { n: g.sim.director.questLines, save: saveJson(g.s), sim: (g.sim as any).r.state, game: (g.r as any).state, said };
    };
    const on = session(true);
    const off = session(false);
    expect(on.n).toBeGreaterThanOrEqual(4);
    expect(off.n).toBe(0);
    expect([on.sim, on.game]).toEqual([off.sim, off.game]);
    expect(on.save === off.save, 'the same save bytes').toBe(true);
    // the realm's own lines are the same ones (adventurers' purchase lines share the `side` rng: their words may differ)
    const told = (s: { from: string; text: string }[]) => s.filter((m) => !m.from).map((m) => m.text);
    expect(told(on.said)).toEqual(told(off.said));
  }, 240_000);

  it('a spree of takes and claims in one spot says one line a minute', () => {
    const g = hero(60);
    const a = g.s.agents[0];
    Object.assign(a, { online: true, toggleAt: g.now + 1e9, quitAt: Infinity, x: g.p.x + 2, y: g.p.y, lastChat: -999 });
    for (const id of ['q_red_hour', 'q_drowned_asks', Q1, Q2]) {
      accept(g, id);
      run(g, id).s = QUEST[id].steps.length;
      claim(g, id);
    }
    expect(g.sim.director.questLines).toBe(1);
  });
});

describe('two players in one Game', () => {
  const pair = () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g, 'Bryn');
    setPart(g, 'Day');
    for (const x of [a, b])
      as(g, x, () => {
        g.p.goalsDone = [...hero(1).p.goalsDone];
        g.p.xp.combat = xpForLevel(24);
        g.invuln = 1e9;
      });
    return { g, a, b };
  };

  it('each has their own runs, counts, goods, toasts and bell; a claim pays the one who claims', () => {
    const { g, a, b } = pair();
    as(g, a, () => expect(accept(g, Q2)).toBe(true));
    as(g, b, () => {
      expect(g.p.quests?.a[Q2]).toBeUndefined();
      expect(questStatus(g, Q2)).toBe('available');
      expect(accept(g, Q1)).toBe(true);
      g.act('craft', 'bait_rootmash', 1);
    });
    const told: [string, string][] = [];
    g.on('toast', (t: string) => told.push([g.p.name, t]));
    g.on('chat', (m: { from: string; text: string }) => m.from || told.push([g.p.name, m.text]));
    as(g, b, () => (goods2(g), g.act('use', 'gw_cairn')));
    expect(told.filter(([, t]) => t === miss2.place)).toEqual([]);
    as(g, a, () => (goods2(g), g.act('use', 'gw_cairn')));
    expect(told.filter(([, t]) => t === miss2.place)).toEqual([['Wick', miss2.place]]);
    as(g, a, () => {
      expect(run(g, Q1)).toBeUndefined();
      const s = g.world.places!.find((p) => p.id === 'mf_skiff')!;
      [g.p.x, g.p.y] = [s.x + 0.5, s.y + 1.5];
      setPart(g, 'Dawn');
      g.act('use', 'mf_skiff');
      expect(questStatus(g, Q2)).toBe('ready');
    });
    expect(told.filter(([, t]) => t.includes('bell rings twice'))).toEqual([['Wick', BELL_LINE.split('{p}').join('Wick')]]);
    const gold = as(g, b, () => g.p.gold);
    as(g, a, () => {
      const had = g.p.gold;
      expect(claim(g, Q2)).toBe(true);
      expect(g.p.gold).toBe(had + 280);
    });
    as(g, b, () => {
      expect(g.p.gold).toBe(gold);
      expect(claim(g, Q2)).toBe(false);
      expect(run(g, Q1)).toMatchObject({ s: 0, c: 1 });
      expect(countMat(g.p.inv, 'food_fenjerky')).toBe(1);
    });
  });

  it('a remark names the player who did it, and a friend of one is no friend of the other', () => {
    const { g, a, b } = pair();
    for (const x of g.s.agents) x.online = false;
    const friend: AgentState = g.s.agents[0];
    Object.assign(friend, { online: true, toggleAt: g.now + 1e9, quitAt: Infinity, x: g.p.x + 80, y: g.p.y, lastChat: -999, bonds: { 'p:Bryn': 30 } });
    const queued: string[] = [];
    vi.spyOn((g.sim.director as any).h, 'queue').mockImplementation((...q: unknown[]) => void queued.push(String(q[1])));
    as(g, a, () => accept(g, Q1));
    expect(queued).toEqual([]);
    as(g, b, () => accept(g, Q1));
    expect(queued).toHaveLength(1);
    expect(queued[0]).not.toContain('Wick');
  });

  it('a raid pays its act to the players who fought it only', () => {
    const { g, a, b } = pair();
    for (const x of [a, b]) as(g, x, () => (accept(g, Q1), g.act('craft', 'bait_rootmash', 2)));
    as(g, a, () => {
      startRaid(g, g.world.warrens.find((w) => w.tier === 1)!.i);
      for (const m of activeRaid(g)!.pack) g.hitMonster(m, m.maxHp * 50, a.ref);
      g.update(0.05);
    });
    expect(as(g, b, () => run(g, Q1).s)).toBe(1);
  });
});

describe('the card, the HUD line and the marker', () => {
  const where = (g: Game) => {
    const m = markerSpec(g);
    return m?.spec ? findTarget(m.spec, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots: markerSpots(g.world), zoneAt: (x: number, y: number) => g.world.zoneAt(x, y), mapW: g.world.mapW, mapH: g.world.mapH }) : null;
  };
  it('Smoke First: each step\'s line, count and target', () => {
    const want: [string, string | null][] = [
      ['Make 2 Hearthroot Mash at the Hearth, or buy them on the Trading Post. 0/2', 'hearth'],
      ['Snare 8 Thistlehog Quills, snare or buy a Silverspine Quill, or drive raiders off a warren. 0/8', null],
      ['Cure 4 Barktan Leather at the Tannery. 0/4', 'tannery'],
      ['Stitch a leather hood or gloves at the Tannery. Keep one Barktan Leather for the tree.', 'tannery'],
      ['After dusk, buy from or sell to a camper at the fire of a lit road camp.', null],
      ['Bring a Barktan Leather to the Bee Tree. Smoke first: carry 3 Pine Logs, or be stung.', 'gw_beetree'],
    ];
    const g = take(Q1, 18);
    expect(pinQuest(g, Q1)).toBe(true);
    want.forEach(([line, ref], s) => {
      const h = questHud(g);
      expect(h).toMatchObject({ slot: 'quest', questLine: `Quest: Smoke First: ${line}`, marker: ref ? 'quest' : 'none' });
      expect(where(g)?.ref ?? null, `step ${s}`).toBe(ref);
      DEEDS[s](g);
    });
    expect(questHud(g)).toMatchObject({ questLine: 'Quest: Smoke First: claim your reward', marker: 'none' });
    expect(where(g)).toBeNull();
  });
  it('The Half-Cut Notch: the marker shows its land only; the card counts down to Dawn once a hint has named it', () => {
    const g = take(Q2, 24);
    pinQuest(g, Q2);
    expect(markerSpec(g)!.spec).toEqual({ zone: [2] });
    // (a riddle keeps its answer: no countdown tells its hour before a hint shown has)
    expect(questView(g, Q2)!.nudges).toEqual([]);
    expect(questView(g, Q2)!.waitPart).toBeUndefined();
    run(g, Q2).p = 1e6;
    const v = questView(g, Q2)!;
    expect(v.nudges).toHaveLength(2);
    expect(v.waitPart).toBe('Dawn');
    expect(v.waitMs).toBeGreaterThan(0);
    setPart(g, 'Dawn');
    expect(questView(g, Q2)!.waitMs).toBe(0);
  });
});

describe('through a realm server (port 0, the loop off)', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-q11-'));
  const sites = [Q1, Q2].map((id) => [id, QUEST[id].sites] as const);
  let app: ServerApp;
  let host: RealmHost;
  let client: RealmClient;
  let cg: Game;
  const answers: { ok: boolean; err?: string }[] = [];
  const seen: string[] = [];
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
  /** The book without the riddle's play time (it ticks by itself). */
  const noP = (g: Game) => JSON.stringify(g.p.quests, (k, v) => (k === 'p' ? undefined : v));

  beforeAll(async () => {
    // (the harness realm has no Bee Tree or lantern: the two are offered here without their places)
    for (const [id] of sites) QUEST[id].sites = undefined;
    const home = join(root, 'home');
    // (the realm does not offer Q1 yet: opened here, so its ops are tried)
    REALM_CLOSED_QUESTS.delete(Q1);
    app = await startServer({ ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), realm: true }, { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 1, graceMs: 0 }, realmHelloMs: 2000 } });
    await app.realmReady;
    host = oneActs(app.realm!);
    host.game.wallClock = () => 1_700_000_000_000;
    const adminKey = readFileSync(adminKeyFile((app.storage as unknown as { dataDir: string }).dataDir), 'utf8').trim();
    const body = JSON.stringify({ label: 'q11' });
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
    cg.on('chat', (m: { text: string }) => void seen.push(m.text));
    const g = host.game;
    g.p.goalsDone = hero(1).p.goalsDone;
    g.p.xp.combat = xpForLevel(24);
    g.p.quests = { v: 1, a: {}, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    g.emit('goals');
    g.emit('quests');
    await flow();
  }, 120_000);
  afterAll(async () => {
    for (const [id, s] of sites) QUEST[id].sites = s;
    client?.close();
    await app?.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('both are taken, set aside, resumed and claimed by the ops; replays and odd ids are refused; one bell in the player\'s view', async () => {
    const g = host.game;
    for (const id of [Q1, Q2]) {
      expect(await ask(() => act(cg, 'questClaim', id))).toMatchObject({ ok: false });
      expect(await ask(() => act(cg, 'questAccept', id))).toMatchObject({ ok: true });
      expect(await ask(() => act(cg, 'questAccept', id))).toMatchObject({ ok: false });
      expect(await ask(() => act(cg, 'questClaim', id))).toMatchObject({ ok: false });
      expect(await ask(() => act(cg, 'questAbandon', id))).toMatchObject({ ok: true });
      expect(await ask(() => act(cg, 'questAccept', id))).toMatchObject({ ok: true });
      expect(await ask(() => act(cg, 'questPin', id))).toMatchObject({ ok: true });
      expect(noP(cg)).toBe(noP(g));
    }
    for (const id of ['constructor', '__proto__', 'q_nope']) expect(await ask(() => cg.remoteOp!('questClaim', [id]))).toMatchObject({ ok: false, err: 'bad' });
    run(g, Q1).s = QUEST[Q1].steps.length;
    run(g, Q2).s = 1;
    g.emit('quest', 'ready', Q2);
    g.emit('quests');
    await flow();
    expect(seen.filter((t) => t.includes('bell rings twice'))).toEqual([BELL_LINE.split('{p}').join('Quester')]);
    const gold = g.p.gold;
    for (const id of [Q1, Q2]) {
      expect(await ask(() => act(cg, 'questClaim', id))).toMatchObject({ ok: true });
      expect(await ask(() => act(cg, 'questClaim', id))).toMatchObject({ ok: false });
      expect(await ask(() => act(cg, 'questAccept', id))).toMatchObject({ ok: false });
    }
    expect(g.p.gold).toBe(gold + 180 + 280);
    expect(g.p.quests!.d).toEqual([Q1, Q2]);
    expect(noP(cg)).toBe(noP(g));
    expect(cg.sim.director.questLines, 'the client says nothing of its own').toBe(0);
  }, 120_000);
});
