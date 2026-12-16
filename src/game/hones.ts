import { MAT } from '../data/items';
import { EDGE_ELITE_MUL } from '../data/stonewright';
import { removeMat } from './inventory';
import type { PlayerState, Stats } from './state';
import type { Game, Monster } from './game';

/**
 * Stonewright hones (docs/design/stonewright.md): a hone puts an edge on the weapon, +damage % for a while, in its own
 * slot (`PlayerState.edge`): it stacks with alchemy tonics but not with another edge (a new hone replaces a weaker or
 * equal one; a stronger edge still on the blade refuses it). Against elites and bosses the edge counts EDGE_ELITE_MUL
 * times over.
 */

/** The active edge's damage %, or 0. */
export function edgePct(p: PlayerState, now: number): number {
  const e = p.edge;
  if (!e || e.until <= now) return 0;
  return MAT[e.id]?.edge?.value ?? 0;
}

/** Apply the active edge on top of computed stats (mutates and returns `st`). */
export function applyEdge(st: Stats, p: PlayerState, now: number): Stats {
  const v = edgePct(p, now);
  if (v) st.dmg *= 1 + v / 100;
  return st;
}

/** Extra hit multiplier against elites and bosses (the edge already sits in stats.dmg once). */
export function edgeHitMul(g: Game, m: Monster): number {
  if (!m.elite && !m.boss) return 1;
  const v = edgePct(g.p, g.now);
  return v ? (1 + (v * EDGE_ELITE_MUL) / 100) / (1 + v / 100) : 1;
}

/** Use a hone from the bags. Returns true when the edge was put on. */
export function useHone(g: Game, slot: number): boolean {
  const e = g.p.inv[slot];
  if (!e || e.kind !== 'mat') return false;
  const def = MAT[e.id];
  if (!def?.edge) return false;
  const cur = edgePct(g.p, g.now);
  if (cur > def.edge.value) {
    g.toast(`Your blade still holds a keener edge (${MAT[g.p.edge!.id].name}).`, '#cccccc');
    return false;
  }
  removeMat(g.p.inv, e.id, 1);
  g.p.edge = { id: def.id, until: g.now + def.edge.dur };
  g.recalc();
  g.float(g.p.x, g.p.y - 1, `${def.name}: edge +${def.edge.value}%`, def.color);
  g.emit('sfx', 'gather', 'mining');
  g.emit('inv');
  g.emit('equip');
  return true;
}

/** Expire a dull edge (called from the game's update). */
export function tickEdge(g: Game) {
  const e = g.p.edge;
  if (!e || e.until > g.now) return;
  g.p.edge = undefined;
  if (MAT[e.id]) g.toast(`The edge from your ${MAT[e.id].name} has dulled.`, '#cccccc');
  g.recalc();
  g.emit('equip');
}

/** Save normalisation: drop an edge of an unknown hone or a malformed one. */
export function ensureEdge(p: PlayerState) {
  const e = p.edge as unknown;
  if (e === undefined) return;
  const ok = !!e && typeof e === 'object' && typeof (e as any).id === 'string' && MAT[(e as any).id]?.edge && Number.isFinite((e as any).until);
  if (!ok) delete p.edge;
}
