// Q11c QA (quests chapter 3, slice C: "The Door Below the Door", "A Table Laid for Strangers"). What the author's tests
// leave out: a real save, reload and absence (4 hours, 3 days) in the MIDDLE of every step, by real deeds; both quests at
// once beside those of slices A and B, answered by one click; the gold of every loop a player could try; full bags; hostile
// books; and that the cards' words are true of the world.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { HIVE_COST, POST_AWAY_QUEST } from '../src/data/homestead';
import { MAT } from '../src/data/items';
import { MONSTERS } from '../src/data/monsters';
import { QUEST } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { UNIQUE } from '../src/data/uniques';
import { SOLO_REF } from '../src/game/actor';
import { descend, leaveDelve } from '../src/game/dungeon';
import { FACTOR_GOODS, factorNext } from '../src/game/factor';
import { Game } from '../src/game/game';
import { findTarget } from '../src/game/goalmarker';
import { claimCroft, setupHive, stallSale } from '../src/game/homestead';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { mailboxOf } from '../src/game/mail';
import { placeOrder } from '../src/game/market';
import { ensureNeeds, roleNeed } from '../src/game/needs';
import { OPS, act, opAt, type OpName } from '../src/game/ops';
import { markerSpots } from '../src/game/places';
import { owedUniques } from '../src/game/questrewards';
import { STAND_IN, abandon, accept, claim, handOverTo, markerSpec, pinQuest, questHud, questStatus, questView, tickQuests } from '../src/game/quests';
import { migrate, saveJson } from '../src/game/save';
import { searchRuin, untilNextDay } from '../src/game/ruins';
import { makeUnique } from '../src/game/sets';
import { BOOK_TABS, bookHtml, questbookModel } from '../src/ui/questbook';
import { SEED, clickPlace, hear, hero, reload, setPart, standAt } from './questkit';
import { as, second } from './s33b-kit';

const DOOR = 'q_door_below';
const TABLE = 'q_laid_table';
const CAKE = 'food_honeycake';
const COMB = 'honeycomb';
const BARLEY = 'crop_moonbarley';
const HOUR = 3600;
const run = (g: Game, id: string) => g.p.quests!.a[id];
const at = (g: Game, id: string) => [run(g, id).s, run(g, id).c];

const press = ((g: Game, op: OpName, ...args: unknown[]) => {
  expect(opAt(OPS[op], g), `${op}: from here`).toBe(true);
  return (act as (g: Game, op: OpName, ...a: unknown[]) => unknown)(g, op, ...args);
}) as (g: Game, op: OpName, ...args: unknown[]) => any;
function goTo(g: Game, id: string) {
  const st = g.world.stations.find((s) => s.id === id && !s.site) ?? g.world.stations.find((s) => s.id === id)!;
  const [x, y] = g.world.approachTile(st.x, st.y, st.x, st.y + 3) ?? [st.x, st.y];
  standAt(g, x, y);
}
const home = (g: Game) => standAt(g, g.world.croft!.bx + 4, g.world.croft!.by + 4);
function clickRuin(g: Game, i: number) {
  const s = g.world.ruins[i];
  standAt(g, s.x, s.y);
  expect(g.useSite(s.x + 0.5, s.y + 0.5)).toBe(true);
  g.update(1 / 30);
}
function craft(g: Game, out: string, n: number) {
  const rcp = RECIPES.find((x) => x.outMat?.id === out && !x.patron)!;
  g.p.xp[rcp.skill] = Math.max(g.p.xp[rcp.skill], xpForLevel(rcp.level));
  goTo(g, rcp.station);
  for (const i of rcp.inputs) addMat(g.p.inv, i.id, Math.max(0, i.qty * n - countMat(g.p.inv, i.id)));
  press(g, 'craftStart', rcp.id, n);
  for (let t = 0; t < 400 && g.action?.type === 'craft'; t++) g.update(0.1);
}
/** The tab closed and opened again `s` seconds later, as src/main.ts boots it: load, then the catch-up past 90 s. */
function away(g: Game, s: number): Game {
  const then = g.wallClock();
  const b = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
  b.r = new RNG(11);
  b.wallClock = () => then + s * 1000;
  b.invuln = 1e9;
  if (s > 90) b.sim.catchUp(s);
  return b;
}
/** Told in the chat so far (the UI prints Game.chat when it is made, after the boot's catch-up). */
const told = (g: Game) => g.chat.filter((m) => !m.from).map((m) => m.text);
function nobody(g: Game) {
  for (const a of g.s.agents) (a.online = false), (a.toggleAt = a.quitAt = 1e12);
  g.s.nextAgentAt = Infinity;
}
function fillBags(g: Game) {
  const r = new RNG(5);
  for (let i = 0; i < 400; i++) if (!addItem(g.p.inv, makeItem(r, 'sword', 1, 5, 0))) break;
  expect(g.p.inv.every((e) => !!e)).toBe(true);
}
function farmer(cl = 45): Game {
  const g = hero(cl);
  g.r = new RNG(7);
  g.invuln = 1e9;
  home(g);
  g.p.gold = 50_000;
  g.p.xp.cultivation = xpForLevel(30);
  claimCroft(g);
  for (const m of HIVE_COST.mats) addMat(g.p.inv, m.id, m.qty);
  expect(setupHive(g)).toBe(true);
  return g;
}
/** Every boundary a plain reload; every one 4 hours; 3 days over the two that a long absence can upset (it costs 7 s each). */
const PLANS: [name: string, gap: (at: string) => number][] = [
  ['reloaded', () => 0],
  ['4 h away', () => 4 * HOUR],
  ['3 days away over the bid and the stair, the stall and the guest', (k) => (['bid', 'stair', 'stall', 'guest'].includes(k) ? 3 * 86400 : 0)],
];

describe('closed and opened again in the middle of every step', () => {
  for (const [name, gap] of PLANS)
    it(`The Door Below the Door, ${name}: every count is kept, nothing counts twice, it pays once`, () => {
      let g = hero(45);
      g.invuln = 1e9;
      g.p.gold = 5000;
      expect(press(g, 'questAccept', DOOR)).toBe(true);
      clickRuin(g, 0);
      expect(at(g, DOOR)).toEqual([0, 1]);
      g = away(g, gap('ruin'));
      expect(at(g, DOOR)).toEqual([0, 1]);
      if (!gap('ruin')) (clickRuin(g, 0), expect(at(g, DOOR)).toEqual([0, 1])); // the same ruin, the same day
      for (let i = 1; i < g.world.ruins.length && run(g, DOOR).s === 0; i++) clickRuin(g, i);
      // (adventurers may have been to every one of them today: the next realm day has fresh ones)
      if (run(g, DOOR).s === 0) (g.s.time += untilNextDay(g.now) + 1), clickRuin(g, 1);
      expect(at(g, DOOR)).toEqual([1, 0]);

      goTo(g, 'scorch_factor');
      addMat(g.p.inv, FACTOR_GOODS[0], 6);
      expect(press(g, 'factorSell', FACTOR_GOODS[0], 2)).toBe(2);
      g = away(g, gap('factor'));
      expect(at(g, DOOR)).toEqual([1, 2]);
      goTo(g, 'scorch_factor');
      expect(press(g, 'factorSell', FACTOR_GOODS[0], 4)).toBe(4);
      expect(at(g, DOOR)).toEqual([2, 0]);

      // a bid left on the Trading Post fills while the tab is closed (or after it): the sigil waits in the mailbox or bags
      goTo(g, 'market');
      placeOrder(g.s.market, g.settlement, g.now, SOLO_REF, 'buy', 'sigil_gloam', 400, 1);
      g = away(g, gap('bid'));
      if (run(g, DOOR).s === 2) placeOrder(g.s.market, g.settlement, g.now, g.s.agents[0].id, 'sell', 'sigil_gloam', 1, 1);
      expect(at(g, DOOR)).toEqual([3, 0]);
      goTo(g, 'market');
      if (!countMat(g.p.inv, 'sigil_gloam')) press(g, 'claimMailbox');
      expect(countMat(g.p.inv, 'sigil_gloam')).toBe(1);

      const floor = () => {
        const m = g.monsters.find((x) => x.id === g.delve!.wardenId)!;
        for (let i = 0; i < 30 && !m.dead; i++) g.hitMonster(m, 1e9, SOLO_REF);
        expect(descend(g)).toBe(true);
      };
      press(g, 'beginDelve', 1, 'sigil_gloam');
      floor();
      expect(at(g, DOOR)).toEqual([3, 2]);
      // the tab closed on the stair: up by daylight again, the two floors kept
      g = away(g, gap('stair'));
      expect([g.delve, ...at(g, DOOR)]).toEqual([null, 3, 2]);
      addMat(g.p.inv, 'sigil_gloam', 1);
      press(g, 'beginDelve', 1, 'sigil_gloam');
      expect(at(g, DOOR)).toEqual([4, 0]);
      leaveDelve(g);
      g = away(g, gap('forge'));
      expect(at(g, DOOR)).toEqual([4, 0]);

      setPart(g, 'Night');
      addMat(g.p.inv, 'cinder', 4 - countMat(g.p.inv, 'cinder'));
      clickPlace(g, 'ar_forge');
      expect([questStatus(g, DOOR), countMat(g.p.inv, 'cinder')]).toEqual(['ready', 0]);
      g = away(g, gap('claim'));
      const gold = g.p.gold;
      expect([claim(g, DOOR), claim(g, DOOR)]).toEqual([true, false]);
      expect(g.p.gold - gold).toBe(QUEST[DOOR].reward.gold);
      g = away(g, 0);
      expect([questStatus(g, DOOR), claim(g, DOOR), abandon(g, DOOR), accept(g, DOOR)]).toEqual(['done', false, false, 'That quest is not on offer.']);
    }, 120_000);

  for (const [name, gap] of PLANS)
    it(`A Table Laid for Strangers, ${name}: every count is kept, the stall counts once, the guest or the cook is fed once`, () => {
      let g = farmer(30);
      expect(press(g, 'questAccept', TABLE)).toBe(true);
      const beds = () => (g.s.homestead!.garden = g.s.homestead!.garden?.length ? g.s.homestead!.garden : []);
      home(g);
      addMat(g.p.inv, 'seed_moonbarley', 12);
      expect(press(g, 'homeSowAll', 'seed_moonbarley')).toBeGreaterThan(1);
      beds();
      const t0 = g.wallClock() + 86_400_000;
      g.wallClock = () => t0;
      const got = press(g, 'homeHarvest', 0) as number;
      expect(got).toBeGreaterThan(0);
      expect(at(g, TABLE)).toEqual(got >= 6 ? [1, 0] : [0, got]);
      g = away(g, gap('field'));
      expect(at(g, TABLE)).toEqual(got >= 6 ? [1, 0] : [0, got]);
      home(g);
      press(g, 'homeHarvestAll');
      expect(at(g, TABLE)).toEqual([1, 0]);

      g.s.homestead!.hive!.combs = 5;
      g.s.homestead!.hive!.at = g.wallClock();
      expect(press(g, 'homeHoney')).toBe(5);
      g = away(g, gap('hive'));
      expect(at(g, TABLE)).toEqual([1, 5]);
      home(g);
      g.s.homestead!.hive!.combs = 5;
      press(g, 'homeHoney');
      expect(at(g, TABLE)).toEqual([2, 0]);

      craft(g, CAKE, 2);
      g = away(g, gap('hearth'));
      expect(at(g, TABLE)).toEqual([2, 2]);
      craft(g, CAKE, 2);
      expect(at(g, TABLE)).toEqual([3, 0]);

      // the stall stocked, one sold, the tab closed
      home(g);
      addMat(g.p.inv, COMB, 40);
      press(g, 'homeStock', COMB);
      press(g, 'homePrice', 10);
      const st = g.s.homestead!.stall!;
      const a = g.s.agents[0];
      Object.assign(a, { gold: 10, hp: Math.max(1, a.hp) });
      a.beliefs[COMB] = 40;
      expect(stallSale(g, a, new RNG(1), true)).toBe(1);
      expect(at(g, TABLE)).toEqual([3, 1]);
      const [left, gold, sold] = [st.n, g.p.gold, g.s.homestead!.sold!.n];
      for (const x of g.s.agents) (x.gold = Math.max(x.gold, 50)), (x.beliefs[COMB] = 40);
      g = away(g, gap('stall'));
      const n = g.s.homestead!.sold!.n - sold;
      expect(left - (g.s.homestead!.stall?.n ?? 0)).toBe(n); // (no swap: nobody has seed for combs they already want in coin)
      expect(g.p.gold - gold).toBeGreaterThanOrEqual(n * 10);
      expect(at(g, TABLE)).toEqual(n + 1 >= 4 ? [4, 0] : [3, n + 1]);
      const done = `${QUEST[TABLE].title}: ${QUEST[TABLE].steps[3].text.replace(/\.$/, '')} — done.`;
      // the chat the UI prints at boot has the step; the first ticks tell what was sold, and only what is still true
      expect(told(g).filter((l) => l === done)).toHaveLength(n + 1 >= 4 ? 1 : 0);
      nobody(g);
      for (let i = 0; i < 30; i++) g.update(1 / 30);
      expect(told(g).filter((l) => l.startsWith('While you were away, passers-by bought'))).toHaveLength(n ? 1 : 0);
      expect(told(g).filter((l) => l.startsWith(POST_AWAY_QUEST.split('"')[0]))).toHaveLength(n && n + 1 < 4 ? 1 : 0);
      // opened again at once: told once, counted once
      const c = at(g, TABLE);
      g = away(g, 0);
      for (let i = 0; i < 30; i++) g.update(1 / 30);
      expect([at(g, TABLE), told(g).filter((l) => l.startsWith('While you were away'))]).toEqual([c, []]);
      while (run(g, TABLE).s === 3) g.act('sell', COMB, 1, 'stall');

      nobody(g);
      const poster = g.s.agents[1];
      poster.gold = 5000;
      ensureNeeds(g.s).open.push({ id: 700_000, kind: 'inputs', by: poster.id, name: poster.name, hub: 'town', mat: 'log_oak', qty: 3, why: 'test', pay0: 30, postedAt: g.now, expiresAt: g.now + 999 });
      goTo(g, 'contracts');
      addMat(g.p.inv, 'log_oak', 3);
      expect(press(g, 'playerFill', 700_000)).toBe('ok');
      expect(at(g, TABLE)).toEqual([5, 0]);

      // the last step across the absence: whoever holds it now is the one the card names, and is fed
      g = away(g, gap('guest'));
      for (let i = 0; i < 90; i++) g.update(1 / 30);
      addMat(g.p.inv, CAKE, Math.max(0, 6 - countMat(g.p.inv, CAKE)));
      const cakes = countMat(g.p.inv, CAKE);
      const who = run(g, TABLE).who!;
      const need = roleNeed(g.s, TABLE);
      if (who === STAND_IN) {
        expect(need).toBeUndefined();
        goTo(g, 'hearth');
        expect(press(g, 'questHandOver', TABLE)).toBe(true);
        expect(handOverTo(g, TABLE)).not.toBe(true);
      } else {
        expect(need!.by).toBe(who);
        expect(questView(g, TABLE)!.steps[5].text).toContain(g.sim.byId(who)!.name);
        goTo(g, 'contracts');
        expect(press(g, 'playerFill', need!.id)).toBe('ok');
        expect(press(g, 'playerFill', need!.id)).toBe('gone');
      }
      expect([questStatus(g, TABLE), cakes - countMat(g.p.inv, CAKE)]).toEqual(['ready', 3]);
      g = away(g, gap('claim'));
      expect([claim(g, TABLE), claim(g, TABLE)]).toEqual([true, false]);
      expect(g.p.quests!.titles).toEqual(['Good Neighbour']);
    }, 120_000);
});

describe('set aside and taken again', () => {
  it('in the middle of every step of both, ten times: the count, the clock and the purse stand still, and one Need is up at most', () => {
    for (const id of [DOOR, TABLE]) {
      const g = farmer();
      nobody(g);
      const a = g.s.agents[0];
      Object.assign(a, { online: true, gold: 1e5 });
      a.xp.combat = xpForLevel(30);
      a.hp = g.sim.stats(a).maxHp;
      expect(accept(g, id)).toBe(true);
      for (let s = 0; s < QUEST[id].steps.length; s++) {
        Object.assign(run(g, id), { s, c: id === TABLE && s === 5 ? 0 : 1 });
        tickQuests(g);
        const was = [...at(g, id), run(g, id).p, g.p.gold, a.gold];
        for (let k = 0; k < 10; k++) {
          expect(abandon(g, id)).toBe(true);
          expect(abandon(g, id)).toBe(false);
          expect(roleNeed(g.s, id)).toBeUndefined();
          tickQuests(g);
          expect(accept(g, id)).toBe(true);
        }
        expect([...at(g, id), run(g, id).p, g.p.gold, a.gold], `${id} ${s}`).toEqual(was);
        expect(ensureNeeds(g.s).open.filter((n) => n.q === id)).toHaveLength(id === TABLE && s === 5 ? 1 : 0);
      }
      // every step done: it can no longer be set aside, so never paid for and taken back
      run(g, id).s = QUEST[id].steps.length;
      expect([abandon(g, id), questStatus(g, id)]).toEqual([false, 'ready']);
    }
  });
});

describe('both at once, beside slices A and B', () => {
  const LOOP = 'q_looping_hand';
  const EDGE = 'q_threefold';
  it('one click at a ruin serves the Door and the Looping Hand; one at the forge, the Door and the Threefold Edge; each takes its own goods', () => {
    const g = hero(45);
    for (const id of [DOOR, TABLE, LOOP, EDGE, 'q_smoke_first', 'q_twice_lost']) expect(accept(g, id), id).toBe(true);
    addMat(g.p.inv, 'ruin_relic', 1);
    setPart(g, 'Dusk');
    clickRuin(g, 0);
    expect([questStatus(g, LOOP), ...at(g, DOOR)]).toEqual(['ready', 0, 1]);

    run(g, DOOR).s = 4;
    run(g, DOOR).c = 0;
    clickPlace(g, 'ar_forge'); // the embers of the day
    setPart(g, 'Night');
    addMat(g.p.inv, 'cinder', 9);
    for (const m of ['bar_copper', 'bar_iron', 'bar_cobalt']) addMat(g.p.inv, m, 2);
    const heard = hear(g);
    clickPlace(g, 'ar_forge');
    expect([questStatus(g, DOOR), run(g, EDGE).s, countMat(g.p.inv, 'cinder')]).toEqual(['ready', 1, 5]);
    expect(['bar_copper', 'bar_iron', 'bar_cobalt'].map((m) => countMat(g.p.inv, m))).toEqual([1, 1, 1]);
    expect(heard.filter((l) => l.startsWith('The coals') || l.startsWith('Nothing'))).toEqual([]);
    // clicked again, neither takes anything more
    clickPlace(g, 'ar_forge');
    expect([countMat(g.p.inv, 'cinder'), countMat(g.p.inv, 'bar_iron')]).toEqual([5, 1]);
    expect([at(g, TABLE), at(g, 'q_smoke_first'), at(g, 'q_twice_lost')]).toEqual([[0, 0], [0, 0], [0, 0]]);
  });
  it('two guests wanted at once (the palisade\'s builder and the table\'s): two adventurers, two Needs; the builder\'s planks are also the neighbour\'s Need of step 5', () => {
    const g = hero(30);
    nobody(g);
    for (const a of g.s.agents.slice(0, 4)) {
      Object.assign(a, { online: true, gold: 1e5 });
      a.xp.combat = xpForLevel(24);
      a.hp = g.sim.stats(a).maxHp;
    }
    const PAL = 'q_palisade';
    for (const id of [PAL, TABLE]) expect(accept(g, id)).toBe(true);
    run(g, PAL).s = QUEST[PAL].steps.findIndex((s) => s.role);
    run(g, TABLE).s = 4;
    tickQuests(g);
    const planks = roleNeed(g.s, PAL)!;
    addMat(g.p.inv, planks.mat!, planks.qty!);
    goTo(g, 'contracts');
    expect(press(g, 'playerFill', planks.id)).toBe('ok');
    expect(at(g, TABLE)).toEqual([5, 0]);
    tickQuests(g);
    expect(roleNeed(g.s, TABLE)!.by).not.toBe(run(g, PAL)?.who);
    expect(ensureNeeds(g.s).open.filter((n) => n.q)).toHaveLength(1);
  });
});

describe('nothing is made twice', () => {
  it('with full bags both claims pay all they promise: the piece in the mailbox, the gold once, the keepsake and the title', () => {
    for (const id of [DOOR, TABLE]) {
      const g = hero(45);
      accept(g, id);
      run(g, id).s = QUEST[id].steps.length;
      fillBags(g);
      const gold = g.p.gold;
      expect([claim(g, id), claim(g, id)]).toEqual([true, false]);
      expect(g.p.gold - gold).toBe(QUEST[id].reward.gold);
      expect(mailboxOf(g).items).toHaveLength(1);
      const b = reload(g);
      expect([b.p.gold, mailboxOf(b).items.length, claim(b, id), b.p.quests!.titles]).toEqual([g.p.gold, 1, false, [QUEST[id].reward.title]]);
    }
  });
  it('the guest pays once from their own purse: realm gold is what it was, the cakes are gone', () => {
    const g = hero(26);
    nobody(g);
    const a = g.s.agents[0];
    Object.assign(a, { online: true, gold: 5000 });
    a.xp.combat = xpForLevel(26);
    a.hp = g.sim.stats(a).maxHp;
    accept(g, TABLE);
    run(g, TABLE).s = 5;
    tickQuests(g);
    addMat(g.p.inv, CAKE, 9);
    goTo(g, 'contracts');
    const all = () => g.p.gold + a.gold;
    const [sum, mine] = [all(), g.p.gold];
    const id = roleNeed(g.s, TABLE)!.id;
    expect([press(g, 'playerFill', id), press(g, 'playerFill', id)]).toEqual(['ok', 'gone']);
    expect(all()).toBe(sum);
    expect(g.p.gold).toBeGreaterThan(mine);
    expect([countMat(g.p.inv, CAKE), a.bag[CAKE] ?? 0]).toEqual([6, 0]);
    for (let i = 0; i < 5; i++) tickQuests(g);
    expect([roleNeed(g.s, TABLE), handOverTo(g, TABLE)]).toEqual([undefined, 'Nobody here is waiting for that.']);
  });
  it('loops for the counts: goods sold to the factor and bought back lose gold; the stall laid out and cleared counts nothing; one\'s own sigil cannot be bought from oneself', () => {
    const g = farmer();
    for (const id of [DOOR, TABLE]) accept(g, id);
    Object.assign(run(g, DOOR), { s: 1 });
    Object.assign(run(g, TABLE), { s: 3 });
    addMat(g.p.inv, COMB, 20);
    home(g);
    for (let i = 0; i < 5; i++) (expect(press(g, 'homeStock', COMB)).toBe(20), expect(press(g, 'homeUnstall')).toBe(20));
    expect([at(g, TABLE), countMat(g.p.inv, COMB)]).toEqual([[3, 0], 20]);

    goTo(g, 'scorch_factor');
    const good = FACTOR_GOODS[0];
    addMat(g.p.inv, good, 5);
    const gold = g.p.gold;
    for (let i = 0; i < 6; i++) {
      expect(press(g, 'factorSell', good, 1)).toBe(1);
      expect(press(g, 'factorBuy', good, 1)).toBe(1);
    }
    expect([at(g, DOOR), countMat(g.p.inv, good)]).toEqual([[2, 0], 5]);
    expect(g.p.gold).toBeLessThan(gold);

    g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== 'sigil_gloam');
    placeOrder(g.s.market, g.settlement, g.now, SOLO_REF, 'sell', 'sigil_gloam', 50, 1);
    placeOrder(g.s.market, g.settlement, g.now, SOLO_REF, 'buy', 'sigil_gloam', 60, 1);
    expect(at(g, DOOR)).toEqual([2, 0]);
  });
  it('a unique put up and taken down around the claim changes nothing of the chest; held anywhere, it is never paid again', () => {
    const chest = (stage: (g: Game) => void) => {
      const g = hero(45);
      g.p.quests = { v: 1, a: { [DOOR]: { s: 5, c: 0, t: 77 } }, d: ['q_palisade'], j: [], titles: [], seen: [], rc: {}, pity: 99, w: 1 };
      g.p.gold = 1000;
      stage(g);
      return g;
    };
    const coats = (g: Game) =>
      [...g.p.inv, ...g.p.stash].filter((e) => e?.kind === 'item' && e.item.uniqueId === 'u_bramblecoat').length +
      mailboxOf(g).items.filter((i) => i.uniqueId === 'u_bramblecoat').length +
      g.s.market.listings.filter((l) => l.seller === SOLO_REF && l.item.uniqueId === 'u_bramblecoat').length;
    for (let t = 0; t < 40; t++) {
      const g = chest((x) => {
        x.p.quests!.a[DOOR].t = t;
        x.p.inv[0] = { kind: 'item', item: makeUnique(new RNG(3), UNIQUE.u_bramblecoat, 50) };
        goTo(x, 'market');
        const l = press(x, 'listGear', 0, 500)!;
        if (t % 2) press(x, 'delistMine', l.id);
      });
      expect(claim(g, DOOR)).toBe(true);
      expect([coats(g), owedUniques(g), g.p.quests!.pity]).toEqual([1, [], 99]);
    }
  });
});

describe('a damaged book', () => {
  it('runs past their steps, junk counts and holders nobody knows: it loads, draws every tab, and each pays at most once', () => {
    const junk: any[] = [
      { s: 99, c: 0, t: 0 }, { s: 5, c: 1e9, t: 0, who: 'nobody' }, { s: 5, c: 0, t: 0, who: STAND_IN, p: 1e12 }, { s: -3, c: -4, t: -5, p: -1 },
      { s: 'x', c: null, t: 'y', who: 7 }, { s: 3.7, c: 0.5, t: 1, x: 1 }, { s: null }, 5, [],
    ];
    for (const j of junk) {
      const g = hero(45);
      g.p.quests = { v: 1, a: { [DOOR]: j, [TABLE]: j }, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 } as any;
      const b = reload(g);
      for (let i = 0; i < 40; i++) b.update(1 / 30);
      for (const [tab] of BOOK_TABS) expect(bookHtml(questbookModel(b), tab, () => null)).not.toMatch(/undefined|NaN|\{guest\}/);
      for (const id of [DOOR, TABLE]) {
        const first = claim(b, id);
        expect([claim(b, id), b.p.quests!.d.filter((x) => x === id).length], JSON.stringify(j)).toEqual([false, first ? 1 : 0]);
      }
    }
  });
});

describe('the cards tell the truth', () => {
  it('the ruins, the forge, the beasts, the factor and the seed are where the Door\'s and the Table\'s words put them', () => {
    const g = hero(45);
    const reach = g.world.places!.find((p) => p.id === 'ar_forge')!;
    expect(g.world.zoneAt(reach.x, reach.y)).toBe(3);
    expect(new Set(g.world.ruins.map((r) => r.z))).toEqual(new Set([2, 3])); // "the Mirefen and the Ashen Reach"
    const droppers = MONSTERS.filter((m) => m.drops.some((d) => d.id === 'cinder'));
    expect(droppers.length).toBeGreaterThan(0);
    expect(new Set(droppers.map((m) => m.zone))).toEqual(new Set([3])); // "beasts in the same land as the fire"
    expect(MAT.cinder.desc.toLowerCase()).toContain('still warm');
    expect(FACTOR_GOODS).toContain('cinder');
    expect(factorNext(g, 'cinder').buy).toBeGreaterThan(0); // "the factor at Scorchwell sells them"
    const cake = RECIPES.find((r) => r.outMat?.id === CAKE)!;
    expect([cake.station, cake.inputs]).toEqual(['hearth', [{ id: COMB, qty: 2 }, { id: BARLEY, qty: 1 }]]);
    expect(MAT.seed_moonbarley.desc).toContain('Needs Cultivation 15');
  });
  it('pinned, every step leads somewhere: the marker finds a place on the map, the croft for the hive and the stall, the fire for the last', () => {
    const g = farmer();
    nobody(g);
    for (const id of [DOOR, TABLE]) {
      accept(g, id);
      pinQuest(g, id);
      for (let s = 0; s < QUEST[id].steps.length; s++) {
        Object.assign(run(g, id), { s, c: 0 });
        tickQuests(g);
        const m = markerSpec(g);
        const spot = m?.spec ? findTarget(m.spec, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots: markerSpots(g.world), zoneAt: (x: number, y: number) => g.world.zoneAt(x, y), mapW: g.world.mapW, mapH: g.world.mapH }) : null;
        // (the ruins' step points at a land, not a tile)
        expect(!!spot || QUEST[id].steps[s].mark === 'zone', `${id} ${s}`).toBe(true);
        expect(questHud(g)).toBeTruthy();
      }
    }
  });
  it('a newcomer is offered neither, and no card or text of theirs names them', () => {
    const g = hero(20);
    g.p.goalsDone = g.p.goalsDone.filter((x) => x !== 'skep' && x !== 'embers');
    expect([questStatus(g, DOOR), questStatus(g, TABLE)]).toEqual(['locked', 'locked']);
    for (const [tab] of BOOK_TABS) {
      const html = bookHtml(questbookModel(g), tab, () => null);
      for (const id of [DOOR, TABLE]) expect(html).not.toContain(QUEST[id].title);
    }
  });
});

describe('two players in one realm', () => {
  it('at the same step of either quest, one player\'s deed moves their own quest and takes their own goods, never the other\'s, either way round', () => {
    for (const id of [DOOR, TABLE])
      for (let s = 0; s < QUEST[id].steps.length; s++)
        for (const joinerActs of [false, true]) {
          const g = hero(45);
          nobody(g); // (the cook holds the guest's place for both)
          setPart(g, 'Night');
          const a = g.actor;
          const b = second(g, 'Bryn');
          const forge = g.world.places!.find((p) => p.id === 'ar_forge')!;
          for (const x of [a, b])
            as(g, x, () => {
              g.p.goalsDone = [...a.ch.goalsDone];
              g.p.quests = { v: 1, a: { [id]: { s, c: 0, t: 0 } }, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
              addMat(g.p.inv, 'cinder', 4);
              standAt(g, forge.x, forge.y);
              tickQuests(g);
            });
          const [doer, other] = joinerActs ? [b, a] : [a, b];
          const book = (x: typeof a) => as(g, x, () => JSON.stringify([g.p.quests!.a[id].s, g.p.quests!.a[id].c, countMat(g.p.inv, 'cinder')]));
          const was = book(other);
          const goal = QUEST[id].steps[s].goal;
          const leaf = 'any' in goal ? goal.any[goal.any.length - 1] : goal;
          if (!('act' in leaf)) throw new Error('an act');
          as(g, doer, () => g.act(leaf.act, leaf.id, leaf.n, leaf.extra));
          expect(as(g, doer, () => g.p.quests!.a[id].s), `${id} ${s}`).toBe(s + 1);
          expect(book(other), `${id} ${s}`).toBe(was);
        }
  });
  it('the ruins are each player\'s own: the same two, the same day, finish the Door\'s first step for both', () => {
    const g = hero(45);
    const goals = g.p.goalsDone;
    const b = second(g, 'Bryn');
    for (const x of [g.actor, b])
      as(g, x, () => {
        g.p.goalsDone = [...goals];
        g.p.xp.combat = xpForLevel(45);
        expect(accept(g, DOOR)).toBe(true);
        for (const i of [0, 1]) {
          standAt(g, g.world.ruins[i].x, g.world.ruins[i].y);
          expect(searchRuin(g, i)).not.toBe('done');
        }
        expect(at(g, DOOR)).toEqual([1, 0]);
      });
  });
});
