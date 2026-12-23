// The residents' eight quests of docs/design/town/quests2.md (ticket T6), each played from its offer to its claim on the
// server's realm: ops as the server runs them, the card's own buttons, clicks as intents, and the realm saved and opened
// again before every step. One drawn world for every host of the file; the hour is set by hand; players are put where
// they must be. No sentence is written here: the lines expected are read from the quest's own row.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { BASE, MAT, type Slot } from '../src/data/items';
import { BEE_STING, PLACE } from '../src/data/places';
import { QUEST, campActId, type QuestDef } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel, type SkillId } from '../src/data/skills';
import type { CardId } from '../src/data/towncards';
import { PERSON, type PersonId, type SeatId } from '../src/data/townsfolk';
import { mine, refOf } from '../src/game/actor';
import { CAMP_RESPAWN, CAMP_RESPAWN_JITTER } from '../src/game/camps';
import { Game } from '../src/game/game';
import { keepsakeEarned } from '../src/game/homestead';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { placeOrder } from '../src/game/market';
import { NEED_HUB, ensureNeeds } from '../src/game/needs';
import { accept, newQuestSave, offer, questStatus } from '../src/game/quests';
import { TOWN_SENDER } from '../src/game/parcels';
import { hauntsOf, townTick } from '../src/game/realm/townview';
import { realmDay } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { questFacts } from '../src/game/townanswers/common';
import { questFor, scrollsOf } from '../src/game/townanswers/quests';
import { POT_FULL, townWire } from '../src/game/townkit';
import { newTown } from '../src/game/townwork';
import { cardPages, liveOf } from '../src/ui/towncard';
import { at } from './questkit';
import { peopled } from './r2live-kit';
import { WICK, as, open, type Opened } from './s36-kit';

// (one drawn world for every host of this file: making its chunks is most of a boot's time)
vi.mock('../src/game/realm/bigworld', async (load) => {
  const real = await load<typeof import('../src/game/realm/bigworld')>();
  const made = new Map<string, InstanceType<typeof real.BigWorld>>();
  const BigWorld = new Proxy(real.BigWorld, {
    construct(T, [plan, cfg]: ConstructorParameters<typeof real.BigWorld>) {
      const key = JSON.stringify([plan.state(), cfg?.seed]);
      if (!made.has(key)) made.set(key, new T(plan, cfg));
      return made.get(key)!;
    },
  });
  return { ...real, BigWorld };
});

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

type Part = 'Dawn' | 'Day' | 'Dusk' | 'Night';
const PARTS: Part[] = ['Dawn', 'Day', 'Dusk', 'Night'];
/** The wall clock, set by hand: every host opened reads this. */
let wall = at('Day');
const hour = (p: Part) => void (wall = at(p));

/** A server's realm on its own folder, one player in it. */
class Realm {
  o!: Opened;
  heard: string[] = [];
  private constructor(readonly home: string) {}
  static async make(): Promise<Realm> {
    const home = mkdtempSync(join(tmpdir(), 'hm-q2-'));
    dirs.push(home);
    const r = new Realm(home);
    await r.start();
    return r;
  }
  private async start() {
    this.o = await open(this.home, { folk: 6 });
    this.o.host.game.wallClock = () => wall;
    await this.o.host.join(WICK, 'Wick');
    this.o.host.game.on('toast', (t: string) => this.heard.push(t));
  }
  async close() {
    expect(this.o.errors).toEqual([]);
    await this.o.close();
  }
  /** The server saved, stopped and started again. */
  async restart() {
    await this.close();
    await this.start();
  }

  get g(): Game {
    return this.o.host.game;
  }
  me<T>(fn: (g: Game) => T): T {
    return as(this.o.host, WICK, fn);
  }
  get town() {
    return this.g.world.towns![0];
  }
  tick(n = 1) {
    for (let i = 0; i < n; i++) this.o.host.tick();
  }
  /** The town's own second: parcels and the wire. */
  second() {
    this.g.s.time += 1;
    this.me((g) => townTick(g));
  }
  op(name: string, ...args: unknown[]) {
    return this.o.host.op(WICK, name, args).err;
  }
  give(mat: string, n: number) {
    this.me((g) => void addMat(g.p.inv, mat, n));
  }
  has(mat: string) {
    return this.me((g) => countMat(g.p.inv, mat));
  }
  drop(mat: string, n = this.has(mat)) {
    if (n) this.me((g) => void removeMat(g.p.inv, mat, n));
  }
  run(id: string) {
    return this.me((g) => g.p.quests!.a[id]);
  }
  s(id: string) {
    return this.run(id).s;
  }
  status(id: string) {
    return this.me((g) => questStatus(g, id));
  }
  /** Back to step `i`: for the other branch of a step that has two. */
  rewind(id: string, i: number) {
    Object.assign(this.run(id), { s: i, c: 0 });
  }
  /** What is told during `fn`. */
  hear(fn: () => void): string[] {
    this.heard.length = 0;
    fn();
    return this.heard.slice();
  }
  /** `fn` goes wrong: the line is told, the step stays where it was and the goods stay in the bags. */
  refused(id: string, line: string | undefined, goods: string[], fn: () => void) {
    const state = () => [this.s(id), ...goods.map((m) => this.has(m))];
    const before = state();
    const heard = this.hear(fn);
    if (line === undefined) expect(heard.length, `${id}: something is told`).toBeGreaterThan(0);
    else expect(heard, id).toContain(line);
    expect(state(), `${id}: nothing taken`).toEqual(before);
  }

  put(x: number, y: number) {
    this.me((g) => {
      [g.p.x, g.p.y] = [x, y];
      g.p.hp = g.stats.maxHp;
      g.path = [];
      g.action = null;
    });
  }
  /** At a station of the town (its chunks wake round somebody who is there). */
  station(id: string) {
    const t = this.town;
    const find = () => this.g.world.stations.find((s) => s.id === id && Math.hypot(s.x - t.x, s.y - t.y) < 60);
    if (!find()) {
      this.put(t.x + t.plan.arrive[0] + 0.5, t.y + t.plan.arrive[1] + 0.5);
      for (let i = 0; i < 60 && !find(); i++) this.tick();
    }
    const s = find()!;
    this.put(s.x + 0.5, s.y + 0.5);
    this.tick();
    return s;
  }
  /** Beside a resident. */
  by(who: PersonId) {
    this.station(PERSON[who].station!);
    const where = this.me((g) => PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x));
    expect(where, `${who} is out of doors`).toBeTruthy();
    this.put(where!.x, where!.y);
  }
  /** A button of a resident's card, pressed beside them: the first one, or the answer `choice`. The op's refusal, or null. */
  press(who: PersonId, choice?: string) {
    this.by(who);
    const row = this.me((g) => questFor(g, who));
    const act = row?.acts.find((a) => choice === undefined || a.args?.[2] === choice);
    expect(act, `${who} has a button`).toBeTruthy();
    return this.op(act!.op, ...(act!.args ?? []));
  }
  /** The click on a named place or a station, from beside it. */
  click(x: number, y: number) {
    this.put(x + 0.5, y + 1.5);
    this.tick();
    this.g.monsters.length = 0;
    expect(this.o.host.intent(WICK, { t: 'use', x: x + 0.5, y: y + 0.5 })).toBeNull();
    this.tick(10);
  }
  visit(place: string) {
    const p = this.g.world.placeSpot!(place, true)!;
    this.click(p.x, p.y);
  }
  useStation(id: string) {
    const s = this.station(id);
    this.click(s.x, s.y);
  }

  /** `n` of a kind struck down where the realm has them, about (x, y). Returns how many there were. */
  hunt(kind: string, n: number, x: number, y: number, r = 250): number {
    const big = (this.g.world as unknown as { big: { spawnersIn(a: number, b: number, c: number, d: number): { def: { id: string }; x: number; y: number }[] } }).big;
    const lairs = big.spawnersIn(x - r, y - r, x + r, y + r).filter((s) => s.def.id === kind);
    lairs.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    let killed = 0;
    for (const s of lairs) {
      if (killed >= n) break;
      this.put(s.x + 12.5, s.y + 0.5);
      for (let i = 0; i < 40 && !this.g.monsters.some((m) => !m.dead && m.def.id === kind); i++) this.tick();
      this.me((g) => {
        g.p.hp = g.stats.maxHp;
        for (const m of [...g.monsters]) if (!m.dead && m.def.id === kind && killed < n) (g.killMonster(m, refOf(g)), killed++);
      });
    }
    this.g.monsters.length = 0;
    return killed;
  }
  beast(kind: string): number {
    const [x, y] = this.me((g) => hauntsOf(g)[kind]);
    return this.hunt(kind, 1, x, y, 100);
  }

  /** The recipe's goods made at its station, `times` over, by the op. */
  craft(mat: string, times: number) {
    const rcp = RECIPES.find((x) => x.outMat?.id === mat && !x.patron)!;
    this.station(rcp.station);
    expect(this.op('craftStart', rcp.id, times)).toBeNull();
    for (let i = 0; i < 2000 && this.me((g) => g.action?.type === 'craft'); i++) this.tick();
  }

  /** A parcel of the town's own taken at Kit's and carried to `hub`. */
  haul(hub: string) {
    this.by('courier');
    this.second();
    expect(this.op('parcelTake', 0), `a bag for ${hub} waits`).toBeNull();
    expect(this.g.s.town!.parcels!.find((p) => p.to === hub), 'the town\'s own, no fee').toMatchObject({ by: TOWN_SENDER, gold: 0 });
    const post = townWire(this.g).posts!.find((p) => p[0] === hub)!;
    this.put(post[2], post[3]);
    this.g.monsters.length = 0;
    this.second();
  }

  private agent() {
    const a = this.g.s.agents[0];
    a.gold = 10_000;
    return a;
  }
  /** An adventurer's order on the book (their goods or gold are the test's to give). */
  order(side: 'buy' | 'sell', mat: string, price: number, qty: number) {
    const a = this.agent();
    if (side === 'buy') a.gold -= price * qty;
    placeOrder(this.g.s.market, this.g.settlement, this.g.now, a.id, side, mat, price, qty);
  }
  /** Buys `qty` that an adventurer offers on the Trading Post. */
  buy(mat: string, qty: number) {
    this.station('market');
    // (whoever bids that much already would have it at once: what the player buys must reach them)
    const m = this.g.s.market;
    m.orders = m.orders.filter((o) => o.mat !== mat || o.side !== 'buy' || o.price < 50);
    this.order('sell', mat, 50, qty);
    this.me((g) => void (g.p.gold = 10_000));
    expect(this.op('marketBuy', mat, 50, qty)).toBeNull();
  }
  /** One notice of the Contract Board answered: a patron's request, an adventurer's Need or a gear order. */
  notice(kind: 'request' | 'need' | 'gear') {
    const g = this.g;
    const id = 90_000 + Math.floor(g.s.time);
    const when = { postedAt: g.now, expiresAt: g.now + 3600 };
    this.station('contracts');
    if (kind === 'request') {
      this.give('log_oak', 3);
      g.s.contracts.open.push({ id, patron: 'wardens', mat: 'log_oak', qty: 3, gold: 20, skill: 'logging', xp: 30, ...when });
      expect(this.op('playerHandIn', id)).toBeNull();
    } else if (kind === 'need') {
      this.give('log_oak', 2);
      const a = this.agent();
      this.me((g) => void ensureNeeds(g.s).open.push({ id, kind: 'inputs', by: a.id, name: a.name, hub: NEED_HUB, mat: 'log_oak', qty: 2, why: 'a bench', pay0: 10, ...when }));
      expect(this.op('playerFill', id)).toBeNull();
    } else {
      this.me((g) => void g.giveItem(refOf(g), makeItem(new RNG(5), 'sword', 1, 10, 0)));
      (g.s.contracts.gear ??= []).push({ id, patron: 'wardens', base: 'sword', minIlvl: 1, minRarity: 0, gold: 30, skill: 'smithing', xp: 30, ...when });
      expect(this.op('playerGearHandIn', id)).toBeNull();
    }
  }
  /** A piece of gear in the bags, and the op on it at the Runestone Circle. */
  enchant(what: 'temper' | 'reforge' | 'inscribe' | 'ascend', done: () => boolean) {
    for (let k = 0; k < 20 && !done(); k++) {
      for (const m of ['mote_faint', 'mote_bright', 'mote_radiant']) this.give(m, 12);
      const slot = this.me((g) => {
        const item = makeItem(new RNG(100 + k), 'sword', 1, 10, what === 'inscribe' ? 1 : 2);
        if (what === 'inscribe') item.affixes = [];
        g.giveItem(refOf(g), item);
        return g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === item.uid);
      });
      this.station('runestone');
      // (an Ascend may fail: the runes fade, and it is tried again)
      expect(what === 'ascend' ? [null, 'said'] : [null]).toContain(this.op('playerEnchant', slot, what, 0));
      this.me((g) => void (g.p.inv[slot] = null));
    }
  }
}

interface Row {
  id: string;
  giver: PersonId;
  goals: string[];
  level: number;
  reward: QuestDef['reward'];
  slot?: Slot;
  card: CardId;
  /** In the bags before the quest is taken. */
  owned?: [mat: string, n: number][];
  /** Whatever stands before the offer is taken (a full mark, a beast down). */
  before?: (r: Realm) => void;
  /** Each step, with its index: what goes wrong there, then the real act. */
  steps: [at: number, run: (r: Realm) => void][];
}

const def = (id: string) => QUEST[id];
const miss = (id: string, i: number) => def(id).steps[i].miss!;
const otherParts = (p: Part) => PARTS.filter((x) => x !== p);

/** A gift to a keeper by their card: one short is refused, then all of them are taken. */
function handOver(r: Realm, id: string, who: PersonId, mat: string, n: number) {
  const i = r.s(id);
  const held = r.has(mat);
  r.drop(mat, held - (n - 1));
  expect(r.press(who), `${id}: one short`).toBe('refused');
  expect([r.s(id), r.has(mat)]).toEqual([i, n - 1]);
  r.give(mat, held - (n - 1));
  r.put(r.town.x, r.town.y + 40);
  expect(r.op('questHandOver', id), `${id}: from afar`).toBe('refused');
  const L = r.g.s.ledger.matOut!;
  const sunk = () => (L.quest ?? 0) + (L.marks ?? 0) + (L.pot ?? 0);
  const was = sunk();
  expect(r.press(who)).toBeNull();
  expect([r.has(mat), sunk() - was]).toEqual([held - n, MAT[mat].baseValue * n]);
}

const ROWS: Row[] = [
  {
    id: 'q_no_name',
    giver: 'courier',
    goals: ['cache'],
    level: 5,
    reward: { gold: 70, xp: [{ skill: 'herbalism', n: 150 }], chest: { small: true, slots: ['feet'] } },
    slot: 'feet',
    card: 'fingerpost',
    steps: [
      [0, (r) => {
        const m = miss('q_no_name', 0);
        const use = () => r.visit('gw_cache');
        hour('Dawn');
        r.refused('q_no_name', m.items, ['herb_dawnpetal'], use);
        r.give('herb_dawnpetal', 1);
        r.refused('q_no_name', m.items, ['herb_dawnpetal'], use);
        r.give('herb_dawnpetal', 1);
        for (const p of otherParts('Dawn')) (hour(p), r.refused('q_no_name', m.time, ['herb_dawnpetal'], use));
        hour('Dawn');
        r.refused('q_no_name', m.place, ['herb_dawnpetal'], () => r.visit('gw_cairn'));
        use();
        expect(r.has('herb_dawnpetal')).toBe(0);
      }],
      [1, (r) => {
        hour('Day');
        expect(r.press('courier')).toBeNull();
      }],
    ],
  },
  {
    id: 'q_old_patient',
    giver: 'apothecary',
    goals: ['brew'],
    level: 12,
    reward: { gold: 130, xp: [{ skill: 'alchemy', n: 300 }], chest: { small: true, slots: ['amulet'] } },
    slot: 'amulet',
    card: 'alembic_jar',
    steps: [
      [0, (r) => {
        const m = miss('q_old_patient', 0);
        const use = () => r.visit('gw_beetree');
        const tree = r.g.world.placeSpot!('gw_beetree', true)!;
        // nudge 2's way to it: south-west of town, among pines
        expect([tree.x < r.town.x, tree.y > r.town.y]).toEqual([true, true]);
        const big = (r.g.world as unknown as { big: { nodesIn(a: number, b: number, c: number, d: number): { def: { yields: string } }[] } }).big;
        expect(big.nodesIn(tree.x - 8, tree.y - 8, tree.x + 9, tree.y + 9).filter((n) => n.def.yields === 'log_pine').length).toBeGreaterThan(2);
        // no smoke, and the wrong hour: stung, the comb taken, the silk kept
        hour('Day');
        r.give('weaver_silk', 2);
        const max = r.me((g) => g.stats.maxHp);
        r.refused('q_old_patient', m.items, ['weaver_silk'], use);
        const hp = r.me((g) => g.p.hp);
        expect(hp).toBeLessThan(max * (1 - BEE_STING / 2));
        expect(hp).toBeGreaterThan(max * (1 - 1.5 * BEE_STING));
        // (a sting is never a death)
        r.g.s.time += 2 * 86_400;
        const p = r.g.world.placeSpot!('gw_beetree', true)!;
        r.put(p.x + 0.5, p.y + 1.5);
        r.me((g) => void (g.p.hp = 1));
        expect(r.o.host.intent(WICK, { t: 'use', x: p.x + 0.5, y: p.y + 0.5 })).toBeNull();
        r.tick();
        // (taken: stung again, and still standing)
        expect(r.me((g) => [g.p.hp >= 1, mine(g).places!.d.gw_beetree === realmDay(g.now)])).toEqual([true, true]);
        // (today's comb is gone: the click still answers, for the quest)
        r.give('weaver_silk', 1);
        for (const part of otherParts('Dusk')) (hour(part), r.refused('q_old_patient', m.time, ['weaver_silk'], use));
        hour('Dusk');
        r.refused('q_old_patient', m.place, ['weaver_silk'], () => r.visit('gw_cairn'));
        use();
        expect(r.has('weaver_silk')).toBe(0);
      }],
      [1, (r) => {
        hour('Day');
        expect(r.press('apothecary')).toBeNull();
      }],
    ],
  },
  {
    id: 'q_twenty_three',
    giver: 'innkeeper',
    goals: ['c10', 'cook'],
    level: 22,
    reward: { gold: 240, xp: [{ skill: 'cooking', n: 500 }], chest: { slots: ['ring'] }, title: 'Set a Place', keepsake: 'ks_spare_hook' },
    slot: 'ring',
    card: 'pot_slate',
    steps: [
      [0, (r) => {
        const id = 'q_twenty_three';
        const m = miss(id, 0);
        const goods = ['gift_toastcup', 'food_harvestpie'];
        const right = def(id).steps[0].goal as { extra: string };
        const answers = def(id).steps[0].choices!.map((c) => c.id);
        expect(answers).toHaveLength(4);
        const say = (c: string) => () => void expect(r.press('innkeeper', c)).toBeNull();
        hour('Night');
        r.refused(id, m.items, goods, say(right.extra));
        for (const one of goods) {
          r.give(one, 1);
          r.refused(id, m.some, goods, say(right.extra));
          r.drop(one);
        }
        for (const one of goods) r.give(one, 1);
        for (const wrong of answers.filter((c) => c !== right.extra)) r.refused(id, m.answer, goods, say(wrong));
        for (const part of ['Day', 'Dusk'] as const) (hour(part), r.refused(id, m.time, goods, say(right.extra)));
        hour('Night');
        r.put(r.town.x, r.town.y + 40);
        expect(r.op('townTalk', 'innkeeper', id, right.extra)).toBe('refused');
        say(right.extra)();
        expect(goods.map((x) => r.has(x))).toEqual([0, 0]);
      }],
    ],
  },
  {
    id: 'q_three_answers',
    giver: 'registrar',
    goals: ['disenchant'],
    level: 34,
    reward: { gold: 460, xp: [{ skill: 'enchanting', n: 900 }], chest: true, title: 'Asked and Answered', keepsake: 'ks_fourth_rubbing' },
    card: 'records_sign',
    steps: [
      [0, (r) => {
        const id = 'q_three_answers';
        const m = miss(id, 0);
        const motes = ['mote_faint', 'mote_bright', 'mote_radiant'];
        const use = () => r.useStation('runestone');
        r.refused(id, m.items, motes, use);
        for (let mask = 1; mask < 7; mask++) {
          motes.forEach((x, i) => mask & (1 << i) && r.give(x, 1));
          r.refused(id, m.some, motes, use);
          motes.forEach((x) => r.drop(x));
        }
        for (const x of motes) r.give(x, 1);
        // Pell's weighing tells a wrong place from the right one
        r.give('essence', 20);
        r.by('registrar');
        for (const [place, right] of [['Forge', 0], ['Runestone Circle', 1]] as const) {
          expect(r.op('weigh', id, place, '', '')).toBeNull();
          expect(r.me((g) => g.p.town!.weigh!.said)).toEqual([id, right, expect.any(Number)]);
        }
        // the wrong place is silent (no `guess` on a station)
        r.useStation('forge');
        expect([r.s(id), ...motes.map((x) => r.has(x))]).toEqual([0, 1, 1, 1]);
        hour('Night');
        use();
        expect(motes.map((x) => r.has(x))).toEqual([0, 0, 0]);
      }],
      [1, (r) => {
        const id = 'q_three_answers';
        for (const what of ['reforge', 'ascend', 'inscribe'] as const) {
          r.rewind(id, 1);
          r.enchant(what, () => r.s(id) === 2);
          expect(r.s(id), what).toBe(2);
        }
      }],
      [2, (r) => {
        // (Pell is indoors at Night)
        hour('Day');
        expect(r.press('registrar')).toBeNull();
      }],
    ],
  },
  {
    id: 'q_fair_day',
    giver: 'trader',
    goals: ['tan'],
    level: 10,
    reward: { gold: 220, xp: [{ skill: 'leatherwork', n: 400 }], chest: { small: true, slots: ['hands'] }, title: 'Fair Dealer' },
    slot: 'hands',
    card: 'market_sign',
    // (hides for the awnings, leather and pine owned before any step)
    owned: [['hide', 10]],
    steps: [
      [0, (r) => {
        const id = 'q_fair_day';
        r.tick(40);
        expect(r.s(id), 'hides already owned are not bought').toBe(0);
        // Gristlejaw is down before anybody asks
        expect(r.beast('gristlejaw')).toBe(1);
        expect(r.hunt('boar', 6, r.town.x, r.town.y)).toBe(6);
        expect(r.s(id), 'six boars').toBe(1);
        r.rewind(id, 0);
        r.buy('hide', 6);
      }],
      [1, (r) => {
        r.give('log_pine', 2);
        r.craft('leather_barktan', 2);
        expect(r.has('leather_barktan')).toBeGreaterThanOrEqual(4);
      }],
      [2, (r) => {
        const id = 'q_fair_day';
        // nobody bids at the price: the order rests on the book, through a restart, and counts when it fills
        r.station('market');
        expect(r.op('marketSell', 'leather_barktan', 500, 2)).toBeNull();
        r.tick(20);
        expect(r.s(id)).toBe(2);
        // (a buyer who takes what others ask less for first: hunters bring some leather to the book too)
        const cheaper = r.g.s.market.orders.reduce((s, o) => s + (o.mat === 'leather_barktan' && o.side === 'sell' && o.price < 500 ? o.qty : 0), 0);
        r.order('buy', 'leather_barktan', 500, 2 + cheaper);
      }],
      [3, (r) => {
        const id = 'q_fair_day';
        for (const kind of ['need', 'gear', 'request'] as const) {
          r.rewind(id, 3);
          r.notice(kind);
          expect(r.s(id), kind).toBe(4);
        }
      }],
      [4, (r) => {
        const id = 'q_fair_day';
        expect(r.beast('gristlejaw'), 'Gristlejaw is down').toBe(0);
        // the road: a bag of the town always waits
        r.me((g) => void (g.p.xp.combat = xpForLevel(10)));
        r.haul('sallowmere');
        expect(r.s(id), 'by road').toBe(5);
        // within the hour he is up again, and counts
        r.rewind(id, 4);
        r.g.s.time += 3600;
        expect(r.beast('gristlejaw')).toBe(1);
      }],
      [5, (r) => {
        const id = 'q_fair_day';
        const marks = () => (r.g.s.town ??= newTown()).marks.awnings;
        // whole awnings still take the goods
        marks().pts = 120;
        handOver(r, id, 'trader', 'hide', 10);
        expect([r.status(id), marks().pts]).toEqual(['ready', 120]);
        // (and ones that lack them write the name)
        r.rewind(id, 5);
        marks().pts = 40;
        r.give('hide', 10);
        expect(r.press('trader')).toBeNull();
        expect(marks().names.map(([n]) => n)).toContain('Wick');
      }],
    ],
  },
  {
    id: 'q_left_over',
    giver: 'vault_clerk',
    goals: ['firstcourse'],
    level: 18,
    reward: { gold: 400, xp: [{ skill: 'cultivation', n: 500 }, { skill: 'stonewright', n: 500 }], chest: true, title: 'Squared Away', keepsake: 'ks_closed_line' },
    card: 'vault_step',
    owned: [['crop_moonbarley', 6], ['blk_slate', 4]],
    steps: [
      [0, (r) => {
        r.haul('hollin_cross');
      }],
      [1, (r) => {
        const id = 'q_left_over';
        const big = (r.g.world as unknown as { big: { sitesIn(a: number, b: number, c: number, d: number): { id: string; kind: string; x: number; y: number }[] } }).big;
        const ruins = big.sitesIn(r.town.x - 400, r.town.y - 450, r.town.x + 400, r.town.y + 400).filter((s) => s.kind === 'ruin' && s.id.startsWith('A_'));
        expect(ruins.length, 'three ruins stand in the Vale').toBe(3);
        ruins.sort((a, b) => Math.hypot(a.x - r.town.x, a.y - r.town.y) - Math.hypot(b.x - r.town.x, b.y - r.town.y));
        // one picked over today: the step stays, and another answers it
        r.rewind(id, 0);
        r.click(ruins[0].x, ruins[0].y);
        r.rewind(id, 1);
        r.click(ruins[0].x, ruins[0].y);
        expect(r.s(id)).toBe(1);
        r.click(ruins[1].x, ruins[1].y);
        // (the Moonbarley was already theirs: that step is over as it begins)
        expect(r.s(id)).toBe(3);
      }],
      [3, (r) => {
        const id = 'q_left_over';
        const town = (r.g.s.town ??= newTown());
        town.pot.pts = POT_FULL;
        const L = r.g.s.ledger.matOut!;
        const pot = L.pot ?? 0;
        handOver(r, id, 'innkeeper', 'crop_moonbarley', 6);
        expect([r.s(id), town.pot.pts, L.pot ?? 0]).toEqual([4, POT_FULL, pot]);
        // (and one with room writes the name)
        r.rewind(id, 3);
        town.pot.pts = 0;
        r.give('crop_moonbarley', 6);
        expect(r.press('innkeeper')).toBeNull();
        expect(town.pot.by).toContain('Wick');
      }],
      [4, (r) => {
        r.station('yard');
        expect(r.op('deliverBlocks', 'wk_fen_footing', 4)).toBeNull();
        expect(r.has('blk_slate')).toBe(0);
      }],
      [5, (r) => {
        const id = 'q_left_over';
        for (const kind of ['request', 'gear'] as const) {
          r.notice(kind);
          expect(r.s(id), `${kind} is no Need`).toBe(5);
        }
        r.notice('need');
      }],
      [6, (r) => {
        const id = 'q_left_over';
        for (const part of ['Dawn', 'Day'] as const) (hour(part), r.refused(id, miss(id, 6)?.time, [], () => void r.press('vault_clerk')));
        hour('Dusk');
        expect(r.press('vault_clerk')).toBeNull();
      }],
    ],
  },
  {
    id: 'q_truer_note',
    giver: 'smith',
    goals: ['embers', 'disenchant'],
    level: 28,
    reward: { gold: 620, xp: [{ skill: 'smithing', n: 1200 }], chest: true, title: 'Good Ear', keepsake: 'ks_small_clapper' },
    card: 'bell_frame',
    owned: [['leather_miretan', 4], ['cinder', 4]],
    steps: [
      [0, (r) => {
        const id = 'q_truer_note';
        r.buy('ore_cobalt', 6);
        expect(r.s(id), 'bought').toBe(1);
        r.rewind(id, 0);
        r.drop('ore_cobalt');
        // mined in the Ashen Reach
        type Vein = { def: { id: string }; x: number; y: number };
        const big = (r.g.world as unknown as { big: { nodesIn(a: number, b: number, c: number, d: number): Vein[] } }).big;
        const veins = big.nodesIn(700, 750, 1100, 1000).filter((n) => n.def.id === 'rock_cobalt' && r.g.world.zoneAt(n.x, n.y) === 3);
        for (const n of veins) {
          if (r.s(id) !== 0) break;
          r.put(n.x + 0.5, n.y + 1.5);
          r.tick(3);
          r.g.monsters.length = 0;
          if (r.o.host.intent(WICK, { t: 'gather', x: n.x + 0.5, y: n.y + 0.5 })) continue;
          for (let i = 0; i < 600 && r.s(id) === 0 && r.me((g) => g.action?.type === 'gather'); i++) {
            r.g.monsters.length = 0;
            r.me((g) => void (g.p.hp = g.stats.maxHp));
            r.tick();
          }
        }
        expect(r.has('ore_cobalt')).toBeGreaterThanOrEqual(6);
      }],
      [1, (r) => {
        r.craft('bar_cobalt', 3);
        // Hackthorn is down before he is asked for
        expect(r.beast('hackthorn')).toBe(1);
      }],
      [2, (r) => {
        const id = 'q_truer_note';
        r.buy('hone_slate', 1);
        expect(r.s(id), 'bought').toBe(3);
        r.rewind(id, 2);
        r.give('blk_slate', 1);
        r.give('hide', 1);
        r.craft('hone_slate', 1);
      }],
      [3, (r) => {
        const id = 'q_truer_note';
        expect(r.beast('hackthorn'), 'Hackthorn is down').toBe(0);
        handOver(r, id, 'smith', 'leather_miretan', 4);
        expect(r.s(id)).toBe(4);
        r.rewind(id, 3);
        r.g.s.time += 3600;
        expect(r.beast('hackthorn')).toBe(1);
      }],
      [4, (r) => {
        const id = 'q_truer_note';
        handOver(r, id, 'smith', 'cinder', 4);
        expect(r.s(id), 'cinders').toBe(5);
        r.rewind(id, 4);
        r.give('sn_kilnglass', 1);
        expect(r.press('smith')).toBeNull();
        expect(r.has('sn_kilnglass')).toBe(0);
      }],
      [5, (r) => {
        r.enchant('temper', () => r.s('q_truer_note') === 6);
      }],
      [6, (r) => {
        const id = 'q_truer_note';
        const say = () => void r.press('smith');
        const bars = r.has('bar_cobalt');
        hour('Dusk');
        r.drop('bar_cobalt');
        r.refused(id, miss(id, 6).items, ['bar_cobalt'], say);
        r.give('bar_cobalt', 2);
        r.refused(id, miss(id, 6).items, ['bar_cobalt'], say);
        r.give('bar_cobalt', Math.max(1, bars - 2));
        const held = r.has('bar_cobalt');
        hour('Day');
        r.refused(id, miss(id, 6).time, ['bar_cobalt'], say);
        hour('Dusk');
        // by the bell
        r.by('smith');
        const bell = r.town.plan.props!.find((p) => p.id === 'bell')!.rect;
        expect(r.me((g) => Math.hypot(g.p.x - r.town.x - bell[0], g.p.y - r.town.y - bell[1]))).toBeLessThan(4);
        say();
        expect(r.has('bar_cobalt')).toBe(held - 3);
      }],
    ],
  },
  {
    id: 'q_tibs_list',
    giver: 'gate_wardens',
    goals: ['embers', 'c10'],
    level: 36,
    reward: { gold: 760, xp: [{ skill: 'alchemy', n: 1200 }], chest: { owed: true }, title: 'Seen It', keepsake: 'ks_tibs_pencil' },
    card: 'wardens_notice',
    owned: [['hone_slate', 2], ['gift_taper', 1]],
    steps: [
      [0, (r) => {
        const id = 'q_tibs_list';
        // (the forge's embers already read today, before the list asks for it)
        hour('Day');
        r.visit('ar_forge');
        expect(r.s(id)).toBe(0);
        r.buy('food_pike', 4);
        expect(r.s(id), 'bought').toBe(1);
        r.rewind(id, 0);
        r.give('fish_pike', 4);
        r.craft('food_pike', 4);
      }],
      [1, (r) => {
        r.haul('scorchwell');
      }],
      [2, (r) => {
        const id = 'q_tibs_list';
        expect(r.hunt('raider', 6, 900, 850)).toBe(6);
        expect(r.run(id).c).toBe(6);
        r.me((g) => g.playerDie('a test'));
        r.tick(200);
        expect([r.s(id), r.run(id).c], 'a death costs no progress').toEqual([2, 6]);
        expect(r.hunt('raider', 6, 900, 850)).toBe(6);
      }],
      [3, (r) => {
        expect(r.me((g) => mine(g).places!.d.ar_forge), 'read already today').toBe(realmDay(r.g.now));
        r.visit('ar_forge');
      }],
      [4, (r) => {
        const id = 'q_tibs_list';
        const big = (r.g.world as unknown as { big: { campsIn(a: number, b: number, c: number, d: number): { x: number; y: number; zone: number }[] } }).big;
        const spot = big.campsIn(780, 840, 940, 980).find((c) => c.zone === 3)!;
        const clear = (by: 'player' | 'others') => {
          r.put(spot.x + 12.5, spot.y + 0.5);
          const camp = () => r.g.world.camps.find((c) => c && c.x === spot.x && c.y === spot.y);
          const members = () => r.g.monsters.filter((m) => !m.dead && camp() && m.camp === camp()!.i);
          for (let i = 0; i < 80 && !members().length; i++) r.tick();
          const all = members();
          expect(all.length, 'the den is held').toBeGreaterThan(0);
          r.me((g) => {
            g.p.hp = g.stats.maxHp;
            const ref = by === 'player' ? refOf(g) : g.s.agents[0].id;
            for (const m of all) (m.contrib.clear(), m.contrib.set(ref, m.maxHp), g.killMonster(m, ref));
          });
        };
        expect(campActId(3)).toBe((def(id).steps[4].goal as { id: string }).id);
        clear('others');
        expect(r.s(id), 'cleared by others').toBe(4);
        r.g.s.time += CAMP_RESPAWN + CAMP_RESPAWN_JITTER + 1;
        clear('player');
      }],
      [5, (r) => {
        const id = 'q_tibs_list';
        // a brewer's two draughts, or (no brewer) the two hones owned since the start
        const hones = r.has('hone_slate');
        r.drop('hone_slate');
        r.give('pot_ward', 2);
        expect(r.press('gate_wardens')).toBeNull();
        expect([r.s(id), r.has('pot_ward')], 'draughts').toEqual([6, 0]);
        r.rewind(id, 5);
        r.give('hone_slate', hones);
        handOver(r, id, 'gate_wardens', 'hone_slate', 2);
      }],
      [6, (r) => {
        const id = 'q_tibs_list';
        for (const kind of ['need', 'gear', 'request'] as const) {
          r.rewind(id, 6);
          r.notice(kind);
          expect(r.s(id), kind).toBe(7);
        }
      }],
      [7, (r) => {
        const id = 'q_tibs_list';
        const say = () => void r.press('gate_wardens');
        // at Bridge Gate by day: they say where and when
        hour('Day');
        r.refused(id, miss(id, 7).time, ['gift_taper'], say);
        hour('Dusk');
        r.drop('gift_taper');
        r.refused(id, miss(id, 7).items, ['gift_taper'], say);
        r.give('gift_taper', 1);
        r.by('gate_wardens');
        const gate = r.town.plan.gates.find((g) => g.id === 'levels')!.at;
        expect(r.me((g) => Math.hypot(g.p.x - r.town.x - gate[0], g.p.y - r.town.y - gate[1]))).toBeLessThan(8);
        say();
        expect(r.has('gift_taper')).toBe(0);
      }],
    ],
  },
];

/** A character with what the quest asks for, its giver's earlier quests done (a card offers one at a time). */
function fit(g: Game, row: Row) {
  g.p.goalsDone = ['gear', ...row.goals];
  g.p.xp.combat = xpForLevel(row.level - 3);
  const earlier = { registrar: ['q_light_owed', 'q_light_kept'], gate_wardens: ['q_gate_sticks'] }[row.giver as 'registrar'];
  g.p.quests = earlier ? { ...newQuestSave(), d: [...earlier] } : undefined;
}

describe('offered by its giver only when its needs are met, and never in the solo game', () => {
  it.each(ROWS)('$id', (row) => {
    const g = peopled(0);
    g.wallClock = () => at('Day');
    const d = def(row.id);
    // (`gear` opens the Questbook: some rows name it, all need it)
    expect([d.giver, (d.needs?.goals ?? []).filter((x) => x !== 'gear').sort()]).toEqual([{ person: row.giver }, [...row.goals].sort()]);
    const offered = () => [questStatus(g, row.id), scrollsOf(g).has(row.giver), offer(g).some((x) => x.id === row.id)];
    fit(g, row);
    expect(offered()).toEqual(['available', true, true]);
    expect(questFor(g, row.giver)).toMatchObject({ id: row.id, acts: [{ op: 'questAccept', args: [row.id] }] });
    for (const goal of ['gear', ...row.goals]) {
      fit(g, row);
      g.p.goalsDone = g.p.goalsDone.filter((x) => x !== goal);
      if (goal === 'gear') g.p.quests = undefined;
      expect([questStatus(g, row.id), accept(g, row.id)], `without ${goal}`).toEqual(['locked', 'That quest is not on offer.']);
    }
    fit(g, row);
    g.p.xp.combat = xpForLevel(row.level - 3) - 1;
    expect(questStatus(g, row.id), 'under the level').toBe('locked');

    const solo = new Game(newGame('T', 4242), 4242);
    fit(solo, row);
    solo.p.xp.combat = xpForLevel(d.band[1]);
    expect([questStatus(solo, row.id), accept(solo, row.id), offer(solo).some((x) => x.id === row.id)]).toEqual(['locked', 'That quest is not on offer.', false]);
  });
});

describe('a riddle asks for exactly its facts', () => {
  it.each(ROWS.filter((r) => def(r.id).kind === 'riddle').map((r) => r.id))('%s', (id) => {
    const d = def(id);
    const st = d.steps[0];
    const asked = [
      ...(st.holding ?? []).map((h) => `item ${MAT[h.id].name}`),
      ...(st.when?.part ?? []).map((p) => `part ${p}`),
      ...(st.where?.site && PLACE[st.where.site] ? [`place ${PLACE[st.where.site].name}`] : st.where?.site === 'runestone' ? ['place Runestone Circle'] : []),
      ...(st.choices ?? []).filter((c) => c.id === (st.goal as { extra?: string }).extra).map((c) => `who ${c.label}`),
    ];
    expect(Object.keys(st.when ?? {}).filter((k) => k !== 'part')).toEqual([]);
    expect(asked.sort()).toEqual(d.facts!.map((f) => `${f.kind} ${f.v}`).sort());
  });
});

describe('each played from its offer to its claim, the realm saved and opened again at every step', () => {
  it.each(ROWS)('$id', async (row) => {
    const { id, giver, reward } = row;
    hour('Day');
    const r = await Realm.make();
    r.me((g) => {
      fit(g, row);
      g.p.xp.combat = xpForLevel(row.level + 4);
      for (const k of ['herbalism', 'alchemy', 'cooking', 'smithing', 'mining', 'stonewright', 'leatherwork', 'enchanting'] as SkillId[]) g.p.xp[k] = xpForLevel(50);
      g.p.inv.fill(null);
      for (const [mat, n] of row.owned ?? []) addMat(g.p.inv, mat, n);
    });
    r.tick(2);
    expect(r.press(giver)).toBeNull();
    expect([r.status(id), r.s(id)]).toEqual(['active', 0]);

    for (const [i, step] of row.steps) {
      await r.restart();
      expect([r.status(id), r.s(id)], `${id} at step ${i} after a restart`).toEqual(['active', i]);
      const gold = r.g.s.ledger.goldIn.quest ?? 0;
      step(r);
      expect(r.g.s.ledger.goldIn.quest ?? 0, `${id} step ${i} pays nothing itself`).toBe(gold);
      // Wilf and Tib have a line for each step done
      if (id === 'q_tibs_list' && r.s(id) < 8) expect(r.me((g) => questFacts(g, giver as SeatId))).toHaveProperty(`${id}_${r.s(id)}`);
    }

    await r.restart();
    expect(r.status(id)).toBe('ready');
    expect(def(id).reward).toEqual(reward);
    hour('Day');
    r.by(giver);
    const before = r.me((g) => ({ gold: g.p.gold, xp: { ...g.p.xp }, gear: new Set(g.p.inv.flatMap((e) => (e?.kind === 'item' ? [e.item.uid] : []))) }));
    expect(r.press(giver)).toBeNull();
    r.me((g) => {
      expect(g.p.gold - before.gold).toBe(reward.gold);
      for (const x of reward.xp ?? []) expect(g.p.xp[x.skill] - (before.xp[x.skill] ?? 0), x.skill).toBe(x.n);
      const chest = g.p.inv.flatMap((e) => (e?.kind === 'item' && !before.gear.has(e.item.uid) ? [e.item] : []));
      expect(chest).toHaveLength(1);
      if (row.slot) expect(BASE[chest[0].base].slot).toBe(row.slot);
      if (reward.title) expect(g.p.quests!.titles).toContain(reward.title);
      if (reward.keepsake) expect(keepsakeEarned(g.s, reward.keepsake)).toBe(true);
    });
    expect(['questClaim', 'questAccept'].map((op) => r.op(op, id))).toEqual(['refused', 'refused']);
    expect(r.me((g) => questFacts(g, giver as SeatId))).toHaveProperty(`${id}_done`);

    // the town writes the name, and the card shows it
    const written = () => {
      r.second();
      expect(r.g.s.town!.thanks![id]).toEqual({ n: 1, names: ['Wick'] });
      expect(townWire(r.g).thanks).toContainEqual([id, 1, ['Wick']]);
      expect(r.me((g) => cardPages(row.card, liveOf(g))).at(-1)).toMatchObject({ key: 'names', names: ['Wick'] });
    };
    written();
    await r.restart();
    expect(r.status(id)).toBe('done');
    written();
    await r.close();
  }, 60_000);
});

// RED as of T6. quests2.md §7 "Acceptance": "every wrong hour, goods or place gives its own line". These three steps have
// none of their own, and the runner's general line shows (quests.ts MISS_DEFAULT): §3 writes no sentence for them
// (src/data/questtown.ts says so at each).
it('the chains: every wrong hour and every empty hand has a line of its own', () => {
  const wanted = [
    ['q_left_over', 6, 'time'],
    ['q_truer_note', 6, 'time'],
    ['q_tibs_list', 7, 'items'],
  ] as const;
  expect(wanted.filter(([id, i, kind]) => !def(id).steps[i].miss?.[kind])).toEqual([]);
});
