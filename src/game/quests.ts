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
import type { Game } from './game';
import type { PlayerState } from './state';
import { countMat, removeMat } from './inventory';
import { placeFound } from './places';
import { GOAL_TARGETS, currentGoal, type GoalTargetSpec } from './goalmarker';
import { seasonDef, seasonIndex } from './seasons';
import { isFullMoon } from './ruins';
import { dist } from '../core/util';
import { DAY_CYCLE_MS, dayPhase, timeOfDay, type DayPart } from '../render/daylight';
import { MAT } from '../data/items';
import { SKILL_BY_ID } from '../data/skills';
import { BOOK_GOAL, MAX_ACTIVE, NUDGE_AT, QUEST, QUESTS, SYS_ICON, type ActKind, type Cond, type QuestDef, type StepDef } from '../data/quests';

/** One quest the player has taken (or shelved): its step, the step's count, when it was taken. */
export interface QuestRun {
  /** Current step index (= steps.length: every step done, the reward waits to be claimed). */
  s: number;
  /** Count toward the current step's act goal. */
  c: number;
  /** World time it was first accepted. */
  t: number;
  /** The adventurer playing the current step's role (Q1b). */
  who?: string;
  /** Seconds of play with it running (riddles: the nudges). */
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

export const newQuestSave = (): QuestSave => ({ v: 1, a: {}, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0 });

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
  q.seen = ids(o.seen, QUEST_CAPS.seen, qid);
  if (typeof o.title === 'string' && q.titles.includes(o.title)) q.title = o.title;
  q.pity = num(o.pity);
  if (o.w === 1) q.w = 1;
  if (o.rc && typeof o.rc === 'object' && !Array.isArray(o.rc))
    for (const k of Object.keys(o.rc).slice(0, QUEST_CAPS.rc)) if (k.length < 60 && Number.isFinite((o.rc as any)[k])) q.rc[k] = (o.rc as any)[k];
  let running = 0;
  let kept = 0;
  if (o.a && typeof o.a === 'object' && !Array.isArray(o.a))
    for (const id of Object.keys(o.a)) {
      const r = (o.a as any)[id];
      if (kept >= QUEST_CAPS.a || !qid(id) || q.d.includes(id) || !r || typeof r !== 'object') continue;
      const def = QUEST[id];
      const s = Math.floor(num(r.s));
      if (!def && s > QUEST_CAPS.steps) continue;
      const run: QuestRun = { s: def ? Math.min(s, def.steps.length) : s, c: Math.floor(num(r.c)), t: num(r.t) };
      if (typeof r.who === 'string' && r.who.length < 60) run.who = r.who;
      if (num(r.p) > 0) run.p = num(r.p);
      // a damaged save with too many running: the extra ones are shelved, never lost (an unknown quest keeps its flag)
      if (r.x === 1 || (def && running >= MAX_ACTIVE)) run.x = 1;
      else if (def) running++;
      q.a[id] = run;
      kept++;
    }
  if (typeof o.pin === 'string' && q.a[o.pin] && !q.a[o.pin].x) q.pin = o.pin;
  p.quests = q;
  return q;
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

/** Every place and station id this realm has (a quest's `sites` must all be here). */
function siteExists(g: Game, id: string): boolean {
  return g.world.stations.some((s) => s.id === id) || (g.world.places ?? []).some((p) => p.id === id);
}

function needsMet(g: Game, def: QuestDef): boolean {
  const n = def.needs;
  const done = g.p.quests?.d ?? [];
  if (n?.goals && !n.goals.every((x) => g.p.goalsDone.includes(x))) return false;
  if (n?.quests && !n.quests.every((x) => done.includes(x))) return false;
  if (n?.skill && g.level(n.skill[0]) < n.skill[1]) return false;
  if (g.level('combat') < (def.offerAt ?? def.band[0] - 3)) return false;
  return !def.sites || def.sites.every((s) => siteExists(g, s));
}

export function questStatus(g: Game, id: string): QuestStatus {
  const def = QUEST[id];
  if (!def || !bookOpen(g)) return 'locked';
  const q = g.p.quests;
  if (q?.d.includes(id)) return 'done';
  const run = q?.a[id];
  if (run && !run.x) return run.s >= def.steps.length ? 'ready' : 'active';
  return needsMet(g, def) ? 'available' : 'locked';
}

/** The quests on offer now (a shelved one included: taking it again resumes it). */
export const offer = (g: Game): QuestDef[] => (bookOpen(g) ? QUESTS.filter((d) => questStatus(g, d.id) === 'available') : []);

/** Running (or ready to claim) quests. */
export function activeRuns(g: Game): [QuestDef, QuestRun][] {
  const out: [QuestDef, QuestRun][] = [];
  const a = g.p.quests?.a;
  if (a) for (const id in a) if (!a[id].x && QUEST[id]) out.push([QUEST[id], a[id]]);
  return out;
}

const running = (g: Game) => activeRuns(g).filter(([d, r]) => r.s < d.steps.length).length;

/** Take a quest (or resume a shelved one). The reason when it can't be taken. */
export function accept(g: Game, id: string): true | string {
  if (questStatus(g, id) !== 'available') return 'That quest is not on offer.';
  if (running(g) >= MAX_ACTIVE) return `You can follow ${MAX_ACTIVE} quests at once. Set one aside first.`;
  const q = save(g);
  const run = q.a[id];
  if (run) delete run.x;
  else q.a[id] = { s: 0, c: 0, t: g.now };
  if (!q.seen.includes(id) && q.seen.length < QUEST_CAPS.seen) q.seen.push(id);
  g.system(`Quest taken: ${QUEST[id].title}.`, QUEST_COLOR);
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
  if (g.p.quests!.pin === id) delete g.p.quests!.pin;
  g.emit('quest', 'abandon', id);
  g.emit('quests');
  return true;
}

/** Pin a running quest (null: unpin). Accepting never pins by itself. */
export function pinQuest(g: Game, id: string | null): boolean {
  if (id === null) {
    if (g.p.quests) delete g.p.quests.pin;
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
  for (const id of list) if (!q.seen.includes(id) && QUEST[id] && q.seen.length < QUEST_CAPS.seen) q.seen.push(id);
  g.emit('quests');
}

/** Offers not yet seen in the book (the menu's "!" badge). */
export const newOffers = (g: Game): number => offer(g).filter((d) => !g.p.quests?.seen.includes(d.id)).length;

export const QUEST_COLOR = '#e8c87a';

// ---------------------------------------------------------------- goals

/** Is `c` a state check (no act in it)? A state goal is checked once a second, and at once when its step starts. */
const isState = (c: Cond): boolean => ('any' in c ? c.any.every(isState) : !('act' in c));

/** Does the state check hold now (act branches never do)? */
function stateHolds(g: Game, c: Cond): boolean {
  if ('any' in c) return c.any.some((x) => stateHolds(g, x));
  if ('have' in c) return countMat(g.p.inv, c.have) >= c.n;
  if ('level' in c) return g.level(c.level[0]) >= c.level[1];
  if ('depth' in c) return (g.p.deepest ?? 0) >= c.depth;
  if ('found' in c) return placeFound(g, c.found);
  return false;
}

/** The act branch of `c` an act matches (null: none). */
function actBranch(c: Cond, kind: ActKind, id: string | undefined): { act: ActKind; id?: string; n: number } | null {
  if ('any' in c) {
    for (const x of c.any) {
      const b = actBranch(x, kind, id);
      if (b) return b;
    }
    return null;
  }
  return 'act' in c && c.act === kind && (c.id === undefined || c.id === id) ? c : null;
}

/** How far the current step is, and how far it must go (a state check counts what it can see). */
export function stepCount(g: Game, def: QuestDef, run: QuestRun): { have: number; need: number } {
  const st = def.steps[run.s];
  if (!st) return { have: 1, need: 1 };
  const one = (c: Cond): { have: number; need: number } => {
    if ('any' in c) {
      let best = one(c.any[0]);
      for (const x of c.any) {
        const v = one(x);
        if (v.have / v.need > best.have / best.need) best = v;
      }
      return best;
    }
    if ('act' in c) return { have: Math.min(run.c, c.n), need: c.n };
    if ('have' in c) return { have: Math.min(countMat(g.p.inv, c.have), c.n), need: c.n };
    if ('level' in c) return { have: Math.min(g.level(c.level[0]), c.level[1]), need: c.level[1] };
    if ('depth' in c) return { have: Math.min(g.p.deepest ?? 0, c.depth), need: c.depth };
    return { have: placeFound(g, c.found) ? 1 : 0, need: 1 };
  };
  return one(st.goal);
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
};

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

/** The current step is done: take its goods, move on, and settle the next one (it may already hold). */
function finishStep(g: Game, id: string, def: QuestDef, run: QuestRun) {
  const st = def.steps[run.s];
  takeGoods(g, st);
  run.s++;
  run.c = 0;
  delete run.who;
  if (run.s >= def.steps.length) {
    g.system(`Quest complete: ${def.title}. Claim your reward in the Questbook.`, QUEST_COLOR);
    g.emit('quest', 'ready', id);
  } else {
    g.system(`${def.title}: ${st.text.replace(/\.$/, '')} — done.`, QUEST_COLOR);
    g.emit('quest', 'step', id);
  }
}

/** A step that starts with its state goal already met completes at once (and the next, and so on). */
function settle(g: Game, id: string) {
  const def = QUEST[id];
  const run = g.p.quests?.a[id];
  if (!def || !run || run.x) return;
  while (run.s < def.steps.length) {
    const st = def.steps[run.s];
    if (!isState(st.goal) || !stateHolds(g, st.goal) || missWhy(g, st)) break;
    finishStep(g, id, def, run);
  }
}

/**
 * The act bus's listener (Game.act): the current step of each running quest whose goal it matches counts it. With a
 * time, a place or goods asked for, the act counts only when they hold; otherwise the step answers with a near-miss line.
 */
export function onAct(g: Game, kind: ActKind, id: string | undefined, n: number, _extra?: string) {
  const a = g.p.quests?.a;
  if (!a) return;
  let changed = false;
  for (const qid in a) {
    const run = a[qid];
    const def = QUEST[qid];
    if (run.x || !def || run.s >= def.steps.length) continue;
    const st = def.steps[run.s];
    const b = actBranch(st.goal, kind, id);
    if (!b) continue;
    const why = missWhy(g, st);
    if (why) {
      g.toast(st.miss?.[why] ?? MISS_DEFAULT[why], '#cfc0a0');
      continue;
    }
    run.c += n;
    changed = true;
    if (run.c >= b.n) {
      finishStep(g, qid, def, run);
      settle(g, qid);
    } else g.emit('quest', 'tick', qid);
  }
  if (changed) g.emit('quests');
}

/** Once a second (Game.update): state checks of the running steps, the riddles' play time, the journal. */
export function tickQuests(g: Game) {
  const q = g.p.quests;
  if (!q) return;
  let changed = false;
  for (const id in q.a) {
    const run = q.a[id];
    const def = QUEST[id];
    if (run.x || !def || run.s >= def.steps.length) continue;
    if (def.kind === 'riddle') {
      const before = run.p ?? 0;
      run.p = before + 1;
      if ((before < NUDGE_AT[0] && run.p >= NUDGE_AT[0]) || (before < NUDGE_AT[1] && run.p >= NUDGE_AT[1])) g.emit('quest', 'nudge', id), (changed = true);
    }
    const st = def.steps[run.s];
    if (isState(st.goal) && stateHolds(g, st.goal) && !missWhy(g, st)) {
      finishStep(g, id, def, run);
      settle(g, id);
      changed = true;
    }
  }
  // the journal keeps the places whose lore the player has read
  const found = g.s.places?.found;
  if (found && found.length > q.j.length) for (const p of found) if (!q.j.includes(p) && q.j.length < QUEST_CAPS.j) q.j.push(p);
  if (changed) g.emit('quests');
}

/** Claim a finished quest's reward. */
export function claim(g: Game, id: string): boolean {
  if (questStatus(g, id) !== 'ready') return false;
  const def = QUEST[id];
  const q = g.p.quests!;
  const r = def.reward;
  if (r.gold) {
    g.credit('player', r.gold, 'quest');
    g.ledger('in', 'quest', r.gold);
  }
  for (const x of r.xp ?? []) g.addXp(x.skill, x.n);
  if (r.title && !q.titles.includes(r.title)) q.titles.push(r.title);
  delete q.a[id];
  q.d.push(id);
  if (q.pin === id) delete q.pin;
  const bits = [r.gold ? `${r.gold}g` : '', ...(r.xp ?? []).map((x) => `${x.n} ${SKILL_BY_ID[x.skill].name} xp`), r.title ? `the title ${r.title}` : ''].filter(Boolean);
  g.system(`Quest reward: ${def.title}${bits.length ? ` (${bits.join(', ')})` : ''}.`, QUEST_COLOR);
  g.toast(`Quest complete: ${def.title}`, QUEST_COLOR);
  g.emit('quest', 'claim', id);
  g.emit('quests');
  return true;
}

/** Wear an earned title (null: none). */
export function wearTitle(g: Game, title: string | null): boolean {
  const q = g.p.quests;
  if (!q) return false;
  if (title === null) delete q.title;
  else if (q.titles.includes(title)) q.title = title;
  else return false;
  g.emit('quests');
  return true;
}

// ---------------------------------------------------------------- views (the Questbook, Q2)

export interface StepView {
  text: string;
  sys: string;
  icon: string;
  state: 'done' | 'current' | 'ahead';
}

export interface QuestView {
  id: string;
  title: string;
  kind: QuestDef['kind'];
  status: QuestStatus;
  /** "Level 8-14". */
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
}

export function questView(g: Game, id: string): QuestView | null {
  const def = QUEST[id];
  if (!def) return null;
  const status = questStatus(g, id);
  const q = g.p.quests;
  const run = q?.a[id];
  const s = status === 'done' ? def.steps.length : run && !run.x ? run.s : -1;
  const steps: StepView[] = def.steps.map((st, i) => ({
    text: i <= s ? st.text : '',
    sys: st.sys,
    icon: SYS_ICON[st.sys],
    state: i < s ? 'done' : i === s ? 'current' : 'ahead',
  }));
  const v: QuestView = {
    id,
    title: def.title,
    kind: def.kind,
    status,
    level: `Level ${def.band[0]}-${def.band[1]}`,
    giver: def.giver,
    clue: def.clue,
    nudges: def.nudges ? def.nudges.filter((_, i) => (run?.p ?? 0) >= NUDGE_AT[i]) : [],
    steps,
    pinned: q?.pin === id,
    fresh: status === 'available' && !q?.seen.includes(id),
    reward: def.reward,
  };
  if (status === 'active' && run) {
    const c = stepCount(g, def, run);
    v.have = c.have;
    v.need = c.need;
    const part = def.steps[run.s].when?.part;
    if (part) {
      v.waitMs = msUntilPart(g.wallClock(), part);
      v.waitPart = part[0];
    }
  }
  if (status === 'available' && run?.x) v.resumes = run.s;
  return v;
}

/** The Questbook's lists (Q2 draws them): running (ready ones first), on offer, done (newest first). */
export function questbookLists(g: Game): { active: QuestView[]; available: QuestView[]; done: QuestView[] } {
  if (!bookOpen(g)) return { active: [], available: [], done: [] };
  const views = QUESTS.map((d) => questView(g, d.id)!);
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
  const guided = !!currentGoal(g.p.goalsDone);
  const pin = g.p.quests?.pin;
  const v = pin ? questView(g, pin) : null;
  if (!v || (v.status !== 'active' && v.status !== 'ready')) return guided ? { slot: 'goal', marker: 'goal' } : { slot: 'none', marker: 'none' };
  const cur = v.steps.find((s) => s.state === 'current');
  const line = v.status === 'ready' ? `Quest: ${v.title}: claim your reward` : `Quest: ${v.title}: ${cur?.text ?? ''}${v.need && v.need > 1 ? ` ${v.have}/${v.need}` : ''}`;
  if (guided) return { slot: 'goal', marker: 'goal', questLine: line, questId: pin };
  const run = g.p.quests!.a[pin!];
  const mark = v.status === 'active' ? QUEST[pin!].steps[run.s].mark : undefined;
  const questMark = mark && mark !== 'none' ? mark : undefined;
  return { slot: 'quest', marker: questMark ? 'quest' : 'none', questLine: line, questId: pin, questMark };
}

/**
 * The one world marker, cheap enough for every frame (the renderer): the guided goal's target while one remains, else
 * the pinned quest's current step mark (a 'zone' or 'none' mark shows no marker). `key` changes when the target does.
 */
export function markerSpec(g: Game): { key: string; spec?: GoalTargetSpec } | null {
  const goal = currentGoal(g.p.goalsDone);
  if (goal) return { key: goal.id, spec: GOAL_TARGETS[goal.id] };
  const q = g.p.quests;
  const run = q?.pin ? q.a[q.pin] : undefined;
  const def = q?.pin ? QUEST[q.pin] : undefined;
  if (!run || run.x || !def || run.s >= def.steps.length) return null;
  const mark = def.steps[run.s].mark;
  return { key: `q:${q!.pin}:${run.s}`, spec: mark && mark !== 'none' && mark !== 'zone' ? mark : undefined };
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
