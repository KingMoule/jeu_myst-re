// Quests, the runner (docs/design/quests.md §2): offers, accepts, listens to the player's acts (Game.act), checks
// states once a second, and pays on claim. The data is data/quests.ts.
//
// - The Questbook opens with the guided goal `gear` (BOOK_GOAL): before it, nothing here is offered or shown.
// - Saved per player (PlayerState.quests, made on the first write: accept, pin, the welcome page; a save already past
//   `gear` gets it from the v1 -> v2 migration). At most MAX_ACTIVE quests run at once; only the current step of each
//   listens.
// - Abandon keeps the progress: the quest goes back to Available and resumes where it stopped.
// - A step whose goal already holds when it starts (a state check: goods, a level, a depth, a place found) completes at
//   once, so an old save is never asked to redo a one-time deed. Act counters only count from the step's start.
// - Coexistence with the guided goals (questHud): while a guided goal remains, the goal slot and the marker are the
//   goal's; a pinned quest is a second line with no marker. Once the guided path is done, the pin takes both.
// - The runner draws no rng and changes nothing for a player who never opens the book (simhash --core stays).
// - Roles (Q1b, RoleDef): a role step's adventurer is picked by a hash (no rng), posts a real Need reserved for the
//   player (needs.ts), and is replaced when they leave, die or stay away; the stand-in always takes the goods too.
import type { Game } from './game';
import { SOLO_REF, mine, refOf, type Actor } from './actor';
import type { AgentState, GameState, PlayerState } from './state';
import { openChest } from './questrewards';
import { KEEPSAKE } from '../data/homestead';
import { countMat, removeMat } from './inventory';
import { beastRank } from './beastlore';
import { HUB_NAMES, NEED_HUB, postRoleNeed, roleNeed, rolePay, withdrawRoleNeed } from './needs';
import { isMason } from './sim';
import { sendToStockade } from './outpost';
import { playerTitle, qtyName } from './contracts';
import { croftOwner } from './homestead';
import { OUTPOST_SHORT } from '../data/outpost';
import { placeFound } from './places';
import { GOAL_FEEDS, GOAL_TARGETS, currentGoal, pageGoals, type GoalTargetSpec } from './goalmarker';
import { fireWantsLogs } from './kiln';
import { seasonDef, seasonIndex } from './seasons';
import { isFullMoon } from './ruins';
import { dist } from '../core/util';
import { DAY_CYCLE_MS, dayPhase, timeOfDay, type DayPart } from '../render/daylight';
import { MAT } from '../data/items';
import { PLACE, PLACES } from '../data/places';
import { ZONES } from '../data/monsters';
import { FIRST_LANDS } from '../data/firstlands';
import { WILD_LANDS } from '../data/wildlands';
import type { GameWorld } from './worldlike';
import { isNotice, noteSolve, noticeCycle, noticeDef, noticePosted, postedNotices, realmPlace, weekIndex, WEEK_ID } from './notices';
import { SKILL_BY_ID, type SkillId } from '../data/skills';
import { taughtName } from '../data/recipes';
import { PERSON, type PersonId } from '../data/townsfolk';
import { residentsTown } from './townkit';
import { giveToTown } from './townnews';
import { thank } from './townthanks';
import { newTown } from './townwork';
import { beastAt } from '../data/beastlore';
import { MONSTER } from '../data/monsters';
import { WEB_THREADS } from '../data/questweb';
import { BOOK_GOAL, MAX_ACTIVE, NUDGE_AT, QUEST, QUESTS, REALM_CLOSED_QUESTS, REALM_QUEST, ROLE_AWAY, ROLE_LINES, STAND_INS, SYS_ICON, type ActKind, type Choice, type Cond, type QuestDef, type StepDef } from '../data/quests';

/** One quest the player has taken (or shelved): its step, the step's count, when it was taken. */
export interface QuestRun {
  /** Current step index (= steps.length: every step done, the reward waits to be claimed). */
  s: number;
  /** Count toward the current step's act goal. */
  c: number;
  /** World time it was first accepted. */
  t: number;
  /** The adventurer playing the current step's role (Q1b): an agent id, or STAND_IN while the stand-in holds it. */
  who?: string;
  /** Seconds of play with it running (riddles, rites and errands with nudges: when they show). */
  p?: number;
  /** Shelved (abandoned): back in Available, its progress kept. */
  x?: 1;
}

export interface QuestSave {
  v: 1;
  /** Taken quests (running, shelved or waiting to be claimed). */
  a: Record<string, QuestRun>;
  /** Claimed quests, in order. */
  d: string[];
  /** Journal: the places whose lore the player has read (the Journal tab; done quests' epilogues come from `d`). */
  j: string[];
  /** The pinned quest. */
  pin?: string;
  /** The title worn, and every title earned. */
  title?: string;
  titles: string[];
  /** Offers the book has shown (the "!" badge is for offers not in here). */
  seen: string[];
  /** Rotating notices claimed per pool (phase 2): pool -> cycle. */
  rc: Record<string, number>;
  /** Reward chests' unique pity (Q5). */
  pity: number;
  /** The welcome page has been read. */
  w?: 1;
  /** Answers kept (Choice.keep), by quest, sorted: a later quest may ask for one, and some may still be changed. */
  ch?: Record<string, string>;
}

export type QuestStatus = 'locked' | 'available' | 'active' | 'ready' | 'done';

/** Bounds on a saved book: junk can't grow without limit (far above what the game writes). */
export const QUEST_CAPS = { a: 64, d: 256, seen: 256, j: 128, titles: 64, rc: 32, steps: 64 };
/** A well-formed quest id (known to this build or not: a newer build's quests survive an older client's save). */
const QUEST_ID = /^[a-z][a-z0-9_]{0,47}$/;
const ids = (v: unknown, cap: number, ok: (x: string) => boolean = () => true): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length < 60 && ok(x)))].slice(0, cap) : [];
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const qid = (x: string) => QUEST_ID.test(x);

/**
 * Canonical key order: a book (and a run) is made with every field in a fixed place, optional ones as `undefined`
 * (JSON leaves those out), and fields are cleared with `= undefined`, never `delete`: so a field set later in play
 * keeps its place, and save -> load -> save writes the same bytes. `a` is kept sorted by quest id (`sortRuns`).
 */
export const newQuestSave = (): QuestSave => ({
  v: 1,
  a: {},
  d: [],
  j: [],
  pin: undefined,
  title: undefined,
  titles: [],
  seen: [],
  rc: {},
  pity: 0,
  w: undefined,
  ch: undefined,
});
/** A run in canonical key order. */
const newRun = (s: number, c: number, t: number): QuestRun => ({ s, c, t, who: undefined, p: undefined, x: undefined });
/** An offer's name in `seen`: a notice carries its cycle (`rq_week_12`), so the next week's riddle is a fresh offer. */
const seenKey = (g: Game, id: string): string => (isNotice(id) ? `${id}_${noticeCycle(id, g.now)}` : id);
/** Has the book shown this offer (a notice: the one posted now)? */
export const offerSeen = (g: Game, id: string): boolean => !!g.p.quests?.seen.includes(seenKey(g, id));
/**
 * An offer seen in the book: `seen` is a set, kept sorted (one order keeps the saved bytes stable). A notice keeps one
 * entry: its earlier cycles (and the bare id older saves wrote) go.
 */
function addSeen(g: Game, q: QuestSave, id: string) {
  const key = seenKey(g, id);
  if (q.seen.includes(key)) return;
  if (key !== id) q.seen = q.seen.filter((x) => x !== id && !(x.startsWith(`${id}_`) && /^\d+$/.test(x.slice(id.length + 1))));
  if (q.seen.length >= QUEST_CAPS.seen) return;
  let i = q.seen.length;
  while (i > 0 && q.seen[i - 1] > key) i--;
  q.seen.splice(i, 0, key);
}
/** The runs by quest id, sorted (their order means nothing; one order keeps the saved bytes stable). */
function sortRuns(q: QuestSave) {
  const ids = Object.keys(q.a);
  for (let i = 1; i < ids.length; i++) if (ids[i - 1] > ids[i]) {
    const out: Record<string, QuestRun> = {};
    for (const id of ids.sort()) out[id] = q.a[id];
    q.a = out;
    return;
  }
}

/**
 * Repairs (or makes) the player's quest save: broken entries are dropped, never a crash. Quest ids this build does not
 * know are kept as they are (a newer build's quests, loaded and saved again by a stale client): the views hide them
 * and the runner ignores them.
 */
export function sanitizeQuests(p: PlayerState): QuestSave {
  const v = p.quests as unknown;
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Partial<QuestSave>;
  const q = newQuestSave();
  q.d = ids(o.d, QUEST_CAPS.d, qid);
  q.j = ids(o.j, QUEST_CAPS.j);
  q.titles = ids(o.titles, QUEST_CAPS.titles);
  q.seen = ids(o.seen, QUEST_CAPS.seen, qid).sort();
  if (typeof o.title === 'string' && q.titles.includes(o.title)) q.title = o.title;
  q.pity = num(o.pity);
  if (o.w === 1) q.w = 1;
  if (o.ch && typeof o.ch === 'object' && !Array.isArray(o.ch)) {
    const kept = Object.entries(o.ch).filter((x): x is [string, string] => qid(x[0]) && typeof x[1] === 'string' && qid(x[1])).slice(0, QUEST_CAPS.rc);
    if (kept.length) q.ch = Object.fromEntries(kept.sort((x, y) => (x[0] < y[0] ? -1 : 1)));
  }
  if (o.rc && typeof o.rc === 'object' && !Array.isArray(o.rc))
    for (const k of Object.keys(o.rc).slice(0, QUEST_CAPS.rc).sort()) if (k.length < 60 && Number.isFinite((o.rc as any)[k])) q.rc[k] = (o.rc as any)[k];
  let running = 0;
  let kept = 0;
  if (o.a && typeof o.a === 'object' && !Array.isArray(o.a))
    for (const id of Object.keys(o.a)) {
      const r = (o.a as any)[id];
      if (kept >= QUEST_CAPS.a || !qid(id) || q.d.includes(id) || !r || typeof r !== 'object') continue;
      const def = QUEST[id];
      const s = Math.floor(num(r.s));
      if (!def && s > QUEST_CAPS.steps) continue;
      const run = newRun(def ? Math.min(s, def.steps.length) : s, Math.floor(num(r.c)), num(r.t));
      if (typeof r.who === 'string' && r.who.length < 60) run.who = r.who;
      if (num(r.p) > 0) run.p = num(r.p);
      // a damaged save with too many running: the extra ones are shelved, never lost (an unknown quest keeps its flag)
      if (r.x === 1 || (def && running >= MAX_ACTIVE)) run.x = 1;
      else if (def) running++;
      q.a[id] = run;
      kept++;
    }
  if (typeof o.pin === 'string' && q.a[o.pin] && !q.a[o.pin].x) q.pin = o.pin;
  sortRuns(q);
  p.quests = q;
  return q;
}

/**
 * A quest's def: an authored one (QUESTS; in the realm's words on a chunked realm), or a rotating notice's (notices.ts): a running notice keeps the riddle of
 * the week it was taken in (a late solve still pays), else the one posted now.
 */
export function defOf(g: Game, id: string): QuestDef | undefined {
  if (!isNotice(id)) return (g.chunked ? REALM_QUEST : QUEST)[id];
  const run = g.p.quests?.a[id];
  return noticeDef(g, id, run && !run.x ? run.t : undefined);
}

/** The player's quest save, made on the first write. */
const save = (g: Game): QuestSave => g.p.quests ?? (g.p.quests = newQuestSave());

/** Is the Questbook open to this player (goal `gear` done)? */
export const bookOpen = (g: Game): boolean => g.p.goalsDone.includes(BOOK_GOAL) || !!g.p.quests;

/** The welcome page is due (once, when the book first opens). */
export const welcomeDue = (g: Game): boolean => bookOpen(g) && !g.p.quests?.w;
export function readWelcome(g: Game) {
  if (!bookOpen(g)) return;
  save(g).w = 1;
  g.emit('quests');
}

/**
 * Does this realm have the station or place `id`, somewhere a player can go (a quest's `sites` must all be)? A chunked realm
 * answers from its plan (`siteOpen`: the same for everyone, wherever they stand), the solo map from its lists. From
 * down the Hollow Stair it is the realm above that is asked: the book reads the same there.
 */
function siteExists(g: Game, id: string): boolean {
  const w = g.delve ? g.delve.over.world : g.world;
  if (w.siteOpen) return w.siteOpen(id);
  return w.stations.some((s) => s.id === id) || (w.places ?? []).some((p) => p.id === id);
}

/** The skill levels a quest waits for that the player has not reached; of `oneOf`, the closest one, while none is. */
function shortOf(g: Game, { needs: n }: QuestDef): [SkillId, number][] {
  const gap = ([s, l]: [SkillId, number]) => l - g.level(s);
  const any = [...(n?.oneOf ?? [])].sort((a, b) => gap(a) - gap(b)).slice(0, 1);
  return [...(n?.skill ? [n.skill] : []), ...(n?.skills ?? []), ...any].filter((x) => gap(x) > 0);
}

function needsMet(g: Game, def: QuestDef): boolean {
  const n = def.needs;
  const done = g.p.quests?.d ?? [];
  const shut = (id: string) => g.chunked && REALM_CLOSED_QUESTS.has(id);
  if (shut(def.id)) return false;
  if ('person' in def.giver && !def.giver.station && !residentsTown(g)) return false;
  if (n?.choice && g.p.quests?.ch?.[n.choice[0]] !== n.choice[1]) return false;
  if (n?.goals && !n.goals.every((x) => g.p.goalsDone.includes(x))) return false;
  if (n?.quests && !n.quests.every((x) => done.includes(x) || shut(x))) return false;
  if (shortOf(g, def).length) return false;
  if (n?.croft && croftOwner(g) !== g.actor) return false;
  if (g.level('combat') < (def.offerAt ?? def.band[0] - 3)) return false;
  // (a notice's place counts from down the Hollow Stair too: realmPlace; a chunked realm's must be in an open land)
  return !def.sites || def.sites.every((s) => (isNotice(def.id) && !g.chunked ? !!realmPlace(g, s) : siteExists(g, s)));
}

export function questStatus(g: Game, id: string): QuestStatus {
  const def = defOf(g, id);
  if (!def || !(bookOpen(g) || def.early)) return 'locked';
  const q = g.p.quests;
  if (q?.d.includes(id)) return 'done';
  const run = q?.a[id];
  if (run && !run.x) return run.s >= def.steps.length ? 'ready' : 'active';
  // a notice: claimed for this week (season) reads done; off its schedule, it is not on the board
  if (isNotice(id)) {
    if (q?.rc[id] === noticeCycle(id, g.now)) return 'done';
    if (!noticePosted(g, id)) return 'locked';
  }
  return needsMet(g, def) ? 'available' : 'locked';
}

/** The quests on offer now (a shelved one included: taking it again resumes it); before the book opens, the early ones alone. */
export const offer = (g: Game): QuestDef[] => (bookOpen(g) ? [...QUESTS, ...postedNotices(g)] : QUESTS.filter((d) => d.early)).filter((d) => questStatus(g, d.id) === 'available');

/** A thread's next quest, held back by levels alone: whose it is, and the levels still to reach. */
export interface Gate {
  id: string;
  who: string;
  needs: [SkillId, number][];
}

/**
 * The next locked quest of each thread begun (WEB_THREADS): one of its quests is done, or its first waits on a skill the
 * player has started. A quest held back by anything but levels (a place this realm has not, a goal) is not told.
 */
export function gates(g: Game): Gate[] {
  if (!bookOpen(g)) return [];
  const done = g.p.quests?.d ?? [];
  const out: Gate[] = [];
  for (const ids of WEB_THREADS) {
    const i = ids.findIndex((id) => !done.includes(id));
    const def = i < 0 ? undefined : defOf(g, ids[i]);
    if (!def || !('person' in def.giver) || questStatus(g, def.id) !== 'locked') continue;
    const skill = def.needs?.skill;
    if (i === 0 && !(skill && (g.p.xp[skill[0]] ?? 0) > 0)) continue;
    if (!needsMet(g, { ...def, offerAt: 0, needs: { ...def.needs, skill: undefined, skills: undefined, oneOf: undefined } })) continue;
    const at = def.offerAt ?? def.band[0] - 3;
    const needs: Gate['needs'] = shortOf(g, def);
    if (g.level('combat') < at) needs.push(['combat', at]);
    const who = STAND_INS[def.giver.person].name;
    out.push({ id: def.id, who: who[0].toUpperCase() + who.slice(1), needs });
  }
  return out;
}

/** Running (or ready to claim) quests. */
export function activeRuns(g: Game): [QuestDef, QuestRun][] {
  const out: [QuestDef, QuestRun][] = [];
  const a = g.p.quests?.a;
  if (a) for (const id in a) if (!a[id].x && defOf(g, id)) out.push([defOf(g, id)!, a[id]]);
  return out;
}

const running = (g: Game) => activeRuns(g).filter(([d, r]) => r.s < d.steps.length).length;

/** Take a quest (or resume a shelved one). The reason when it can't be taken. */
export function accept(g: Game, id: string): true | string {
  if (questStatus(g, id) !== 'available') return 'That quest is not on offer.';
  if (running(g) >= MAX_ACTIVE) return `You can follow ${MAX_ACTIVE} quests at once. Set one aside first.`;
  const q = save(g);
  let run: QuestRun | undefined = q.a[id];
  // a shelved notice from an earlier week (season) starts afresh on the one posted now
  if (run && isNotice(id) && noticeCycle(id, run.t) !== noticeCycle(id, g.now)) (run = undefined), delete q.a[id];
  if (run) run.x = undefined;
  else (q.a[id] = newRun(0, 0, g.now)), sortRuns(q);
  // (begun anew, a notice is another riddle: what Pell said of the last one goes)
  const weigh = g.p.town?.weigh;
  if (!run && weigh?.said?.[0] === id) weigh.said = undefined;
  addSeen(g, q, id);
  g.system(`Quest taken: ${defOf(g, id)!.title}.`, QUEST_COLOR);
  g.emit('quest', 'accept', id);
  settle(g, id);
  g.emit('quests');
  return true;
}

/** Set a quest aside: it goes back to Available with its progress kept. */
export function abandon(g: Game, id: string): boolean {
  const run = g.p.quests?.a[id];
  if (!run || run.x || questStatus(g, id) !== 'active') return false;
  run.x = 1;
  if (g.p.quests!.pin === id) g.p.quests!.pin = undefined;
  // a role is let go (and its Need taken down): taking the quest again picks again
  if (run.who !== undefined) dropRole(g, id, run);
  g.emit('quest', 'abandon', id);
  g.emit('quests');
  return true;
}

/** Pin a running quest (null: unpin). Accepting never pins by itself. */
export function pinQuest(g: Game, id: string | null): boolean {
  if (id === null) {
    if (g.p.quests) g.p.quests.pin = undefined;
    g.emit('quests');
    return true;
  }
  const st = questStatus(g, id);
  if (st !== 'active' && st !== 'ready') return false;
  save(g).pin = id;
  g.emit('quests');
  return true;
}

/** The offers seen in the book (clears the "!" badge for them). */
export function markSeen(g: Game, list: readonly string[] = offer(g).map((d) => d.id)) {
  if (!list.length) return;
  const q = save(g);
  for (const id of list) if (QUEST[id] || isNotice(id)) addSeen(g, q, id);
  g.emit('quests');
}

/** Offers not yet seen in the book (the menu's "!" badge). */
export const newOffers = (g: Game): number => offer(g).filter((d) => !offerSeen(g, d.id)).length;

export const QUEST_COLOR = '#e8c87a';

// ---------------------------------------------------------------- goals

/** Is `c` a state check (no act in it)? A state goal is checked once a second, and at once when its step starts. */
const isState = (c: Cond): boolean => ('any' in c ? c.any.every(isState) : !('act' in c));

/** Does the state check hold now (act branches never do)? */
function stateHolds(g: Game, c: Cond): boolean {
  if ('any' in c) return c.any.some((x) => stateHolds(g, x));
  if ('have' in c) return countMat(g.p.inv, c.have) >= c.n;
  if ('level' in c) return g.level(c.level[0]) >= c.level[1];
  if ('lore' in c) return beastRank(g.p, c.lore[0]) >= c.lore[1];
  if ('depth' in c) return (g.p.deepest ?? 0) >= c.depth;
  if ('found' in c) return placeFound(g, c.found);
  return false;
}

type ActCond = { act: ActKind; id?: string; n: number; extra?: string; from?: number };

/**
 * The act branch of `c` an act matches (null: none). A branch's `extra` must equal the act's ('role': the adventurer
 * holding the step's role, `who`); without one, any extra does, except the vendor for buy and sell (§2: book only). With
 * `from`, the act's extra is a depth, and only that depth or deeper matches (Q11b H15).
 */
function actBranch(c: Cond, kind: ActKind, id: string | undefined, extra?: string, who?: string): ActCond | null {
  if ('any' in c) {
    for (const x of c.any) {
      const b = actBranch(x, kind, id, extra, who);
      if (b) return b;
    }
    return null;
  }
  if (!('act' in c) || c.act !== kind || (c.id !== undefined && c.id !== id)) return null;
  if (c.from !== undefined && !(Number(extra) >= c.from)) return null;
  if (c.extra === undefined) return extra === 'vendor' && (kind === 'buy' || kind === 'sell') ? null : c;
  if (c.extra === 'role') return who && who !== STAND_IN && extra === who ? c : null;
  return c.extra === extra ? c : null;
}

/** Every leaf condition of a goal. */
const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);

/** How far the current step is, and how far it must go (a state check counts what it can see). */
export function stepCount(g: Game, def: QuestDef, run: QuestRun): { have: number; need: number } {
  const st = def.steps[run.s];
  if (!st) return { have: 1, need: 1 };
  const one = (c: Cond): { have: number; need: number } => {
    if ('any' in c) {
      // deeds of one step share one count: it shows against the longest (an n = 1 deed beside it ends the step at once)
      const longest = Math.max(0, ...c.any.map((x) => ('act' in x ? x.n : 0)));
      const shown = c.any.filter((x) => !('act' in x) || x.n === longest);
      let best = one(shown[0]);
      for (const x of shown) {
        const v = one(x);
        if (v.have / v.need > best.have / best.need) best = v;
      }
      return best;
    }
    if ('act' in c) return { have: Math.min(run.c, c.n), need: c.n };
    if ('have' in c) return { have: Math.min(countMat(g.p.inv, c.have), c.n), need: c.n };
    if ('level' in c) return { have: Math.min(g.level(c.level[0]), c.level[1]), need: c.level[1] };
    if ('lore' in c) {
      const need = beastAt(MONSTER[c.lore[0]])[c.lore[1]];
      return { have: Math.min(g.p.beasts?.[c.lore[0]] ?? 0, need), need };
    }
    if ('depth' in c) return { have: Math.min(g.p.deepest ?? 0, c.depth), need: c.depth };
    return { have: placeFound(g, c.found) ? 1 : 0, need: 1 };
  };
  return one(st.goal);
}

/** The first running quest whose current step asks for this act and passes `ok`: its def and its run. */
function asking(g: Game, kind: ActKind, id: string, extra: string | undefined, ok: (st: StepDef, run: QuestRun) => boolean): [QuestDef, QuestRun] | null {
  const a = g.p.quests?.a;
  for (const qid in a) {
    const run = a[qid];
    const def = run.x ? undefined : defOf(g, qid);
    const st = def?.steps[run.s];
    if (st && actBranch(st.goal, kind, id, extra, run.who) && ok(st, run)) return [def!, run];
  }
  return null;
}

/**
 * Q11c: would this act count for a running quest now: its step asks for it, and the hour, the place and the goods hold?
 * For a click that also has words of its own ("the coals have shown you all"): ask **before** the act is sent.
 */
export const actCounts = (g: Game, kind: ActKind, id: string, extra?: string): boolean => !!asking(g, kind, id, extra, (st) => !missWhy(g, st));

/** Q11c: the running quest whose step has begun to count this act and is not done yet: its title and how far it is. */
export function countingStep(g: Game, kind: ActKind, id: string, extra?: string): { title: string; have: number; need: number } | null {
  const x = asking(g, kind, id, extra, (_, run) => run.c > 0);
  return x && { title: x[0].title, ...stepCount(g, x[0], x[1]) };
}

/** The wall-clock day part now. */
const dayPart = (g: Game): DayPart => timeOfDay(dayPhase(g.wallClock())).part;

/** Real ms until the day part comes round (0: it is now). */
export function msUntilPart(nowMs: number, parts: readonly DayPart[]): number {
  let t = dayPhase(nowMs);
  let ms = 0;
  for (let i = 0; i < 6; i++) {
    const tod = timeOfDay(t);
    if (parts.includes(tod.part)) return ms;
    ms += tod.msLeft;
    t = (t + tod.msLeft / DAY_CYCLE_MS + 1e-9) % 1;
  }
  return ms;
}

/** Why the step's conditions (time, place, goods) do not hold now, or null when they do. */
function missWhy(g: Game, st: StepDef): 'time' | 'place' | 'items' | 'some' | null {
  const w = st.where;
  if (w) {
    if (w.zone !== undefined && g.world.zoneAt(g.p.x, g.p.y) !== w.zone) return 'place';
    if (w.site) {
      const at = g.world.stations.find((s) => s.id === w.site) ?? (g.world.places ?? []).find((p) => p.id === w.site);
      if (!at || dist(g.p.x, g.p.y, at.x + 0.5, at.y + 0.5) > (w.r ?? 3.5)) return 'place';
    }
  }
  const h = st.holding;
  if (h?.length) {
    let have = 0;
    for (const x of h) if (countMat(g.p.inv, x.id) >= x.qty) have++;
    if (have < h.length) return have ? 'some' : 'items';
  }
  const wh = st.when;
  if (wh) {
    if (wh.part && !wh.part.includes(dayPart(g))) return 'time';
    if (wh.season && seasonDef(seasonIndex(g.now)).id !== wh.season) return 'time';
    if (wh.fullMoon && !isFullMoon(g.wallClock())) return 'time';
  }
  return null;
}

const MISS_DEFAULT = {
  time: 'Nothing stirs. Not at this hour, perhaps.',
  place: 'Nothing happens here. Perhaps somewhere else.',
  items: 'Nothing happens. Something is missing.',
  some: 'Nothing happens yet. Something is still missing.',
  answer: 'No. Not that. Think again.',
};

/** The same from a resident, who stands there and answers (`talkTo`, a give). */
const MISS_PERSON = {
  time: 'Not at this hour. Another, perhaps.',
  place: 'A shake of the head. It is somebody else.',
  items: 'A look at your hands. Something is missing.',
  some: 'A look at your hands. Something is still missing.',
  answer: MISS_DEFAULT.answer,
};

/** What a resident answers when a step is not done: their card says it while it is open, else a toast (Game.toast). */
function missBy(g: Game, who: PersonId, qid: string, st: StepDef, why: keyof typeof MISS_PERSON) {
  g.toast(st.miss?.[why] ?? MISS_PERSON[why], '#cfc0a0', who, qid);
}

/** Q11 H11: what a `use` step with `guess` says to a `use` of another named place while every good it asks for (if any) is carried. */
function strayWord(g: Game, st: StepDef, kind: ActKind, id: string | undefined): string | undefined {
  if (!st.guess || kind !== 'use' || !id || !PLACE[id] || !leaves(st.goal).some((c) => 'act' in c && c.act === 'use')) return undefined;
  for (const h of st.holding ?? []) if (countMat(g.p.inv, h.id) < h.qty) return undefined;
  return st.miss?.place ?? MISS_DEFAULT.place;
}

/** Take the step's goods (a material sink at base value: ledger `matOut.quest`). */
function takeGoods(g: Game, st: StepDef) {
  if (!st.take || !st.holding) return;
  const L = (g.s.ledger.matOut ??= {});
  for (const x of st.holding) {
    if (!removeMat(g.p.inv, x.id, x.qty)) continue;
    L.quest = (L.quest ?? 0) + (MAT[x.id]?.baseValue ?? 0) * x.qty;
  }
  g.emit('inv');
}

/** What step `i` showed, if it stays readable (StepDef.seen). */
const seenAt = (def: QuestDef, i: number): string | undefined => (def.steps[i]?.seen ? def.steps[i].said : undefined);

/** The current step is done: take its goods, move on, and settle the next one (it may already hold). */
function finishStep(g: Game, id: string, def: QuestDef, run: QuestRun) {
  const st = def.steps[run.s];
  const text = stepText(g, st, run, true);
  takeGoods(g, st);
  if (st.role) dropRole(g, id, run);
  run.s++;
  run.c = 0;
  run.who = undefined;
  if (st.said) g.system(st.said, QUEST_COLOR);
  if (run.s >= def.steps.length) {
    // the first solver is whoever answers first, in the riddle's own week (§3c: a late answer only pays)
    if (id === WEEK_ID && weekIndex(run.t) === weekIndex(g.now)) noteSolve(g, weekIndex(run.t), g.p.name, false);
    g.system(`Quest complete: ${def.title}. Claim your reward in the Questbook.`, QUEST_COLOR);
    g.emit('quest', 'ready', id);
  } else {
    g.system(`${def.title}: ${text.replace(/\.$/, '')} — done.`, QUEST_COLOR);
    g.emit('quest', 'step', id);
  }
}

/** A step that starts with its state goal already met completes at once (and the next, and so on). */
function settle(g: Game, id: string) {
  const def = defOf(g, id);
  const run = g.p.quests?.a[id];
  if (!def || !run || run.x) return;
  while (run.s < def.steps.length) {
    const st = def.steps[run.s];
    if (!isState(st.goal) || !stateHolds(g, st.goal) || missWhy(g, st)) break;
    finishStep(g, id, def, run);
  }
  if (def.steps[run.s]?.role) keepRole(g, id, def, run);
}

/** When a run last told why the right thing did not count (game time; not saved). */
const WHY_SAID = new WeakMap<object, number>();

/**
 * The act bus's listener (Game.act): the current step of each running quest whose goal it matches counts it. With a
 * time, a place or goods asked for, the act counts only when they hold; otherwise the step answers with a near-miss line.
 * An act no running step asked for may still be a riddle's wrong guess (`strayWord`): one answer, however many riddles run.
 * With `only` (a talk or a hand-over made through a quest's own button) that quest alone hears it.
 */
export function onAct(g: Game, kind: ActKind, id: string | undefined, n: number, extra?: string, only?: string) {
  const a = g.p.quests?.a;
  if (!a) return;
  // opening a stand-in's station: a word on what they wait for (the goods go only through the book's Hand over)
  if (kind === 'use') standInWord(g);
  let changed = false;
  let asked = false;
  let stray: string | undefined;
  for (const qid in a) {
    if (only !== undefined && qid !== only) continue;
    const run = a[qid];
    const def = defOf(g, qid);
    if (run.x || !def || run.s >= def.steps.length) continue;
    const st = def.steps[run.s];
    const b = actBranch(st.goal, kind, id, extra, run.who);
    if (!b) {
      // (the right thing made or sown, but not the way the step asks, as a kiln's batch of eight or a seed with no pot: told why, and its first hint opens now)
      if ((kind === 'craft' || kind === 'plant') && st.miss?.some && leaves(st.goal).some((c) => 'act' in c && c.act === kind && c.id === id && c.extra !== undefined)) {
        // (a whole field sown bare is one mistake: said once)
        if (WHY_SAID.get(run) !== g.now) g.toast(st.miss.some, '#cfc0a0');
        WHY_SAID.set(run, g.now);
        if (def.nudges && (run.p ?? 0) < NUDGE_AT[0]) (run.p = NUDGE_AT[0]), (changed = true), g.emit('quest', 'nudge', qid);
      }
      stray ??= strayWord(g, st, kind, id);
      continue;
    }
    asked = true;
    const why = missWhy(g, st);
    if (why) {
      // (the clue this step rests on shows again to who looks at the right hour)
      const clue = kind === 'use' ? seenAt(def, run.s - 1) : undefined;
      if (clue && (!st.when?.part || st.when.part.includes(dayPart(g)))) g.system(clue, QUEST_COLOR);
      const who = kind === 'talk' ? id : kind === 'give' ? extra : undefined;
      if (who && Object.hasOwn(PERSON, who) && residentsTown(g)) missBy(g, who as PersonId, qid, st, why);
      else g.toast(st.miss?.[why] ?? MISS_DEFAULT[why], '#cfc0a0');
      continue;
    }
    run.c += n;
    changed = true;
    if (run.c >= b.n) {
      if (b.extra === 'role' && run.who) roleServed(g, qid, st, run.who, b);
      finishStep(g, qid, def, run);
      settle(g, qid);
    } else g.emit('quest', 'tick', qid);
  }
  if (stray && !asked) g.toast(stray, '#cfc0a0');
  if (changed) g.emit('quests');
}

/** Once a second (Game.update): state checks of the running steps, the play time that opens the nudges, the journal. */
export function tickQuests(g: Game) {
  const q = g.p.quests;
  if (!q) return;
  dropOrphanNeeds(g);
  let changed = false;
  for (const id in q.a) {
    const run = q.a[id];
    const def = defOf(g, id);
    if (run.x || !def || run.s >= def.steps.length) continue;
    // (an errand keeps a clock only when it has nudges to show, Q11c: the saved runs of the others stay as they were)
    if (def.kind !== 'chain' || def.nudges) {
      const before = run.p ?? 0;
      run.p = before + 1;
      if ((before < NUDGE_AT[0] && run.p >= NUDGE_AT[0]) || (before < NUDGE_AT[1] && run.p >= NUDGE_AT[1])) g.emit('quest', 'nudge', id), (changed = true);
    }
    const st = def.steps[run.s];
    if (isState(st.goal) && stateHolds(g, st.goal) && !missWhy(g, st)) {
      finishStep(g, id, def, run);
      settle(g, id);
      changed = true;
    } else if (st.role && keepRole(g, id, def, run)) changed = true;
  }
  if (USED.get(g.actor)?.length) usedTick(g);
  // the journal keeps the places whose lore the player has read
  const found = mine(g).places?.found;
  if (found && found.length > q.j.length) for (const p of found) if (!q.j.includes(p) && q.j.length < QUEST_CAPS.j) q.j.push(p);
  if (changed) g.emit('quests');
}

// ---------------------------------------------------------------- roles (Q1b, RoleDef)

/** `QuestRun.who` while the stand-in holds the role (no adventurer fits). */
export const STAND_IN = '-';
/** Tiles from a stand-in's station within which they take a step's goods. */
export const HAND_REACH = 4.5;
/** Seconds between two looks for an adventurer while the stand-in holds a role. */
const ROLE_RETRY = 60;

/** Runtime watch on a role's holder (a reload starts it again): deaths when picked, away since (-1: here), next look. */
interface RoleWatch {
  id: string;
  deaths: number;
  away: number;
  next: number;
}
const WATCH = new WeakMap<Actor, Map<string, RoleWatch>>();
const watchOf = (g: Game): Map<string, RoleWatch> => {
  let m = WATCH.get(g.actor);
  if (!m) WATCH.set(g.actor, (m = new Map()));
  return m;
};

/** A small string hash (FNV-1a): the role pick's dice, with no rng drawn. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
const pickLine = (lines: readonly string[], key: string) => lines[hash(key) % lines.length];
const fillLine = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

/** The give branch a role step's holder is served by (`extra: 'role'`). */
function roleBranch(st: StepDef): ActCond | null {
  for (const c of leaves(st.goal)) if ('act' in c && c.extra === 'role') return c;
  return null;
}

const likes = (a: AgentState, like: 'maker' | 'fighter' | undefined): boolean => {
  const p = a.personality;
  if (like === 'maker') return p === 'crafter' || p === 'merchant' || isMason(a);
  if (like === 'fighter') return p === 'grinder' || p === 'hunter' || p === 'casual';
  return false;
};

/** Is this adventurer already playing a role in one of the player's quests? */
function holdsRole(g: Game, agentId: string): boolean {
  const a = g.p.quests?.a;
  if (a) for (const id in a) if (a[id].who === agentId && !a[id].x) return true;
  return false;
}

/**
 * Who takes the role: online, not in a rift, in the quest's band (4 levels below to 8 above), with a purse that holds
 * twice the role's pay, not already in another role; `like` adventurers first. The pick hashes the seed, the quest,
 * its accept time and the step over them sorted by id. Null: nobody fits (the stand-in holds it).
 */
function pickHolder(g: Game, qid: string, def: QuestDef, run: QuestRun, st: StepDef, not?: string): AgentState | null {
  const b = roleBranch(st);
  const pay = b?.act === 'give' && b.id ? rolePay(g, b.id, b.n) : 0;
  const lo = def.band[0] - 4;
  const hi = def.band[1] + 8;
  const fit: AgentState[] = [];
  const liked: AgentState[] = [];
  for (const a of g.s.agents) {
    if (!a.online || a.hp <= 0 || a.task.kind === 'rift' || a.id === not || !(a.gold >= pay * 2)) continue;
    const cl = g.sim.combatLevel(a);
    if (cl < lo || cl > hi || holdsRole(g, a.id)) continue;
    fit.push(a);
    if (likes(a, st.role!.like)) liked.push(a);
  }
  const list = liked.length ? liked : fit;
  if (!list.length) return null;
  list.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return list[hash(`${g.s.seed}|${qid}|${run.t}|${run.s}`) % list.length];
}

/** Hand the role to an adventurer (who posts their Need) or, when none fits, to the stand-in. */
function assignRole(g: Game, qid: string, def: QuestDef, run: QuestRun, st: StepDef, not?: string) {
  const w = watchOf(g);
  const a = pickHolder(g, qid, def, run, st, not);
  const b = roleBranch(st);
  if (a && b?.act === 'give' && b.id && !postRoleNeed(g, a, qid, b.id, b.n, st.role!.why)) return void (run.who = STAND_IN);
  if (!a) {
    run.who = STAND_IN;
    w.set(qid, { id: STAND_IN, deaths: 0, away: -1, next: g.now + ROLE_RETRY });
    return;
  }
  run.who = a.id;
  w.set(qid, { id: a.id, deaths: a.deaths, away: -1, next: 0 });
  if (b?.id && !g.sim.isQuiet) {
    const vars = { goods: qtyName(b.id, b.n), why: st.role!.why, at: HUB_NAMES[NEED_HUB], p: g.p.name };
    a.lastChat = g.now;
    g.sim.queueLine(a.name, fillLine(pickLine(st.role!.eats ? ROLE_LINES.eatPost : ROLE_LINES.post, `${qid}|${a.id}`), vars), 2);
  }
}

/** The role is let go: its reserved Need comes down and the watch ends. */
function dropRole(g: Game, qid: string, run: QuestRun) {
  withdrawRoleNeed(g, qid);
  WATCH.get(g.actor)?.delete(qid);
  run.who = undefined;
}

/**
 * Keep the current step's role held (1 Hz, and when the step starts): pick when nobody holds it; look again now and
 * then while the stand-in does; move it on when the holder left the realm, died, or has been away (offline, in a rift)
 * ROLE_AWAY seconds, or when their Need is gone from the board. True if the holder changed.
 */
function keepRole(g: Game, qid: string, def: QuestDef, run: QuestRun): boolean {
  const st = def.steps[run.s];
  if (!st?.role) return false;
  const before = run.who;
  const w = watchOf(g);
  if (!run.who) {
    assignRole(g, qid, def, run, st);
    return true;
  }
  let watch = w.get(qid);
  if (run.who === STAND_IN) {
    if (!watch) w.set(qid, (watch = { id: STAND_IN, deaths: 0, away: -1, next: g.now + ROLE_RETRY }));
    if (g.now < watch.next) return false;
    watch.next = g.now + ROLE_RETRY;
    assignRole(g, qid, def, run, st);
    return run.who !== before;
  }
  const a = g.sim.byId(run.who);
  if (a && (!watch || watch.id !== a.id)) w.set(qid, (watch = { id: a.id, deaths: a.deaths, away: -1, next: 0 }));
  let lost = !a || !watch || a.deaths > watch.deaths;
  if (a && watch && !lost) {
    if (!a.online || a.task.kind === 'rift') {
      if (watch.away < 0) watch.away = g.now;
      else if (g.now - watch.away >= ROLE_AWAY) lost = true;
    } else watch.away = -1;
  }
  const b = roleBranch(st);
  const need = b?.act === 'give' ? roleNeed(g.s, qid, refOf(g)) : undefined;
  if (b?.act === 'give' && (!need || need.by !== run.who)) lost = true;
  if (!lost) {
    // (the board shows a time left: a held role's Need stays up)
    if (need && need.expiresAt < g.now + 3600) need.expiresAt = g.now + 4 * 3600;
    return false;
  }
  const gone = run.who;
  withdrawRoleNeed(g, qid);
  assignRole(g, qid, def, run, st, gone);
  return true;
}

/**
 * After an absence (Sim.catchUp): a quest role's holder is judged from now on, not on deaths or time away while the
 * player was gone (nothing fails while you are away). One who left the realm meanwhile took their Need with them
 * (needsTick): the next tick hands the role on. Cheap: only the watches are reset.
 */
export function rolesCaughtUp(g: Game) {
  if (g.p.quests) WATCH.delete(g.actor);
}

/**
 * A role's reserved Need with no role behind it (its quest gone, set aside or past the role step, or held by someone
 * else: a damaged or older save) comes down. Cheap: the board holds a handful of notices.
 */
export function dropOrphanNeeds(g: Game) {
  const open = g.s.contracts.needs?.open;
  if (!open) return;
  for (let i = open.length - 1; i >= 0; i--) {
    const n = open[i];
    if (!n.q || (n.to ?? SOLO_REF) !== refOf(g)) continue; // (another player's role is theirs to judge)
    const run = g.p.quests?.a[n.q];
    const def = defOf(g, n.q);
    const st = run && def && !run.x ? def.steps[run.s] : undefined;
    if (st?.role && run!.who === n.by) continue;
    open.splice(i, 1);
    g.s.contracts.needs!.gone++;
    g.emit('contracts');
  }
}

/** The goods a role holder was given (runtime): they take them where they were wanted and put them to use. */
interface UsedWatch {
  id: string;
  mat: string;
  qty: number;
  why: string;
  until: number;
}
const USED = new WeakMap<Actor, UsedWatch[]>();

/** Seconds from a guest's thanks to the word that the plate is empty. */
const EATEN_AFTER = 7;

/**
 * The role was served (the player filled the holder's Need): thanks, and the holder sets off to use what they got. One who
 * eats it (RoleDef.eats, Q11c) does so where they stand: the goods are gone at once, one deed, a word when the plate is empty.
 */
function roleServed(g: Game, qid: string, st: StepDef, who: string, b: ActCond) {
  const a = g.sim.byId(who);
  if (!a || !b.id || !st.role) return;
  const vars = { goods: qtyName(b.id, b.n), why: st.role.why, p: g.p.name, o: OUTPOST_SHORT };
  const eats = st.role.eats;
  if (!g.sim.isQuiet) g.sim.queueLine(a.name, fillLine(pickLine(eats ? ROLE_LINES.eatThanks : ROLE_LINES.thanks, `${qid}|${who}|t`), vars), 2, 'whisper');
  if (eats) {
    const left = (a.bag[b.id] ?? 0) - b.n;
    if (left > 0) a.bag[b.id] = left;
    else delete a.bag[b.id];
    g.sim.recordDeed(a, `Shared ${vars.goods} with ${g.p.name}.`);
    if (a.online && !g.sim.isQuiet) {
      a.lastChat = g.now;
      g.sim.queueLine(a.name, fillLine(pickLine(ROLE_LINES.eaten, `${qid}|${who}|e`), vars), EATEN_AFTER);
    }
    return;
  }
  g.sim.recordDeed(a, `Was given ${qtyName(b.id, b.n)} by ${g.p.name} for ${st.role.why}.`);
  const list = USED.get(g.actor) ?? [];
  USED.set(g.actor, list);
  list.push({ id: a.id, mat: b.id, qty: b.n, why: st.role.why, until: g.now + 1800 });
  // off to the stockade with them; one who cannot go now uses them where they stand
  if (!sendToStockade(g, a)) usedTick(g, true);
}

/** Watched holders who reached the stockade (or ran out of time) put the goods to use: out of their bag, a line. */
function usedTick(g: Game, now = false) {
  const list = USED.get(g.actor);
  if (!list) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const u = list[i];
    const a = g.sim.byId(u.id);
    const there = !!a && g.world.inOutpost(a.x, a.y);
    if (!a || !(there || now || g.now >= u.until)) continue;
    list.splice(i, 1);
    const k = Math.min(u.qty, a.bag[u.mat] ?? 0);
    if (k <= 0) continue;
    a.bag[u.mat] -= k;
    if (a.bag[u.mat] <= 0) delete a.bag[u.mat];
    g.sim.recordDeed(a, `Laid ${qtyName(u.mat, k)} into ${u.why} at ${OUTPOST_SHORT}.`);
    if (there && a.online && !g.sim.isQuiet) {
      a.lastChat = g.now;
      g.sim.queueLine(a.name, fillLine(pickLine(ROLE_LINES.used, `${u.id}|${u.until}`), { goods: qtyName(u.mat, k), why: u.why, p: g.p.name, o: OUTPOST_SHORT }), 1.5);
    }
  }
}

/** The stand-in's station in this realm (an outpost's building by its site): of several hubs' met so far, the nearest. */
function standInAt(g: Game, key: string) {
  const si = STAND_INS[key];
  let best: Game['world']['stations'][number] | undefined;
  if (si)
    for (const s of g.world.stations)
      if (s.id === si.station && s.site === si.site && (!best || dist(g.p.x, g.p.y, s.x + 0.5, s.y + 0.5) < dist(g.p.x, g.p.y, best.x + 0.5, best.y + 0.5))) best = s;
  return best;
}

interface StandInGive {
  c: ActCond;
  want: number;
  name: string;
  st: StepDef;
}
/** A stand-in who is more than one (the wardens): they wait, she waits. */
const plural = (h: StandInGive): boolean => h.name.endsWith('wardens');
/** The branches of a step done by a gift to a stand-in: each `extra` is a STAND_INS key. */
export const giveBranches = (st: StepDef | undefined): ActCond[] => (st ? leaves(st.goal).filter((c): c is ActCond => 'act' in c && c.act === 'give' && !!c.id && !!c.extra && !!STAND_INS[c.extra]) : []);

/**
 * The current step's give to a stand-in that is open now: the step gives to them (`extra` a STAND_INS key) and, on a
 * role step, no adventurer holds the role (while one does, the goods go to them through their Need). Null otherwise.
 */
function standInGive(g: Game, qid: string): StandInGive | null {
  const run = g.p.quests?.a[qid];
  const def = defOf(g, qid);
  if (!run || run.x || !def || run.s >= def.steps.length) return null;
  const st = def.steps[run.s];
  if (st.role && run.who !== STAND_IN) return null;
  // (of several gives that would do, the one that can be done here and now; else one whose taker is near; else the first)
  let best: StandInGive | null = null;
  let bestAt = Infinity;
  for (const c of giveBranches(st)) {
    const h = { c, want: Math.max(1, c.n - run.c), name: STAND_INS[c.extra!].name, st };
    const why = giveBlock(g, h);
    const at = !why ? 0 : why === 'short' ? 1 : 2;
    if (at < bestAt) (best = h), (bestAt = at);
  }
  return best;
}

/** Why the player cannot hand a step's goods to its stand-in now ('none': no such give open; 'far'; 'short'), or null. */
export function handOverBlock(g: Game, qid: string): 'none' | 'far' | 'short' | null {
  const h = standInGive(g, qid);
  return h ? giveBlock(g, h) : 'none';
}
function giveBlock(g: Game, h: StandInGive): 'far' | 'short' | null {
  const { person } = STAND_INS[h.c.extra!];
  if (person && residentsTown(g)) {
    if (!g.nearSeat(person)) return 'far';
  } else {
    const at = standInAt(g, h.c.extra!);
    if (!at || g.delve || dist(g.p.x, g.p.y, at.x + 0.5, at.y + 0.5) > HAND_REACH) return 'far';
  }
  return countMat(g.p.inv, h.c.id!) < h.want ? 'short' : null;
}

/**
 * The player hands a step's goods to its stand-in, on purpose (the Questbook's "Hand over" button, op `questHandOver`):
 * standing at their station with the goods, which are taken (ledger `matOut.quest`) and counted as the give. True, or
 * the reason in words.
 */
export function handOverTo(g: Game, qid: string): true | string {
  const h = standInGive(g, qid);
  const why = handOverBlock(g, qid);
  if (!h || why === 'none') return 'Nobody here is waiting for that.';
  const who = `${h.name[0].toUpperCase()}${h.name.slice(1)}`;
  const { person } = STAND_INS[h.c.extra!];
  if (why === 'far' && person && residentsTown(g)) return findFirst(g, person);
  if (why === 'far') return `${who} ${plural(h) ? 'wait' : 'waits'} at the ${standInAt(g, h.c.extra!)?.name ?? 'stockade'}. Go there first.`;
  if (why === 'short') return `${who} ${plural(h) ? 'are' : 'is'} waiting for ${qtyName(h.c.id!, h.want)}.`;
  // (its hour and its other goods before anything is taken: the act would refuse, and the goods be gone)
  const miss = missWhy(g, h.st);
  if (miss) return h.st.miss?.[miss] ?? MISS_DEFAULT[miss];
  removeMat(g.p.inv, h.c.id!, h.want);
  const L = (g.s.ledger.matOut ??= {});
  const each = MAT[h.c.id!]?.baseValue ?? 0;
  // (into a mark of the town or the pot, with their name, and told as any gift; what it cannot take the keeper holds)
  const { into } = h.st;
  const mended = into ? giveToTown(g, into, h.c.id!, h.want, g.p.name, false, refOf(g)) : 0;
  if (mended) L[into === 'pot' ? 'pot' : 'marks'] = (L[into === 'pot' ? 'pot' : 'marks'] ?? 0) + each * mended;
  if (h.want > mended) L.quest = (L.quest ?? 0) + each * (h.want - mended);
  g.toast(`You hand ${qtyName(h.c.id!, h.want)} to ${h.name}.`, QUEST_COLOR);
  if (into && mended < h.want) g.toast(into === 'pot' ? 'The pot is full. The rest is kept for the next one.' : 'It is whole for now. The rest is kept for its next wear.', QUEST_COLOR);
  g.emit('inv');
  g.act('give', h.c.id!, h.want, h.c.extra!, qid);
  return true;
}

// ---------------------------------------------------------------- talking to a resident (docs/design/town/people.md §8, §9)

/** "Hilde", "Pell", "the wardens": as the quests call them. */
const called = (who: PersonId): string => STAND_INS[who].name;
const findFirst = (g: Game, who: PersonId): string => {
  const { place, dusk } = PERSON[who];
  return `Find ${called(who)} first: ${(dayPart(g) === 'Dusk' && dusk) || place}.`;
};

/** The branches of a step done by talking: each `id` is whom to. */
export const talkBranches = (st: StepDef | undefined): ActCond[] => (st ? leaves(st.goal).filter((c): c is ActCond => 'act' in c && c.act === 'talk') : []);

/** The answers a step offers at `who`: the right ones at their own person, a wrong one at every person of the step. */
export function choicesAt(st: StepDef, who: PersonId): Choice[] {
  const to = talkBranches(st);
  return (st.choices ?? []).filter((c) => {
    const right = to.filter((b) => b.extra === c.id);
    return (right.length ? right : to).some((b) => b.id === who);
  });
}

/** Keep an answer (`QuestSave.ch`, sorted). */
function keepChoice(q: QuestSave, qid: string, choice: string) {
  q.ch = Object.fromEntries(Object.entries({ ...q.ch, [qid]: choice }).sort((x, y) => (x[0] < y[0] ? -1 : 1)));
}

/** The answers of a finished quest that may still be picked at `who` instead of the one kept (Choice.later). */
export function laterChoices(g: Game, qid: string, who: PersonId): Choice[] {
  const q = g.p.quests;
  const kept = q?.ch?.[qid];
  const st = kept !== undefined && q!.d.includes(qid) ? defOf(g, qid)?.steps.find((x) => x.choices?.some((c) => c.id === kept)) : undefined;
  return st ? choicesAt(st, who).filter((c) => c.keep && c.later && c.id !== kept) : [];
}

/**
 * The player speaks to a resident about a quest (op `townTalk`): by the person, never from their station alone. The step
 * must be a talk; its hour and its goods are the act's to judge (`onAct`: `miss.time`, `miss.items`). True: it was
 * answered, right or wrong (`missBy` says which); else the reason in words, and nothing happened.
 */
export function talkTo(g: Game, who: PersonId, qid: string, choice?: string): true | string {
  const run = g.p.quests?.a[qid];
  const def = defOf(g, qid);
  const st = run && !run.x ? def?.steps[run.s] : undefined;
  const to = talkBranches(st);
  const later = to.length ? [] : laterChoices(g, qid, who);
  if (!to.length && !later.length) return 'They have nothing to say about that.';
  if (!g.nearPerson(who)) return findFirst(g, who);
  if (!st || !run || !to.length) {
    const c = later.find((x) => x.id === choice);
    if (!c) return 'They have nothing to say about that.';
    keepChoice(g.p.quests!, qid, c.id);
    g.emit('quests');
    return true;
  }
  if (!to.some((b) => b.id === who)) {
    if (!st.guess) return 'They have nothing to say about that.';
    missBy(g, who, qid, st, 'place');
    return true;
  }
  if (st.choices) {
    const c = choicesAt(st, who).find((x) => x.id === choice);
    if (!c) return 'Pick an answer.';
    if (!to.some((b) => b.id === who && (b.extra === undefined || b.extra === c.id))) {
      missBy(g, who, qid, st, 'answer');
      return true;
    }
    const at = run.s;
    g.act('talk', who, 1, c.id, qid);
    if (c.keep && run.s > at) keepChoice(g.p.quests!, qid, c.id);
    return true;
  }
  g.act('talk', who, 1, undefined, qid);
  return true;
}

/** Opening a stand-in's station: a word on a step they are waiting for (nothing is taken without the button). */
function standInWord(g: Game) {
  const a = g.p.quests?.a;
  if (!a) return;
  for (const qid in a) {
    const why = handOverBlock(g, qid);
    if (why === 'none' || why === 'far') continue;
    const h = standInGive(g, qid)!;
    // (its hour or its other goods are missing: `handOverTo` would refuse)
    if (!why && missWhy(g, h.st)) continue;
    const who = `${h.name[0].toUpperCase()}${h.name.slice(1)}`;
    g.toast(why === 'short' ? `${who} ${plural(h) ? 'are' : 'is'} waiting for ${qtyName(h.c.id!, h.want)}.` : `${who} can take your ${h.want > 1 ? qtyName(h.c.id!, h.want) : MAT[h.c.id!].name}: hand ${h.want > 1 ? 'them' : 'it'} over from the Questbook.`, '#cfc0a0');
    return;
  }
}

/** A step's text as the card shows it: the role holder's name in `{key}`, the stand-in's text while they hold it. */
function stepText(g: Game, st: StepDef, run: QuestRun | undefined, current: boolean): string {
  const r = st.role;
  if (!r) return st.text;
  if (!current) return st.text.split(`{${r.key}}`).join(`a ${r.key}`);
  const a = run?.who && run.who !== STAND_IN ? g.sim.byId(run.who) : undefined;
  return a ? st.text.split(`{${r.key}}`).join(a.name) : r.alone;
}

/** The adventurer holding the current step's role (Q2 can name and mark them), or the stand-in. */
export function roleHolder(g: Game, id: string): { id?: string; name: string; standIn: boolean } | null {
  const def = defOf(g, id);
  const run = g.p.quests?.a[id];
  const st = run && def?.steps[run.s];
  if (!st?.role || !run || run.x || !run.who) return null;
  const a = run.who !== STAND_IN ? g.sim.byId(run.who) : undefined;
  return a ? { id: a.id, name: a.name, standIn: false } : { name: STAND_INS[st.role.standIn]?.name ?? st.role.standIn, standIn: true };
}

/** Claim a finished quest's reward. */
export function claim(g: Game, id: string): boolean {
  if (questStatus(g, id) !== 'ready') return false;
  const def = defOf(g, id)!;
  const q = g.p.quests!;
  const r = def.reward;
  const acceptedAt = q.a[id].t;
  if (r.gold) {
    g.credit(refOf(g), r.gold, 'quest');
    g.ledger('in', 'quest', r.gold);
  }
  for (const x of r.xp ?? []) g.addXp(x.skill, x.n);
  if (r.title && !q.titles.includes(r.title)) q.titles.push(r.title);
  // the chest rolls before the quest counts as done (its stream is keyed on the claims so far)
  const item = r.chest ? openChest(g, def, acceptedAt) : null;
  delete q.a[id]; // (a map entry: removing it keeps the others' order)
  // a notice is claimed for its week (season): it comes back with the next one; the week's first solver is told
  if (isNotice(id)) {
    // (kept sorted, as a load writes it: one order keeps the saved bytes stable)
    q.rc = Object.fromEntries(Object.entries({ ...q.rc, [id]: noticeCycle(id, acceptedAt) }).sort((x, y) => (x[0] < y[0] ? -1 : 1)));
    const first = id === WEEK_ID ? g.s.questRealm?.first?.[`w${weekIndex(acceptedAt)}`] : undefined;
    if (first && !first.agent && first.by === g.p.name) g.system(`You are the first in the realm to answer this week's riddle.`, QUEST_COLOR);
  } else q.d.push(id);
  // the town writes down who did a resident's quest (quests2.md §4): on a realm only, a solo save stays as it was
  if ('person' in def.giver && residentsTown(g)) thank((g.s.town ??= newTown()), id, g.p.name);
  if (q.pin === id) q.pin = undefined;
  const ks = r.keepsake ? KEEPSAKE[r.keepsake] : undefined;
  // a keepsake hangs at once if the wall has a free hook (+1% xp)
  if (ks && mine(g).homestead?.lv.trophywall) g.recalc();
  const bits = [
    r.gold ? `${r.gold}g` : '',
    ...(r.xp ?? []).map((x) => `${x.n} ${SKILL_BY_ID[x.skill].name} xp`),
    item ? item.name : '',
    ks ? `the keepsake ${ks.name}` : '',
    r.teaches ? `the recipe ${taughtName(r.teaches)}` : '',
    r.title ? `the title ${r.title}` : '',
  ].filter(Boolean);
  g.system(`Quest reward: ${def.title}${bits.length ? ` (${bits.join(', ')})` : ''}.`, QUEST_COLOR);
  if (ks) g.system(`${/^(The|An?|Tib's) /.test(ks.name) ? '' : 'The '}${ks.name} is yours: hang it on the trophy wall at your croft, where it counts like a trophy.`, QUEST_COLOR);
  g.toast(`Quest complete: ${def.title}`, QUEST_COLOR);
  // (with the reward paid: a notice claimed late is another week's by now, and so is its def)
  g.emit('quest', 'claim', id, r);
  g.emit('quests');
  return true;
}

/** Wear an earned title (null: none). */
export function wearTitle(g: Game, title: string | null): boolean {
  const q = g.p.quests;
  if (!q) return false;
  if (title === null) q.title = undefined;
  else if (q.titles.includes(title)) q.title = title;
  else return false;
  // one title is worn at a time: a quest title takes a patron's off (contracts.ts)
  const C = mine(g).contracts;
  if (q.title && C?.title) C.title = '';
  g.emit('quests');
  g.emit('contracts');
  return true;
}

/** The title shown under the player's name: a worn quest title, else a worn patron title (contracts.ts). */
export const shownTitle = (s: GameState): string | null => s.player.quests?.title ?? playerTitle(s);

// ---------------------------------------------------------------- views (the Questbook, Q2)

export interface StepView {
  text: string;
  /** What a done step showed, when it is the next one's clue (StepDef.seen). */
  said?: string;
  sys: string;
  icon: string;
  state: 'done' | 'current' | 'ahead';
}

export interface QuestView {
  id: string;
  title: string;
  kind: QuestDef['kind'];
  status: QuestStatus;
  /** "Level 8-14"; with no top (99), "Level 46+", or "Any level" from 1. */
  level: string;
  giver: QuestDef['giver'];
  clue?: string;
  /** Nudges unlocked so far (riddles). */
  nudges: string[];
  /** Steps: done ones with their text, the current one with its text, the ones ahead as their system only. */
  steps: StepView[];
  /** The current step's count (`have`/`need`), when one is running. */
  have?: number;
  need?: number;
  /** Real ms until the current step's time window comes round (0 or absent: it is open now / no window). */
  waitMs?: number;
  waitPart?: DayPart;
  pinned: boolean;
  /** Shelved earlier: taking it again resumes from step `s`. */
  resumes?: number;
  /** Not yet seen in the book (the "!" badge). */
  fresh: boolean;
  reward: QuestDef['reward'];
  /** The current step's goods can be handed to its stand-in right here ("Hand 3 Mending Draughts to the factor"). */
  handOver?: string;
}

/** A riddle whose hour is one of the things to find: no countdown says it before its clue or a nudge shown has. */
function hourHidden(def: QuestDef, nudges: readonly string[]): boolean {
  if (def.kind !== 'riddle') return false;
  const told = [def.clue ?? '', ...nudges].join(' ');
  return !!def.facts?.some((f) => f.kind === 'part' && !told.includes(f.v));
}

/** Whether a running quest has said this good's name to the player yet: always, but for a riddle, only once its clue or a nudge shown has. */
export function goodTold(def: QuestDef, run: { p?: number }, mat: string): boolean {
  if (def.kind !== 'riddle') return true;
  const shown = (def.nudges ?? []).filter((_, i) => (run.p ?? 0) >= NUDGE_AT[i]);
  return [def.clue ?? '', ...shown].join(' ').includes(MAT[mat].name);
}

export function questView(g: Game, id: string): QuestView | null {
  const def = defOf(g, id);
  if (!def) return null;
  const status = questStatus(g, id);
  const q = g.p.quests;
  const run = q?.a[id];
  const s = status === 'done' ? def.steps.length : run && !run.x ? run.s : -1;
  const steps: StepView[] = def.steps.map((st, i) => ({
    text: i <= s ? stepText(g, st, run, i === s) : '',
    sys: st.sys,
    icon: SYS_ICON[st.sys],
    state: i < s ? 'done' : i === s ? 'current' : 'ahead',
    said: i < s ? seenAt(def, i) : undefined,
  }));
  const v: QuestView = {
    id,
    title: def.title,
    kind: def.kind,
    status,
    level: def.band[1] < 99 ? `Level ${def.band[0]}-${def.band[1]}` : def.band[0] > 1 ? `Level ${def.band[0]}+` : 'Any level',
    giver: def.giver,
    clue: def.clue,
    nudges: def.nudges ? def.nudges.filter((_, i) => (run?.p ?? 0) >= NUDGE_AT[i]) : [],
    steps,
    pinned: q?.pin === id,
    fresh: status === 'available' && !offerSeen(g, id),
    reward: def.reward,
  };
  if (status === 'active' && run) {
    const c = stepCount(g, def, run);
    v.have = c.have;
    v.need = c.need;
    const part = def.steps[run.s].when?.part;
    if (part && !hourHidden(def, v.nudges)) {
      v.waitMs = msUntilPart(g.wallClock(), part);
      v.waitPart = part[0];
    }
  }
  // (a notice set aside in an earlier week or season starts afresh: `accept`)
  if (status === 'available' && run?.x && !(isNotice(id) && noticeCycle(id, run.t) !== noticeCycle(id, g.now))) v.resumes = run.s;
  if (status === 'active' && !handOverBlock(g, id)) {
    const h = standInGive(g, id)!;
    v.handOver = `Hand ${qtyName(h.c.id!, h.want)} to ${h.name}`;
  }
  return v;
}

/** The Questbook's lists (Q2 draws them): running (ready ones first), on offer, done (newest first). */
export function questbookLists(g: Game): { active: QuestView[]; available: QuestView[]; done: QuestView[] } {
  if (!bookOpen(g)) return { active: [], available: [], done: [] };
  const notices = postedNotices(g).map((d) => d.id);
  for (const id in g.p.quests?.a ?? {}) if (isNotice(id) && !notices.includes(id)) notices.push(id);
  const views = [...QUESTS.map((d) => d.id), ...notices].map((id) => questView(g, id)).filter((v): v is QuestView => !!v);
  const active = views.filter((v) => v.status === 'active' || v.status === 'ready').sort((a, b) => Number(b.status === 'ready') - Number(a.status === 'ready'));
  const available = views.filter((v) => v.status === 'available');
  const order = g.p.quests?.d ?? [];
  const done = views.filter((v) => v.status === 'done').sort((a, b) => order.indexOf(b.id) - order.indexOf(a.id));
  return { active, available, done };
}

/**
 * Who owns the HUD's goal slot and the world marker (the coexistence rule, §2): while a guided goal remains, the goal
 * keeps both and a pinned quest is a second line ("Quest: ...") with no marker; once every guided goal is done, the
 * pinned quest takes the slot and the marker. Never more than one marker.
 */
export interface QuestHud {
  slot: 'goal' | 'quest' | 'none';
  /** The pinned quest's line ("Quest: <title>: <step> 1/4"), shown as the second line or in the slot. */
  questLine?: string;
  questId?: string;
  marker: 'goal' | 'quest' | 'none';
  /** The marker spec of the pinned quest's step, when the quest owns the marker. */
  questMark?: GoalTargetSpec | 'zone';
}

export function questHud(g: Game): QuestHud {
  const guided = !!currentGoal(g.p.goalsDone, g.chunked);
  const pin = g.p.quests?.pin;
  const v = pin ? questView(g, pin) : null;
  if (!v || (v.status !== 'active' && v.status !== 'ready')) return guided ? { slot: 'goal', marker: 'goal' } : { slot: 'none', marker: 'none' };
  const cur = v.steps.find((s) => s.state === 'current');
  const line = v.status === 'ready' ? `Quest: ${v.title}: claim your reward` : `Quest: ${v.title}: ${cur?.text ?? ''}${v.need && v.need > 1 ? ` ${v.have}/${v.need}` : ''}`;
  if (guided) return { slot: 'goal', marker: 'goal', questLine: line, questId: pin };
  const run = g.p.quests!.a[pin!];
  const mark = v.status === 'active' ? defOf(g, pin!)!.steps[run.s].mark : undefined;
  const questMark = mark && mark !== 'none' ? mark : undefined;
  return { slot: 'quest', marker: questMark ? 'quest' : 'none', questLine: line, questId: pin, questMark };
}

/**
 * The one world marker, cheap enough for every frame (the renderer): the way the fingerpost or the Marchbook is showing, else the guided
 * goal's target while one remains, else the pinned quest's current step mark (a 'none' mark shows no marker; a 'zone'
 * one points at its land from outside). `key` changes when the target does.
 */
export function markerSpec(g: Game): { key: string; spec?: GoalTargetSpec } | null {
  const way = pageGoals.way;
  if (way) return { key: `way:${way.station}`, spec: { station: way.station } };
  const { look } = pageGoals;
  if (look) return { key: `look:${look.key}`, spec: look.spec };
  const own = ownMarker(g);
  if (!own) return null;
  // the goods for it are used up (and none is being worked): where they grow, not the bench they are for
  const feed = GOAL_FEEDS[own.key];
  if (feed && g.action?.type !== 'craft') {
    const short = ([mat, n]: readonly [string, number]) => g.craftHave(mat) < n;
    if (short(feed.needs) && (!feed.or || short(feed.or))) return { key: `${own.key}:feed`, spec: { node: feed.node } };
  }
  // the first firing: the logs before the clay, and again when the fire will not last on what is left
  if (own.key === 'fire' && fireWantsLogs(g)) return { key: 'fire:feed', spec: { node: 'tree_pine' } };
  // the tonic was sold or thrown away: what makes another, first
  if (own.key === 'quaff' && !g.p.inv.some((e) => e?.kind === 'mat' && e.id.startsWith('pot_') && MAT[e.id]?.heal))
    return g.craftHave('herb_dawnpetal') >= 2 || g.action?.type === 'craft' ? { key: 'quaff:brew', spec: { station: 'alembic' } } : { key: 'quaff:feed', spec: { node: 'herb_dawnpetal' } };
  // (a draught wants a scratch first: once hurt, nothing more to walk to)
  if (own.key === 'quaff' && g.p.hp < g.stats.maxHp) return { key: own.key };
  return own;
}

/** The marker the goal or the pinned quest asks for, whatever way is being shown (the fingerpost's list reads it). */
export function ownMarker(g: Game): { key: string; spec?: GoalTargetSpec } | null {
  const goal = currentGoal(g.p.goalsDone, g.chunked);
  if (goal) return { key: goal.id, spec: GOAL_TARGETS[goal.id] };
  const q = g.p.quests;
  const run = q?.pin ? q.a[q.pin] : undefined;
  const def = q?.pin ? defOf(g, q.pin) : undefined;
  if (!run || run.x || !def || run.s >= def.steps.length) return null;
  return { key: `q:${q!.pin}:${run.s}${run.who && run.who !== STAND_IN ? ':r' : ''}`, spec: stepMark(g, q!.pin!, def, run) };
}

/**
 * Where the pinned quest's current step points (markerSpec): its own mark, with a 'zone' mark resolved to the lands it
 * plays in (stepZones). A give role held by an adventurer points at the Contract Board, where their reserved Need hangs.
 */
function stepMark(g: Game, qid: string, def: QuestDef, run: QuestRun): GoalTargetSpec | undefined {
  const st = def.steps[run.s];
  if (st.role && run.who && run.who !== STAND_IN && roleBranch(st)?.act === 'give' && roleNeed(g.s, qid, refOf(g))) return { station: 'contracts' };
  const mark = st.mark;
  if (!mark || mark === 'none') return undefined;
  if (mark !== 'zone') return mark;
  const zones = stepZones(g, def, st);
  const real = stepLands(g, def, st);
  if (!real) return zones.length ? { zone: zones } : undefined;
  if (real.spot) return { spot: real.spot };
  if (real.here.includes(g.world.landAt!(g.p.x, g.p.y))) return undefined;
  return real.lands.length ? { zone: [...new Set(real.lands.map((l) => l.zone))], lands: real.lands.map((l) => l.name) } : undefined;
}

const PLACE_NAMES: readonly { id: string; name: string }[] = [...PLACES, ...WILD_LANDS, ...FIRST_LANDS];
/** A place's name, by its id. */
export const placeName = (id: string): string | undefined => PLACE_NAMES.find((p) => p.id === id)?.name;
const says = (text: string, name: string) => text.toLowerCase().includes(name.toLowerCase().replace(/^the /, ''));
/** The place a step's own words name openly, if any. */
const saidPlace = (st: StepDef): string | undefined => PLACE_NAMES.find((p) => says(st.text, p.name))?.id;

/** The place a step's deed is done at, where an earlier step has named it: "put your mark under BACK" is at the hut they went OUT from. */
const toldBefore = (def: QuestDef, st: StepDef): string | undefined =>
  leaves(st.goal).flatMap((c) => ('act' in c && c.act === 'use' && c.id ? [c.id] : [])).find((id) => def.steps.slice(0, def.steps.indexOf(st)).some((x) => saidPlace(x) === id));

/**
 * A 'zone' step whose place is for the player to find: its place goes unnamed in its words, or it is a riddle's that names
 * none. On a chunked realm, whose lands are the size of a solo world, naming the land or marking it would answer it.
 */
export function stepHides(def: QuestDef, st: StepDef): boolean {
  if (st.mark !== 'zone') return false;
  const site = PLACE_NAMES.find((p) => p.id === st.where?.site);
  return site ? !says(st.text, site.name) : def.kind === 'riddle' && !saidPlace(st);
}

export interface StepLands {
  /** The realm's own lands to head for, by the plan. */
  lands: { name: string; zone: number }[];
  /** Every land it can be done in, by name: `lands`, and the easier and harder ones of the same families, whose beasts, camps and ruins are the same. */
  here: string[];
  /** The place its words name, where this realm has it. */
  spot?: string;
}
/**
 * On a chunked realm, where a 'zone' step plays: the land of the place it names, else those of the open lands of its
 * families (stepZones) that suit the quest's levels, narrowed to what its words name. Empty: it says nothing (a step
 * that hides its place, or no such land is open). Null in the solo world, whose zones are its lands.
 */
export function stepLands(g: Game, def: QuestDef, st: StepDef): StepLands | null {
  const w = g.world;
  if (!w.landsOf || !w.landAt) return null;
  if (stepHides(def, st)) return { lands: [], here: [] };
  const said = saidPlace(st) ?? toldBefore(def, st);
  const ids = [st.where?.site, said, ...leaves(st.goal).map((c) => ('id' in c ? c.id : undefined))];
  for (const id of ids) {
    const at = id && PLACE_NAMES.some((p) => p.id === id) ? w.placeSpot?.(id) : null;
    const name = at && w.landAt(at.x, at.y);
    if (at && name) return { lands: [{ name, zone: w.farZoneAt ? w.farZoneAt(at.x, at.y) : w.zoneAt(at.x, at.y) }], here: [name], ...(id === said ? { spot: id } : {}) };
  }
  return landsFor(w, stepZones(g, def, st), def.band, st.text);
}

/** Words that send one out of the first town's gates. */
const BY_TOWN = /\bof town\b|\b[A-Z][a-z]+ Gate\b/;
function landsFor(w: GameWorld, zones: readonly number[], band: readonly [number, number], text = ''): StepLands {
  const said = zones.filter((z) => z > 0 && says(text, ZONES[z].name));
  const all = (said.length ? said : zones).flatMap((zone) => w.landsOf!([zone]).map((l) => ({ name: l.name, zone, fit: Math.min(l.band[1], band[1]) - Math.max(l.band[0], band[0]) + 1 })));
  const best = Math.max(0, ...all.map((l) => l.fit));
  let to = all.filter((l) => says(text, l.name));
  const named = to.length > 0;
  const town = w.towns?.[0];
  if (!named && town && BY_TOWN.test(text)) to = all.filter((l) => l.name === w.landAt!(town.x, town.y));
  if (!to.length) to = all.filter((l) => l.fit > 0 && l.fit * 2 >= best);
  return { lands: to.map(({ name, zone }) => ({ name, zone })), here: to.length ? (named ? to : all).map((l) => l.name) : [] };
}

/**
 * The lands a quest's card names, by a realm's own names: those its steps are in, else those of its zones; none for a quest
 * with a place to find. Null in the solo world.
 */
export function questLands(g: Game, def: QuestDef): string[] | null {
  const w = g.world;
  if (!w.landsOf || !w.landAt) return null;
  if (def.steps.some((st) => stepHides(def, st))) return [];
  const out = new Set<string>();
  for (const st of def.steps) if (st.mark === 'zone') for (const l of stepLands(g, def, st)!.lands) out.add(l.name);
  if (!out.size)
    for (const id of def.steps.map((st) => st.where?.site)) {
      const at = id && PLACE_NAMES.some((p) => p.id === id) ? w.placeSpot?.(id) : null;
      const name = at && w.landAt(at.x, at.y);
      if (name) out.add(name);
    }
  if (!out.size) for (const l of landsFor(w, (def.zones ?? []).filter((z) => z !== 0), def.band).lands) out.add(l.name);
  return [...out];
}

/**
 * The lands a 'zone' step plays in: its `where` (a zone, or the zone of its site), a camp goal's zone, else the quest's
 * outer zones (town only when it lists nothing else). Never more than the card already names.
 */
export function stepZones(g: Game, def: QuestDef, st: StepDef): number[] {
  const w = st.where;
  if (w?.zone !== undefined) return [w.zone];
  if (w?.site) {
    // (a chunked realm's place whose chunk sleeps: about where it stands)
    const at = g.world.stations.find((s) => s.id === w.site) ?? (g.world.places ?? []).find((p) => p.id === w.site) ?? g.world.placeSpot?.(w.site);
    if (at) return [g.world.zoneAt(at.x, at.y)];
  }
  for (const c of leaves(st.goal)) if ('act' in c && c.act === 'camp' && c.id?.startsWith('camp_')) return [+c.id.slice(5)];
  const zs = def.zones ?? [];
  const outer = zs.filter((z) => z !== 0);
  return outer.length ? outer : zs.slice();
}

/** A plain-text dump of the book (debug: `window.__game` in the console, `questDebug(__game)`). */
export function questDebugLines(g: Game): string[] {
  if (!bookOpen(g)) return ['Questbook: closed (goal gear not done).'];
  const L = questbookLists(g);
  const line = (v: QuestView) =>
    `${v.status.padEnd(9)} ${v.title}${v.pinned ? ' [pinned]' : ''}` +
    (v.status === 'active' ? ` step ${v.steps.findIndex((s) => s.state === 'current') + 1}/${v.steps.length} ${v.have}/${v.need}` : '');
  return [`Questbook${welcomeDue(g) ? ' (welcome page due)' : ''}:`, ...[...L.active, ...L.available, ...L.done].map(line)];
}
