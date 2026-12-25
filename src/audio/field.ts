/**
 * What is done about the player, read from the game a few times a second (sounds: fieldsound.ts). Nothing sounds that is
 * not there:
 *  - adventurers and other players who fight near by: each blow is heard as it is seen (their own attack timer);
 *  - the player's own tool, on the beat it swings to;
 *  - those at work on a trunk, a vein, a patch or the water: strokes on the beat the picture swings to;
 *  - the creatures that stand about and are in nobody's fight call now and then, each in its kind's voice, and each that
 *    falls is heard to; one that lies in wait gives nothing away;
 *  - what the first lands hold: the sack on its rope, the withies in the water, Hessa Loy's hatchet.
 * The nearest few are kept, so a crowd costs no more than a handful. Fills one reused `FieldEar`.
 */
import type { MonsterDef } from '../data/monsters';
import { burrowed } from '../game/behaviors';
import { delveLight } from '../game/dungeon';
import type { Game, Monster } from '../game/game';
import { waysideAt, type WaysideAt } from '../game/realm/waysiders';
import type { Runtime } from '../game/sim';
import type { AgentState } from '../game/state';
import { othersOf } from '../net/folkview';
import { weaponKind } from '../render/weapons';
import { spot, type Spot } from './placed';
import { unstirred } from '../game/wild/cairn';
import { heard } from './townear';

/** Full loudness within `near` tiles, nothing past `far`. */
export const FIELD_REACH = {
  blow: [1.5, 19],
  work: [1.5, 17],
  call: [2, 22],
  fall: [2, 20],
  chop: [2, 26],
  sack: [1.5, 17],
  weir: [1, 12],
} as const satisfies Record<string, readonly [number, number]>;

/** Below ground no creature is heard past the player's light: a call out of the dark would give away what is not seen yet. */
const LIT: readonly [number, number] = [2, delveLight()];
const LIGHTLESS: readonly [number, number] = [2, delveLight('lightless')];

/** The nearest kept: fighters, those at work, creatures. */
export const FIELD_KEEP = { fighters: 8, workers: 5, beasts: 10 };

export type Weapon = 'sword' | 'axe' | 'bow' | 'staff' | 'fist';
export type Work = 'logging' | 'mining' | 'stonewright' | 'herbalism' | 'fishing';
const WORKS: Record<string, Work> = { logging: 'logging', mining: 'mining', stonewright: 'stonewright', herbalism: 'herbalism', fishing: 'fishing' };

/** Somebody at something, as of the last scan. */
export interface Doer {
  a: AgentState | null;
  rt: Runtime | null;
  d2: number;
}
export interface Near<T> {
  n: number;
  at: T[];
}
/** A creature about. */
export interface Beast {
  m: Monster | null;
  d2: number;
}

export interface FieldEar {
  on: boolean;
  /** Above ground: people and places are heard, not only creatures. */
  open: boolean;
  fighters: Near<Doer>;
  workers: Near<Doer>;
  beasts: Near<Beast>;
  /** How far a creature's call and its fall carry here. */
  call: readonly [number, number];
  fall: readonly [number, number];
  /** All who fight in earshot, not only those kept. */
  crowd: number;
  /** Creatures free to call (kept ones in nobody's fight). */
  idle: number;
  /** Hessa Loy, while she is in earshot; the sack's post and the weir (tile), when near. */
  cutter: WaysideAt | null;
  sack: { x: number; y: number } | null;
  weir: Spot;
}
const doers = (n: number): Near<Doer> => ({ n: 0, at: Array.from({ length: n }, () => ({ a: null, rt: null, d2: 0 })) });

export function newFieldEar(): FieldEar {
  return {
    on: false, open: false, fighters: doers(FIELD_KEEP.fighters), workers: doers(FIELD_KEEP.workers),
    beasts: { n: 0, at: Array.from({ length: FIELD_KEEP.beasts }, () => ({ m: null, d2: 0 })) }, call: FIELD_REACH.call, fall: FIELD_REACH.fall, crowd: 0, idle: 0, cutter: null, sack: null, weir: spot(),
  };
}

// ------------------------------------------------------------------ pure rules
/** The more who fight, the softer each: twenty are fuller than three, never seven times as loud. */
export const crowdShare = (n: number): number => 1 / Math.sqrt(Math.max(1, Math.min(n, 16) / 2));
/** Least seconds between two blows of others: a crowd of twenty strikes fifteen times a second, and one hears five. */
export const blowGap = (n: number): number => (n <= 3 ? 0.06 : Math.min(0.2, 0.06 + 0.018 * (n - 3)));
/** Calls a second from `n` creatures left alone: one alone speaks every quarter of a minute or so, a herd no more than every five. */
export const callRate = (n: number, night: number): number => (n > 0 ? Math.min(0.2, 0.045 + 0.025 * n) * (1 - 0.4 * night) : 0);
/** The stroke an adventurer at `x` is on, by the renderer's clock (renderer.ts agentChips: the tool lands as it turns). */
export const strokeOf = (t: number, x: number): number => Math.floor((t * 8 + x * 3 - Math.PI / 2) / (Math.PI * 2));

/** The same for the player's own tool (renderer.ts `workSwing`), whose rod sways four times slower. */
export const ownStrokeOf = (t: number, rod = false): number => Math.floor((t * (rod ? 2.25 : 9) - Math.PI / 2) / (Math.PI * 2));
/** What the player's own hands are at, once they stand at it: null while walking there, or at anything else. */
export function ownWork(g: Game): Work | null {
  const a = g.action;
  if (!a || (a.type !== 'gather' && a.type !== 'dig') || g.path.length) return null;
  return a.type === 'dig' ? 'mining' : workOf(a.node.def.skill);
}

/** What the player makes at a bench, as it sounds; ore on the forge's fire is not struck. */
export type Bench = 'forge' | 'bellows' | 'hearth' | 'workbench' | 'alembic' | 'lodge' | 'tannery' | 'yard';
export function ownBench(g: Game): Bench | null {
  const a = g.action;
  if (a?.type !== 'craft' || g.path.length) return null;
  const { station, outMat } = a.recipe;
  if (station === 'kiln') return null;
  return station === 'forge' && outMat?.id.startsWith('bar_') ? 'bellows' : station;
}
/** Seconds until the piece in the player's hands is done (game.ts, the `craft` action). */
export function craftLeft(g: Game): number {
  const a = g.action;
  if (a?.type !== 'craft') return 0;
  const r = a.recipe;
  return r.time * Math.max(0.5, 1 - (g.level(r.skill) - r.level) * 0.01) - a.timer;
}

/** How much there is about to drown the player's own blows, 0 to 1: the rain most (its hiss covers a slap), a crowd that fights. */
export const dinOf = (crowd: number, rain: boolean): number => (rain ? 0.6 : 0) + 0.4 * Math.min(1, Math.max(0, crowd - 4) / 12);

/** The family of a weapon by its base: bare hands when there is none. */
export const familyOf = (base: string | undefined): Weapon => {
  const k = weaponKind(base);
  return k === 'sword' || k === 'axe' || k === 'bow' || k === 'staff' ? k : 'fist';
};
export const weaponOf = (a: AgentState): Weapon => familyOf(a.gear?.weapon?.base);
export const workOf = (skill: string): Work | null => WORKS[skill] ?? null;
/** What rings instead of thudding when struck. */
export const hardHide = (d: MonsterDef): boolean => d.shape === 'golem' || d.shape === 'shell' || d.shape === 'crab' || d.shape === 'snapper' || d.shape === 'urchin' || d.shape === 'colossus' || d.shape === 'treeling';
export const quiet = (m: Monster): boolean => !!m.dead || !!m.lurk || burrowed(m) || unstirred(m);

/** Make room at `d2` in a list kept nearest first: the slot to fill, or null when all kept are nearer. */
function slot<T extends { d2: number }>(l: Near<T>, d2: number): T | null {
  const cap = l.at.length;
  if (l.n === cap && d2 >= l.at[cap - 1].d2) return null;
  let i = Math.min(l.n, cap - 1);
  const e = l.at[i];
  for (; i > 0 && l.at[i - 1].d2 > d2; i--) l.at[i] = l.at[i - 1];
  l.at[i] = e;
  e.d2 = d2;
  if (l.n < cap) l.n++;
  return e;
}

// ------------------------------------------------------------------ the scan
const SPARE = {} as WaysideAt;

/** Fill `ear` from the game. Reads only. */
export function scanField(g: Game, ear: FieldEar): void {
  const { x, y } = g.p;
  ear.on = true;
  ear.open = !g.delve;
  ear.fighters.n = ear.workers.n = ear.beasts.n = ear.crowd = ear.idle = 0;
  const below = g.delve ? (g.delve.floor.biome?.mod.id === 'lightless' ? LIGHTLESS : LIT) : null;
  ear.call = below ?? FIELD_REACH.call;
  ear.fall = below ?? FIELD_REACH.fall;
  const callFar = ear.call[1] ** 2;
  for (const m of g.monsters) {
    const d2 = (m.x - x) ** 2 + (m.y - y) ** 2;
    if (d2 >= callFar || m.dead) continue;
    const e = slot(ear.beasts, d2);
    if (e) e.m = m;
  }
  for (let i = 0; i < ear.beasts.n; i++) if (free(ear.beasts.at[i].m!)) ear.idle++;
  ear.cutter = ear.sack = null;
  ear.weir.v = 0;
  if (!ear.open) return;
  for (const a of g.s.agents) look(g, ear, a, x, y);
  for (const a of othersOf(g)) look(g, ear, a, x, y);
  // ---- the first lands' own
  const near = (px: number, py: number, reach: readonly [number, number]) => (px - x) ** 2 + (py - y) ** 2 < reach[1] ** 2;
  for (const p of g.world.places ?? []) {
    if (p.id === 'fl_sack' && near(p.x + 0.5, p.y + 0.5, FIELD_REACH.sack)) ear.sack = p;
    else if (p.id === 'fl_weir' && near(p.x + 0.5, p.y + 0.5, FIELD_REACH.weir)) hear(p.x + 0.5 - x, p.y + 0.5 - y, FIELD_REACH.weir, ear.weir);
  }
  const c = g.world.placeSpot ? waysideAt(g, 'cutter', SPARE) : null;
  if (c && near(c.x, c.y, FIELD_REACH.chop)) ear.cutter = c;
}
/** A creature that nobody fights and that is after nobody. */
export const free = (m: Monster): boolean => !quiet(m) && !m.target;

function look(g: Game, ear: FieldEar, a: AgentState, x: number, y: number) {
  const dx = a.x - x;
  const dy = a.y - y;
  const far = FIELD_REACH.blow[1];
  if (!a.online || dx > far || dx < -far || dy > far || dy < -far) return;
  const rt = g.sim.rt.get(a.id);
  if (!rt) return;
  const d2 = dx * dx + dy * dy;
  if (d2 >= far * far) return;
  if (rt.target) {
    ear.crowd++;
    const e = slot(ear.fighters, d2);
    if (e) (e.a = a), (e.rt = rt);
  } else if (rt.node && !rt.path.length && d2 < FIELD_REACH.work[1] ** 2) {
    const e = slot(ear.workers, d2);
    if (e) (e.a = a), (e.rt = rt);
  }
}
/** As townear.ts `heard`, for what has no walls between. */
export const hear = (dx: number, dy: number, reach: readonly [number, number], out: Spot): Spot => heard(dx, dy, reach, 0, out);
