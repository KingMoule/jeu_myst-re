// The first lands' quests (docs/design/first-lands.md §4, ticket J), each played from its offer to its claim on the server's
// realm by two players side by side: ops as the server runs them, the card's own buttons, clicks and gathering as
// intents. In the middle of each one of them leaves, the realm is saved and opened again, and they come back. The hour is
// set by hand; players are put where they must be. No sentence is written here: the lines are the quest's own.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FIRST_LAND, SACK } from '../src/data/firstlands';
import { BASE, MAT } from '../src/data/items';
import { PLACE } from '../src/data/places';
import { LAND_QUESTS } from '../src/data/questlands';
import { QUEST } from '../src/data/quests';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { WAYSIDERS, isWayside } from '../src/data/waysiders';
import { mine, refOf } from '../src/game/actor';
import { sackRun } from '../src/game/firstlands/sack';
import { Game } from '../src/game/game';
import { keepsakeEarned } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { bookOpen, newQuestSave, offer, questStatus } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { questFor } from '../src/game/townanswers/quests';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { at } from './questkit';
import { BRYN, WICK, as, open, type Opened } from './s36-kit';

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

const home = mkdtempSync(join(tmpdir(), 'hm-ql-'));
const NAMES: Record<string, string> = { [WICK]: 'Wick', [BRYN]: 'Bryn' };
let wall = at('Day');
const hour = (p: DayPart, days = 0) => void (wall = at(p) + days * DAY_CYCLE_MS);
let o: Opened;

async function start() {
  o = await open(home);
  o.host.game.wallClock = () => wall;
  for (const pid of [WICK, BRYN]) await o.host.join(pid, NAMES[pid]);
}
async function restart() {
  expect(o.errors).toEqual([]);
  await o.close();
  await start();
}
beforeAll(start, 60_000);
afterAll(async () => {
  await o?.close();
  rmSync(home, { recursive: true, force: true });
});
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) o.host.tick();
};

/** One of the two, by what their page may ask of the realm. */
class Hand {
  constructor(readonly pid: string) {}
  me<T>(fn: (g: Game) => T): T {
    return as(o.host, this.pid, fn);
  }
  op(name: string, ...args: unknown[]) {
    return o.host.op(this.pid, name, args);
  }
  has(mat: string) {
    return this.me((g) => countMat(g.p.inv, mat));
  }
  give(mat: string, n: number) {
    this.me((g) => void addMat(g.p.inv, mat, n));
  }
  status(id: string) {
    return this.me((g) => questStatus(g, id));
  }
  s(id: string) {
    return this.me((g) => g.p.quests?.a[id]?.s);
  }
  put(x: number, y: number) {
    this.me((g) => {
      [g.p.x, g.p.y] = [x, y];
      g.p.hp = g.stats.maxHp;
      g.path = [];
      g.action = null;
    });
  }
  /** Beside a person: a resident at their counter, one of the three where they stand. */
  by(who: PersonId) {
    const t = o.host.game.world.towns![0];
    const bodies = PERSON[who]?.bodies ?? WAYSIDERS[who as 'cutter'].bodies;
    const find = () => this.me((g) => bodies.map((b) => g.residentAt(b.key)).find((x) => x));
    if (isWayside(who)) {
      const { by } = WAYSIDERS[who];
      const p = by ? this.me((g) => g.world.placeSpot!(by, true)!) : t;
      this.put(p.x + 0.5, p.y + (by ? 1.5 : 38.5));
      tick(3);
    } else {
      this.put(t.x + t.plan.arrive[0] + 0.5, t.y + t.plan.arrive[1] + 0.5);
      const at = () => o.host.game.world.stations.find((s) => s.id === PERSON[who].station && Math.hypot(s.x - t.x, s.y - t.y) < 60);
      for (let i = 0; i < 60 && !at(); i++) tick();
      this.put(at()!.x + 0.5, at()!.y + 0.5);
      tick();
    }
    const where = find();
    expect(where, `${who} is out of doors`).toBeTruthy();
    this.put(where!.x, where!.y);
  }
  /** The first button about the quest on a person's card. */
  press(who: PersonId, id: string) {
    this.by(who);
    const act = this.me((g) => questFor(g, who))?.acts.find((a) => a.args?.includes(id));
    expect(act, `${who} has a button for ${id}`).toBeTruthy();
    return this.op(act!.op, ...(act!.args ?? [])).err;
  }
  /** The click on a place, from beside it. */
  visit(place: string) {
    const p = this.me((g) => g.world.placeSpot!(place, true)!);
    this.put(p.x + 0.5, p.y + 1.5);
    for (let i = 0; i < 60 && !o.host.game.world.places.some((s) => s.id === place); i++) tick();
    o.host.game.monsters.length = 0;
    expect(o.host.intent(this.pid, { t: 'use', x: p.x + 0.5, y: p.y + 0.5 })).toBeNull();
    tick(10);
  }
  /** A button of a place's card, from beside it. */
  land(place: string, act: string) {
    const p = this.me((g) => g.world.placeSpot!(place, true)!);
    this.put(p.x + 0.5, p.y + 1.5);
    tick();
    return this.op('landAct', place, act);
  }
  craft(mat: string, times: number) {
    const rcp = RECIPES.find((x) => x.outMat?.id === mat && !x.patron)!;
    this.by(rcp.station === 'hearth' ? 'innkeeper' : 'gate_wardens');
    const s = o.host.game.world.stations.find((x) => x.id === rcp.station)!;
    this.put(s.x + 0.5, s.y + 0.5);
    tick();
    expect(this.op('craftStart', rcp.id, times).err).toBeNull();
    for (let i = 0; i < 3000 && this.me((g) => g.action?.type === 'craft'); i++) tick();
  }
  /** One unit cut from a node near the weir's bank, or anywhere the realm holds one awake. */
  gather(mat: string) {
    const had = this.has(mat);
    const n = this.me((g) => {
      const list = g.world.nodes.filter((x) => x.def.yields === mat && x.charges > 0 && x.respawnAt <= g.now);
      return list.sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y))[0];
    });
    expect(n, `${mat} grows near`).toBeTruthy();
    const spot = this.me((g) => g.world.approachTile(n.x, n.y, g.p.x, g.p.y))!;
    this.put(spot[0] + 0.5, spot[1] + 0.5);
    o.host.game.monsters.length = 0;
    expect(o.host.intent(this.pid, { t: 'gather', x: n.x, y: n.y })).toBeNull();
    for (let i = 0; i < 1500 && this.has(mat) === had; i++) tick();
    expect(this.has(mat)).toBeGreaterThan(had);
    this.put(spot[0] + 0.5, spot[1] + 0.5);
  }
  /** `n` clean swings at the sack: in while the ring shows, a step out as it lands. `lazy`: this one stays in. */
  swings(n: number, lazy = false) {
    const p = this.me((g) => g.world.placeSpot!('fl_sack', true)!);
    for (let i = 0; i < n; i++) {
      const hit = (Math.floor(wall / (SACK.every * 1000)) + 1) * SACK.every * 1000;
      wall = hit - 300;
      this.put(p.x + 0.5, p.y + 1.5);
      tick();
      if (!lazy) this.put(p.x + 0.5, p.y + 3.3);
      wall = hit + 50;
      tick();
      wall = hit + SACK.graceMs + 60;
      tick();
    }
  }
  hunt(kind: string, n: number) {
    const { x, y } = this.me((g) => g.world.placeSpot!('fl_sack', true)!);
    const big = (o.host.game.world as unknown as { big: { spawnersIn(a: number, b: number, c: number, d: number): { def: { id: string }; x: number; y: number }[] } }).big;
    const lairs = big.spawnersIn(x - 120, y - 120, x + 120, y + 120).filter((s) => s.def.id === kind);
    let killed = 0;
    for (const s of lairs) {
      if (killed >= n) break;
      this.put(s.x + 12.5, s.y + 0.5);
      for (let i = 0; i < 40 && !o.host.game.monsters.some((m) => !m.dead && m.def.id === kind); i++) tick();
      this.me((g) => {
        g.p.hp = g.stats.maxHp;
        for (const m of [...g.monsters]) if (!m.dead && m.def.id === kind && killed < n) (g.killMonster(m, refOf(g)), killed++);
      });
    }
    o.host.game.monsters.length = 0;
    return killed;
  }
}
const wick = new Hand(WICK);
const bryn = new Hand(BRYN);
const both = [wick, bryn];

/** A new character of `level` with these goals and quests behind them. */
function fit(g: Game, id: string, level = QUEST[id].band[1]) {
  const { goals = [], quests = [] } = QUEST[id].needs ?? {};
  g.p.goalsDone = [...goals];
  g.p.quests = quests.length ? { ...newQuestSave(), d: [...quests] } : undefined;
  if (quests.length && !g.p.goalsDone.includes('gear')) g.p.goalsDone.push('gear');
  g.p.xp.combat = xpForLevel(level);
  for (const k of ['cooking', 'woodcraft', 'stonewright', 'mining'] as const) g.p.xp[k] = 0;
}
function begin(id: string) {
  hour('Day');
  for (const h of both) {
    h.me((g) => {
      fit(g, id);
      g.p.inv.fill(null);
      delete mine(g).places;
    });
    const giver = (QUEST[id].giver as { person: PersonId }).person;
    expect([h.status(id), h.press(giver, id), h.s(id)], `${id} is taken`).toEqual(['available', null, 0]);
  }
}
/** The step a hand is at, in words that say who and what when it is not so. */
const steps = (id: string, w: number, b: number) => expect({ wick: wick.s(id), bryn: bryn.s(id) }, id).toEqual({ wick: w, bryn: b });

function claims(id: string) {
  const { giver, reward } = QUEST[id];
  for (const h of both) {
    expect(h.status(id), id).toBe('ready');
    h.by((giver as { person: PersonId }).person);
    const before = h.me((g) => ({ gold: g.p.gold, xp: { ...g.p.xp }, gear: g.p.inv.filter((e) => e?.kind === 'item').length }));
    expect(h.press((giver as { person: PersonId }).person, id)).toBeNull();
    h.me((g) => {
      expect(g.p.gold - before.gold).toBe(reward.gold);
      for (const x of reward.xp ?? []) expect(g.p.xp[x.skill] - (before.xp[x.skill] ?? 0), x.skill).toBe(x.n);
      const gear = g.p.inv.flatMap((e) => (e?.kind === 'item' ? [e.item] : []));
      expect(gear.length - before.gear).toBe(reward.chest ? 1 : 0);
      const slots = typeof reward.chest === 'object' ? reward.chest.slots : undefined;
      if (slots) expect(slots).toContain(BASE[gear.at(-1)!.base].slot);
      if (reward.title) expect(g.p.quests!.titles).toContain(reward.title);
      if (reward.keepsake) expect(keepsakeEarned(g.s, reward.keepsake)).toBe(true);
    });
    // (paid once)
    expect(['questClaim', 'questAccept'].map((op) => h.op(op, id).err)).toEqual(['refused', 'refused']);
    expect(h.status(id)).toBe('done');
  }
}

describe('who may take them', () => {
  it.each(LAND_QUESTS.map((d) => d.id))('%s: refused without any one of its needs, and in the solo game', (id) => {
    const d = QUEST[id];
    const { goals = [], quests = [] } = d.needs ?? {};
    const refused = (why: string) => {
      expect([wick.status(id), wick.op('questAccept', id).err, wick.me((g) => offer(g).some((x) => x.id === id))], why).toEqual(['locked', 'refused', false]);
    };
    for (const goal of goals) (wick.me((g) => (fit(g, id), (g.p.goalsDone = g.p.goalsDone.filter((x) => x !== goal)))), refused(`without ${goal}`));
    for (const q of quests) (wick.me((g) => (fit(g, id), (g.p.quests!.d = g.p.quests!.d.filter((x) => x !== q)))), refused(`without ${q}`));
    if (d.band[0] > 3) (wick.me((g) => fit(g, id, d.band[0] - 4)), refused('under the level'));
    // an early one before the Questbook's goal, the riddle only after it
    if (!d.early) (wick.me((g) => (fit(g, id), (g.p.goalsDone = [...goals], (g.p.quests = undefined)))), refused('the book shut'));
    wick.me((g) => fit(g, id));
    expect([wick.status(id), wick.me(bookOpen)]).toEqual(['available', !d.early]);

    const solo = new Game(newGame('T', 4242), 4242);
    fit(solo, id);
    expect([questStatus(solo, id), offer(solo).some((x) => x.id === id)]).toEqual(['locked', false]);
  });
});

describe('played whole, by two', () => {
  it('Wood for a Cold Morning', async () => {
    const id = 'q_cold_morning';
    begin(id);
    // nothing of the quest opens a window: the book alone is open now
    expect(wick.me(bookOpen)).toBe(true);
    for (const h of both) h.give('log_pine', 9);
    expect(wick.land('fl_gauge', 'load10')).toMatchObject({ err: 'refused', msg: expect.stringMatching(/ten/) });
    expect(wick.has('log_pine')).toBe(9);
    for (const h of both) h.give('log_pine', 5);
    expect(wick.land('fl_gauge', 'load10').err).toBeNull();
    steps(id, 1, 0);
    wick.craft('plank_pine', 1);
    // Bryn is there for the first load, and away while Wick goes on
    expect(bryn.land('fl_gauge', 'load10').err).toBeNull();
    steps(id, 1, 1);
    await o.host.leave(BRYN);
    wick.craft('plank_pine', 1);
    expect(wick.s(id)).toBe(2);
    await restart();
    steps(id, 2, 1);
    expect([bryn.has('log_pine'), wick.has('log_pine')]).toEqual([4, 0]);
    bryn.craft('plank_pine', 2);
    expect(wick.press('innkeeper', id)).toBeNull();
    // (one plank short: nothing is taken)
    bryn.me((g) => {
      g.p.inv.fill(null);
      addMat(g.p.inv, 'plank_pine', 1);
    });
    expect([bryn.press('innkeeper', id), bryn.has('plank_pine'), bryn.s(id)]).toEqual(['refused', 1, 2]);
    bryn.give('plank_pine', 1);
    expect([bryn.press('innkeeper', id), bryn.has('plank_pine'), wick.has('plank_pine')]).toEqual([null, 0, 0]);
    steps(id, 3, 3);
    hour('Night'); // (she has a lantern)
    for (const h of both) expect(h.press('cutter', id)).toBeNull();
    claims(id);
  }, 60_000);

  it('What the Weir Keeps', async () => {
    const id = 'q_what_weir_keeps';
    begin(id);
    expect(wick.land('fl_weir', 'stone')).toMatchObject({ err: 'refused', msg: expect.stringMatching(/Fieldstone/) });
    for (const h of both) h.gather('st_fieldstone');
    steps(id, 1, 1);
    for (const h of both) expect([h.land('fl_weir', 'stone').err, h.has('st_fieldstone')]).toEqual([null, 0]);
    steps(id, 2, 2);
    expect(wick.land('fl_weir', 'lift')).toMatchObject({ err: 'refused', msg: expect.stringMatching(/Dawn/) });
    await o.host.leave(BRYN);
    // a Dawn passes before the step comes round: lifted then, it counts for nothing, and a second stone is asked for
    hour('Day', 1);
    const fish = wick.has('fish_minnow');
    expect([wick.land('fl_weir', 'lift').err, wick.has('fish_minnow') - fish, wick.s(id)]).toEqual([null, 4, 2]);
    wick.craft('food_minnow', 4);
    expect([wick.s(id), wick.press('gate_wardens', id), wick.s(id)]).toEqual([3, null, 4]);
    expect(wick.land('fl_weir', 'lift')).toMatchObject({ err: 'refused' });
    wick.give('st_fieldstone', 1);
    expect(wick.land('fl_weir', 'stone').err).toBeNull();
    await restart();
    steps(id, 4, 2);
    // Bryn's stone held through his absence: he lifts when his step comes, fish and all
    bryn.give('fish_minnow', 4);
    bryn.craft('food_minnow', 4);
    expect([bryn.press('gate_wardens', id), bryn.has('food_minnow')]).toEqual([null, 2]);
    expect([bryn.land('fl_weir', 'lift').err, bryn.has('fish_minnow')]).toEqual([null, 4]);
    // (the same realm day, and the quest's own lift is free)
    hour('Dawn', 2);
    expect(wick.land('fl_weir', 'lift').err).toBeNull();
    claims(id);
  }, 60_000);

  it('Three Clean', async () => {
    const id = 'q_three_clean';
    begin(id);
    for (const h of both) {
      h.visit('fl_sack');
      expect([h.me(sackRun), h.s(id)], 'stepping up is no swing').toEqual([0, 0]);
      h.swings(2);
      h.swings(1, true);
      expect([h.me(sackRun), h.s(id)], 'a hit costs the count').toEqual([0, 0]);
      h.swings(3);
      expect([h.me(sackRun), h.s(id)]).toEqual([3, 1]);
      h.put(0, 0);
      h.put(h.me((g) => g.world.placeSpot!('fl_sack', true)!.x) + 12.5, h.me((g) => g.world.placeSpot!('fl_sack', true)!.y));
      tick();
    }
    expect(wick.hunt('bramblekite', 4)).toBe(4);
    steps(id, 2, 1);
    expect(bryn.hunt('bramblekite', 2)).toBe(2);
    await o.host.leave(BRYN);
    await restart();
    expect(bryn.me((g) => g.p.quests!.a[id])).toMatchObject({ s: 1, c: 2 });
    expect(bryn.hunt('bramblekite', 2)).toBe(2);
    for (const h of both) {
      h.me((g) => g.p.inv.forEach((e, i) => void (e?.kind === 'mat' && e.id === 'kite_pinion' && (g.p.inv[i] = null))));
      h.give('kite_pinion', 1);
      tick(60);
      expect(h.s(id), 'one pinion is not two').toBe(2);
      h.give('kite_pinion', 1);
      tick(60);
      expect([h.s(id), h.has('kite_pinion')], 'shown, not taken').toEqual([3, 2]);
      h.visit('fl_sack');
      h.swings(5);
      expect(h.s(id)).toBe(3);
      h.swings(1);
      expect(h.s(id)).toBe(4);
      expect(h.press('sparrer', id)).toBeNull();
    }
    claims(id);
  }, 60_000);

  it('One Button Short: by its clue alone', async () => {
    const id = 'q_button_short';
    const d = QUEST[id];
    begin(id);
    for (const h of both) h.me((g) => void (mine(g).places = { seen: ['gw_lookout', 'gw_cairn', 'gw_cache'], found: ['gw_lookout', 'gw_cairn', 'gw_cache'], d: {}, stones: 0 }));
    // what a player has: the clue's phrases, and what the places and the people say of themselves
    const known = { gw_lookout: /climb and look out/, gw_cairn: /lay a stone/, gw_cache: /wedged inside/ } as const;
    const phrase = { gw_lookout: 'climbed up to see the view', gw_cairn: 'left the road a stone', gw_cache: 'hid where a poacher would' };
    for (const [site, says] of Object.entries(known)) {
      expect(PLACE[site].hint).toMatch(says);
      expect(d.clue).toContain(phrase[site as keyof typeof phrase]);
    }
    expect(d.clue).toContain('minds a gate, and has company');
    expect(PERSON.gate_wardens).toMatchObject({ trade: expect.stringMatching(/warden/) });
    const heard: string[] = [];
    o.host.game.on('toast', (t: string) => heard.push(t));
    const wrong = (h: Hand, i: number, fn: () => void) => {
      heard.length = 0;
      fn();
      expect(h.s(id), `step ${i} stands`).toBe(i);
      expect(heard, `step ${i} says why`).toContain(d.steps[i].miss!.place);
    };
    // out of order, then in it: every wrong place has a word, none a cost
    wrong(wick, 0, () => wick.visit('gw_cache'));
    wick.visit('gw_lookout');
    wrong(wick, 1, () => wick.visit('gw_lookout'));
    wick.visit('gw_cairn');
    bryn.visit('gw_lookout');
    steps(id, 2, 1);
    await o.host.leave(BRYN);
    wick.visit('gw_cache'); // (long empty)
    await restart();
    steps(id, 3, 1);
    o.host.game.on('toast', (t: string) => heard.push(t));
    // whose coat: anybody may be asked
    wrong(wick, 3, () => expect(wick.press('innkeeper', id)).toBeDefined());
    wrong(wick, 3, () => expect(wick.press('cutter', id)).toBeDefined());
    expect([wick.press('gate_wardens', id), wick.status(id)]).toEqual([null, 'ready']);
    // the cairn counts for one who laid his stone today
    bryn.visit('gw_cairn');
    expect(bryn.s(id)).toBe(2);
    bryn.visit('gw_cache');
    expect(bryn.press('gate_wardens', id)).toBeNull();
    claims(id);
  }, 60_000);
});

it('no quest of these names a place, a good or a person that does not exist', () => {
  for (const d of LAND_QUESTS)
    for (const st of d.steps) {
      const c = st.goal as { act?: string; id?: string; have?: string; extra?: string };
      const id = c.id ?? c.have!;
      expect(c.act === 'use' ? FIRST_LAND[id] ?? PLACE[id] : c.act === 'talk' ? PERSON[id as PersonId] ?? WAYSIDERS[id as 'cutter'] : c.act === 'kill' ? true : MAT[id], `${d.id}: ${id}`).toBeTruthy();
    }
});
