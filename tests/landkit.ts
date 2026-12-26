// Two players side by side on the server's realm, for the quests round the walls: ops as the server runs them, the card's own
// buttons, clicks and gathering as intents. Not a test file. Call `realm('prefix')` once at the top of a test file, and mock
// BigWorld there as tests/questlands.test.ts does (vitest only hoists a mock out of the test file itself).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { SACK } from '../src/data/firstlands';
import { BASE } from '../src/data/items';
import { QUEST } from '../src/data/quests';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { WAYSIDERS, isWayside } from '../src/data/waysiders';
import { mine, refOf } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { knowsRecipe } from '../src/game/contracts';
import { keepsakeEarned } from '../src/game/homestead';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { newQuestSave, questStatus } from '../src/game/quests';
import { questFor } from '../src/game/townanswers/quests';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { at } from './questkit';
import { BRYN, WICK, as, open, type Opened } from './s36-kit';

let home = '';
const NAMES: Record<string, string> = { [WICK]: 'Wick', [BRYN]: 'Bryn' };
let wall = at('Day');
export const hour = (p: DayPart, days = 0) => void (wall = at(p) + days * DAY_CYCLE_MS);
export let o: Opened;

async function start() {
  o = await open(home);
  o.host.game.wallClock = () => wall;
  for (const pid of [WICK, BRYN]) await o.host.join(pid, NAMES[pid]);
}
export async function restart() {
  expect(o.errors).toEqual([]);
  await o.close();
  await start();
}
/** Opens the realm for this file, with both of them in it. */
export function realm(prefix: string) {
  beforeAll(async () => {
    home = mkdtempSync(join(tmpdir(), prefix));
    await start();
  }, 60_000);
  afterAll(async () => {
    await o?.close();
    rmSync(home, { recursive: true, force: true });
  });
}
export const tick = (n = 1) => {
  for (let i = 0; i < n; i++) o.host.tick();
};

/** One of the two, by what their page may ask of the realm. */
export class Hand {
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
  /** `times` of a good's plain recipe, or of the recipe `id`. */
  craft(mat: string, times: number, id?: string) {
    const rcp = id ? RECIPE[id] : RECIPES.find((x) => x.outMat?.id === mat && !x.patron)!;
    this.by(rcp.station === 'hearth' ? 'innkeeper' : 'gate_wardens');
    const s = o.host.game.world.stations.find((x) => x.id === rcp.station)!;
    this.put(s.x + 0.5, s.y + 0.5);
    tick();
    expect(this.op('craftStart', rcp.id, times).err).toBeNull();
    for (let i = 0; i < 3000 && this.me((g) => g.action?.type === 'craft'); i++) tick();
  }
  /** One unit cut (what luck adds is put away) from a node near the weir's bank, or anywhere the realm holds one awake; `from`: the good its node is known by. */
  gather(mat: string, from = mat) {
    const had = this.has(mat);
    const n = this.me((g) => {
      const list = g.world.nodes.filter((x) => x.def.yields === from && x.charges > 0 && x.respawnAt <= g.now);
      return list.sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y))[0];
    });
    expect(n, `${mat} grows near`).toBeTruthy();
    const spot = this.me((g) => g.world.approachTile(n.x, n.y, g.p.x, g.p.y))!;
    this.put(spot[0] + 0.5, spot[1] + 0.5);
    o.host.game.monsters.length = 0;
    expect(o.host.intent(this.pid, { t: 'gather', x: n.x, y: n.y })).toBeNull();
    for (let i = 0; i < 1500 && this.has(mat) === had; i++) tick();
    expect(this.has(mat)).toBeGreaterThan(had);
    // (a season's luck cuts a second one now and then, and which cut has it hangs on how fast the machine makes its chunks)
    this.me((g) => void removeMat(g.p.inv, mat, this.has(mat) - had - 1));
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
  /** `n` of a kind killed at their lairs, looked for round a place, as far as `reach` tiles off. */
  hunt(kind: string, n: number, round = 'fl_sack', reach = 120) {
    const { x, y } = this.me((g) => g.world.placeSpot!(round, true)!);
    const big = (o.host.game.world as unknown as { big: { spawnersIn(a: number, b: number, c: number, d: number): { def: { id: string }; x: number; y: number }[] } }).big;
    const lairs = big.spawnersIn(x - reach, y - reach, x + reach, y + reach).filter((s) => s.def.id === kind);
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
export const wick = new Hand(WICK);
export const bryn = new Hand(BRYN);
export const both = [wick, bryn];

/** A new character of `level` with these goals and quests behind them. */
export function fit(g: Game, id: string, level = QUEST[id].band[1]) {
  const { goals = [], quests = [], skill, skills = [], oneOf = [] } = QUEST[id].needs ?? {};
  g.p.goalsDone = [...goals];
  g.p.quests = quests.length ? { ...newQuestSave(), d: [...quests] } : undefined;
  // (the Questbook's own goal: only the early ones stand before it)
  if (!QUEST[id].early && !g.p.goalsDone.includes('gear')) g.p.goalsDone.push('gear');
  g.p.xp.combat = xpForLevel(level);
  for (const k of ['cooking', 'woodcraft', 'stonewright', 'mining'] as const) g.p.xp[k] = 0;
  for (const [k, lv] of [...(skill ? [skill] : []), ...skills, ...oneOf.slice(0, 1)] as [SkillId, number][]) g.p.xp[k] = xpForLevel(lv);
}
export function begin(id: string) {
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
export const steps = (id: string, w: number, b: number) => expect({ wick: wick.s(id), bryn: bryn.s(id) }, id).toEqual({ wick: w, bryn: b });

export function claims(id: string) {
  const { giver, reward } = QUEST[id];
  for (const h of both) {
    expect(h.status(id), id).toBe('ready');
    h.by((giver as { person: PersonId }).person);
    const before = h.me((g) => ({ gold: g.p.gold, xp: { ...g.p.xp }, gear: g.p.inv.filter((e) => e?.kind === 'item').length }));
    expect(h.press((giver as { person: PersonId }).person, id)).toBeNull();
    h.me((g) => {
      expect(g.p.gold - before.gold).toBeCloseTo(reward.gold ?? 0, 6);
      for (const x of reward.xp ?? []) expect(g.p.xp[x.skill] - (before.xp[x.skill] ?? 0), x.skill).toBe(x.n);
      const gear = g.p.inv.flatMap((e) => (e?.kind === 'item' ? [e.item] : []));
      expect(gear.length - before.gear).toBe(reward.chest ? 1 : 0);
      const slots = typeof reward.chest === 'object' ? reward.chest.slots : undefined;
      if (slots) expect(slots).toContain(BASE[gear.at(-1)!.base].slot);
      if (reward.title) expect(g.p.quests!.titles).toContain(reward.title);
      if (reward.teaches) expect(knowsRecipe(g, RECIPE[reward.teaches])).toBe(true);
      if (reward.keepsake) expect(keepsakeEarned(g.s, reward.keepsake)).toBe(true);
    });
    // (paid once)
    expect(['questClaim', 'questAccept'].map((op) => h.op(op, id).err)).toEqual(['refused', 'refused']);
    expect(h.status(id)).toBe('done');
  }
}
