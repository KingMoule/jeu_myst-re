import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';
import { SAVE_VERSION, type AgentState } from '../src/game/state';
import { MAT, MATERIALS, NODE_DEF, NODE_DEFS, UNDERCROFT_MATS } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { LATE_IDS } from '../src/data/aims';
import {
  AGENT_CURIO,
  ALL_LORES,
  COLLECTOR_SHARE,
  CURIO_CHANCE,
  CURIO_CHAT_GAP,
  CURIO_IDS,
  CURIO_PITY,
  LORES,
  LORE_AT,
  LORE_BY_CURIO,
  LORE_DOUBLE,
  LORE_RESPAWN,
  LORE_SKILLS,
  LORE_SPARE,
  LORE_SPEED,
  SET_SPEED,
  SET_XP,
  SHELF_SLOTS,
  isCurio,
} from '../src/data/lore';
import {
  agentBestCurio,
  agentHarvest,
  bestLoreRank,
  collectorPrice,
  completeSets,
  curioRoll,
  curioSalt,
  curioWants,
  ensureLore,
  loreBadge,
  loreCount,
  loreProgress,
  loreRuntime,
  loreTuning,
  playerHarvest,
  rankFor,
  sellToCollector,
  setComplete,
  setCurios,
  setOnShelf,
  shelfBlock,
  shelfSlots,
  takeFromShelf,
  type LoreSave,
} from '../src/game/lore';
import { addMat, countMat } from '../src/game/inventory';
import { GOALS, GOAL_ORDER } from '../src/game/goals';
import { findGoalTarget } from '../src/game/goalmarker';
import { visitLine, type HomesteadSave } from '../src/game/homestead';
import { trophyRows } from '../src/render/homestead';
import { loreTabHtml } from '../src/ui/lore';
import { RNG } from '../src/core/rng';
import { vendorFloor } from '../src/game/sim';
import type { GatherNode } from '../src/game/world';

const SEED = 2207;
const game = () => new Game(newGame('Lorekeeper', SEED), SEED);
const standAt = (g: Game, x: number, y: number) => {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
};
/** A pine the player can stand beside, and the player standing there. */
function atPine(g: Game, id = 'tree_pine'): GatherNode {
  const node = g.world.nodes.find((n) => n.def.id === id && g.world.approachTile(n.x, n.y, n.x, n.y + 1))!;
  const a = g.world.approachTile(node.x, node.y, node.x, node.y + 1)!;
  standAt(g, a[0], a[1]);
  return node;
}
/** Harvest a node `times` times through the real gather step; returns the charges spent. */
function harvest(g: Game, node: GatherNode, times: number): number {
  let n = 0;
  let spent = 0;
  const on = (k: string, s: string) => k === 'gather' && s === node.def.skill && n++;
  g.on('sfx', on);
  g.p.hp = 1e6;
  for (let i = 0; i < times * 60 && n < times; i++) {
    if (node.charges <= 0) node.charges = 6;
    if (g.action?.type !== 'gather') g.startGather(node);
    const before = node.charges;
    g.update(0.5);
    if (node.charges < before) spent += before - node.charges;
    // keep the bags from filling up
    if (g.freeSlots() < 4) g.p.inv = g.p.inv.map((e) => (e?.kind === 'mat' && !isCurio(e.id) ? null : e));
  }
  expect(n).toBe(times);
  return spent;
}
/** The croft claimed with a trophy wall of the given level, the player standing in its yard. */
function atCroft(g: Game, wall = 1) {
  const c = g.world.croft!;
  g.s.homestead = { at: 0, lv: { trophywall: wall }, store: {}, ready: {}, visits: 0 };
  standAt(g, c.bx + 4, c.by + 4);
}

describe('Gathering 2: lore and curios', () => {
  it('keeps discovery and unfinished ranks independent, without awarding anything on repeated views', () => {
    const g = game();
    const render = (view: 'started' | 'missing') => loreTabHtml(g, () => 't', view);
    expect(render('started')).toContain('No unfinished ranks');
    expect(g.p.lore).toBeUndefined();
    const lo = ensureLore(g.p);
    lo.n.tree_pine = 1;
    lo.found.push('cur_sapbeetle');
    const field = ALL_LORES.find(l => l.skill === 'cultivation')!;
    lo.n[field.node] = 1;
    const before = JSON.stringify(g.s);
    for (let i = 0; i < 10; i++) {
      const started = render('started');
      const missing = render('missing');
      expect(started).toContain('Pine lore');
      expect(started).toContain(field.name);
      expect(missing).not.toContain('Pine lore');
      expect(missing).toContain(field.name);
      expect(missing.match(/class="skill lore"/g)).toHaveLength(CURIO_IDS.length - 1);
    }
    expect(JSON.stringify(g.s)).toBe(before);
    lo.n.tree_pine = LORE_AT[LORE_AT.length - 1];
    lo.n[field.node] = 1e6;
    expect(render('started')).toContain('No unfinished ranks');
    expect(render('missing')).toContain(field.name);
    lo.found = [...CURIO_IDS];
    expect(render('missing')).toContain('Every curio found');
    expect(render('missing')).not.toContain('on the shelf');
  });

  it('gives every gathering node kind a lore and an original curio that is never an ingredient', () => {
    const gatherNodes = NODE_DEFS.filter((d) => LORE_SKILLS.includes(d.skill));
    expect(LORES.map((l) => l.node).sort()).toEqual(gatherNodes.map((d) => d.id).sort());
    // (Gathering 3 put the crops' and warrens' curios after these: tests/gathering3.test.ts)
    expect(new Set(LORES.map((l) => l.curio)).size).toBe(LORES.length);
    expect(CURIO_IDS.slice(0, LORES.length)).toEqual(LORES.map((l) => l.curio));
    for (const l of LORES) {
      const c = MAT[l.curio];
      expect(c, l.curio).toBeTruthy();
      expect(c.tier).toBe(NODE_DEF[l.node].tier);
      expect(c.heal ?? c.buff).toBeUndefined();
      expect(isCurio(l.curio)).toBe(true);
      expect(RECIPES.some((r) => r.inputs.some((i) => i.id === l.curio))).toBe(false);
      expect(l.name.endsWith('lore')).toBe(true);
    }
    // each trade has a row of four on the shelf, and the biggest wall holds them all
    for (const k of LORE_SKILLS) expect(setCurios(k)).toHaveLength(4);
    expect(SHELF_SLOTS[SHELF_SLOTS.length - 1]).toBe(CURIO_IDS.length);
    // ranks are readable and the perks modest
    expect(LORE_AT).toEqual([0, 30, 150, 500, 1500]);
    expect(LORE_SPEED).toBeLessThanOrEqual(8);
    expect(LORE_DOUBLE).toBeLessThanOrEqual(6);
    expect(LORE_SPARE).toBeLessThanOrEqual(0.12);
    expect(SET_SPEED + SET_XP).toBeLessThanOrEqual(12);
    // the curios come after every older good (the realm's starting price rolls stay as they were)
    const ids = MATERIALS.filter((m) => !UNDERCROFT_MATS.includes(m) && !LATE_IDS.includes(m.id)).map((m) => m.id); // (ML3's six goods came after all of these)
    expect(ids.slice(-CURIO_IDS.length)).toEqual(CURIO_IDS);
    expect(isCurio('log_pine')).toBe(false);
  });

  it('counts each harvest of a kind toward its lore and announces a rank', () => {
    const g = game();
    const node = atPine(g);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    expect(loreBadge(g, node.def)).toBe('Pine lore · Unversed · 0/30');
    expect(GOALS.find((x) => x.id === 'lore')!.check(g)).toBe(false);
    harvest(g, node, 31);
    // one per harvest, double harvests or not; other kinds untouched
    expect(loreCount(g.p, 'tree_pine')).toBe(31);
    expect(loreCount(g.p, 'tree_oak')).toBe(0);
    expect(rankFor(29)).toBe(0);
    expect(rankFor(30)).toBe(1);
    expect(rankFor(1499)).toBe(3);
    expect(rankFor(1e6)).toBe(4);
    expect(bestLoreRank(g.p)).toBe(1);
    expect(toasts.some((t) => t.includes('Pine lore: Acquainted'))).toBe(true);
    expect(g.chat.some((m) => m.text.includes('pine lore grows'))).toBe(true);
    expect(loreBadge(g, node.def)).toBe('Pine lore · Acquainted · 31/150');
    expect(loreProgress(90)).toEqual({ rank: 1, next: 150, pct: 0.5 });
    expect(loreProgress(2000)).toMatchObject({ rank: 4, next: null, pct: 1 });
    // a node the player cannot work yet says what it needs
    expect(loreBadge(g, NODE_DEF.tree_oak)).toBe('Oak Tree: needs Logging 15');
    // the guided goal is done
    expect(GOALS.find((x) => x.id === 'lore')!.check(g)).toBe(true);
  });

  it("applies each rank's perk to that kind only, and the action bar keeps its pace", () => {
    const g = game();
    const pine = NODE_DEF.tree_pine;
    expect(loreTuning(g.s, pine)).toEqual({ speed: 0, yieldPct: 0, spare: 0, respawnMul: 1, xpMul: 1 });
    const lo = ensureLore(g.p);
    const node = atPine(g);
    const t0 = g.playerGatherTime(node);
    lo.n.tree_pine = LORE_AT[1];
    expect(loreTuning(g.s, pine)).toEqual({ speed: LORE_SPEED, yieldPct: 0, spare: 0, respawnMul: 1, xpMul: 1 });
    expect(g.playerGatherTime(node)).toBeCloseTo((t0 * (1 + g.stats.gatherSpeed / 100)) / (1 + (g.stats.gatherSpeed + LORE_SPEED) / 100), 6);
    lo.n.tree_pine = LORE_AT[2];
    expect(loreTuning(g.s, pine).yieldPct).toBe(LORE_DOUBLE);
    lo.n.tree_pine = LORE_AT[3];
    expect(loreTuning(g.s, pine).spare).toBe(LORE_SPARE);
    lo.n.tree_pine = LORE_AT[4];
    expect(loreTuning(g.s, pine)).toEqual({ speed: LORE_SPEED, yieldPct: LORE_DOUBLE, spare: LORE_SPARE, respawnMul: LORE_RESPAWN, xpMul: 1 });
    expect(loreTuning(g.s, NODE_DEF.rock_copper)).toEqual({ speed: 0, yieldPct: 0, spare: 0, respawnMul: 1, xpMul: 1 });
  });

  it('spares the node now and then at Seasoned, and an exhausted node comes back sooner at Steeped', () => {
    const plain = game();
    const n0 = atPine(plain);
    expect(harvest(plain, n0, 60)).toBe(60);
    const g = game();
    const node = atPine(g);
    ensureLore(g.p).n.tree_pine = LORE_AT[4];
    const spent = harvest(g, node, 150);
    expect(spent).toBeLessThan(150);
    expect(spent).toBeGreaterThan(150 * (1 - 3 * LORE_SPARE));
    // exhaust it: the respawn is the usual roll times LORE_RESPAWN
    let worst = 0;
    for (let k = 0; k < 12; k++) {
      node.charges = 1;
      node.respawnAt = 0;
      harvest(g, node, 1);
      if (node.charges <= 0) worst = Math.max(worst, (node.respawnAt - g.now) / node.def.respawn);
      node.charges = 6;
    }
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThanOrEqual(1.3 * LORE_RESPAWN + 1e-9);
  });

  it('rolls curios deterministically, more often with rank, and never more than the pity apart', () => {
    const salt = 12345;
    expect(curioRoll(salt, 3, 777, 0, 0)).toBe(curioRoll(salt, 3, 777, 0, 0));
    for (const n of [1, 50, 9999]) expect(curioRoll(salt, 0, n, CURIO_PITY - 1, 0)).toBe(true);
    // the rate is the table's
    const rate = (rank: number) => {
      let hits = 0;
      for (let n = 1; n <= 200_000; n++) if (curioRoll(salt, 5, n, 0, rank)) hits++;
      return hits / 200_000;
    };
    const r0 = rate(0);
    const r4 = rate(4);
    expect(r0).toBeGreaterThan(CURIO_CHANCE[0] * 0.8);
    expect(r0).toBeLessThan(CURIO_CHANCE[0] * 1.2);
    expect(r4).toBeGreaterThan(r0 * 1.6);
    expect(CURIO_CHANCE).toEqual([...CURIO_CHANCE].sort((a, b) => a - b));
    // a long run with the bad-luck counter: no gap longer than the pity
    let dry = 0;
    let gap = 0;
    let finds = 0;
    for (let n = 1; n <= 50_000; n++) {
      if (curioRoll(salt, 7, n, dry, 0)) {
        finds++;
        dry = 0;
      } else gap = Math.max(gap, ++dry);
    }
    expect(gap).toBeLessThan(CURIO_PITY);
    expect(finds).toBeGreaterThan(50_000 / 400);
    // two characters do not share their luck
    const seq = (s: number) => Array.from({ length: 3000 }, (_, n) => +curioRoll(s, 0, n + 1, 0, 0)).join('');
    expect(seq(1)).not.toBe(seq(2));
  });

  it('turns up the curio on a harvest when the pity runs out, into the bags or the mailbox', () => {
    const g = game();
    const node = atPine(g);
    const lo = ensureLore(g.p);
    lo.dry.tree_pine = CURIO_PITY - 1;
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    const res = playerHarvest(g, node);
    expect(res.curio).toBe('cur_sapbeetle');
    expect(countMat(g.p.inv, 'cur_sapbeetle')).toBe(1);
    expect(lo.found).toEqual(['cur_sapbeetle']);
    expect(lo.dry.tree_pine).toBeUndefined();
    expect(toasts.some((t) => t.includes('Sapbound Beetle') && t.includes('first of its kind'))).toBe(true);
    expect(g.chat.some((m) => m.kind === 'loot' && m.text.includes('[Sapbound Beetle]'))).toBe(true);
    // the next harvest counts toward the next one
    playerHarvest(g, node);
    expect((lo.dry.tree_pine ?? 0) + countMat(g.p.inv, 'cur_sapbeetle')).toBeGreaterThanOrEqual(2);
    // full bags: the curio waits in the mailbox at the Trading Post
    g.p.inv = g.p.inv.map((_, i) => ({ kind: 'mat' as const, id: 'log_pine', qty: 1 + i }));
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'item', item: { ...g.p.equip.weapon!, uid: `x${i}` } };
    lo.dry.tree_pine = CURIO_PITY - 1;
    playerHarvest(g, node);
    expect(g.s.market.mailbox.mats.cur_sapbeetle).toBe(1);
    // every character's luck is their own
    const other = new Game(newGame('Other', SEED), SEED);
    other.p.created = g.p.created + 1;
    expect(curioSalt(other.p)).not.toBe(curioSalt(g.p));
  });

  it('sets curios on the shelf under the trophy wall; a full row speeds that trade', () => {
    const g = game();
    addMat(g.p.inv, 'cur_sapbeetle', 1);
    expect(shelfBlock(g, 'cur_sapbeetle')).toContain('Claim');
    expect(setOnShelf(g, 'cur_sapbeetle')).toBe(false);
    atCroft(g, 0);
    g.s.homestead!.lv = {};
    expect(shelfBlock(g, 'cur_sapbeetle')).toContain('trophy post');
    g.s.homestead!.lv.trophywall = 1;
    expect(shelfSlots(g.s)).toBe(SHELF_SLOTS[1]);
    expect(shelfBlock(g, 'log_pine')).toContain('Only curios');
    for (const id of CURIO_IDS) addMat(g.p.inv, id, 1);
    // the logging row: four curios, then the bonus
    const row = setCurios('logging');
    for (const id of row.slice(0, 3)) expect(setOnShelf(g, id)).toBe(true);
    expect(setComplete(g.s, 'logging')).toBe(false);
    expect(loreTuning(g.s, NODE_DEF.tree_pine).speed).toBe(0);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    expect(setOnShelf(g, row[3])).toBe(true);
    expect(setComplete(g.s, 'logging')).toBe(true);
    expect(toasts.some((t) => t.includes('Grain and Resin complete'))).toBe(true);
    expect(loreTuning(g.s, NODE_DEF.tree_iron)).toMatchObject({ speed: SET_SPEED, xpMul: 1 + SET_XP / 100 });
    expect(loreTuning(g.s, NODE_DEF.rock_copper).speed).toBe(0);
    // one of each; the bags give it up (the sapbound beetle: one went up, one is left)
    expect(countMat(g.p.inv, 'cur_sapbeetle')).toBe(1);
    expect(shelfBlock(g, 'cur_sapbeetle')).toContain('already');
    // eight on a trophy post
    for (const id of setCurios('mining')) expect(setOnShelf(g, id)).toBe(true);
    expect(shelfBlock(g, 'cur_holestone')).toContain('full');
    expect(setOnShelf(g, 'cur_holestone')).toBe(false);
    // a bigger wall holds every row
    g.s.homestead!.lv.trophywall = 3;
    for (const k of ['fishing', 'herbalism'] as const) for (const id of setCurios(k)) expect(setOnShelf(g, id)).toBe(true);
    expect(completeSets(g.s)).toEqual(LORE_SKILLS);
    expect(g.s.homestead!.shelf).toEqual(LORES.map((l) => l.curio));
    // taking one down breaks its row
    expect(takeFromShelf(g, 'cur_geode')).toBe(true);
    expect(setComplete(g.s, 'mining')).toBe(false);
    expect(countMat(g.p.inv, 'cur_geode')).toBe(1);
    // a curio kept in the storehouse goes up too
    removeAll(g, 'cur_geode');
    g.s.homestead!.store.cur_geode = 1;
    expect(setOnShelf(g, 'cur_geode')).toBe(true);
    expect(g.s.homestead!.store.cur_geode).toBeUndefined();
    // away from the croft nothing moves
    standAt(g, g.world.station('vendor').x, g.world.station('vendor').y);
    expect(takeFromShelf(g, 'cur_geode')).toBe(false);
    // visitors notice what is on it
    const lines = new Set<string>();
    for (let s = 1; s < 300; s++) lines.add(visitLine(g, new RNG(s)) ?? '');
    expect([...lines].some((l) => CURIO_IDS.some((id) => l.includes(MAT[id].name)))).toBe(true);
  });

  it('the collector at General Goods pays more than the counter, once per curio, into the ledger', () => {
    const g = game();
    addMat(g.p.inv, 'cur_geode', 3);
    addMat(g.p.inv, 'log_pine', 3);
    expect(sellToCollector(g, 'cur_geode')).toBe(0); // not at the shop
    const st = g.world.station('vendor');
    standAt(g, st.x, st.y);
    const gold = g.p.gold;
    const sales = g.p.stats.sales ?? 0;
    const price = collectorPrice('cur_geode');
    expect(price).toBe(Math.round(MAT.cur_geode.baseValue * COLLECTOR_SHARE));
    expect(price).toBeGreaterThan(g.matVendorPrice('cur_geode'));
    expect(price).toBeLessThan(MAT.cur_geode.baseValue);
    expect(sellToCollector(g, 'cur_geode', 1)).toBe(price);
    expect(g.p.gold).toBe(gold + price);
    expect(g.s.ledger.goldIn.collector).toBe(price);
    expect(g.p.stats.sales).toBe(sales + 1);
    expect(countMat(g.p.inv, 'cur_geode')).toBe(2);
    expect(sellToCollector(g, 'cur_geode', Infinity)).toBe(price * 2);
    for (let i = 0; i < 20; i++) expect(sellToCollector(g, 'cur_geode', Infinity)).toBe(0);
    expect(countMat(g.p.inv, 'cur_geode')).toBe(0);
    expect(g.p.gold).toBe(gold + price * 3);
    expect(sellToCollector(g, 'log_pine', 1)).toBe(0);
    expect(g.s.ledger.goldIn.collector).toBe(price * 3);
  });

  it('adventurers turn curios up too, keep one if they can afford it and sell the rest on the book', () => {
    const g = game();
    const a = g.s.agents.find((x) => x.online) ?? g.s.agents[0];
    a.online = true;
    const rt = loreRuntime(g);
    const pine = NODE_DEF.tree_pine;
    let finds = 0;
    for (let i = 0; i < 30_000; i++) finds += agentHarvest(g, a, pine, 1, false);
    expect(finds).toBeGreaterThan(30_000 * AGENT_CURIO * 0.5);
    expect(finds).toBeLessThan(30_000 * AGENT_CURIO * 1.6);
    expect(a.bag.cur_sapbeetle).toBe(finds);
    expect(a.deeds!.some((d) => d.text.includes('Sapbound Beetle'))).toBe(true);
    expect(rt.lines).toBe(0); // offline finds are only counted
    // live: at most one line per CURIO_CHAT_GAP, realm-wide
    a.lastChat = -1e9;
    let liveFinds = 0;
    for (let i = 0; i < 30_000; i++) liveFinds += agentHarvest(g, a, pine, 1, true);
    expect(liveFinds).toBeGreaterThan(1);
    expect(rt.lines).toBe(1);
    g.s.time += CURIO_CHAT_GAP + 1;
    a.lastChat = -1e9;
    for (let i = 0; i < 30_000; i++) agentHarvest(g, a, pine, 1, true);
    expect(rt.lines).toBe(2);
    // a whole offline step at once
    const b = { ...a, bag: {} as Record<string, number>, deeds: [] };
    let stepFinds = 0;
    for (let i = 0; i < 400; i++) stepFinds += agentHarvest(g, b as AgentState, NODE_DEF.rock_cobalt, 700, false);
    expect(stepFinds).toBeGreaterThan(400 * 0.2);
    expect(b.bag.cur_geode).toBe(stepFinds);
  });

  it('gatherers keep the curio of the node they know best; the rest goes to the Trading Post', () => {
    const g = game();
    const a = g.s.agents[0];
    const needs: Record<string, number> = {};
    a.personality = 'gatherer';
    a.xp.mining = 1e7;
    a.gold = 10;
    curioWants(a, needs);
    expect(needs).toEqual({});
    a.gold = 1000;
    expect(agentBestCurio(a)).toBe('cur_skyglass');
    curioWants(a, needs);
    expect(needs).toEqual({ cur_skyglass: 1 });
    a.personality = 'grinder';
    a.gold = 5000;
    const rich: Record<string, number> = {};
    curioWants(a, rich);
    expect(Object.keys(rich)).toHaveLength(1);
    expect(isCurio(Object.keys(rich)[0])).toBe(true);
    // a fighter with a spare geode lists it at what they believe it is worth
    const s = g.s.agents[1];
    s.personality = 'grinder';
    s.gold = 50;
    s.bag = { cur_geode: 1 };
    expect(s.beliefs.cur_geode).toBeGreaterThan(0);
    g.sim.tradeAtPost(s);
    expect(s.bag.cur_geode ?? 0).toBe(0);
    const listed = g.s.market.orders.some((o) => o.owner === s.id && o.side === 'sell' && o.mat === 'cur_geode');
    expect(listed || (g.s.market.history.cur_geode?.length ?? 0) > 0).toBe(true);
  });

  it('the realm finds and trades curios while the player is away', () => {
    const g = game();
    g.sim.catchUp(12 * 3600);
    expect(loreRuntime(g).finds).toBeGreaterThan(0);
    const held = g.s.agents.reduce((t, a) => t + CURIO_IDS.reduce((s, id) => s + (a.bag[id] ?? 0), 0), 0);
    const onBook = g.s.market.orders.filter((o) => isCurio(o.mat)).length;
    const traded = CURIO_IDS.filter((id) => (g.s.market.history[id]?.length ?? 0) > 0).length;
    expect(held + onBook + traded).toBeGreaterThan(0);
    // what nobody bids for goes to the collector, a trickle next to the counter
    expect(g.s.ledger.goldIn.collector ?? 0).toBeLessThan((g.s.ledger.goldIn.vendor ?? 0) * 0.02 + 1);
    // every price stays sane, and never under what the collector pays (no buying low on the book to sell to her)
    for (const id of CURIO_IDS)
      for (const a of g.s.agents) {
        expect(Number.isFinite(a.beliefs[id])).toBe(true);
        expect(a.beliefs[id]).toBeGreaterThanOrEqual(collectorPrice(id) * 0.95 - 1e-9);
        expect(a.beliefs[id]).toBeLessThanOrEqual(MAT[id].baseValue * 3 + 1e-9);
      }
    expect(vendorFloor('cur_sapbeetle')).toBe(collectorPrice('cur_sapbeetle'));
    expect(vendorFloor('log_pine')).toBe(Math.max(1, Math.floor(MAT.log_pine.baseValue * 0.35)));
  });

  it('saves lore and the shelf, loads old saves without them and repairs damaged ones', () => {
    expect(SAVE_VERSION).toBe(2); // (lore needed no bump of its own: 2 is the Questbook's)
    const g = game();
    const lo = ensureLore(g.p);
    lo.n.tree_pine = 42;
    lo.dry.tree_pine = 7;
    lo.found.push('cur_sapbeetle');
    atCroft(g, 2);
    g.s.homestead!.shelf = ['cur_sapbeetle', 'cur_geode'];
    const back = importSave(exportSave(g.s));
    expect(back.player.lore).toEqual({ n: { tree_pine: 42 }, dry: { tree_pine: 7 }, found: ['cur_sapbeetle'] });
    expect(back.homestead!.shelf).toEqual(['cur_sapbeetle', 'cur_geode']);
    // an old save (before Gathering 2): no lore, no shelf, no curio beliefs
    const old = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    delete old.player.lore;
    old.homestead = { at: 5, lv: { trophywall: 1 }, store: {}, ready: {}, visits: 3 };
    for (const a of old.agents) for (const id of CURIO_IDS) delete a.beliefs[id];
    const m = migrate(old);
    expect(m.player.lore).toBeUndefined();
    expect(m.homestead!.shelf).toBeUndefined();
    for (const a of m.agents) for (const id of CURIO_IDS) expect(a.beliefs[id]).toBe(MAT[id].baseValue);
    const og = new Game(m, SEED);
    expect(loreCount(og.p, 'tree_pine')).toBe(0);
    playerHarvest(og, atPine(og));
    expect(loreCount(og.p, 'tree_pine')).toBe(1);
    // damaged entries
    const bad = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad.player.lore = { n: { tree_pine: 40.7, nope: 3, rock_copper: 'x', fish_trout: -2 }, dry: { tree_pine: 1e9 }, found: ['cur_gall', 'fake', 'cur_gall', 7] };
    bad.homestead = { at: 0, lv: { trophywall: 1 }, store: {}, ready: {}, visits: 0, shelf: ['cur_gall', 'x', 'cur_gall', ...CURIO_IDS.slice().reverse()] };
    const r = migrate(bad);
    expect(r.player.lore).toEqual({ n: { tree_pine: 40 }, dry: { tree_pine: CURIO_PITY - 1 }, found: ['cur_gall'] } satisfies LoreSave);
    expect((r.homestead as HomesteadSave).shelf).toEqual(CURIO_IDS.slice(0, SHELF_SLOTS[1]));
    const worse = JSON.parse(JSON.stringify(newGame('Worse', SEED)));
    worse.player.lore = 'garbage';
    worse.homestead = { at: 0, lv: {}, store: {}, ready: {}, visits: 0, shelf: 'x' };
    const w = migrate(worse);
    expect(w.player.lore).toBeUndefined();
    expect((w.homestead as HomesteadSave).shelf).toBeUndefined();
  });

  it('draws the shelf on the trophy wall, shows lore in the panel and slots the goal after the planks', () => {
    const rect = (rows: string[]) => rows.every((r) => r.length === rows[0].length);
    for (const lv of [1, 2, 3]) {
      const plain = trophyRows(lv, ['tusk']);
      const empty = trophyRows(lv, ['tusk'], []);
      const full = trophyRows(lv, ['tusk'], CURIO_IDS);
      expect(rect(plain) && rect(empty) && rect(full), `wall ${lv}`).toBe(true);
      expect(plain.length).toBe(lv === 3 ? 28 : 22);
      expect(full.length).toBe(empty.length);
      // every curio's colour shows once it is up, and none while the shelf is empty
      const px = (rows: string[]) => rows.join('');
      for (const ch of '0123456789aijnuv') {
        expect(px(full).includes(ch), `wall ${lv} ${ch}`).toBe(true);
        expect(px(empty).includes(ch)).toBe(false);
      }
    }
    // the panel: a silhouette until found, then the curio
    const g = game();
    const before = loreTabHtml(g, () => 't');
    expect(before).toContain('Pine lore');
    expect(before).toContain('lore-unk');
    expect(before).toContain('0/4 on the shelf');
    ensureLore(g.p).found.push('cur_sapbeetle');
    ensureLore(g.p).n.tree_pine = 160;
    const after = loreTabHtml(g, () => 't');
    expect(after).toContain(MAT.cur_sapbeetle.icon);
    expect(after).toContain('Practised');
    // the goal: once the first half hour is behind them, pointing at a pine
    const order = GOAL_ORDER.map((x) => x.id);
    expect(order.indexOf('lore')).toBeGreaterThan(order.indexOf('seeds'));
    expect(GOALS.find((x) => x.id === 'lore')).toMatchObject({ requires: 'chop', after: 'seeds' });
    const t = findGoalTarget('lore', { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: [] });
    expect(t).toMatchObject({ kind: 'node', ref: 'tree_pine' });
    expect(LORE_BY_CURIO.cur_glassbell.node).toBe('herb_rimebell');
  });
});

function removeAll(g: Game, id: string) {
  g.p.inv = g.p.inv.map((e) => (e?.kind === 'mat' && e.id === id ? null : e));
}
