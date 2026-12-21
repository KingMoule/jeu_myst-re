import { MAT } from '../data/items';
import { BENEFACTOR_DAILY, BENEFACTOR_DAY, BENEFACTOR_MAX, BENEFACTOR_PRICE_CAP, BENEFACTOR_SPEND, COURSE_NAMES, MASON_LAY_SHARE, WORK, WORKS, WORKS_CHAT, workTotal, type WorkDef } from '../data/works';
import { bestAsk, placeOrder } from './market';
import { countMat, removeMat } from './inventory';
import { T } from './world';
import type { AgentState, GameState } from './state';
import { SOLO_REF, actorOf, charOf, everyBelow, isPlayerRef, mine, refOf, type PlayerWorld } from './actor';
import type { Game, Ref } from './game';
import type { Guild } from './guilds';

/**
 * Stonewright works (docs/design/stonewright.md, data/works.ts): blocks laid on a work are destroyed (the skill's main
 * sink, `ledger.matOut.works` at base value), fill its three courses in order, and each finished course turns the work's
 * effect on for everyone, for good. The plaque keeps every adventurer's mark (blocks laid); the player's own count is kept
 * apart (`mine`) so a namesake never mixes with it. Deliveries happen at the Mason's Yard.
 * S3.5a: the works, their courses and the plaque are the realm's; what a player laid is theirs (`myBlocks`), and a player other
 * than the solo one also has a row on the plaque, by ref, so that their mark stands there while they are away.
 */

/** A row of the plaque: an adventurer's name and blocks; S3.5a: with a ref, a player's (a copy of their own count at their last lay). */
export type Mark = [name: string, blocks: number, ref?: Ref];

export interface WorksSave {
  /** Blocks laid on each work (clamped to its total). */
  laid: Record<string, number>;
  /** The plaque's marks per work, most first. */
  marks: Record<string, Mark[]>;
  /** The solo player's own blocks per work (another player's: in their own world, `myBlocks`). */
  mine: Record<string, number>;
  /** ML5 Benefactors: [realm day, blocks bought for the works that day] (optional: older saves have none). */
  benef?: [number, number];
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
      const ok: Mark[] = [];
      for (const r of rows) {
        if (!Array.isArray(r) || typeof r[0] !== 'string' || !r[0] || !(num(r[1], tot) > 0)) continue;
        const ref = r[2] !== SOLO_REF && isPlayerRef(r[2]) ? (r[2] as Ref) : undefined;
        if (!ok.some((o) => o[2] === ref && (ref || o[0] === r[0]))) ok.push(ref ? [r[0].slice(0, 40), num(r[1], tot), ref] : [r[0].slice(0, 40), num(r[1], tot)]);
      }
      ok.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      if (ok.length) w.marks[def.id] = ok.slice(0, MARKS_KEPT);
    }
  }
  const b = raw?.benef;
  if (Array.isArray(b) && Number.isFinite(b[0]) && Number.isFinite(b[1]) && b[1] > 0) w.benef = [Math.floor(b[0]), Math.min(Math.floor(b[1]), BENEFACTOR_DAILY)];
  s.works = w;
  return w;
}

/** The works save, made on first use. */
function save(s: GameState): WorksSave {
  return s.works ?? ensureWorks(s);
}

/** S3.5a: the acting player's own blocks per work (solo: the realm's `works.mine`), made on first use. */
export function myBlocks(g: Game): Record<string, number> {
  const w = mine(g);
  return w === g.s ? save(g.s).mine : (w.works ??= { mine: {} }).mine;
}

/** S3.5a (S3.6 calls it as they join): a player's own saved count in shape: known works, whole blocks, at most a work's total. */
export function ensureOwnWorks(w: PlayerWorld) {
  const raw = w.works?.mine as unknown;
  const own: Record<string, number> = {};
  if (raw && typeof raw === 'object') for (const def of WORKS) {
    const n = Math.min(workTotal(def), Math.floor(Number((raw as Record<string, unknown>)[def.id])));
    if (n > 0) own[def.id] = n;
  }
  if (w.works !== undefined) w.works = { mine: own };
}

/** Most first (by name at a tie), the best MARKS_KEPT. */
function rank(rows: Mark[]) {
  rows.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  if (rows.length > MARKS_KEPT) rows.length = MARKS_KEPT;
}

/** `k` more blocks are the acting player's (at most the work's total); not the solo player: their row on the plaque says so too. */
function mark(g: Game, def: WorkDef, k: number) {
  const own = myBlocks(g);
  const n = (own[def.id] = Math.min(workTotal(def), (own[def.id] ?? 0) + k));
  const ref = refOf(g);
  if (ref === SOLO_REF) return;
  const rows = (save(g.s).marks[def.id] ??= []);
  const r = rows.find((x) => x[2] === ref);
  if (r) ((r[0] = g.p.name), (r[1] = n));
  else rows.push([g.p.name, n, ref]);
  rank(rows);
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
  if (!v || everyBelow(g)) return 1;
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
  if (who === 'player') mark(g, def, k);
  else {
    const rows = (w.marks[def.id] ??= []);
    const r = rows.find((x) => x[0] === who && !x[2]);
    if (r) r[1] += k;
    else rows.push([who, k]);
    rank(rows);
  }
  const L = (g.s.ledger.matOut ??= {});
  L.works = (L.works ?? 0) + k * (MAT[def.block]?.baseValue ?? 0);
  const after = coursesDone(g.s, def.id);
  const finished: number[] = [];
  for (let c = before; c < after; c++) finished.push(c);
  if (finished.length) {
    // (S3.5a: a course works for everyone, so every player is told and has their stats made again)
    g.eachPlayer(() => {
      for (const c of finished) g.system(`The ${def.name}'s ${COURSE_NAMES[c]} is finished: ${def.effect.replace('{v}', String(def.values[c]))}.`, '#e8d8a8');
      if (after === 3) g.system(`The ${def.name} stands finished, for good.`, '#ffd27a');
      g.recalc();
    });
  }
  g.emit('works', def.id);
  return { laid: k, finished };
}

/** Most blocks a finished work takes from the player at a time (a late "All" click never burns a full bag). */
export const MARK_MAX = 10;

/**
 * Q10b: a finished work still takes the player's own stone, for their mark on the plaque: no quest or goal is closed by
 * what the adventurers built. The blocks are destroyed as ever (ledger `matOut.works`) and count as the player's
 * (`mine`, at most the work's total); the work itself (`laid`, courses, effect) does not change. Returns `k`.
 */
function layMark(g: Game, def: WorkDef, k: number): number {
  mark(g, def, k);
  const L = (g.s.ledger.matOut ??= {});
  L.works = (L.works ?? 0) + k * (MAT[def.block]?.baseValue ?? 0);
  g.emit('works', def.id);
  return k;
}

/** The player lays `n` blocks from their bags on a work, at the Mason's Yard. Returns the number laid. */
export function deliverBlocks(g: Game, id: string, n: number): number {
  const def = Object.prototype.hasOwnProperty.call(WORK, id) ? WORK[id] : undefined; // (a server op's id: never `constructor`)
  if (!def) return 0;
  if (g.delve || !g.nearStation('yard', YARD_RANGE)) return (g.toast('Blocks are laid from the Mason\'s Yard.', '#ff8080'), 0);
  const have = countMat(g.p.inv, def.block);
  if (!have) return (g.toast(`You carry no ${MAT[def.block].name}.`, '#ff8080'), 0);
  const k = Math.min(n, have);
  const laid = coursesDone(g.s, id) >= 3 ? layMark(g, def, Math.min(k, MARK_MAX)) : lay(g, def, k, 'player').laid;
  if (!laid) return 0;
  removeMat(g.p.inv, def.block, laid);
  g.float(g.p.x, g.p.y - 1, `+${laid} on the ${def.name}`, '#e8d8a8');
  g.emit('sfx', 'gather', 'mining');
  g.emit('inv');
  g.checkGoals();
  g.act('lay', def.block, laid, def.id);
  return laid;
}

/** S3.5a: the name of the player, in the game or away, whose mark beats every adventurer's on a work's plaque, if any. */
export function toppedBy(g: Game, id: string): string | undefined {
  const rows = g.s.works?.marks[id] ?? [];
  const best = rows.find((r) => !r[2])?.[1] ?? 0;
  const solo = actorOf(g, SOLO_REF);
  const n = solo ? g.s.works?.mine[id] ?? 0 : 0;
  const away = rows.find((r) => r[2]);
  if (away && away[1] > n) return away[1] > best ? away[0] : undefined;
  return solo && n > best ? charOf(g, solo).name : undefined;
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
      // a player tops the plaque: someone notices
      const top = toppedBy(g, def.id);
      if (top) say(vars(pick(WORKS_CHAT.topped)).split('{player}').join(top));
    } else if (r.laid >= 3) say(vars(pick(WORKS_CHAT.laid)));
  }
  return r.laid;
}

/**
 * The plaque: the top marks of a work, the player's row merged in (`you` set on it). S3.5a: `own`, `me`: the player who looks
 * (the solo player by default, and the client's own).
 */
export function plaque(s: GameState, id: string, playerName: string, top = 3, own: PlayerWorld = s, me: Ref = SOLO_REF): { name: string; n: number; you?: boolean }[] {
  const rows: { name: string; n: number; you?: boolean }[] = (s.works?.marks[id] ?? []).filter((r) => r[2] !== me).map(([name, n]) => ({ name, n }));
  const n = own.works?.mine[id] ?? 0;
  if (n) rows.push({ name: playerName, n, you: true });
  rows.sort((a, b) => b.n - a.n || (a.you ? -1 : b.you ? 1 : a.name < b.name ? -1 : 1));
  return rows.slice(0, top);
}

/** The player's share of a work's laid blocks (0-1). */
export function myShare(s: GameState, id: string, own: PlayerWorld = s): number {
  const n = laidOn(s, id);
  return n ? (own.works?.mine[id] ?? 0) / n : 0;
}

/**
 * ML5: the open work whose current course is the lowest (ties: the least filled share), or null when all stand.
 * `ok` narrows the choice (a benefactor only looks at works whose block is on the book at a fair price).
 */
export function lowestOpenWork(s: GameState, ok?: (def: WorkDef) => boolean): WorkDef | null {
  let best: WorkDef | null = null;
  let bestC = 4;
  let bestFill = Infinity;
  for (const def of WORKS) {
    const c = coursesDone(s, def.id);
    if (c >= 3) continue;
    const fill = laidOn(s, def.id) / workTotal(def);
    if ((c < bestC || (c === bestC && fill < bestFill)) && (!ok || ok(def))) ((best = def), (bestC = c), (bestFill = fill));
  }
  return best;
}

/** Blocks benefactors may still buy for the works this realm day. */
export function benefactorRoom(g: Game): number {
  const b = g.s.works?.benef;
  return b && b[0] === Math.floor(g.now / BENEFACTOR_DAY) ? Math.max(0, BENEFACTOR_DAILY - b[1]) : BENEFACTOR_DAILY;
}

/** Cheap check before any dice: an open course, room today, and a block ask on the book a benefactor would take. */
export function benefactorWork(g: Game, buyer: string): WorkDef | null {
  if (!benefactorRoom(g)) return null;
  return lowestOpenWork(g.s, (def) => {
    const ask = bestAsk(g.s.market, def.block, buyer);
    return !!ask && ask.price <= (MAT[def.block]?.baseValue ?? 0) * BENEFACTOR_PRICE_CAP;
  });
}

/**
 * ML5 Benefactors: adventurer `a` (not a mason; the sim checks) buys blocks off the order book for the lowest open
 * course and lays them in their own name. `grant`: their guild's bank pays instead of their purse. Every coin moves
 * through the book (seller paid, tax taken: no new gold); the blocks are destroyed by `lay` (ledger `matOut.works`).
 * Capped per realm day. Live and in the coarse catch-up alike. `say` gets the line on a real lay. Returns blocks laid.
 */
export function benefactorTick(g: Game, a: AgentState, grant: Guild | null, say: ((text: string) => void) | null): number {
  const def = benefactorWork(g, a.id);
  if (!def) return 0;
  const m = g.s.market;
  const cap = (MAT[def.block]?.baseValue ?? 0) * BENEFACTOR_PRICE_CAP;
  let budget = (grant ? grant.bank : a.gold) * BENEFACTOR_SPEND;
  let want = Math.min(BENEFACTOR_MAX, benefactorRoom(g), workTotal(def) - laidOn(g.s, def.id));
  let bought = 0;
  for (let ask = bestAsk(m, def.block, a.id); want > 0 && ask && ask.price <= cap; ask = bestAsk(m, def.block, a.id)) {
    const price = ask.price;
    const q = Math.min(want, ask.qty, Math.floor(budget / price));
    if (q <= 0) break;
    const g0 = a.gold;
    // a grant passes through the giver's hands: the bank pays the escrow, any refund goes back to the bank
    if (grant) grant.bank -= price * q;
    else a.gold -= price * q;
    const f = placeOrder(m, g.settlement, g.now, a.id, 'buy', def.block, price, q, false);
    if (grant) {
      const back = a.gold - g0;
      a.gold = g0;
      grant.bank += back;
    }
    if (!f) break;
    bought += f;
    want -= f;
    budget -= price * f;
  }
  const n = Math.min(bought, a.bag[def.block] ?? 0);
  if (n <= 0) return 0;
  const r = lay(g, def, n, a.name);
  if (!r.laid) return 0;
  a.bag[def.block] -= r.laid;
  if (a.bag[def.block] <= 0) delete a.bag[def.block];
  const w = save(g.s);
  const day = Math.floor(g.now / BENEFACTOR_DAY);
  w.benef = w.benef && w.benef[0] === day ? [day, w.benef[1] + r.laid] : [day, r.laid];
  if (say) {
    const pick = (l: string[]) => l[(a.id.length + laidOn(g.s, def.id)) % l.length];
    const vars = (t: string) => t.split('{work}').join(def.name).split('{n}').join(String(r.laid)).split('{tag}').join(grant?.tag ?? '');
    if (r.finished.length) say(vars(pick(WORKS_CHAT.course)).split('{course}').join(COURSE_NAMES[r.finished[r.finished.length - 1]]));
    else say(vars(pick(grant ? WORKS_CHAT.grant : WORKS_CHAT.gift)));
  }
  return r.laid;
}
