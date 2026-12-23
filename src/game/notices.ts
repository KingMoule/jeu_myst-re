// Quests phase 2, Q8 (docs/design/quests.md §3c, §4): the rotating notices the runner (quests.ts) offers beside the
// authored quests: the week's riddle (`rq_week`), the season rites (`rt_<season>`) and the late game's weekly Long Round
// (`rq_round`: longround.ts makes it, this file posts it with the riddle's cycle).
//
// - The schedule is a pure function of world time and the seed: nothing is saved until a notice is claimed (the
//   player's `QuestSave.rc[id]` = the cycle claimed: the week, or the season's index).
// - The week's riddle is built from the authored templates (data/questrites.ts) by a hash of the seed and the week:
//   place x day part x item, each with its fair phrasing, using only places this realm has. A run keeps the riddle of
//   the week it was taken in, so a late solve still pays (only the first-solver mention is lost).
// - Adventurers solve it too, only from real sim activity: one in the riddle's band who carries the item (gathered or
//   looted, never handed out) walks to the place at the asked hour (their sense of the hour is world time, so the sim
//   stays deterministic) and leaves it there. The first solver is saved (GameState.questRealm), told in the Chronicle,
//   and written as a deed: a camp tale about it then gives the player's running riddle its first nudge at once.
// - Offline (Sim.catchUp): one coarse look. An adventurer in band with the item solves an unsolved riddle when the
//   absence was long enough for a walk at the right hour.
import type { Game } from './game';
import type { AgentState, GameState } from './state';
import type { QuestDef } from '../data/quests';
import { NUDGE_AT } from '../data/quests';
import { RIDDLE_FRAMES, RIDDLE_PARTS, RIDDLE_SITES, RIDDLE_SOLVE_LINES, RITE, RITES, riddleClue, riddleNudges, type RiddleSite } from '../data/questrites';
import { PLACE } from '../data/places';
import { MAT } from '../data/items';
import { dist } from '../core/util';
import { dayPhase, timeOfDay, type DayPart } from '../render/daylight';
import { seasonDef, seasonIndex } from './seasons';
import { ROUND_ID, longRound, roundPosted } from './longround';
import { startTrip } from './travel';

export const WEEK_ID = 'rq_week';
/** A realm week, in world seconds. */
export const WEEK_LEN = 7 * 86400;
export const weekIndex = (t: number) => Math.floor(Math.max(0, t) / WEEK_LEN);
/** The task ref of an adventurer walking to the week's riddle. */
export const RIDDLE_REF = 'riddle';
/** World seconds between two looks for a riddle seeker. */
const SEEK_EVERY = 30;
/** A walk to the riddle is given up after this long. */
const SEEK_FOR = 1500;
/** First solvers kept (weeks). */
const FIRST_CAP = 12;
const PARTS: DayPart[] = ['Dawn', 'Day', 'Dusk', 'Night'];

/** Is this id a rotating notice (not in QUESTS)? */
export const isNotice = (id: string): boolean => id === WEEK_ID || id === ROUND_ID || Object.prototype.hasOwnProperty.call(RITE, id);

/**
 * Where a place stands in this realm (null: it has none), the same for everyone at any time: the realm above while the
 * player is down the Hollow Stair, and in a chunked realm the places of sleeping chunks too (`world.places` holds only
 * the awake ones there). `exact`: its own tile, not just its neighbourhood.
 */
export function realmPlace(g: Game, id: string, exact = false): { x: number; y: number } | null {
  const w = g.delve ? g.delve.over.world : g.world;
  return w.placeSpot ? w.placeSpot(id, exact) : ((w.places ?? []).find((p) => p.id === id) ?? null);
}

/** A small string hash (FNV-1a): the template's dice, no rng drawn. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// ---------------------------------------------------------------- the week's riddle

/** A built week's riddle: the quest and its answer (for the sim). */
export interface WeekRiddle {
  def: QuestDef;
  week: number;
  site: RiddleSite;
  item: string;
  part: DayPart;
  x: number;
  y: number;
}

const CACHE = new WeakMap<Game, Map<number, WeekRiddle | null>>();

/** The week's riddle of week `week` in this realm (null: the realm has none of the templates' places). */
export function weekRiddle(g: Game, week: number): WeekRiddle | null {
  let m = CACHE.get(g);
  if (!m) CACHE.set(g, (m = new Map()));
  if (m.has(week)) return m.get(week)!;
  if (m.size > 8) m.clear();
  const sites = RIDDLE_SITES.filter((s) => (s.since ?? 0) <= week && PLACE[s.place] && realmPlace(g, s.place));
  let out: WeekRiddle | null = null;
  if (sites.length) {
    const h = hash(`${g.s.seed}|rq_week|${week}`);
    const site = sites[h % sites.length];
    const ii = (h >>> 5) % site.items.length;
    const it = site.items[ii];
    const part = PARTS[(h >>> 9) % PARTS.length];
    const frame = RIDDLE_FRAMES[(h >>> 13) % RIDDLE_FRAMES.length];
    const pick = (l: string[], k: number) => l[(h >>> k) % l.length];
    const at = realmPlace(g, site.place, true)!;
    const placeName = PLACE[site.place].name;
    const itemName = MAT[it.item]?.name ?? it.item;
    const vPlace = pick(site.via, 17);
    const vItem = pick(it.via, 19);
    const vPart = pick(RIDDLE_PARTS[part].via, 21);
    const clue = riddleClue(frame, vPlace, vPart, vItem);
    const [n1, n2] = riddleNudges(site, ii, part, { place: placeName, item: itemName });
    const def: QuestDef = {
      id: WEEK_ID,
      kind: 'riddle',
      title: "The Week's Riddle",
      giver: { board: true },
      found: 'Posted on the Contract Board, new each week',
      zones: [(g.delve ? g.delve.over.world : g.world).zoneAt(at.x, at.y)],
      band: site.band,
      needs: { quests: ['q_bread_bristles'] },
      sites: [site.place],
      clue: clue[0].toUpperCase() + clue.slice(1),
      nudges: [n1, n2],
      facts: [
        { kind: 'place', v: placeName, via: vPlace },
        { kind: 'part', v: part, via: vPart },
        { kind: 'item', v: itemName, via: vItem },
      ],
      steps: [
        {
          text: 'Answer the week\'s riddle.',
          sys: 'place',
          goal: { act: 'use', id: site.place, n: 1 },
          when: { part: [part] },
          where: { site: site.place, r: 4 },
          guess: true,
          holding: [{ id: it.item, qty: 1 }],
          take: true,
          miss: {
            time: 'Nothing stirs. The riddle names an hour, and this is not it.',
            items: 'Nothing happens. The riddle asks you to bring something.',
            place: 'Nothing happens here. Read the riddle again: it names a place.',
          },
          mark: 'zone',
        },
      ],
      reward: { gold: 6 * site.band[1] },
      journal: `You brought ${itemName} to ${placeName} at ${part}, as the week's riddle asked. The board has a new one already.`,
    };
    out = { def, week, site, item: it.item, part, x: at.x, y: at.y };
  }
  m.set(week, out);
  return out;
}

// ---------------------------------------------------------------- the season rites

const RITE_DEFS: Record<string, QuestDef> = Object.fromEntries(
  RITES.map((r) => [
    r.id,
    {
      id: r.id,
      kind: 'rite',
      title: r.title,
      giver: { board: true },
      found: r.found,
      zones: [1],
      band: [1, 99],
      offerAt: 1,
      // posted once the book's first page is done (a new book opens on that page alone)
      needs: { quests: ['q_bread_bristles'] },
      sites: r.steps.map((s) => s.where?.site).filter((x): x is string => !!x),
      clue: r.clue,
      nudges: r.nudges,
      steps: r.steps,
      reward: { gold: r.reward.gold },
      journal: r.journal,
    } satisfies QuestDef,
  ]),
);

// ---------------------------------------------------------------- the runner's view of notices

/** The cycle a notice belongs to at world time `t` (the week, or the season's index). */
export const noticeCycle = (id: string, t: number): number => (id === WEEK_ID || id === ROUND_ID ? weekIndex(t) : seasonIndex(t));

/** The def of a notice: a run's own (the week or season it was taken in), else the one posted now. */
export function noticeDef(g: Game, id: string, taken?: number): QuestDef | undefined {
  if (id === WEEK_ID) return weekRiddle(g, weekIndex(taken ?? g.now))?.def;
  if (id === ROUND_ID) return longRound(g, weekIndex(taken ?? g.now))?.def;
  return RITE_DEFS[id];
}

/**
 * Can the riddle's place be reached: a chunked realm draws among all its places (a land that opens never changes a riddle
 * already posted), so some weeks name one in a land still closed. Those weeks have no riddle on the board.
 */
const riddleOpen = (g: Game, w: WeekRiddle): boolean => (g.delve ? g.delve.over.world : g.world).siteOpen?.(w.site.place) ?? true;

/** Is the notice posted now (its schedule: the week's riddle and the Long Round always, a rite in its own season)? */
export function noticePosted(g: Game, id: string): boolean {
  if (id === WEEK_ID) {
    const w = weekRiddle(g, weekIndex(g.now));
    return !!w && riddleOpen(g, w);
  }
  if (id === ROUND_ID) return roundPosted(g);
  const r = RITE[id];
  return !!r && seasonDef(seasonIndex(g.now)).id === r.season;
}

/** The notices posted now (the week's riddle, the season's rite, the Long Round). */
export function postedNotices(g: Game): QuestDef[] {
  const out: QuestDef[] = [];
  const w = weekRiddle(g, weekIndex(g.now));
  if (w && riddleOpen(g, w)) out.push(w.def);
  const season = seasonDef(seasonIndex(g.now)).id;
  for (const r of RITES) if (r.season === season) out.push(RITE_DEFS[r.id]);
  const round = roundPosted(g) ? longRound(g, weekIndex(g.now)) : null;
  if (round) out.push(round.def);
  return out;
}

// ---------------------------------------------------------------- the realm's first solvers (saved)

export interface QuestRealmSave {
  /** The first solver of each week's riddle: `w<week>` -> who and when. */
  first: Record<string, { by: string; t: number; agent?: 1 }>;
}

/** The realm's notice state (sanitized on read: an older save has none). */
export function questRealm(s: GameState): QuestRealmSave {
  const v = s.questRealm as unknown;
  if (!v || typeof v !== 'object' || Array.isArray(v) || typeof (v as any).first !== 'object' || !(v as any).first || Array.isArray((v as any).first)) s.questRealm = { first: {} };
  return s.questRealm!;
}

/**
 * Q8 follow-up, from `migrate`: a saved `questRealm` of the wrong shape is repaired, never thrown on. Not an object:
 * the empty book. Each first-solver entry must be `{ by: non-empty string, t: finite number }` (`agent` kept only as 1);
 * a malformed one is dropped. A missing field stays missing (`questRealm()` makes it on first use).
 */
export function sanitizeQuestRealm(raw: { questRealm?: unknown }) {
  const v = raw.questRealm as any;
  if (v === undefined) return;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return void (raw.questRealm = { first: {} });
  const first = v.first;
  const out: QuestRealmSave['first'] = {};
  if (first && typeof first === 'object' && !Array.isArray(first))
    for (const k of Object.keys(first)) {
      const e = first[k];
      if (!/^w\d+$/.test(k) || !e || typeof e !== 'object' || typeof e.by !== 'string' || !e.by || !Number.isFinite(e.t)) continue;
      out[k] = e.agent === 1 ? { by: e.by, t: e.t, agent: 1 } : { by: e.by, t: e.t };
    }
  raw.questRealm = { first: out };
}

/** Who first solved week `week`'s riddle (null: nobody yet). */
export function firstSolver(s: GameState, week: number): string | null {
  return (s.questRealm?.first?.[`w${week}`]?.by as string | undefined) ?? null;
}

/** Record a solve: the first one of a week goes in the realm's book (and so in the Chronicle). True if it was first. */
export function noteSolve(g: Game, week: number, by: string, agent: boolean): boolean {
  const qr = questRealm(g.s);
  const k = `w${week}`;
  if (qr.first[k]) return false;
  qr.first[k] = agent ? { by, t: g.now, agent: 1 } : { by, t: g.now };
  const keys = Object.keys(qr.first);
  if (keys.length > FIRST_CAP) {
    keys.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
    for (const x of keys.slice(0, keys.length - FIRST_CAP)) delete qr.first[x];
  }
  return true;
}

/** The Chronicle's riddle story for the period since `from` (null: no first solve in it). */
export function riddleStory(s: GameState, from: number): string | null {
  const first = s.questRealm?.first;
  if (!first) return null;
  let best: { by: string; t: number } | null = null;
  for (const k in first) if (first[k] && first[k].t >= from && (!best || first[k].t > best.t)) best = first[k];
  return best ? `Riddles — the week's riddle on the Contract Board was first solved by ${best.by}.` : null;
}

// ---------------------------------------------------------------- adventurers solve it

/** The hour as adventurers feel it: world time (deterministic; the player's dial is the wall clock). */
export const agentPart = (g: Game): DayPart => timeOfDay(dayPhase(g.now * 1000)).part;

interface SeekRt {
  next: number;
  seeker: string | null;
}
const SEEK = new WeakMap<Game, SeekRt>();

const DEED = "Solved the week's riddle on the Contract Board.";

/** Could this adventurer answer the riddle (in band, carrying the thing)? */
function canSolve(g: Game, a: AgentState, w: WeekRiddle): boolean {
  if (!((a.bag[w.item] ?? 0) >= 1)) return false;
  const cl = g.sim.combatLevel(a);
  return cl >= w.site.band[0] - 4 && cl <= w.site.band[1] + 8;
}

/** An adventurer leaves the thing at the place: the riddle is solved. */
function agentSolve(g: Game, a: AgentState, w: WeekRiddle, quiet: boolean) {
  a.bag[w.item] -= 1;
  if (a.bag[w.item] <= 0) delete a.bag[w.item];
  if (!noteSolve(g, w.week, a.name, true)) return;
  g.sim.recordDeed(a, DEED);
  if (!quiet && !g.sim.isQuiet && a.online) {
    a.lastChat = g.now;
    g.sim.queueLine(a.name, RIDDLE_SOLVE_LINES[hash(`${a.id}|${w.week}`) % RIDDLE_SOLVE_LINES.length], 1.5);
  }
  g.emit('questRealm', 'solve', WEEK_ID);
}

/**
 * Every second from Game.update (cheap: one look every SEEK_EVERY seconds, O(agents)): while this week's riddle is
 * unsolved and its hour has come, an adventurer in band carrying the thing sets off to answer it.
 */
export function noticesTick(g: Game) {
  let rt = SEEK.get(g);
  if (!rt) SEEK.set(g, (rt = { next: 0, seeker: null }));
  if (g.now < rt.next) return;
  rt.next = g.now + SEEK_EVERY;
  if (g.sim.isQuiet) return;
  const w = weekRiddle(g, weekIndex(g.now));
  if (!w || !riddleOpen(g, w) || firstSolver(g.s, w.week)) return;
  if (rt.seeker) {
    const a = g.sim.byId(rt.seeker);
    if (a && a.online && a.task.ref === RIDDLE_REF) return;
    rt.seeker = null;
  }
  if (agentPart(g) !== w.part) return;
  let pick: AgentState | null = null;
  let best = -1;
  for (const a of g.s.agents) {
    if (!a.online || a.hp <= 0 || a.task.kind === 'rift' || a.task.ref !== undefined || !canSolve(g, a, w)) continue;
    const k = hash(`${w.week}|${a.id}`);
    if (k > best) (best = k), (pick = a);
  }
  if (!pick) return;
  pick.task = { kind: 'idle', ref: RIDDLE_REF, until: g.now + SEEK_FOR, tx: w.x, ty: w.y };
  if (!walkNear(g, pick, w)) {
    pick.task = { kind: 'idle', until: 0 };
    return;
  }
  rt.seeker = pick.id;
  startTrip(g, pick, "Off to answer the week's riddle", w.x, w.y, g.now + SEEK_FOR);
}

/** Walk to the place's tile or one beside it (a place may stand on a tile nobody stands on). */
function walkNear(g: Game, a: AgentState, w: WeekRiddle): boolean {
  for (let r = 0; r <= 2; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && g.sim.walk(a, w.x + dx, w.y + dy)) return true;
  return false;
}

/** A riddle seeker's idle step (task.ref RIDDLE_REF, from Sim.updateAgent): walk there, then answer if the hour holds. */
export function riddleWalkAct(g: Game, a: AgentState) {
  const art = g.sim.rt.get(a.id);
  const w = weekRiddle(g, weekIndex(g.now));
  if (!art || !w || firstSolver(g.s, w.week) || !canSolve(g, a, w)) {
    a.task = { kind: 'idle', until: 0 };
    return;
  }
  if (art.path.length) return;
  if (dist(a.x, a.y, w.x + 0.5, w.y + 0.5) > 3) {
    if (art.think > 0) return;
    art.think = 3;
    if (!walkNear(g, a, w)) a.task = { kind: 'idle', until: 0 };
    return;
  }
  // there: the hour must hold (else they wait a little; the walk ends at task.until)
  if (agentPart(g) !== w.part) return;
  agentSolve(g, a, w, false);
  a.task = { kind: 'idle', until: g.now + 20 };
  art.think = 20;
}

/**
 * After an absence (Sim.catchUp, coarse and cheap): with this week's riddle unsolved and the absence long enough for
 * its hour to come round (a realm day), the adventurer in band carrying the thing who would have gone first solves it.
 */
export function noticesCatchUp(g: Game, seconds: number) {
  if (seconds < 3 * 3600) return;
  const w = weekRiddle(g, weekIndex(g.now));
  if (!w || !riddleOpen(g, w) || firstSolver(g.s, w.week)) return;
  let pick: AgentState | null = null;
  let best = -1;
  for (const a of g.s.agents) {
    if (a.hp <= 0 || !canSolve(g, a, w)) continue;
    const k = hash(`${w.week}|${a.id}`);
    if (k > best) (best = k), (pick = a);
  }
  if (pick) agentSolve(g, pick, w, true);
}

/**
 * A camp tale told of a riddle solve (camptales.ts): the player's running week's riddle gets its first nudge at once.
 * True if a nudge was given.
 */
export function taleNudge(g: Game): boolean {
  const run = g.p.quests?.a[WEEK_ID];
  if (!run || run.x || (run.p ?? 0) >= NUDGE_AT[0]) return false;
  const w = weekRiddle(g, weekIndex(run.t));
  if (!w || !firstSolver(g.s, w.week)) return false;
  run.p = NUDGE_AT[0];
  g.emit('quest', 'nudge', WEEK_ID);
  g.emit('quests');
  return true;
}
