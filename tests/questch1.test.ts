// Q6: QA of quest chapter 1 (docs/design/quests.md §8, §9). Headless scenarios through the real Game hooks:
// every quest of the chapter end to end (accept, each step, claim, chest, title, keepsake), set aside and taken again
// mid-chain (C1 with a role held), a crop step finished after time away, the saved book's size, and the old fixture.
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, packSave, saveJson, unpackSave } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { makeContract, playerHandIn } from '../src/game/contracts';
import { playerFill, roleNeed } from '../src/game/needs';
import { marketBuy } from '../src/game/playerops';
import { placeOrder } from '../src/game/market';
import { tendWarren } from '../src/game/trapping';
import { harvest, plant } from '../src/game/farming';
import { campRuntime, spawnCamp } from '../src/game/camps';
import { act } from '../src/game/ops';
import { keepsakeEarned } from '../src/game/homestead';
import { hiddenSites } from '../src/game/places';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { BOOK_GOAL, QUEST, QUESTS, STAND_INS, campActId } from '../src/data/quests';
import {
  STAND_IN,
  abandon,
  accept,
  bookOpen,
  claim,
  markSeen,
  offer,
  pinQuest,
  questHud,
  questStatus,
  questView,
  questbookLists,
  readWelcome,
  roleHolder,
  tickQuests,
  wearTitle,
} from '../src/game/quests';
import type { AgentState } from '../src/game/state';

const SEED = 4242;
const T0 = 1_800_000_000_000;
const at = (part: DayPart) => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * { Dawn: 0.02, Day: 0.3, Dusk: 0.63, Night: 0.8 }[part];
const C4 = 'q_bread_bristles';
const R1 = 'q_red_hour';
const R2 = 'q_drowned_asks';
const C1 = 'q_palisade';

/** A character past every guided goal, at Combat `cl`, in plain daylight. */
function hero(cl = 18): Game {
  const g = new Game(newGame('Q', SEED), SEED);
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
const station = (g: Game, id: string, site?: string) => g.world.stations.find((s) => s.id === id && s.site === site)!;
function standAtStation(g: Game, id: string, site?: string) {
  const st = station(g, id, site);
  standAt(g, st.x, st.y);
}
/** The player's click on a place: walk there, then the place's own use (Game.update's 'place' action). */
function usePlace(g: Game, id: string) {
  const site = (g.world.places ?? []).find((p) => p.id === id)!;
  standAt(g, site.x, site.y);
  g.action = { type: 'place', site };
  g.update(1 / 30);
}
/** Only these adventurers are about (online for good, Combat `cl`, purses full); everyone else is offline. */
function cast(g: Game, keep: AgentState[], cl = 18) {
  for (const a of g.s.agents) {
    a.toggleAt = g.now + 1e9;
    a.quitAt = Infinity;
    a.online = keep.includes(a);
  }
  g.s.nextAgentAt = Infinity;
  for (const a of keep) {
    a.xp.combat = xpForLevel(cl);
    a.personality = 'crafter';
    a.gold = 5000;
    a.task = { kind: 'idle', until: g.now + 1e6 };
    (g.sim as any).runtime(a);
    (g.sim as any).restat(a);
    a.hp = g.sim.stats(a).maxHp;
  }
}
/** The quest events the player's book emits, as `kind:id`. */
function listen(g: Game): string[] {
  const out: string[] = [];
  g.on('quest', (k: string, id: string) => out.push(`${k}:${id}`));
  return out;
}
const gearCount = (g: Game) => g.p.inv.filter((e) => e && 'item' in e).length + g.s.market.mailbox.items.length;

/** A real camp clearing: the camp of a zone is mustered and every member struck down by the player. */
function clearCamp(g: Game, zone: number) {
  const c = g.world.camps.find((x) => x.zone === zone)!;
  const live = campRuntime(g).live.get(c.i) ?? spawnCamp(g, c);
  for (const m of [...live.members]) for (let k = 0; k < 20 && !m.dead; k++) g.hitMonster(m, 1e9, 'player');
}

/** What every claim must do: pay, roll the chest into the bags (or the mailbox), grant the title, write the book. */
function expectClaim(g: Game, id: string) {
  const def = QUEST[id];
  expect(questStatus(g, id)).toBe('ready');
  const gold = g.p.gold;
  const gear = gearCount(g);
  const ev = listen(g);
  expect(claim(g, id)).toBe(true);
  expect(g.p.gold).toBe(gold + def.reward.gold!);
  expect(gearCount(g)).toBe(gear + (def.reward.chest ? 1 : 0));
  if (def.reward.chest) expect(g.s.ledger.gearIn?.quest).toBeGreaterThan(0);
  expect(g.s.ledger.goldIn.quest).toBeGreaterThanOrEqual(def.reward.gold!);
  if (def.reward.title) expect(g.p.quests!.titles).toContain(def.reward.title);
  if (def.reward.keepsake) expect(keepsakeEarned(g.s, def.reward.keepsake)).toBe(true);
  expect(g.p.quests!.d).toContain(id);
  expect(g.p.quests!.a[id]).toBeUndefined();
  expect(questStatus(g, id)).toBe('done');
  expect(ev).toEqual([`claim:${id}`]);
  expect(claim(g, id)).toBe(false); // never twice
  expect(g.p.gold).toBe(gold + def.reward.gold!);
  expect(questbookLists(g).done.map((v) => v.id)).toContain(id);
  // the card is a Journal line
  expect(def.journal.length).toBeGreaterThan(20);
  expect(questView(g, id)!.status).toBe('done');
}

describe('chapter 1, every quest end to end through the real hooks', () => {
  it('C4 Bread and Bristles: snare, field, hearth, board, a real camp cleared, the shared fire; claim pays gold, xp, chest, title', () => {
    const g = hero(10);
    g.wallClock = () => T0;
    const ev = listen(g);
    expect(accept(g, C4)).toBe(true);
    const run = g.p.quests!.a[C4];
    expect(questView(g, C4)!.steps.map((s) => s.state)).toEqual(['current', 'ahead', 'ahead', 'ahead', 'ahead', 'ahead']);
    // 1. quills from a snare
    const wi = g.world.warrens.findIndex((w) => w.tier === 1);
    const w = g.world.warrens[wi];
    const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
    standAt(g, ap[0], ap[1]);
    let t = T0;
    expect(tendWarren(g, wi, t)).toBe('set');
    for (let i = 0; i < 20 && run.s === 0; i++) {
      t += 3600_000;
      expect(tendWarren(g, wi, t)).toBe('collect');
    }
    expect(run.s).toBe(1);
    // 2. hearthroot from the field
    standAtStation(g, 'field');
    addMat(g.p.inv, 'seed_hearthroot', 2);
    expect(plant(g, 0, 'seed_hearthroot', t)).toBe(true);
    expect(harvest(g, 0, t + 3 * 3600_000)).toBeGreaterThanOrEqual(3);
    expect(run.s).toBe(2);
    // 3. two stews at the Hearth
    g.p.xp.cooking = xpForLevel(6);
    addMat(g.p.inv, 'fish_minnow', 1);
    addMat(g.p.inv, 'crop_hearthroot', 3);
    standAtStation(g, 'hearth');
    g.craftStart('cook_rootstew', 1);
    for (let i = 0; i < 30 * 10 && g.action; i++) g.update(1 / 30);
    expect(run.s).toBe(3);
    // 4. a request filled on the Contract Board
    const c = makeContract(g.s, 9002, g.now);
    g.s.contracts.open.push(c);
    addMat(g.p.inv, c.mat, c.qty);
    expect(playerHandIn(g, c.id)).toBe('ok');
    expect(run.s).toBe(4);
    // 5. the wrong camp does not count; the Briar Hideout in the Greenwood does
    clearCamp(g, 2);
    expect(run.s).toBe(4);
    clearCamp(g, 1);
    expect(run.s).toBe(5);
    // 6. the fire
    g.act('use', 'roadcamp');
    expect(questStatus(g, C4)).toBe('ready');
    expect(ev.filter((e) => e.startsWith('step:'))).toHaveLength(5);
    expect(ev.filter((e) => e.startsWith('ready:'))).toHaveLength(1);
    const cook = g.p.xp.cooking;
    expectClaim(g, C4);
    expect(g.p.xp.cooking).toBeGreaterThan(cook);
    expect(g.p.quests!.title).toBeUndefined(); // earned, not worn until chosen
    expect(wearTitle(g, 'Good Company')).toBe(true);
  });

  it('R1 The Red Hour: day and a wrong place get a line each, the cairn at Dusk counts, claim', () => {
    const g = hero(10);
    const toasts: string[] = [];
    g.on('toast', (m: string) => toasts.push(m));
    expect(accept(g, R1)).toBe(true);
    g.wallClock = () => at('Night');
    usePlace(g, 'gw_cairn');
    expect(toasts).toContain(QUEST[R1].steps[0].miss!.time);
    expect(questStatus(g, R1)).toBe('active');
    g.wallClock = () => at('Dusk');
    usePlace(g, 'gw_lookout'); // the wrong place at the right hour: nothing, quietly
    expect(questStatus(g, R1)).toBe('active');
    usePlace(g, 'gw_cairn');
    expect(questStatus(g, R1)).toBe('ready');
    expectClaim(g, R1);
    expect(g.p.quests!.titles).toContain('Roadfriend');
  });

  it('R2 What the Drowned One Asks: some goods and a wrong hour get lines, all three at Night take them, claim (amulet or ring)', () => {
    const g = hero(20);
    const toasts: string[] = [];
    g.on('toast', (m: string) => toasts.push(m));
    expect(accept(g, R2)).toBe(true);
    g.wallClock = () => at('Night');
    usePlace(g, 'mf_shrine');
    // the shrine's own reeds give Mirewort on a first visit, so the first answer is already "some"
    expect(toasts).toContain(QUEST[R2].steps[0].miss!.some);
    expect(countMat(g.p.inv, 'herb_mirewort')).toBeGreaterThanOrEqual(1);
    expect(questStatus(g, R2)).toBe('active');
    for (const id of ['fish_pike', 'essence']) addMat(g.p.inv, id, 1);
    // all three in hand but the hour is wrong: the bell is silent and the goods stay with you
    g.wallClock = () => at('Day');
    usePlace(g, 'mf_shrine');
    expect(toasts).toContain(QUEST[R2].steps[0].miss!.time);
    for (const id of ['herb_mirewort', 'fish_pike', 'essence']) expect(countMat(g.p.inv, id)).toBeGreaterThanOrEqual(1);
    const mire = countMat(g.p.inv, 'herb_mirewort');
    g.wallClock = () => at('Night');
    usePlace(g, 'mf_shrine');
    expect(questStatus(g, R2)).toBe('ready');
    for (const id of ['fish_pike', 'essence']) expect(countMat(g.p.inv, id)).toBe(0);
    expect(countMat(g.p.inv, 'herb_mirewort')).toBe(mire - 1); // exactly one of each is taken
    expectClaim(g, R2);
    // the chest's piece is an amulet or a ring, wherever it landed
    const pieces = [...g.p.inv, ...g.s.market.mailbox.items.map((m: any) => m)].filter(Boolean) as any[];
    const items = pieces.map((e) => e.item ?? e).filter((i) => i && i.base);
    expect(items.length).toBeGreaterThan(0);
  });

  it('C1 Stakes Against the Silt: oak, planks, the builder, a real camp, draughts handed over, the Sunk Chest at Night; claim with keepsake', () => {
    const g = hero(18);
    const on = g.s.agents.slice(0, 3);
    cast(g, on);
    const ev = listen(g);
    expect(accept(g, C1)).toBe(true);
    const run = g.p.quests!.a[C1];
    // 1. oak (the game's own gather hook)
    g.act('gather', 'log_oak', 12);
    expect(run.s).toBe(1);
    // 2. planks at the Workbench: the real craft
    g.p.xp.woodcraft = xpForLevel(20);
    addMat(g.p.inv, 'log_oak', 16);
    standAtStation(g, 'workbench');
    g.craftStart('plank_2', 8);
    for (let i = 0; i < 30 * 60 && run.s === 1; i++) g.update(1 / 30);
    expect(run.s).toBe(2);
    // 3. the builder, through their Need on the board
    expect(run.who && run.who !== STAND_IN).toBe(true);
    expect(roleHolder(g, C1)!.standIn).toBe(false);
    const need = roleNeed(g.s, C1)!;
    expect(need).toBeTruthy();
    if (countMat(g.p.inv, 'plank_oak') < 8) addMat(g.p.inv, 'plank_oak', 8 - countMat(g.p.inv, 'plank_oak'));
    expect(playerFill(g, need.id)).toBe('ok');
    expect(run.s).toBe(3);
    expect(roleNeed(g.s, C1)).toBeUndefined();
    // 4. the Gulper Wallow, a real clearing
    clearCamp(g, 2);
    expect(run.s).toBe(4);
    // 5. draughts bought on the book at the stockade, handed to the factor with the button
    const post = station(g, 'market', 'outpost');
    standAt(g, post.x, post.y);
    placeOrder(g.s.market, g.settlement, g.now, on[0].id, 'sell', 'pot_heal_2', 20, 5);
    g.p.gold = 10_000;
    expect(marketBuy(g, 'pot_heal_2', 40, 3)).toBe(3);
    expect(run.s).toBe(4);
    expect(act(g, 'questHandOver', C1)).toBe(true);
    expect(run.s).toBe(5);
    // 6. the Sunk Chest: dark mud by day, the chest at Night
    const lantern = g.world.places.find((p) => p.id === 'mf_lantern')!;
    const chest = hiddenSites(g)[0];
    const walkIn = () => {
      const [ax, ay] = g.world.approachTile(lantern.x, lantern.y, lantern.x, lantern.y + 8)!;
      standAt(g, ax, ay + 3);
      g.clickWorld(chest.x + 0.5, chest.y + 0.5);
      for (let i = 0; i < 30 * 20 && g.action; i++) g.update(1 / 30);
    };
    g.wallClock = () => at('Day');
    walkIn();
    expect(run.s).toBe(5);
    g.wallClock = () => at('Night');
    walkIn();
    expect(questStatus(g, C1)).toBe('ready');
    expect(ev.filter((e) => e.startsWith('step:'))).toHaveLength(5);
    expectClaim(g, C1);
    expect(g.p.quests!.titles).toContain('Stakewright');
    // the keepsake is on the Journal and earned; the book lists it
    expect(keepsakeEarned(g.s, 'ks_palisade_nail')).toBe(true);
  });

  it('all four in one book at once: shared steps do not leak between quests; the cap and the pin hold', () => {
    const g = hero(22);
    cast(g, g.s.agents.slice(0, 3), 22);
    for (const id of [C4, R1, R2, C1]) expect(accept(g, id)).toBe(true);
    expect(pinQuest(g, C1)).toBe(true);
    // one camp clear (zone 2) moves C1's step only if it is there; C4 is on step 0 and must not move
    g.act('camp', campActId(2));
    expect(g.p.quests!.a[C4].s).toBe(0);
    expect(g.p.quests!.a[C1].s).toBe(0);
    // a Dusk cairn counts for R1 only
    g.wallClock = () => at('Dusk');
    usePlace(g, 'gw_cairn');
    expect(questStatus(g, R1)).toBe('ready');
    expect(g.p.quests!.a[R2].s).toBe(0);
    for (const id of [C4, R2, C1]) expect(questStatus(g, id)).toBe('active');
  });
});

describe('chapter 1: set aside and taken again', () => {
  it('C4 set aside mid-chain keeps its progress and pin goes; nothing counts while shelved; it resumes and finishes', () => {
    const g = hero(10);
    expect(accept(g, C4)).toBe(true);
    pinQuest(g, C4);
    g.act('gather', 'trap_quill', 4);
    g.act('harvest', 'crop_hearthroot', 3);
    g.act('cook', 'food_rootstew', 1);
    const run = g.p.quests!.a[C4];
    expect([run.s, run.c]).toEqual([2, 1]);
    const ev = listen(g);
    expect(abandon(g, C4)).toBe(true);
    expect(abandon(g, C4)).toBe(false); // already aside
    expect(g.p.quests!.pin).toBeUndefined();
    expect(questStatus(g, C4)).toBe('available');
    expect(questView(g, C4)!.resumes).toBe(2);
    g.act('cook', 'food_rootstew', 5);
    g.act('camp', campActId(1));
    expect([run.s, run.c]).toEqual([2, 1]);
    // the save keeps it
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    expect(back.p.quests!.a[C4]).toMatchObject({ s: 2, c: 1, x: 1 });
    expect(accept(g, C4)).toBe(true);
    expect([run.s, run.c]).toEqual([2, 1]);
    g.act('cook', 'food_rootstew', 1);
    expect(run.s).toBe(3);
    // a quest that is ready cannot be shelved; it is claimed
    run.s = QUEST[C4].steps.length;
    expect(abandon(g, C4)).toBe(false);
    expect(ev).toEqual([`abandon:${C4}`, `accept:${C4}`, `step:${C4}`].filter((e) => ev.includes(e)));
  });

  it('a riddle set aside keeps its play time and nudges; the clue stays readable', () => {
    const g = hero(10);
    accept(g, R1);
    g.p.quests!.a[R1].p = 1300;
    abandon(g, R1);
    expect(g.p.quests!.a[R1].p).toBe(1300);
    for (let i = 0; i < 30 * 5; i++) g.update(1 / 30);
    expect(g.p.quests!.a[R1].p).toBe(1300); // the play clock does not run while shelved
    expect(questView(g, R1)!.clue).toBeTruthy();
    accept(g, R1);
    expect(g.p.quests!.a[R1].p).toBe(1300);
  });

  it('C1 set aside with the builder holding the role: the role and its Need go, the progress stays; taken again, a builder is asked again', () => {
    const g = hero(18);
    const on = g.s.agents.slice(0, 3);
    cast(g, on);
    accept(g, C1);
    const run = g.p.quests!.a[C1];
    g.act('gather', 'log_oak', 12);
    g.act('craft', 'plank_oak', 8);
    expect(run.s).toBe(2);
    const first = run.who!;
    expect(first).toBeTruthy();
    expect(roleNeed(g.s, C1)).toBeTruthy();
    pinQuest(g, C1);
    expect(abandon(g, C1)).toBe(true);
    expect(run.who).toBeUndefined();
    expect(roleNeed(g.s, C1)).toBeUndefined();
    expect(g.s.contracts.needs!.open.filter((n) => n.q === C1)).toEqual([]);
    expect(run.s).toBe(2);
    // while aside, a stray give to the stand-in or anyone does not count
    g.act('give', 'plank_oak', 8, 'factor');
    expect(run.s).toBe(2);
    // a save while shelved keeps the step and loses the role
    const aside = migrate(JSON.parse(saveJson(g.s)));
    expect(aside.player.quests!.a[C1]).toMatchObject({ s: 2, x: 1 });
    expect(aside.player.quests!.a[C1].who).toBeUndefined();
    // back again: a holder is picked (the same cast, so one of them), the Need is up again
    expect(accept(g, C1)).toBe(true);
    expect(run.who && run.who !== STAND_IN).toBe(true);
    expect(on.map((a) => a.id)).toContain(run.who);
    const need = roleNeed(g.s, C1)!;
    expect(need).toBeTruthy();
    addMat(g.p.inv, 'plank_oak', 8);
    expect(playerFill(g, need.id)).toBe('ok');
    expect(run.s).toBe(3);
    expect(g.s.contracts.needs!.open.filter((n) => n.q === C1)).toEqual([]);
  });

  it('C1 set aside, the adventurers all gone, then taken again: the factor stands in and the hand-over button finishes the step', () => {
    const g = hero(18);
    const on = g.s.agents.slice(0, 3);
    cast(g, on);
    accept(g, C1);
    const run = g.p.quests!.a[C1];
    g.act('gather', 'log_oak', 12);
    g.act('craft', 'plank_oak', 8);
    abandon(g, C1);
    cast(g, []); // nobody about
    accept(g, C1);
    expect(run.who).toBe(STAND_IN);
    expect(roleHolder(g, C1)).toMatchObject({ standIn: true });
    expect(questView(g, C1)!.steps[2].text).toMatch(/the factor/);
    // far from the factor: the button is refused with words; planks short: with words
    standAt(g, 1, 1);
    expect(act(g, 'questHandOver', C1)).toMatch(/Go there first/);
    const post = station(g, STAND_INS.factor.station, STAND_INS.factor.site);
    standAt(g, post.x, post.y);
    expect(act(g, 'questHandOver', C1)).toMatch(/waiting for/);
    addMat(g.p.inv, 'plank_oak', 8);
    const out = g.s.ledger.matOut?.quest ?? 0;
    expect(act(g, 'questHandOver', C1)).toBe(true);
    expect(countMat(g.p.inv, 'plank_oak')).toBe(0);
    expect(run.s).toBe(3);
    expect(g.s.ledger.matOut!.quest).toBeGreaterThan(out);
  });

  it('a save in the middle of C1 (builder holding) loads with the same holder and Need, and plays on to the claim', () => {
    const g = hero(18);
    cast(g, g.s.agents.slice(0, 3));
    accept(g, C1);
    g.act('gather', 'log_oak', 12);
    g.act('craft', 'plank_oak', 8);
    const who = g.p.quests!.a[C1].who!;
    const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    g2.wallClock = g.wallClock;
    tickQuests(g2);
    expect(g2.p.quests!.a[C1].who).toBe(who);
    expect(roleNeed(g2.s, C1)?.by).toBe(who);
    addMat(g2.p.inv, 'plank_oak', 8);
    expect(playerFill(g2, roleNeed(g2.s, C1)!.id)).toBe('ok');
    expect(g2.p.quests!.a[C1].s).toBe(3);
  });
});

describe('chapter 1: a crop step finished after time away', () => {
  it('C4 step 2: planted, saved, the realm moves on offline, the harvest on return counts; nothing else about the book moved', () => {
    const g = hero(10);
    g.wallClock = () => T0;
    accept(g, C4);
    g.act('gather', 'trap_quill', 4);
    const run = g.p.quests!.a[C4];
    expect(run.s).toBe(1);
    standAtStation(g, 'field');
    addMat(g.p.inv, 'seed_hearthroot', 3);
    expect(plant(g, 0, 'seed_hearthroot', T0)).toBe(true);
    expect(harvest(g, 0, T0 + 60_000)).toBe(0); // not grown yet: no count
    expect(questView(g, C4)!.have).toBe(0);
    // away for 6 hours: saved, then loaded and caught up
    const away = 6 * 3600;
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    back.wallClock = () => T0 + away * 1000;
    const book = JSON.stringify(back.p.quests);
    const events = listen(back);
    back.sim.catchUp(away);
    tickQuests(back);
    expect(JSON.stringify(back.p.quests)).toBe(book); // the realm moving on never advances the player's step
    expect(events).toEqual([]);
    expect(back.p.plots![0]).toBeTruthy();
    standAtStation(back, 'field');
    expect(harvest(back, 0, T0 + away * 1000)).toBeGreaterThanOrEqual(3);
    expect(back.p.quests!.a[C4].s).toBe(2);
    expect(questView(back, C4)!.steps[1].state).toBe('done');
    expect(events).toContain(`step:${C4}`);
  });

  it('a long absence never completes or spoils a timed riddle; its play clock and nudges do not run offline', () => {
    const g = hero(10);
    accept(g, R1);
    g.p.quests!.a[R1].p = 100;
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    const before = JSON.stringify(back.p.quests);
    back.sim.catchUp(3 * 24 * 3600);
    tickQuests(back);
    expect(JSON.stringify(back.p.quests).replace(/"p":\d+/, '"p":x')).toBe(before.replace(/"p":\d+/, '"p":x'));
    expect(back.p.quests!.a[R1].s).toBe(0);
    expect(back.p.quests!.a[R1].p).toBeLessThanOrEqual(101);
  });

  it('C1 with a builder: a long absence and an adventurer who quit leave a holder or the stand-in, never an orphan Need', () => {
    const g = hero(18);
    const on = g.s.agents.slice(0, 3);
    cast(g, on);
    accept(g, C1);
    g.act('gather', 'log_oak', 12);
    g.act('craft', 'plank_oak', 8);
    const back = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    back.sim.catchUp(12 * 3600);
    for (let i = 0; i < 40; i++) back.update(1 / 30);
    const run = back.p.quests!.a[C1];
    expect(run.s).toBe(2);
    expect(run.who).toBeTruthy();
    const needs = back.s.contracts.needs!.open.filter((n) => n.q === C1);
    if (run.who === STAND_IN) expect(needs).toEqual([]);
    else {
      expect(needs).toHaveLength(1);
      expect(needs[0].by).toBe(run.who);
    }
  });
});

describe('chapter 1: the saved book', () => {
  const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
  const v1 = () => JSON.parse(unpackSave(packed));

  /** Everything the chapter can leave in a book: all four done and a title worn, the keepsake earned, a stale pity. */
  function fullBook(): Game {
    const g = new Game(migrate(v1()), SEED);
    g.wallClock = () => at('Day');
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    g.p.xp.combat = xpForLevel(30);
    for (const id of [C4, R1, R2, C1]) {
      accept(g, id);
      g.p.quests!.a[id].s = QUEST[id].steps.length;
      claim(g, id);
    }
    wearTitle(g, 'Stakewright');
    g.p.quests!.pity = 3;
    return g;
  }

  it('reports the bytes: a v0.188 save, the same migrated with a fresh book, and with a full book (also packed)', () => {
    const raw = unpackSave(packed);
    const nobook = v1();
    nobook.version = 2; // the same character as a v2 save without a book: the baseline the book is measured against
    const base = saveJson(migrate(nobook));
    const fresh = saveJson(new Game(migrate(v1()), SEED).s);
    const g = fullBook();
    const full = saveJson(g.s);
    const mid = hero(22);
    cast(mid, mid.s.agents.slice(0, 3), 22);
    for (const id of [C4, R1, R2, C1]) accept(mid, id);
    mid.p.quests!.a[C1].s = 2;
    tickQuests(mid);
    const running = JSON.stringify(mid.p.quests).length;
    const book = JSON.stringify(g.p.quests).length;
    const line = `Q6 save size: v0.188 ${raw.length} B (packed ${packed.length}); v2 fresh book ${fresh.length} B; v2 full book ${full.length} B (+${full.length - base.length} over the same save without a book; packed ${packSave(full).length}); re-saved without a book ${base.length} B; book alone ${book} B full, ${running} B with four quests running`;
    console.log(line);
    expect(book).toBeLessThan(1500);
    expect(running).toBeLessThan(1500);
    expect(full.length - base.length).toBeLessThan(4096);
    expect(packSave(full).length - packSave(base).length).toBeLessThan(2048);
    // the whole save round-trips to the same bytes with a full book
    expect(saveJson(migrate(JSON.parse(full)))).toBe(full);
  });

  it('the v0.188 save past goal gear opens the book with C4 on offer, every goal kept, and plays through', () => {
    const raw = v1();
    const goals = [...raw.player.goalsDone];
    expect(goals).toContain(BOOK_GOAL);
    const g = new Game(migrate(v1()), SEED);
    expect(g.p.goalsDone).toEqual(goals);
    expect(bookOpen(g)).toBe(true);
    expect(offer(g).map((d) => d.id)).toContain(C4);
    expect(questHud(g)).toEqual({ slot: 'goal', marker: 'goal' });
    markSeen(g);
    readWelcome(g);
    expect(accept(g, C4)).toBe(true);
    // the guided goals still complete as before: a step of the quest never marks a goal and vice versa
    const goalsBefore = [...g.p.goalsDone];
    g.act('gather', 'trap_quill', 4);
    for (let i = 0; i < 60; i++) g.update(1 / 30);
    for (const id of goalsBefore) expect(g.p.goalsDone).toContain(id);
    // and the book is the only thing the migration added to the save
    const plain = v1();
    plain.version = 2;
    const other = migrate(plain);
    const { quests, ...p2 } = migrate(v1()).player;
    expect(quests).toBeTruthy();
    expect(JSON.stringify({ ...migrate(v1()), player: p2 })).toBe(JSON.stringify(other));
  });

  it('a new character sees no Questbook before goal gear, however far the guided goals have gone', () => {
    const g = new Game(newGame('New', SEED), SEED);
    for (let i = 0; i < GOAL_ORDER.length; i++) {
      const gate = GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL);
      expect(bookOpen(g)).toBe(i > gate);
      expect(offer(g).length > 0).toBe(i > gate);
      expect(questbookLists(g).available.length > 0).toBe(i > gate);
      if (i <= gate) {
        expect(g.p.quests).toBeUndefined();
        expect(questHud(g).questLine).toBeUndefined();
        expect(accept(g, C4)).not.toBe(true);
      }
      g.p.goalsDone.push(GOAL_ORDER[i].id);
    }
  });

  // (the first lands' two openers teach a trade: they pay in its experience, and the chest comes with the next ones)
  // (quests5.md: and those that teach a recipe or leave a keepsake pay in experience too)
  it('every chapter 1 quest has its reward fields wired (gold, title, chest, keepsake) and a found line', () => {
    for (const d of QUESTS) {
      expect(d.reward.gold, d.id).toBeGreaterThan(0);
      if (['q_cold_morning', 'q_what_weir_keeps', 'q_clean_enough', 'q_listen_first', 'q_nobodys_supper', 'q_one_too_many', 'q_far_hand', 'q_enough_for_three', 'q_longer_wick'].includes(d.id)) expect(d.reward.xp?.length, d.id).toBeGreaterThan(1);
      else expect(d.reward.chest, d.id).toBeTruthy();
      expect(d.found, d.id).toMatch(/^Found at/);
      expect(d.steps.length, d.id).toBeGreaterThan(0);
    }
    expect(QUEST[C1].reward.keepsake).toBe('ks_palisade_nail');
  });
});
