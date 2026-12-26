/**
 * The posted hunt (docs/design/wild2.md, "Release 2, slice 1"): one named beast of the wild at a time, at a spot off the
 * road between two hubs, on every Contract Board of a server realm; whoever slays it is owed its pay at the far end's board.
 * The posting is the board's (`ContractsState.hunt`: the page reads it, no plan needed), what a player took and is owed is
 * their own (`wildHunt`). The beast is raised when somebody comes near, and is never saved. Solo has none of it.
 */
import { RNG } from '../../core/rng';
import { dist } from '../../core/util';
import { ELITE_MOD, eliteFirstName } from '../../data/elites';
import { MONSTER } from '../../data/monsters';
import { REALM2_BEACONS, REALM2_CROSSINGS } from '../../data/realm2';
import { HUNT_COLOR, HUNT_DUE_MAX, HUNT_GOLD_PER_LEVEL, HUNT_HEAD_START, HUNT_LINES, HUNT_MODS, HUNT_ROAD_CAP, HUNT_ROAD_SHARE, HUNT_SLOT, HUNT_WAYS, WILD_HUNT } from '../../data/wildlands';
import { charOf, mine, refOf } from '../actor';
import { contractsOf } from '../contracts';
import { applyElite } from '../elites';
import type { Game, Monster, Ref } from '../game';
import type { AgentState } from '../state';
import { fightGoesOn, type Payee } from '../shares';
import { compass } from '../townkit';
import { wildAbed } from '../wildbeasts';
import type { BigWorld } from './bigworld';
import { CHUNK } from './chunk';
import { CN } from './chunkstore';
import type { RouteLeg } from './plan';

/** What is posted, whole: a later release may choose otherwise, this one keeps its word. */
export interface HuntPosting {
  /** Which posting: `floor(realm time / HUNT_SLOT)`. */
  slot: number;
  kind: string;
  name: string;
  level: number;
  /** Its ground (a tile), and that ground in words ("near the Fen Road, 120 tiles south of Hollin Cross"). */
  x: number;
  y: number;
  spot: string;
  /** Hub ids, and their names. */
  from: string;
  to: string;
  fromName: string;
  toName: string;
  gold: number;
  /** Tiles of road from the one end to the other by the spot. */
  road: number;
  /** Who slew it. Then it is over: nobody is waiting for another. */
  by?: string;
}

/** A pay to collect, for as long as it takes. */
export interface HuntDue {
  slot: number;
  name: string;
  to: string;
  toName: string;
  gold: number;
}

/** A player's own part. */
export interface HuntOwn {
  /** The posting they took (it means nothing once that one is over: a taker is never held). */
  took?: number;
  due?: HuntDue[];
}

/** Players this near its ground raise it; with nobody within HUNT_GONE of it, it is put away. */
const HUNT_NEAR = 38;
const HUNT_GONE = 70;
/** Seconds past its slot that a fight may still last. */
const HUNT_LATE = 600;
/** An adventurer sent to it raises it from here. */
const AGENT_NEAR = 12;
/** Out of anybody's sight nothing is raised for them: once a posting, on this chance, they have slain it. */
const AGENT_WINS = 0.5;
/** ...is one this much above it (it has an elite's life), and is given this long. */
const AGENT_OVER = [3, 12] as const;
const AGENT_TIME = 1800;
/** How far off the road it keeps, and the least road between it and either end. */
const OFF_ROAD = [9, 16] as const;
const OFF_HUB = 45;
/** Every so many tiles of the way are looked at. */
const STEP = 10;

interface Runtime {
  beast: Monster | null;
  /** When the tick next looks. */
  next: number;
  /** The slot nothing could be chosen for. */
  none?: number;
  hunter?: { id: string; until: number };
  /** The slot an adventurer has had their one try at on sleeping ground. */
  tried?: number;
}
const RUNTIME = new WeakMap<Game, Runtime>();
function rtOf(g: Game): Runtime {
  let rt = RUNTIME.get(g);
  if (!rt) RUNTIME.set(g, (rt = { beast: null, next: 0 }));
  return rt;
}

export const huntSlot = (t: number) => Math.floor(t / HUNT_SLOT);
export const huntEnds = (h: { slot: number }) => (h.slot + 1) * HUNT_SLOT;
/** The posting anyone may still slay. */
export const openHunt = (g: Game): HuntPosting | null => {
  const h = g.s.contracts.hunt;
  return h && !h.by && huntEnds(h) > g.now ? h : null;
};
const bigOf = (g: Game) => (g.world as unknown as { big?: BigWorld }).big;

/** The choice's own dice: nothing else in the realm draws from them. */
const huntRng = (seed: number, slot: number) => new RNG((seed ^ Math.imul(slot + 11, 0x3d4d51cb) ^ 0x5a17e9c3) >>> 0);

/** The slot's kind: each block of slots has every kind once, in an order of its own. */
export function huntKind(seed: number, slot: number): string {
  const left = [...new Set(HUNT_WAYS.map((w) => w.kind))];
  const n = left.length;
  const r = huntRng(seed, -1 - Math.floor(slot / n));
  const order: string[] = [];
  while (left.length) order.push(left.splice(r.int(0, left.length - 1), 1)[0]);
  return order[slot % n];
}

/** What a posting pays: by the level as a bounty does, and a little for the road. */
export const huntGold = (level: number, road: number) => Math.round(HUNT_GOLD_PER_LEVEL * level * (1 + Math.min(HUNT_ROAD_CAP, (road / 1000) * HUNT_ROAD_SHARE)));

/** The posting of a slot on this ground, or null when no spot will do. The same for the same seed, slot and world. */
export function chooseHunt(big: BigWorld, seed: number, slot: number): HuntPosting | null {
  const { plan } = big;
  const r = huntRng(seed, slot);
  const def = MONSTER[huntKind(seed, slot)];
  const [lo, hi] = def.band!;
  const land = plan.regions().findIndex((z) => z.id === def.region);
  const ways = HUNT_WAYS.filter((w) => w.kind === def.id && w.ends.every((id) => plan.hub(id)?.woven));
  const first = r.int(0, Math.max(0, ways.length - 1));
  const back = r.chance(0.5);
  for (let k = 0; k < ways.length; k++) {
    const way = ways[(first + k) % ways.length];
    const nodes = [way.ends[0], ...(way.via ?? []), way.ends[1]];
    if (back) nodes.reverse();
    const legs: RouteLeg[] = [];
    let whole = true;
    for (let i = 1; i < nodes.length; i++) {
      const part = plan.routeBetween(nodes[i - 1], nodes[i]);
      if (part) legs.push(...part);
      else whole = false;
    }
    if (!whole) continue;
    const from = plan.hub(nodes[0])!;
    const to = plan.hub(nodes[nodes.length - 1])!;
    const spots: [number, number][] = [];
    for (const leg of legs)
      for (let d = 0; d < leg.len; d += STEP) {
        const [x, y] = plan.pointAlong(leg, d);
        const [glo, ghi] = plan.groundBandAt(x, y);
        // (the level it will have is one the ground has too)
        if (plan.regionAt(x, y) !== land || Math.max(glo, lo) > Math.min(ghi, hi) || plan.safeAt(x, y)) continue;
        if (plan.hubs().some((h) => dist(h.x, h.y, x, y) < OFF_HUB)) continue;
        spots.push([Math.floor(x), Math.floor(y)]);
      }
    const road = Math.round(legs.reduce((n, l) => n + l.len, 0));
    for (let i = 0; i < 24 && spots.length; i++) {
      const [rx, ry] = r.pick(spots);
      const off = () => r.int(OFF_ROAD[0], OFF_ROAD[1]) * (r.chance(0.5) ? 1 : -1);
      const [x, y] = r.chance(0.5) ? [rx + off(), ry + r.int(-6, 6)] : [rx + r.int(-6, 6), ry + off()];
      if (!goodGround(big, x, y) || plan.regionAt(x, y) !== land || plan.safeAt(x, y)) continue;
      const [glo, ghi] = plan.groundBandAt(x, y);
      const top = Math.min(ghi, hi);
      const low = Math.max(glo, lo);
      if (low > top) continue;
      // (from the road on foot, and not by a long way round)
      const path = big.walkable(rx, ry) ? big.findPath(rx, ry, x, y, 3000) : null;
      if (!path?.length || path.length > 60) continue;
      const level = r.int(Math.ceil((low + top) / 2), top);
      const mod = r.pick(HUNT_MODS);
      const name = `${eliteFirstName((a) => r.pick(a))} the ${r.pick(ELITE_MOD[mod].epithets)}`;
      return { slot, kind: def.id, name, level, x, y, spot: spotWords(big, x, y, dist(from.x, from.y, x, y) < dist(to.x, to.y, x, y) ? from : to), from: from.id, to: to.id, fromName: from.name, toName: to.name, gold: huntGold(level, road), road };
    }
  }
  return null;
}

/** Room to fight in. */
function goodGround(big: BigWorld, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!big.walkable(x + dx, y + dy)) return false;
  return true;
}

/** A spot in words: the nearest thing with a name, and how far it is from `h`, the nearer of its two towns. */
function spotWords(big: BigWorld, x: number, y: number, h: { x: number; y: number; name: string }): string {
  const { plan } = big;
  let name = plan.regionName(plan.regionAt(x, y));
  let best = 160;
  for (const { id, name: n } of [...REALM2_CROSSINGS, ...REALM2_BEACONS]) {
    const at = plan.node(id);
    const d = at ? dist(at.x, at.y, x, y) : Infinity;
    if (d < best) (best = d), (name = n);
  }
  return `near ${name}, ${Math.round(dist(h.x, h.y, x, y) / 10) * 10} tiles ${compass(x - h.x, y - h.y)} of ${h.name}`;
}

/** Of a chunked realm's worldTick: the board's posting, and its beast while somebody is about. Looks once a second. */
export function huntTick(g: Game): void {
  if (!WILD_HUNT.on) return;
  const rt = rtOf(g);
  if (g.now < rt.next && rt.next - g.now <= 2) return;
  rt.next = g.now + 1;
  const big = bigOf(g);
  if (!big) return;
  const C = g.s.contracts;
  const slot = huntSlot(g.now);
  if (rt.beast?.dead) rt.beast = null;
  if (C.hunt?.slot !== slot) {
    // (a fight that began in time ends in peace: struck by one still there, or after somebody, though it drops its quarry at times)
    const b = rt.beast;
    if (b && C.hunt && !C.hunt.by && g.now < huntEnds(C.hunt) + HUNT_LATE && (b.target || fightGoesOn(g, b)) && about(g, C.hunt, HUNT_GONE, rt)) return;
    if (!g.roster.length || rt.none === slot) return;
    putAway(g, rt);
    const h = chooseHunt(big, g.s.seed, slot);
    if (h) C.hunt = h;
    else delete C.hunt, (rt.none = slot);
    rt.hunter = undefined;
    g.emit('contracts');
  }
  const h = C.hunt;
  if (!h || h.by) return putAway(g, rt);
  if (rt.hunter && g.now >= rt.hunter.until) rt.hunter = undefined;
  if (rt.beast) {
    if (!about(g, h, HUNT_GONE, rt)) putAway(g, rt); // (with a quarry too: stuck behind a rock it would never give up)
    return;
  }
  if (about(g, h, HUNT_NEAR, rt)) rt.beast = raise(g, h);
  else outOfSight(g, h, rt);
}

/** Has a player who is here taken this posting? */
const takenBy = (g: Game, h: HuntPosting): boolean => g.roster.some((a) => a.mine.contracts?.wildHunt?.took === h.slot);

/**
 * The adventurer sent to it has come to its ground, which sleeps: no player is near and no beast is raised, as with every
 * fight of the coarse step. They have their one try, by the slot's own dice; it stays the player's who has taken it meanwhile.
 */
function outOfSight(g: Game, h: HuntPosting, rt: Runtime): void {
  const w = rt.hunter && rt.tried !== h.slot ? g.sim.byId(rt.hunter.id) : undefined;
  if (!w?.online || dist(w.x, w.y, h.x, h.y) > AGENT_NEAR || isAwake(g, h.x, h.y) || takenBy(g, h)) return;
  rt.tried = h.slot;
  rt.hunter = undefined;
  if (huntRng(g.s.seed ^ 0x2f6b, h.slot).chance(AGENT_WINS)) fallen(g, h, [], w);
}

/** Is anyone the beast is raised for this near its ground? */
function about(g: Game, h: HuntPosting, near: number, rt: Runtime): boolean {
  for (const a of g.roster) {
    const c = charOf(g, a);
    if (!a.rt.delve && dist(c.x, c.y, h.x, h.y) <= near) return true;
  }
  const w = rt.hunter && g.sim.byId(rt.hunter.id);
  return !!w && w.online && dist(w.x, w.y, h.x, h.y) <= (rt.beast ? near : AGENT_NEAR) && isAwake(g, h.x, h.y);
}

/** Ground the realm runs step by step (a player is about); elsewhere an errand is the coarse step's, and raises nothing. */
const isAwake = (g: Game, x: number, y: number): boolean => !!bigOf(g)?.store.awake(Math.floor(y / CHUNK) * CN + Math.floor(x / CHUNK));

function raise(g: Game, h: HuntPosting): Monster | null {
  const def = MONSTER[h.kind];
  if (!def) return null;
  const at = standAt(g, h.x, h.y);
  if (!at) {
    // (the ground has changed since it was posted, and the slot has no other: the next one brings one)
    rtOf(g).none = h.slot;
    delete g.s.contracts.hunt;
    return null;
  }
  const m = g.spawnLoose(def, h.level, at[0] + 0.5, at[1] + 0.5);
  const mod = HUNT_MODS.find((id) => ELITE_MOD[id].epithets.some((e) => h.name.endsWith(e))) ?? HUNT_MODS[0];
  applyElite(m, [mod], h.name);
  // (an elite goes for whoever comes near; this one keeps its kind's ways)
  m.def = def;
  m.elite!.color = HUNT_COLOR;
  if (def.behavior === 'cairn') m.heaped = true;
  return m;
}

function standAt(g: Game, x: number, y: number): [number, number] | null {
  for (let k = 0; k <= 6; k++)
    for (let dy = -k; dy <= k; dy++)
      for (let dx = -k; dx <= k; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === k && g.world.walkable(x + dx, y + dy)) return [x + dx, y + dy];
  return null;
}

function putAway(g: Game, rt: Runtime): void {
  const m = rt.beast;
  if (!m) return;
  rt.beast = null;
  if (m.dead) return;
  m.dead = true;
  g.monsters = g.monsters.filter((x) => x !== m);
}

/** Of killMonster: is it the posted beast? Every player paid for the kill is owed the pay, an adventurer has theirs at once. */
export function huntDeath(g: Game, m: Monster, killer: Ref, pay: readonly Payee[]): void {
  const rt = RUNTIME.get(g);
  const h = g.s.contracts.hunt;
  if (!rt || rt.beast !== m || !h || h.by) return;
  rt.beast = null;
  rt.hunter = undefined;
  const names: string[] = [];
  for (const { a } of pay)
    g.withActor(a, () => {
      names.push(g.p.name);
      const own = (contractsOf(mine(g)).wildHunt ??= {});
      const due = (own.due ??= []);
      // (slain without taking it, there is no end to them: a full list grows by the sum, never by the row, once per town)
      const old = due.length >= HUNT_DUE_MAX ? due.find((d) => d.to === h.to) : undefined;
      if (old) old.gold += h.gold;
      else due.push({ slot: h.slot, name: h.name, to: h.to, toName: h.toName, gold: h.gold });
      delete own.took;
      g.say('', `${h.name} is slain. The Contract Board at ${h.toName} owes you ${h.gold}g.`, 'loot', HUNT_COLOR);
      g.toast(`Hunt done: collect ${h.gold}g at ${h.toName}`, HUNT_COLOR);
    });
  fallen(g, h, names, names.length ? undefined : g.sim.byId(killer));
}

/** The board's end of it: slain by these players, or by `w`, an adventurer, who is paid at once. */
function fallen(g: Game, h: HuntPosting, names: string[], w: AgentState | undefined): void {
  if (w) {
    w.gold += h.gold;
    g.ledger('in', 'contracts', h.gold);
    g.sim.recordDeed(w, `Slew ${h.name}, ${h.spot}.`);
    names.push(w.name);
  }
  h.by = names.length ? names.join(' and ') : 'the wild';
  g.say('', `${h.by} slew ${h.name}, the ${MONSTER[h.kind].name} posted on the Contract Boards.`, 'event', HUNT_COLOR);
  if (w) {
    // (the words by the posting, not by anybody's dice)
    const line = HUNT_LINES[h.slot % HUNT_LINES.length].replace('{mob}', h.name).replace('{spot}', h.spot);
    if (g.sim.director.claim(w)) g.say(w.name, line, 'world');
  }
  g.emit('contracts');
}

export type HuntResult = 'ok' | 'gone' | 'owed' | 'elsewhere';

/** The acting player takes the posting (at any board). */
export function takeHunt(g: Game): HuntResult {
  const h = openHunt(g);
  if (!h) return 'gone';
  const own = (contractsOf(mine(g)).wildHunt ??= {});
  if ((own.due?.length ?? 0) >= HUNT_DUE_MAX) return 'owed';
  own.took = h.slot;
  g.toast(`${h.name}: ${h.spot}`, HUNT_COLOR);
  g.emit('contracts');
  return 'ok';
}

/** The acting player collects what the board they stand at owes them (the op asks for a board; this, for the right one). */
export function collectHunt(g: Game): HuntResult {
  const own = contractsOf(mine(g)).wildHunt;
  if (!own?.due?.length) return 'gone';
  const got = own.due.filter((d) => paidHere(g, d));
  if (!got.length) return 'elsewhere';
  own.due = own.due.filter((d) => !got.includes(d));
  if (!own.due.length) delete own.due;
  const gold = got.reduce((n, d) => n + d.gold, 0);
  g.credit(refOf(g), gold, 'contract');
  g.ledger('in', 'contracts', gold);
  g.toast(`The board pays you ${gold}g for ${got.map((d) => d.name).join(' and ')}`, HUNT_COLOR);
  g.emit('inv');
  g.emit('contracts');
  return 'ok';
}

/** The hub whose board the acting player stands at. */
const huntHub = (g: Game): string | undefined => bigOf(g)?.plan.nearestHub(g.p.x, g.p.y, true)?.id;

/** Does the board the acting player stands at pay `d`: its own town's, or any board once the map has no such town? */
export const paidHere = (g: Game, d: HuntDue): boolean => {
  const here = huntHub(g);
  return !!here && (d.to === here || !bigOf(g)!.plan.hub(d.to));
};

// ---- the adventurers (realm/folk.ts)

/** Ground for a fight errand of `id`, of combat level `cl`: the posting's, for one at a time, once players have had their time with it. */
export function huntErrand(g: Game, id: string, cl: number): HuntPosting | null {
  const h = openHunt(g);
  if (!h || cl < h.level + AGENT_OVER[0] || cl > h.level + AGENT_OVER[1] || wildAbed(g, MONSTER[h.kind])) return null;
  const rt = rtOf(g);
  if (rt.hunter || g.now < h.slot * HUNT_SLOT + HUNT_HEAD_START || rt.none === h.slot || rt.tried === h.slot) return null;
  if (takenBy(g, h)) return null;
  rt.hunter = { id, until: g.now + AGENT_TIME };
  return h;
}

/** Is `m` the posted beast, and `id` who went out for it? */
export function huntPrey(g: Game, id: string, m: Monster): boolean {
  const rt = RUNTIME.get(g);
  return !!rt && rt.beast === m && rt.hunter?.id === id;
}

/** Mends both parts of a loaded save (`migrate`). */
export function sanitizeHunt(raw: any): void {
  const C = raw?.contracts;
  if (!C || typeof C !== 'object') return;
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const s = (v: unknown) => typeof v === 'string' && v.length > 0;
  const h = C.hunt;
  if (h !== undefined && !(h && typeof h === 'object' && s(h.kind) && Object.hasOwn(MONSTER, h.kind) && [h.slot, h.level, h.x, h.y, h.gold, h.road].every(n) && [h.name, h.spot, h.from, h.to, h.fromName, h.toName].every(s) && (h.by === undefined || s(h.by)))) delete C.hunt;
  const own = C.wildHunt;
  if (own === undefined) return;
  if (!own || typeof own !== 'object' || Array.isArray(own)) return void delete C.wildHunt;
  if (own.took !== undefined && !n(own.took)) delete own.took;
  if (own.due !== undefined) {
    own.due = Array.isArray(own.due) ? own.due.filter((d: any) => d && typeof d === 'object' && n(d.slot) && n(d.gold) && [d.name, d.to, d.toName].every(s)) : [];
    if (!own.due.length) delete own.due;
  }
}
