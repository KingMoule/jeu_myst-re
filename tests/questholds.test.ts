// "Something That Holds" (data/questweb.ts, docs/design/skills-next.md §6): one player who has just the levels it asks for
// plays it whole from empty bags, with the ops, clicks and waits a page has, in the solo game and on a host started again
// between the steps. Whatever is wrong is refused in words and takes nothing; what was done before is not asked for twice
// where it would be lost; it pays once.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CROP } from '../src/data/crops';
import { MAT } from '../src/data/items';
import { KILN_TRUE, WARE } from '../src/data/kiln';
import { QUEST } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { Game } from '../src/game/game';
import { GOAL_ORDER } from '../src/game/goals';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { clayCut } from '../src/game/kiln';
import { fireAt } from '../src/game/kilnfire';
import { act } from '../src/game/ops';
import { accept, claim, gates, newQuestSave, questStatus, questView, sanitizeQuests, tickQuests } from '../src/game/quests';
import type { GatherNode } from '../src/game/world';
import type { DayPart } from '../src/render/daylight';
import { bookHtml, questbookModel } from '../src/ui/questbook';
import { at as clockAt, clickPlace, hear, hero, reload, setPart, standAt } from './questkit';
import { WICK, as, open, put, type Opened } from './s36-kit';

const ID = 'q_holds_water';
const POT = 'q_pot_with_a_lid';
const STEPS = QUEST[ID].steps;
const DISH = 'food_eelcrock';
const NEEDS: [SkillId, number][] = [['kilncraft', 10], ['fishing', 11], ['cooking', 12]];

/** Past the guided goals and Ressa's pots, empty bags, Combat 1 and no level but the three it asks for. */
function ready(g: Game) {
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  for (const k in g.p.xp) g.p.xp[k as SkillId] = 0;
  for (const [s, n] of NEEDS) g.p.xp[s] = xpForLevel(n);
  g.p.quests = { ...newQuestSave(), d: [POT] };
  g.p.plots = [];
  g.p.inv = g.p.inv.map(() => null);
  delete g.p.aims;
  delete g.p.kiln;
  g.recalc();
  g.p.hp = g.stats.maxHp;
}

/** The player's hands in either world. */
interface Hands {
  me<T>(fn: (g: Game) => T): T;
  /** An op as the page sends it: was it taken? */
  op(name: string, ...args: unknown[]): boolean;
  tick(): void;
  stand(x: number, y: number): void;
  station(id: string): void;
  gather(n: GatherNode): void;
  dig(x: number, y: number): void;
  place(id: string): void;
  hour(p: DayPart): void;
  restart(): Promise<void>;
  end(): Promise<void>;
}

function solo(): Hands {
  let g = hero(1);
  ready(g);
  const h: Hands = {
    me: (fn) => fn(g),
    op: (name, ...args) => { const r = (act as (g: Game, n: string, ...a: unknown[]) => unknown)(g, name, ...args); return r === true || r === 'ok' || r === undefined || (typeof r === 'number' && r > 0); },
    tick: () => g.update(1 / 30),
    stand: (x, y) => standAt(g, x, y),
    station: (id) => { const s = g.world.stations.find((x) => x.id === id) ?? g.world.station('yard'); standAt(g, s.x, s.y); },
    gather: (n) => void (g.action = { type: 'gather', node: n, timer: 0 }),
    dig: (x, y) => g.clickWorld(x + 0.5, y + 0.5),
    place: (id) => clickPlace(g, id),
    hour: (p) => setPart(g, p),
    restart: async () => { const was = JSON.stringify([g.p.quests, g.p.inv, g.p.plots]); g = reload(g); expect(JSON.stringify([g.p.quests, g.p.inv, g.p.plots])).toBe(was); },
    end: async () => {},
  };
  return h;
}

const root = mkdtempSync(join(tmpdir(), 'hm-holds-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

async function realm(): Promise<Hands> {
  const dir = mkdtempSync(join(root, 'r'));
  let o: Opened = await open(dir);
  let part: DayPart = 'Day';
  const me = <T>(fn: (g: Game) => T) => as(o.host, WICK, fn);
  const ticks = (n: number) => { for (let i = 0; i < n; i++) h.tick(); };
  const beside = (x: number, y: number) => {
    const [ax, ay] = o.host.game.world.approachTile(x, y, x, y + 3) ?? [x, y];
    put(o.host, WICK, ax, ay);
    ticks(60);
  };
  const h: Hands = {
    me,
    op: (name, ...args) => o.host.op(WICK, name, args).err === null,
    tick: () => { me((g) => void (g.p.hp = g.stats.maxHp)); o.host.tick(); },
    stand: (x, y) => put(o.host, WICK, x, y),
    station: (id) => {
      const hub = o.host.world.big.plan.hub('brindlehollow')!;
      put(o.host, WICK, hub.musterX, hub.musterY);
      ticks(60);
      const st = o.host.game.world.stationNear!(id, hub.x, hub.y)!;
      beside(st.x, st.y);
    },
    gather: (n) => expect(o.host.intent(WICK, { t: 'gather', x: n.x, y: n.y } as never)).toBeNull(),
    dig: (x, y) => expect(o.host.intent(WICK, { t: 'dig', x, y } as never)).toBeNull(),
    place: (id) => {
      const s = o.host.game.world.placeSpot!(id, true)!;
      beside(s.x, s.y);
      expect(o.host.intent(WICK, { t: 'use', x: s.x, y: s.y } as never)).toBeNull();
      ticks(40);
    },
    hour: (p) => void ((part = p), (o.host.game.wallClock = () => clockAt(p))),
    restart: async () => {
      const kept = () => me((g) => JSON.stringify([g.p.quests, g.p.inv, g.p.plots]));
      const was = kept();
      await o.close();
      expect(o.errors).toEqual([]);
      o = await open(dir);
      h.hour(part);
      await o.host.join(WICK, 'Wick');
      expect(kept()).toBe(was);
    },
    end: async () => { await o.close(); expect(o.errors).toEqual([]); },
  };
  h.hour('Day');
  await o.host.join(WICK, 'Wick');
  me(ready);
  return h;
}

/** Time passes until `done`, the player kept whole. */
function until(h: Hands, done: () => boolean, what: string, secs = 400) {
  for (let i = 0; i < secs * 30 && !done(); i++) {
    if (i % 10 === 0) h.me((g) => void (g.p.hp = g.stats.maxHp));
    h.tick();
  }
  expect(done(), what).toBe(true);
}
const has = (h: Hands, id: string) => h.me((g) => countMat(g.p.inv, id));
const step = (h: Hands) => h.me((g) => g.p.quests!.a[ID]?.s ?? questStatus(g, ID));
/** What the last thing done was answered with, of the words of step `i`. */
const words = (heard: string[], i: number) => heard.splice(0).filter((x) => Object.values(STEPS[i].miss ?? {}).includes(x));

/** The nearest Shallows to the town, where red clay is cut too. */
function water(h: Hands): GatherNode {
  h.station('field');
  return h.me((g) => {
    const red = g.world.nodes.filter((n) => n.def.id === 'fish_minnow' && clayCut(g.world, n)?.clay === 'clay_red');
    red.sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y));
    expect(red.length).toBeGreaterThan(0);
    return red[0];
  });
}
function digRed(h: Hands, n: number) {
  const cut = h.me((g) => clayCut(g.world, water(h))!);
  h.stand(cut.x, cut.y);
  until(h, () => {
    // (a beast of the wood may have come between: they click again)
    if (h.me((g) => g.action?.type !== 'dig')) h.dig(cut.x, cut.y);
    return has(h, 'clay_red') >= n;
  }, 'the clay dug');
}
/** A batch set, fed when the fire is low or sinking, and drawn. */
function fire(h: Hands, ware: string) {
  h.station('kiln');
  h.me((g) => addMat(g.p.inv, 'log_pine', 20));
  expect(h.op('kilnSet', ware), ware).toBe(true);
  const f = () => h.me((g) => fireAt(g.p.kiln!, WARE[ware], g.level('kilncraft'), g.now));
  until(h, () => {
    const x = f();
    if (!x.done && !x.burning && (x.cue === 'low' || x.cue === 'sinking')) expect(h.op('kilnFeed', 'log_pine')).toBe(true);
    return x.done;
  }, `${ware} fired`);
  h.me((g) => removeMat(g.p.inv, 'log_pine', countMat(g.p.inv, 'log_pine')));
  const had = has(h, ware);
  expect(h.op('kilnDraw')).toBe(true);
  expect(has(h, ware) - had).toBeLessThanOrEqual(KILN_TRUE);
  expect(has(h, ware) - had).toBeGreaterThanOrEqual(8);
}

describe('played whole, from empty bags, by its own words', () => {
  for (const [name, make] of [['solo', async () => solo()], ['on a host', realm]] as const)
    it(name, async () => {
      const h = await make();
      expect(h.op('questAccept', ID)).toBe(true);
      expect(step(h)).toBe(0);

      // one cut of clay is enough for the three batches; another ware is not what she asked for
      digRed(h, 32);
      fire(h, 'ware_sinker');
      expect(step(h)).toBe(0);
      fire(h, 'ware_flask');
      expect(step(h)).toBe(1);
      fire(h, 'ware_seedpot');
      expect(has(h, 'clay_red')).toBe(0);

      // too far to hand anything over, then one short: nothing is taken
      const flasks = has(h, 'ware_flask');
      expect(h.op('questHandOver', ID)).toBe(false);
      h.station('alembic');
      h.me((g) => removeMat(g.p.inv, 'ware_flask', flasks - 3));
      expect(h.op('questHandOver', ID)).toBe(false);
      expect([step(h), has(h, 'ware_flask')]).toEqual([1, 3]);
      h.me((g) => addMat(g.p.inv, 'ware_flask', 1));
      expect(h.op('questHandOver', ID)).toBe(true);
      expect([step(h), has(h, 'ware_flask')]).toEqual([2, 0]);
      await h.restart();

      // bare seed is told why, once a seed, and the first hint opens; in a pot it counts
      let heard = h.me(hear);
      h.station('field');
      h.me((g) => addMat(g.p.inv, 'seed_hearthroot', 3));
      expect(h.me((g) => questView(g, ID)!.nudges.length)).toBe(0);
      expect(h.op('plant', 0, 'seed_hearthroot')).toBe(true);
      expect(words(heard, 2)).toEqual([STEPS[2].miss!.some]);
      expect(h.me((g) => [g.p.quests!.a[ID].c, questView(g, ID)!.nudges.length])).toEqual([0, 1]);
      const pots = has(h, 'ware_seedpot');
      expect(h.op('plantAll', 'seed_hearthroot', true)).toBe(true);
      expect([step(h), pots - has(h, 'ware_seedpot'), words(heard, 2)]).toEqual([3, 2, []]);
      await h.restart();

      // the water: with the sinker on the line
      const shoal = water(h);
      const [x, y] = h.me((g) => g.world.approachTile(shoal.x, shoal.y, shoal.x, shoal.y + 1)!);
      h.stand(x, y);
      expect(h.op('setAim', 'fish_minnow', 'fish_eel')).toBe(true);
      until(h, () => {
        // (fished out, it comes back by itself)
        if (h.me((g) => g.action?.type !== 'gather' && g.world.nodes.some((n) => n.x === shoal.x && n.y === shoal.y && n.charges > 0))) h.gather(shoal);
        return step(h) === 4;
      }, 'four eels');
      expect(has(h, 'fish_eel')).toBeGreaterThanOrEqual(4);
      await h.restart();

      // the root is ripe; an open pot makes three of the five, the crock all
      h.me((g) => g.p.plots!.forEach((p) => p && (p.at -= CROP.crop_hearthroot.grow * 1000)));
      h.station('field');
      expect(h.op('harvestAll')).toBe(true);
      expect(has(h, 'crop_hearthroot')).toBeGreaterThan(0);
      h.station('hearth');
      h.me((g) => addMat(g.p.inv, 'ware_crock', 1)); // (one of the four and more left over from Ressa's)
      expect(h.op('craftStart', 'cook_eelcrock', 1)).toBe(true);
      until(h, () => step(h) === 5, 'the dish', 20);
      expect([has(h, DISH), has(h, 'ware_crock')]).toEqual([5, 0]);
      await h.restart();

      // the cairn: by day, then with two dishes, then as asked
      heard = h.me(hear);
      h.place('gw_cairn');
      expect([words(heard, 5), step(h), has(h, DISH)]).toEqual([[STEPS[5].miss!.time], 5, 5]);
      h.hour('Night');
      h.me((g) => removeMat(g.p.inv, DISH, 3));
      h.place('gw_cairn');
      expect([words(heard, 5), step(h), has(h, DISH)]).toEqual([[STEPS[5].miss!.items], 5, 2]);
      h.me((g) => addMat(g.p.inv, DISH, 2));
      h.place('gw_cairn');
      expect([heard.includes(STEPS[5].said!), h.me((g) => questStatus(g, ID)), has(h, DISH)]).toEqual([true, 'ready', 1]);
      await h.restart();

      // paid once, and never offered again
      const gold = h.me((g) => g.p.gold);
      expect(h.op('questClaim', ID)).toBe(true);
      expect(h.op('questClaim', ID)).toBe(false);
      expect(h.op('questAccept', ID)).toBe(false);
      expect([h.me((g) => g.p.gold) - gold, h.me((g) => questStatus(g, ID))]).toEqual([QUEST[ID].reward.gold, 'done']);
      await h.end();
    }, 300_000);
});

describe('who is offered it', () => {
  it("each level alone is enough to refuse, and Ressa's pots; the book tells what is missing once hers are done", () => {
    const g = hero(1);
    ready(g);
    expect(questStatus(g, ID)).toBe('available');
    for (const [s, n] of NEEDS) {
      g.p.xp[s] = xpForLevel(n) - 1;
      expect([questStatus(g, ID), accept(g, ID)], s).toEqual(['locked', expect.any(String)]);
      expect(gates(g).find((x) => x.id === ID)!.needs).toEqual([[s, n]]);
      g.p.xp[s] = xpForLevel(n);
    }
    expect(gates(g).some((x) => x.id === ID)).toBe(false);
    for (const [s] of NEEDS) g.p.xp[s] = 10;
    expect(questbookModel(g).gates).toContain('Dorcas: Kilncraft 10, Fishing 11, Cooking 12');
    g.p.quests!.d = [];
    expect([questStatus(g, ID), gates(g).some((x) => x.id === ID)]).toEqual(['locked', false]);
  });
});

describe('a player who has done some of it before', () => {
  it('eels held, a ripe row and dishes in the bags: held eels count at once, every deed can be done again, no step is shut', () => {
    const g = hero(30);
    ready(g);
    for (const [id, n] of [['fish_eel', 8], [DISH, 6], ['ware_flask', 9], ['seed_hearthroot', 4], ['ware_seedpot', 4]] as const) addMat(g.p.inv, id, n);
    // full rows, one of them ripe
    const f = g.world.station('field');
    standAt(g, f.x, f.y);
    for (let i = 0; i < 3; i++) expect(act(g, 'plant', i, 'seed_hearthroot')).toBe(true);
    addMat(g.p.inv, 'seed_hearthroot', 2);
    expect(accept(g, ID)).toBe(true);
    tickQuests(g);
    expect(step2(g)).toBe(0);
    g.act('craft', 'ware_flask', 8);
    g.act('give', 'ware_flask', 4, 'apothecary', ID);
    g.p.plots!.forEach((p) => p && (p.at -= CROP.crop_hearthroot.grow * 1000));
    act(g, 'harvestAll');
    act(g, 'plantAll', 'seed_hearthroot', true);
    // (the eels in the bags were enough)
    expect(step2(g)).toBe(4);
    g.act('cook', DISH, 3);
    expect(step2(g)).toBe(4);
    g.act('cook', DISH, 3);
    expect(step2(g)).toBe(5);
  });
  it('an old save has no trace of it, and it is on offer; a run of it is kept over a save', () => {
    const g = hero(12);
    ready(g);
    const b = reload(g);
    expect(b.p.quests!.a).toEqual({});
    expect(questStatus(b, ID)).toBe('available');
    accept(b, ID);
    b.act('craft', 'ware_flask', 3);
    const c = reload(b);
    expect(sanitizeQuests(c.p).a).toEqual(b.p.quests!.a);
    expect(questView(c, ID)).toMatchObject({ have: 3, need: 4, status: 'active' });
  });
  const step2 = (g: Game) => g.p.quests!.a[ID].s;
});

describe('its price', () => {
  it('burns goods worth a good part of its gold, and pays no more skill than a few batches', () => {
    const worth = 4 * MAT.ware_flask.baseValue + 2 * MAT.ware_seedpot.baseValue + 3 * MAT[DISH].baseValue;
    expect(worth).toBeGreaterThanOrEqual(0.45 * QUEST[ID].reward.gold!);
    expect(RECIPES.find((r) => r.id === 'cook_eelcrock') ?? null).toBeNull(); // (the player's row alone: no adventurer makes the crock's five)
    const { xp } = QUEST[ID].reward;
    for (const { skill, n } of xp!) {
      const l = NEEDS.find(([s]) => s === skill)![1];
      expect(n / (xpForLevel(l + 1) - xpForLevel(l)), skill).toBeLessThan(0.25);
    }
  });
  it('its page of the book says the way in three steps of telling', () => {
    const g = hero(12);
    ready(g);
    accept(g, ID);
    g.p.quests!.w = 1;
    const page = () => bookHtml(questbookModel(g), 'active', () => null);
    expect(page()).toContain('Something That Holds');
    expect(questView(g, ID)!.nudges).toEqual([]);
    g.p.quests!.a[ID].p = 60 * 60;
    expect(questView(g, ID)!.nudges).toEqual(QUEST[ID].nudges);
    expect(claim(g, ID)).toBe(false);
  });
});
