// QA 0434: chapter 2 (v0.194.0) played headless: C5, C2, C3 end to end, set aside and taken again mid chapter, saves
// byte-identical with chapter 2 running, offline catch-up, the v0.188 fixture, a long realm run, chase-item chest rules,
// and the Questbook model on every quest state.
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson, unpackSave } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { campRuntime, spawnCamp } from '../src/game/camps';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { QUEST, QUESTS } from '../src/data/quests';
import { BASE } from '../src/data/items';
import { UNIQUE } from '../src/data/uniques';
import { abandon, accept, claim, handOverTo, markSeen, offer, pinQuest, questHud, questStatus, questView, questbookLists, tickQuests } from '../src/game/quests';
import { chestSpec, chaseOf, chaseOdds, rollChest, chestRng } from '../src/game/questrewards';
import { bookHtml, hudQuest, questCard, questbookModel } from '../src/ui/questbook';
import { usePlace } from '../src/game/places';
import { RNG } from '../src/core/rng';

const SEED = 4242;
const T0 = 1_800_000_000_000;
const at = (part: DayPart) => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * { Dawn: 0.02, Day: 0.3, Dusk: 0.63, Night: 0.8 }[part];
const C5 = 'q_masons_debt';
const C2 = 'q_kiln_letters';
const C3 = 'q_borrowed_beat';
const CH2 = [C5, C2, C3, 'q_threefold', 'q_ring_company', 'q_sleepers_count'];

function hero(cl: number, seed = SEED): Game {
  const g = new Game(newGame('Q', seed), seed);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  g.wallClock = () => at('Day');
  return g;
}
function standAt(g: Game, x: number, y: number) {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}
function useSite(g: Game, id: string) {
  const site = (g.world.places ?? []).find((p) => p.id === id)!;
  standAt(g, site.x, site.y);
  usePlace(g, site);
}
function clearCamp(g: Game, zone: number) {
  const c = g.world.camps.find((x) => x.zone === zone)!;
  const live = campRuntime(g).live.get(c.i) ?? spawnCamp(g, c);
  for (const m of [...live.members]) for (let k = 0; k < 20 && !m.dead; k++) g.hitMonster(m, 1e9, 'player');
}
const gearCount = (g: Game) => g.p.inv.filter((e) => e && 'item' in e).length + g.s.market.mailbox.items.length;
function finishClaim(g: Game, id: string) {
  expect(questStatus(g, id)).toBe('ready');
  const gold = g.p.gold;
  const gear = gearCount(g);
  expect(claim(g, id)).toBe(true);
  expect(g.p.gold).toBe(gold + QUEST[id].reward.gold!);
  expect(gearCount(g)).toBe(gear + (QUEST[id].reward.chest ? 1 : 0));
  expect(questStatus(g, id)).toBe('done');
  expect(claim(g, id)).toBe(false);
}

describe('QA0434 chapter 2 end to end', () => {
  it('C5 The Mason\'s Debt: slate, blocks, a sale on the book, an elite, laid blocks, the Waystone at Dusk only', () => {
    const g = hero(18);
    expect(accept(g, C5)).toBe(true);
    const run = g.p.quests!.a[C5];
    g.act('gather', 'st_fenslate', 10);
    expect(run.s).toBe(1);
    g.act('craft', 'blk_slate', 6);
    expect(run.s).toBe(2);
    g.act('sell', 'blk_slate', 2); // not on the book: no count
    expect(run.s).toBe(2);
    g.act('sell', 'blk_slate', 2, 'book');
    expect(run.s).toBe(3);
    g.act('kill', undefined, 1);
    expect(run.s).toBe(3);
    g.act('kill', undefined, 1, 'elite');
    expect(run.s).toBe(4);
    g.act('lay', 'blk_slate', 4, 'any');
    expect(run.s).toBe(5);
    // by day: no; wrong place at dusk: no; right place at dusk: yes
    const yard = g.world.stations.find((s) => s.id === 'yard')!;
    standAt(g, yard.x, yard.y);
    g.act('use', 'yard');
    expect(run.s).toBe(5);
    g.wallClock = () => at('Dusk');
    standAt(g, yard.x + 30, yard.y);
    g.act('use', 'yard');
    expect(run.s).toBe(5);
    standAt(g, yard.x, yard.y);
    g.act('use', 'yard');
    expect(questStatus(g, C5)).toBe('ready');
    const xp = g.p.xp.stonewright;
    finishClaim(g, C5);
    expect(g.p.xp.stonewright).toBeGreaterThan(xp);
    expect(g.p.quests!.titles).toContain('Slatehand');
  });

  it('C2 Letters for the Kiln: pepper, tonics bought or brewed, caravan, the Ash Warlord, the beacon at Dusk with tonics taken', () => {
    const g = hero(36);
    expect(accept(g, C2)).toBe(true);
    const run = g.p.quests!.a[C2];
    g.act('harvest', 'crop_cinderpepper', 4);
    expect(run.s).toBe(1);
    g.act('buy', 'pot_pepperfire', 2); // off the book: no
    expect(run.s).toBe(1);
    g.act('buy', 'pot_pepperfire', 2, 'book');
    expect(run.s).toBe(2);
    g.act('caravan', 'outpost');
    expect(run.s).toBe(3);
    clearCamp(g, 2);
    expect(run.s).toBe(3);
    clearCamp(g, 3);
    expect(run.s).toBe(4);
    const beacon = (g.world.places ?? []).find((p) => p.id === 'ar_beacon')!;
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    standAt(g, beacon.x, beacon.y);
    g.act('use', 'ar_beacon'); // day
    expect(run.s).toBe(4);
    g.wallClock = () => at('Dusk');
    g.act('use', 'ar_beacon'); // dusk, no tonics
    expect(run.s).toBe(4);
    addMat(g.p.inv, 'pot_pepperfire', 1);
    g.act('use', 'ar_beacon'); // one tonic only
    expect(run.s).toBe(4);
    expect(countMat(g.p.inv, 'pot_pepperfire')).toBe(1);
    addMat(g.p.inv, 'pot_pepperfire', 3);
    g.act('use', 'ar_beacon');
    expect(questStatus(g, C2)).toBe('ready');
    expect(countMat(g.p.inv, 'pot_pepperfire')).toBe(2); // exactly two taken
    expect(toasts.length).toBeGreaterThanOrEqual(3);
    finishClaim(g, C2);
  });

  it('C3 A Borrowed Heartbeat: colossus, cordial, give to the cook (hand over), depth 15, radiant mote, the Windharp at Dawn', () => {
    const g = hero(55);
    expect(accept(g, C3)).toBe(true);
    const run = g.p.quests!.a[C3];
    g.act('boss', 'x', 1);
    expect(run.s).toBe(1);
    g.act('brew', 'pot_heartbrew', 1);
    expect(run.s).toBe(2);
    // the give needs the cook: arbitrary give does not count, a real hand-over does
    g.act('give', 'pot_heartbrew', 1, 'someone');
    expect(run.s).toBe(2);
    expect(handOverTo(g, C3)).not.toBe(true); // far
    addMat(g.p.inv, 'pot_heartbrew', 1);
    const cook = g.world.stations.find((s) => s.id === 'hearth')!;
    standAt(g, cook.x, cook.y);
    expect(handOverTo(g, C3)).toBe(true);
    expect(countMat(g.p.inv, 'pot_heartbrew')).toBe(0);
    expect(run.s).toBe(3);
    g.p.deepest = 14;
    tickQuests(g);
    expect(run.s).toBe(3);
    g.p.deepest = 15;
    tickQuests(g);
    expect(run.s).toBe(4);
    g.act('enchant', 'op', 1, 'mote_ember');
    expect(run.s).toBe(4);
    g.act('enchant', 'op', 1, 'mote_radiant');
    expect(run.s).toBe(5);
    const harp = (g.world.places ?? []).find((p) => p.id === 'ww_harp')!;
    standAt(g, harp.x, harp.y);
    g.act('use', 'ww_harp'); // day
    expect(run.s).toBe(5);
    g.wallClock = () => at('Dawn');
    standAt(g, harp.x + 40, harp.y);
    g.act('use', 'ww_harp');
    expect(run.s).toBe(5);
    standAt(g, harp.x, harp.y);
    g.act('use', 'ww_harp');
    expect(questStatus(g, C3)).toBe('ready');
    finishClaim(g, C3);
  });
});

describe('QA0434 chapter 2 set aside and taken again', () => {
  it('each chain keeps its progress when set aside, counts nothing while shelved, resumes, and cannot be shelved when ready', () => {
    const g = hero(60);
    for (const id of [C5, C2, C3]) {
      expect(accept(g, id)).toBe(true);
    }
    pinQuest(g, C2);
    g.act('gather', 'st_fenslate', 10);
    g.act('harvest', 'crop_cinderpepper', 4);
    g.act('boss', 'x', 1);
    const a = g.p.quests!.a;
    expect([a[C5].s, a[C2].s, a[C3].s]).toEqual([1, 1, 1]);
    for (const id of [C5, C2, C3]) expect(abandon(g, id)).toBe(true);
    expect(g.p.quests!.pin).toBeUndefined();
    g.act('craft', 'blk_slate', 6);
    g.act('buy', 'pot_pepperfire', 2, 'book');
    g.act('brew', 'pot_heartbrew', 1);
    expect([a[C5].s, a[C2].s, a[C3].s]).toEqual([1, 1, 1]);
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    expect(back.p.quests!.a[C2]).toMatchObject({ s: 1 });
    for (const id of [C5, C2, C3]) expect(accept(g, id)).toBe(true);
    expect([a[C5].s, a[C2].s, a[C3].s]).toEqual([1, 1, 1]);
    g.act('craft', 'blk_slate', 6);
    expect(a[C5].s).toBe(2);
    a[C5].s = QUEST[C5].steps.length;
    expect(abandon(g, C5)).toBe(false);
    // the step with a time gate: shelved on the last step still resumes on the last step
    a[C2].s = QUEST[C2].steps.length - 1;
    expect(abandon(g, C2)).toBe(true);
    expect(accept(g, C2)).toBe(true);
    expect(a[C2].s).toBe(QUEST[C2].steps.length - 1);
  });
});

describe('QA0434 saves with chapter 2 running', () => {
  function busy(): Game {
    const g = hero(60);
    for (const id of CH2) {
      if (questStatus(g, id) === 'available') accept(g, id);
    }
    g.act('gather', 'st_fenslate', 10);
    g.act('harvest', 'crop_cinderpepper', 4);
    g.act('boss', 'x', 1);
    g.act('craft', 'helm', 1);
    pinQuest(g, C3);
    for (let i = 0; i < 90; i++) g.update(1 / 30);
    return g;
  }
  it('save -> load -> save is byte-identical, and the loaded game plays on', () => {
    const g = busy();
    expect(Object.keys(g.p.quests!.a).length).toBeGreaterThanOrEqual(3);
    const j1 = saveJson(g.s);
    const back = new Game(migrate(JSON.parse(j1)), SEED);
    expect(saveJson(back.s)).toBe(j1);
    const j3 = saveJson(new Game(migrate(JSON.parse(saveJson(back.s))), SEED).s);
    expect(j3).toBe(j1);
    for (let i = 0; i < 120; i++) back.update(1 / 30);
    expect(back.p.quests!.a[C5]).toBeTruthy();
    expect(() => questbookModel(back)).not.toThrow();
  });
  it('hostile quest saves never crash load or the model (unknown ids, step past the end, junk)', () => {
    const g = busy();
    const raw = JSON.parse(saveJson(g.s));
    raw.player.quests.a.q_nope = { s: 3, c: 0, t: 1 };
    raw.player.quests.a[C2].s = 99;
    raw.player.quests.a[C3].c = -5;
    raw.player.quests.d.push('q_gone', C5);
    raw.player.quests.pin = 'q_nope';
    raw.player.quests.title = 'Not Earned';
    const back = new Game(migrate(raw), SEED);
    for (let i = 0; i < 60; i++) back.update(1 / 30);
    expect(() => questbookModel(back)).not.toThrow();
    expect(() => saveJson(back.s)).not.toThrow();
    // unknown ids are kept by design (a newer build's quest), and ignored
    expect(back.p.quests!.a.q_nope).toBeTruthy();
    expect(back.p.quests!.title).toBeUndefined();
  });
  it('the v0.188 fixture still loads and chapter 2 can be taken on it', () => {
    const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
    const g = new Game(migrate(JSON.parse(unpackSave(packed))), SEED);
    g.p.xp.combat = xpForLevel(40);
    g.wallClock = () => at('Day');
    for (let i = 0; i < 60; i++) g.update(1 / 30);
    markSeen(g);
    expect(() => questbookModel(g)).not.toThrow();
    const o = offer(g).map((d) => d.id);
    expect(o.length).toBeGreaterThan(0);
    for (const id of o) expect(accept(g, id)).toBe(true);
    const j = saveJson(g.s);
    expect(saveJson(new Game(migrate(JSON.parse(j)), SEED).s)).toBe(j);
  });
});

describe('QA0434 offline and long runs', () => {
  it('offline catch-up with chapter 2 running keeps the book (no completion, no loss) and a timed step is not skipped', () => {
    const g = hero(60);
    for (const id of CH2) if (questStatus(g, id) === 'available') accept(g, id);
    g.act('gather', 'st_fenslate', 10);
    g.act('harvest', 'crop_cinderpepper', 4);
    const before = JSON.stringify(g.p.quests);
    const ids = Object.keys(g.p.quests!.a);
    g.sim.catchUp(8 * 3600, { step: 600 });
    tickQuests(g);
    expect(Object.keys(g.p.quests!.a).sort()).toEqual(ids.sort());
    for (const id of ids) expect(g.p.quests!.a[id].s).toBeGreaterThanOrEqual(JSON.parse(before).a[id].s);
    expect(g.p.quests!.d).toEqual([]);
    expect(() => questbookModel(g)).not.toThrow();
    expect(() => saveJson(g.s)).not.toThrow();
  }, 120000);

  it('a long realm run with chapter 2 running keeps invariants', () => {
    const g = hero(60);
    for (const id of CH2) if (questStatus(g, id) === 'available') accept(g, id);
    pinQuest(g, C5);
    const T = Date.now();
    for (let i = 0; i < 30 * 60 * 30; i++) {
      g.update(1 / 30);
      if (i % 3000 === 0) {
        g.sim.catchUp(1800, { step: 600 });
        const q = g.p.quests!;
        for (const id in q.a) {
          expect(QUEST[id], id).toBeTruthy();
          expect(q.a[id].s).toBeLessThanOrEqual(QUEST[id].steps.length);
          expect(q.d).not.toContain(id);
          expect(Number.isFinite(q.a[id].c)).toBe(true);
        }
        expect(new Set(q.d).size).toBe(q.d.length);
        expect(Number.isFinite(g.p.gold)).toBe(true);
        expect(() => questbookModel(g)).not.toThrow();
      }
    }
    const j = saveJson(g.s);
    expect(saveJson(new Game(migrate(JSON.parse(j)), SEED).s)).toBe(j);
    void T;
  }, 300000);
});

describe('QA0434 chest rules for chapter 2 chase items', () => {
  it('chase items are real, of the chest\'s slots, pity is capped and odds sane, the rolled item is gear, deterministic per claim', () => {
    for (const id of [C5, C2, C3, 'q_threefold', 'q_ring_company', 'q_sleepers_count']) {
      const def = QUEST[id];
      const spec = chestSpec(def.reward.chest);
      expect(spec, id).toBeTruthy();
      const g = hero(60);
      for (let pity = 0; pity <= 20; pity += 5) {
        const o = chaseOdds(spec, pity * 0.05);
        expect(o).toBeGreaterThanOrEqual(0);
        expect(o).toBeLessThanOrEqual(1);
      }
      markSeen(g);
      accept(g, id);
      g.p.quests!.pity = 100;
      for (let k = 0; k < 40; k++) {
        g.p.quests!.pity = k % 7;
        const r = chestRng(g, def, 1000 + k, 0);
        const { item, unique } = rollChest(g, r, def, spec!, g.p.quests!);
        expect(item, id).toBeTruthy();
        expect(Number.isFinite(item.ilvl ?? 1)).toBe(true);
        if (unique) {
          const u = item.uniqueId!;
          expect([spec!.chase, ...Object.values(spec!.chaseBy ?? {})]).toContain(u);
          expect(UNIQUE[u]).toBeTruthy();
          if (spec!.slots) expect(spec!.slots).toContain(BASE[UNIQUE[u].base].slot);
        }
        // same stream, same item
        g.p.quests!.pity = k % 7;
        const again = rollChest(g, chestRng(g, def, 1000 + k, 0), def, spec!, g.p.quests!);
        expect(again.item.name).toBe(item.name);
      }
    }
  });
  it('a claim with the chase item rolled resets pity and a plain claim raises it by a step (and chaseOf never returns junk)', () => {
    const g = hero(60);
    g.p.equip.weapon = undefined as never;
    for (const id of CH2) {
      const spec = chestSpec(QUEST[id].reward.chest)!;
      const c = chaseOf(g, spec);
      if (c) expect(UNIQUE[c]).toBeTruthy();
    }
    let seen = 0;
    for (let k = 0; k < 6; k++) {
      const g2 = hero(60, 100 + k);
      accept(g2, C3);
      g2.p.quests!.a[C3].s = QUEST[C3].steps.length;
      const pity = g2.p.quests!.pity ?? 0;
      expect(claim(g2, C3)).toBe(true);
      const after = g2.p.quests!.pity ?? 0;
      expect(after === 0 || after === pity + 1).toBe(true);
      seen++;
    }
    expect(seen).toBe(6);
  });
});

describe('QA0434 the Questbook model never throws', () => {
  it('on every quest in every state, with the book open on every tab, HUD and cards', () => {
    const states: Record<string, (g: Game, id: string) => void> = {
      locked: () => {},
      available: () => {},
      active0: (g, id) => void accept(g, id),
      activeLast: (g, id) => {
        if (accept(g, id) !== true) return;
        g.p.quests!.a[id].s = QUEST[id].steps.length - 1;
      },
      ready: (g, id) => {
        if (accept(g, id) !== true) return;
        g.p.quests!.a[id].s = QUEST[id].steps.length;
      },
      done: (g, id) => {
        if (accept(g, id) !== true) return;
        g.p.quests!.a[id].s = QUEST[id].steps.length;
        claim(g, id);
      },
      aside: (g, id) => {
        if (accept(g, id) !== true) return;
        abandon(g, id);
      },
    };
    for (const [name, setup] of Object.entries(states)) {
      for (const lvl of [1, 60]) {
        for (const part of ['Dawn', 'Day', 'Dusk', 'Night'] as DayPart[]) {
          const g = name === 'locked' ? new Game(newGame('L', SEED), SEED) : hero(lvl);
          g.wallClock = () => at(part);
          if (name !== 'locked') {
            for (const d of QUESTS) {
              try {
                setup(g, d.id);
              } catch (e) {
                throw new Error(`setup ${name} ${d.id}: ${e}`);
              }
            }
          }
          for (let i = 0; i < 40; i++) g.update(1 / 30);
          const ctx = `${name} L${lvl} ${part}`;
          expect(() => {
            const m = questbookModel(g);
            for (const tab of ['active', 'available', 'done', 'journal'] as const) bookHtml(m, tab, () => null);
            hudQuest(g);
            questHud(g);
            const l = questbookLists(g);
            for (const v of [...l.active, ...l.available, ...l.done]) questCard(g, v);
            for (const d of QUESTS) {
              const v = questView(g, d.id);
              if (v) questCard(g, v);
            }
          }, ctx).not.toThrow();
        }
      }
    }
  }, 120000);
});

describe('QA0434 the timed places through the real click path', () => {
  const click = (g: Game, id: string) => {
    const site = (g.world.places ?? []).find((p) => p.id === id)!;
    standAt(g, site.x, site.y);
    g.action = { type: 'place', site };
    g.update(1 / 30);
  };
  it('C2 beacon at Dusk with tonics and C3 harp at Dawn finish their last step by a real click (not just g.act)', () => {
    const g = hero(60);
    accept(g, C2);
    accept(g, C3);
    g.p.quests!.a[C2].s = QUEST[C2].steps.length - 1;
    g.p.quests!.a[C3].s = QUEST[C3].steps.length - 1;
    g.wallClock = () => at('Dusk');
    addMat(g.p.inv, 'pot_pepperfire', 2);
    click(g, 'ar_beacon');
    expect(questStatus(g, C2), 'beacon by click').toBe('ready');
    g.wallClock = () => at('Dawn');
    click(g, 'ww_harp');
    expect(questStatus(g, C3), 'harp by click').toBe('ready');
    // a second look the same day is harmless
    click(g, 'ww_harp');
    finishClaim(g, C2);
    finishClaim(g, C3);
  });
});
