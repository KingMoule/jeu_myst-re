// QA, Kilncraft's second helping (docs/design/skills-next.md §6.1) played by a person, at home and on a host: a sinker
// from the clay to the last eel, the seedpot in and out of the Tilled Field, the dishes, full bags; nothing made of
// bought goods sells for more to the store.
import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MORE_IDS } from '../src/data/aims';
import { MAT } from '../src/data/items';
import { WARE } from '../src/data/kiln';
import { PLAYER_RECIPES } from '../src/data/recipes';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { blueWater } from '../src/game/aims';
import { growth } from '../src/game/farming';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { act } from '../src/game/ops';
import { newGame } from '../src/game/save';
import type { GatherNode } from '../src/game/world';
import { aimChipsHtml } from '../src/ui/ui';
import { as, open } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qaskills2-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** One player of one game, at home or on a host, by the same calls. */
interface Seat {
  g: Game;
  as<T>(fn: (g: Game) => T): T;
  op(name: string, ...args: unknown[]): unknown;
  gather(n: GatherNode): void;
  tick(): void;
  station(type: string): { x: number; y: number };
  said: string[];
}
const listen = (g: Game, said: string[]) => g.on('toast', (t: unknown) => said.push(typeof t === 'string' ? t : JSON.stringify(t)));

function solo(): Seat {
  const g = new Game(newGame('Angler', 1122), 1122);
  const said: string[] = [];
  listen(g, said);
  return {
    g, said,
    as: (fn) => fn(g),
    op: (name, ...args) => (act as (g: Game, n: string, ...a: unknown[]) => unknown)(g, name, ...args),
    gather: (n) => void (g.action = { type: 'gather', node: n, timer: 0 }),
    tick: () => g.update(0.05),
    station: (type) => g.world.station((type === 'kiln' ? 'yard' : type) as never), // (at home the Kiln stands in the mason's yard)
  };
}
async function hosted(): Promise<Seat & { close(): Promise<void> }> {
  const o = await open(join(root, 'host'));
  await o.host.join('p1', 'Angler');
  const g = o.host.game;
  const said: string[] = [];
  as(o.host, 'p1', (x) => listen(x, said));
  for (let i = 0; i < 60; i++) o.host.tick();
  return {
    g, said,
    as: (fn) => as(o.host, 'p1', fn),
    op: (name, ...args) => o.host.op('p1', name, args),
    gather: (n) => void expect(o.host.intent('p1', { t: 'gather', x: n.x, y: n.y })).toBeNull(),
    tick: () => void o.host.tick(),
    station: (type) => as(o.host, 'p1', (x) => (x.world.stationNear ? x.world.stationNear(type as never, x.p.x, x.p.y)! : x.world.station(type as never))),
    close: async () => (expect(o.errors).toEqual([]), await o.close()),
  };
}

function skill(s: Seat, lv: Partial<Record<SkillId, number>>) {
  s.as((g) => {
    for (const k in lv) g.p.xp[k as SkillId] = xpForLevel(lv[k as SkillId]!);
    g.p.inv.fill(null);
    g.recalc();
  });
}
const have = (s: Seat, id: string) => s.as((g) => countMat(g.p.inv, id));
const give = (s: Seat, id: string, n: number) => s.as((g) => expect(addMat(g.p.inv, id, n)).toBe(0));
const go = (s: Seat, at: { x: number; y: number }) => s.as((g) => ([g.p.x, g.p.y] = [at.x + 0.5, at.y + 0.5]));
/** Ticks until `done`, the player kept whole and the water full. */
function until(s: Seat, done: () => boolean, node?: GatherNode, most = 40_000) {
  for (let i = 0; i < most && !done(); i++) {
    s.as((g) => (g.p.hp = g.stats.maxHp));
    if (node) node.charges = 9;
    s.tick();
  }
  expect(done(), 'it came about').toBe(true);
}
function toShoal(s: Seat, blue: boolean): GatherNode {
  const n = s.as((g) => g.world.nodes.filter((x) => x.def.id === 'fish_minnow' && blueWater(g.world, x) === blue).sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y))[0]);
  const at = s.as((g) => g.world.approachTile(n.x, n.y, Math.floor(g.p.x), Math.floor(g.p.y)))!;
  go(s, { x: at[0], y: at[1] });
  return n;
}

function play(s: Seat, water: boolean) {
  skill(s, { fishing: 11, kilncraft: 10, cooking: 23, cultivation: 15 });

  // a sinker out of the fire (banked: no eyes needed)
  give(s, 'clay_red', 24);
  give(s, 'log_pine', 20);
  go(s, s.station('kiln'));
  s.op('kilnBank', 'ware_sinker');
  expect(have(s, 'clay_red'), 'the clay went in').toBe(16);
  s.as((g) => g.p.kiln!.b!.forEach((b) => (b[1] = Math.floor(g.now) - 1)));
  s.op('kilnDraw');
  const sinkers = have(s, 'ware_sinker');
  expect(sinkers).toBeGreaterThanOrEqual(8);

  // eel: asked for with none in the bags the chip is shut and says why; with some it bites, and the last one lost says so
  if (water) {
    const n = toShoal(s, false);
    s.as((g) => g.p.inv.fill(null));
    s.gather(n);
    until(s, () => s.as((g) => g.action?.type === 'gather'), n);
    expect(s.as(aimChipsHtml)).toMatch(/data-aim="fish_eel" disabled>.*wants a Clay Sinker/);
    s.op('setAim', 'fish_minnow', 'fish_eel');
    give(s, 'ware_sinker', 2);
    s.said.length = 0;
    const xp = s.as((g) => g.p.xp.fishing);
    until(s, () => {
      if (s.as((g) => g.action?.type !== 'gather') && have(s, 'ware_sinker')) s.gather(n);
      return !have(s, 'ware_sinker');
    }, n);
    expect(s.as((g) => g.p.xp.fishing)).toBeGreaterThan(xp);
    expect(have(s, 'fish_eel')).toBeGreaterThan(0);
    expect(s.said.join()).toContain('That was your last Clay Sinker');
    // it goes on with minnows by itself
    until(s, () => {
      if (s.as((g) => g.action?.type !== 'gather')) s.gather(n);
      return have(s, 'fish_minnow') > 0;
    }, n);

    // full bags: no catch, no sinker spent, and it is said
    s.as((g) => {
      g.stopAction();
      for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'mat', id: 'ore_iron', qty: 999 };
      g.p.inv[0] = { kind: 'mat', id: 'ware_sinker', qty: 5 };
    });
    s.said.length = 0;
    s.gather(n);
    until(s, () => s.said.join().includes('bags are full'), n);
    expect(have(s, 'ware_sinker')).toBe(5);
    expect(have(s, 'fish_eel')).toBe(0);
    s.as((g) => g.stopAction());
  }

  // the seedpot: refused away from the Tilled Field, kept then; there it goes in the ground with the seed
  s.as((g) => g.p.inv.fill(null));
  give(s, 'ware_seedpot', 2);
  give(s, 'seed_hearthroot', 4);
  const field = s.station('field');
  go(s, { x: field.x + 30, y: field.y });
  s.op('plant', 0, 'seed_hearthroot', true);
  expect([have(s, 'ware_seedpot'), have(s, 'seed_hearthroot')]).toEqual([2, 4]);
  go(s, field);
  s.op('plantAll', 'seed_hearthroot', true);
  expect(have(s, 'ware_seedpot')).toBe(0);
  const now = s.as((g) => g.p.plots!.filter(Boolean).map((p) => growth(p!, Date.now())));
  expect(now.filter((x) => x > 0.24 && x < 0.27)).toHaveLength(2);
  s.as((g) => (g.p.plots![0]!.at -= 0.76 * 600_000));
  s.op('harvest', 0);
  expect(have(s, 'crop_hearthroot')).toBeGreaterThanOrEqual(4);
  s.op('harvest', 1); // (not ripe yet)
  expect(s.as((g) => g.p.plots![1])).toBeTruthy();

  // the dishes
  s.as((g) => g.p.inv.fill(null));
  go(s, s.station('hearth'));
  for (const [id, out, n] of [['cook_eel', 'food_eelcrock', 3], ['cook_eelcrock', 'food_eelcrock', 5], ['cook_breambarley', 'food_breamcrock', 2], ['cook_breamcrock', 'food_breamcrock', 4]] as const) {
    s.as((g) => g.p.inv.fill(null));
    const r = PLAYER_RECIPES.find((x) => x.id === id)!;
    for (const i of r.inputs) give(s, i.id, i.qty);
    s.op('craftStart', id, 1);
    until(s, () => have(s, out) >= n, undefined, 4000);
    for (const i of r.inputs) expect(have(s, i.id), `${id} ${i.id}`).toBe(0);
  }
  // eaten
  s.as((g) => (g.p.hp = 1));
  s.op('eat', s.as((g) => g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'food_breamcrock')));
  expect(s.as((g) => g.p.hp === g.stats.maxHp)).toBe(true);
  expect(have(s, 'food_breamcrock')).toBe(3);
}

describe('the second helping, by hand', () => {
  it('at home', () => play(solo(), true), 240_000);
  it('on a host', async () => {
    const s = await hosted();
    try {
      play(s, true);
    } finally {
      await s.close();
    }
  }, 300_000);
});

describe('no money from the store', () => {
  it('a new row sold to the store never pays for what went in, even at the bottom of the book', () => {
    const store = (id: string) => Math.max(1, Math.floor(MAT[id].baseValue * 0.35));
    for (const r of PLAYER_RECIPES.filter((x) => MORE_IDS.includes(x.outMat?.id ?? '') || x.inputs.some((i) => MORE_IDS.includes(i.id)))) {
      const worth = r.inputs.reduce((n, i) => n + i.qty * MAT[i.id].baseValue, 0);
      expect(store(r.outMat!.id) * r.outMat!.qty, r.id).toBeLessThan(worth);
      console.log(r.id, 'in at worth', worth, 'in at the store\'s price', r.inputs.reduce((n, i) => n + i.qty * store(i.id), 0), 'out to the store', store(r.outMat!.id) * r.outMat!.qty, 'out at worth', r.outMat!.qty * MAT[r.outMat!.id].baseValue);
    }
    for (const id of ['ware_sinker', 'ware_seedpot', 'ware_crock_stone']) {
      const clay = WARE[id].clay.reduce((n, c) => n + c.qty * store(c.id), 0);
      console.log(id, 'clay at store', clay, 'batch of 10 to the store', 10 * store(id), 'at worth', 10 * MAT[id].baseValue);
    }
  });
});
