import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { CARAVAN_COLOR, CARAVAN_LINES, CARAVAN_NAME, CARAVAN_ROUTE, plural } from '../data/caravans';
import { MAT } from '../data/items';
import { ZONES, monsterStats } from '../data/monsters';
import { bestAsk, placeOrder, type Settlement } from './market';
import { free } from './hunters';
import type { Game, Monster } from './game';
import type { AgentState } from './state';
import { MAP_W, T, type World } from './world';

/**
 * Trade caravans: on a realm schedule (one per slot of world time, jittered like the world bosses) an ox-drawn wagon
 * musters at the town gate, buys a little cargo off the Trading Post, then rolls out along a road to the far end of a
 * wild zone and back. Monsters of the zones it crosses are drawn to it and a couple of raider packs fall on it on the
 * way. Whoever walks beside it when it rolls back through the gate shares the guards' pay (gold scaled to the zone,
 * plus a few goods of that zone). If its health runs out it is plundered: crates of goods spill on the road.
 *
 * Runtime only: nothing is saved (a save made mid-trip simply has no caravan; the schedule cursor restarts from the
 * current slot). Offline catch-up skips the trips. Gold: guards' pay is a faucet (ledger `caravan`), the cargo bought
 * at the gate pays sellers new gold (ledger `caravan trade`) and the goods leave the realm with the wagon.
 */

/** One caravan per slot of world time; the muster is jittered inside the slot. */
export const CV_SLOT = 1800;
export const CV_JITTER = 420;
/** Seconds the wagon waits at the gate for guards before rolling out. */
export const CV_MUSTER = 40;
/** Seconds it trades at the far end of the road before turning back. */
export const CV_TRADE = 10;
/** Tiles per second. */
export const CV_SPEED = 1.3;
/** Agent task ref marking "guarding the caravan" (task kind stays 'fight'). */
export const CARAVAN_REF = 'caravan';
/** Tiles from the wagon within which a guard counts as escorting at the arrival. */
export const ESCORT_RANGE = 9;
const MAX_ESCORTS = 5;
/** Path fractions (out leg) where a raider pack waits, and the return leg's one. */
const AMBUSH_OUT = [0.45, 0.85];
const AMBUSH_BACK = [0.5];
/** Seconds between the drovers' cudgel blows, and how long leftover raiders linger after the trip. */
const DROVER_EVERY = 1.6;
const LINGER = 40;

const JOIN: Record<string, number> = { hunter: 0.7, grinder: 0.55, casual: 0.55, merchant: 0.35, gatherer: 0.25, crafter: 0.2 };

export type CaravanPhase = 'muster' | 'out' | 'trade' | 'back';

export interface Caravan {
  slot: number;
  zone: number;
  level: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  phase: CaravanPhase;
  /** Road tiles from the gate to the far point (the way back walks it in reverse). */
  route: [number, number][];
  /** Index of the next route tile on the current leg. */
  i: number;
  /** World time the current phase ends (muster / trade). */
  until: number;
  face: number;
  /** Goods it carries home (destination zone materials). */
  goods: string[];
  raiders: Monster[];
  ambushes: number[];
  sprung: number;
  droverAt: number;
  lastHit: number;
  /** Escorts' last raider seen (for the chat). */
  mob: string;
}

interface CaravanRuntime {
  done: number;
  cv: Caravan | null;
  tick: number;
  stragglers: { m: Monster; until: number }[];
  /** Trips that arrived / were plundered since load (tests and curiosity). */
  arrived: number;
  plundered: number;
}

const RUNTIME = new WeakMap<Game, CaravanRuntime>();

export function caravanRuntime(g: Game): CaravanRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { done: Math.floor(g.now / CV_SLOT) - 1, cv: null, tick: 0, stragglers: [], arrived: 0, plundered: 0 };
    // a slot whose muster is already well past is not replayed after a load
    if (g.now > slotStart(g.s.seed, rt.done + 1) + CV_MUSTER) rt.done++;
    RUNTIME.set(g, rt);
    for (const a of g.s.agents) if (a.task.ref === CARAVAN_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

const slotRng = (seed: number, slot: number) => new RNG((seed ^ Math.imul(slot + 7, 0x85ebca6b) ^ 0xca7a) >>> 0);

/** World time at which the caravan of a slot musters at the gate (deterministic for a world seed). */
export function slotStart(seed: number, slot: number): number {
  return slot * CV_SLOT + Math.floor(slotRng(seed, slot).range(60, CV_JITTER));
}

export const slotZone = (slot: number) => CARAVAN_ROUTE[((slot % CARAVAN_ROUTE.length) + CARAVAN_ROUTE.length) % CARAVAN_ROUTE.length];

/** The live caravan, if any. */
export function activeCaravan(g: Game): Caravan | null {
  return RUNTIME.get(g)?.cv ?? null;
}

/** The next caravan's muster time and destination (for the UI). */
export function nextCaravan(g: Game): { zone: number; at: number } {
  const rt = caravanRuntime(g);
  let slot = Math.max(rt.done + 1, Math.floor(g.now / CV_SLOT));
  while (slotStart(g.s.seed, slot) + CV_MUSTER < g.now) slot++;
  return { zone: slotZone(slot), at: slotStart(g.s.seed, slot) };
}

// ------------------------------------------------------------------ roads

interface RoadNet {
  /** Road distance from the gate per tile index (-1: not a road reached from town). */
  d: Int32Array;
  from: Int32Array;
}
const ROADS = new WeakMap<World, RoadNet>();

const isRoad = (w: World, x: number, y: number) => {
  const t = w.tile(x, y);
  return (t === T.ROAD || t === T.BRIDGE) && w.walkable(x, y);
};

/** Breadth-first walk of the road network from the town's gates (cached per world). */
function roadNet(w: World): RoadNet {
  let n = ROADS.get(w);
  if (n) return n;
  const N = w.tiles.length;
  const d = new Int32Array(N).fill(-1);
  const from = new Int32Array(N).fill(-1);
  const q: number[] = [];
  const W = MAP_W;
  for (let i = 0; i < N; i++) {
    const x = i % W;
    const y = (i / W) | 0;
    if (!isRoad(w, x, y)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => w.inBounds(x + dx, y + dy) && w.zoneAt(x + dx, y + dy) === 0 && w.walkable(x + dx, y + dy))) {
      d[i] = 0;
      q.push(i);
    }
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    const x = i % W;
    const y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!w.inBounds(nx, ny) || !isRoad(w, nx, ny)) continue;
      const j = w.idx(nx, ny);
      if (d[j] >= 0) continue;
      d[j] = d[i] + 1;
      from[j] = i;
      q.push(j);
    }
  }
  n = { d, from };
  ROADS.set(w, n);
  return n;
}

/** The road from the gate to a far point of `zone` (null when no road reaches it). */
export function caravanRoute(w: World, zone: number, r: RNG): [number, number][] | null {
  const net = roadNet(w);
  let max = 0;
  const cands: number[] = [];
  for (let i = 0; i < net.d.length; i++) if (net.d[i] > 0 && w.zone[i] === zone && w.reach[i]) (cands.push(i), (max = Math.max(max, net.d[i])));
  const far = cands.filter((i) => net.d[i] >= max * 0.85);
  if (!far.length) return null;
  let i = r.pick(far);
  const path: [number, number][] = [];
  const W = MAP_W;
  while (i >= 0) {
    path.push([i % W, (i / W) | 0]);
    i = net.from[i];
  }
  return path.reverse();
}

// ------------------------------------------------------------------ live

/** Hook from Game.worldTick. */
export function caravanTick(g: Game, dt: number) {
  const rt = caravanRuntime(g);
  if (rt.stragglers.length) {
    rt.stragglers = rt.stragglers.filter((s) => {
      if (s.m.dead) return false;
      if (g.now < s.until || s.m.target === 'player') return true;
      s.m.dead = true; // they melt back into the wilds
      return false;
    });
  }
  const cv = rt.cv;
  if (cv) return liveCaravan(g, rt, cv, dt);
  if (g.delve) return;
  const cur = Math.floor(g.now / CV_SLOT);
  if (cur <= rt.done) return;
  const at = slotStart(g.s.seed, cur);
  if (g.now < at) return;
  rt.done = cur;
  if (g.now < at + CV_MUSTER) startCaravan(g, cur);
}

/** Muster a caravan for a slot at the gate. Returns it, or null if no road reaches its zone. */
export function startCaravan(g: Game, slot: number): Caravan | null {
  const rt = caravanRuntime(g);
  if (rt.cv) return null;
  const r = slotRng(g.s.seed ^ 0x51ed, slot);
  let zone = slotZone(slot);
  let route = caravanRoute(g.world, zone, r);
  if (!route || route.length < 12) (zone = 1), (route = caravanRoute(g.world, 1, r));
  if (!route || route.length < 12) return null;
  const z = ZONES[zone];
  const level = Math.round((z.minLevel + z.maxLevel) / 2);
  const st = monsterStats(level, { hpMul: 1, dmgMul: 1 });
  const [x, y] = route[0];
  const goods = zoneGoods(g, zone);
  const cv: Caravan = {
    slot,
    zone,
    level,
    x: x + 0.5,
    y: y + 0.5,
    hp: Math.round(st.dmg * 70),
    maxHp: Math.round(st.dmg * 70),
    phase: 'muster',
    route,
    i: 1,
    until: g.now + CV_MUSTER,
    face: 1,
    goods,
    raiders: [],
    ambushes: [...AMBUSH_OUT.map((f) => Math.floor(route!.length * f)), ...AMBUSH_BACK.map((f) => -Math.max(1, Math.floor(route!.length * f)))],
    sprung: 0,
    droverAt: 0,
    lastHit: -99,
    mob: 'raider',
  };
  rt.cv = cv;
  g.say('', `A ${CARAVAN_NAME} is mustering at the gate, bound for ${z.name}. Guards wanted! (Level ${level})`, 'event', CARAVAN_COLOR);
  g.toast(`A caravan musters at the gate, bound for ${z.name}.`, CARAVAN_COLOR);
  buyCargo(g, cv);
  callEscorts(g, cv);
  return cv;
}

/** Materials gathered in a zone (its gathering nodes' yields). */
function zoneGoods(g: Game, zone: number): string[] {
  const set = new Set<string>();
  for (const n of g.world.nodes) if (g.world.zoneAt(n.x, n.y) === zone && MAT[n.def.yields]) set.add(n.def.yields);
  const out = [...set].sort();
  return out.length ? out : ['hide'];
}

/**
 * The wagon loads a little cargo off the Trading Post before leaving: it takes the cheapest asks of one town-side
 * material, never above 1.2x its worth. The sellers are paid new gold (ledger `caravan trade`); the goods leave.
 */
function buyCargo(g: Game, cv: Caravan) {
  const wants = zoneGoods(g, 1);
  const mat = wants[cv.slot % wants.length];
  const ask = bestAsk(g.s.market, mat);
  const cap = (MAT[mat]?.baseValue ?? 0) * 1.2;
  if (!ask || !(cap > 0) || ask.price > cap) return;
  const qty = 3 + cv.zone * 2;
  let refunded = 0;
  const s: Settlement = {
    credit: (o, gold, reason) => (o === CARAVAN_REF ? (refunded += gold) : g.settlement.credit(o, gold, reason)),
    giveMat: (o, m, q) => (o === CARAVAN_REF ? undefined : g.settlement.giveMat(o, m, q)),
    giveItem: (o, it) => g.settlement.giveItem(o, it),
    onTrade: (m, p, q, b, sl) => g.settlement.onTrade?.(m, p, q, b, sl),
  };
  const limit = Math.floor(cap * 10) / 10;
  const got = placeOrder(g.s.market, s, g.now, CARAVAN_REF, 'buy', mat, limit, qty, false);
  const spent = limit * qty - refunded;
  if (got > 0 && spent > 0) g.ledger('in', 'caravan trade', spent);
}

function agentSay(g: Game, a: AgentState, lines: string[], vars: Record<string, string>, delay = 0) {
  if (g.sim.isQuiet || !a.online) return;
  let t = g.sim.r.pick(lines);
  for (const k in vars) t = t.split(`{${k}}`).join(vars[k]);
  a.lastChat = g.now;
  if (delay > 0) g.sim.queueLine(a.name, t, delay);
  else g.say(a.name, t, 'world');
}

const escorts = (g: Game) => g.sim.agents.filter((a) => a.online && a.task.ref === CARAVAN_REF && a.task.kind === 'fight');

/** Can this adventurer guard the caravan? */
function fit(g: Game, a: AgentState, cv: Caravan) {
  return a.online && a.hp > 0 && g.sim.combatLevel(a) >= cv.level - 6 && free(g, a);
}

function assign(g: Game, a: AgentState) {
  a.task = { kind: 'fight', ref: CARAVAN_REF, until: g.now + 900 };
  const art = g.sim.rt.get(a.id);
  if (art) {
    art.target = null;
    art.node = null;
    art.path = [];
    art.think = 2;
  }
}

/** The muster call: fit adventurers within reach of the gate may come to guard. */
function callEscorts(g: Game, cv: Caravan) {
  const near = g.sim
    .online()
    .filter((a) => fit(g, a, cv) && dist(a.x, a.y, cv.x, cv.y) < 70)
    .sort((x, y) => dist(x.x, x.y, cv.x, cv.y) - dist(y.x, y.y, cv.x, cv.y));
  const joined: AgentState[] = [];
  for (const a of near) {
    if (joined.length >= MAX_ESCORTS - 1) break;
    if (g.sim.r.chance(JOIN[a.personality] ?? 0.3)) (assign(g, a), joined.push(a));
  }
  if (joined.length) agentSay(g, joined[0], CARAVAN_LINES.call, { zone: ZONES[cv.zone].name }, g.sim.r.range(0.5, 2));
}

/** Hook from Sim.chooseTask: an adventurer picking a new task may join the guards while the wagon is near. */
export function caravanCall(g: Game, a: AgentState): boolean {
  const cv = RUNTIME.get(g)?.cv;
  if (!cv || cv.phase === 'back' || !fit(g, a, cv) || dist(a.x, a.y, cv.x, cv.y) > 40) return false;
  if (escorts(g).length >= MAX_ESCORTS) return false;
  if (!g.sim.r.chance((JOIN[a.personality] ?? 0.3) * 0.5)) return false;
  assign(g, a);
  return true;
}

function liveCaravan(g: Game, rt: CaravanRuntime, cv: Caravan, dt: number) {
  const now = g.now;
  for (let k = cv.raiders.length - 1; k >= 0; k--) if (cv.raiders[k].dead) cv.raiders.splice(k, 1);
  if (cv.hp <= 0) return plunder(g, rt, cv);
  // move along the road
  if (cv.phase === 'muster' || cv.phase === 'trade') {
    if (now >= cv.until) {
      if (cv.phase === 'muster') {
        cv.phase = 'out';
        g.say('', `The caravan rolls out of the gate toward ${ZONES[cv.zone].name}.`, 'event', CARAVAN_COLOR);
      } else {
        cv.phase = 'back';
        cv.i = cv.route.length - 2;
        g.say('', `The caravan has traded in ${ZONES[cv.zone].name} and turns for home.`, 'event', CARAVAN_COLOR);
      }
    }
  } else {
    // the oxen won't walk into a fight: the wagon halts while raiders are on it
    const held = cv.raiders.some((m) => !m.dead && m.target === CARAVAN_REF && dist(m.x, m.y, cv.x, cv.y) < 2.2);
    let step = held ? 0 : CV_SPEED * dt;
    while (step > 0) {
      const t = cv.route[cv.i];
      if (!t) break;
      const tx = t[0] + 0.5;
      const ty = t[1] + 0.5;
      const d = dist(cv.x, cv.y, tx, ty);
      if (Math.abs(tx - cv.x) > 0.05) cv.face = tx < cv.x ? -1 : 1;
      if (d > step) {
        cv.x += ((tx - cv.x) / d) * step;
        cv.y += ((ty - cv.y) / d) * step;
        break;
      }
      cv.x = tx;
      cv.y = ty;
      step -= d;
      cv.i += cv.phase === 'out' ? 1 : -1;
      if (cv.phase === 'out' && cv.i >= cv.route.length) {
        cv.phase = 'trade';
        cv.until = now + CV_TRADE;
        break;
      }
      if (cv.phase === 'back' && cv.i < 0) return arrive(g, rt, cv);
    }
    // a raider pack springs from the brush at the next ambush point
    while (cv.sprung < cv.ambushes.length && (cv.ambushes[cv.sprung] > 0 ? cv.phase === 'out' && cv.i >= cv.ambushes[cv.sprung] : cv.phase === 'back' && cv.i <= -cv.ambushes[cv.sprung])) {
      cv.sprung++;
      ambush(g, cv);
    }
  }
  if (now < rt.tick) return;
  rt.tick = now + 1;
  drawIn(g, cv);
  keepEscorts(g, cv);
  drovers(g, cv);
}

/** Sprinkle a raider pack of the local monsters just off the road ahead. */
function ambush(g: Game, cv: Caravan) {
  const w = g.world;
  const z = w.zoneAt(cv.x, cv.y);
  if (z === 0) return;
  const sps = w.spawners.filter((s) => w.zoneAt(s.x, s.y) === z && !s.def.campOnly);
  if (!sps.length) return;
  const sp = sps.reduce((a, b) => (dist(a.x, a.y, cv.x, cv.y) <= dist(b.x, b.y, cv.x, cv.y) ? a : b));
  const n = 2 + (cv.zone >= 3 ? 1 : 0) + (g.r.chance(0.4) ? 1 : 0);
  // the local monsters, a little above their usual strength: the far ambushes are the dangerous ones
  const level = sp.level + 2;
  for (let k = 0; k < n; k++) {
    const t = w.randomTileInZone(g.r, z, { x: cv.x, y: cv.y, rad: 5 }) ?? [Math.floor(cv.x), Math.floor(cv.y)];
    const m = g.spawnLoose({ ...sp.def, behavior: undefined }, level, t[0] + 0.5, t[1] + 0.5);
    m.target = CARAVAN_REF;
    cv.raiders.push(m);
  }
  cv.mob = sp.def.name;
  g.say('', `${/^[aeiou]/i.test(sp.def.name) ? 'An' : 'A'} ${sp.def.name} pack falls on the caravan in ${ZONES[z].name}!`, 'event', '#ff9a6a');
  const es = escorts(g);
  if (es.length) agentSay(g, g.sim.r.pick(es), CARAVAN_LINES.ambush, { mobs: plural(sp.def.name) }, g.sim.r.range(0.3, 1));
  const p = g.p;
  if (!g.delve && dist(p.x, p.y, cv.x, cv.y) < 14) g.toast(`Raiders on the caravan! ${plural(sp.def.name)} from the brush.`, '#ff9a6a');
}

/** Local monsters wandering close to the wagon smell the cargo. */
function drawIn(g: Game, cv: Caravan) {
  if (cv.phase === 'muster') return;
  for (const m of cv.raiders) {
    // raiders stay on it however far it rolls
    m.homeX = cv.x;
    m.homeY = cv.y;
    if (!m.target) m.target = CARAVAN_REF;
  }
  if (g.world.zoneAt(cv.x, cv.y) === 0) return;
  for (const m of g.monsters) {
    if (m.dead || m.target || m.boss || m.camp !== undefined || m.raid !== undefined || m.def.aggro <= 0) continue;
    if (dist(m.x, m.y, cv.x, cv.y) < 4.5 && g.r.chance(0.35)) m.target = CARAVAN_REF;
  }
}

/** Guards stay by the wagon and fight whatever goes for it (or for them). */
function keepEscorts(g: Game, cv: Caravan) {
  const es = escorts(g);
  es.forEach((a, k) => {
    const art = g.sim.rt.get(a.id);
    if (!art) return;
    art.think = 2;
    const cur = art.target;
    if (cur && !cur.dead && (cur.target === CARAVAN_REF || cur.target === a.id) && dist(cur.x, cur.y, cv.x, cv.y) < 12) return;
    let best: Monster | null = null;
    let bd = 10;
    for (const m of g.monsters) {
      if (m.dead || (m.target !== CARAVAN_REF && m.target !== a.id)) continue;
      const d = dist(m.x, m.y, cv.x, cv.y);
      if (d < bd) (bd = d), (best = m);
    }
    art.target = best;
    if (best) return;
    // walk alongside, each guard on their own side of the wagon
    const ang = (k / Math.max(1, es.length)) * Math.PI * 2 + cv.slot;
    const tx = Math.floor(cv.x + Math.cos(ang) * 1.8);
    const ty = Math.floor(cv.y + Math.sin(ang) * 1.8);
    if (dist(a.x, a.y, cv.x, cv.y) > 2.8 && (!art.path.length || g.sim.r.chance(0.3))) {
      if (!g.world.walkable(tx, ty) || !g.sim.walk(a, tx, ty)) g.sim.walk(a, Math.floor(cv.x), Math.floor(cv.y));
    }
  });
}

/** The drovers swing cudgels at whatever is on the wagon: slow, but an unguarded wagon is not helpless. */
function drovers(g: Game, cv: Caravan) {
  if (g.now < cv.droverAt) return;
  const m = cv.raiders.find((r) => !r.dead && dist(r.x, r.y, cv.x, cv.y) < 2.4);
  if (!m) return;
  cv.droverAt = g.now + DROVER_EVERY;
  const dmg = monsterStats(cv.level, { hpMul: 1, dmgMul: 1 }).hp * 0.07;
  m.hp -= dmg;
  m.flash = 0.12;
  if (m.hp <= 0) g.killMonster(m, CARAVAN_REF);
}

/** Hook from Game's monster attacks: a blow lands on the wagon. */
export function hurtCaravan(g: Game, dmg: number) {
  const cv = RUNTIME.get(g)?.cv;
  if (!cv || cv.hp <= 0 || !Number.isFinite(dmg) || dmg <= 0) return;
  cv.hp = Math.max(0, cv.hp - dmg);
  cv.lastHit = g.now;
}

/** Where monsters find the wagon (Game.posOf for the caravan ref). */
export function caravanPos(g: Game): { x: number; y: number } | null {
  const cv = RUNTIME.get(g)?.cv;
  return cv && cv.hp > 0 && cv.phase !== 'muster' ? cv : null;
}

function endTrip(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.cv = null;
  for (const m of g.monsters) if (!m.dead && m.target === CARAVAN_REF) m.target = null;
  for (const m of cv.raiders) if (!m.dead) rt.stragglers.push({ m, until: g.now + LINGER });
  for (const a of g.sim.agents)
    if (a.task.ref === CARAVAN_REF) {
      a.task.ref = undefined;
      a.task.until = 0;
    }
}

/** Guards' pay per head (gold) for a caravan of this level. */
export const guardPay = (level: number) => monsterStats(level, { hpMul: 1, dmgMul: 1 }).gold * 14;

function arrive(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.arrived++;
  const zn = ZONES[cv.zone].name;
  const pay = guardPay(cv.level);
  const guards = escorts(g).filter((a) => a.hp > 0 && dist(a.x, a.y, cv.x, cv.y) <= ESCORT_RANGE);
  const p = g.p;
  const playerHere = !g.delve && p.hp > 0 && dist(p.x, p.y, cv.x, cv.y) <= ESCORT_RANGE;
  const n = guards.length + (playerHere ? 1 : 0);
  g.say('', `The caravan from ${zn} rolls through the gate${n ? `, ${n} guard${n === 1 ? '' : 's'} at its side` : ''}. ${zn} goods are in town.`, 'event', CARAVAN_COLOR);
  const good = cv.goods[cv.slot % cv.goods.length];
  const qty = 2 + Math.min(3, cv.zone);
  if (playerHere) {
    const gold = Math.round(pay * g.r.range(0.9, 1.1));
    g.credit('player', gold, 'caravan');
    g.ledger('in', 'caravan', gold);
    g.giveMat('player', good, qty);
    g.p.stats.caravans = (g.p.stats.caravans ?? 0) + 1;
    g.say('', `The caravan master pays you ${gold}g and ${qty} ${MAT[good].name} for your guard.`, 'loot', CARAVAN_COLOR);
    g.toast(`Caravan home safe! +${gold}g`, CARAVAN_COLOR);
    g.emit('gold');
  }
  for (const a of guards) {
    const gold = Math.round(pay * g.sim.r.range(0.9, 1.1));
    a.gold += gold;
    g.ledger('in', 'caravan', gold);
    a.bag[good] = (a.bag[good] ?? 0) + qty;
    g.sim.recordDeed(a, `Guarded the caravan to ${zn} and back.`);
  }
  if (guards.length) agentSay(g, g.sim.r.pick(guards), CARAVAN_LINES.arrive, { zone: zn }, g.sim.r.range(1, 3));
  endTrip(g, rt, cv);
}

function plunder(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.plundered++;
  const zn = ZONES[g.world.zoneAt(cv.x, cv.y)]?.name ?? 'the wilds';
  g.say('', `The caravan has been plundered by ${plural(cv.mob)} in ${zn}! Its crates spill across the road.`, 'event', '#ff7a5a');
  g.addFx('death', cv.x, cv.y, '#8a6a40');
  // the crates burst: goods on the ground for whoever is near
  const crates = 3 + Math.min(3, cv.zone);
  const p = g.p;
  if (!g.delve && dist(p.x, p.y, cv.x, cv.y) < 16) {
    for (let k = 0; k < crates; k++) {
      const id = cv.goods[k % cv.goods.length];
      g.dropLoot(cv.x + g.r.range(-1.2, 1.2), cv.y + g.r.range(-1, 1), { kind: 'mat', id, qty: g.r.int(1, 2) }, 0);
    }
    g.toast('The caravan is lost! Its crates lie on the road.', '#ff7a5a');
  }
  const near = g.sim.agents.filter((a) => a.online && a.hp > 0 && dist(a.x, a.y, cv.x, cv.y) < 10);
  for (const a of near) {
    const id = cv.goods[g.sim.r.int(0, cv.goods.length - 1)];
    a.bag[id] = (a.bag[id] ?? 0) + 1;
    if (a.task.ref === CARAVAN_REF) g.sim.recordDeed(a, `Lost the caravan to ${plural(cv.mob)} in ${zn}.`);
  }
  const talkers = near.filter((a) => a.task.ref === CARAVAN_REF);
  const who = talkers.length ? talkers : near;
  if (who.length) agentSay(g, g.sim.r.pick(who), CARAVAN_LINES.plunder, { mobs: plural(cv.mob), zone: zn }, g.sim.r.range(1, 2.5));
  endTrip(g, rt, cv);
}

/** Hook from Sim.catchUp: a trip under way ends quietly and missed slots are skipped (no offline caravans). */
export function caravanCoarse(g: Game) {
  const rt = caravanRuntime(g);
  if (rt.cv) {
    for (const m of rt.cv.raiders) m.dead = true;
    rt.cv.raiders = [];
    endTrip(g, rt, rt.cv);
  }
  for (const s of rt.stragglers) s.m.dead = true;
  rt.stragglers = [];
  rt.done = Math.max(rt.done, Math.floor(g.now / CV_SLOT));
}

/** Chronicle line from the guards' deeds (real events, saved with the adventurers). */
export function caravanStories(g: Game, since: number): string[] {
  const home = new Set<string>();
  const lost = new Set<string>();
  for (const a of g.s.agents)
    for (const d of a.deeds ?? []) {
      if (d.t < since) continue;
      if (d.text.startsWith('Guarded the caravan to ')) home.add(`${Math.round(d.t / 60)}`);
      else if (d.text.startsWith('Lost the caravan to ')) lost.add(`${Math.round(d.t / 60)}`);
    }
  if (!home.size && !lost.size) return [];
  const parts: string[] = [];
  if (home.size) parts.push(`${home.size} guarded caravan${home.size === 1 ? '' : 's'} rolled home safe`);
  if (lost.size) parts.push(`${lost.size} ${lost.size === 1 ? 'was' : 'were'} plundered on the road`);
  return [`Caravans — ${parts.join('; ')}.`];
}

/** One line for the wagon's name tag. */
export function caravanLabel(g: Game, cv: Caravan): string {
  const zn = ZONES[cv.zone].name;
  const n = escorts(g).filter((a) => dist(a.x, a.y, cv.x, cv.y) < ESCORT_RANGE + 3).length + (!g.delve && dist(g.p.x, g.p.y, cv.x, cv.y) < ESCORT_RANGE ? 1 : 0);
  const what = cv.phase === 'muster' ? `Mustering for ${zn}` : cv.phase === 'out' ? `Bound for ${zn}` : cv.phase === 'trade' ? `Trading in ${zn}` : 'Homeward';
  return `${what} · Lv ${cv.level} · ${n} guard${n === 1 ? '' : 's'}`;
}
