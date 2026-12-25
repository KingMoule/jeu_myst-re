// S3.5b: the solo croft never changes (docs/design/server-s3.md "Build plan S3.5b" §1). The v1 fixture (a real save) is loaded and
// played through every rule the step touches: the claim, every structure, upgrade and decoration, the storehouse, the rack, the
// hearth, the garden, the hive, the coop, the stall (live sales, seed swaps, sales and swaps while away and their reports), visitors
// with their gifts, a guest for the night, admirers, a grower's round, the wall and its swap, the curio shelf, an absence, a reload.
// Pinned by what the script printed before the first S3.5b edit (f850961). SCRIPT is always checked; LIVE (S35B_LIVE=1 only: any
// later ticket that touches the sim moves it) is the whole save and every line after a day away and ten live minutes. A failure on
// this branch means solo changed: never re-pin to pass. S35B_LOG=<file> writes the lines: diff two of them.
import './before-works2'; // the pins are older than the season's work
import './before-book'; // the pins are older than the item book
import './before-ml3'; // the pins are older than ML3 slice 2
import './before-t4'; // and older than Bounties 4 and Chat 8
import './before-ml4'; // and older than ML4 (the works that take fittings)
import './before-beasts'; // and older than the beasts' revised tables
import './before-walks'; // and older than the first walks (haunts that changed places, a goal)
import './before-talk'; // and older than the talk's third round
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { DECORS, KEEPSAKES, STRUCTS, UPGRADES } from '../src/data/homestead';
import { CURIO_IDS } from '../src/data/lore';
import { NODE_DEFS } from '../src/data/items';
import { QUESTS } from '../src/data/quests';
import { adjustBond, affinity } from '../src/game/bonds';
import { croftWalkRuntime, growerRound, seedSwap } from '../src/game/croftguests';
import { Game } from '../src/game/game';
import * as H from '../src/game/homestead';
import { addMat } from '../src/game/inventory';
import * as L from '../src/game/lore';
import { migrate, saveJson, unpackSave } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { coarse, pinNumbers, pinZone } from './tzpin';

const FIXED = 1797000000000;
const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');
/**
 * The keepsakes the script earns: not those of the residents' quests (B2-14, quests2.md), which the solo croft can never earn. With
 * them claimed here the wall's swap would take another piece than the one pinned; without, the old pin still holds.
 */
const SOLO_KEEPSAKES = KEEPSAKES.filter((k) => QUESTS.some((q) => q.id === k.quest && !('person' in q.giver)));
let clock = FIXED;

function start(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3513);
  g.r = new RNG(3513);
  g.wallClock = () => clock;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string; kind: string; color?: string }) => log.push(`${m.kind}|${m.from}|${m.text}|${m.color ?? ''}`));
  g.on('toast', (t: string, c?: string) => log.push(`!${t}|${c ?? ''}`));
  const q = g.sim.queueLine.bind(g.sim);
  g.sim.queueLine = ((...a: Parameters<typeof q>) => (log.push(`queue|${a[0]}|${a[1]}|${a[3] ?? ''}`), q(...a))) as typeof g.sim.queueLine;
  return g;
}

/** Adventurer `i`, online for good and idle at (x, y), with this purse, these goods and this opinion of the player. */
function pick(g: Game, i: number, x: number, y: number, bond: number, bag: Record<string, number> = {}): AgentState {
  const a = g.s.agents[i];
  Object.assign(a, { online: true, hp: 1e4, toggleAt: g.now + 9e7, quitAt: g.now + 9e8, gold: 5000, x, y, giftAt: 0, task: { kind: 'idle', until: g.now + 5000 } });
  Object.assign(a.bag, bag);
  adjustBond(a, 'player', -affinity(a, 'player'));
  adjustBond(a, 'player', bond);
  return a;
}

function play(log: string[]): Game {
  clock = FIXED;
  let g = start(migrate(JSON.parse(unpackSave(packed))), log);
  const note = (what: string, v: unknown) => log.push(`${what}=${JSON.stringify(v)}`);
  const c = g.world.croft!;
  const home = () => ((g.p.x = c.gx + 0.5), (g.p.y = c.gy + 0.5), (g.path = []));
  const croft = (what: string) => note(what, [g.s.homestead, Math.round(g.p.gold * 100), g.p.inv, H.homeLevel(g.s), g.stats]);
  const bags = (goods: Record<string, number>) => {
    g.p.inv = g.p.inv.map(() => null);
    for (const [id, n] of Object.entries(goods)) addMat(g.p.inv, id, n);
  };
  g.p.gold = 100;
  if (!g.p.goalsDone.includes('c10')) g.p.goalsDone.push('c10');
  for (const k of ['cultivation', 'cooking', 'woodworking', 'smithing', 'talismanry']) (g.p.xp as Record<string, number>)[k] = 4e5;
  g.p.x = c.gx + 30;
  note('far', [H.claimCroft(g), H.build(g, 'cottage'), H.homefire(g), H.storeAll(g), L.setOnShelf(g, CURIO_IDS[0])]);
  home();
  note('poor', H.claimCroft(g));
  g.p.gold = 90000;
  note('claim', [H.claimCroft(g), H.claimCroft(g)]);

  // every structure to the top, from the bags, then from the storehouse
  for (const s of STRUCTS)
    for (const lv of s.levels) {
      if (g.s.homestead!.lv.storehouse) for (const m of lv.mats) g.s.homestead!.store[m.id] = m.qty;
      else bags(Object.fromEntries(lv.mats.map((m) => [m.id, m.qty])));
      note(s.id, [H.buildBlock(g, s.id), H.build(g, s.id)]);
      g.p.gold = 90000;
    }
  g.s.homestead!.store = {};
  croft('raised');
  bags({ log_pine: 300, ore_copper: 40, fish_minnow: 30, [CURIO_IDS[0]]: 2 });
  note('store', [H.storeMat(g, 'log_pine', 120), H.storeAll(g), H.takeMat(g, 'log_pine', 7), H.takeMat(g, 'log_pine'), H.storeKinds(g)]);
  croft('stored');
  bags({ fish_minnow: 30, fish_trout: 6 });
  note('hang', [H.hangBlock(g, 'fish_minnow'), H.hangRack(g, 'fish_minnow'), H.rackView(g), H.hangRack(g, 'fish_trout')]);
  clock += 3 * 3600_000;
  note('smoked', [H.rackView(g), H.takeDown(g, clock)]);
  clock += 9 * 3600_000;
  note('post', H.sendToPost(g));
  g.p.hp = 1;
  note('rest', [H.homefire(g), H.homefire(g), H.homeRestMul(g)]);

  // the yard: beds, hive, coop, upgrades, decorations
  for (const u of [...UPGRADES]) {
    bags(Object.fromEntries(u.mats.map((m) => [m.id, m.qty])));
    note(u.id, [H.upgradeBlock(g, u.id), H.buildUpgrade(g, u.id)]);
  }
  for (let k = 0; k < 2; k++) {
    bags({ plank_pine: 90, plank_oak: 90, herb_dawnpetal: 90, crop_hearthroot: 90, seed_hearthroot: 30, bar_copper: 50, bar_iron: 50, hide: 90 });
    g.p.gold = 90000;
    note('yard', [H.hiveBlock(g), H.setupHive(g), H.coopBlock(g), H.buildCoop(g)]);
  }
  note('sow', [H.sowBed(g, 0, 'seed_hearthroot'), H.sowAll(g, 'seed_hearthroot'), H.gardenView(g)]);
  for (const u of [...UPGRADES]) {
    bags(Object.fromEntries(u.mats.map((m) => [m.id, m.qty])));
    note(u.id, H.buildUpgrade(g, u.id));
  }
  DECORS.slice(0, 5).forEach((d, i) => {
    bags(Object.fromEntries((d.mats ?? []).map((m: { id: string; qty: number }) => [m.id, m.qty])));
    note(d.id, [H.decorBlock(g, d.id, i), H.placeDecor(g, d.id, i), H.moveDecor(g, i, 5)]);
  });
  clock += 40 * 3600_000;
  bags({});
  note('reap', [H.gardenView(g), H.harvestBed(g, 0), H.harvestGarden(g), H.hiveView(g), H.takeHoney(g), H.coopView(g), H.collectEggs(g)]);
  croft('yard');

  // the wall and the shelf
  Object.assign(g.p.stats, { rifts: 1, worldBosses: 2, camps: 3, eliteKills: 12, kills: 2000, bestDrop: 4 });
  g.p.deepest = 12;
  (g.p as { quests?: { d: string[] } }).quests?.d.push(...SOLO_KEEPSAKES.map((k) => k.quest).filter((q) => !g.p.quests!.d.includes(q)));
  g.recalc();
  const wall = () => H.mountedTrophies(g.s).map((t) => t.id);
  note('wall', [wall(), H.wallSlots(g.s), H.trophyEarned(g.s, 'tusk')]);
  g.s.places!.found.push('gw_den');
  const spare = H.pieceEarned(g.s, 'tusk') ? [...SOLO_KEEPSAKES].reverse().find((k) => !wall().includes(k.id))?.id : undefined;
  note('swap', [spare, spare && H.swapMount(g, wall()[1], spare), wall(), g.stats.xpGain]);
  for (const id of L.setCurios('logging')) addMat(g.p.inv, id, 1);
  note('shelf', [L.setCurios('logging').map((id) => L.setOnShelf(g, id)), L.shelfBlock(g, CURIO_IDS[0]), L.completeSets(g.s), L.loreTuning(g.s, NODE_DEFS.find((n) => n.skill === 'logging')!), L.takeFromShelf(g, L.setCurios('logging')[0]), L.shelfSlots(g.s)]);
  note('goals', (g.checkGoals(), g.p.goalsDone));
  croft('hung');

  // the stall: live sales, a swap, a grower's round; admirers; visitors with their gifts; a guest for the night
  bags({ crop_hearthroot: 60 });
  note('stall', [H.stockStall(g, 'crop_hearthroot'), H.setStallPrice(g, 1), H.stallSuggest(g, 'crop_hearthroot')]);
  const by = [2, 3, 4, 5].map((i) => pick(g, i, c.gx + 0.5 + i, c.gy + 2.5, 45, { log_pine: 30, ore_copper: 30, seed_hearthroot: 3 }));
  for (const a of by) a.beliefs.crop_hearthroot = 9;
  note('sale', [H.stallSale(g, by[0], g.r, true), seedSwap(g, by[1], true)]);
  const rt = H.homeRuntime(g);
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) {
      g.s.time += 5;
      H.homesteadSimTick(g);
      if (i % 4 === 0 && g.s.homestead!.stall) g.s.homestead!.stall.n = 40;
    }
  };
  tick(200);
  croft('sold');
  note('round', growerRound(g, by[2], 600));
  const visit = (a: AgentState) => {
    a.task = { kind: 'idle', ref: H.HOME_REF, until: g.now + 300 };
    a.x = c.bx + 5.5;
    a.y = c.by + 5.5;
    const art = (g.sim as unknown as { runtime(a: AgentState): { path: [number, number][]; think: number } }).runtime(a);
    for (let i = 0; i < 40 && a.task.ref === H.HOME_REF; i++) {
      art.think = 0;
      g.s.time += 3;
      if (art.path.length) ((a.x = art.path.at(-1)![0] + 0.5), (a.y = art.path.at(-1)![1] + 0.5), (art.path = []));
      H.homeVisitAct(g, a);
      note('v', [H.homeDoing(g, a), Math.round(a.task.until - g.now)]);
      H.homesteadSimTick(g);
    }
  };
  clock = Math.floor(clock / 86400_000) * 86400_000;
  for (let i = 0; i < 288 && !H.isNight(clock); i++) clock += 300_000; // (the light of the day, whatever its length)
  for (let k = 0; k < 6; k++) visit(by[k % 4]);
  note('guest', H.croftGuest(g));
  g.s.time += 40000;
  H.homesteadSimTick(g);
  croft('visited');
  note('rt', [rt.sent, rt.arrivals, rt.gifts, rt.r.state, croftWalkRuntime(g).r.state]);

  // away: sales, swaps, visits and admirers counted, told once back; a reload
  g.s.homestead!.stall = { id: 'crop_hearthroot', n: 60, price: 1 };
  for (const a of g.s.agents) (a.beliefs.crop_hearthroot = 9), (a.gold += 50);
  g.sim.catchUp(6 * 3600, { step: 300 });
  H.homesteadSimTick(g);
  croft('away');
  g = start(migrate(JSON.parse(saveJson(g.s))), log);
  for (let i = 0; i < 40; i++) g.update(0.5);
  croft('reloaded');
  note('sent', H.homeRuntime(g).r.state);
  return g;
}

let rnd = 12345;
beforeAll(() => {
  vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
  pinZone();
  pinNumbers();
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('S3.5b the solo croft keeps its bytes', () => {
  it('a scripted session over the whole croft: the same state and the same lines as before', { timeout: 60_000 }, () => {
    rnd = 12345;
    const log: string[] = [];
    const g = play(log);
    if (process.env.S35B_LOG) writeFileSync(process.env.S35B_LOG, log.join('\n'));
    for (const k of ['claim=[true,false]', 'your gate stall', 'left ', 'passers-by bought', 'growers swapped']) expect(log.some((l) => l.includes(k)), k).toBe(true);
    expect(g.s.homestead!.guests).toBeGreaterThan(0);
    expect(g.s.homestead!.admired).toBeGreaterThan(0);
    expect(sha1(coarse([g.s.homestead, g.p.gold, g.p.inv, g.p.xp, g.p.stats, g.p.goalsDone, log]))).toBe('c95bea0da49154e3c6bf5eba7b844b815cee0bf0');
  });

  it.runIf(process.env.S35B_LIVE)('a day away and ten live minutes: the same save, the same lines (S35B_LIVE=1)', { timeout: 300_000 }, () => {
    rnd = 12345;
    const log: string[] = [];
    const g = play(log);
    g.s.homestead!.stall = { id: 'crop_hearthroot', n: 90, price: 1 };
    g.sim.catchUp(24 * 3600);
    H.homeRuntime(g).nextAt = g.now + 5;
    for (let i = 0; i < 6000; i++) g.update(0.1);
    expect(sha1(coarse([JSON.parse(saveJson(g.s)), log]))).toBe('a836c0121c723b0c9c387d14b6886863a9d181f0');
  });
});
