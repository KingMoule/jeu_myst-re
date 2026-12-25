import type { Game, GroundLoot } from '../game/game';
import { delveInteractAt } from '../game/dungeon';
import { pickAgent } from '../game/profile';
import { ruinAt } from '../game/ruins';
import { hiddenAt, placeAt } from '../game/places';
import { campFireAt } from '../game/campbarter';
import { skyLift } from '../game/behaviors';
import { lootAt, namedLoot } from '../game/shares';
import { pickTown, readLabel, residentName, townUnder, type TownHit, type TownPickOpts } from '../game/townpick';
import type { Station } from '../game/world';
import { seasonSiteUnder } from '../game/worksite';
import { seasonWorkDef } from '../data/seasonwork';
import { seasonSiteLabel } from '../data/seasonworktext';
import type { TownPlan } from '../data/towns/types';
import { TOWNSFOLK, TOWN_BODIES } from '../data/townsfolk';
import { plotSpec } from './three/kit/dress';
import { behind, buildKit } from './three/kit/kit';
import { streetName } from '../ui/fingerpost';

/** What sort of thing sits under the cursor: drives the hover tint and the mouse cursor. */
export type HoverKind = 'foe' | 'gather' | 'loot' | 'friend' | 'door' | 'ally';

/** A reusable pick result (filled in place: no per-frame allocation). `obj` is null for doors (no entity). */
export interface HoverHit {
  kind: HoverKind | null;
  obj: object | null;
  /** A drawn town's line for what a click would open, and where it is said (tiles). */
  label: string | null;
  lx: number;
  ly: number;
}

export const newHoverHit = (): HoverHit => ({ kind: null, obj: null, label: null, lx: 0, ly: 0 });

/** Tiles each plot's building covers behind it (the kit's hides(); -1: not a plot). Measured once. */
const depths = new WeakMap<TownPlan, Map<string, number>>();
function roofDepth(plan: TownPlan, id: string): number {
  let known = depths.get(plan);
  if (!known) depths.set(plan, (known = new Map()));
  let d = known.get(id);
  if (d === undefined) {
    const p = plan.plots.find((q) => q.id === id);
    let n = 0; // (the homes of its quarter before it: the look dress.ts gives it)
    for (const q of plan.plots) {
      if (q === p) break;
      if (p && q.quarter === p.quarter && !q.service) n++;
    }
    known.set(id, (d = p ? buildKit(plotSpec(p, n), p.rect[2], p.rect[3]).hides() : -1));
  }
  return d;
}

/**
 * Rows of ground a town's building covers behind it, as the 3D view draws it; none while the player stands behind it
 * (it is cut open then). A board, the ledger or the ring of stones: one.
 */
export function townRows(g: Game, st: Station): number {
  if (st.plot)
    for (const t of g.world.towns ?? []) {
      const d = roofDepth(t.plan, st.plot);
      if (d >= 0) return behind(d, st.bx, st.by, st.w, st.h, g.p.x, g.p.y) ? 0 : Math.round(d);
    }
  return 1;
}

let rowsOf: Game;
const opts: TownPickOpts = { three: false, pad: 0, reach: 0, rows: (st) => townRows(rowsOf, st) };
/** Who is drawn beside their tile (pastimes.ts) is hovered and clicked where they are drawn. */
export const drawnAside = (f: TownPickOpts['aside']) => void (opts.aside = f);
/** pickTown's options for this view (one object, reused). `pad`: a finger's reach; `reach`: the menu's. */
export function townOpts(g: Game, three: boolean, pad = 0, reach = 0): TownPickOpts {
  rowsOf = g;
  opts.three = three;
  opts.pad = pad;
  opts.reach = reach;
  return opts;
}

const labels = new WeakMap<Station, string>();
/** `Forge · Bell Yard · click to open` (the plan's street, where it has one). */
function doorLabel(g: Game, st: Station): string {
  let line = labels.get(st);
  if (line === undefined) {
    let street = '';
    for (const t of g.world.towns ?? []) street = t.plan.plots.find((p) => p.id === st.plot)?.street ?? street;
    labels.set(st, (line = [st.name, streetName(street), 'click to open'].filter(Boolean).join(' · ')));
  }
  return line;
}

/** CSS cursor over the game canvas for each kind ('' = the page default). */
export const HOVER_CURSOR: Record<HoverKind, string> = {
  foe: 'crosshair',
  gather: 'pointer',
  loot: 'pointer',
  friend: 'pointer',
  door: 'pointer',
  ally: 'pointer',
};

/** Additive tint per kind, as RGB weights: a warm red for foes, gold for resources, a cool blue for friendly places. */
export const HOVER_RGB: Record<HoverKind, readonly [number, number, number]> = {
  foe: [1.5, 0.45, 0.36],
  gather: [1.35, 1.1, 0.42],
  loot: [1.25, 1.15, 0.65],
  friend: [0.6, 0.9, 1.45],
  door: [0.6, 0.9, 1.45],
  ally: [0.75, 1.35, 1.0],
};

/** The same tints as CSS colours, for the classic-2D additive glow. */
export const HOVER_CSS: Record<HoverKind, string> = {
  foe: '#c8463c',
  gather: '#c8a848',
  loot: '#b8a870',
  friend: '#4a7ac8',
  door: '#4a7ac8',
  ally: '#58b880',
};

const set = (out: HoverHit, kind: HoverKind | null, obj: object | null) => ((out.kind = kind), (out.obj = obj), out);

/** A station of a drawn town as a hover: its line at the door's foot. */
function doorHover(g: Game, st: Station, out: HoverHit): HoverHit {
  out.label = doorLabel(g, st);
  out.lx = st.x + 0.5;
  out.ly = st.y + 1.4;
  return set(out, 'friend', st);
}

/** A drawn town's hit as a hover. A home says whose it is, and hides whatever a click would not reach. */
function townHover(g: Game, h: TownHit, out: HoverHit): HoverHit {
  if (h.kind === 'agent') return set(out, 'ally', h.agent);
  if (h.kind === 'home') {
    if (h.home) {
      out.label = h.home;
      out.lx = h.x;
      out.ly = h.y + 0.9;
    }
    return set(out, null, null);
  }
  if (h.kind === 'read') {
    out.label = readLabel(h.read);
    out.lx = h.x;
    out.ly = h.y + 0.9;
    return set(out, 'friend', null);
  }
  if (h.kind === 'resident') {
    const { seat, body } = TOWN_BODIES[h.body];
    const at = g.residentAt(body.key)!;
    out.label = `${residentName(h)} · "${TOWNSFOLK[seat].question}"`;
    out.lx = at.x;
    out.ly = at.y + 0.62;
    return set(out, 'friend', body);
  }
  if (h.station) return doorHover(g, h.station, out);
  out.label = 'Fingerpost · click to find your way';
  // (at the post's foot)
  out.lx = h.x;
  out.ly = h.y + 0.9;
  return set(out, 'friend', null);
}

/** A tree as drawn: its size in tiles (height as worldToScreen's `h`). */
export type TreeSize = (id: string, x: number, y: number) => { w: number; h: number };
type ToScreen = (x: number, y: number, h?: number) => readonly [number, number];

/**
 * The standing tree whose drawn trunk or crown covers the screen point (sx, sy), the ground under that point being
 * (wx, wy): a tree is taller than its tile, so its upper half hangs over the ground (or the vein) behind it. The one in
 * front wins; null when none covers the point.
 */
export function treeOver(world: Game['world'], wx: number, wy: number, sx: number, sy: number, toScreen: ToScreen, size: TreeSize): Game['world']['nodes'][number] | null {
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  for (let y = ty + 3; y >= ty; y--)
    for (let x = tx - 1; x <= tx + 1; x++) {
      const n = world.nodeOn(x, y);
      if (!n || n.charges <= 0 || n.def.skill !== 'logging') continue;
      const { w, h } = size(n.def.id, n.x, n.y);
      const [fx, fy] = toScreen(x + 0.5, y + 0.95);
      const [rx] = toScreen(x + 0.5 + w / 2, y + 0.95);
      const [, top] = toScreen(x + 0.5, y + 0.95, h);
      const up = (fy - sy) / (fy - top);
      // (narrower towards the tip)
      if (up >= 0 && up <= 1 && Math.abs(sx - fx) <= (rx - fx) * (1 - 0.6 * up)) return n;
    }
  return null;
}

/**
 * What a click at (wx, wy) would act on, in the order of townpick.ts' clickAt then Game.clickWorld: in a drawn town what
 * pickTown puts first; else an adventurer (its profile; not over a monster), a delve door, a monster, ground loot, a
 * gathering node, a trapping warren, an old-realm ruin, a hidden thing a quest looks for, a Greenwood place, a lit road
 * camp's fire, then a station. Keep them in step. `three`: the 3D view (a mouse's pick: no finger's reach). `named`: the
 * drop whose painted name the pointer is on, before all of them.
 */
export function pickHover(g: Game, wx: number, wy: number, out: HoverHit, three = false, named?: GroundLoot | null): HoverHit {
  out.label = null;
  const byName = namedLoot(g.loot, named);
  if (byName) return set(out, 'loot', byName);
  if (g.world.towns) {
    const h = pickTown(g, wx, wy, townOpts(g, three))[0];
    if (h) return townHover(g, h, out);
  }
  const ag = pickAgent(g, wx, wy);
  if (ag) return set(out, 'ally', ag);
  if (delveInteractAt(g, wx, wy)) return set(out, 'door', null);
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  let best: Game['monsters'][number] | null = null;
  let bd = 0.9;
  for (const m of g.monsters) {
    if (m.dead) continue;
    // (a kite up in the air is where it is drawn, over its shadow)
    const d = Math.hypot(m.x - wx, m.y - 0.3 * m.size - (m.skyAt !== undefined ? skyLift(g.now, m) : 0) - wy) / m.size;
    if (d < bd) ((bd = d), (best = m));
  }
  // a calm creature over the Tilled Field does not take the click (see clickWorld)
  if (best && !best.boss && best.def.aggro <= 0 && best.target !== 'player') {
    for (const s of g.world.stations)
      if (s.id === 'field' && tx >= s.bx && tx < s.bx + s.w && ty >= s.by && ty <= s.by + s.h) best = null;
  }
  if (best) return set(out, 'foe', best);
  const l = lootAt(g.loot, wx, wy);
  if (l) return set(out, 'loot', l);
  if (g.delve) {
    // Quests Q9: a hidden thing of this floor a quest looks for (the loose flagstone), as clickWorld's useSite
    const hd = hiddenAt(g, tx, ty);
    return hd ? set(out, 'gather', hd) : set(out, null, null);
  }
  const i = g.world.idx(tx, ty);
  const node = g.world.nodeOn(tx, ty);
  if (node) return set(out, node.charges > 0 ? 'gather' : null, node.charges > 0 ? node : null);
  const wr = g.world.warrenAt?.get(i);
  if (wr) return set(out, 'gather', wr);
  const ri = ruinAt(g, tx, ty);
  if (ri >= 0) return set(out, 'gather', g.world.ruins[ri]);
  const hd = hiddenAt(g, tx, ty);
  if (hd) return set(out, 'gather', hd);
  const pl = placeAt(g, tx, ty);
  if (pl) return set(out, 'gather', pl);
  const fire = campFireAt(g, wx, wy);
  if (fire) return set(out, 'gather', fire);
  // (the season's work: its name over it)
  const work = seasonSiteUnder(g, tx, ty);
  if (work) return (out.label = seasonSiteLabel(seasonWorkDef(g.s.works!.season!.idx))), (out.lx = work.x + 0.5), (out.ly = work.y - 1), set(out, 'friend', null);
  // (the croft's yard is walked on: only its fence and structures open its window, as clickWorld)
  // (in a drawn town this is the field's ground and the front rows: they say what they open too)
  for (const s of g.world.stations)
    if (tx >= s.bx && tx < s.bx + s.w && ty >= s.by && ty <= s.by + s.h && (s.id !== 'homestead' || !g.world.walkable(tx, ty)))
      return g.world.towns && townUnder(g.world.towns, wx, wy) ? doorHover(g, s, out) : set(out, 'friend', s);
  return set(out, null, null);
}

/**
 * The ground rectangle (tiles) traced around a hovered station's house: its footprint plus a margin. A 3D house
 * stands on that ground and hides what is under it, so there the ring steps out further, mostly in front.
 */
export function stationRingRect(st: { bx: number; by: number; w: number; h: number }, three = false) {
  const side = three ? 0.4 : 0.2;
  return { x0: st.bx - side, y0: st.by + 0.1, x1: st.bx + st.w + side, y1: st.by + st.h + (three ? 0.75 : 0.35) };
}
