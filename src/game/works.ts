import { MAT } from '../data/items';
import { COURSE_NAMES, MASON_LAY_SHARE, WORK, WORKS, WORKS_CHAT, workTotal, type WorkDef } from '../data/works';
import { countMat, removeMat } from './inventory';
import { T } from './world';
import type { AgentState, GameState } from './state';
import type { Game } from './game';

/**
 * Stonewright works (docs/design/stonewright.md, data/works.ts): blocks laid on a work are destroyed (the skill's main
 * sink, `ledger.matOut.works` at base value), fill its three courses in order, and each finished course turns the work's
 * effect on for everyone, for good. The plaque keeps every adventurer's mark (blocks laid); the player's own count is kept
 * apart (`mine`) so a namesake never mixes with it. Deliveries happen at the Mason's Yard.
 */

export interface WorksSave {
  /** Blocks laid on each work (clamped to its total). */
  laid: Record<string, number>;
  /** Adventurers' marks per work: [name, blocks], most first. */
  marks: Record<string, [string, number][]>;
  /** The player's own blocks per work. */
  mine: Record<string, number>;
}

/** Plaque rows kept per work (the player's count is kept apart and always shown). */
const MARKS_KEPT = 24;
/** How close to the Yard's door the player must stand to lay blocks. */
export const YARD_RANGE = 4;

/** Normalise a saved `works` (unknown ids dropped, counts clamped to the course totals, marks repaired). */
export function ensureWorks(s: GameState): WorksSave {
  const raw = (s as any).works;
  const w: WorksSave = { laid: {}, marks: {}, mine: {} };
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), max) : 0);
  if (raw && typeof raw === 'object') {
    for (const def of WORKS) {
      const tot = workTotal(def);
      const n = num(raw.laid?.[def.id], tot);
      if (n) w.laid[def.id] = n;
      const m = num(raw.mine?.[def.id], n);
      if (m) w.mine[def.id] = m;
      const rows = Array.isArray(raw.marks?.[def.id]) ? raw.marks[def.id] : [];
      const ok: [string, number][] = [];
      for (const r of rows) if (Array.isArray(r) && typeof r[0] === 'string' && r[0] && num(r[1], tot) > 0 && !ok.some((o) => o[0] === r[0])) ok.push([r[0].slice(0, 40), num(r[1], tot)]);
      ok.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      if (ok.length) w.marks[def.id] = ok.slice(0, MARKS_KEPT);
    }
  }
  s.works = w;
  return w;
}

/** The works save, made on first use. */
function save(s: GameState): WorksSave {
  return s.works ?? ensureWorks(s);
}

export const laidOn = (s: GameState, id: string): number => s.works?.laid[id] ?? 0;

/** Finished courses of a work (0-3). */
export function coursesDone(s: GameState, id: string): number {
  const def = WORK[id];
  const n = laidOn(s, id);
  if (!def || n < def.courses[0]) return 0;
  if (n < def.courses[0] + def.courses[1]) return 1;
  return n < workTotal(def) ? 2 : 3;
}

/** The course being laid now: its index, blocks laid on it and its size (index 3 once the work is finished). */
export function courseProgress(s: GameState, def: WorkDef): { i: number; have: number; need: number } {
  let left = laidOn(s, def.id);
  for (let i = 0; i < 3; i++) {
    if (left < def.courses[i]) return { i, have: left, need: def.courses[i] };
    left -= def.courses[i];
  }
  return { i: 3, have: 0, need: 0 };
}

/** The work's effect value now (0 before its first course). */
export function workValue(s: GameState, id: string): number {
  const c = coursesDone(s, id);
  return c ? WORK[id].values[c - 1] : 0;
}

/** Brindle Waystone: the move speed multiplier on a road of the Greenwood (or the town) at (x, y). Hot path: cheap. */
export function roadMul(g: Game, x: number, y: number): number {
  const v = g.s.works ? workValue(g.s, 'wk_brindle_way') : 0;
  if (!v || g.delve) return 1;
  const w = g.world;
  const t = w.tile(Math.floor(x), Math.floor(y));
  if (t !== T.ROAD && t !== T.BRIDGE) return 1;
  return w.zoneAt(x, y) <= 1 ? 1 + v / 100 : 1;
}

/** Fen Footing: the Sallowmere watchfire's rest multiplier (`base` before the work). */
export function footingRest(s: GameState, base: number): number {
  const v = s.works ? workValue(s, 'wk_fen_footing') : 0;
  return v > base ? v : base;
}

/** The open work of a tier with the fewest blocks laid on its current course (by share), or null. */
export function openWorkFor(s: GameState, tier: number): WorkDef | null {
  let best: WorkDef | null = null;
  let bestFill = Infinity;
  for (const def of WORKS) {
    if (def.tier !== tier || coursesDone(s, def.id) >= 3) continue;
    const fill = laidOn(s, def.id) / workTotal(def);
    if (fill < bestFill) ((best = def), (bestFill = fill));
  }
  return best;
}

/** The work a block goes to. */
export const workForBlock = (s: GameState, block: string): WorkDef | null => {
  const tier = MAT[block]?.tier;
  return tier ? openWorkFor(s, tier) : null;
};

/**
 * Lay up to `n` blocks on a work (who: the player, or an adventurer's name). Returns what was laid (the work's room
 * caps it) and how many courses it finished. Blocks are destroyed: ledger `matOut.works`.
 */
function lay(g: Game, def: WorkDef, n: number, who: 'player' | string): { laid: number; finished: number[] } {
  const w = save(g.s);
  const before = coursesDone(g.s, def.id);
  const room = workTotal(def) - (w.laid[def.id] ?? 0);
  const k = Math.max(0, Math.min(n, room));
  if (!k) return { laid: 0, finished: [] };
  w.laid[def.id] = (w.laid[def.id] ?? 0) + k;
  if (who === 'player') w.mine[def.id] = (w.mine[def.id] ?? 0) + k;
  else {
    const rows = (w.marks[def.id] ??= []);
    const r = rows.find((x) => x[0] === who);
    if (r) r[1] += k;
    else rows.push([who, k]);
    rows.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    if (rows.length > MARKS_KEPT) rows.length = MARKS_KEPT;
  }
  const L = (g.s.ledger.matOut ??= {});
  L.works = (L.works ?? 0) + k * (MAT[def.block]?.baseValue ?? 0);
  const after = coursesDone(g.s, def.id);
  const finished: number[] = [];
  for (let c = before; c < after; c++) finished.push(c);
  if (finished.length) {
    for (const c of finished) g.system(`The ${def.name}'s ${COURSE_NAMES[c]} is finished: ${def.effect.replace('{v}', String(def.values[c]))}.`, '#e8d8a8');
    if (after === 3) g.system(`The ${def.name} stands finished, for good.`, '#ffd27a');
    g.recalc();
  }
  g.emit('works', def.id);
  return { laid: k, finished };
}

/** The player lays `n` blocks from their bags on a work, at the Mason's Yard. Returns the number laid. */
export function deliverBlocks(g: Game, id: string, n: number): number {
  const def = WORK[id];
  if (!def) return 0;
  if (g.delve || !g.nearStation('yard', YARD_RANGE)) return (g.toast('Blocks are laid from the Mason\'s Yard.', '#ff8080'), 0);
  if (coursesDone(g.s, id) >= 3) return (g.toast(`The ${def.name} is finished.`, '#cccccc'), 0);
  const have = countMat(g.p.inv, def.block);
  if (!have) return (g.toast(`You carry no ${MAT[def.block].name}.`, '#ff8080'), 0);
  const r = lay(g, def, Math.min(n, have), 'player');
  if (!r.laid) return 0;
  removeMat(g.p.inv, def.block, r.laid);
  g.float(g.p.x, g.p.y - 1, `+${r.laid} on the ${def.name}`, '#e8d8a8');
  g.emit('sfx', 'gather', 'mining');
  g.emit('inv');
  g.checkGoals();
  return r.laid;
}

/** Fractional share of blocks owed to the works, per adventurer (runtime only: a reload loses a fraction of a block). */
const OWED = new WeakMap<Game, Map<string, number>>();

/**
 * An adventurer dressed `k` blocks: MASON_LAY_SHARE of them (over time) go to the lowest-filled open work of their tier.
 * Live and in the coarse catch-up alike (no rng drawn). `say` is a line to the world chat (null when quiet). Returns laid.
 */
export function agentLay(g: Game, a: AgentState, block: string, k: number, say: ((text: string) => void) | null): number {
  const def = workForBlock(g.s, block);
  if (!def) return 0;
  let m = OWED.get(g);
  if (!m) OWED.set(g, (m = new Map()));
  const owe = (m.get(a.id) ?? 0) + k * MASON_LAY_SHARE;
  const n = Math.min(Math.floor(owe), a.bag[block] ?? 0);
  m.set(a.id, Math.min(owe - n, 3));
  if (n <= 0) return 0;
  const r = lay(g, def, n, a.name);
  if (!r.laid) return 0;
  a.bag[block] -= r.laid;
  if (a.bag[block] <= 0) delete a.bag[block];
  if (say) {
    const pick = (l: string[]) => l[(a.id.length + laidOn(g.s, def.id)) % l.length];
    const vars = (t: string) => t.split('{work}').join(def.name).split('{n}').join(String(r.laid));
    if (r.finished.length) {
      say(vars(pick(WORKS_CHAT.course)).split('{course}').join(COURSE_NAMES[r.finished[r.finished.length - 1]]));
      // the player tops the plaque: someone notices
      const mine = g.s.works?.mine[def.id] ?? 0;
      const top = g.s.works?.marks[def.id]?.[0]?.[1] ?? 0;
      if (mine > top) say(vars(pick(WORKS_CHAT.topped)).split('{player}').join(g.p.name));
    } else if (r.laid >= 3) say(vars(pick(WORKS_CHAT.laid)));
  }
  return r.laid;
}

/** The plaque: the top marks of a work, the player's row merged in (`you` set on it). */
export function plaque(s: GameState, id: string, playerName: string, top = 3): { name: string; n: number; you?: boolean }[] {
  const rows: { name: string; n: number; you?: boolean }[] = (s.works?.marks[id] ?? []).map(([name, n]) => ({ name, n }));
  const mine = s.works?.mine[id] ?? 0;
  if (mine) rows.push({ name: playerName, n: mine, you: true });
  rows.sort((a, b) => b.n - a.n || (a.you ? -1 : b.you ? 1 : a.name < b.name ? -1 : 1));
  return rows.slice(0, top);
}

/** The player's share of a work's laid blocks (0-1). */
export function myShare(s: GameState, id: string): number {
  const n = laidOn(s, id);
  return n ? (s.works?.mine[id] ?? 0) / n : 0;
}
