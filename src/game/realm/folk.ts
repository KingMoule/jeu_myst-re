// R2-live (docs/design/r2-live.md §4): the bodies of a chunked realm's adventurers. Each has an errand (a ground, a
// bench, the market, the yard); far from every player they follow it along the roads' polylines, a step a second; near
// one they walk tile paths and at work strike real monsters and empty real nodes. The coarse step (sim.ts) books the
// act the body is out doing, and none while real blows and nodes pay them. In the streets of a drawn town, in sight of a
// player, counter work waits for its counter (docs/design/town/people.md §3): the step owes it, `arrive` pays it. DOM-free.
import { RNG } from '../../core/rng';
import { dist } from '../../core/util';
import { MAT, type GatherNodeDef } from '../../data/items';
import { MONSTER, type MonsterDef } from '../../data/monsters';
import { levelForXp, type SkillId } from '../../data/skills';
import { charOf } from '../actor';
import type { Game, Monster } from '../game';
import { avgPrice, bestAsk, placeOrder } from '../market';
import { dropBroke } from '../needs';
import { lowestDurFrac } from '../repair';
import { sendParcel } from '../parcels';
import { RAISE_REF } from '../raising';
import { GATHER_SKILLS, MASON_SKILLS, MEND_AT, isMason, type Runtime } from '../sim';
import type { AgentState, AgentTask } from '../state';
import { noteGiver } from '../supper';
import { yardSeats, yardTiles, type Look } from '../supperyard';
import { NEWS_KEEP, NEWS_LIFE, OWED_MAX, SUPPER_SEATS, townWire, type NewsKind, type NewsRow, type OwedKind, type TownSave } from '../townkit';
import { giveToTown } from '../townnews';
import { FOLK_GIFT, newTown } from '../townwork';
import type { GatherNode, Station } from '../world';
import { REALM_OPEN } from '../../data/realmclosed';
import { MARKS, MARK_IDS, POT_TAKES, TOWNSFOLK, type MarkId } from '../../data/townsfolk';
import type { XY } from '../../data/towns/types';
import { Band } from './band';
import type { BandBodies, Drawn, Order } from './bandkit';
import { CHUNK } from './chunk';
import { CN } from './chunkstore';
import { huntErrand, huntPrey } from './wildhunt';
import { FolkTalk } from '../chatfolk';
import { COMPANY, CROWD, LIVE_OUT, LIVE_R, PLANS_PER_TICK, type Act, type Body, type FolkLink } from './folkkit';
import type { RealmSite } from './content';
import type { RealmGameWorld } from './harness';
import type { DistrictInfo, HubInfo, RealmPlan, RouteEdge } from './plan';
import { GROUNDS, insideTown, townOf, type Town } from './town';
import { townWays, type TownWays } from './townways';
import { wildAbed, wildLeave } from '../wildbeasts';
import { thornPass } from '../firstlands/thorn';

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
/** A point of the way within so many tiles is one leg. */
const LEG = 36;
/** With a player: told to eat, they do under this share of their health; a target that moved no more tiles than this is still at the end of the way they are on; how long (s) one who found no way waits. */
const EAT_BELOW = 0.45;
const SAME_WAY = 8;
const LOST_S = 5;
/** Traders and crafters stand this close to the market's door or the bench. */
const STALL_R = 3;
/** ...and of the market's, where a third of the hunters and gatherers come. */
const SQUARE_R = 5;
/** How long before the start their first errand may have begun (a walk across the open lands). */
const SETTLE_S = 900;
/** The capital's stations a craft errand goes to, by the hub's name for them; the yard is the masons' alone. */
const BENCHES: Readonly<Record<string, Station['id']>> = { forge: 'forge', workbench: 'workbench', hearth: 'hearth', alembic: 'alembic', lodge: 'lodge', tannery: 'tannery', mason_yard: 'yard' };
/** A drawn town: at most this many at one station's door; the next in line wait at the nearest meeting spot. */
const AT_COUNTER = 3;
/** ...so many of them, a minute at most (s): the others, and whoever is not called up by then, do without the counter. */
const IN_LINE = 3;
const LINE_S = 60;
/** Beside their errand they make two stops in town at most, so long each (s), and set out for them this long before their work ends. */
const STOPS = 2;
/** So many errands a drawn town has room for at once, those on their way to it included: whoever comes after works and rests by a road instead. */
const TOWN_ROOM = 48;
/** That is so far (tiles) from every hub's ground, the nearest of so many places thought of. */
const WAYSIDE_OFF = 24;
const WAYSIDE_TRIES = 8;
const STOP_S: readonly [number, number] = [8, 15];
const STOPS_LEAD = 20;
/** One without a place at their bench goes up to it when one is free, with this much of their work (s) still to do. */
const CALL_UP_S = 45;
/** Gifts (people.md §5, §6): more of a food than this is plenty; how often one who can give does, and how long until they do again; the purse of who buys bars for the gate, and what they pay at most (x the average). */
const PLENTY = 12;
const GIFT_CHANCE = 0.25;
const GIFT_REST_S = 7200;
const GATE_PURSE = 600;
const GATE_MOST = 1.25;
/** Kit is out and this near (tiles) to the counter they come to: it is his. */
const KIT_R = 8;
/** The supper: a guest without a place at a table stands this near the Hearth's door; one called away from a counter has this long (s) to end what they do there; nobody sets out for less than this of it (s); they rise one after the other within so long (s) of its end, and a supper is never longer than this (s). */
const TABLE_R = 4;
const SUPPER_LEAVE: readonly [number, number] = [4, 10];
const SUPPER_LEAST = 30;
const SUPPER_RISE = 15;
const SUPPER_MOST = 600;
/** Seconds one of the crew still looks at the work once it is up (past the 5 s the end may wait for its tick: who is there then is counted), and tiles a second on the last step to a rope. */
const ROPE_RISE: readonly [number, number] = [6, 13];
const ROPE_STEP = 1.6;
const LOOKS: readonly Look[] = [0, 1, 2];
/** News of one kind no oftener than this (s); falls: by each kind of beast. */
const NEWS_REST: Readonly<Record<NewsKind, number>> = { craft: 60, gave: 60, beast: 0, fall: 600, mark: 0 };
/** Tiles: who stood this near saw it happen. */
const WITNESS_R = 20;
/** A draught of this tier is news. */
const FINE_TIER = 3;
/** Home is within this many tiles of a meeting spot, on the paving of a street or square. */
const MEET_R = 2;
const PAVING: readonly number[] = (['cobble', 'sett', 'earth', 'gravel', 'steps', 'plank'] as const).map((g) => GROUNDS.indexOf(g));

/** A spawner of level `l` suits an adventurer of combat level `cl`. */
const suits = (l: number, cl: number) => l >= cl - 8 && l <= cl + 1;
/** Within LIVE_R on both axes. */
const about = (x: number, y: number, px: number, py: number) => Math.abs(x - px) <= LIVE_R && Math.abs(y - py) <= LIVE_R;
const OWED: readonly OwedKind[] = ['craft', 'trade', 'self'];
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
  id: Station['id'];
  tiles: readonly [number, number][];
  meet: Meet;
}

/** Stops beside the errand, the next (or present) one first, and the errand's own spot when that is still ahead. */
interface Stop {
  to: Station['id'][];
  back?: { at: [number, number]; counter: Counter | undefined };
}

/** What they mean to give, and at which counter. */
interface Gift {
  to: MarkId | 'pot';
  at: Station['id'];
  mat: string;
}

/** One called to the supper who has not come yet: when it ends, from when they may leave a counter, their deaths as they were called. */
interface Call {
  until: number;
  from: number;
  deaths: number;
  look: Look;
}

/** One at the supper or on a rope of the season's work, or on their way there: when they rise, and what they go back to (`left`: the seconds of work still to do there). */
interface Guest {
  until: number;
  /** On a rope (`raise`): the task they had. */
  was?: AgentTask;
  back?: { at: [number, number]; counter: Counter | undefined; left: number; apart: boolean };
}

/** What a district holds for the errands. */
interface Holding {
  nodes: { x: number; y: number; def: GatherNodeDef }[];
  /** Spawners, the elites left out. */
  haunts: { x: number; y: number; level: number; def: MonsterDef }[];
  /** The lowest node level of each skill there, and the highest haunt's level (0: none; wildAbed's kinds left out). */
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

export class Folk implements FolkLink, BandBodies {
  readonly bodies = new Map<string, Body>();
  /** The bodies' own rolls: never the Sim's or the Game's. */
  readonly r: RNG;
  readonly w: RealmGameWorld;
  private readonly capital: HubInfo;
  /** The walkable tiles about each bench, by station, and about the market's door (their middles): whoever comes chooses one. */
  private readonly benches: ReadonlyMap<Station['id'], readonly [number, number][]>;
  private readonly stalls: readonly [number, number][];
  /** The meeting spots of the capital's plan (none: a hub without one). */
  private readonly meets: readonly Meet[];
  /** A drawn town's counters, by each of their standing tiles (the very arrays an errand is sent to). */
  private readonly counters = new Map<[number, number], Counter>();
  /** ...and by station: every bench's, the market's, the notice board's. */
  private readonly desks = new Map<Station['id'], Counter>();
  /** The capital's plan (null: none, and no work waits for a counter). */
  private readonly town: Town | null;
  /** The counter a body's errand is at. */
  private readonly bound = new WeakMap<Body, Counter>();
  /** 0: it has a place at its counter; above: its number in the line. A new errand is a new Body and holds nothing. */
  private readonly turnOf = new WeakMap<Body, number>();
  private numbers = 0;
  /** When a body joined its counter's line. */
  private readonly lineAt = new WeakMap<Body, number>();
  /** The drawn towns (their hub, the ways through and round them). */
  private readonly towns: readonly { x: number; y: number; ways: TownWays }[];
  /** The counter those standing `apart` had no place at. */
  private readonly wants = new WeakMap<Body, Counter>();
  /** The stop a body is on its way to, or at. */
  private readonly stop = new WeakMap<Body, Stop>();
  private readonly gift = new WeakMap<Body, Gift>();
  /** How many stops they made before their errand (set once they set out for it in sight of a player). */
  private readonly before = new WeakMap<Body, number>();
  /** Called to the supper and not there yet, by their id; the guests; and where they may stand: by the tables, then other open ground by the Hearth; nobody's seat or stand, and in no evening's furniture. */
  private readonly calls = new Map<string, Call>();
  private readonly guest = new WeakMap<Body, Guest>();
  private readonly table: readonly [number, number][];
  /** The places beside the tables of each evening, by its look. */
  private readonly places: readonly (readonly [number, number][])[];
  /** The tiles the supper's furniture stands on, on any evening (y * mapW + x): no errand ends there. */
  private readonly laid = new Set<number>();
  /** When each adventurer last gave something. */
  private readonly gaveAt = new WeakMap<AgentState, number>();
  news: readonly NewsRow[] = [];
  private newsId = 0;
  /** By a row's id: who stood within `WITNESS_R` tiles of it when it happened (chatfolk.ts). */
  readonly saw = new Map<number, ReadonlySet<string>>();
  /** When each kind of news was last written (falls: by the beast's kind). */
  private readonly toldAt = new Map<string, number>();
  /** The errand drawn before they set out for it (`drawn`), and until when each stays where they are (`stay`). */
  private readonly stored = new WeakMap<AgentState, Drawn>();
  private readonly stays = new WeakMap<AgentState, number>();
  /** With a player: what each was last told to do. */
  private readonly told = new WeakMap<Body, Order['do']>();
  /** When each fighter last had a monster in hand, or tried elsewhere. */
  private readonly foeAt = new WeakMap<Body, number>();
  /** Seconds of real work not yet taken off a coarse step. */
  private readonly done = new WeakMap<AgentState, number>();
  /** The open lands' roads, and their hubs. */
  private readonly roads: readonly RouteEdge[];
  private readonly hubs: readonly HubInfo[];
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
    this.roads = this.w.big.plan.routes().edges.filter((e) => e.open && !e.shortcut);
    this.hubs = this.w.big.plan.hubs();
    const h = this.capital;
    this.town = townOf(h.id) ?? null;
    const stations = this.w.big.sitesIn(h.x - h.safe, h.y - h.safe, h.x + h.safe, h.y + h.safe).filter((s) => s.kind === 'station');
    const yard = this.town?.plan.meet.hearth_yard;
    const inYard = (x: number, y: number): [number, number] => [h.x + yard![0] + x, h.y + yard![1] + y];
    if (yard)
      for (const look of LOOKS)
        for (const t of yardTiles(look)) {
          const [x, y] = inYard(...t);
          this.laid.add(y * this.w.mapW + x);
        }
    const benches = stations.flatMap((s) => {
      const id = BENCHES[s.ref ?? ''];
      const tiles = id ? this.standing(s) : [];
      return tiles.length ? [{ s, id, tiles }] : [];
    });
    this.benches = new Map(benches.map((b) => [b.id, b.tiles]));
    const door = stations.find((s) => s.ref === 'market');
    this.stalls = door ? this.standing(door, SQUARE_R) : [];
    const hearth = stations.find((s) => s.ref === 'hearth');
    const kept = this.kept();
    this.meets = this.meetings(kept);
    const free = ([x, y]: readonly [number, number]) => !kept.has(`${Math.floor(x) - h.x},${Math.floor(y) - h.y}`);
    this.places = LOOKS.map((look) =>
      !yard ? [] : yardSeats(look).flatMap((s) => {
        const [x, y] = inYard(s.x, s.y);
        return this.clear(x, y) && free([x, y]) ? [[x + 0.5, y + 0.5] as [number, number]] : [];
      }),
    );
    const byDoor = hearth ? this.standing(hearth, TABLE_R).filter((t) => dist(t[0], t[1], hearth.x + 0.5, hearth.y + 0.5) <= TABLE_R && free(t)) : [];
    this.table = this.meets.length ? [...new Map([...this.places.flat(), ...byDoor].map((t) => [`${t}`, t])).values()] : [];
    if (this.meets.length) {
      for (const b of benches) this.counter(b.id, b.s, b.tiles);
      if (door) this.counter('market', door, this.stalls);
      const board = stations.find((s) => s.ref === 'board');
      if (board) this.counter('contracts', board, this.standing(board));
    }
    // a named beast slain by a player (adventurers leave them be); who shared the kill is told one after the other, three names at most
    g.on('act', (kind: string, id: string | undefined, _n: number, extra?: string) => {
      if (kind !== 'kill' || extra !== 'regional' || !id) return;
      const last = this.news[this.news.length - 1];
      if (last?.kind === 'beast' && last.at === id && last.t === g.now) this.news = [...this.news.slice(0, -1), { ...last, who: [...last.who, g.p.name].slice(0, 3) }];
      else this.tell('beast', id, MONSTER[id]?.regional?.title ?? '', [g.p.name]);
    });
  }

  /** The tiles of a drawn town where nobody lingers: a resident's seat, a door, a stand ("x,y" from its middle). */
  private kept(): ReadonlySet<string> {
    const kept = new Set<string>();
    if (!this.town) return kept;
    const { seats, plots, props } = this.town.plan;
    const keep = (p: readonly [number, number] | null | undefined) => p && kept.add(`${p[0]},${p[1]}`);
    for (const s of Object.values(seats)) for (const p of [...s.work, s.rain, ...s.dusk, s.night]) keep(p);
    for (const p of plots) keep(p.door);
    for (const p of props) keep(p.stand);
    return kept;
  }

  /** A drawn town's meeting spots, each with its free paving. */
  private meetings(kept: ReadonlySet<string>): Meet[] {
    const h = this.capital;
    const town = this.town;
    if (!town) return [];
    const { meet } = town.plan;
    const out: Meet[] = [];
    for (const [mx, my] of Object.values(meet)) {
      const tiles: [number, number][] = [];
      for (let dy = my - MEET_R; dy <= my + MEET_R; dy++)
        for (let dx = mx - MEET_R; dx <= mx + MEET_R; dx++)
          if (PAVING.includes(town.cell(dx, dy)) && !kept.has(`${dx},${dy}`) && this.clear(h.x + dx, h.y + dy)) tiles.push([h.x + dx + 0.5, h.y + dy + 0.5]);
      if (tiles.length) out.push({ x: h.x + mx, y: h.y + my, tiles });
    }
    return out;
  }

  private counter(id: Station['id'], s: RealmSite, tiles: readonly [number, number][]) {
    let meet = this.meets[0];
    for (const m of this.meets) if (dist(s.x, s.y, m.x, m.y) < dist(s.x, s.y, meet.x, meet.y)) meet = m;
    const c: Counter = { id, tiles, meet };
    if (tiles.length) this.desks.set(id, c);
    for (const t of tiles) this.counters.set(t, c);
  }

  /** Open ground, and nothing of the supper's on it. */
  private clear(x: number, y: number): boolean {
    return this.w.walkable(x, y) && !this.laid.has(y * this.w.mapW + x);
  }

  /** The middles of the clear tiles within `r` of a station, its door's own left free. */
  private standing(s: RealmSite, r = STALL_R): [number, number][] {
    const out: [number, number][] = [];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if ((dx || dy) && this.clear(s.x + dx, s.y + dy)) out.push([s.x + dx + 0.5, s.y + dy + 0.5]);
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
    this.settled = true;
  }
  /** The start itself costs nobody anything: a realm that starts again is as it was saved. */
  private settled = false;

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

  // ------------------------------------------------------------------ out with a player (docs/design/realm-parties.md §2.2; ticket B1.5)
  // (what each must do: `BandBodies` in bandkit.ts; `live` and `straight` are the bodies' own)
  drawn(a: AgentState): Drawn {
    let d = this.stored.get(a);
    if (!d) this.stored.set(a, (d = this.draw(a)));
    return d;
  }
  stay(a: AgentState, until: number): void {
    this.stays.set(a, until);
  }
  idle(a: AgentState): boolean {
    const b = this.bodies.get(a.id);
    return !!b && a.online && a.deaths === b.deaths && !this.out(a) && !this.guest.has(b) && !this.calls.has(a.id) && this.inside(a.x, a.y) && !(b.phase === 'work' && working(b.act));
  }
  join(a: AgentState): void {
    const b = this.bodies.get(a.id);
    if (b) this.payRest(a, b);
    this.calls.delete(a.id);
    this.stays.delete(a);
    this.done.delete(a);
    this.outBody(a, b?.live ?? false);
  }
  free(a: AgentState): void {
    if (!a.online) return;
    if (this.stored.get(a)?.act === 'trade') this.stored.delete(a);
    this.stays.delete(a);
    this.send(a, 'trade', this.stall(a) ?? this.home(a), '');
  }

  private out(a: AgentState): boolean {
    return this.g.sim.band?.has(a) ?? false;
  }

  /** The body of one with a player: a new one, so it holds no counter, stop, gift or seat. */
  private outBody(a: AgentState, live: boolean): Body {
    const b: Body = { act: 'fight', phase: 'go', x: a.x, y: a.y, way: [], until: 0, live, wait: 0, stuck: 0, yields: '', deaths: a.deaths };
    a.task = { kind: 'fight', until: this.g.now + 600 };
    this.still(this.g.sim.runtimeOf(a), a.id);
    this.bodies.set(a.id, b);
    return b;
  }

  /** `second` for one with a player: no errand, no counter, no supper; far from every player they stand where they are. */
  private secondOut(a: AgentState, b: Body | undefined): Body {
    if (!b) b = this.outBody(a, false);
    else if (a.deaths !== b.deaths) {
      [a.x, a.y] = this.home(a);
      b = this.outBody(a, false);
    }
    this.sight(a, b);
    if (!b.way.length) [b.x, b.y] = [a.x, a.y];
    this.g.sim.grid.move(a);
    return b;
  }

  /** A tick of one with a player, near one: what the company tells them, nothing else (§2.2 to §2.4). */
  private obey(a: AgentState, b: Body, rt: Runtime, o: Order, dt: number) {
    if (b.wait > 0) b.wait -= dt;
    if (this.told.get(b) !== o.do) {
      this.told.set(b, o.do);
      b.way = [];
      // (they end the step they are in, and what they fought does not forget them)
      rt.path = o.do === 'stand' || o.do === 'sit' ? rt.path.slice(0, 1) : [];
      if (o.do !== 'eat') rt.target = null;
    }
    const usual = PACE * (1 + rt.stats.moveSpeed / 100);
    // (whatever they were told: off a beast's mark first, as in a fight; `liveFight` has its own look)
    if (o.do !== 'strike' && this.g.sim.offMark(a, 'pace' in o ? Math.max(usual, o.pace) : usual, dt)) {
      rt.path = [];
      b.way = [];
      // (the company sees the way is no more, and finds another from here)
      if (o.do === 'walk') o.path.length = 0;
      return;
    }
    switch (o.do) {
      case 'walk':
        // (walked off tile by tile: the company sees what is left of it)
        rt.path = o.path;
        return this.tread(a, rt, o.pace * dt);
      case 'to':
        this.follow(a, b, rt, o.at);
        return this.tread(a, rt, o.pace * dt);
      case 'strike': {
        const m = o.m;
        if (m.dead || !this.awake(a.x, a.y)) {
          rt.target = null;
          rt.path = [];
          return;
        }
        if (rt.target !== m) {
          // (no way to the last one: a moment before they try again)
          if (b.wait > 0) return;
          rt.target = m;
          rt.path = [];
        }
        this.tread(a, rt, usual * dt);
        this.g.sim.liveFight(a, rt, m, dt, this.ask);
        if (!rt.target) b.wait = LOOK_S;
        return;
      }
      case 'eat':
        if (a.hp < rt.stats.maxHp * EAT_BELOW) this.g.sim.liveEat(a);
        return;
      default:
        this.tread(a, rt, usual * dt);
    }
  }

  /** To a spot that may move: straight when it is clear, else by the streets and roads, a leg at a time. */
  private follow(a: AgentState, b: Body, rt: Runtime, at: readonly [number, number]) {
    const tx = Math.floor(at[0]);
    const ty = Math.floor(at[1]);
    const x = tx + 0.5;
    const y = ty + 0.5;
    const d = dist(a.x, a.y, x, y);
    if (x !== b.x || y !== b.y || (!b.way.length && !rt.path.length && b.wait <= 0 && d >= 1)) {
      const near = b.way.length > 0 && dist(x, y, b.x, b.y) <= SAME_WAY;
      b.x = x;
      b.y = y;
      const path = d <= LEG ? this.straight(a, [tx, ty]) : null;
      if (path) {
        b.way = [[x, y]];
        b.stuck = 0;
        rt.path = path;
      } else if (near) b.way[b.way.length - 1] = [x, y];
      else {
        b.way = this.way(a.x, a.y, x, y);
        rt.path = [];
      }
    }
    if (rt.path.length || b.wait > 0 || !b.way.length) return;
    const leg = this.leg(a, b, rt);
    // (at its end, or as near as one can stand: looked at again in a moment)
    if (leg === 'end') b.wait = 0.5;
    else if (leg === 'lost') {
      b.stuck = 0;
      b.wait = LOST_S;
    }
  }

  /** Kept where they are (`stay`): the work there goes on, and one bound for a ground stands. */
  private bides(a: AgentState, b: Body): boolean {
    return this.g.now < (this.stays.get(a) ?? 0) && (b.phase === 'work' ? !working(b.act) : working(b.act) && !this.stop.has(b));
  }

  // ------------------------------------------------------------------ what the counters are owed (people.md §3)
  private inside(x: number, y: number): boolean {
    return !!this.town && insideTown(this.town, Math.floor(x) - this.capital.x, Math.floor(y) - this.capital.y);
  }
  /** In the streets, or on an errand there, in sight of a player. */
  private inTown(a: AgentState, b: Body): boolean {
    return b.live && (this.inside(b.x, b.y) || this.inside(a.x, a.y));
  }

  holds(a: AgentState, kind: OwedKind): boolean {
    const b = this.bodies.get(a.id);
    if (!b || !this.inTown(a, b)) return false;
    // (at their work, or doing it at a meeting spot for want of a place; a stop is neither, but for the Post's, nor is the supper)
    const there = b.phase === 'work' && !this.stop.has(b) && !this.guest.has(b);
    if (kind === 'craft') return !(b.act === 'craft' && there);
    if (kind === 'trade') return !(b.at === 'market' || (b.act === 'trade' && there));
    return true;
  }

  owe(a: AgentState, kind: OwedKind, part = 1) {
    const b = this.bodies.get(a.id);
    if (!b) return;
    const o = (b.owed ??= { craft: 0, trade: 0, self: 0 });
    o[kind] = Math.min(OWED_MAX[kind], o[kind] + part);
  }

  /** Book what they owe of one kind (`least`: so much at any rate). Struck off first: whatever happens, never twice. */
  private pay(a: AgentState, b: Body, kind: OwedKind, aloud: boolean, least = 0) {
    const n = Math.max(least, b.owed?.[kind] ?? 0);
    if (b.owed) b.owed[kind] = 0;
    if (n > 0) this.g.sim.payOwed(a, kind, n, aloud);
  }

  /** All they owe, silent. */
  private payRest(a: AgentState, b: Body) {
    if (!b.owed) return;
    try {
      for (const kind of OWED) this.pay(a, b, kind, false);
    } catch (e) {
      this.report('owed', e);
    }
  }

  leave(a: AgentState) {
    const b = this.bodies.get(a.id);
    this.calls.delete(a.id);
    this.stored.delete(a);
    this.stays.delete(a);
    if (!b) return;
    this.payRest(a, b);
    // (their place at the table is free: whoever comes back begins anew; so does one who was with a player)
    const out = this.out(a);
    if (out) this.still(this.g.sim.runtimeOf(a), a.id);
    if (out || this.guest.has(b)) this.bodies.delete(a.id);
  }
  payAll() {
    for (const [id, b] of this.bodies) {
      const a = b.owed && this.g.sim.byId(id);
      if (a) this.payRest(a, b);
    }
  }

  // ------------------------------------------------------------------ what the town hears
  tell(kind: NewsKind, at: string, what: string, who: string[], n?: number, where?: { x: number; y: number }): boolean {
    const now = this.g.now;
    const key = kind === 'fall' ? `fall:${what}` : kind;
    if (now - (this.toldAt.get(key) ?? -Infinity) < NEWS_REST[kind]) return false;
    this.toldAt.set(key, now);
    const row: NewsRow = { id: ++this.newsId, t: now, kind, at, what, who };
    if (n !== undefined) row.n = n;
    this.news = [...this.news.filter((x) => now - x.t < NEWS_LIFE), row].slice(-NEWS_KEEP);
    const spot = where ?? this.g.s.agents.find((a) => a.name === who[0]) ?? this.g.p;
    this.saw.set(row.id, new Set(this.g.sim.online().filter((a) => a.hp > 0 && Math.hypot(a.x - spot.x, a.y - spot.y) <= WITNESS_R).map((a) => a.name)));
    this.saw.delete(row.id - NEWS_KEEP);
    return true;
  }

  made(a: AgentState, station: Station['id'], mat: string, piece?: string) {
    const b = this.bodies.get(a.id);
    if (!b?.live || b.at !== station) return;
    if (station === 'forge' && piece) this.tell('craft', station, piece, [a.name]);
    else if (station === 'alembic' && mat.startsWith('pot_') && MAT[mat].tier >= FINE_TIER) this.tell('craft', station, MAT[mat].name, [a.name]);
  }

  fell(a: AgentState, kind: string, at?: { x: number; y: number }) {
    if (this.bodies.get(a.id)?.live) this.tell('fall', '', kind, [a.name], undefined, at);
  }

  // ------------------------------------------------------------------ gifts (people.md §5, §6)
  /** A player is in the town: the pot and the marks move only while somebody may see it. */
  private watched(): boolean {
    for (const p of this.g.roster) {
      const c = charOf(this.g, p);
      if (this.inside(c.x, c.y)) return true;
    }
    return false;
  }

  /** What they could give, if they mean to give anything this time. */
  private wish(a: AgentState): Gift | null {
    const g = this.g;
    if (g.now - (this.gaveAt.get(a) ?? -Infinity) < GIFT_REST_S || !this.r.chance(GIFT_CHANCE) || !this.watched()) return null;
    const town = this.save();
    for (const mat of POT_TAKES) if ((a.bag[mat] ?? 0) > PLENTY) return { to: 'pot', at: 'hearth', mat };
    for (const to of MARK_IDS) {
      const { mat, whole } = MARKS[to];
      const m = town.marks[to];
      if (m.npc < FOLK_GIFT[to] || m.pts >= whole) continue;
      if (to === 'gate' ? a.gold >= GATE_PURSE && this.barsFor(a, mat) !== null : (a.bag[mat] ?? 0) >= FOLK_GIFT[to]) return { to, at: to === 'gate' ? 'forge' : to === 'awnings' ? 'market' : 'contracts', mat };
    }
    return null;
  }

  private save(): TownSave {
    return (this.g.s.town ??= newTown());
  }

  /** The most they would pay for a bar, when enough are on the book at that. */
  private barsFor(a: AgentState, mat: string): number | null {
    const m = this.g.s.market;
    const most = Math.floor(avgPrice(m, mat, this.g.now, 7200) * GATE_MOST * 10) / 10;
    const ask = bestAsk(m, mat, a.id);
    return ask && ask.price <= most && ask.qty >= FOLK_GIFT.gate ? ask.price : null;
  }

  /** At its counter: the goods leave their bags for the pot or the mark, and it is told (townnews.ts, as a player's). */
  private give(a: AgentState, gift: Gift) {
    const g = this.g;
    const { to, mat } = gift;
    const n = FOLK_GIFT[to];
    if (to === 'gate') {
      const price = this.barsFor(a, mat);
      if (price === null || a.gold < GATE_PURSE) return;
      a.gold -= price * n;
      if (placeOrder(g.s.market, g.settlement, g.now, a.id, 'buy', mat, price, n, false) < n) return;
    }
    if ((a.bag[mat] ?? 0) < n) return;
    const took = giveToTown(g, to, mat, n, a.name, true);
    if (!took) return;
    if ((a.bag[mat] -= took) <= 0) delete a.bag[mat];
    const L = (g.s.ledger.matOut ??= {});
    const reason = to === 'pot' ? 'pot' : 'marks';
    L[reason] = (L[reason] ?? 0) + MAT[mat].baseValue * took;
    this.gaveAt.set(a, g.now);
    if (to === 'pot') noteGiver(this.save(), a.id, a.name);
  }

  // ------------------------------------------------------------------ parcels and the supper (people.md §8)
  /**
   * Is this Kit's counter now? The board he answers for, or whichever they stand at while he is out and beside it: the Post in
   * the morning, the Forge's street, the well, the Hearth at dusk (as `Game.nearSeat` has it for a player).
   */
  private byKit(b: Body): boolean {
    if (!b.at || !this.town) return false;
    const { station, bodies } = TOWNSFOLK.courier;
    if (b.at === station) return true;
    const kit = this.g.residentAt(bodies[0].key);
    return !!kit && dist(kit.x, kit.y, b.x, b.y) <= KIT_R;
  }

  /** They have come to a counter and done what they came for: if it is Kit's, they may have a parcel to send (parcels.ts). */
  private handOver(a: AgentState, b: Body) {
    if (b.live && this.byKit(b)) sendParcel(this.g, a, townWire(this.g).posts ?? []);
  }

  sup(ids: readonly string[], until: number, look: Look = 2) {
    const now = this.g.now;
    if (!this.table.length || !(until - now >= SUPPER_LEAST)) return;
    for (const id of ids.slice(0, SUPPER_SEATS)) {
      const a = this.g.sim.byId(id);
      if (a?.online && !this.out(a)) this.calls.set(id, { until: Math.min(until, now + SUPPER_MOST), from: now + this.r.range(...SUPPER_LEAVE), deaths: a.deaths, look });
    }
  }

  /** One called: they go as soon as they are free in the town. Who died since, or comes too late, is expected no more. */
  private called(a: AgentState, b: Body) {
    const c = this.calls.get(a.id);
    // (one a player was just told of stays: `stay`)
    if (!c || this.g.now < (this.stays.get(a) ?? 0)) return;
    const now = this.g.now;
    if (a.deaths !== c.deaths || c.until - now < SUPPER_LEAST) return void this.calls.delete(a.id);
    // (out for a hunt or a ground: only if they are back in time; at a counter: they end what they do)
    if (working(b.act) || !this.inside(a.x, a.y) || !this.inside(b.x, b.y) || (b.at && now < c.from)) return;
    this.calls.delete(a.id);
    // (each on a tile of their own, beside a table while there is a place)
    this.seat(a, b, { until: c.until + this.r.range(0, SUPPER_RISE) }, () => {
      const places = this.vacant(a, this.places[c.look]);
      return places.length ? this.r.pick(places) : this.untaken(a, this.table);
    });
  }

  raise(n: number, until: number, tiles: readonly XY[]): string[] {
    if (!tiles.length) return [];
    const [x, y] = tiles[0];
    const free = this.g.sim
      .online()
      .filter((a) => a.hp > 0 && this.idle(a) && !this.g.sim.rt.get(a.id)?.target && this.g.now >= (this.stays.get(a) ?? 0))
      .map((a) => ({ a, d: dist(a.x, a.y, x, y), id: Number(a.id.slice(1)) }))
      .sort((p, q) => p.d - q.d || p.id - q.id)
      .slice(0, Math.min(n, tiles.length));
    return free.map(({ a }, i) => {
      const was = a.task;
      this.seat(a, this.bodies.get(a.id)!, { until: until + this.r.range(...ROPE_RISE), was }, () => [tiles[i][0], tiles[i][1]]);
      a.task = { kind: 'idle', ref: RAISE_REF, until: until + ROPE_RISE[1] };
      return a.id;
    });
  }

  /** To the Hearth, or to a rope; what they were about waits, unless it was as good as done. */
  private seat(a: AgentState, b: Body, guest: Omit<Guest, 'back'>, at: () => [number, number]) {
    const now = this.g.now;
    const s = this.stop.get(b);
    const c = this.bound.get(b);
    const left = Math.max(0, b.until - now);
    let back: Guest['back'];
    if (s) back = s.back && { ...s.back, left: 0, apart: false };
    // (one in line goes back to the counter, not to the spot they wait at)
    else if (b.phase === 'go') back = { at: c && this.turnOf.get(b) ? this.untaken(a, c.tiles) : [b.x, b.y], counter: c, left, apart: !!b.apart };
    else if (b.act === 'craft' && left >= CALL_UP_S) back = { at: [b.x, b.y], counter: c, left, apart: !!b.apart };
    this.stop.delete(b);
    this.quit(b);
    b.apart = true;
    this.guest.set(b, { ...guest, back });
    this.walkTo(a, b, at());
  }

  /** It is over for them: back to what they did, or out on a new errand. */
  private rise(a: AgentState, b: Body, { back, was }: Guest) {
    this.guest.delete(b);
    if (!back) return void this.errand(a);
    if (was) a.task = { ...was, until: this.g.now + 600 };
    this.quit(b);
    b.apart = back.apart || undefined;
    b.until = back.left && this.g.now + back.left;
    if (back.counter) this.bound.set(b, back.counter);
    this.walkTo(a, b, back.at);
  }

  /** One body's turn of the second: its errand, whether a player is near, its far step. */
  private second(a: AgentState, b: Body | undefined, seconds: number): Body {
    if (this.out(a)) return this.secondOut(a, b);
    if (!b) b = this.errand(a);
    else if (a.deaths !== b.deaths) {
      // they woke at home (a coarse death moves nobody: the body does)
      [a.x, a.y] = this.home(a);
      this.payRest(a, b);
      b.live = false;
      b = this.errand(a);
    }
    if (this.turnOf.get(b)) this.turn(a, b);
    if (this.calls.size) this.called(a, b);
    const seat = this.guest.get(b);
    if (seat && this.g.now >= seat.until) {
      this.rise(a, b, seat);
      b = this.bodies.get(a.id)!;
    }
    if (this.sight(a, b)) this.byWay(a, b);
    // (out of the gate, or out of sight)
    if (b.owed && !this.inTown(a, b)) this.payRest(a, b);
    if (b.live) {
      this.callUp(a, b);
      thornPass(this.g, a);
    } else this.far(a, b, seconds);
    this.g.sim.grid.move(a);
    return this.bodies.get(a.id)!;
  }

  /** Is a player near? Their body goes live, or falls back to its far steps. True as it goes live. */
  private sight(a: AgentState, b: Body): boolean {
    const d = this.nearest(a);
    if (!b.live && d <= LIVE_R) {
      // (no ground to stand on: they stay far, unseen)
      const s = this.snap(a.x, a.y, 6);
      if (s) {
        a.x = s[0] + 0.5;
        a.y = s[1] + 0.5;
        b.live = true;
        this.g.sim.runtimeOf(a).path = [];
        return true;
      }
    } else if (b.live && d > LIVE_OUT) {
      b.live = false;
      this.foeAt.delete(b);
      this.still(this.g.sim.runtimeOf(a), a.id);
    }
    return false;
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

  /** How many adventurers are within LIVE_R of a spot, those out with a player left out. */
  private crowd(x: number, y: number): number {
    const list = this.nearby;
    list.length = 0;
    this.g.sim.grid.near(x, y, LIVE_R * 1.5, list);
    let n = 0;
    for (let i = 0; i < list.length; i++) if (about(list[i].x, list[i].y, x, y) && !this.out(list[i])) n++;
    return n;
  }

  /** They set out: for what was drawn before, if it was, else for what is drawn now. */
  private errand(a: AgentState): Body {
    const d = this.stored.get(a) ?? this.draw(a);
    this.stored.delete(a);
    return this.go(a, d);
  }

  /** What they set out to do next: the coarse step's own weights, after the walk to market and the odd rest. */
  private draw(a: AgentState): Drawn {
    const r = this.r;
    const p = a.personality;
    const old = this.bodies.get(a.id);
    let act: Act;
    if (old && (old.act === 'fight' || old.act === 'gather') && r.chance(0.35) && !this.full()) act = 'trade';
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
    }
    return { act, at, yields };
  }

  /** Off on an errand: a counter's tile is chosen now. */
  private go(a: AgentState, { act, at, yields }: Drawn): Body {
    // (no room in the town: the same work or rest by a road, their hands' work unseen as at a meeting spot)
    const out = (act === 'craft' || act === 'idle') && this.full() ? this.wayside(a) : null;
    if (out) {
      const b = this.send(a, act, out, '');
      b.apart = true;
      return b;
    }
    if (act === 'craft') {
      // (nothing to make: at any bench of theirs all the same, as they always were)
      const id = this.g.sim.benchFor(a);
      const tiles = (id && this.benches.get(id)) ?? this.r.pick([...this.benches].filter(([k]) => k !== 'yard' || isMason(a)))?.[1];
      if (tiles) at = this.untaken(a, tiles);
    } else if (act === 'trade') at = this.stall(a);
    return this.send(a, act, at ?? this.home(a), yields);
  }

  /** Has the drawn town all the errands it has room for? */
  private full(): boolean {
    if (!this.town) return false;
    let n = 0;
    for (const b of this.bodies.values()) if (this.inside(b.x, b.y)) n++;
    return n >= TOWN_ROOM;
  }

  /** A place beside an open road, on ground they can hold and clear of every hub: the nearest of a few. */
  private wayside(a: AgentState): [number, number] | null {
    const r = this.r;
    const cl = levelForXp(a.xp.combat);
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (let i = 0; i < WAYSIDE_TRIES && this.roads.length; i++) {
      const e = r.pick(this.roads);
      const [px, py] = r.pick(e.points);
      const d = dist(a.x, a.y, px, py);
      if (d >= bd || e.band[0] > cl + 2 || this.hubs.some((h) => dist(h.x, h.y, px, py) < h.safe + WAYSIDE_OFF)) continue;
      const at = this.stand({ x: px + r.int(-4, 4), y: py + r.int(-4, 4) });
      if (at) (best = at), (bd = d);
    }
    return best;
  }

  private stall(a: AgentState): [number, number] | null {
    return this.stalls.length ? this.untaken(a, this.stalls) : null;
  }

  /** One of these tiles where nobody else stands or is going to stand (any of them when all are taken). */
  private untaken(a: AgentState, tiles: readonly [number, number][]): [number, number] {
    const open = this.vacant(a, tiles);
    return this.r.pick(open.length ? open : (tiles as [number, number][]));
  }

  private vacant(a: AgentState, tiles: readonly [number, number][]): [number, number][] {
    const taken = new Set<number>();
    for (const [id, b] of this.bodies) if (id !== a.id) taken.add(Math.floor(b.y) * this.w.mapW + Math.floor(b.x));
    return tiles.filter(([x, y]) => !taken.has(Math.floor(y) * this.w.mapW + Math.floor(x)));
  }

  /** The place of a fight or gather errand: beside a player (60 %, not over CROWD), else in a district. */
  private place(a: AgentState, act: 'fight' | 'gather'): Spot | null {
    const g = this.g;
    const r = this.r;
    const cl = levelForXp(a.xp.combat);
    // (the skill as the coarse step draws it)
    const skill = act === 'gather' ? g.sim.gatherSkill(a, r) : null;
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
      const s = this.pickSpot(big.spawnersIn(x - R, y - R, x + R, y + R).filter((s) => s.kind !== 'elite' && suits(s.level, cl) && !wildAbed(this.g, s.def)));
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
        h.haunts.push({ x: s.x, y: s.y, level: s.level, def: s.def });
        // (one with hours of its own is never what a district is known for)
        if (s.def.behavior !== 'cairn') h.top = Math.max(h.top, s.level);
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
    // (the board's posted beast, for the one who goes out for it: no dice)
    const posted = huntErrand(this.g, a.id, cl);
    const by = posted && this.stand(posted);
    if (by) return { at: by, yields: '' };
    const open = this.open();
    const fit = (s: Holding['haunts'][number]) => suits(s.level, cl) && !wildAbed(this.g, s.def);
    let has = open.filter((d) => this.holding(d).haunts.some(fit));
    let top = 0;
    if (!has.length) {
      for (const d of open) if (this.holding(d).top <= cl) top = Math.max(top, this.holding(d).top);
      if (!top) return null;
      has = open.filter((d) => this.holding(d).top === top);
    }
    const d = this.nearOf(a, has);
    const s = this.pickSpot(this.holding(d).haunts.filter((s) => (top ? s.level === top && !wildAbed(this.g, s.def) : fit(s))));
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
    const old = this.bodies.get(a.id);
    // (crafts still owed as they leave the bench for good: the rest waits for the Post, or the gate)
    if (old?.owed?.craft && act !== 'craft') this.pay(a, old, 'craft', false);
    const b: Body = {
      act,
      phase: 'go',
      x: at[0],
      y: at[1],
      way: this.way(a.x, a.y, at[0], at[1]),
      until: 0,
      live: old?.live ?? false,
      wait: 0,
      stuck: 0,
      yields,
      deaths: a.deaths,
    };
    if (old?.owed) b.owed = old.owed;
    a.task = { kind: act, until: this.g.now + 600 };
    this.still(this.g.sim.runtimeOf(a), a.id);
    this.bodies.set(a.id, b);
    const c = this.counters.get(at);
    if (c) this.bound.set(b, c);
    this.byWay(a, b);
    return b;
  }

  /**
   * On their way to an errand in town, in sight of a player: by the Forge first with worn gear, and a trader takes a gift to
   * its counter before they sell what they carry. (A crafter's or an idler's gift comes after: `round`.)
   */
  private byWay(a: AgentState, b: Body) {
    if (!b.live || b.phase !== 'go' || this.guest.has(b) || this.turnOf.has(b) || b.apart || this.before.has(b) || !this.inside(b.x, b.y)) return;
    const mine = this.bound.get(b);
    const list: Station['id'][] = [];
    if (mine?.id !== 'forge' && lowestDurFrac(a.gear) < MEND_AT) list.push('forge');
    const w = this.wish(a);
    if (w) {
      this.gift.set(b, w);
      if (b.act === 'trade' && w.at !== mine?.id && !list.includes(w.at)) list.push(w.at);
    }
    this.before.set(b, list.length);
    this.toStop(a, b, { to: list, back: { at: [b.x, b.y], counter: mine } });
  }

  /** To the next of these stops; none (left): nothing, false. */
  private toStop(a: AgentState, b: Body, s: Stop): boolean {
    let c: Counter | undefined;
    while (!c && s.to.length) if (!(c = this.desks.get(s.to[0]))) s.to.shift();
    if (!c) return false;
    this.quit(b);
    this.stop.set(b, s);
    this.walkTo(a, b, this.untaken(a, c.tiles));
    return true;
  }

  /** Away from the counter they are at: their place is free. */
  private quit(b: Body) {
    b.phase = 'go';
    b.at = undefined;
    this.bound.delete(b);
    this.turnOf.delete(b);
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
    const c = this.bound.get(b)!;
    this.wants.set(b, c);
    this.quit(b);
    b.apart = true;
    // (a meeting spot may reach to the counter's own tiles: those are for who is served)
    const { tiles } = this.r.pick(this.meets);
    const clear = tiles.filter(([x, y]) => !c.tiles.some((t) => t[0] === x && t[1] === y));
    this.walkTo(a, b, this.untaken(a, clear.length ? clear : tiles));
  }

  /** At work apart, and their bench has a place now with nobody in line: they go up to it, for what is left of their time. */
  private callUp(a: AgentState, b: Body) {
    if (!b.apart || b.act !== 'craft' || b.phase !== 'work' || this.stop.has(b) || this.guest.has(b) || b.until - this.g.now < CALL_UP_S) return;
    const c = this.wants.get(b);
    if (!c || this.held(c) >= AT_COUNTER || this.ahead(c, Infinity)) return;
    b.apart = undefined;
    b.phase = 'go';
    this.bound.set(b, c);
    this.turnOf.set(b, 0);
    this.walkTo(a, b, this.untaken(a, c.tiles));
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
    if (this.bides(a, b)) return;
    if (b.phase === 'work') {
      if (this.g.now >= b.until) this.next(a, b);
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

  /**
   * At the end of the way: the work begins, unless its counter is full, when they step over to wait. In sight of a player
   * what they owe that counter is paid there; without a place at it they pay all the same, unheard.
   */
  private arrive(a: AgentState, b: Body) {
    const s = this.stop.get(b);
    if (s) return this.arriveStop(a, b, s);
    const seat = this.guest.get(b);
    if (seat) {
      // (at the table: nothing is made, sold or paid; `second` sees them rise)
      b.phase = 'work';
      b.stuck = 0;
      b.until = Infinity;
      return;
    }
    const n = this.turnOf.get(b);
    // (in line: `turn` calls them up)
    if (n) return;
    const c = this.bound.get(b);
    if (c && n === undefined) {
      if (!this.room(c)) {
        if (this.line(c) >= IN_LINE) return this.aside(a, b);
        this.turnOf.set(b, ++this.numbers);
        this.lineAt.set(b, this.g.now);
        return this.walkTo(a, b, this.untaken(a, c.meet.tiles));
      }
      this.turnOf.set(b, 0);
    }
    b.phase = 'work';
    b.stuck = 0;
    // (called up to their bench: the time they had left)
    if (b.until <= this.g.now) b.until = this.g.now + (b.act === 'trade' ? this.r.range(20, 60) : b.act === 'idle' ? this.r.range(30, 90) : this.r.range(120, 420));
    if (c) b.at = c.id;
    if (b.act === 'fight' || b.act === 'gather') return;
    const sim = this.g.sim;
    if (!b.live) {
      if (this.settled && this.inside(b.x, b.y)) sim.mendAt(a);
      return;
    }
    // (first, while they still have it)
    this.offer(a, b);
    if (b.act === 'trade' && this.stalls.length) this.pay(a, b, 'trade', !b.apart, 1);
    if (b.at === 'forge') sim.mendAt(a, true);
    if (b.act === 'craft') this.pay(a, b, 'craft', !b.apart);
    this.handOver(a, b);
  }

  /** A place at that counter for one who was not in its line. */
  private room(c: Counter): boolean {
    return this.held(c) < AT_COUNTER && !this.ahead(c, Infinity);
  }

  /** Their gift, if this is its counter. */
  private offer(a: AgentState, b: Body) {
    const w = this.gift.get(b);
    if (!w || w.at !== b.at) return;
    this.gift.delete(b);
    this.give(a, w);
  }

  /** At a stop: their business, a few seconds; with no place at the counter it is done unheard and they go on (a gift is tried once more on their way out). */
  private arriveStop(a: AgentState, b: Body, s: Stop) {
    const c = this.desks.get(s.to[0])!;
    const place = b.live && this.room(c);
    if (place) {
      this.bound.set(b, c);
      this.turnOf.set(b, 0);
      b.phase = 'work';
      b.stuck = 0;
      b.at = c.id;
      b.until = this.g.now + this.r.range(...STOP_S);
      this.offer(a, b);
    } else if (!s.back && this.gift.get(b)?.at === c.id) this.gift.delete(b);
    if (c.id === 'forge') this.g.sim.mendAt(a, place);
    if (c.id === 'market' && b.live) this.pay(a, b, 'trade', place);
    if (place) this.handOver(a, b);
    else this.next(a, b);
  }

  /** Their time there is over: on to the errand itself, to the next stop, or out on a new errand. */
  private next(a: AgentState, b: Body) {
    const s = this.stop.get(b);
    if (s) {
      s.to.shift();
      this.stop.delete(b);
      if (b.live && this.toStop(a, b, s)) return;
      if (s.back) {
        this.quit(b);
        b.until = 0;
        if (s.back.counter) this.bound.set(b, s.back.counter);
        return this.walkTo(a, b, s.back.at);
      }
    } else if (b.live && b.stops?.length && this.toStop(a, b, { to: b.stops })) return;
    this.off(a, b);
  }

  /** Out on a new errand; one kept here a while (`stay`) stands until then, what they drew for later still theirs. */
  private off(a: AgentState, b: Body) {
    if (this.g.now >= (this.stays.get(a) ?? 0)) return void this.errand(a);
    b.phase = 'work';
    b.until = this.g.now;
  }

  /** The stops they still make before they leave: where their gift goes, and the Post when they owe it a visit. */
  private round(a: AgentState, b: Body): Station['id'][] {
    const out: Station['id'][] = [];
    if (!this.inTown(a, b)) return out;
    const w = this.gift.get(b);
    if (w) out.push(w.at);
    if (b.owed?.trade && b.act !== 'trade' && w?.at !== 'market') out.push('market');
    const left = STOPS - (this.before.get(b) ?? 0);
    return left > 0 ? out.slice(-left) : [];
  }

  /** A tick of a body near a player: walk the path, then work, or plan the next hop. */
  private liveStep(a: AgentState, b: Body, dt: number) {
    // (killed since: home already, and the next second gives the new errand)
    if (a.deaths !== b.deaths) return;
    const g = this.g;
    const rt = g.sim.runtimeOf(a);
    const st = rt.stats;
    if (a.hp < st.maxHp) a.hp = Math.min(st.maxHp, a.hp + (st.regen + st.maxHp * (rt.target ? 0.003 : 0.02)) * dt);
    const band = g.sim.band;
    if (band?.has(a)) return this.obey(a, b, rt, band.order(a), dt);
    const kept = b.phase === 'go' && this.bides(a, b);
    if (kept && rt.path.length > 1) rt.path.length = 1;
    this.tread(a, rt, PACE * (1 + st.moveSpeed / 100) * dt);
    if (kept) return;
    if (b.wait > 0) b.wait -= dt;
    if (b.phase === 'work') return this.work(a, b, rt, dt);
    if (rt.path.length || b.wait > 0) return;
    const leg = this.leg(a, b, rt);
    if (leg === 'end') this.arrive(a, b);
    else if (leg === 'lost') this.off(a, b);
  }

  /** `step` tiles along their path. */
  private tread(a: AgentState, rt: Runtime, step: number) {
    if (!rt.path.length) return;
    const x = rt.path[0][0] + 0.5;
    const y = rt.path[0][1] + 0.5;
    const d = dist(a.x, a.y, x, y);
    if (d <= step) {
      a.x = x;
      a.y = y;
      rt.path.shift();
    } else {
      a.x += ((x - a.x) / d) * step;
      a.y += ((y - a.y) / d) * step;
    }
  }

  /** The next leg of their way, the last one walked: at its end, on it, or lost (three plans failed). */
  private leg(a: AgentState, b: Body, rt: Runtime): 'end' | 'on' | 'lost' {
    // (the points of the way within 3 tiles are behind them; the spot itself they walk up to)
    while (b.way.length > 1 && dist(a.x, a.y, b.way[0][0], b.way[0][1]) < 3) b.way.shift();
    if (b.way.length === 1 && dist(a.x, a.y, b.way[0][0], b.way[0][1]) < 0.5) b.way.shift();
    if (!b.way.length) return 'end';
    let [x, y] = b.way[0];
    const d = dist(a.x, a.y, x, y);
    if (d > LEG) {
      x = a.x + ((x - a.x) / d) * 30;
      y = a.y + ((y - a.y) / d) * 30;
    }
    const s = this.snap(x, y, 5);
    // (most legs are open ground: a plan is for the ones that are not)
    let path = s && this.straight(a, s);
    if (!path) {
      if (this.plans >= PLANS_PER_TICK) return 'on';
      // (the last try asks the map alone: its way begins with a plan of its own, and a tick has only so many)
      path = b.stuck === 2 ? this.around(a, b.way[0]) : s && this.plan(a, s);
    }
    if (!path) {
      b.wait = 2;
      return ++b.stuck >= 3 ? 'lost' : 'on';
    }
    b.stuck = 0;
    // (already on the nearest ground to that point: on to the next)
    if (path.length) rt.path = path;
    else b.way.shift();
    return 'on';
  }

  /** One more of the tick's paths, for a chase (sim.ts attack): counted when there is one left. */
  private readonly ask = () => this.plans < PLANS_PER_TICK && ++this.plans > 0;

  /** A path to a tile near by, one of the tick's (ask only with one left). */
  private plan(a: AgentState, to: [number, number]): [number, number][] | null {
    this.plans++;
    return this.w.big.findPathLocal(a.x, a.y, to[0], to[1], 3000, 16);
  }

  /** The tiles of the straight line to a tile, one step after another as a plan's; null when something stands on it. */
  straight(a: AgentState, to: readonly [number, number]): [number, number][] | null {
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
    const seat = this.guest.get(b);
    // (on a rope: the last step from the tile to the place itself)
    if (seat?.was && this.g.now < seat.until) {
      const d = dist(a.x, a.y, b.x, b.y);
      const k = d > 0 ? Math.min(1, (ROPE_STEP * dt) / d) : 0;
      a.x += (b.x - a.x) * k;
      a.y += (b.y - a.y) * k;
    }
    if (seat || this.bides(a, b)) return;
    if (!b.stops && this.g.now >= b.until - STOPS_LEAD && !this.stop.has(b)) b.stops = this.round(a, b);
    // (a little early when there is somewhere to pass by)
    if (this.g.now >= b.until || (b.stops?.length && !this.stop.has(b))) {
      this.next(a, b);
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
    if (m && (m.dead || !this.unclaimed(a, m))) {
      this.letGo(rt, a.id);
      rt.path = [];
      m = null;
    }
    if (m) {
      this.foeAt.set(b, g.now);
      g.sim.liveFight(a, rt, m, dt, this.ask);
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
  private unclaimed(a: AgentState, m: Monster): boolean {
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
      if (m.dead || m.boss || (m.elite && !huntPrey(this.g, a.id, m)) || m.level > most || (m.def.wild && wildLeave(this.g, m))) continue;
      const d = dist(a.x, a.y, m.x, m.y);
      if (d > bd || !this.unclaimed(a, m) || this.byPlayer(m)) continue;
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
      if (++b.stuck >= 3) this.off(a, b);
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
    if (this.news.length && this.g.now - this.news[0].t >= NEWS_LIFE) this.news = this.news.filter((x) => this.g.now - x.t < NEWS_LIFE);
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
        // (one out with a player is that player's: the road stays peopled)
        if (!b || this.out(a)) continue;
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
    const haunts = big.spawnersIn(px - BESIDE_R, py - BESIDE_R, px + BESIDE_R, py + BESIDE_R).filter((s) => s.kind !== 'elite' && ring(s) && !wildAbed(this.g, s.def));
    const nodes = big.nodesIn(px - BESIDE_R, py - BESIDE_R, px + BESIDE_R, py + BESIDE_R).filter(ring);
    let best: AgentState | null = null;
    let bd = Infinity;
    for (const a of on) {
      const b = this.bodies.get(a.id);
      if (this.out(a) || this.g.now < (this.stays.get(a) ?? 0)) continue;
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
    this.leave(a);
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
 * quarter more, which arrivals fill in time; a realm that began with fewer grows to it the same way (`Sim.filling`). A realm that has none yet is peopled and lives six hours at once, quietly: its market has a past.
 */
export function startFolk(g: Game, n: number): Folk {
  if (!g.chunked) throw new Error('startFolk: a chunked realm only');
  g.realm = { ...g.realm, pop: { ...g.realm.pop, p0: n, cap: Math.round(n * 1.25) } };
  const f = new Folk(g);
  g.sim.folk = f;
  g.sim.chatter.source = new FolkTalk(g, f);
  g.sim.band = REALM_OPEN.party ? new Band(g, f) : null;
  if (!g.s.agents.length) g.sim.people();
  f.settle();
  return f;
}
