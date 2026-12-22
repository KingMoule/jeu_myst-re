// Q11 A3.2: chapter 3, slice A played headless (docs/design/quests3a-build.md §5). The kit is tests/questkit.ts, the
// worked examples tests/questchap2.test.ts ("Q9 R3") and tests/campertrade.test.ts (a camper at a lit road camp).
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { QUEST } from '../src/data/quests';
import { QUEST_BY_ID, QUEST_TALK } from '../src/data/questchat';
import { xpForLevel } from '../src/data/skills';
import { BASE } from '../src/data/items';
import { Game } from '../src/game/game';
import { migrate, unpackSave } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { barterBuy, barterSell } from '../src/game/campbarter';
import { pitchCamp, seatPos } from '../src/game/roadcamps';
import { placeOrder } from '../src/game/market';
import { marketBuy, marketSell } from '../src/game/playerops';
import { activeRaid, startRaid } from '../src/game/raids';
import { ensurePlaces } from '../src/game/places';
import { abandon, accept, claim, offer, questStatus, questView } from '../src/game/quests';
import { BELL_LINE } from '../src/game/questtalk';
import type { AgentState } from '../src/game/state';
import { SEED, clickPlace, hear, hero, reload, setPart, standAt } from './questkit';

const Q1 = 'q_smoke_first';
const Q2 = 'q_twice_lost';
const run = (g: Game, id: string) => g.p.quests!.a[id];
function take(id: string, cl: number): Game {
  const g = hero(cl);
  expect(accept(g, id)).toBe(true);
  return g;
}

/** Q1's steps by the shortest road (a bare act, the Bee Tree by its click); steps 2 and 3 in two halves. */
const DEEDS: ((g: Game) => void)[][] = [
  [(g) => g.act('craft', 'bait_rootmash', 2)],
  [(g) => g.act('gather', 'trap_quill', 5), (g) => g.act('gather', 'trap_quill', 3)],
  [(g) => g.act('craft', 'leather_barktan', 2), (g) => g.act('craft', 'leather_barktan', 2)],
  [(g) => g.act('craft', 'lth_hood', 1)],
  [(g) => g.act('sell', 'ore_copper', 1, 'barter')],
  [(g) => (addMat(g.p.inv, 'leather_barktan', 1), clickPlace(g, 'gw_beetree'))],
];
/** Q1 taken, its first `step` steps done. */
function q1At(step: number): Game {
  const g = take(Q1, 18);
  for (const d of DEEDS.slice(0, step).flat()) d(g);
  expect(run(g, Q1).s).toBe(step);
  return g;
}

/** A real craft at a town station, to the end of the action. */
function craft(g: Game, station: string, recipe: string, n: number) {
  const st = g.world.stations.find((s) => s.id === station && !s.site)!;
  standAt(g, st.x, st.y);
  g.openStation = st;
  g.craftStart(recipe, n);
  expect(g.action?.type).toBe('craft');
  for (let i = 0; i < 600 && g.action; i++) g.update(0.1);
  expect(g.action).toBeNull();
}
function online(g: Game, a: AgentState) {
  a.online = true;
  a.toggleAt = g.now + 1e9;
  a.quitAt = Infinity;
}
/** A real purchase on the Trading Post from an adventurer's order (the only one for that good). */
function bookBuy(g: Game, mat: string, qty: number) {
  const a = g.s.agents[0];
  online(g, a);
  g.s.market.orders = g.s.market.orders.filter((o) => o.mat !== mat);
  placeOrder(g.s.market, g.settlement, g.now, a.id, 'sell', mat, 20, qty);
  g.p.gold = 10_000;
  expect(marketBuy(g, mat, 40, qty)).toBe(qty);
}
/** tests/campertrade.test.ts `setup`, with this kit's character at Dusk: three campers at a lit road camp. */
function campfire(g: Game) {
  setPart(g, 'Dusk');
  g.s.time = 5000;
  const keep = g.s.agents.slice(0, 3);
  for (const a of g.s.agents) {
    online(g, a);
    a.online = keep.includes(a);
  }
  g.s.nextAgentAt = Infinity;
  for (const a of keep) {
    (g.sim as any).runtime(a);
    a.task = { kind: 'idle', until: g.now + 1e6 };
    a.bag = { ore_copper: 12 };
    a.gold = 1000;
    a.bonds = {};
    a.beliefs.ore_copper = 10;
  }
  const c = pitchCamp(g, 0, keep, true)!;
  for (const a of keep) [a.x, a.y] = seatPos(c, c.seats.get(a.id)!);
  c.lit = g.now;
  c.raidAt = Infinity;
  [g.p.x, g.p.y] = [c.x + 1.5, c.y + 1];
  g.p.gold = 1000;
  return { c, campers: keep };
}

/** Q2 taken, the skiff already searched (so the click gives nothing: the hands stay as the test fills them). */
function q2(): Game {
  const g = take(Q2, 24);
  ensurePlaces(g.s).found.push('mf_skiff');
  expect([countMat(g.p.inv, 'herb_mirewort'), countMat(g.p.inv, 'food_fenjerky')]).toEqual([0, 0]);
  return g;
}
const goods = (g: Game) => (addMat(g.p.inv, 'herb_mirewort', 2), addMat(g.p.inv, 'food_fenjerky', 1));
function solve(g: Game) {
  goods(g);
  setPart(g, 'Dawn');
  clickPlace(g, 'mf_skiff');
}
const gear = (g: Game) => [...g.p.inv.flatMap((e) => (e && e.kind === 'item' ? [e.item] : [])), ...g.s.market.mailbox.items];

describe('Q1 "Smoke First"', () => {
  it('is offered at Combat 7 with goals snare and tan, not without either, and is found at the Bee Tree', () => {
    expect(questStatus(hero(7), Q1)).toBe('available');
    expect(offer(hero(7)).map((d) => d.id)).toContain(Q1);
    expect(questStatus(hero(6), Q1)).toBe('locked');
    for (const goal of ['snare', 'tan']) {
      const g = hero(7);
      g.p.goalsDone = g.p.goalsDone.filter((x) => x !== goal);
      expect(questStatus(g, Q1), goal).toBe('locked');
    }
    expect(QUEST[Q1].found).toBe('Found at the Bee Tree');
    expect(questView(hero(7), Q1)!.giver).toEqual({ place: 'gw_beetree' });
    expect(hero(7).world.places!.some((p) => p.id === 'gw_beetree')).toBe(true);
  });

  it('step 1 by the Hearth (one real craft of 2) and by the Trading Post (`buy` `book`); the vendor does not count', () => {
    const g = q1At(0);
    g.p.xp.cooking = xpForLevel(10);
    addMat(g.p.inv, 'crop_hearthroot', 2);
    craft(g, 'hearth', 'cook_rootmash', 1);
    expect(countMat(g.p.inv, 'bait_rootmash')).toBe(2);
    expect(run(g, Q1).s).toBe(1);
    const g2 = q1At(0);
    g2.act('buy', 'bait_rootmash', 2, 'vendor');
    expect([run(g2, Q1).s, run(g2, Q1).c]).toEqual([0, 0]);
    bookBuy(g2, 'bait_rootmash', 2);
    expect(run(g2, Q1).s).toBe(1);
  });

  it('step 2 by each of its four deeds: 8 quills, a silver quill snared, one bought on the book, a real raid driven off', () => {
    const quills = q1At(1);
    quills.act('gather', 'trap_quill', 7);
    expect(run(quills, Q1).s).toBe(1);
    quills.act('gather', 'trap_quill', 1);
    expect(run(quills, Q1).s).toBe(2);
    const silver = q1At(1);
    silver.act('gather', 'trap_silverquill', 1);
    expect(run(silver, Q1).s).toBe(2);
    const bought = q1At(1);
    bookBuy(bought, 'trap_silverquill', 1);
    expect(run(bought, Q1).s).toBe(2);
    const raid = q1At(1);
    expect(startRaid(raid, raid.world.warrens.find((w) => w.tier === 1)!.i)).toBeTruthy();
    for (const m of activeRaid(raid)!.pack) raid.hitMonster(m, m.maxHp * 50, 'player');
    raid.update(0.05);
    expect(activeRaid(raid)).toBeNull();
    expect(run(raid, Q1).s).toBe(2);
  });

  it('steps 3 and 4 by real crafts at the Tannery: 4 Barktan Leather, then the hood, and the gloves in a second run', () => {
    for (const recipe of ['tan_hood_1', 'tan_gloves_1']) {
      const g = q1At(2);
      g.p.xp.leatherwork = xpForLevel(6);
      addMat(g.p.inv, 'hide', 6);
      addMat(g.p.inv, 'log_pine', 2);
      g.act('craft', 'leather_barktan', 3);
      expect([run(g, Q1).s, run(g, Q1).c], 'three are not four').toEqual([2, 3]);
      run(g, Q1).c = 0;
      craft(g, 'tannery', 'tan_cure_1', 2);
      expect(countMat(g.p.inv, 'leather_barktan')).toBe(4);
      expect(run(g, Q1).s).toBe(3);
      craft(g, 'tannery', recipe, 1);
      expect(run(g, Q1).s, recipe).toBe(4);
      expect(countMat(g.p.inv, 'leather_barktan'), 'two left, one of them for the tree').toBe(2);
    }
  });

  it('step 5 by a real barter at a lit road camp, buying and selling; a trade on the book does not count', () => {
    const g = q1At(4);
    const { c, campers } = campfire(g);
    bookBuy(g, 'ore_copper', 3);
    const [a, b] = campers;
    online(g, a);
    placeOrder(g.s.market, g.settlement, g.now, a.id, 'buy', 'ore_copper', 50, 2);
    expect(marketSell(g, 'ore_copper', 50, 2)).toEqual([2, 2]);
    g.act('buy', 'ore_copper', 1, 'stall'); // (nor one at the croft's gate stall: tests/croftbarter.test.ts sends it for real)
    expect(run(g, Q1).s).toBe(4);
    expect(barterBuy(g, c.site, b.id, 'ore_copper', 1)).toBe('ok');
    expect(run(g, Q1).s).toBe(5);
    const g2 = q1At(4);
    const fire = campfire(g2);
    addMat(g2.p.inv, 'ore_copper', 3);
    fire.campers[1].beliefs.ore_copper = 20;
    expect(barterSell(g2, fire.c.site, fire.campers[1].id, 'ore_copper', 1)).toBe('ok');
    expect(run(g2, Q1).s).toBe(5);
  });

  it('step 6 by the click on the Bee Tree: without the leather miss.items, with it the leather is taken, smoked, stung or already cross', () => {
    const miss = QUEST[Q1].steps[5].miss!.items!;
    for (const way of ['smoked', 'stung', 'cross']) {
      const g = q1At(5);
      expect([countMat(g.p.inv, 'leather_barktan'), countMat(g.p.inv, 'log_pine')]).toEqual([0, 0]);
      const heard = hear(g);
      if (way === 'cross') {
        clickPlace(g, 'gw_beetree');
        expect(heard).toContain(miss);
        expect(run(g, Q1).s).toBe(5);
        heard.length = 0;
      }
      if (way === 'smoked') addMat(g.p.inv, 'log_pine', 3);
      addMat(g.p.inv, 'leather_barktan', 1);
      const hp = g.p.hp;
      clickPlace(g, 'gw_beetree');
      expect(questStatus(g, Q1), way).toBe('ready');
      expect([countMat(g.p.inv, 'leather_barktan'), countMat(g.p.inv, 'log_pine')], way).toEqual([0, 0]);
      expect(heard, way).not.toContain(miss);
      expect(heard.some((t) => t.startsWith('You smoke the bees out')), way).toBe(way === 'smoked');
      expect(heard.some((t) => t.startsWith('Stung!')), way).toBe(way === 'stung');
      expect(heard.some((t) => t.startsWith('The bees are still cross')), way).toBe(way === 'cross');
      if (way === 'stung') expect(g.p.hp).toBeLessThan(hp);
    }
  });

  it('the claim pays 180g, 300 Trapping and 300 Leatherwork xp, one chest, the title Smokehand', () => {
    const g = q1At(6);
    expect(questStatus(g, Q1)).toBe('ready');
    const before = { gold: g.p.gold, trapping: g.p.xp.trapping, leather: g.p.xp.leatherwork, gear: gear(g).length };
    expect(claim(g, Q1)).toBe(true);
    expect(g.p.gold - before.gold).toBe(180);
    expect(g.p.xp.trapping - before.trapping).toBe(300);
    expect(g.p.xp.leatherwork - before.leather).toBe(300);
    expect(gear(g).length - before.gear).toBe(1);
    expect(g.p.quests!.titles).toContain('Smokehand');
    expect(questStatus(g, Q1)).toBe('done');
    expect(claim(g, Q1)).toBe(false);
  });
});

describe('Q2 "The Half-Cut Notch"', () => {
  it('is offered at Combat 15 with goals ferryman and lantern, not without either, and is found at the Stilt Lantern', () => {
    expect(questStatus(hero(15), Q2)).toBe('available');
    expect(questStatus(hero(14), Q2)).toBe('locked');
    for (const goal of ['ferryman', 'lantern']) {
      const g = hero(15);
      g.p.goalsDone = g.p.goalsDone.filter((x) => x !== goal);
      expect(questStatus(g, Q2), goal).toBe('locked');
    }
    expect(QUEST[Q2].found).toBe('Found at the Stilt Lantern');
    expect(questView(hero(15), Q2)!.giver).toEqual({ place: 'mf_lantern' });
  });

  it('every guess at the skiff is answered by its own line: empty-handed, one leaf short, the wrong hour with the goods', () => {
    const miss = QUEST[Q2].steps[0].miss!;
    const g = q2();
    const heard = hear(g);
    const guess = () => {
      heard.length = 0;
      clickPlace(g, 'mf_skiff');
      expect(questStatus(g, Q2)).toBe('active');
      return heard.filter((t) => Object.values(miss).includes(t));
    };
    for (const part of ['Day', 'Dawn'] as const) {
      setPart(g, part);
      expect(guess(), part).toEqual([miss.items]);
    }
    addMat(g.p.inv, 'herb_mirewort', 1);
    addMat(g.p.inv, 'food_fenjerky', 1);
    expect(guess()).toEqual([miss.some]);
    addMat(g.p.inv, 'herb_mirewort', 1);
    for (const part of ['Day', 'Dusk', 'Night'] as const) {
      setPart(g, part);
      expect(guess(), part).toEqual([miss.time]);
    }
    expect([countMat(g.p.inv, 'herb_mirewort'), countMat(g.p.inv, 'food_fenjerky')]).toEqual([2, 1]);
  });

  it('the shrine, the lantern and the cairn answer miss.place with the goods, and say nothing of it without them', () => {
    const place = QUEST[Q2].steps[0].miss!.place!;
    const elsewhere = ['mf_shrine', 'mf_lantern', 'gw_cairn'];
    const g = q2();
    const heard = hear(g);
    for (const id of elsewhere) clickPlace(g, id);
    expect(heard).not.toContain(place);
    goods(g); // (the shrine's reeds may have added a little Mirewort: at least what the step asks)
    for (const id of elsewhere) {
      heard.length = 0;
      clickPlace(g, id);
      expect(heard.filter((t) => t === place), id).toHaveLength(1);
    }
    expect(countMat(g.p.inv, 'food_fenjerky')).toBe(1);
    expect(questStatus(g, Q2)).toBe('active');
  });

  it('at Dawn the click on the spent skiff takes 2 Mirewort and the jerky, solves it, and the bell line follows once', () => {
    const g = q2();
    const heard = hear(g);
    solve(g);
    expect(questStatus(g, Q2)).toBe('ready');
    expect([countMat(g.p.inv, 'herb_mirewort'), countMat(g.p.inv, 'food_fenjerky')]).toEqual([0, 0]);
    const bell = BELL_LINE.split('{p}').join(g.p.name);
    const done = heard.findIndex((t) => t.startsWith('Quest complete: The Half-Cut Notch'));
    expect(done).toBeGreaterThanOrEqual(0);
    expect(heard.indexOf(bell)).toBeGreaterThan(done);
    clickPlace(g, 'mf_skiff');
    expect(heard.filter((t) => t === bell)).toHaveLength(1);
  });

  it('the claim pays 280g, a chest for the feet, the title Ferryman\'s Friend', () => {
    const g = q2();
    solve(g);
    const gold = g.p.gold;
    const had = gear(g);
    expect(claim(g, Q2)).toBe(true);
    expect(g.p.gold - gold).toBe(280);
    const got = gear(g).filter((i) => !had.includes(i));
    expect(got).toHaveLength(1);
    expect(BASE[got[0].base].slot).toBe('feet');
    expect(g.p.quests!.titles).toContain("Ferryman's Friend");
    expect(questStatus(g, Q2)).toBe('done');
    expect(claim(g, Q2)).toBe(false);
  });
});

describe('both', () => {
  it('save and load at every step: the same book bytes, the same card, and the run goes on', () => {
    const across = (g: Game, id: string): Game => {
      const g2 = reload(g);
      expect(JSON.stringify(g2.p.quests)).toBe(JSON.stringify(g.p.quests));
      expect(questView(g2, id)).toEqual(questView(g, id));
      return g2;
    };
    let g = across(take(Q1, 18), Q1);
    for (const deed of DEEDS.flat()) {
      const was = [run(g, Q1).s, run(g, Q1).c];
      deed(g);
      expect([run(g, Q1).s, run(g, Q1).c]).not.toEqual(was);
      g = across(g, Q1);
    }
    expect(claim(g, Q1)).toBe(true);
    expect(questStatus(across(g, Q1), Q1)).toBe('done');
    let h = across(q2(), Q2);
    goods(h);
    clickPlace(h, 'mf_skiff'); // (by day: a miss, and the run goes on)
    h = across(h, Q2);
    setPart(h, 'Dawn');
    clickPlace(h, 'mf_skiff');
    expect(questStatus(h, Q2)).toBe('ready');
    h = across(h, Q2);
    expect(claim(h, Q2)).toBe(true);
    expect(questStatus(across(h, Q2), Q2)).toBe('done');
  });

  it('set aside and taken again at every step: the progress is kept', () => {
    const aside = (g: Game, id: string, deed: (g: Game) => void) => {
      const { s, c, p } = run(g, id);
      expect(abandon(g, id)).toBe(true);
      expect(questStatus(g, id)).toBe('available');
      expect(questView(g, id)!.resumes).toBe(s);
      deed(g); // (nothing counts while it is aside)
      expect([run(g, id).s, run(g, id).c, run(g, id).p]).toEqual([s, c, p]);
      expect(accept(g, id)).toBe(true);
      expect([run(g, id).s, run(g, id).c, run(g, id).p]).toEqual([s, c, p]);
      deed(g);
    };
    const g = take(Q1, 18);
    for (const deed of DEEDS.flat()) aside(g, Q1, deed);
    expect(questStatus(g, Q1)).toBe('ready');
    expect(abandon(g, Q1)).toBe(false); // (ready: it is claimed, not set aside)
    const h = q2();
    run(h, Q2).p = 1300;
    aside(h, Q2, solve);
    expect(questStatus(h, Q2)).toBe('ready');
    expect(abandon(h, Q2)).toBe(false);
  });

  it('an old save (tests/fixtures/save-v1-quests.json) loads with neither run, and is offered them once its goals allow', () => {
    const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
    const g = new Game(migrate(JSON.parse(unpackSave(packed))), SEED);
    setPart(g, 'Day');
    for (const id of [Q1, Q2]) {
      expect(g.p.quests?.a[id], id).toBeUndefined();
      expect(questStatus(g, id), id).toBe('locked');
    }
    g.p.xp.combat = xpForLevel(24);
    for (const id of [Q1, Q2]) expect(questStatus(g, id), `${id}: the level alone`).toBe('locked');
    for (const goal of ['snare', 'tan', 'ferryman', 'lantern']) if (!g.p.goalsDone.includes(goal)) g.p.goalsDone.push(goal);
    for (const id of [Q1, Q2]) {
      expect(questStatus(g, id), id).toBe('available');
      expect(offer(g).map((d) => d.id)).toContain(id);
      expect(g.p.quests?.a[id], id).toBeUndefined();
    }
  });

  it('taken and claimed with an adventurer in sight: one line each from their bank, never an answer of Q2', () => {
    const answers = QUEST[Q2].facts!.map((f) => f.v.toLowerCase());
    for (const id of [Q1, Q2]) {
      const g = hero(24);
      const a = g.s.agents[0];
      online(g, a);
      g.s.nextAgentAt = Infinity;
      const said: { from: string; text: string }[] = [];
      g.on('chat', (m: { from: string; text: string }) => void said.push(m));
      for (const cause of ['accept', 'claim'] as const) {
        [a.x, a.y] = [g.p.x + 2, g.p.y];
        a.lastChat = -999;
        a.task = { kind: 'idle', until: g.now + 1e6 };
        (g.sim as any).runtime(a);
        const talk = QUEST_TALK[cause];
        const bank = [...QUEST_BY_ID[id][cause]!, ...Object.values(talk.open).flat(), ...(talk.byPers[a.personality] ?? [])].map((t) => t.split('{p}').join(g.p.name).split('{quest}').join(QUEST[id].title));
        if (id === Q2) for (const t of bank) for (const v of answers) expect(t.toLowerCase(), v).not.toContain(v);
        const n = g.sim.director.questLines;
        said.length = 0;
        if (cause === 'accept') expect(accept(g, id)).toBe(true);
        else {
          run(g, id).s = QUEST[id].steps.length;
          expect(claim(g, id)).toBe(true);
        }
        for (let i = 0; i < 60; i++) g.update(0.1);
        const lines = said.filter((m) => bank.includes(m.text));
        expect(lines.map((m) => m.from), `${id} ${cause}`).toEqual([a.name]);
        expect(g.sim.director.questLines).toBe(n + 1);
        g.s.time += 61; // (past the area's gap between two remarks)
      }
    }
  });
});
