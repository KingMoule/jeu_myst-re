import type { GameWorld } from './worldlike';
import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT } from '../data/items';
import { OUTPOST_DOING, OUTPOST_ID, OUTPOST_LINES, OUTPOST_LORE, OUTPOST_NAME, OUTPOST_SHORT, OUTPOST_TIP, SCORCH_ID, SCORCH_LORE, SCORCH_NAME, SCORCH_TIP } from '../data/outpost';
import { ensurePorts, type PortSave } from './factor';
import type { Game } from './game';
import { everyBelow, mine, someMine } from './actor';
import type { MarkerSpot } from './goalmarker';
import { free } from './hunters';
import { footingRest } from './works';
import type { AgentState, GameState } from './state';
// TODO(R1.3): outposts become the village kit; road routes move to the route graph (solo World only)
import { MAP_H, MAP_W, T, TOWN_X, TOWN_Y, type OutpostSite, type Spawner, soloMap } from './world';

/**
 * Outpost 1: Sallowmere Stockade, a palisaded camp out in the Mirefen (World.outpost, placed by world gen), at the end
 * of a spur of road from town. A safe ground like the town (World.safeAt): monsters give up the chase at its stakes.
 * - Inside: a Factor's Post (a market station: the factor sends orders up to the town's order book with the carts, so
 *   it is the same book), a Sutler's Stall (a vendor: food, selling, repairs), a Cookhouse (a hearth), and a watchfire.
 * - The player: it is pinned on the map once seen, found when walked into (a goal leads a mid-level player there).
 *   Out of combat by the watchfire you heal twice as fast; once found, falling in the wilds nearer to it than to town
 *   wakes you by its fire.
 * - Adventurers: now and then a mid-level one idling in town walks the road out (a stay: they hunt the haunts about it
 *   for a while, trade and rest there, then walk the road home). Anyone low on health or with full bags close to it
 *   trades or rests there instead of walking back to town. Lines only on real departures, arrivals, trades and walks
 *   home, rate-limited realm-wide. Offline, the realm's visits keep being counted coarsely.
 *
 * Saved (optional, repaired by migrate): `GameState.outpost`. The rest (stays, timers) is runtime.
 * S3.3 (docs/design/server-s3.md "Build plan S3.3", the worked example of its patterns): `seen` and `found` are each
 * player's (`mine(g).outpost`, P1); `tally` and `ports` stay the realm's (`g.s.outpost`, P2; solo the same object);
 * `outpostTick` is a realm half (the throttle) then a per-player half (`g.eachPlayer`, P3); the caravans' road to
 * Scorchwell asks whether any player found it (`outpostFoundByAny`, P4).
 */

export interface OutpostSave {
  /** Outposts pinned on the player's map (walked close to). */
  seen: string[];
  /** Outposts the player has walked into. */
  found: string[];
  /** Adventurers' visits to the stockade (arrivals and trades), realm-wide. */
  tally: number;
  /** Outposts whose factor keeps its own price board (Scorchwell; factor.ts), made on their first trade. */
  ports?: Record<string, PortSave>;
  /** S3.6c (a shared realm only): outposts some player has walked into, whoever is in the game now. */
  known?: string[];
}

/** Tiles from the palisade's centre within which it is pinned on the map. */
export const SEE_RANGE = 12;
/** Out of combat this close to the watchfire, the player heals this many times faster. */
export const REST_RANGE = 2.5;
export const REST_MUL = 2;
/** Adventurers walk out for a stay from this Combat level (the Mirefen's band). */
export const STAY_LEVEL = 12;
/** Task ref of an adventurer on a stay at the stockade, or trading there (sim.ts hands their steps to this file). */
export const OUTPOST_REF = 'outpost';
/** Realm-wide seconds between two adventurers setting off down the road. */
export const SEND_GAP: [number, number] = [90, 200];
/** How long (world seconds) a stay lasts: they hunt the haunts about the stockade meanwhile. */
export const STAY_FOR: [number, number] = [600, 1200];
/** Haunts within this many tiles of the stockade are the ones its guests hunt. */
export const HAUNT_RANGE = 34;
/** Anyone this close (tiles), and twice as close to it as to town, trades or rests there instead of in town. */
export const LOCAL_RANGE = 30;
const CHAT_GAP = 70;
/** Offline: one visit counted per this many world seconds. */
export const COARSE_VISIT_EVERY = 300;

const IDS = [OUTPOST_ID, SCORCH_ID];

export function ensureOutpost(s: Pick<GameState, 'outpost'>): OutpostSave {
  if (!s.outpost || typeof s.outpost !== 'object' || Array.isArray(s.outpost)) s.outpost = { seen: [], found: [], tally: 0 };
  const o = s.outpost;
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && IDS.includes(x)))] : []);
  o.seen = ids(o.seen);
  o.found = ids(o.found);
  if (!(Number.isFinite(o.tally) && o.tally >= 0)) o.tally = 0;
  o.tally = Math.floor(o.tally);
  if (o.known !== undefined) o.known = ids(o.known);
  // the realm's ports: on the GameState (solo, the player's PlayerWorld is it); a second player's own world has none
  if ('time' in s) ensurePorts(s as GameState);
  return o;
}

/** The stockade for the acting player (null while they are below the Stair): the player halves (rest, respawn, look). */
const site = (g: Game): OutpostSite | null => (g.delve ? null : g.world.outpost ?? null);
/** The stockade for the realm's halves (adventurers, the tick's throttle): null only while every player is below (S3.3 P3). */
const realmSite = (g: Game): OutpostSite | null => (everyBelow(g) ? null : g.world.outpost ?? null);
/** Pinned on the acting player's map / walked into by them (Sallowmere unless another outpost id is given). */
export const outpostSeen = (g: Game, id = OUTPOST_ID): boolean => !!mine(g).outpost?.seen.includes(id);
export const outpostFound = (g: Game, id = OUTPOST_ID): boolean => !!mine(g).outpost?.found.includes(id);
/**
 * Has any player walked into this outpost (the realm's decisions: solo, the player's own flag)? S3.6c: a shared realm remembers it
 * (`outpostTick`), or its roads would change as players come and go.
 */
export const outpostFoundByAny = (g: Game, id = OUTPOST_ID): boolean => !!g.s.outpost?.known?.includes(id) || someMine(g, (w) => !!w.outpost?.found.includes(id));
/** What each outpost says when first walked into, and where a fallen player wakes by it. */
const WELCOME: Record<string, { name: string; lore: string; tip: string; wake: string }> = {
  [OUTPOST_ID]: { name: OUTPOST_NAME, lore: OUTPOST_LORE, tip: OUTPOST_TIP, wake: `the watchfire of ${OUTPOST_NAME}` },
  [SCORCH_ID]: { name: SCORCH_NAME, lore: SCORCH_LORE, tip: SCORCH_TIP, wake: `the brazier of ${SCORCH_NAME}` },
};
/** Inside that outpost's walls (Sallowmere's own check kept as it was). */
const inside = (w: GameWorld, o: OutpostSite, x: number, y: number) => (o === w.outpost ? w.inOutpost(x, y) : w.outpostAt(x, y) === o);
/** Scorchwell's Steaming Well, per world (a rest spot like the watchfire). */
const WELLS = new WeakMap<GameWorld, { x: number; y: number } | null>();
function wellOf(w: GameWorld): { x: number; y: number } | null {
  let v = WELLS.get(w);
  if (v === undefined) {
    const st = w.stations.find((s) => s.id === 'scorch_well');
    v = st ? { x: st.x + 0.5, y: st.y + 0.5 } : null;
    WELLS.set(w, v);
  }
  return v;
}
export const outpostTally = (g: Game): number => g.s.outpost?.tally ?? 0;
/** The palisade's centre. */
export const outpostCentre = (o: OutpostSite): [number, number] => [o.bx + o.w / 2, o.by + o.h / 2];
/** Where you stand to warm your hands: the tile in front of the watchfire (a respawn point). */
export const fireFront = (o: OutpostSite): [number, number] => [o.fx + 0.5, o.fy + 1.5];

/** Goal marker spot (goalmarker.ts, through places.markerSpots): the stockade's gate. */
export function outpostSpots(w: GameWorld): MarkerSpot[] {
  const o = w.outpost;
  return o ? [{ kind: 'outpost', x: o.gx + 0.5, y: o.gy + 0.5, label: OUTPOST_NAME }] : [];
}

/** Out of combat by the watchfire (or Scorchwell's Steaming Well): the regen multiplier (1 elsewhere). */
export function restMul(g: Game): number {
  const o = site(g);
  if (!o) return 1;
  if (dist(g.p.x, g.p.y, o.fx + 0.5, o.fy + 0.5) <= REST_RANGE) return footingRest(g.s, REST_MUL);
  const well = wellOf(g.world);
  return well && dist(g.p.x, g.p.y, well.x, well.y) <= REST_RANGE ? REST_MUL : 1;
}

/** Where a fallen player wakes: by the fire of the nearest found outpost, if they fell nearer to it than to town; else in town. */
export function respawnPoint(g: Game): { x: number; y: number; where: string } {
  // a chunked realm: the nearest town this player knows (crowds.md §3 "Its fire"); else its start hub (R1.5)
  if (g.world.wakeAt) return g.world.wakeAt(g.p.x, g.p.y, mine(g));
  if (g.world.startAt) return g.world.startAt;
  const town = { x: TOWN_X + 0.5, y: TOWN_Y + 0.5, where: 'Brindlehollow' };
  if (!site(g)) return town;
  let best: OutpostSite | null = null;
  let bd = dist(g.p.x, g.p.y, TOWN_X, TOWN_Y);
  for (const o of g.world.outposts) {
    if (!outpostFound(g, o.id)) continue;
    const [cx, cy] = outpostCentre(o);
    const d = dist(g.p.x, g.p.y, cx, cy);
    if (d < bd) ((bd = d), (best = o));
  }
  if (!best) return town;
  const [x, y] = fireFront(best);
  return { x, y, where: WELCOME[best.id]?.wake ?? 'Brindlehollow' };
}

// ------------------------------------------------------------------ the road

const ROUTES = new WeakMap<GameWorld, { from: [number, number]; path: [number, number][] } | null>();
/**
 * The way from the town square to the stockade's yard (tiles, the start excluded), preferring the roads: a cheapest
 * path where a road or a bridge costs 1 a step and open ground 3. Built once per world; null without an outpost.
 */
export function outpostRoute(w: GameWorld): { from: [number, number]; path: [number, number][] } | null {
  if (ROUTES.has(w)) return ROUTES.get(w)!;
  const o = w.outpost;
  // (the croft lane, world gen step 23, counts as open ground here: the stockade's road stays as it was before it)
  const out = o ? roadRoute(w, w.idx(o.fx, o.fy + 2), new Set(w.croftLane)) : null;
  ROUTES.set(w, out);
  return out;
}

/**
 * The cheapest way from the town square to tile `goal` (the start excluded), preferring the roads: a road or a bridge
 * costs 1 a step, open ground 3, or `wild` in the wilds (road tiles in `plain` count as open ground). Null when there is
 * no way.
 */
export function roadRoute(gw: GameWorld, goal: number, plain?: ReadonlySet<number>, wild = 3): { from: [number, number]; path: [number, number][] } | null {
  const w = soloMap(gw);
  if (!w) return null;
  let out: { from: [number, number]; path: [number, number][] } | null = null;
  {
    const N = MAP_W * MAP_H;
    const cost = new Float64Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    let s = -1;
    for (let r = 0; r < 6 && s < 0; r++)
      for (let dy = -r; dy <= r && s < 0; dy++)
        for (let dx = -r; dx <= r && s < 0; dx++) if (w.walkable(TOWN_X + dx, TOWN_Y + dy)) s = w.idx(TOWN_X + dx, TOWN_Y + dy);
    if (s >= 0) {
      const heap: [number, number][] = [];
      const push = (f: number, i: number) => {
        heap.push([f, i]);
        let c = heap.length - 1;
        while (c > 0) {
          const p = (c - 1) >> 1;
          if (heap[p][0] <= heap[c][0]) break;
          [heap[p], heap[c]] = [heap[c], heap[p]];
          c = p;
        }
      };
      const pop = () => {
        const top = heap[0];
        const last = heap.pop()!;
        if (heap.length) {
          heap[0] = last;
          let c = 0;
          for (;;) {
            const l = c * 2 + 1;
            const rr = l + 1;
            let m = c;
            if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
            if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr;
            if (m === c) break;
            [heap[m], heap[c]] = [heap[c], heap[m]];
            c = m;
          }
        }
        return top;
      };
      cost[s] = 0;
      push(0, s);
      while (heap.length) {
        const [f, cur] = pop();
        if (f > cost[cur]) continue;
        if (cur === goal) break;
        const cx = cur % MAP_W;
        const cy = (cur / MAP_W) | 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (!w.walkable(nx, ny)) continue;
            // no corner cutting (as findPath)
            if (dx && dy && (!w.walkable(cx + dx, cy) || !w.walkable(cx, cy + dy))) continue;
            const ni = w.idx(nx, ny);
            const t = w.tiles[ni];
            const c = ((t === T.ROAD || t === T.BRIDGE) && !plain?.has(ni) ? 1 : w.zone[ni] > 0 ? wild : 3) * (dx && dy ? 1.414 : 1);
            if (f + c < cost[ni]) {
              cost[ni] = f + c;
              prev[ni] = cur;
              push(f + c, ni);
            }
          }
      }
      if (Number.isFinite(cost[goal])) {
        const path: [number, number][] = [];
        for (let i = goal; i !== s; i = prev[i]) path.push([i % MAP_W, (i / MAP_W) | 0]);
        path.reverse();
        out = { from: [s % MAP_W, (s / MAP_W) | 0], path };
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ the player

/**
 * Per frame from Game.worldTick (throttled): pin each outpost when a player comes in sight, find it when they walk in.
 * The realm half (a realm phase: no player read) throttles, then each player looks for themselves (S3.3 pattern P3).
 */
export function outpostTick(g: Game, force = false) {
  if (!realmSite(g)) return;
  const rt = outpostRuntime(g);
  if (!force && Math.abs(g.now - rt.check) < 0.25) return;
  rt.check = g.now;
  g.eachPlayer(() => outpostLook(g));
  for (const a of g.roster) {
    if (a.mine === g.s) continue; // (solo: their own flag is the realm's)
    for (const id of a.mine.outpost?.found ?? []) {
      const known = (ensureOutpost(g.s).known ??= []);
      if (!known.includes(id)) known.push(id);
    }
  }
}

/** The acting player looks about: pins what they see, finds what they walk into (their own `PlayerWorld`). */
function outpostLook(g: Game) {
  if (!site(g)) return;
  const p = g.p;
  for (const o of g.world.outposts) {
    const id = o.id;
    const [cx, cy] = outpostCentre(o);
    if (!outpostSeen(g, id) && dist(p.x, p.y, cx, cy) <= SEE_RANGE) {
      ensureOutpost(mine(g)).seen.push(id);
      g.emit('outpost');
    }
    if (!outpostFound(g, id) && inside(g.world, o, p.x, p.y)) {
      const save = ensureOutpost(mine(g));
      if (!save.seen.includes(id)) save.seen.push(id);
      save.found.push(id);
      const w = WELCOME[id];
      if (w) {
        g.system(w.lore, '#e8d8a8');
        g.toast(`${w.name} found! ${w.tip}`, '#ffcf6a');
      }
      g.emit('sfx', 'rare');
      g.emit('outpost');
      g.checkGoals();
    }
  }
}

// ------------------------------------------------------------------ runtime

interface Stay {
  phase: 'out' | 'rest' | 'home';
  /** Until when they are based here (hunting the haunts about it); 0: only passing through to trade or rest. */
  base: number;
}

interface OutpostRuntime {
  r: RNG;
  check: number;
  nextSendAt: number;
  nextChatAt: number;
  stays: Map<string, Stay>;
  coarse: number;
  /** Counters (tests / curiosity). */
  sent: number;
  arrivals: number;
  trades: number;
  homes: number;
}

const RUNTIME = new WeakMap<Game, OutpostRuntime>();

export function outpostRuntime(g: Game): OutpostRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x5a11e3) >>> 0), check: -1, nextSendAt: g.now + 60, nextChatAt: 0, stays: new Map(), coarse: 0, sent: 0, arrivals: 0, trades: 0, homes: 0 };
    RUNTIME.set(g, rt);
  }
  return rt;
}

const fill = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

function say(g: Game, rt: OutpostRuntime, a: AgentState, kind: keyof typeof OUTPOST_LINES, vars: Record<string, string> = {}) {
  if (g.sim.isQuiet || !a.online || g.now < rt.nextChatAt) return;
  rt.nextChatAt = g.now + CHAT_GAP;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, fill((rt.r.pick(OUTPOST_LINES[kind]), g.sim.chatter.own(OUTPOST_LINES[kind], true)), { o: OUTPOST_SHORT, ...vars }), rt.r.range(0.5, 2));
}

function visit(g: Game, rt: OutpostRuntime) {
  ensureOutpost(g.s).tally++;
  g.emit('outpost');
}

/** A walkable tile of the yard (inside the stakes, off the houses and the fire), or null. */
function yardTile(g: Game, o: OutpostSite, r: RNG): [number, number] | null {
  for (let k = 0; k < 8; k++) {
    const x = o.bx + 1 + r.int(0, o.w - 3);
    const y = o.by + 4 + r.int(0, o.h - 6);
    if (g.world.walkable(x, y)) return [x, y];
  }
  return null;
}

/** Set an adventurer walking along the road: from town out to the yard, or from the yard home (reversed). */
function roadWalk(g: Game, a: AgentState, home: boolean): boolean {
  const art = g.sim.rt.get(a.id);
  const route = outpostRoute(g.world);
  if (!art || !route || !route.path.length) return false;
  const end = home ? route.path[route.path.length - 1] : route.from;
  const lead = g.world.findPath(a.x, a.y, end[0], end[1], 3000);
  if (!lead) return false;
  const rest = home ? [...route.path.slice(0, -1).reverse(), route.from] : route.path;
  art.path = [...lead, ...rest];
  return true;
}

/** From sim.update (live only): now and then a mid-level adventurer idling in town sets off down the road for a stay. */
export function outpostSimTick(g: Game) {
  const o = realmSite(g);
  if (!o || g.sim.isQuiet) return;
  const rt = outpostRuntime(g);
  if (g.now < rt.nextSendAt) return;
  rt.nextSendAt = g.now + rt.r.range(SEND_GAP[0], SEND_GAP[1]);
  // forget the stays of those who logged off or got called elsewhere
  for (const [id, st] of rt.stays) {
    const a = g.sim.byId(id);
    if (!a || !a.online || (a.task.ref !== OUTPOST_REF && st.phase !== 'rest') || (st.base && st.base < g.now - 1800)) rt.stays.delete(id);
  }
  const cand = g.s.agents.filter((a) => a.online && a.hp > 0 && a.task.kind === 'idle' && free(g, a) && g.world.inTown(a.x, a.y) && g.sim.combatLevel(a) >= STAY_LEVEL && !rt.stays.has(a.id));
  if (!cand.length) return;
  const a = cand[Math.floor(rt.r.next() * cand.length)];
  if (!roadWalk(g, a, false)) return;
  a.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + 900, tx: o.fx, ty: o.fy };
  rt.stays.set(a.id, { phase: 'out', base: 0 });
  rt.sent++;
  if (rt.r.chance(0.5)) say(g, rt, a, 'depart');
}

/**
 * Send one adventurer down the road for a stay at the stockade (a quest role's holder taking what they were given out
 * there, quests.ts): the same walk as outpostSimTick's, without its rng or its line. False if they cannot go now.
 */
export function sendToStockade(g: Game, a: AgentState): boolean {
  const o = realmSite(g);
  if (!o || g.sim.isQuiet || !a.online || a.hp <= 0 || !free(g, a) || g.world.inOutpost(a.x, a.y)) return false;
  const rt = outpostRuntime(g);
  if (rt.stays.has(a.id) || !roadWalk(g, a, false)) return false;
  a.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + 900, tx: o.fx, ty: o.fy };
  rt.stays.set(a.id, { phase: 'out', base: 0 });
  rt.sent++;
  return true;
}

/** An adventurer's idle step on a stay (task.ref OUTPOST_REF): walk out, arrive, rest in the yard, or walk home. */
export function outpostVisitAct(g: Game, a: AgentState) {
  const o = realmSite(g);
  const art = g.sim.rt.get(a.id);
  if (!o || !art) {
    a.task.until = 0;
    return;
  }
  const rt = outpostRuntime(g);
  let st = rt.stays.get(a.id);
  if (!st) rt.stays.set(a.id, (st = { phase: g.world.inOutpost(a.x, a.y) ? 'rest' : 'out', base: 0 }));
  if (art.path.length) return;
  if (st.phase === 'home') {
    if (g.world.inTown(a.x, a.y) || art.think > 0) {
      if (g.world.inTown(a.x, a.y)) (rt.stays.delete(a.id), (a.task.until = 0));
      return;
    }
    art.think = 3;
    if (!roadWalk(g, a, true) && !g.sim.walk(a, TOWN_X, TOWN_Y)) (rt.stays.delete(a.id), (a.task.until = 0));
    return;
  }
  if (st.phase === 'out') {
    if (!g.world.inOutpost(a.x, a.y)) {
      if (art.think > 0) return;
      art.think = 3;
      if (!g.sim.walk(a, o.fx, o.fy + 2)) (rt.stays.delete(a.id), (a.task.until = 0));
      return;
    }
    // arrived: rest a little by the fire, trade with the factor if the bags are heavy, then hunt about for a while
    st.phase = 'rest';
    st.base = g.now + rt.r.range(STAY_FOR[0], STAY_FOR[1]);
    rt.arrivals++;
    visit(g, rt);
    say(g, rt, a, 'arrive');
    a.task.until = g.now + rt.r.range(25, 70);
    if (sellable(a) > 12) factorTrade(g, rt, a);
    return;
  }
  // resting: amble about the yard
  if (art.think > 0) return;
  art.think = rt.r.range(5, 12);
  const t = yardTile(g, o, rt.r);
  if (t) g.sim.walk(a, t[0], t[1]);
}

function sellable(a: AgentState): number {
  let n = 0;
  for (const k in a.bag) if (!MAT[k]?.heal) n += a.bag[k];
  return n;
}

/** Trade at the Factor's Post (the same order book as the town's): a line if a real haul went. */
function factorTrade(g: Game, rt: OutpostRuntime, a: AgentState) {
  let top: string | null = null;
  let had = 4;
  for (const m in a.bag) if (a.bag[m] > had && MAT[m] && !MAT[m].heal) ((had = a.bag[m]), (top = m));
  g.sim.tradeAtPost(a);
  rt.trades++;
  visit(g, rt);
  if (top && (a.bag[top] ?? 0) < had && rt.r.chance(0.4)) say(g, rt, a, 'trade', { mat: MAT[top].name });
}

/**
 * Sim.chooseTask / retreat hook: an adventurer about to go and trade (or flee to safety). Near the stockade (or based
 * there) they trade at its factor instead of walking back to town; once their stay is over they walk the road home.
 * Returns true when it set the task.
 */
export function outpostTrade(g: Game, a: AgentState): boolean {
  const o = realmSite(g);
  if (!o) return false;
  const rt = outpostRuntime(g);
  const st = rt.stays.get(a.id);
  const [cx, cy] = outpostCentre(o);
  const d = dist(a.x, a.y, cx, cy);
  if (st && st.base && st.base < g.now && d < 20) {
    // the stay is over: home along the road
    if (!roadWalk(g, a, true)) {
      rt.stays.delete(a.id);
      return false;
    }
    st.phase = 'home';
    a.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + 600 };
    rt.homes++;
    if (rt.r.chance(0.5)) say(g, rt, a, 'home');
    return true;
  }
  const based = !!st && st.base > g.now && d < HAUNT_RANGE * 1.6;
  const local = d < LOCAL_RANGE && d * 2 < dist(a.x, a.y, TOWN_X, TOWN_Y);
  if (!based && !local) return false;
  a.task = { kind: 'trade', ref: OUTPOST_REF, until: g.now + 120 };
  return true;
}

/** Sim.doTrade for a trade at the stockade (task.ref OUTPOST_REF): walk to the factor, trade, linger in the yard. */
export function outpostTradeAct(g: Game, a: AgentState) {
  const o = realmSite(g);
  const art = g.sim.rt.get(a.id);
  const post = o && g.world.stations.find((s) => s.site === 'outpost' && s.id === 'market');
  if (!o || !art || !post) {
    a.task.ref = undefined;
    return;
  }
  const rt = outpostRuntime(g);
  if (dist(a.x, a.y, post.x + 0.5, post.y + 0.5) > 2.5) {
    if (!art.path.length && !g.sim.walk(a, post.x + rt.r.int(-1, 1), post.y + rt.r.int(0, 1)) && !g.sim.walk(a, post.x, post.y)) a.task.ref = undefined;
    return;
  }
  if (art.path.length) return;
  factorTrade(g, rt, a);
  const st = rt.stays.get(a.id);
  if (st) st.phase = 'rest';
  else rt.stays.set(a.id, { phase: 'rest', base: 0 });
  a.task = { kind: 'idle', ref: OUTPOST_REF, until: g.now + rt.r.range(8, 30) };
}

/** Sim.doFight: the haunts an adventurer based at the stockade hunts (those about it), or null (anywhere). */
export function outpostHaunts(g: Game, a: AgentState, sps: Spawner[]): Spawner[] | null {
  const o = realmSite(g);
  const st = o ? RUNTIME.get(g)?.stays.get(a.id) : undefined;
  if (!o || !st || !(st.base > g.now)) return null;
  const [cx, cy] = outpostCentre(o);
  const near = sps.filter((s) => dist(s.x, s.y, cx, cy) <= HAUNT_RANGE);
  return near.length ? near : null;
}

/** What the profile and the hover tag say an adventurer at (or bound for) the stockade is doing, or null. */
export function outpostDoing(g: Game, a: AgentState): string | null {
  if (a.task.ref !== OUTPOST_REF || !g.world.outpost) return null;
  if (a.task.kind === 'trade') return OUTPOST_DOING.trade;
  const st = RUNTIME.get(g)?.stays.get(a.id);
  if (st?.phase === 'home') return OUTPOST_DOING.home;
  return g.world.inOutpost(a.x, a.y) ? OUTPOST_DOING.rest : OUTPOST_DOING.out;
}

/** Offline catch-up: the realm keeps stopping at the stockade. */
export function outpostCoarse(g: Game, step: number) {
  if (!g.world.outpost) return;
  const rt = outpostRuntime(g);
  rt.coarse += step;
  if (rt.coarse < COARSE_VISIT_EVERY) return;
  const n = Math.floor(rt.coarse / COARSE_VISIT_EVERY);
  rt.coarse -= n * COARSE_VISIT_EVERY;
  ensureOutpost(g.s).tally += n;
}
