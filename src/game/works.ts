import { MAT } from '../data/items';
import { PLAQUE_TOP, WORKS, WORK_BY_ID, type WorkDef } from '../data/works';
import { countMat, removeMat } from './inventory';
import type { GameState, WorksState } from './state';
import { T } from './world';
import type { Game } from './game';

/**
 * Stonewright works (docs/design/stonewright.md, Stonewright 2): blocks laid at the Mason's Yard build a work course by
 * course, pooled realm-wide (player and adventurers). A course is done once its blocks are in (any overflow carries to
 * the next); done courses never decay and turn the work's effect on for everyone. Each course keeps a plaque of who
 * laid how many (the top PLAQUE_TOP shown). The Brindle Waystone speeds the Greenwood's roads.
 */

/** Where the player lays blocks (and the masons do): the yard's door. */
export const YARD_RANGE = 4.5;

export function worksOf(s: GameState): WorksState {
  return (s.works ??= { laid: {}, marks: {} });
}

/** Blocks needed for all of a work's courses. */
export function workTotal(w: WorkDef): number {
  let n = 0;
  for (const c of w.courses) n += c;
  return n;
}

/** Courses finished for `laid` blocks. */
export function coursesDone(w: WorkDef, laid: number): number {
  let need = 0;
  for (let i = 0; i < w.courses.length; i++) {
    need += w.courses[i];
    if (laid < need) return i;
  }
  return w.courses.length;
}

/** The open course (-1 when the work is finished), the blocks already in it and what it needs. */
export function workProgress(s: GameState, id: string): { done: number; course: number; inCourse: number; need: number; laid: number } {
  const w = WORK_BY_ID[id];
  const laid = s.works?.laid[id] ?? 0;
  const done = coursesDone(w, laid);
  if (done >= w.courses.length) return { done, course: -1, inCourse: 0, need: 0, laid };
  let before = 0;
  for (let i = 0; i < done; i++) before += w.courses[i];
  return { done, course: done, inCourse: laid - before, need: w.courses[done], laid };
}

/** The effect value of a work's finished courses (0 when none stands). */
export function workEffect(s: GameState, id: string): number {
  const w = WORK_BY_ID[id];
  const d = coursesDone(w, s.works?.laid[id] ?? 0);
  return d > 0 ? w.effect[d - 1] : 0;
}

/**
 * Lay up to `n` blocks on a work in `who`'s name (the player's name or an adventurer's). Returns how many went in
 * (never past the work's total). Each course finished emits `work` (id, course index, who) for chat and the world.
 */
export function layBlocks(g: Game, who: string, id: string, n: number): number {
  const w = WORK_BY_ID[id];
  if (!w || !(n > 0)) return 0;
  const ws = worksOf(g.s);
  const before = ws.laid[id] ?? 0;
  const k = Math.min(Math.floor(n), workTotal(w) - before);
  if (k <= 0) return 0;
  // credit each course's plaque with the share that went into it (overflow carries to the next course)
  let at = before;
  let left = k;
  let edge = 0;
  for (let c = 0; c < w.courses.length && left > 0; c++) {
    edge += w.courses[c];
    if (at >= edge) continue;
    const put = Math.min(left, edge - at);
    mark(ws, `${id}:${c}`, who, put);
    at += put;
    left -= put;
  }
  ws.laid[id] = before + k;
  const d0 = coursesDone(w, before);
  const d1 = coursesDone(w, before + k);
  for (let c = d0; c < d1; c++) {
    g.say('', `The ${w.name} has its ${w.stages[c]}: ${effectLine(w, c + 1)}`, 'system', '#e0c890');
    g.emit('work', id, c, who);
  }
  return k;
}

function mark(ws: WorksState, key: string, who: string, n: number) {
  const list = (ws.marks[key] ??= []);
  for (const e of list) if (e[0] === who) return void (e[1] += n);
  list.push([who, n]);
}

/** A course's plaque: its top contributors, most blocks first (ties by name, so the order is stable). */
export function plaque(s: GameState, id: string, course: number, top = PLAQUE_TOP): [string, number][] {
  const list = s.works?.marks[`${id}:${course}`] ?? [];
  return [...list].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, top);
}

/** Blocks `who` has laid on a work over all its courses. */
export function laidBy(s: GameState, id: string, who: string): number {
  const w = WORK_BY_ID[id];
  let n = 0;
  for (let c = 0; c < w.courses.length; c++) for (const e of s.works?.marks[`${id}:${c}`] ?? []) if (e[0] === who) n += e[1];
  return n;
}

export function effectLine(w: WorkDef, done: number): string {
  return `Greenwood roads +${w.effect[done - 1]}% move speed`;
}

/** The player lays every block of the work's kind from the bags, at the Mason's Yard. Returns how many went in. */
export function playerLay(g: Game, id: string): number {
  const w = WORK_BY_ID[id];
  if (!w) return 0;
  if (!g.nearStation('yard', YARD_RANGE)) return (g.toast("Blocks are laid at the Mason's Yard.", '#ff8080'), 0);
  const have = countMat(g.p.inv, w.block);
  if (have <= 0) return (g.toast(`You carry no ${MAT[w.block].name}.`, '#ff8080'), 0);
  const k = layBlocks(g, g.p.name, id, have);
  if (k <= 0) return (g.toast(`The ${w.name} is finished.`, '#cccccc'), 0);
  removeMat(g.p.inv, w.block, k);
  g.float(g.p.x, g.p.y - 1, `${k} ${MAT[w.block].name} laid`, '#e0c890');
  g.emit('sfx', 'gather', 'mining');
  g.emit('inv');
  return k;
}

/**
 * Move-speed multiplier for someone at (x, y): the Brindle Waystone's courses quicken the Greenwood's roads. Hot path
 * (every walker every frame): two lookups, then a tile check only once a course stands.
 */
export function roadMul(g: Game, x: number, y: number): number {
  const laid = g.s.works?.laid.wk_brindle_way;
  if (!laid) return 1;
  const pct = workEffect(g.s, 'wk_brindle_way');
  if (!pct) return 1;
  const tx = x | 0;
  const ty = y | 0;
  const t = g.world.tile(tx, ty);
  if ((t !== T.ROAD && t !== T.BRIDGE) || g.world.zoneAt(tx, ty) !== 1) return 1;
  return 1 + pct / 100;
}

/** Save normalisation: unknown works dropped, counts clamped to the work's total, plaques repaired. */
export function ensureWorks(s: GameState) {
  const raw = s.works as unknown;
  if (raw === undefined) return;
  if (!raw || typeof raw !== 'object') return void delete s.works;
  const ws = raw as WorksState;
  const laid: Record<string, number> = {};
  const src = ws.laid && typeof ws.laid === 'object' ? ws.laid : {};
  for (const w of WORKS) {
    const v = (src as Record<string, unknown>)[w.id];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) laid[w.id] = Math.min(Math.floor(v), workTotal(w));
  }
  const marks: Record<string, [string, number][]> = {};
  const msrc = ws.marks && typeof ws.marks === 'object' ? ws.marks : {};
  for (const [key, list] of Object.entries(msrc)) {
    const [id, c] = key.split(':');
    const w = WORK_BY_ID[id];
    if (!w || !(Number(c) >= 0 && Number(c) < w.courses.length) || !Array.isArray(list)) continue;
    const ok = list.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1]) && e[1] > 0).map((e) => [e[0], Math.floor(e[1])] as [string, number]);
    if (ok.length) marks[`${id}:${Number(c)}`] = ok;
  }
  s.works = { laid, marks };
}
