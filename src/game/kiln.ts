/**
 * Kilncraft, the player's acts (docs/design/skills-next.md §3.1, §3.5, §3.6): the clay cuts beside the shoals, and the
 * five ops at the Kiln (ops.ts `kiln*`). Numbers: data/kiln.ts. The fire: kilnfire.ts. Adventurers: kilnfolk.ts.
 */
import { MAT } from '../data/items';
import { BANK_LOG, BANK_SECS, bankSlots, CLAYS, CUT_HOLDS, CUT_REFILL, FIRST_CLAY, FIRST_LOGS, FUELS, inPine, KILN_BATCH, KILN_TRUE, TRUE_HANDS, WARE, WARES, type ClayId, type Ware } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { levelForXp } from '../data/skills';
import { mine } from './actor';
import { noteHarvest } from './spoils';
import { blueWater } from './aims';
import { wareSaid } from './chatter';
import type { Game } from './game';
import type { GoalTargetSpec, MarkerSpot } from './goalmarker';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { fireAt, kilnWind, logsToRing, type Fire } from './kilnfire';
import { campNight } from './roadcamps';
import { seasonAt } from './seasons';
import type { GameState, KilnSave, PlayerState } from './state';
import type { GatherNode } from './world';
import type { GameWorld } from './worldlike';

// ------------------------------------------------------------------------------------------------ the ground
export interface ClayCut {
  /** The tile stood on (walkable), beside the shoal. */
  x: number;
  y: number;
  clay: ClayId;
  node: GatherNode;
}

/** S, E, W, N: the side a cut takes. */
const SIDES = [[0, 1], [1, 0], [-1, 0], [0, -1]] as const;

/**
 * The cut of a fishing node of tier 1 or 2: the first walkable tile of S, E, W, N beside it; null for other nodes, where
 * no side is walkable, and while Kilncraft is closed. Blue where the water is (aims.ts `blueWater`), else red. Pure.
 */
export function clayCut(world: Pick<GameWorld, 'walkable' | 'zoneAt'>, node: GatherNode): ClayCut | null {
  if (!KILN_OPEN || node.def.skill !== 'fishing' || node.def.tier > 2) return null;
  for (const [dx, dy] of SIDES) {
    const x = node.x + dx;
    const y = node.y + dy;
    if (world.walkable(x, y)) return { x, y, clay: blueWater(world, node) ? 'clay_blue' : 'clay_red', node };
  }
  return null;
}

/** The cut on this tile, or null (two shoals may share a tile: the first of its N, W, E, S neighbours). */
export function cutUnder(g: Pick<Game, 'world' | 'delve'>, tx: number, ty: number): ClayCut | null {
  if (!KILN_OPEN || g.delve) return null;
  for (const [dx, dy] of SIDES) {
    const n = g.world.nodeOn(tx - dx, ty - dy);
    const c = n && clayCut(g.world, n);
    if (c && c.x === tx && c.y === ty) return c;
  }
  return null;
}

/** Ground a digger is left in peace on: within CALM_R tiles nothing that attacks of itself is over CALM_OVER levels above them. */
const CALM_R = 14;
const CALM_OVER = 3;
/** With no calm cut at all (the small world), steps more they walk for each tile a cut lies farther from a haunt. */
const CALM_WALK = 8;

/** Tiles from here to the nearest haunt too strong for a fighter of level `lvl` (what attacks of itself, and the bandit camps, that this world holds awake); CALM_R at most: calm ground. */
function roomFor(w: GameWorld, x: number, y: number, lvl: number): number {
  let room = CALM_R;
  const near = (s: { x: number; y: number; level: number }) => {
    if (s.level > lvl + CALM_OVER) room = Math.min(room, Math.hypot(s.x - x, s.y - y));
  };
  for (const s of w.spawnersIn(x - CALM_R, y - CALM_R, x + CALM_R + 1, y + CALM_R + 1)) if (s.def.aggro > 0) near(s);
  w.camps.forEach(near);
  return room;
}

/**
 * The marker's spots for this goal: the list as it is, with a red cut (kind `clay`) for a goal that asks for it: the nearest
 * on calm ground; with none, the one whose nearest haunt is worth the walk away from (CALM_WALK).
 */
export function withClay(g: Pick<Game, 'world' | 'p'>, spec: GoalTargetSpec, spots: readonly MarkerSpot[]): readonly MarkerSpot[] {
  if (!('spot' in spec) || spec.spot !== 'clay') return spots;
  // clay enough for a first ware in the bag, or a ware on the fire or on the shelf: the marker leaves the bank for the kiln
  if (countMat(g.p.inv, 'clay_red') >= FIRST_CLAY || g.p.kiln?.w || g.p.kiln?.b?.length) return spots;
  const lvl = levelForXp(g.p.xp.combat);
  let best: ClayCut | null = null;
  let bd = Infinity;
  let calm = false;
  for (const n of g.world.nodes) {
    if (n.def.id !== 'fish_minnow') continue;
    const d = Math.hypot(n.x + 0.5 - g.p.x, n.y + 0.5 - g.p.y);
    if (calm && d >= bd) continue;
    const c = clayCut(g.world, n);
    if (c?.clay !== 'clay_red') continue;
    const room = roomFor(g.world, c.x, c.y, lvl);
    const quiet = room >= CALM_R;
    const way = d + (CALM_R - room) * CALM_WALK;
    if (quiet > calm || (quiet === calm && way < bd)) (best = c), (bd = way), (calm = quiet);
  }
  return best ? [...spots, { kind: 'clay', x: best.x + 0.5, y: best.y + 0.5, label: 'Red Clay' }] : spots;
}

/**
 * What this player has dug of the node's cut since it was last full, and when they dug their last lump; undefined: it is
 * full. The stock is theirs alone: kept with their own world by the node's tile (`GameState.clay`), so it outlives the
 * chunk's sleep, a restart and a reload.
 */
export function clayDug(g: Game, node: GatherNode): readonly [n: number, at: number] | undefined {
  const d = mine(g).clay?.[node.y * g.world.mapW + node.x];
  return d && g.now - d[1] < CUT_REFILL ? d : undefined;
}

/**
 * Lumps this player may still dig at the node's cut: CUT_HOLDS, less what they dug; full again CUT_REFILL seconds of
 * game time after their last lump.
 */
export function clayLeft(g: Game, node: GatherNode): number {
  return CUT_HOLDS - (clayDug(g, node)?.[0] ?? 0);
}

/** Seconds a lump takes this player: CLAYS time, with `(level - clay's level) * 0.012`, at most 0.45, off, over `1 + stats.gatherSpeed / 100`. */
export function digTime(g: Game, clay: ClayId): number {
  const c = CLAYS[clay];
  return (c.time * (1 - Math.min(0.45, (g.level('kilncraft') - c.level) * 0.012))) / (1 + g.stats.gatherSpeed / 100);
}

/**
 * One lump dug at the node's cut (the action's timer has run; ticket 2.1 calls it): 'ok', or a refusal with nothing
 * changed, in this order: 'gone' (no cut), 'locked' (Kilncraft under the clay's level), 'empty', 'bags'.
 * Done: 1 lump in the bags (`addMat`), one fewer in the cut, `g.addXp('kilncraft', ..)`, `stats.gathered`,
 * `g.act('gather', clay, 1)`, a float `+1 Red Clay`, `g.emit('sfx', 'gather', 'mining')`, `g.emit('inv')`, `g.checkGoals()`.
 */
export function digClay(g: Game, node: GatherNode): string {
  const cut = clayCut(g.world, node);
  if (!cut) return 'gone';
  const clay = CLAYS[cut.clay];
  if (g.level('kilncraft') < clay.level) return 'locked';
  const dug = clayDug(g, node)?.[0] ?? 0;
  if (dug >= CUT_HOLDS) return 'empty';
  if (!canAddMat(g.p.inv, cut.clay, 1)) return 'bags';
  addMat(g.p.inv, cut.clay, 1);
  const own = (mine(g).clay ??= {});
  // (the cuts that have filled since are forgotten: what is kept is what one can dig in CUT_REFILL seconds)
  for (const k in own) if (g.now - own[k][1] >= CUT_REFILL) delete own[k];
  own[node.y * g.world.mapW + node.x] = [dug + 1, g.now];
  noteHarvest(g, cut.clay);
  g.addXp('kilncraft', clay.xp);
  g.p.stats.gathered++;
  g.act('gather', cut.clay, 1);
  g.float(cut.x + 0.5, cut.y - 0.2, `+1 ${MAT[cut.clay].name}`, MAT[cut.clay].color);
  g.emit('sfx', 'gather', 'mining');
  g.emit('inv');
  g.checkGoals();
  return 'ok';
}

// ------------------------------------------------------------------------------------------------ the kiln
const wareOf = (id: unknown): Ware | undefined => WARES.find((w) => w.id === id);

/**
 * Where a fire lit now would start (§3.2): `heat` in WHOLE DEGREES, 6 to 60 (`KilnSave.h` is `heat * 3`), and the lines
 * to say before the first log, in the table's order, only those that are true. Season: `seasonAt(g.now).def.id`
 * ('greyrun' / 'stillwhite'); night: `campNight(g.wallClock())`; wind: `kilnWind(g.now)`; the last fire: `p.kiln.e`.
 */
export function startHeat(g: Game): { heat: number; why: string[] } {
  let heat = 22;
  const why: string[] = [];
  const season = seasonAt(g.now).def.id;
  if (season === 'greyrun') (heat -= 5), why.push('Rain on the brick.');
  else if (season === 'stillwhite') (heat -= 8), why.push('Snow on the brick: it will start cold.');
  if (campNight(g.wallClock())) (heat -= 4), why.push('A cold night for it.');
  const wind = kilnWind(g.now);
  heat += wind;
  if (wind >= 2) why.push('The wind pulls at the chimney.');
  else if (wind <= -2) why.push('Dead air: it draws badly.');
  const last = g.p.kiln?.e;
  if (last) {
    // (E - 22) * 3 with E in degrees is the saved thirds less 66
    const warm = Math.floor(((last[1] - 66) * Math.max(0, 480 - (Math.floor(g.now) - last[0]))) / 2400);
    if (warm > 0) (heat += warm), why.push('Still warm from your last fire.');
  }
  return { heat: Math.max(6, Math.min(60, heat)), why };
}

/*
 * The five ops. Each answers 'ok', or a refusal code with nothing changed (its words: ops.ts REFUSAL). Where the player
 * stands is checked by the op itself (`at`), not here. All of them end with `g.emit('inv')` when they changed something.
 * `p.kiln` is made on the first use. "The fire" is the tended ware (`k.w`); "the shelf" the banked batches (`k.b`).
 */

const kilnOf = (g: Game): KilnSave => (g.p.kiln ??= { w: '', at: 0, h: 0 });

/** The tended fire as it is now, or null when no ware stands in it. */
function tended(g: Game): { ware: Ware; fire: Fire } | null {
  const k = g.p.kiln;
  const ware = k && wareOf(k.w);
  return ware ? { ware, fire: fireAt(k, ware, g.level('kilncraft'), g.now) } : null;
}

/** Takes the ware off the fire. */
function empty(k: KilnSave) {
  k.w = '';
  k.at = 0;
  k.h = 0;
  delete k.q;
  delete k.o;
  delete k.f;
}

const hasClay = (g: Game, ware: Ware) => ware.clay.every((c) => countMat(g.p.inv, c.id) >= c.qty);
function takeClay(g: Game, ware: Ware) {
  for (const c of ware.clay) removeMat(g.p.inv, c.id, c.qty);
}

/** A batch's clay and resin back into the bags: all of it, or (false) none. */
function giveClay(g: Game, ware: Ware): boolean {
  // (tried on a copy first: two goods may want the same empty slot)
  const trial = g.p.inv.map((e) => (e?.kind === 'mat' ? { ...e } : e));
  if (ware.clay.some((c) => addMat(trial, c.id, c.qty) > 0)) return false;
  for (const c of ware.clay) addMat(g.p.inv, c.id, c.qty);
  return true;
}

/** The logs in the bags, in pine logs (data/kiln.ts `inPine`). */
export const logsCarried = (g: Pick<Game, 'p'>): number => inPine((id) => countMat(g.p.inv, id));

/** Pine logs a fire lit now would take to its ring (kilnfire.ts `logsToRing`); `heat`: where it would start, in degrees. */
export const logsNeeded = (g: Game, ware: Ware, heat = startHeat(g).heat): number => logsToRing({ w: ware.id, at: 0, h: heat * 3 }, ware, g.level('kilncraft'), 0);

/** The tended fire will go out before it rings, for want of logs in the bags. False with no fire, and once it has rung. */
export function logsShort(g: Game): boolean {
  const k = g.p.kiln;
  const ware = k && wareOf(k.w);
  return !!ware && logsCarried(g) < logsToRing(k, ware, g.level('kilncraft'), g.now);
}

/**
 * Must the first firing (goal `fire`) go for logs before anything else? For the FIRST_LOGS it is asked to bring; with the
 * clay in the bags already, for what the fire takes; with the ware on the fire, when they will not last to the ring.
 */
export function fireWantsLogs(g: Game): boolean {
  const k = g.p.kiln;
  if (k?.w) return logsShort(g);
  if (k?.b?.length) return false;
  const logs = logsCarried(g);
  return logs < FIRST_LOGS && (countMat(g.p.inv, 'clay_red') < FIRST_CLAY || logs < logsNeeded(g, WARE.ware_flask));
}

/**
 * Sets a batch and lights the fire. 'bad' (no such ware), 'locked' (level), 'lit' (a ware is on the fire,
 * rung or not, or a banked batch is still firing: the kiln does one or the other), 'missing' (clay or resin; from the
 * bags only), 'logs' (fewer in the bags than the fire will take, `logsNeeded`; none is taken yet). Then: the inputs are taken; w, at = floor(now), h = startHeat * 3; q, o and f gone. `g.emit('sfx', 'kilnset')`
 * (banked: 'kilnset', 'bank'; cleared: 'kilnclear').
 */
export function kilnSet(g: Game, ware: string): string {
  const w = wareOf(ware);
  if (!w) return 'bad';
  if (g.level('kilncraft') < w.level) return 'locked';
  const now = Math.floor(g.now);
  if (g.p.kiln?.w || g.p.kiln?.b?.some(([, done]) => done > now)) return 'lit';
  if (!hasClay(g, w)) return 'missing';
  const { heat } = startHeat(g);
  if (logsCarried(g) < logsNeeded(g, w, heat)) return 'logs';
  takeClay(g, w);
  const k = kilnOf(g);
  empty(k);
  k.w = w.id;
  k.at = now;
  k.h = heat * 3;
  g.emit('sfx', 'kilnset');
  g.emit('inv');
  return 'ok';
}

/**
 * Banks a batch: 'bad', 'locked', 'lit' (a ware is on the fire), 'shelf' (`bankSlots` batches stand banked, done or
 * not), 'missing' (clay, resin or `ware.bank` pine logs). Then all of it is taken, and `[ware, done]` goes last on the
 * shelf, done BANK_SECS after the later of now and the done of the one before it.
 */
export function kilnBank(g: Game, ware: string): string {
  const w = wareOf(ware);
  if (!w) return 'bad';
  const level = g.level('kilncraft');
  if (level < w.level) return 'locked';
  if (g.p.kiln?.w) return 'lit';
  const shelf = g.p.kiln?.b ?? [];
  if (shelf.length >= bankSlots(level)) return 'shelf';
  if (!hasClay(g, w) || countMat(g.p.inv, BANK_LOG) < w.bank) return 'missing';
  takeClay(g, w);
  removeMat(g.p.inv, BANK_LOG, w.bank);
  const before = shelf.length ? shelf[shelf.length - 1][1] : 0;
  (kilnOf(g).b ??= []).push([w.id, Math.max(Math.floor(g.now), before) + BANK_SECS]);
  g.emit('sfx', 'kilnset', 'bank');
  g.emit('inv');
  return 'ok';
}

/**
 * Throws one log of `fuel` (a FUELS id) from the bags: 'bad', 'cold' (no ware on the fire), 'rung' (it has rung),
 * 'burning' (the last log still burns), 'missing'. Then the fire as `fireAt` has it now becomes the state (h, q, o) at
 * floor(now), with f = the log. `g.emit('sfx', 'kilnlog')`.
 */
export function kilnFeed(g: Game, fuel: string): string {
  const i = FUELS.findIndex((f) => f.id === fuel);
  if (i < 0) return 'bad';
  const t = tended(g);
  if (!t) return 'cold';
  if (t.fire.done) return 'rung';
  if (t.fire.burning) return 'burning';
  if (!removeMat(g.p.inv, fuel, 1)) return 'missing';
  const k = kilnOf(g);
  k.at = Math.floor(g.now);
  k.h = t.fire.heat;
  k.q = t.fire.held;
  k.o = t.fire.off;
  k.f = (i + 1) as 1 | 2 | 3;
  g.emit('sfx', 'kilnlog');
  g.emit('inv');
  return 'ok';
}

/**
 * Draws the ware that has rung, else the first batch of the shelf that is done. 'cold' (nothing on the fire and nothing
 * on the shelf), 'raw' (nothing done yet), 'bags' (no room for the whole of it: nothing is lost).
 * Fire: KILN_TRUE pieces when true-fired (and `t[ware]` + 1), else KILN_BATCH; xp for each piece; `e` = [floor(now), the
 * fire's heat now]; w '' and at, h 0, q, o, f gone. Shelf: KILN_TRUE when `t[ware]` >= TRUE_HANDS, else KILN_BATCH; xp for
 * KILN_BATCH pieces. Both: `n` + 1, `stats.crafted` + 1, `g.addXp('kilncraft', ..)`, `g.act('craft', ware, pieces)`,
 * `g.emit('sfx', 'kilnring')`, `g.checkGoals()`; a toast: "True-fired. Ten Clay Flasks." / "Eight Clay Flasks."
 */
export function kilnDraw(g: Game): string {
  const k = g.p.kiln;
  const t = tended(g);
  const rung = t?.fire.done ? t : null;
  const now = Math.floor(g.now);
  const i = rung ? -1 : (k?.b?.findIndex(([, done]) => done <= now) ?? -1);
  const ware = rung ? rung.ware : wareOf(k?.b?.[i]?.[0]);
  if (!k || !ware) return t || k?.b?.length ? 'raw' : 'cold';
  const trueFired = !!rung?.fire.trueFired;
  const pieces = (rung ? trueFired : (k.t?.[ware.id] ?? 0) >= TRUE_HANDS) ? KILN_TRUE : KILN_BATCH;
  if (!canAddMat(g.p.inv, ware.id, pieces)) return 'bags';
  addMat(g.p.inv, ware.id, pieces);
  if (rung) {
    if (trueFired) (k.t ??= {})[ware.id] = (k.t[ware.id] ?? 0) + 1;
    k.e = [now, rung.fire.heat];
    empty(k);
  } else k.b!.splice(i, 1);
  k.n = (k.n ?? 0) + 1;
  g.p.stats.crafted++;
  g.toast(`${trueFired ? 'True-fired. ' : ''}${pieces === KILN_TRUE ? 'Ten' : 'Eight'} ${MAT[ware.id].name}s.`);
  g.addXp('kilncraft', ware.xp * (rung ? pieces : KILN_BATCH));
  g.act('craft', ware.id, pieces, pieces === KILN_TRUE ? 'true' : undefined);
  // (who stands by may have a word on it, a moment later: chatter.ts; nothing of the sim moves)
  const near = g.remoteOp ? undefined : g.sim.chatter.onlooker(g.p.x, g.p.y);
  if (near) g.sim.chatter.saw(trueFired ? 'kiln.true' : 'kiln.batch', near, undefined, { p: g.p.name, n: pieces === KILN_TRUE ? 'ten' : 'eight', ...wareSaid(ware.id) }, 4, 120);
  g.emit('sfx', 'kilnring');
  g.emit('inv');
  g.checkGoals();
  return 'ok';
}

/**
 * Gives a batch's clay and resin back (never the logs): the ware on the fire that has not rung, else the last batch of
 * the shelf that is not done. 'cold' (neither), 'bags' (no room for all of it).
 */
export function kilnClear(g: Game): string {
  const k = g.p.kiln;
  if (!k) return 'cold';
  const t = tended(g);
  if (t && !t.fire.done) {
    if (!giveClay(g, t.ware)) return 'bags';
    empty(k);
  } else {
    const now = Math.floor(g.now);
    const shelf = k.b ?? [];
    let i = shelf.length - 1;
    while (i >= 0 && shelf[i][1] <= now) i--;
    const ware = i >= 0 ? wareOf(shelf[i][0]) : undefined;
    if (!ware) return 'cold';
    if (!giveClay(g, ware)) return 'bags';
    shelf.splice(i, 1);
  }
  g.emit('sfx', 'kilnclear');
  g.emit('inv');
  return 'ok';
}

/**
 * Repairs a loaded record of the clay dug (save.ts; `now` is the save's `time`): only whole counts and sound moments stay,
 * a moment in the future is now, cuts that are full again are left out; nothing left: gone.
 */
export function clayMend(s: Pick<GameState, 'clay'>, now: number): void {
  const out: NonNullable<GameState['clay']> = {};
  for (const [k, d] of Object.entries(isObj(s.clay) ? s.clay : {}) as [string, unknown][]) {
    if (!/^\d+$/.test(k) || !Array.isArray(d) || !isNum(d[0]) || !isNum(d[1]) || d[0] < 1 || !(now - d[1] < CUT_REFILL)) continue;
    out[k] = [Math.min(CUT_HOLDS, Math.floor(d[0])), Math.min(now, d[1])];
  }
  if (Object.keys(out).length) s.clay = out;
  else delete s.clay;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Whole and not negative. */
const whole = (v: number) => Math.max(0, Math.floor(v));

/** A batch's clay and resin back to a loaded player: the bags, then the Vault, else lost. */
function refund(p: PlayerState, ware: Ware) {
  for (const c of ware.clay) {
    const left = addMat(p.inv, c.id, c.qty);
    if (left > 0) addMat(p.stash, c.id, left, false);
  }
}

/**
 * Repairs a loaded `p.kiln` (save.ts calls it when there is one; `now` is the save's `time`), as §3.6 says: not an object:
 * gone. An unknown ware, or a broken number of the fire or of a batch: that one is taken off, its clay and resin given
 * back (an unknown ware has none to give; no room: to the Vault, else lost). A moment in the future: now for `at` and `e`,
 * now + BANK_SECS at most for the first of the shelf (BANK_SECS more for each after it). More banked than any level holds
 * (8): cut to that, given back; fewer than that loads whole, whatever the level (kilnBank minds the level). h to 0-300, q to 0-hold, o and n and t whole and not negative, unknown wares out of `t`.
 */
export function kilnMend(p: PlayerState, now: number): void {
  const k: unknown = p.kiln;
  if (!isObj(k)) {
    delete p.kiln;
    return;
  }
  const s = k as unknown as KilnSave;
  const t = isNum(now) ? Math.floor(now) : 0;

  const ware = wareOf(s.w);
  const optional = (v: unknown) => v === undefined || isNum(v);
  if (ware && isNum(s.at) && isNum(s.h) && optional(s.q) && optional(s.o) && (s.f === undefined || s.f === 1 || s.f === 2 || s.f === 3)) {
    s.at = Math.min(t, Math.floor(s.at));
    s.h = Math.min(300, whole(s.h));
    if (s.q !== undefined) s.q = Math.min(ware.hold, whole(s.q));
    if (s.o !== undefined) s.o = whole(s.o);
  } else {
    if (ware) refund(p, ware);
    empty(s);
  }

  if (s.b !== undefined) {
    const shelf: [string, number][] = [];
    for (const e of Array.isArray(s.b) ? (s.b as unknown[]) : []) {
      if (!Array.isArray(e)) continue;
      const w = wareOf(e[0]);
      if (!w) continue;
      const done: unknown = e[1];
      if (!isNum(done) || shelf.length >= bankSlots(Infinity)) refund(p, w);
      else shelf.push([w.id, Math.min(Math.floor(done), t + BANK_SECS * (shelf.length + 1))]);
    }
    s.b = shelf;
  }

  if (s.e !== undefined) {
    const e: unknown = s.e;
    if (Array.isArray(e) && isNum(e[0]) && isNum(e[1])) s.e = [Math.min(t, Math.floor(e[0])), Math.min(300, whole(e[1]))];
    else delete s.e;
  }

  if (s.t !== undefined) {
    if (!isObj(s.t)) delete s.t;
    else
      for (const id of Object.keys(s.t)) {
        const n: unknown = s.t[id];
        if (wareOf(id) && isNum(n)) s.t[id] = whole(n);
        else delete s.t[id];
      }
  }

  if (s.n !== undefined) {
    if (isNum(s.n)) s.n = whole(s.n);
    else delete s.n;
  }
}
