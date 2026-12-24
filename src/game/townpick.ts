// What a click means in a drawn town (docs/design/town/ui.md §2). One list, best first, for the click and for the hover
// alike, so the hover never lies: a monster (nothing here: clickWorld attacks), a service, the fingerpost, a resident, an
// adventurer, a thing with words on it (ui.md §6), a home; anything else is today's clickWorld. Outside a drawn town every click is today's. DOM-free; the hover asks on
// every pointer move, so the list and its hits are reused (read them before the next ask).
import type { TownPlan, XY } from '../data/towns/types';
import { homeLine } from '../data/townhomes';
import { TOWNSFOLK_HUB, TOWN_BODIES, tradeOf } from '../data/townsfolk';
import type { Game } from './game';
import { pickAgent } from './profile';
import { CELL_PLOT, townOf } from './realm/town';
import type { AgentState } from './state';
import type { Station } from './world';
import type { PlannedTown } from './worldlike';

export interface TownHit {
  kind: 'service' | 'post' | 'resident' | 'agent' | 'read' | 'home';
  /** A service's station, a home's house. */
  station: Station | null;
  agent: AgentState | null;
  /** A resident's body, as an index of TOWN_BODIES; -1: none. */
  body: number;
  /** Whose a home is (townhomes.ts), and '' for anything else. */
  home: string;
  /** The reading card of a thing (towncards.ts CardId), and '' for anything else. */
  read: string;
  /** The point a click sends: the door (the croft: the blocking tile meant), the post's tile, a point on the person. */
  x: number;
  y: number;
}

export interface TownPickOpts {
  /** The 3D view: roofs cover the ground behind their buildings. */
  three: boolean;
  /** A finger's reach (touchPad): people's circles grow to it, the post's box with them. 0 for a mouse. */
  pad: number;
  /** Rows of ground the building of a service or a home covers behind it (0: cut open). */
  rows(st: Station): number;
  /** How far from their tile an adventurer is drawn (on a bench, at a table); null: not at all. */
  aside?(a: AgentState): { readonly ox: number; readonly oy: number } | null;
  /** 0: what is under the point. More: whoever is within that many tiles (the menu of the person behind). */
  reach: number;
}

/** A card under a point, and where its hover is said (world tiles: the thing's foot). */
export interface ReadHit {
  id: string;
  x: number;
  y: number;
}
/**
 * What can be read in the town (ui/towncard.ts, which a realm's page loads by itself): asked through here, so that neither
 * the words nor the card are in the solo game. Until it is there nothing can be read.
 */
export interface TownReads {
  /** The card of a thing of its own (no house, no service) under a point, its box grown by `grow`. */
  at(t: PlannedTown, wx: number, wy: number, grow: number): ReadHit | null;
  /** The card on a house that is no service, by its plot. */
  plot(id: string): string | null;
  /** Its title, for the hover, and what the menu and the buttons say. */
  title(id: string): string;
  act(id: string): string;
}
let reads: TownReads | null = null;
export const setTownReads = (r: TownReads | null): void => void (reads = r);
/** `The well · click to read`. */
export const readLabel = (id: string): string => (reads ? `${reads.title(id)} · click to read` : '');

/** The menu lists what is within this of the point (tiles), and this many of them at most. */
export const MENU_REACH = 1.2;
const MENU_MAX = 6;
/** An adventurer's circle (tiles), as pickAgent's. */
const BODY = 0.55;
/** A resident's, round the same half tile over the feet as `Game.residentUnder` has it. */
const RESIDENT = 0.7;
/** No building covers more ground behind it than this (tiles). */
const ROOF_MOST = 5;

/** The radius a finger's circle grows to at a zoom: 44 px across, 1.1 tiles at most. */
export const touchPad = (zoom: number) => Math.min(1.1, 22 / (16 * zoom));

const hits: TownHit[] = [];
const ranks: number[] = [];
const pool: TownHit[] = [];
let used = 0;

/** Puts a hit at its place: a lower rank is better. */
function add(rank: number, kind: TownHit['kind'], station: Station | null, agent: AgentState | null, x: number, y: number, body = -1, home = '', read = '') {
  const h = (pool[used++] ??= { kind, station, agent, body, home, read, x, y });
  h.body = body;
  h.home = home;
  h.read = read;
  h.kind = kind;
  h.station = station;
  h.agent = agent;
  h.x = x;
  h.y = y;
  let i = hits.length;
  for (; i > 0 && ranks[i - 1] > rank; i--) {
    hits[i] = hits[i - 1];
    ranks[i] = ranks[i - 1];
  }
  hits[i] = h;
  ranks[i] = rank;
}

/** How far a point is from a rectangle of ground: 0 on its own tiles (its east and south edges are the next ones). */
function away(wx: number, wy: number, x0: number, y0: number, x1: number, y1: number): number {
  if (wx >= x0 && wx < x1 && wy >= y0 && wy < y1) return 0;
  return Math.hypot(Math.max(x0 - wx, 0, wx - x1), Math.max(y0 - wy, 0, wy - y1)) || 1e-9;
}

/** The drawn town whose grid a point is on. */
export function townUnder(towns: readonly PlannedTown[], wx: number, wy: number): PlannedTown | null {
  for (const t of towns) {
    const { origin, rows } = t.plan;
    const i = Math.floor(wx) - t.x - origin[0];
    const j = Math.floor(wy) - t.y - origin[1];
    if (i >= 0 && j >= 0 && j < rows.length && i < rows[0].length) return t;
  }
  return null;
}

const posts = new WeakMap<TownPlan, XY | null>();
function postOf(plan: TownPlan): XY | null {
  let at = posts.get(plan);
  if (at === undefined) {
    const p = plan.props.find((q) => q.kind === 'fingerpost');
    posts.set(plan, (at = p ? [p.rect[0], p.rect[1]] : null));
  }
  return at;
}

/** The nearest online adventurer within `r` of a point (their circle is round their body). */
function nearest(g: Game, wx: number, wy: number, r: number, o: TownPickOpts): AgentState | null {
  let best: AgentState | null = null;
  let bd = r;
  for (const a of g.s.agents) {
    if (!a.online) continue;
    const s = o.aside?.(a), d = Math.hypot(a.x + (s ? s.ox : 0) - wx, a.y + (s ? s.oy : 0) - 0.4 - wy);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}

/** The services under the point. `over`: the adventurer who would be picked; on a door they give way to it. */
function services(g: Game, wx: number, wy: number, o: TownPickOpts, over: AgentState | null) {
  const reach = o.reach;
  for (const s of g.world.stations) {
    if (s.id === 'homestead') {
      // the croft's yard is walked on, its gate too: only what blocks there is the croft's
      if (away(wx, wy, s.bx, s.by, s.bx + s.w, s.by + s.h) > reach) continue;
      let best = Infinity;
      let x = 0;
      let y = 0;
      for (let ty = s.by; ty < s.by + s.h; ty++)
        for (let tx = s.bx; tx < s.bx + s.w; tx++) {
          const d = away(wx, wy, tx, ty, tx + 1, ty + 1);
          if (d < best && d <= reach && !g.world.walkable(tx, ty)) ((best = d), (x = tx + 0.5), (y = ty + 0.5));
        }
      if (best <= reach) add(0.1 + best / 10, 'service', s, null, x, y);
      continue;
    }
    // (people walk on the Tilled Field: only its stand tile is the field's here)
    const field = s.id === 'field';
    const door = away(wx, wy, s.x, s.y, s.x + 1, s.y + 1);
    let rank = Infinity;
    if (door <= reach) rank = door / 10;
    else {
      const foot = field ? Infinity : away(wx, wy, s.bx, s.by, s.bx + s.w, s.by + s.h);
      if (foot <= reach) rank = 0.1 + foot / 10;
      else if (o.three && !field && wy < s.by + reach && wy >= s.by - ROOF_MOST - reach && wx >= s.bx - reach && wx < s.bx + s.w + reach) {
        const rows = o.rows(s);
        const roof = rows ? away(wx, wy, s.bx, s.by - rows, s.bx + s.w, s.by) : Infinity;
        if (roof <= reach) rank = 0.2 + roof / 10;
      }
      // a person standing on a door always gives way to it, body included
      if (rank === Infinity && over && Math.floor(over.x) === s.x && Math.floor(over.y) === s.y) rank = 0.3;
    }
    if (rank < Infinity) add(rank, 'service', s, null, s.x + 0.5, s.y + 0.5);
  }
}

/**
 * The residents within `r` of the point (a finger's reach or the menu's; their own circle at least). What a click sends
 * is a point the game itself finds that seat at; none (they cross a doorway): the door has it, not they. Several work
 * right under a service's wall, their head and shoulders drawn over it: there their own body goes before the wall
 * (never before the door's tile, nor before a building they are behind).
 */
function residents(g: Game, wx: number, wy: number, r: number, menu: boolean) {
  const n = hits.length;
  for (let i = 0; i < TOWN_BODIES.length; i++) {
    const { seat, body } = TOWN_BODIES[i];
    const at = g.residentAt(body.key);
    if (!at) continue;
    const { x, y } = at;
    const d = Math.hypot(x - wx, y - 0.5 - wy);
    if (d >= Math.max(RESIDENT, r)) continue;
    let rank = 1.5 + d / 10;
    if (!menu && d < RESIDENT) {
      rank = 0.05 + d / 100;
      for (let k = 0; k < n; k++) if (hits[k].station && hits[k].station!.by > y) rank = 1.5;
    }
    for (const [px, py] of [[x, y - 0.5], [x, y - 0.1], [x - 0.4, y - 0.4], [x + 0.4, y - 0.4]])
      if (g.residentUnder(px, py)?.seat === seat) {
        add(rank, 'resident', null, null, px, py, i);
        break;
      }
  }
}

/** The house under the point, or whose roof covers it: the plan's grid says which plot, so no list is searched. */
function home(g: Game, t: PlannedTown, wx: number, wy: number, o: TownPickOpts) {
  const town = townOf(t.plan.hub)!;
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  for (let k = 0; k <= (o.three ? ROOF_MOST : 0); k++) {
    const p = t.plan.plots[town.cell(tx - t.x, ty + k - t.y) - CELL_PLOT];
    if (!p || p.service || !p.door) continue;
    for (const st of g.world.houses ?? []) {
      if (st.plot !== p.id || st.bx !== t.x + p.rect[0]) continue;
      if (ty < st.by && ty < st.by - o.rows(st)) continue;
      // (a house with words on it is read; its card says whose it is)
      const read = t.plan.hub === TOWNSFOLK_HUB ? reads?.plot(p.id) : null;
      if (read) return add(2.9, 'read', null, null, st.x + 0.5, st.y + 0.5, -1, '', read);
      return add(3, 'home', st, null, st.x + 0.5, st.y + 0.5, -1, t.plan.hub === TOWNSFOLK_HUB ? homeLine(p.key) : '');
    }
  }
}

/** What a click at (wx, wy) means in a drawn town, best first; empty: today's click. */
export function pickTown(g: Game, wx: number, wy: number, o: TownPickOpts): readonly TownHit[] {
  hits.length = 0;
  ranks.length = 0;
  used = 0;
  const towns = g.world.towns;
  const t = towns && !g.delve ? townUnder(towns, wx, wy) : null;
  if (!t) return hits;
  // a monster there takes the click (as pickAgent has it)
  for (const m of g.monsters) if (!m.dead && Math.hypot(m.x - wx, m.y - 0.3 * m.size - wy) / m.size < 0.6) return hits;
  const near = o.reach;
  const body = Math.max(BODY, o.pad);
  services(g, wx, wy, o, near ? null : nearest(g, wx, wy, body, o));
  const post = postOf(t.plan);
  if (post) {
    const x = t.x + post[0];
    const y = t.y + post[1];
    const grow = Math.max(0, o.pad - BODY);
    const d = Math.hypot(Math.max(x - 0.5 - grow - wx, 0, wx - x - 1.5 - grow), Math.max(y - 1.5 - grow - wy, 0, wy - y - 1 - grow));
    if (d <= near) add(1, 'post', null, null, x + 0.5, y + 0.5);
  }
  const r = Math.max(body, near);
  if (t.plan.hub === TOWNSFOLK_HUB) residents(g, wx, wy, Math.max(o.pad, near), near > 0);
  for (const a of g.s.agents) {
    if (!a.online) continue;
    const s = o.aside?.(a), x = a.x + (s ? s.ox : 0), y = a.y + (s ? s.oy : 0), d = Math.hypot(x - wx, y - 0.4 - wy);
    if (d < r) add(2 + d / 10, 'agent', null, a, x, y);
  }
  // (after people: they move on, the thing stays)
  const read = t.plan.hub === TOWNSFOLK_HUB ? reads?.at(t, wx, wy, near || Math.max(0, o.pad - BODY)) : null;
  if (read) add(2.5, 'read', null, null, read.x, read.y, -1, '', read.id);
  // (a home has no name in the menu)
  if (!near) home(g, t, wx, wy, o);
  else if (hits.length > MENU_MAX) hits.length = MENU_MAX;
  return hits;
}

/** `Hilde Toll, smith`; a warden by their own name. */
export function residentName(h: TownHit): string {
  const { seat, body } = TOWN_BODIES[h.body];
  return `${body.name}, ${tradeOf(seat)}`;
}

/** What the menu calls a hit. */
export function townMenuLabel(g: Game, h: TownHit): string {
  if (h.agent) return `${h.agent.name} · Lv ${g.sim.combatLevel(h.agent)}`;
  if (h.kind === 'post') return 'Fingerpost';
  if (h.kind === 'resident') return residentName(h);
  if (h.kind === 'read') return reads?.act(h.read) ?? '';
  // (General Goods and the croft's name take no article)
  const bare = h.station!.id === 'vendor' || h.station!.id === 'homestead';
  return `Open ${bare ? '' : 'the '}${h.station!.name}`;
}

/** What the page opens for a click: the fingerpost's list at a post's tile (true when it did), an adventurer's profile. */
export interface ClickUi {
  post(x: number, y: number): boolean;
  profile(id: string): void;
  /** Opens a reading card. */
  read?(id: string): void;
  /** Says a line: whose the home is that was clicked. */
  say?(text: string): void;
}

/** Acts on a hit. True when it opened a list, which has taken the focus. */
export function actTown(g: Game, h: TownHit, ui: ClickUi): boolean {
  if (h.agent) {
    const id = h.agent.id;
    if (!g.clickAgent(id)) ui.profile(id);
  } else if (h.kind === 'post') return ui.post(h.x, h.y);
  else if (h.kind === 'read') {
    // (words are read from where one stands: no walk, nothing sent)
    ui.read?.(h.read);
    return true;
  }
  // (a service or a home: always its door, never the raw point, which on a roof is the ground behind it)
  else {
    if (h.home) ui.say?.(h.home);
    g.clickWorld(h.x, h.y);
  }
  return false;
}

/** A left click or a tap at (wx, wy). True when it opened a list, which has taken the focus. */
export function clickAt(g: Game, wx: number, wy: number, o: TownPickOpts, ui: ClickUi): boolean {
  const hit = pickTown(g, wx, wy, o)[0];
  if (hit) return actTown(g, hit, ui);
  const ag = pickAgent(g, wx, wy);
  // (a looker at the croft's gate stall: the click barters with them; anyone else: their profile)
  if (!ag) g.clickWorld(wx, wy);
  else if (!g.clickAgent(ag.id)) ui.profile(ag.id);
  return false;
}
