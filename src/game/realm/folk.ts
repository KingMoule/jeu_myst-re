// R2-live (docs/design/r2-live.md §4): the bodies of a chunked realm's adventurers. Each has an errand (a ground, a
// bench, the market, the yard); far from every player they follow it along the roads' polylines, a step a second; near
// one they walk tile paths and at work strike real monsters and empty real nodes. The coarse step (sim.ts) books the
// act the body is out doing, and none while real blows and nodes pay them. DOM-free.
import { RNG } from '../../core/rng';
import { dist } from '../../core/util';
import type { GatherNodeDef } from '../../data/items';
import { levelForXp, type SkillId } from '../../data/skills';
import { charOf } from '../actor';
import type { Game, Monster } from '../game';
import { dropBroke } from '../needs';
import { seasonSkill } from '../seasons';
import { GATHER_SKILLS, MASON_SKILLS, isMason, type Runtime } from '../sim';
import type { AgentState } from '../state';
import type { GatherNode } from '../world';
import { CHUNK } from './chunk';
import { CN } from './chunkstore';
import { COMPANY, CROWD, LIVE_OUT, LIVE_R, PLANS_PER_TICK, type Act, type Body, type FolkLink } from './folkkit';
import type { RealmSite } from './content';
import type { RealmGameWorld } from './harness';
import type { DistrictInfo, HubInfo, RealmPlan } from './plan';
import { GROUNDS, townOf } from './town';
import { townWays, type TownWays } from './townways';

/** Each body is looked after once in this many ticks (a second at the realm's 20 Hz). */
const SLOTS = 20;
/** Tiles a second on foot. */
const PACE = 4;
const PRUNE_S = 10;
const COMPANY_S = 15;
/** How far about a player a ground is looked for. */
const BESIDE_R = 60;
/** Company is sent onto ground this far from the player, no nearer. */
const COMPANY_NEAR = 20;
/** The look for a monster, and how far; how long without one before they try elsewhere about their spot. */
const LOOK_S = 1.5;
const FOE_R = 10;
const PLAYER_R = 5;
const WANDER_S = 10;
const NODE_R = 14;
/** Traders and crafters stand this close to the market's door or the bench. */
const STALL_R = 3;
/** ...and of the market's, where a third of the hunters and gatherers come. */
const SQUARE_R = 5;
/** How long before the start their first errand may have begun (a walk across the open lands). */
const SETTLE_S = 900;
/** The capital's stations a craft errand goes to. */
const BENCHES: readonly string[] = ['forge', 'workbench', 'hearth', 'alembic', 'lodge', 'tannery'];
/** A drawn town: at most this many at one station's door; the next in line wait at the nearest meeting spot. */
const AT_COUNTER = 3;
/** ...so many of them, a minute at most (s): the others, and whoever is not called up by then, do without the counter. */
const IN_LINE = 3;
const LINE_S = 60;
/** Home is within this many tiles of a meeting spot, on the paving of a street or square. */
const MEET_R = 2;
const PAVING: readonly number[] = (['cobble', 'sett', 'earth', 'gravel', 'steps', 'plank'] as const).map((g) => GROUNDS.indexOf(g));

/** A spawner of level `l` suits an adventurer of combat level `cl`. */
const suits = (l: number, cl: number) => l >= cl - 8 && l <= cl + 1;
/** Within LIVE_R on both axes. */
const about = (x: number, y: number, px: number, py: number) => Math.abs(x - px) <= LIVE_R && Math.abs(y - py) <= LIVE_R;
const working = (act: Act) => act === 'fight' || act === 'gather';

/** Where a fight or gather errand goes, and what is gathered there ('' for a fight). */
interface Spot {
  at: [number, number];
  yields: string;
}

/** A meeting spot of a drawn town and the tiles about it where one may stand (their middles). */
interface Meet {
  x: number;
  y: number;
  tiles: [number, number][];
}

/** A station of a drawn town: the tiles about its door, and where the next in line wait. */
interface Counter {
  tiles: readonly [number, number][];
  meet: Meet;
}

/** What a district holds for the errands. */
interface Holding {
  nodes: { x: number; y: number; def: GatherNodeDef }[];
  /** Spawners, the elites left out. */
  haunts: { x: number; y: number; level: number }[];
  /** The lowest node level of each skill there, and the highest haunt's level (0: none). */
  low: Partial<Record<SkillId, number>>;
  top: number;
}

/** A chunk is pure, so what a district holds is its plan's alone: read once, by seed and generation. */
const HELD = new Map<string, { chunks: Map<number, number[]>; read: Map<number, Holding> }>();

/** The chunks each district reaches into (the plan asked every 16 tiles). */
function chunksOf(plan: RealmPlan): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (let y = 8; y < CN * CHUNK; y += 16)
    for (let x = 8; x < CN * CHUNK; x += 16) {
      const d = plan.districtAt(x, y);
      if (d < 0) continue;
      const id = Math.floor(y / CHUNK) * CN + Math.floor(x / CHUNK);
      const list = out.get(d);
      if (!list) out.set(d, [id]);
      else if (!list.includes(id)) list.push(id);
    }
  return out;
}

export class Folk implements FolkLink {
  readonly bodies = new Map<string, Body>();
  /** The bodies' own rolls: never the Sim's or the Game's. */
  readonly r: RNG;
  readonly w: RealmGameWorld;
  private readonly capital: HubInfo;
  /** The walkable tiles about each bench and about the market's door (their middles): whoever comes chooses one. */
  private readonly benches: readonly (readonly [number, number][])[];
  private readonly stalls: readonly [number, number][];
  /** The meeting spots of the capital's plan (none: a hub without one). */
  private readonly meets: readonly Meet[];
  /** A drawn town's counters, by each of their standing tiles (the very arrays an errand is sent to). */
  private readonly counters = new Map<[number, number], Counter>();
  /** The counter a body's errand is at. */
  private readonly bound = new WeakMap<Body, Counter>();
  /** 0: it has a place at its counter; above: its number in the line. A new errand is a new Body and holds nothing. */
  private readonly turnOf = new WeakMap<Body, number>();
  private numbers = 0;
  /** When a body joined its counter's line. */
  private readonly lineAt = new WeakMap<Body, number>();
  /** The drawn towns (their hub, the ways through and round them). */
  private readonly towns: readonly { x: number; y: number; ways: TownWays }[];
  /** When each fighter last had a monster in hand, or tried elsewhere. */
  private readonly foeAt = new WeakMap<Body, number>();
  /** Seconds of real work not yet taken off a coarse step. */
  private readonly done = new WeakMap<AgentState, number>();
  private slot = 0;
  /** Paths asked of the map this tick. */
  private plans = 0;
  private pruneAt = 0;
  private companyAt = 0;
  /** The errors already told (place and message). */
  private readonly seen = new Set<string>();
  private readonly nearby: AgentState[] = [];

  constructor(readonly g: Game) {
    this.w = g.world as RealmGameWorld;
    this.r = new RNG((g.s.seed ^ Math.floor(g.s.time) ^ 0x0f01c) >>> 0);
    this.capital = this.w.big.plan.hubs().find((h) => h.woven && h.kind === 'capital')!;
    this.towns = this.w.big.plan.hubs().flatMap((h) => {
      const t = townOf(h.id);
      return t ? [{ x: h.x, y: h.y, ways: townWays(t) }] : [];
    });
    const h = this.capital;
    const stations = this.w.big.sitesIn(h.x - h.safe, h.y - h.safe, h.x + h.safe, h.y + h.safe).filter((s) => s.kind === 'station');
    const benches = stations.filter((s) => BENCHES.includes(s.ref ?? '')).map((s) => ({ s, tiles: this.standing(s) })).filter((b) => b.tiles.length);
    this.benches = benches.map((b) => b.tiles);
    const door = stations.find((s) => s.ref === 'market');
    this.stalls = door ? this.standing(door, SQUARE_R) : [];
    this.meets = this.meetings();
    if (this.meets.length) {
      for (const b of benches) this.counter(b.s, b.tiles);
      if (door) this.counter(door, this.stalls);
    }
  }

  /** A drawn town's meeting spots, each with its free paving: no seat of a resident's, no door, no stand. */
  private meetings(): Meet[] {
    const h = this.capital;
    const town = townOf(h.id);
    if (!town) return [];
    const { seats, plots, props, meet } = town.plan;
    const kept = new Set<string>();
    const keep = (p: readonly [number, number] | null | undefined) => p && kept.add(`${p[0]},${p[1]}`);
    for (const s of Object.values(seats)) for (const p of [...s.work, s.rain, ...s.dusk, s.night]) keep(p);
    for (const p of plots) keep(p.door);
    for (const p of props) keep(p.stand);
    const out: Meet[] = [];
    for (const [mx, my] of Object.values(meet)) {
      const tiles: [number, number][] = [];
      for (let dy = my - MEET_R; dy <= my + MEET_R; dy++)
        for (let dx = mx - MEET_R; dx <= mx + MEET_R; dx++)
          if (PAVING.includes(town.cell(dx, dy)) && !kept.has(`${dx},${dy}`) && this.w.walkable(h.x + dx, h.y + dy)) tiles.push([h.x + dx + 0.5, h.y + dy + 0.5]);
      if (tiles.length) out.push({ x: h.x + mx, y: h.y + my, tiles });
    }
    return out;
  }

  private counter(s: RealmSite, tiles: readonly [number, number][]) {
    let meet = this.meets[0];
    for (const m of this.meets) if (dist(s.x, s.y, m.x, m.y) < dist(s.x, s.y, meet.x, meet.y)) meet = m;
    const c: Counter = { tiles, meet };
    for (const t of tiles) this.counters.set(t, c);
  }

  /** The middles of the walkable tiles within `r` of a station, its door's own left free. */
  private standing(s: RealmSite, r = STALL_R): [number, number][] {
    const out: [number, number][] = [];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if ((dx || dy) && this.w.walkable(s.x + dx, s.y + dy)) out.push([s.x + dx + 0.5, s.y + dy + 0.5]);
    return out;
  }

  /**
   * Before anyone plays: what the open districts hold is read (~160 ms, kept by seed), and whoever is online is already
   * out on an errand, most of them there, so the first player does not meet the whole realm setting off from one square.
   */
  settle() {
    dropBroke(this.g);
    for (const d of this.open()) this.holding(d);
    for (const a of this.g.sim.online())
      try {
        const b = this.errand(a);
        this.far(a, b, this.r.range(0, SETTLE_S));
        if (b.phase === 'work') b.until = this.g.now + this.r.range(10, b.until - this.g.now);
        this.g.sim.grid.move(a);
      } catch (e) {
        this.drop(a, e);
      }
  }

  /**
   * A drawn town: the paving by one of its meeting spots, nobody else's tile while one is free (two rolls, whatever is
   * found). A hub without a plan: a spot of its yard asked of the map, with an answer that always stands.
   */
  home(a: AgentState): [number, number] {
    if (this.meets.length) return this.untaken(a, this.r.pick(this.meets).tiles);
    const h = this.capital;
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(h.x + this.r.range(-14, 14));
      const y = Math.floor(h.y + this.r.range(-14, 14));
      if (this.w.walkable(x, y)) return [x + 0.5, y + 0.5];
    }
    return [this.w.startAt.x, this.w.startAt.y];
  }

  tick(dt: number): void {
    const g = this.g;
    const now = g.now;
    if (now >= this.pruneAt) {
      this.pruneAt = now + PRUNE_S;
      this.prune();
    }
    if (now >= this.companyAt) {
      this.companyAt = now + COMPANY_S;
      try {
        this.company();
      } catch (e) {
        this.companyAt = now + 60;
        this.report('company', e);
      }
    }
    const on = g.sim.online();
    this.plans = 0;
    this.slot = (this.slot + 1) % SLOTS;
    for (let i = 0; i < on.length; i++) {
      const a = on[i];
      try {
        let b = this.bodies.get(a.id);
        if (i % SLOTS === this.slot) b = this.second(a, b, dt * SLOTS);
        if (b?.live) this.liveStep(a, b, dt);
      } catch (e) {
        this.drop(a, e);
      }
    }
  }

  act(a: AgentState): Act | undefined {
    const act = this.bodies.get(a.id)?.act;
    return act === 'fight' || act === 'gather' || act === 'craft' ? act : undefined;
  }
  working(a: AgentState): boolean {
    const b = this.bodies.get(a.id);
    return !!b && b.live && b.phase === 'work' && working(b.act);
  }
  paid(a: AgentState): number {
    const s = this.done.get(a) ?? 0;
    this.done.delete(a);
    return s;
  }
  live(a: AgentState): boolean {
    return this.bodies.get(a.id)?.live ?? false;
  }
  body(a: AgentState): Body | undefined {
    return this.bodies.get(a.id);
  }
  where(a: AgentState): string {
    return this.w.placeName(a.x, a.y);
  }

  /** One body's turn of the second: its errand, whether a player is near, its far step. */
  private second(a: AgentState, b: Body | undefined, seconds: number): Body {
    if (!b) b = this.errand(a);
    else if (a.deaths !== b.deaths) {
      // they woke at home (a coarse death moves nobody: the body does)
      [a.x, a.y] = this.home(a);
      b.live = false;
      b = this.errand(a);
    }
    if (this.turnOf.get(b)) this.turn(a, b);
    const d = this.nearest(a);
    if (!b.live && d <= LIVE_R) {
      // (no ground to stand on: they stay far, unseen)
      const s = this.snap(a.x, a.y, 6);
      if (s) {
        a.x = s[0] + 0.5;
        a.y = s[1] + 0.5;
        b.live = true;
        this.g.sim.runtimeOf(a).path = [];
      }
    } else if (b.live && d > LIVE_OUT) {
      b.live = false;
      this.foeAt.delete(b);
      this.still(this.g.sim.runtimeOf(a), a.id);
    }
    if (!b.live) this.far(a, b, seconds);
    this.g.sim.grid.move(a);
    return this.bodies.get(a.id)!;
  }

  /** Tiles to the nearest player, on the longer axis. */
  private nearest(a: AgentState): number {
    const g = this.g;
    let best = Infinity;
    for (let i = 0; i < g.roster.length; i++) {
      const c = charOf(g, g.roster[i]);
      best = Math.min(best, Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)));
    }
    return best;
  }

  /** How many adventurers are within LIVE_R of a spot. */
  private crowd(x: number, y: number): number {
    const list = this.nearby;
    list.length = 0;
    this.g.sim.grid.near(x, y, LIVE_R * 1.5, list);
    let n = 0;
    for (let i = 0; i < list.length; i++) if (about(list[i].x, list[i].y, x, y)) n++;
    return n;
  }

  /** What they set out to do next: the coarse step's own weights, after the walk to market and the odd rest. */
  private errand(a: AgentState): Body {
    const r = this.r;
    const p = a.personality;
    const old = this.bodies.get(a.id);
    let act: Act;
    if (old && (old.act === 'fight' || old.act === 'gather') && r.chance(0.35)) act = 'trade';
    else if (r.chance(0.08)) act = 'idle';
    else {
      // (sim.ts abstractAct's fightW and craftW)
      const fightW = p === 'grinder' ? 0.75 : p === 'hunter' ? 0.6 : p === 'casual' ? 0.35 : p === 'merchant' ? 0.2 : 0.1;
      const craftW = p === 'crafter' ? 0.55 : p === 'merchant' ? 0.25 : p === 'hunter' ? 0.15 : 0.08;
      const roll = r.next();
      act = roll < fightW ? 'fight' : roll < fightW + craftW ? 'craft' : 'gather';
    }
    let at: [number, number] | null = null;
    let yields = '';
    if (act === 'fight' || act === 'gather') {
      // (the place is chosen for the errand: only a realm with nothing of the kind leaves them idle)
      const spot = this.place(a, act);
      if (spot) ({ at, yields } = spot);
      else act = 'idle';
    } else if (act === 'craft') {
      if (this.benches.length) at = this.untaken(a, r.pick(this.benches));
    } else if (act === 'trade') at = this.stall(a);
    return this.send(a, act, at ?? this.home(a), yields);
  }

  private stall(a: AgentState): [number, number] | null {
    return this.stalls.length ? this.untaken(a, this.stalls) : null;
  }

  /** One of these tiles where nobody else stands or is going to stand (any of them when all are taken). */
  private untaken(a: AgentState, tiles: readonly [number, number][]): [number, number] {
    const taken = new Set<number>();
    for (const [id, b] of this.bodies) if (id !== a.id) taken.add(Math.floor(b.y) * this.w.mapW + Math.floor(b.x));
    const open = tiles.filter(([x, y]) => !taken.has(Math.floor(y) * this.w.mapW + Math.floor(x)));
    return this.r.pick(open.length ? open : (tiles as [number, number][]));
  }

  /** The place of a fight or gather errand: beside a player (60 %, not over CROWD), else in a district. */
  private place(a: AgentState, act: 'fight' | 'gather'): Spot | null {
    const g = this.g;
    const r = this.r;
    const cl = levelForXp(a.xp.combat);
    // (the skill as the coarse step draws it)
    const skill = act === 'gather' ? (r.chance(0.45) ? seasonSkill(g) : r.pick(isMason(a) ? MASON_SKILLS : GATHER_SKILLS)) : null;
    if (g.roster.length && r.chance(0.6)) {
      const c = charOf(g, r.pick(g.roster));
      if (this.crowd(c.x, c.y) < CROWD) {
        const near = this.beside(a, skill, cl, c.x, c.y);
        if (near) return near;
      }
    }
    return skill ? this.gatherGround(a, skill, cl) : this.fightGround(a, cl);
  }

  /** Ground of theirs about a player: a spawner of their level, or a node their `skill` can work. */
  private beside(a: AgentState, skill: SkillId | null, cl: number, x: number, y: number): Spot | null {
    const big = this.w.big;
    const R = BESIDE_R;
    if (!skill) {
      const s = this.pickSpot(big.spawnersIn(x - R, y - R, x + R, y + R).filter((s) => s.kind !== 'elite' && suits(s.level, cl)));
      return s && { at: s.at, yields: '' };
    }
    const level = levelForXp(a.xp[skill]);
    const s = this.pickSpot(big.nodesIn(x - R, y - R, x + R, y + R).filter((n) => n.def.skill === skill && n.def.level <= level));
    return s && { at: s.at, yields: s.on.def.yields };
  }

  /** The woven lands' districts, pockets left out. */
  private open(): DistrictInfo[] {
    const plan = this.w.big.plan;
    const regions = plan.regions();
    return plan.districts().filter((d) => !d.pocket && regions[d.region].woven);
  }

  private holding(d: DistrictInfo): Holding {
    const big = this.w.big;
    const plan = big.plan;
    const key = `${plan.seed}:${plan.genVersion}`;
    let held = HELD.get(key);
    if (!held) HELD.set(key, (held = { chunks: chunksOf(plan), read: new Map() }));
    let h = held.read.get(d.index);
    if (h) return h;
    h = { nodes: [], haunts: [], low: {}, top: 0 };
    for (const id of held.chunks.get(d.index) ?? []) {
      const x = (id % CN) * CHUNK;
      const y = Math.floor(id / CN) * CHUNK;
      for (const n of big.nodesIn(x, y, x + CHUNK, y + CHUNK)) {
        if (plan.districtAt(n.x, n.y) !== d.index) continue;
        h.nodes.push({ x: n.x, y: n.y, def: n.def });
        h.low[n.def.skill] = Math.min(h.low[n.def.skill] ?? Infinity, n.def.level);
      }
      for (const s of big.spawnersIn(x, y, x + CHUNK, y + CHUNK)) {
        if (s.kind === 'elite' || plan.districtAt(s.x, s.y) !== d.index) continue;
        h.haunts.push({ x: s.x, y: s.y, level: s.level });
        h.top = Math.max(h.top, s.level);
      }
    }
    held.read.set(d.index, h);
    return h;
  }

  /** One of the three nearest of these districts. */
  private nearOf(a: AgentState, list: DistrictInfo[]): DistrictInfo {
    list.sort((x, y) => dist(a.x, a.y, x.centre[0], x.centre[1]) - dist(a.x, a.y, y.centre[0], y.centre[1]));
    return list[this.r.int(0, Math.min(2, list.length - 1))];
  }

  /** A node their skill can work: a district that has one, of their band when one is. Another skill only when none has. */
  private gatherGround(a: AgentState, first: SkillId, cl: number): Spot | null {
    const open = this.open();
    const rest = (isMason(a) ? MASON_SKILLS : GATHER_SKILLS).filter((s) => s !== first).sort((x, y) => a.xp[y] - a.xp[x]);
    for (const skill of [first, ...rest]) {
      const level = levelForXp(a.xp[skill]);
      const has = open.filter((d) => (this.holding(d).low[skill] ?? Infinity) <= level);
      if (!has.length) continue;
      const banded = has.filter((d) => d.band[0] <= cl + 2 && d.band[1] >= cl - 6);
      const d = this.nearOf(a, banded.length ? banded : has);
      const s = this.pickSpot(this.holding(d).nodes.filter((n) => n.def.skill === skill && n.def.level <= level));
      if (s) return { at: s.at, yields: s.on.def.yields };
    }
    return null;
  }

  /** A spawner of their level; none anywhere: the district whose highest is the nearest under them. */
  private fightGround(a: AgentState, cl: number): Spot | null {
    const open = this.open();
    let has = open.filter((d) => this.holding(d).haunts.some((s) => suits(s.level, cl)));
    let top = 0;
    if (!has.length) {
      for (const d of open) if (this.holding(d).top <= cl) top = Math.max(top, this.holding(d).top);
      if (!top) return null;
      has = open.filter((d) => this.holding(d).top === top);
    }
    const d = this.nearOf(a, has);
    const s = this.pickSpot(this.holding(d).haunts.filter((s) => (top ? s.level === top : suits(s.level, cl))));
    return s && { at: s.at, yields: '' };
  }

  /** One of these with ground to stand on beside it (a few tries). */
  private pickSpot<T extends { x: number; y: number }>(list: readonly T[]): { at: [number, number]; on: T } | null {
    for (let i = 0; i < 5 && list.length; i++) {
      const on = this.r.pick(list);
      const at = this.stand(on);
      if (at) return { at, on };
    }
    return null;
  }

  /** The middle of the walkable tile at or beside a thing. */
  private stand(at: { x: number; y: number }): [number, number] | null {
    const s = this.snap(at.x, at.y, 3);
    return s && [s[0] + 0.5, s[1] + 0.5];
  }

  /** The nearest walkable tile within `r` rings of (x, y). */
  private snap(x: number, y: number, r: number): [number, number] | null {
    x = Math.floor(x);
    y = Math.floor(y);
    for (let k = 0; k <= r; k++)
      for (let dy = -k; dy <= k; dy++)
        for (let dx = -k; dx <= k; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === k && this.w.walkable(x + dx, y + dy)) return [x + dx, y + dy];
    return null;
  }

  /** Set them off on an errand to (at): whatever they were about is left. */
  private send(a: AgentState, act: Act, at: [number, number], yields: string): Body {
    const b: Body = {
      act,
      phase: 'go',
      x: at[0],
      y: at[1],
      way: this.way(a.x, a.y, at[0], at[1]),
      until: 0,
      live: this.bodies.get(a.id)?.live ?? false,
      wait: 0,
      stuck: 0,
      yields,
      deaths: a.deaths,
    };
    a.task = { kind: act, until: this.g.now + 600 };
    this.still(this.g.sim.runtimeOf(a), a.id);
    this.bodies.set(a.id, b);
    const c = this.counters.get(at);
    if (c) this.bound.set(b, c);
    return b;
  }

  /** Places taken at a counter, the ones walking up from the line included. */
  private held(c: Counter): number {
    let n = 0;
    for (const b of this.bodies.values()) if (this.bound.get(b) === c && this.turnOf.get(b) === 0) n++;
    return n;
  }

  /** Is anyone in this counter's line before number `n`? */
  private ahead(c: Counter, n: number): boolean {
    for (const b of this.bodies.values()) {
      const m = this.turnOf.get(b);
      if (m && m < n && this.bound.get(b) === c) return true;
    }
    return false;
  }

  /** One in line, looked at once a second: a place free and nobody before them, they walk up. */
  private turn(a: AgentState, b: Body) {
    const c = this.bound.get(b)!;
    if (this.g.now - this.lineAt.get(b)! >= LINE_S) return this.aside(a, b);
    if (this.held(c) >= AT_COUNTER || this.ahead(c, this.turnOf.get(b)!)) return;
    this.turnOf.set(b, 0);
    this.walkTo(a, b, this.untaken(a, c.tiles));
  }

  /** No place at the counter for them now: they do what they came for at one of the town's meeting spots instead. */
  private aside(a: AgentState, b: Body) {
    this.bound.delete(b);
    this.turnOf.delete(b);
    b.apart = true;
    this.walkTo(a, b, this.untaken(a, this.r.pick(this.meets).tiles));
  }

  /** How many wait in this counter's line. */
  private line(c: Counter): number {
    let n = 0;
    for (const b of this.bodies.values()) if (this.turnOf.get(b) && this.bound.get(b) === c) n++;
    return n;
  }

  /** The same errand, another spot of it. */
  private walkTo(a: AgentState, b: Body, at: [number, number]) {
    b.x = at[0];
    b.y = at[1];
    b.way = this.way(a.x, a.y, at[0], at[1]);
    b.stuck = 0;
    this.g.sim.runtimeOf(a).path = [];
  }

  /** Nothing left in hand: no path, no monster (it forgets them too), no node. */
  private still(rt: Runtime, id: string) {
    rt.path = [];
    this.letGo(rt, id);
    rt.node = null;
  }

  private letGo(rt: Runtime, id: string) {
    if (rt.target?.target === id) rt.target.target = null;
    rt.target = null;
  }

  /**
   * The points from a to b: a long way goes by the open roads (every 24 tiles of them), a short one straight. Where a
   * drawn town lies in it, the town leads: by its gates and streets, or round it.
   */
  private way(ax: number, ay: number, bx: number, by: number): [number, number][] {
    const out: [number, number][] = [];
    if (dist(ax, ay, bx, by) > 64) {
      const plan = this.w.big.plan;
      let from = '';
      let to = '';
      let fd = Infinity;
      let td = Infinity;
      for (const n of plan.routes().nodes) {
        if (!n.open) continue;
        const d = dist(ax, ay, n.x, n.y);
        const e = dist(bx, by, n.x, n.y);
        if (d < fd) (fd = d), (from = n.id);
        if (e < td) (td = e), (to = n.id);
      }
      const legs = from && to && from !== to ? plan.routeBetween(from, to) : null;
      if (legs) for (const leg of legs) for (let d = 0; d < leg.len; d += 24) out.push(plan.pointAlong(leg, d));
    }
    out.push([bx, by]);
    for (const t of this.towns) this.byTown(t, ax, ay, out);
    return out;
  }

  /** Lay a way anew where it meets a drawn town: the roads' own points there are its business, not every 24th of them. */
  private byTown(t: { x: number; y: number; ways: TownWays }, ax: number, ay: number, way: [number, number][]) {
    const raw = way.splice(0);
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      const last = i === raw.length - 1;
      if (!last && t.ways.near(p[0] - t.x, p[1] - t.y)) continue;
      t.ways.lead(ax - t.x, ay - t.y, p[0] - t.x, p[1] - t.y, t.x + 0.5, t.y + 0.5, way);
      way.push(p);
      [ax, ay] = p;
    }
  }

  /** Out of every player's sight: along the way, no path and no wall; then their time there. */
  private far(a: AgentState, b: Body, seconds: number) {
    if (b.phase === 'work') {
      if (this.g.now >= b.until) this.errand(a);
      return;
    }
    let left = PACE * seconds;
    while (left > 0 && b.way.length) {
      const [x, y] = b.way[0];
      const d = dist(a.x, a.y, x, y);
      if (d <= left) {
        a.x = x;
        a.y = y;
        b.way.shift();
        left -= d;
      } else {
        a.x += ((x - a.x) / d) * left;
        a.y += ((y - a.y) / d) * left;
        left = 0;
      }
    }
    if (!b.way.length) this.arrive(a, b);
  }

  /** At the end of the way: the work begins, unless its counter is full, when they step over to wait (false). */
  private arrive(a: AgentState, b: Body): boolean {
    const n = this.turnOf.get(b);
    // (in line: `turn` calls them up)
    if (n) return false;
    const c = this.bound.get(b);
    if (c && n === undefined) {
      if (this.held(c) >= AT_COUNTER || this.ahead(c, Infinity)) {
        if (this.line(c) >= IN_LINE) return this.aside(a, b), false;
        this.turnOf.set(b, ++this.numbers);
        this.lineAt.set(b, this.g.now);
        this.walkTo(a, b, this.untaken(a, c.meet.tiles));
        return false;
      }
      this.turnOf.set(b, 0);
    }
    b.phase = 'work';
    b.stuck = 0;
    b.until = this.g.now + (b.act === 'trade' ? this.r.range(20, 60) : b.act === 'idle' ? this.r.range(30, 90) : this.r.range(120, 420));
    return true;
  }

  /** A tick of a body near a player: walk the path, then work, or plan the next hop. */
  private liveStep(a: AgentState, b: Body, dt: number) {
    // (killed since: home already, and the next second gives the new errand)
    if (a.deaths !== b.deaths) return;
    const g = this.g;
    const rt = g.sim.runtimeOf(a);
    const st = rt.stats;
    if (a.hp < st.maxHp) a.hp = Math.min(st.maxHp, a.hp + (st.regen + st.maxHp * (rt.target ? 0.003 : 0.02)) * dt);
    if (rt.path.length) {
      const x = rt.path[0][0] + 0.5;
      const y = rt.path[0][1] + 0.5;
      const d = dist(a.x, a.y, x, y);
      const step = PACE * (1 + st.moveSpeed / 100) * dt;
      if (d <= step) {
        a.x = x;
        a.y = y;
        rt.path.shift();
      } else {
        a.x += ((x - a.x) / d) * step;
        a.y += ((y - a.y) / d) * step;
      }
    }
    if (b.wait > 0) b.wait -= dt;
    if (b.phase === 'work') return this.work(a, b, rt, dt);
    if (rt.path.length || b.wait > 0) return;
    // (the points of the way within 3 tiles are behind them; the spot itself they walk up to)
    while (b.way.length > 1 && dist(a.x, a.y, b.way[0][0], b.way[0][1]) < 3) b.way.shift();
    if (b.way.length === 1 && dist(a.x, a.y, b.way[0][0], b.way[0][1]) < 0.5) b.way.shift();
    if (!b.way.length) {
      // (at the market, within a player's hearing: their trade, once)
      if (this.arrive(a, b) && b.act === 'trade' && this.stalls.length) g.sim.tradeAtPost(a);
      return;
    }
    let [x, y] = b.way[0];
    const d = dist(a.x, a.y, x, y);
    if (d > 36) {
      x = a.x + ((x - a.x) / d) * 30;
      y = a.y + ((y - a.y) / d) * 30;
    }
    const s = this.snap(x, y, 5);
    // (most legs are open ground: a plan is for the ones that are not)
    let path = s && this.straight(a, s);
    if (!path) {
      if (this.plans >= PLANS_PER_TICK) return;
      path = (s && this.plan(a, s)) ?? (b.stuck === 2 ? this.around(a, b.way[0]) : null);
    }
    if (!path) {
      b.wait = 2;
      if (++b.stuck >= 3) this.errand(a);
      return;
    }
    b.stuck = 0;
    // (already on the nearest ground to that point: on to the next)
    if (path.length) rt.path = path;
    else b.way.shift();
  }

  /** A path to a tile near by, one of the tick's (ask only with one left). */
  private plan(a: AgentState, to: [number, number]): [number, number][] | null {
    this.plans++;
    return this.w.big.findPathLocal(a.x, a.y, to[0], to[1], 3000, 16);
  }

  /** The tiles of the straight line to a tile, one step after another as a plan's; null when something stands on it. */
  private straight(a: AgentState, to: readonly [number, number]): [number, number][] | null {
    const w = this.w;
    const ax = Math.floor(a.x);
    const ay = Math.floor(a.y);
    const dx = to[0] - ax;
    const dy = to[1] - ay;
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    // (looked at first, laid after: one that is not clear may be asked for again each tick)
    let px = ax;
    let py = ay;
    for (let s = 1; s <= m; s++) {
      const x = Math.floor(ax + (dx * s) / m + 0.5);
      const y = Math.floor(ay + (dy * s) / m + 0.5);
      if (!w.walkable(x, y) || (x !== px && y !== py && (!w.walkable(x, py) || !w.walkable(px, y)))) return null;
      px = x;
      py = y;
    }
    const out: [number, number][] = [];
    for (let s = 1; s <= m; s++) out.push([Math.floor(ax + (dx * s) / m + 0.5), Math.floor(ay + (dy * s) / m + 0.5)]);
    return out;
  }

  /** Two plans failed (a river lies across, its bridge out of their reach): once, the map's own way to that point. */
  private around(a: AgentState, to: readonly [number, number]): [number, number][] | null {
    this.plans = PLANS_PER_TICK;
    const s = this.snap(to[0], to[1], 5);
    return s && this.w.findPath(a.x, a.y, s[0], s[1], 6000);
  }

  private awake(x: number, y: number): boolean {
    return this.w.big.store.awake(Math.floor(y / CHUNK) * CN + Math.floor(x / CHUNK));
  }

  private work(a: AgentState, b: Body, rt: Runtime, dt: number) {
    if (this.g.now >= b.until) {
      this.errand(a);
      return;
    }
    if (!working(b.act)) return;
    // (a chunk that fell asleep keeps nothing in hand)
    if (!this.awake(a.x, a.y)) {
      if (rt.target || rt.node) this.still(rt, a.id);
      return;
    }
    this.done.set(a, (this.done.get(a) ?? 0) + dt);
    if (b.act === 'fight') this.fight(a, b, rt, dt);
    else this.gather(a, b, rt, dt);
  }

  /** Real blows on a real monster nobody else has a claim on. */
  private fight(a: AgentState, b: Body, rt: Runtime, dt: number) {
    const g = this.g;
    if (a.hp < rt.stats.maxHp * 0.35 && !g.sim.liveEat(a)) {
      this.send(a, 'trade', this.stall(a) ?? this.home(a), '');
      return;
    }
    let m = rt.target;
    if (m && (m.dead || !this.free(a, m))) {
      this.letGo(rt, a.id);
      rt.path = [];
      m = null;
    }
    if (m) {
      this.foeAt.set(b, g.now);
      g.sim.liveFight(a, rt, m, dt);
      return;
    }
    if (b.wait > 0) return;
    b.wait = LOOK_S;
    const found = this.look(a);
    const since = this.foeAt.get(b);
    if (found) {
      rt.target = found;
      rt.path = [];
      this.foeAt.set(b, g.now);
    } else if (since === undefined) this.foeAt.set(b, g.now);
    else if (g.now - since >= WANDER_S && !rt.path.length && this.plans < PLANS_PER_TICK) {
      // nothing here: a few steps elsewhere about the spot
      const s = this.snap(b.x + this.r.int(-4, 4), b.y + this.r.int(-4, 4), 2);
      const path = s && this.plan(a, s);
      if (path) rt.path = path;
      this.foeAt.set(b, g.now);
    }
  }

  /** Not another's: it is after nobody else, and no player has struck it. */
  private free(a: AgentState, m: Monster): boolean {
    if (m.target && m.target !== a.id) return false;
    const roster = this.g.roster;
    for (let i = 0; i < roster.length; i++) if (m.contrib.has(roster[i].ref)) return false;
    return true;
  }

  private byPlayer(m: Monster): boolean {
    const g = this.g;
    for (let i = 0; i < g.roster.length; i++) {
      const c = charOf(g, g.roster[i]);
      if (dist(m.x, m.y, c.x, c.y) <= PLAYER_R) return true;
    }
    return false;
  }

  /** The nearest monster they may take: the only loop over the monsters. */
  private look(a: AgentState): Monster | null {
    const most = levelForXp(a.xp.combat) + 2;
    let best: Monster | null = null;
    let bd = FOE_R;
    for (const m of this.g.monsters) {
      if (m.dead || m.boss || m.elite || m.level > most) continue;
      const d = dist(a.x, a.y, m.x, m.y);
      if (d > bd || !this.free(a, m) || this.byPlayer(m)) continue;
      best = m;
      bd = d;
    }
    return best;
  }

  /** A player is at this node, or on their way to work it. */
  private worked(n: GatherNode): boolean {
    const roster = this.g.roster;
    for (let i = 0; i < roster.length; i++) {
      const act = roster[i].rt.action;
      if (act?.type === 'gather' && act.node.x === n.x && act.node.y === n.y) return true;
    }
    return false;
  }

  /** Real charges from a real node of what they are after, never a player's. */
  private gather(a: AgentState, b: Body, rt: Runtime, dt: number) {
    if (rt.node) {
      if (rt.node.charges > 0 && !this.worked(rt.node)) return this.g.sim.liveGather(a, rt, dt);
      rt.node = null;
      rt.path = [];
    }
    if (b.wait > 0 || this.plans >= PLANS_PER_TICK) return;
    b.wait = 2;
    let best: GatherNode | null = null;
    let bd = NODE_R;
    for (const n of this.w.big.nodesIn(a.x - NODE_R, a.y - NODE_R, a.x + NODE_R + 1, a.y + NODE_R + 1)) {
      if (n.charges <= 0 || n.def.yields !== b.yields) continue;
      const d = dist(a.x, a.y, n.x, n.y);
      if (d > bd || this.worked(n) || !this.awake(n.x, n.y)) continue;
      best = n;
      bd = d;
    }
    const to = best && this.w.approachTile(best.x, best.y, a.x, a.y);
    if (!to) return;
    const path = this.plan(a, to);
    if (!path) {
      if (++b.stuck >= 3) this.errand(a);
      return;
    }
    b.stuck = 0;
    rt.path = path;
    rt.node = best;
    rt.timer = 0;
  }

  /** Bodies of who is no longer online. */
  private prune() {
    const sim = this.g.sim;
    for (const id of this.bodies.keys()) {
      if (sim.byId(id)?.online) continue;
      this.bodies.delete(id);
      const rt = sim.rt.get(id);
      if (rt) this.still(rt, id);
    }
  }

  /** A player out in the wild with few about them: one who fits is sent their way. */
  private company() {
    const g = this.g;
    const on = g.sim.online();
    for (const p of g.roster) {
      const c = charOf(g, p);
      if (this.w.inTown(c.x, c.y)) continue;
      let here = 0;
      let coming = 0;
      for (const a of on) {
        const b = this.bodies.get(a.id);
        if (!b) continue;
        if (about(a.x, a.y, c.x, c.y)) here++;
        else if (about(b.x, b.y, c.x, c.y)) coming++;
      }
      if (here < COMPANY && here + coming < CROWD) this.sendOne(on, c.x, c.y);
    }
  }

  /** The nearest adventurer fit for the ground at (px, py) takes an errand on it: a fight, or gathering if none. */
  private sendOne(on: readonly AgentState[], px: number, py: number) {
    const big = this.w.big;
    const [lo, hi] = this.w.bandAt(px, py);
    const ring = (s: { x: number; y: number }) => {
      const d = dist(px, py, s.x, s.y);
      return d >= COMPANY_NEAR && d <= BESIDE_R;
    };
    const haunts = big.spawnersIn(px - BESIDE_R, py - BESIDE_R, px + BESIDE_R, py + BESIDE_R).filter((s) => s.kind !== 'elite' && ring(s));
    const nodes = big.nodesIn(px - BESIDE_R, py - BESIDE_R, px + BESIDE_R, py + BESIDE_R).filter(ring);
    let best: AgentState | null = null;
    let bd = Infinity;
    for (const a of on) {
      const b = this.bodies.get(a.id);
      // not live, not already there or on their way
      if ((b && (b.live || about(b.x, b.y, px, py))) || about(a.x, a.y, px, py)) continue;
      const d = dist(px, py, a.x, a.y);
      if (d >= bd) continue;
      const cl = levelForXp(a.xp.combat);
      if (cl < lo - 4 || cl > hi + 8) continue;
      if (!haunts.some((s) => suits(s.level, cl)) && !nodes.some((n) => levelForXp(a.xp[n.def.skill]) >= n.def.level)) continue;
      best = a;
      bd = d;
    }
    if (!best) return;
    const a = best;
    const cl = levelForXp(a.xp.combat);
    const fights = haunts.filter((s) => suits(s.level, cl));
    if (fights.length) {
      const at = this.stand(this.r.pick(fights));
      if (at) this.send(a, 'fight', at, '');
      return;
    }
    const node = this.r.pick(nodes.filter((n) => levelForXp(a.xp[n.def.skill]) >= n.def.level));
    const at = this.stand(node);
    if (at) this.send(a, 'gather', at, node.def.yields);
  }

  /** A body that threw: dropped, its adventurer home; the next second gives a new one. */
  private drop(a: AgentState, e: unknown) {
    this.bodies.delete(a.id);
    const rt = this.g.sim.rt.get(a.id);
    if (rt) this.still(rt, a.id);
    [a.x, a.y] = this.home(a);
    this.g.sim.grid.move(a);
    this.report('body', e);
  }

  /** Tell the host, once per place and message. */
  private report(where: string, e: unknown) {
    const key = where + (e instanceof Error ? e.message : String(e));
    if (this.seen.has(key)) return;
    if (this.seen.size >= 200) this.seen.clear();
    this.seen.add(key);
    this.g.sim.onFolkError?.(where, e);
  }
}

/**
 * The realm's adventurers begin (the host, once its Game stands; never the solo game). `n`: the first ones, room for a
 * quarter more. A realm that has none yet is peopled and lives six hours at once, quietly: its market has a past.
 */
export function startFolk(g: Game, n: number): Folk {
  if (!g.chunked) throw new Error('startFolk: a chunked realm only');
  g.realm = { ...g.realm, pop: { ...g.realm.pop, p0: n, cap: Math.round(n * 1.25) } };
  const f = new Folk(g);
  g.sim.folk = f;
  if (!g.s.agents.length) g.sim.people();
  f.settle();
  return f;
}
