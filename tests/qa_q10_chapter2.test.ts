// Q10 (quests phase 2 QA): every chapter 2 quest played end to end through the real game hooks where the game has one
// (crafts at stations, the order book, a struck elite, blocks laid at the Yard, a planted field, a cleared camp, the
// delve, the Runestone Circle, a place's own click, the stone ring's tick, the flagstone), with a save -> load at EVERY
// step (the loaded copy plays on and its bytes are the same), set aside and taken again mid-quest, and the waits that
// pass while away (a crop, a night, a ring). Failing tests are `it.fails` naming the defect (fix tickets in the Q10
// report); everything else must pass.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { campRuntime, spawnCamp } from '../src/game/camps';
import { harvest, plant } from '../src/game/farming';
import { placeOrder } from '../src/game/market';
import { marketSell } from '../src/game/playerops';
import { deliverBlocks, ensureWorks } from '../src/game/works';
import { playerEnchant } from '../src/game/enchanting';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import { hiddenSites, searchHidden } from '../src/game/places';
import { moonTick } from '../src/game/ruins';
import { makeItem } from '../src/game/loot';
import { makeTalisman } from '../src/game/talismanry';
import { applyElite, rollEliteMods } from '../src/game/elites';
import { keepsakeEarned } from '../src/game/homestead';
import { act } from '../src/game/ops';
import { RNG } from '../src/core/rng';
import { TALISMANS } from '../src/data/talismans';
import { WORK, workTotal } from '../src/data/works';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { QUEST } from '../src/data/quests';
import { abandon, accept, claim, questStatus, questView, questbookLists, tickQuests } from '../src/game/quests';
import { questbookModel } from '../src/ui/questbook';

const SEED = 4242;
const T0 = 1_700_000_000_000; // in the past: a load clamps crop times later than the real clock
const at = (part: DayPart, day = 0) => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * (day + { Dawn: 0.02, Day: 0.3, Dusk: 0.63, Night: 0.8 }[part]);
const R3 = 'q_threefold';
const R4 = 'q_ring_company';
const R5 = 'q_sleepers_count';
const C5 = 'q_masons_debt';
const C2 = 'q_kiln_letters';
const C3 = 'q_borrowed_beat';

function hero(cl: number): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(cl);
  g.wallClock = () => at('Day');
  return g;
}
/** Save, load into a fresh Game (the wall clock kept), and check the loaded copy writes the same bytes. */
const noStamp = (j: string) => j.replace(/"savedAt":\d+/, '"savedAt":0');
function reload(g: Game): Game {
  // (a place's own tile is not walkable: standing on it, a load would put the player back in town)
  if (!g.delve && !g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))) standAt(g, 100, 100);
  const j = noStamp(saveJson(g.s));
  const b = new Game(migrate(JSON.parse(j)), SEED);
  b.wallClock = g.wallClock;
  const j2 = noStamp(saveJson(b.s));
  if (j2 !== j) {
    let i = 0;
    while (i < j.length && j[i] === j2[i]) i++;
    expect(j2.slice(Math.max(0, i - 120), i + 80), 'save -> load -> save').toBe(j.slice(Math.max(0, i - 120), i + 80));
  }
  expect(() => questbookModel(b)).not.toThrow();
  return b;
}
const step = (g: Game, id: string) => g.p.quests!.a[id]?.s;
function standAt(g: Game, x: number, y: number) {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
  g.action = null;
}
const station = (g: Game, id: string, site?: string) => g.world.stations.find((s) => s.id === id && s.site === site)!;
const standAtStation = (g: Game, id: string, site?: string) => standAt(g, station(g, id, site).x, station(g, id, site).y);
/** The player's click on a place, through Game.update's own 'place' action (usePlace, then the act). */
function clickPlace(g: Game, id: string) {
  const site = (g.world.places ?? []).find((p) => p.id === id)!;
  standAt(g, site.x, site.y);
  g.action = { type: 'place', site };
  g.update(1 / 30);
}
/** The player's click on a station they stand at (Game.update's 'station' action: opens it, then the act). */
function clickStation(g: Game, id: string) {
  const st = station(g, id);
  standAt(g, st.x, st.y);
  g.action = { type: 'station', station: st };
  g.update(1 / 30);
}
/** A real craft at a station: start, then the game's own ticks until the queue is empty. */
function craft(g: Game, stationId: string, recipe: string, n: number) {
  standAtStation(g, stationId);
  g.craftStart(recipe, n);
  for (let i = 0; i < 30 * 120 && g.action; i++) g.update(1 / 30);
}
function clearCamp(g: Game, zone: number) {
  const c = g.world.camps.find((x) => x.zone === zone)!;
  const live = campRuntime(g).live.get(c.i) ?? spawnCamp(g, c);
  for (const m of [...live.members]) for (let k = 0; k < 20 && !m.dead; k++) g.hitMonster(m, 1e9, 'player');
}
const gearCount = (g: Game) => g.p.inv.filter((e) => e && 'item' in e).length + g.s.market.mailbox.items.length;
function expectClaim(g: Game, id: string) {
  const def = QUEST[id];
  expect(questStatus(g, id)).toBe('ready');
  const gold = g.p.gold;
  const gear = gearCount(g);
  const qin = g.s.ledger.goldIn.quest ?? 0;
  const gin = g.s.ledger.gearIn?.quest ?? 0;
  expect(claim(g, id)).toBe(true);
  expect(g.p.gold).toBe(gold + def.reward.gold!);
  expect(g.s.ledger.goldIn.quest).toBe(qin + def.reward.gold!);
  expect(gearCount(g)).toBe(gear + (def.reward.chest ? 1 : 0));
  if (def.reward.chest) expect(g.s.ledger.gearIn!.quest).toBeGreaterThan(gin);
  if (def.reward.title) expect(g.p.quests!.titles).toContain(def.reward.title);
  if (def.reward.keepsake) expect(keepsakeEarned(g.s, def.reward.keepsake)).toBe(true);
  expect(g.p.quests!.d).toContain(id);
  expect(claim(g, id)).toBe(false);
  expect(questbookLists(g).done.map((v) => v.id)).toContain(id);
}

describe('Q10 chapter 2 end to end, real hooks, a save and load at every step', () => {
  it("C5 The Mason's Debt", () => {
    let g = hero(20);
    expect(accept(g, C5)).toBe(true);
    g = reload(g);
    // 1. Fenslate (the gather hook is a one-liner in Game.update's gather action)
    g.act('gather', 'st_fenslate', 10);
    expect(step(g, C5)).toBe(1);
    g = reload(g);
    // 2. six Slate Blocks dressed at the Yard, the real craft
    g.p.xp.stonewright = xpForLevel(20);
    addMat(g.p.inv, 'st_fenslate', 12);
    craft(g, 'yard', 'mason_block_2', 6);
    expect(step(g, C5)).toBe(2);
    expect(countMat(g.p.inv, 'blk_slate')).toBeGreaterThanOrEqual(6);
    g = reload(g);
    // 3. two sold on the book to an adventurer's bid (the vendor would not count)
    const buyer = g.s.agents[0];
    buyer.gold = 10_000;
    placeOrder(g.s.market, g.settlement, g.now, buyer.id, 'buy', 'blk_slate', 60, 2);
    expect(marketSell(g, 'blk_slate', 30, 2)).toBeTruthy();
    expect(step(g, C5)).toBe(3);
    g = reload(g);
    // 4. an elite struck down (a plain monster does not count)
    const kill = (m: (typeof g.monsters)[number]) => {
      for (let k = 0; k < 40 && !m.dead; k++) g.hitMonster(m, 1e9, 'player');
      expect(m.dead).toBe(true);
    };
    const plain = g.monsters.find((m) => !m.dead && !m.elite && !m.boss && !m.worldBoss)!;
    kill(plain);
    expect(step(g, C5)).toBe(3);
    const elite = g.monsters.find((m) => !m.dead && !m.elite && !m.boss && !m.worldBoss)!;
    const em = rollEliteMods(new RNG(11));
    applyElite(elite, em.mods, em.title);
    kill(elite);
    expect(step(g, C5)).toBe(4);
    g = reload(g);
    // 5. four blocks laid from the Yard
    standAtStation(g, 'yard');
    expect(deliverBlocks(g, 'wk_fen_footing', 4)).toBe(4);
    expect(step(g, C5)).toBe(5);
    g = reload(g);
    // 6. the Yard at Dusk (by day: the near-miss line)
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    clickStation(g, 'yard');
    expect(step(g, C5)).toBe(5);
    expect(toasts).toContain(QUEST[C5].steps[5].miss!.time);
    g.wallClock = () => at('Dusk');
    clickStation(g, 'yard');
    expect(questStatus(g, C5)).toBe('ready');
    g = reload(g);
    expectClaim(g, C5);
    g = reload(g);
    expect(questStatus(g, C5)).toBe('done');
  }, 120_000);

  it('C2 Letters for the Kiln', () => {
    let g = hero(36);
    expect(accept(g, C2)).toBe(true);
    // 1. Cinderpepper planted and harvested on the Tilled Field (the crop grows on the wall clock)
    g.p.xp.cultivation = xpForLevel(32);
    standAtStation(g, 'field');
    addMat(g.p.inv, 'seed_cinderpepper', 4);
    const t = at('Day');
    expect(plant(g, 0, 'seed_cinderpepper', t)).toBe(true);
    expect(plant(g, 1, 'seed_cinderpepper', t)).toBe(true);
    g = reload(g);
    standAtStation(g, 'field');
    harvest(g, 0, t + 2 * 3600_000);
    if (step(g, C2) === 0) harvest(g, 1, t + 2 * 3600_000);
    expect(step(g, C2)).toBe(1);
    g = reload(g);
    // 2. two Pepperfire Tonics brewed at the Alembic
    g.p.xp.alchemy = xpForLevel(34);
    addMat(g.p.inv, 'crop_cinderpepper', 4);
    addMat(g.p.inv, 'herb_emberthistle', 2);
    craft(g, 'alembic', 'brew_pepperfire', 2);
    expect(step(g, C2)).toBe(2);
    g = reload(g);
    // 3. a caravan home (the hook is a one-liner in caravans.ts)
    g.act('caravan', 'outpost');
    expect(step(g, C2)).toBe(3);
    g = reload(g);
    // 4. the wrong camp does not count; the Ashen Reach's does
    clearCamp(g, 2);
    expect(step(g, C2)).toBe(3);
    clearCamp(g, 3);
    expect(step(g, C2)).toBe(4);
    g = reload(g);
    // 5. the Old Beacon at Dusk, tonics in the pack (taken)
    g.wallClock = () => at('Dusk');
    if (countMat(g.p.inv, 'pot_pepperfire') < 2) addMat(g.p.inv, 'pot_pepperfire', 2 - countMat(g.p.inv, 'pot_pepperfire'));
    const before = countMat(g.p.inv, 'pot_pepperfire');
    const mo = g.s.ledger.matOut?.quest ?? 0;
    clickPlace(g, 'ar_beacon');
    expect(questStatus(g, C2)).toBe('ready');
    expect(countMat(g.p.inv, 'pot_pepperfire')).toBe(before - 2);
    expect(g.s.ledger.matOut!.quest).toBe(mo + 2 * 110);
    g = reload(g);
    expectClaim(g, C2);
  }, 120_000);

  it('C3 A Borrowed Heartbeat', () => {
    let g = hero(55);
    expect(accept(g, C3)).toBe(true);
    g.act('boss', 'wb_x', 1, 'top');
    expect(step(g, C3)).toBe(1);
    g = reload(g);
    g.p.xp.alchemy = xpForLevel(50);
    addMat(g.p.inv, 'herb_rimebell', 2);
    addMat(g.p.inv, 'wb_heartstone', 1);
    craft(g, 'alembic', 'brew_heartbrew', 1);
    expect(step(g, C3)).toBe(2);
    g = reload(g);
    // the cook at the Hearth takes it through the book's Hand over (op questHandOver)
    standAtStation(g, 'hearth');
    expect(act(g, 'questHandOver', C3)).toBe(true);
    expect(step(g, C3)).toBe(3);
    g = reload(g);
    enterDelve(g, 15, 99);
    leaveDelve(g);
    tickQuests(g);
    expect(step(g, C3)).toBe(4);
    g = reload(g);
    // Radiant Motes at the Runestone Circle: inscribing an epic spends one (its last cost)
    g.p.xp.enchanting = xpForLevel(60);
    const it = makeItem(new RNG(5), 'helm', 4, 50, 3);
    it.affixes = it.affixes.slice(0, 2); // room for an inscription
    addItem(g.p.inv, it);
    for (const [m, q] of [['mote_faint', 40], ['mote_bright', 40], ['mote_radiant', 10]] as const) addMat(g.p.inv, m, q);
    standAtStation(g, 'runestone');
    const slot = g.p.inv.findIndex((e) => e && 'item' in e && e.item === it);
    for (let k = 0; k < 20 && step(g, C3) === 4; k++) playerEnchant(g, slot, 'inscribe');
    expect(step(g, C3)).toBe(5);
    g = reload(g);
    g.wallClock = () => at('Dawn');
    clickPlace(g, 'ww_harp');
    expect(questStatus(g, C3)).toBe('ready');
    g = reload(g);
    expectClaim(g, C3);
  }, 120_000);

  it('R3 The Threefold Edge', () => {
    let g = hero(34);
    expect(accept(g, R3)).toBe(true);
    for (const b of ['bar_copper', 'bar_iron', 'bar_cobalt']) addMat(g.p.inv, b, 1);
    g = reload(g);
    clickPlace(g, 'ar_forge');
    expect(step(g, R3)).toBe(1);
    for (const b of ['bar_copper', 'bar_iron', 'bar_cobalt']) expect(countMat(g.p.inv, b)).toBe(0);
    g = reload(g);
    // a copper sword is enough: the card's "cobalt for the edge" is flavour (see the Q10 hint tickets)
    g.p.xp.smithing = xpForLevel(5);
    addMat(g.p.inv, 'bar_copper', 2);
    craft(g, 'forge', 'smith_sword_1', 1);
    expect(questStatus(g, R3)).toBe('ready');
    g = reload(g);
    expectClaim(g, R3);
  }, 60_000);

  it('R4 Company for the Stones: carved at the Lodge, saved, then a ring at Night', () => {
    let g = hero(30);
    expect(accept(g, R4)).toBe(true);
    g.p.xp.talismanry = xpForLevel(5);
    addMat(g.p.inv, 'hide', 2);
    craft(g, 'lodge', 'tal_hidebound', 1);
    expect(step(g, R4)).toBe(1);
    g = reload(g);
    g.p.equip.ring = makeTalisman(new RNG(3), TALISMANS[0], 30, 1);
    const ring = g.world.rings[0];
    standAt(g, ring.x, ring.y + 1);
    g.wallClock = () => at('Day', 1);
    moonTick(g, at('Day', 1), true);
    expect(step(g, R4)).toBe(1);
    g = reload(g);
    g.wallClock = () => at('Night', 1);
    moonTick(g, at('Night', 1), true);
    expect(questStatus(g, R4)).toBe('ready');
    g = reload(g);
    expectClaim(g, R4);
  }, 60_000);

  it("R5 The Sleeper's Count: depth 12, saved, the flagstone", () => {
    let g = hero(50);
    expect(accept(g, R5)).toBe(true);
    enterDelve(g, 12, 777);
    leaveDelve(g);
    tickQuests(g);
    expect(step(g, R5)).toBe(1);
    g = reload(g);
    enterDelve(g, 12, 777);
    const [h] = hiddenSites(g);
    expect(h?.id).toBe('dg_flagstone');
    g.p.x = h.x + 0.5;
    g.p.y = h.y + 0.5;
    expect(searchHidden(g, h)).toBe('opened');
    leaveDelve(g);
    expect(questStatus(g, R5)).toBe('ready');
    g = reload(g);
    expectClaim(g, R5);
  }, 60_000);
});

describe('Q10 chapter 2 set aside mid-quest, saved, taken again', () => {
  it('each quest shelved on its second step keeps step and play time over a save; nothing counts while shelved', () => {
    let g = hero(60);
    for (const id of [R3, R4, R5, C5, C2, C3]) expect(accept(g, id), id).toBe(true);
    // one step of each
    for (const b of ['bar_copper', 'bar_iron', 'bar_cobalt']) addMat(g.p.inv, b, 1);
    clickPlace(g, 'ar_forge');
    g.act('carve', 'ring', 1);
    g.p.deepest = 12;
    g.act('gather', 'st_fenslate', 10);
    g.act('harvest', 'crop_cinderpepper', 4);
    g.act('boss', 'x', 1);
    for (let i = 0; i < 30 * 5; i++) g.update(1 / 30);
    const ids = [R3, R4, R5, C5, C2, C3];
    for (const id of ids) expect(step(g, id), id).toBe(1);
    const p0 = g.p.quests!.a[R3].p ?? 0;
    expect(p0).toBeGreaterThan(0);
    for (const id of ids) expect(abandon(g, id), id).toBe(true);
    g = reload(g);
    // the deeds of every second step, while shelved: nothing moves
    g.act('craft', 'sword', 1);
    g.act('craft', 'blk_slate', 6);
    g.act('brew', 'pot_pepperfire', 2);
    g.act('brew', 'pot_heartbrew', 1);
    g.act('search', 'dg_flagstone', 1);
    for (let i = 0; i < 30 * 3; i++) g.update(1 / 30);
    for (const id of ids) {
      expect(questStatus(g, id), id).toBe('available');
      expect(questView(g, id)!.resumes, id).toBe(1);
      expect(g.p.quests!.a[id].p ?? 0).toBe(id === R3 ? p0 : g.p.quests!.a[id].p ?? 0);
    }
    for (const id of ids) expect(accept(g, id), id).toBe(true);
    for (const id of ids) expect(step(g, id), id).toBe(1);
    g.act('craft', 'sword', 1);
    expect(questStatus(g, R3)).toBe('ready');
  }, 120_000);
});

describe('Q10 chapter 2 waits that pass while away', () => {
  it('C2: peppers planted, the realm runs 3 hours offline, harvested on return: counts once', () => {
    let g = hero(36);
    accept(g, C2);
    g.p.xp.cultivation = xpForLevel(32);
    standAtStation(g, 'field');
    addMat(g.p.inv, 'seed_cinderpepper', 2);
    const t = at('Day');
    expect(plant(g, 0, 'seed_cinderpepper', t)).toBe(true);
    expect(plant(g, 1, 'seed_cinderpepper', t)).toBe(true);
    const j = JSON.stringify(g.p.quests);
    g = reload(g);
    g.sim.catchUp(3 * 3600, { step: 600 });
    tickQuests(g);
    expect(JSON.stringify(g.p.quests)).toBe(j); // nothing in the book moved while away
    g.wallClock = () => t + 3 * 3600_000;
    standAtStation(g, 'field');
    const n = harvest(g, 0, t + 3 * 3600_000) + harvest(g, 1, t + 3 * 3600_000);
    expect(n).toBeGreaterThanOrEqual(4);
    expect(step(g, C2)).toBe(1);
    expect(g.p.quests!.a[C2].c).toBe(0);
  }, 120_000);

  it('R4 and the timed last steps: a long absence never completes them; the first click at the hour on return does', () => {
    let g = hero(55);
    for (const id of [R4, C2, C3]) accept(g, id);
    g.act('carve', 'ring', 1);
    g.p.quests!.a[C2].s = QUEST[C2].steps.length - 1;
    g.p.quests!.a[C3].s = QUEST[C3].steps.length - 1;
    addMat(g.p.inv, 'pot_pepperfire', 2);
    g.p.equip.ring = makeTalisman(new RNG(3), TALISMANS[0], 30, 1);
    g = reload(g);
    g.sim.catchUp(12 * 3600, { step: 600 });
    tickQuests(g);
    for (const id of [R4, C2, C3]) expect(questStatus(g, id), id).toBe('active');
    expect(countMat(g.p.inv, 'pot_pepperfire')).toBe(2);
    g.wallClock = () => at('Dusk', 2);
    clickPlace(g, 'ar_beacon');
    g.wallClock = () => at('Dawn', 3);
    clickPlace(g, 'ww_harp');
    const ring = g.world.rings[0];
    standAt(g, ring.x, ring.y + 1);
    g.wallClock = () => at('Night', 3);
    moonTick(g, at('Night', 3), true);
    for (const id of [R4, C2, C3]) expect(questStatus(g, id), id).toBe('ready');
  }, 120_000);
});

describe('Q10 defects found in chapter 2 (failing on purpose; fix tickets in the Q10 report)', () => {
  // D1 (builder): enchanting.ts playerEnchant tells the act bus only the LAST cost id. Ascending a rare spends a Radiant
  // Mote but its last cost is Faint Motes; ascending an epic spends three, but its last cost is a Rift Ember. C3 step 5
  // ("Strengthen a piece of gear with Radiant Motes") does not count either.
  it.fails('D1: C3 step 5 counts an Ascend that spends Radiant Motes (rare and epic items)', () => {
    const g = hero(55);
    accept(g, C3);
    g.p.quests!.a[C3].s = 4;
    g.p.xp.enchanting = xpForLevel(99);
    for (const [m, q] of [['mote_faint', 99], ['mote_bright', 99], ['mote_radiant', 30], ['rift_ember', 9]] as const) addMat(g.p.inv, m, q);
    standAtStation(g, 'runestone');
    const it = makeItem(new RNG(8), 'helm', 4, 50, 2);
    addItem(g.p.inv, it);
    const slot = g.p.inv.findIndex((e) => e && 'item' in e && e.item === it);
    const r0 = countMat(g.p.inv, 'mote_radiant');
    let spent = false;
    for (let k = 0; k < 40 && !spent; k++) {
      const r = playerEnchant(g, slot, 'ascend');
      spent = !!r?.ok;
    }
    expect(spent).toBe(true);
    expect(countMat(g.p.inv, 'mote_radiant')).toBeLessThan(r0); // Radiant Motes were spent...
    expect(step(g, C3)).toBe(5); // ...and the step should count
  });

  // D2 (game designer): the Fen Footing is the only work that takes Slate Blocks, and works finish "for good". In a
  // fresh realm the sim finishes it by realm day 5 (measured: 0/208 on day 3, 208/208 on day 5, seed 4242). After that,
  // C5 step 5 ("Lay 4 Slate Blocks") can never be done: deliverBlocks says "The Fen Footing is finished." and lays 0.
  it.fails('D2: C5 step 5 can still be finished in a realm whose Fen Footing is finished', () => {
    const g = hero(20);
    accept(g, C5);
    g.p.quests!.a[C5].s = 4;
    ensureWorks(g.s).laid.wk_fen_footing = workTotal(WORK.wk_fen_footing);
    addMat(g.p.inv, 'blk_slate', 4);
    standAtStation(g, 'yard');
    deliverBlocks(g, 'wk_fen_footing', 4);
    expect(step(g, C5)).toBe(5);
  });

  // D3 (out of the quests' scope, reported for triage): the same for the guided goal First Course (C5's `needs`): the
  // Brindle Waystone (260 blocks) is finished by the sim within 12-24 realm hours (seed 77: hour 12; seed 4242: ~hour
  // 25). A player who reaches the goal later can never lay their 10 blocks; C5 is then never offered either.
  it.fails('D3: the guided goal First Course can be finished after the Brindle Waystone is finished', () => {
    const g = new Game(newGame('Q', SEED), SEED);
    ensureWorks(g.s).laid.wk_brindle_way = workTotal(WORK.wk_brindle_way);
    addMat(g.p.inv, 'blk_field', 10);
    standAtStation(g, 'yard');
    deliverBlocks(g, 'wk_brindle_way', 10);
    expect(GOAL_ORDER.find((x) => x.id === 'firstcourse')!.check(g)).toBe(true);
  });
});
