import type { Game } from '../game/game';
import { delveInteractAt } from '../game/dungeon';
import { pickAgent } from '../game/profile';
import { ruinAt } from '../game/ruins';
import { hiddenAt, placeAt } from '../game/places';
import { campFireAt } from '../game/campbarter';
import { skyLift } from '../game/behaviors';

/** What sort of thing sits under the cursor: drives the hover tint and the mouse cursor. */
export type HoverKind = 'foe' | 'gather' | 'loot' | 'friend' | 'door' | 'ally';

/** A reusable pick result (filled in place: no per-frame allocation). `obj` is null for doors (no entity). */
export interface HoverHit {
  kind: HoverKind | null;
  obj: object | null;
}

export const newHoverHit = (): HoverHit => ({ kind: null, obj: null });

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

/**
 * What a click at (wx, wy) would act on, in the order of main.ts' tapWorld then Game.clickWorld: an adventurer (its
 * profile; not over a monster), a delve door, a monster, ground loot, a gathering node, a trapping warren, an old-realm
 * ruin, a hidden thing a quest looks for, a Greenwood place, a lit road camp's fire, then a station. Keep them in step.
 */
export function pickHover(g: Game, wx: number, wy: number, out: HoverHit): HoverHit {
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
  for (const l of g.loot) if (Math.hypot(l.x - wx, l.y - wy) < 0.7) return set(out, 'loot', l);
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
  // (the croft's yard is walked on: only its fence and structures open its window, as clickWorld)
  for (const s of g.world.stations) if (tx >= s.bx && tx < s.bx + s.w && ty >= s.by && ty <= s.by + s.h && (s.id !== 'homestead' || !g.world.walkable(tx, ty))) return set(out, 'friend', s);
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
