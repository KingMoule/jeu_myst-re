// The Questbook (Quests Q2, docs/design/quests.md §2 and §8): the panel (tabs Active, Available, Done, Notices, Journal), the
// HUD's quest line, the welcome page, the riddle card and the feedback toasts. The runner is game/quests.ts: this file
// only reads its views and calls its actions (through `questOp`, the realm server's hook).
//
// - Coexistence rule (questHud): while a guided goal remains, the goal keeps the HUD slot and the marker; a pinned quest
//   is a second line ("Quest: ...") under it. Once the guided path is done, the pinned quest takes the slot.
// - A save already past `gear` (new or migrated) with guided goals still open: nothing pops up on load. The goal card
//   gets a second line, "The Questbook is open", and the menu entry a "!" badge until the welcome page is read.
// - The "!" badge is for the unread welcome page and new offers only.
// - Every action is a `quest*` op (game/ops.ts): the realm server runs it in `?realm=server`.
// - The Notices tab (Q11b) holds all that rotates: bounties, the week's riddle and Long Round, the season's rite, each with
//   the time it has left, taken or not. A notice also keeps its place in Available, Active and Done, like any quest.
// - Phone: the book is a bottom sheet; cards are folded (title, current step, Pin or Claim) and unfold on a tap to show
//   the clue and the rest. Buttons are 44 px there.
// Dressed with the interface kit (docs/design/look2-ui.md); panels/quests.css is layout only.
import './panels/quests.css';
import { emptyHtml, headHtml, keepFocus, needsHtml, plainCell, rowHtml, sectHtml, tagHtml, type Need } from './kit/kit';
import { countMat } from '../game/inventory';
import { MAT } from '../data/items';
import type { Game } from '../game/game';
import { STAND_IN, activeRuns, bookOpen, defOf, gates, newOffers, offer, offerSeen, questbookLists, questHud, questView, stepZones, welcomeDue, type QuestView } from '../game/quests';
import { roleNeed } from '../game/needs';
import { zoneLabel } from '../game/goalmarker';
import { act } from '../game/ops';
import { BOOK_GOAL, NUDGE_AT, QUEST, QUEST_WELCOME, type QuestDef, type Reward, type StepDef, type SysIcon } from '../data/quests';
import { PLACE } from '../data/places';
import { ZONES } from '../data/monsters';
import { SKILL_BY_ID } from '../data/skills';
import { escapeHtml } from '../core/util';
import { taughtName } from '../data/recipes';
import { KEEPSAKE, KEEPSAKES } from '../data/homestead';
import { keepsakeEarned, mountedTrophies } from '../game/homestead';
import { chaseOdds, chestSpec, claimedUniques, owedUniques, pityBonus } from '../game/questrewards';
import { ROUND_GOAL, ROUND_ID, longRound } from '../game/longround';
import { lastOnRoad } from '../game/roundseen';
import { WEEK_ID, WEEK_LEN, noticeCycle, noticePosted, weekIndex } from '../game/notices';
import { seasonAt } from '../game/seasons';
import { RITES } from '../data/questrites';
import { currentGoal } from '../game/goalmarker';
import { liveNotices } from '../game/questboard';
import { BOUNTY_BAND, BOUNTY_SHARE, articleFor, spoilWord } from '../data/questboard';
import { ELITE_MOD } from '../data/elites';
import { MONSTER } from '../data/monsters';
import { signs } from './kit/signs';

export type BookTab = 'active' | 'available' | 'done' | 'notices' | 'journal';
export const BOOK_TABS: readonly [BookTab, string][] = [
  ['active', 'Active'],
  ['available', 'Available'],
  ['done', 'Done'],
  ['notices', 'Timed'],
  ['journal', 'Journal'],
];
/** The book's colour (the runner's chat lines use the same). */
export const BOOK_COLOR = '#e8c87a';
export const BOOK_ICON = '📖';

// ------------------------------------------------------------------ the ops (realm server)

/** The book's actions: the `quest*` ops of game/ops.ts (run here in the solo game, sent to the realm server there). */
export type QuestOpName = 'questAccept' | 'questAbandon' | 'questPin' | 'questClaim' | 'questTitle' | 'questWelcome' | 'questSeen' | 'questHandOver';

/** Run a quest op through `act` (solo: at once; `?realm=server`: the server runs it and its patch brings the result). */
export function questOp(g: Game, op: QuestOpName, ...args: unknown[]): unknown {
  return (act as (g: Game, op: string, ...a: unknown[]) => unknown)(g, op, ...args);
}

// ------------------------------------------------------------------ the model (pure: tests/questbook.test.ts)

const SYS_NAME: Partial<Record<SysIcon, string>> = {
  worldboss: 'World boss',
  place: 'A place',
  adventurers: 'Adventurers',
  camp: 'Camp',
  field: 'Tilled Field',
  hearth: 'Hearth',
  contracts: 'Contract Board',
  party: 'Company',
  workbench: 'Workbench',
  market: 'Trading Post',
  crag: 'The crags',
  yard: "Mason's Yard",
  hones: 'Hones',
  elites: 'Elites',
  works: "The realm's works",
  alembic: 'Alembic',
  caravans: 'Caravans',
  dungeon: 'The Hollow Stair',
  enchanting: 'Enchanting',
  talismans: 'Talismans',
  ruins: 'Old-realm ruins',
  rift: 'Rifts',
  factor: "Factor's Counter",
  croft: 'Your croft',
};
export const sysName = (s: SysIcon) => SYS_NAME[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A reward as short parts ("150g", "400 Cooking xp", "the title Good Company", "a reward chest"). A chest that may
 * hold a unique says that it may, never which or how likely; one that pays what is owed, while any unique is (`owed`: how many).
 */
export function rewardBits(r: Reward, owed = 0): string[] {
  return rewardParts(r, owed).map(([, words]) => words);
}

/** The same, each with the picture of its cell. */
function rewardParts(r: Reward, owed = 0): [pic: string, words: string][] {
  const out: [string, string][] = [];
  if (r.gold) out.push(['💰', `${r.gold}g`]);
  for (const x of r.xp ?? []) out.push([SKILL_BY_ID[x.skill]?.icon ?? '✦', `${x.n} ${SKILL_BY_ID[x.skill]?.name ?? x.skill} xp`]);
  const chest = chestSpec(r.chest);
  if (chest) {
    const unique = chaseOdds(chest, 0, owed) > 0;
    out.push(['🎁', chest.small ? 'a small reward chest' : unique ? `a reward chest (it may hold a unique${chest.owed ? ' owed to you' : ''})` : 'a reward chest']);
  }
  if (r.keepsake) out.push([KEEPSAKE[r.keepsake]?.icon ?? '🎁', `the keepsake ${KEEPSAKE[r.keepsake]?.name ?? r.keepsake}`]);
  if (r.teaches) out.push(['📜', `Teaches: ${taughtName(r.teaches)}`]);
  if (r.title) out.push(['✦', `the title ${r.title}`]);
  return out;
}

/** "Dusk in 12 min" / "Dusk now" for a timed step (null: no window). */
export function waitLine(v: Pick<QuestView, 'waitMs' | 'waitPart'>): string | null {
  if (!v.waitPart) return null;
  const ms = v.waitMs ?? 0;
  if (ms <= 0) return `${v.waitPart} now`;
  const min = Math.max(1, Math.ceil(ms / 60_000));
  return `${v.waitPart} in ${min} min`;
}

export interface StepCard {
  icon: string;
  sys: string;
  state: 'done' | 'current' | 'ahead';
  /** The objective line (empty for steps ahead: only their icon shows). */
  text: string;
  /** Under a done step: what it showed (StepView.said). */
  said?: string;
}

export interface QuestCard {
  id: string;
  title: string;
  kind: QuestDef['kind'];
  status: QuestView['status'];
  level: string;
  /** "Found at the Old Lookout". */
  found: string;
  /** The zones it plays in, by name. */
  zones: string[];
  clue?: string;
  nudges: string[];
  /** Riddles, and errands with hints: when the next one unlocks ("A hint after 14 more minutes with this riddle taken."). */
  nextHint?: string;
  gloss: string[];
  steps: StepCard[];
  /** The current step's index (0-based), and how many steps. */
  stepNo: number;
  stepCount: number;
  have?: number;
  need?: number;
  /** "Dusk in 12 min". */
  wait?: string;
  pinned: boolean;
  fresh: boolean;
  resumes?: number;
  reward: string[];
  /** The picture of each reward's cell, in the same order. */
  pics: string[];
  /** The goods the current step asks for and its words name, with what the bags hold. */
  needs?: Need[];
  journal: string;
  /** The current step's goods can go to its stand-in here: the button's words (Quests Q1b). */
  handOver?: string;
  /** The Long Round: its road and hand, who was last seen on the road (`withBook`). */
  round?: { names: string; now: boolean; last: string | null };
  /** Q11c: what its chest may pay, on a card not yet done whose chest pays what is owed (`withBook`); [] when nothing is. */
  owed?: OwedLine[];
  /** On the Notices tab: the time it has left, and the phone's shorter words. */
  notice?: { line: string; short: string };
}
/** A unique owed to the player: its name, and its lore line under it. */
export interface OwedLine {
  name: string;
  lore: string;
}

/** Every keepsake earned, hung or not (the Journal). */
function keepsakeList(g: Game): { name: string; icon: string; hung: boolean; wall: boolean }[] {
  const hung = new Set(mountedTrophies(g.s).map((t) => t.id));
  const wall = !!g.s.homestead?.lv.trophywall;
  return KEEPSAKES.filter((k) => keepsakeEarned(g.s, k.id)).map((k) => ({ name: k.name, icon: k.icon, hung: hung.has(k.id), wall }));
}

/** A role step's `{key}`: the adventurer playing it, else a plain word. */
const roleText = (text: string, who: string | undefined) => text.replace(/\{(\w+)\}/g, (_, k: string) => who ?? `a ${k}`);

/** Where `words` name a good (lower case; -1: they do not): by its whole name, or by its last word (`short`: "the 3 tonics"). */
function saidAt(words: string, name: string, short: boolean): number {
  const n = short ? name.slice(name.lastIndexOf(' ') + 1) : name;
  const at = [n, n.replace(/y$/, 'ies')].map((x) => words.search(new RegExp(`(?<![a-z-])${x.replace(/[^a-z ]/g, '\\$&')}(?:s|es)?(?![a-z-])`)));
  return Math.max(...at);
}

/**
 * The current step's goods as chips, in the order its words name them: what it holds, gathers or gives; goods of which
 * one will do have an "or" between them. Only what the words name: what a step leaves to be found out (a riddle's, a
 * shrine's request) is never told by a chip. A good may go by its last word beside one that is named in full. After them,
 * what the step only advises.
 */
export function stepNeeds(g: Game, st: StepDef, words: string, given: number): Need[] {
  const goods = (st.holding ?? []).map((x) => ({ ...x, alt: false }));
  const add = (c: StepDef['goal'], alt: boolean): void => {
    if ('any' in c) return c.any.forEach((x) => add(x, true));
    const x = 'have' in c ? { id: c.have, qty: c.n } : 'act' in c && c.act === 'give' && c.id ? { id: c.id, qty: c.n - given } : null;
    if (x && !goods.some((o) => o.id === x.id)) goods.push({ ...x, alt });
  };
  add(st.goal, false);
  const said = words.toLowerCase();
  const asked = goods.filter((x) => x.qty > 0 && MAT[x.id]).map((x) => ({ ...x, name: MAT[x.id].name.toLowerCase(), at: -1 }));
  for (const x of asked) x.at = saidAt(said, x.name, false);
  if (asked.some((x) => x.at >= 0)) for (const x of asked) if (x.at < 0) x.at = saidAt(said, x.name, true);
  const told = asked.filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  const first = told.find((x) => x.alt);
  const wise = (st.advised ?? []).filter((x) => saidAt(said, MAT[x.id].name.toLowerCase(), false) >= 0);
  return [
    ...told.map((x) => ({ id: x.id, need: x.qty, have: countMat(g.p.inv, x.id), ...(x.alt && x !== first ? { or: true } : {}) })),
    ...wise.map((x) => ({ id: x.id, need: x.qty, have: countMat(g.p.inv, x.id), advised: true })),
  ];
}

export function questCard(g: Game, v: QuestView): QuestCard {
  const def = defOf(g, v.id)!;
  const run = g.p.quests?.a[v.id];
  const cur = v.steps.findIndex((s) => s.state === 'current');
  const c: QuestCard = {
    id: v.id,
    title: v.title,
    kind: v.kind,
    status: v.status,
    level: v.level,
    found: def.found ?? '',
    zones: (def.zones ?? []).map((z) => ZONES[z]?.name).filter((x): x is string => !!x),
    clue: v.clue,
    nudges: v.nudges,
    gloss: def.gloss ?? [],
    steps: v.steps.map((s) => ({ icon: s.icon, sys: sysName(s.sys as SysIcon), state: s.state, text: s.text ? roleText(s.text, s.state === 'current' ? run?.who : undefined) : '', said: s.said })),
    stepNo: cur < 0 ? v.steps.length : cur,
    stepCount: v.steps.length,
    have: v.have,
    need: v.need,
    pinned: v.pinned,
    fresh: v.fresh,
    resumes: v.resumes,
    reward: rewardBits(v.reward),
    pics: rewardParts(v.reward).map(([pic]) => pic),
    journal: def.journal,
  };
  if (v.status === 'active' && run && cur >= 0) {
    const needs = stepNeeds(g, def.steps[run.s], c.steps[cur].text, run.c);
    if (needs.length) c.needs = needs;
  }
  const w = waitLine(v);
  if (w && v.status === 'active') c.wait = w;
  if (v.handOver) c.handOver = v.handOver;
  if (v.kind !== 'rite' && v.status === 'active' && def.nudges && v.nudges.length < def.nudges.length) {
    const left = Math.max(1, Math.ceil((NUDGE_AT[v.nudges.length] - (run?.p ?? 0)) / 60));
    c.nextHint = `${v.nudges.length ? 'Another hint' : 'A hint'} after ${left} more minute${left > 1 ? 's' : ''} with this ${v.kind === 'riddle' ? 'riddle' : 'errand'} taken.`;
  }
  return c;
}

/**
 * What only the book shows on a card: what is owed, when its chest pays that (until the quest is done), and the Long
 * Round's own lines. Any other card comes back as it is. Not in `questCard`: the HUD never needs them.
 */
function withBook(g: Game, c: QuestCard, owed: OwedLine[]): QuestCard {
  const reward = defOf(g, c.id)!.reward;
  if (c.status !== 'done' && chestSpec(reward.chest)?.owed) {
    c.owed = owed;
    c.reward = rewardBits(reward, owed.length);
  }
  if (c.id !== ROUND_ID) return c;
  const run = g.p.quests?.a[c.id];
  const week = weekIndex(g.now);
  const r = longRound(g, run && !run.x ? weekIndex(run.t) : week);
  if (!r) return c;
  c.round = { names: `${r.road.label}, then ${r.hand.label}`, now: r.week === week, last: lastOnRoad(g, r.road.id) };
  return c;
}

/** The HUD's quest line: the pinned quest (or a pointer to the book), and whether it holds the slot. */
export interface HudQuest {
  /** 'second': a line under the guided goal; 'slot': the goal card is the quest's; 'none'. */
  place: 'second' | 'slot' | 'none';
  /** The pinned quest, when there is one. */
  id?: string;
  icon: string;
  /** "Quest:" line words. */
  title: string;
  /** The current step's line (slot: shown under the title). */
  step?: string;
  /** "2/4" (only when the step counts more than one). */
  count?: string;
  wait?: string;
  ready?: boolean;
  /** Nobody pinned it: a beginner's errand, told with its step (place 'second'). */
  lead?: boolean;
  /** Not a pinned quest: a pointer to the book ("The Questbook is open"). */
  hint?: boolean;
  /** Where the step plays when it has no exact spot: its land ('zone' marks), or the board a role's notice hangs on. */
  area?: HudArea;
}

/** The step's area chip: `here` once the player stands in it (the marker then keeps quiet). */
export interface HudArea {
  icon: string;
  text: string;
  here: boolean;
}

/**
 * The pinned step's area (pure on the game): a give role held by an adventurer hangs a reserved notice on the Contract
 * Board; a 'zone' step plays somewhere in its lands (quests.ts stepZones), named the way the card names them.
 */
export function hudArea(g: Game, id: string): HudArea | undefined {
  const run = g.p.quests?.a[id];
  const def = defOf(g, id);
  if (!run || run.x || !def || run.s >= def.steps.length) return undefined;
  const st = def.steps[run.s];
  if (st.role && run.who && run.who !== STAND_IN && roleNeed(g.s, id)) return { icon: '📜', text: 'Their Need is on the Contract Board', here: false };
  if (st.mark !== 'zone') return undefined;
  const zones = stepZones(g, def, st);
  if (!zones.length) return undefined;
  const at = g.world.zoneAt(g.p.x, g.p.y);
  if (zones.includes(at)) return { icon: '📍', text: `Somewhere here, in ${zoneLabel(at)}`, here: true };
  return { icon: '🧭', text: `Head to ${zones.map(zoneLabel).join(' or ')}`, here: false };
}

/** The running quest taken last. */
const lastTaken = (g: Game): string | undefined => activeRuns(g).reduce<[string, number] | undefined>((a, [d, r]) => (a && a[1] >= r.t ? a : [d.id, r.t]), undefined)?.[0];

export function hudQuest(g: Game): HudQuest {
  const none: HudQuest = { place: 'none', icon: '', title: '' };
  if (!bookOpen(g)) return none;
  const guided = !!currentGoal(g.p.goalsDone, g.chunked);
  const h = questHud(g);
  // (before the book has a use of its own, the errand taken last leads: a beginner knows nothing of pins)
  const lead = !h.questId && guided && !g.p.goalsDone.includes(BOOK_GOAL) ? lastTaken(g) : undefined;
  const id = h.questId ?? lead;
  if (id) {
    const v = questView(g, id)!;
    const c = questCard(g, v);
    const cur = c.steps[c.stepNo];
    return {
      place: guided ? 'second' : 'slot',
      id: v.id,
      icon: v.status === 'ready' ? '✓' : cur?.icon ?? BOOK_ICON,
      title: v.title,
      step: v.status === 'ready' ? 'Done! Claim your reward in the Questbook.' : cur?.text,
      count: v.status === 'active' && c.need && c.need > 1 ? `${c.have}/${c.need}` : undefined,
      wait: c.wait,
      ready: v.status === 'ready',
      ...(lead && { lead: true }),
      area: v.status === 'active' ? hudArea(g, v.id) : undefined,
    };
  }
  // no pin: a pointer to the book when it has something to say
  if (welcomeDue(g)) return { place: guided ? 'second' : 'slot', icon: BOOK_ICON, title: 'The Questbook is open', hint: true };
  const L = questbookLists(g);
  const ready = L.active.find((v) => v.status === 'ready');
  if (ready) return { place: guided ? 'second' : 'slot', id: ready.id, icon: '✓', title: `Reward waiting: ${ready.title}`, hint: true, ready: true };
  if (guided) return none;
  if (L.active.length) return { place: 'slot', icon: BOOK_ICON, title: 'No quest pinned', step: 'Pin one in the Questbook to follow it here.', hint: true };
  if (L.available.length) return { place: 'slot', icon: BOOK_ICON, title: `${L.available.length} quest${L.available.length > 1 ? 's' : ''} on offer`, step: 'Take one from the Questbook.', hint: true };
  return none;
}

/** The menu entry's badge: "!" for the unread welcome page or offers not seen yet, else none. */
export const bookBadge = (g: Game): string | null => (bookOpen(g) && (welcomeDue(g) || newOffers(g) > 0) ? '!' : null);

/** Everything the book shows (pure; the panel draws it). */
export function questbookModel(g: Game) {
  const L = questbookLists(g);
  const owed = owedUniques(g).map((u): OwedLine => ({ name: u.name, lore: u.lore }));
  const card = (v: QuestView) => withBook(g, questCard(g, v), owed);
  const q = g.p.quests;
  const done = L.done.map(card);
  return {
    open: bookOpen(g),
    welcome: welcomeDue(g),
    badge: bookBadge(g),
    active: L.active.map(card),
    available: L.available.map(card),
    gates: gates(g).map((x) => `${x.who}: ${x.needs.map(([s, n]) => `${SKILL_BY_ID[s].name} ${n}`).join(', ')}`),
    done,
    journal: {
      titles: q?.titles ?? [],
      worn: q?.title,
      keepsakes: keepsakeList(g),
      stirs: Math.round(pityBonus(q) * 100),
      // (null until a quest with a unique in its chest is claimed: nothing to explain yet)
      owed: claimedUniques(g).size ? owed : null,
      pages: done.map((c) => ({ title: c.title, text: c.journal })),
      places: (q?.j ?? []).map((id) => PLACE[id]?.name).filter((x): x is string => !!x),
    },
    hud: hudQuest(g),
    // R2-live: on a realm's page no bounty walks, and a Long Round that waits on the Stair never opens
    sighted: g.sim.mirrored,
    roundShut: roundShut(g),
    notices: g.sim.mirrored ? [] : noticeCards(g),
    combat: g.level('combat'),
    board: noticeBoard(g, card),
  };
}

/** One of the board's notices on the Notices tab: its time left in words, and its card while it can be taken or is running. */
export interface NoticeSlot {
  id: string;
  title: string;
  rite: boolean;
  line: string;
  short: string;
  card?: QuestCard;
}

/** R2-live: a realm's page has no Stair to go down, and the Long Round waits on that. */
const roundShut = (g: Game): boolean => g.sim.mirrored && !g.p.goalsDone.includes(ROUND_GOAL);

/** Q11b: the week's riddle, the Long Round and the season's rite, posted now or still running from an earlier cycle. */
export function noticeBoard(g: Game, card: (v: QuestView) => QuestCard): NoticeSlot[] {
  if (!bookOpen(g)) return [];
  const out: NoticeSlot[] = [];
  for (const id of [WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]) {
    if (id === ROUND_ID && roundShut(g)) continue;
    const v = questView(g, id);
    const taken = v?.status === 'active' || v?.status === 'ready';
    if (!v || (!taken && !noticePosted(g, id))) continue;
    const rite = id !== WEEK_ID && id !== ROUND_ID;
    const t = dhm(rite ? seasonAt(g.now).end - g.now : (weekIndex(g.now) + 1) * WEEK_LEN - g.now);
    let [line, short] = rite ? [`Leaves with the season, in ${t}`, `Leaves in ${t}`] : [`New one in ${t}`, `New one in ${t}`];
    if (taken)
      [line, short] =
        noticeCycle(id, g.p.quests!.a[id].t) === noticeCycle(id, g.now)
          ? [`Yours until it is done · the board changes in ${t}`, 'Yours to finish']
          : [`From an earlier ${rite ? 'season' : 'week'} · it still pays`, 'It still pays'];
    else if (v.status === 'done') [line, short] = [rite ? `Done this season · next rite in ${t}` : `Done this week · next one in ${t}`, `Next one in ${t}`];
    else if (v.status === 'locked') [line, short] = shutLine(g, defOf(g, id)!);
    // R2-live: on a realm's page a rite says how it stands, never when its season ends
    if (rite && g.sim.mirrored && v.status !== 'locked') line = short = !taken ? (v.status === 'done' ? 'Done this season' : '') : noticeCycle(id, g.p.quests!.a[id].t) === noticeCycle(id, g.now) ? 'Yours to finish' : 'It still pays';
    out.push({ id, title: v.title, rite, line, short, card: taken || v.status === 'available' ? card(v) : undefined });
  }
  return out;
}

/** Why a posted notice cannot be taken yet: a quest before it, the Combat level, a guided goal. */
function shutLine(g: Game, def: QuestDef): [string, string] {
  const before = def.needs?.quests?.find((x) => !g.p.quests?.d.includes(x));
  if (before) return [`Opens after "${QUEST[before]?.title ?? before}"`, 'Not open yet'];
  const cl = def.offerAt ?? def.band[0] - 3;
  if (g.level('combat') < cl) return [`Opens at Combat ${cl}`, `Opens at Combat ${cl}`];
  return [def.id === ROUND_ID ? 'Opens once you have been down the Hollow Stair' : 'Not open yet', 'Not open yet'];
}

/** Quests Q7: the board's live bounties (one per band, this realm half-day), with their claim if any. */
export function noticeCards(g: Game) {
  return liveNotices(g).map(({ bounty: b, claim: c }) => {
    const mod = ELITE_MOD[b.mod];
    const shareLeft = c ? Math.max(0, c.at + BOUNTY_SHARE - g.now) : 0;
    const modLabel = mod.label.toLowerCase();
    return {
      level: b.level,
      title: `Wanted: ${b.name}`,
      what: `${articleFor(modLabel) === 'an' ? 'An' : 'A'} ${modLabel} ${MONSTER[b.kind]?.name.toLowerCase() ?? 'beast'} in ${ZONES[BOUNTY_BAND[b.band].zone].name} (level ${b.level}). ${mod.desc}`,
      pay: `${b.gold}g and a rare-or-better spoil; a second spoil if you take it without dying. ${spoilWord(b.mod)} Anyone who struck it in the last ${Math.round(BOUNTY_SHARE / 60)} minutes before it falls gets a share.`,
      endsIn: Math.max(0, b.endsAt - g.now),
      claimedBy: c ? (c.by === g.p.name ? 'you' : c.by) : null,
      paid: c?.paid ?? 0,
      line: c?.line ?? null,
      shareLeft,
    };
  });
}
export type NoticeCard = ReturnType<typeof noticeCards>[number];

/** Time left with days: "2d 3h", "3h 20m", "20m". */
const dhm = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : hm(s));
const hm = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.max(1, Math.round(s / 60))}m`);

export function noticeHtml(n: NoticeCard): string {
  const status = n.claimedBy
    ? `<div class="q-step done">Claimed by ${esc(n.claimedBy)}${n.paid ? ` · you were paid ${n.paid}g` : ''}${n.shareLeft > 0 ? ` · share window ${hm(n.shareLeft)}` : ''}</div>${n.line ? `<div class="dim fs-xs">"${esc(n.line)}"</div>` : ''}`
    : `<div class="q-step">Open · leaves the board in ${hm(n.endsIn)}</div>`;
  return `<div class="card q-card notice${n.claimedBy ? ' claimed' : ''}"><div class="q-title">${esc(n.title)}</div><div class="q-clue">${esc(n.what)}</div><div class="dim fs-xs">${esc(n.pay)}</div>${status}</div>`;
}
export type QuestbookModel = ReturnType<typeof questbookModel>;

// ------------------------------------------------------------------ HTML

const esc = escapeHtml;

/** The HUD quest line under the guided goal (place 'second'), or the whole goal card (place 'slot'). */
export function hudQuestHtml(h: HudQuest, keyHint: string): string {
  if (h.place === 'none') return '';
  const count = h.count ? ` <span class="q-n">${h.count}</span>` : '';
  const wait = h.wait ? ` <span class="q-wait">${esc(h.wait)}</span>` : '';
  const cls = `q-line${h.ready ? ' ready' : ''}${h.hint ? ' hint' : ''}`;
  const area = h.area ? `<div class="q-area${h.area.here ? ' here' : ''}"><span aria-hidden="true">${h.area.icon}</span> ${esc(h.area.text)}</div>` : '';
  if (h.place === 'second') {
    const label = h.hint ? '' : '<span class="q-lbl">Quest:</span> ';
    return `<div class="${cls}" role="button" tabindex="0" data-qline="${h.id ?? ''}" title="Open the Questbook${keyHint}"><span class="q-ic">${h.icon}</span><span class="q-t">${label}${esc(h.title)}${h.lead && h.step ? `<div class="q-step">${esc(h.step)}</div>` : ''}${area}</span>${count}${wait}</div>`;
  }
  const sub = h.step ? `<div class="q-step">${esc(h.step)}${count}${wait}</div>${area}` : '';
  return `<div class="${cls} slot" role="button" tabindex="0" data-qline="${h.id ?? ''}" title="Open the Questbook${keyHint}"><div class="g-title"><span class="q-ic">${h.icon}</span> ${h.hint ? '' : '<span class="q-lbl">Quest:</span> '}${esc(h.title)}</div>${sub}<div class="dim fs-xs q-foot">${h.hint ? 'Questbook' : 'Pinned quest'}${keyHint ? ` · ${keyHint.replace(/^ \(|\)$/g, '')} to open` : ''}</div></div>`;
}

const needsLine = (c: QuestCard): string => (c.needs ? needsHtml(c.needs) : '');
/** "1/2" of the current step, unless a chip already says it (a step that only asks for goods to be held). */
const countHtml = (c: QuestCard): string => (c.need && c.need > 1 && !c.needs?.some((n) => !n.advised && n.need === c.need && Math.min(n.have, n.need) === c.have) ? `<span class="qs-n">${c.have}/${c.need}</span>` : '');

function stepsHtml(c: QuestCard): string {
  const rows: string[] = [];
  const ahead: StepCard[] = [];
  c.steps.forEach((s) => {
    if (s.state === 'ahead') return void ahead.push(s);
    if (s.state === 'done') return void rows.push(`<li class="qs done"><span class="qs-ic">✓</span><span class="qs-t">${esc(s.text)}${s.said ? `<span class="qs-said">${esc(s.said)}</span>` : ''}</span></li>`);
    const wait = c.wait ? `<span class="qs-wait">${esc(c.wait)}</span>` : '';
    rows.push(`<li class="qs cur"><span class="qs-ic" title="${esc(s.sys)}">${s.icon}</span><div class="qs-t">${esc(s.text)}${needsLine(c)}</div>${countHtml(c)}${wait}</li>`);
  });
  if (ahead.length)
    rows.push(
      `<li class="qs ahead"><span class="qs-lbl">Ahead:</span>${ahead.map((s) => `<span class="qs-chip" title="${esc(s.sys)}" aria-label="${esc(s.sys)}">${s.icon}</span>`).join('')}</li>`,
    );
  return rows.length ? `<ol class="q-steps">${rows.join('')}</ol>` : '';
}

/** The uniques owed to the player: each name, its lore line under it (the Journal, and the card of a chest that pays them). */
const owedHtml = (list: readonly OwedLine[]): string => list.map((u) => `<div class="q-page"><b>${esc(u.name)}</b><div class="q-journal">${esc(u.lore)}</div></div>`).join('');

/** Under a card's head: a notice's time left (Notices tab), the Long Round's road and hand and who was last seen on it. */
function headLines(c: QuestCard, phone: boolean): string {
  const out: string[] = [];
  const left = c.notice && (phone ? c.notice.short : c.notice.line);
  if (left) out.push(`<div class="q-next fs-xs">${esc(left)}</div>`);
  if (c.round) out.push(`<div class="q-sub">${!phone && c.round.now ? 'This week: ' : ''}${esc(c.round.names)}</div>`);
  if (c.round?.last) out.push(`<div class="q-sub dim fs-xs">${phone ? 'Last seen' : 'Last on this road'}: ${esc(c.round.last)}</div>`);
  return out.join('');
}

/** A quest card. `folded` (phone): only the title, the current step and the main buttons; null: not foldable (desktop). */
export function cardHtml(c: QuestCard, folded: boolean | null): string {
  const tag =
    c.status === 'ready' ? tagHtml('Ready', 'gold') : c.fresh ? tagHtml('New', 'gold') : c.pinned ? tagHtml('Pinned', 'gold') : c.resumes !== undefined ? tagHtml('Set aside') : '';
  const kind = c.kind === 'riddle' ? 'Riddle' : c.kind === 'chain' ? 'Errand' : 'Rite';
  const where = [c.found, c.zones.length ? c.zones.join(', ') : ''].filter(Boolean).map(esc).join(' · ');
  const progress = c.status === 'active' ? ` · step ${c.stepNo + 1} of ${c.stepCount}` : c.status === 'available' ? ` · ${c.stepCount} step${c.stepCount > 1 ? 's' : ''}` : '';
  const head = `<div class="q-head" data-qfold="${c.id}"><span class="q-name">${esc(c.title)}</span>${tag}<span class="spacer"></span>${tagHtml(esc(c.level))}${folded !== null ? `<span class="q-fold" aria-hidden="true">${folded ? '▸' : '▾'}</span>` : ''}</div>
    <div class="q-sub dim fs-xs">${kind}${progress}${where ? ` · ${where}` : ''}</div>${headLines(c, folded !== null)}`;
  // the buttons, the main one last
  const btns: string[] = [];
  if (c.status === 'active' || c.status === 'ready') btns.push(`<button data-qa="pin" data-q="${c.id}" class="${c.pinned ? 'on' : ''}" title="${c.pinned ? 'Stop following it on screen' : 'Follow it on screen, under your goal'}">${c.pinned ? 'Unpin' : 'Pin'}</button>`);
  if (c.handOver) btns.push(`<button class="primary" data-qa="handover" data-q="${c.id}">${esc(c.handOver)}</button>`);
  if (c.status === 'ready') btns.push(`<button class="primary q-claim" data-qa="claim" data-q="${c.id}">Claim reward</button>`);
  if (c.status === 'available') btns.push(`<button class="primary" data-qa="accept" data-q="${c.id}">${c.resumes !== undefined && c.resumes > 0 ? `Resume (step ${c.resumes + 1})` : 'Take quest'}</button>`);
  const cur = c.steps[c.stepNo];
  if (folded) {
    const line =
      c.status === 'active' && cur
        ? `<div class="q-cur"><span class="qs-ic">${cur.icon}</span> ${esc(cur.text)} ${countHtml(c)}${c.wait ? ` <span class="qs-wait">${esc(c.wait)}</span>` : ''}${needsLine(c)}</div>`
        : c.status === 'ready'
          ? '<div class="q-cur good">Every step done.</div>'
          : '';
    return `<div class="card q-card folded${c.status === 'ready' ? ' ready' : ''}" data-qcard="${c.id}">${head}${line}<div class="q-acts"><button class="q-more" data-qfold="${c.id}">${c.clue ? 'Unfold to see clue' : 'Details'}</button><span class="spacer"></span>${btns.join('')}</div></div>`;
  }
  const clue = c.clue ? `<div class="q-clue">${esc(c.clue)}</div>` : '';
  const nudges = c.nudges.map((n, i) => `<div class="q-nudge"><b>Hint ${i + 1}:</b> ${esc(n)}</div>`).join('');
  const next = c.nextHint ? `<div class="dim fs-xs q-next">${esc(c.nextHint)}</div>` : '';
  const gloss = c.gloss.length
    ? `<div class="q-gloss">${c.gloss
        .map((x) => {
          const i = x.indexOf(':');
          return i > 0 ? `<div><b>${esc(x.slice(0, i))}</b>${esc(x.slice(i))}</div>` : `<div>${esc(x)}</div>`;
        })
        .join('')}</div>`
    : '';
  const steps = c.status === 'available' ? aheadOnly(c) : c.status === 'done' ? '' : stepsHtml(c);
  const pays = c.reward.map((r, i) => `<span class="q-pay">${plainCell(c.pics[i], r)}<span>${esc(r)}</span></span>`).join('');
  const reward = pays ? `<div class="q-reward"><span class="dim">Reward:</span>${pays}</div>` : '';
  const owed = !c.owed ? '' : c.owed.length ? `<div class="q-gloss">The chest may hold one of these:</div>${owedHtml(c.owed)}` : '<div class="q-gloss">Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.</div>';
  const journal = c.status === 'done' ? `<div class="q-journal">${esc(c.journal)}</div>` : '';
  const set = c.status === 'active' ? `<button class="small q-aside" data-qa="abandon" data-q="${c.id}" title="Back to Available. Your progress is kept.">Set aside</button>` : '';
  const acts = btns.length || set ? `<div class="q-acts">${set}<span class="spacer"></span>${btns.join('')}</div>` : '';
  return `<div class="card q-card${c.status === 'ready' ? ' ready' : ''}${c.pinned ? ' pinned' : ''}" data-qcard="${c.id}">${head}${clue}${nudges}${next}${steps}${gloss}${journal}${reward}${owed}${acts}</div>`;
}

/** An offer's road: the steps as icons only (what each touches, nothing more). */
function aheadOnly(c: QuestCard): string {
  return `<ol class="q-steps"><li class="qs ahead"><span class="qs-lbl">Steps:</span>${c.steps.map((s) => `<span class="qs-chip" title="${esc(s.sys)}" aria-label="${esc(s.sys)}">${s.icon}</span>`).join('')}</li></ol>`;
}

const EMPTY: Record<BookTab, string> = {
  active: 'No quest taken yet. Pick one from Available.',
  available: 'Clues and errands turn up here as you explore.',
  done: 'Finished quests are kept here.',
  notices: "Nothing is pinned up right now. Bounties, the week's riddle, the season's rite and the Long Round are posted here.",
  journal: 'Your journal fills as you finish quests and read the places you find.',
};

export function welcomeHtml(): string {
  return `<div class="q-welcome">
    <p>${esc(QUEST_WELCOME)}</p>
    <ul class="q-how">
      <li><b>Available</b>: errands and riddles on offer. Take the ones you like.</li>
      <li><b>Timed</b>: what comes and goes by the day, the week and the season.</li>
      <li><b>Pin</b> a quest to follow it on screen. Steps ahead show only their icon.</li>
      <li>Riddles are solved by reading the clue: a place, a time of day, the right things in your bags.</li>
      <li>Setting a quest aside keeps your progress.</li>
    </ul>
    <button class="primary q-wgo" data-qa="welcome">Open the book</button>
  </div>`;
}

function journalHtml(m: QuestbookModel): string {
  const J = m.journal;
  const parts: string[] = [];
  if (J.titles.length)
    parts.push(
      `${sectHtml('Titles', J.titles.length)}<div class="q-titles">${J.titles
        .map((t) =>
          rowHtml({
            pic: '✦',
            name: esc(t),
            acts: J.worn === t ? `<button class="small on" data-qa="title" data-t="">Worn · take off</button>` : `<button class="small" data-qa="title" data-t="${esc(t)}">Wear</button>`,
          }),
        )
        .join('')}</div>`,
    );
  if (J.stirs)
    parts.push(`<div class="q-stirs">The realm stirs: your next reward chest that can hold a unique is likelier to hold it. It settles when one turns up.</div>`);
  if (J.owed)
    parts.push(
      `${sectHtml('Owed to you', J.owed.length || undefined)}${
        J.owed.length
          ? `<div class="q-sub dim fs-xs">Uniques from quests you have finished, and do not have now. When a reward chest may hold one, its card says so. Other quests' unique chests, and bounties, can turn one up too.</div>${owedHtml(J.owed)}`
          : '<div class="q-sub dim fs-xs">Nothing is owed to you: you have every unique your finished quests can pay. If one leaves your hands, it is owed again.</div>'
      }`,
    );
  if (J.keepsakes.length)
    parts.push(
      `${sectHtml('Keepsakes', J.keepsakes.length)}${J.keepsakes
        .map((k) => rowHtml({ pic: k.icon, name: esc(k.name), small: `<div class="dim fs-xs">${k.hung ? 'on your trophy wall' : k.wall ? 'not hung: swap it in at the trophy wall' : 'raise a trophy post at your croft to hang it'}</div>` }))
        .join('')}`,
    );
  if (J.pages.length) parts.push(`${sectHtml('Pages', J.pages.length)}${J.pages.map((p) => `<div class="q-page"><b>${esc(p.title)}</b><div class="q-journal">${esc(p.text)}</div></div>`).join('')}`);
  if (J.places.length) parts.push(`${sectHtml('Places you have read', J.places.length)}<div class="q-places">${J.places.map(esc).join(' · ')}</div>`);
  return parts.length ? parts.join('') : emptyHtml(BOOK_ICON, EMPTY.journal);
}

/** The Questbook header's count of what is taken: "2 running", "1 ready", "1 running · 1 ready"; '' with nothing. */
export function bookTally(active: readonly { status: string }[]): string {
  const run = active.filter((c) => c.status === 'active').length;
  const ready = active.filter((c) => c.status === 'ready').length;
  return [run ? `${run} running` : '', ready ? `${ready} ready` : ''].filter(Boolean).join(' · ');
}

/** The Timed tab (id `notices`): bounties, this week's riddle and round, this season's rite. `isFolded` is null on desktop only. */
/** Combat levels over the player's at which a bounty is still told in full. */
const BOUNTY_REACH = 15;

function noticesHtml(m: QuestbookModel, isFolded: (id: string) => boolean | null): string {
  // (R2-live: a realm's page does not list what would be posted: bounties are not)
  if (!m.notices.length && !m.board.length) return emptyHtml(BOOK_ICON, m.sighted ? 'Nothing is pinned up right now.' : EMPTY.notices);
  const phone = isFolded('') !== null;
  const slot = (s: NoticeSlot) =>
    s.card
      ? cardHtml({ ...s.card, notice: s }, isFolded(s.id))
      : `<div class="card q-card"><div class="q-head"><span class="q-name">${esc(s.title)}</span></div><div class="q-next dim fs-xs">${esc(phone ? s.short : s.line)}</div></div>`;
  // far above the player: one line for all of them, so what they can take comes first
  const far = m.notices.filter((n) => n.level > m.combat + BOUNTY_REACH && n.claimedBy !== 'you' && !n.paid);
  const farLine = far.length
    ? `<div class="card q-card"><div class="q-next dim fs-xs">${far.length === 1 ? 'One more is' : `${far.length} more are`} for stronger hunters: level ${far.map((n) => n.level).sort((a, b) => a - b).join(', ')}.</div></div>`
    : '';
  const part = (title: string, html: string, n: number) => (html ? sectHtml(title, n) + html : '');
  const rites = m.board.filter((s) => s.rite);
  const week = m.board.filter((s) => !s.rite);
  return `<div class="q-sub dim fs-xs">What the board posts for a while. When one goes, another takes its place.</div>${part('Bounties', m.notices.filter((n) => !far.includes(n)).map(noticeHtml).join('') + farLine, m.notices.length)}${part('This week', week.map(slot).join(''), week.length)}${part('This season', rites.map(slot).join(''), rites.length)}`;
}

export function bookHtml(m: QuestbookModel, tab: BookTab, isFolded: (id: string) => boolean | null): string {
  const close = '<button class="x" data-close aria-label="Close">✕</button>';
  const head = (sub: string) => `<h2 class="title">${headHtml({ crest: BOOK_ICON, title: 'Questbook', sub })}${close}</h2>`;
  if (m.welcome) return `${head('')}${welcomeHtml()}`;
  const count = (t: BookTab) => (t === 'active' ? m.active.length : t === 'available' ? m.available.length : t === 'done' ? m.done.length : 0);
  const tabs = BOOK_TABS.map(([t, label]) => {
    const n = count(t);
    const dot = t === 'available' && m.available.some((c) => c.fresh) ? '<span class="q-dot" aria-label="new">!</span>' : t === 'active' && m.active.some((c) => c.status === 'ready') ? '<span class="q-dot ok" aria-label="reward waiting">✓</span>' : '';
    return `<button role="tab" aria-selected="${tab === t}" data-qt="${t}" class="${tab === t ? 'on' : ''}">${label}${n ? ` <span class="k-n">${n}</span>` : ''}${dot}</button>`;
  }).join('');
  const list = tab === 'journal' || tab === 'notices' ? null : m[tab];
  const body = tab === 'notices' ? noticesHtml(m, isFolded) : list ? (list.length ? list.map((c) => cardHtml(c, isFolded(c.id))).join('') : emptyHtml(BOOK_ICON, EMPTY[tab])) : journalHtml(m);
  const gated = tab === 'available' && m.gates.length ? `${sectHtml('Not yet', m.gates.length)}<div class="card q-card">${m.gates.map((t) => `<div class="q-next dim fs-xs">${esc(t)}</div>`).join('')}</div>` : '';
  return `${head(bookTally(m.active))}<div class="tabs2" role="tablist">${tabs}</div><div class="q-body">${body}${gated}</div>`;
}

// ------------------------------------------------------------------ the riddle card

/** A riddle newly on offer, not yet seen in the book: its clue pops up once (then it counts as seen). */
export function freshRiddle(g: Game): QuestDef | null {
  if (!bookOpen(g) || welcomeDue(g)) return null;
  return offer(g).find((d) => d.kind === 'riddle' && !offerSeen(g, d.id)) ?? null;
}

export function riddleCardHtml(d: QuestDef): string {
  return `<h2 class="title">${headHtml({ crest: BOOK_ICON, title: `A riddle: ${esc(d.title)}` })}</h2>
    <div class="dim fs-xs">${esc(d.found ?? '')}${d.found ? ' · ' : ''}Level ${d.band[0]}-${d.band[1]}</div>
    <div class="q-clue">${esc(d.clue ?? '')}</div>
    <p class="dim fs-xs">It waits in the Questbook under Available. Take it when you like.</p>
    <div class="row"><span class="spacer"></span><button data-later>Later</button><button class="primary" data-open-book>Open Questbook</button></div>`;
}

// ------------------------------------------------------------------ the panel (DOM)

/** What the panel needs from the UI. */
export interface BookHost {
  toast(text: string, color?: string, ms?: number): void;
  /** A quest's own news: shown beside the play where there is room, else as a toast. */
  note(text: string, color?: string, ms?: number): void;
  modal(html: string, bind?: (el: HTMLElement, close: () => void) => void, onClose?: () => void): () => void;
  /** Re-draw the goal card (the HUD quest line lives there). */
  goalsDirty(): void;
  /** Another panel shares the book's place on screen: close it. */
  beforeOpen(): void;
}

export class Questbook {
  tab: BookTab = 'active';
  private el: HTMLElement;
  private dirty = true;
  private timer = 0;
  /** Phone cards unfolded by a tap (desktop cards never fold). */
  private unfolded = new Set<string>();
  /** Offers shown on the Available tab: marked seen when the book closes or the tab changes. */
  private shownFresh = new Set<string>();
  /** The HUD line flashes on its next draw (a quest event). */
  flash = false;
  private riddleUp = false;

  constructor(
    private g: Game,
    private host: BookHost,
    el: HTMLElement,
    private phone: () => boolean,
  ) {
    this.el = el;
    g.on('quests', () => ((this.dirty = true), host.goalsDirty()));
    g.on('quest', (kind: string, id: string, paid?: Reward) => this.feedback(kind, id, paid));
    el.addEventListener('click', (e) => this.click(e));
  }

  get isOpen() {
    return this.el.classList.contains('open');
  }

  /** Open (on a quest's card, when given) or close the book. */
  toggle(force?: boolean, focus?: string) {
    const open = force ?? !this.isOpen;
    if (!open) {
      if (this.isOpen) this.flushSeen();
      this.el.classList.remove('open');
      return;
    }
    if (!bookOpen(this.g)) return;
    // (a tap on a quest's line asks for that quest: how the book works waits for the next time it is opened for itself)
    this.direct = !!focus && !!questView(this.g, focus);
    if (!this.isOpen) {
      this.host.beforeOpen();
      this.tab = this.pickTab(focus);
      this.el.scrollTop = 0;
    } else if (focus) this.tab = this.pickTab(focus);
    if (focus) this.unfolded.add(focus);
    this.el.classList.add('open');
    this.render();
    if (focus) this.el.querySelector(`[data-qcard="${focus}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  /** The tab to open on: the focused quest's, else a reward waiting, else new offers with nothing running, else the last. */
  private pickTab(focus?: string): BookTab {
    const m = questbookModel(this.g);
    if (focus) {
      if (m.active.some((c) => c.id === focus)) return 'active';
      if (m.available.some((c) => c.id === focus)) return 'available';
    }
    if (m.active.some((c) => c.status === 'ready')) return 'active';
    if (m.available.some((c) => c.fresh) && !m.active.some((c) => c.status === 'active')) return 'available';
    // the last tab, unless it is empty: then the first that is not
    const n: Record<BookTab, number> = { active: m.active.length, available: m.available.length, done: m.done.length, notices: m.notices.length + m.board.length, journal: 1 };
    if (n[this.tab]) return this.tab;
    return (['active', 'available', 'done'] as const).find((t) => n[t]) ?? 'active';
  }

  private flushSeen() {
    if (!this.shownFresh.size) return;
    const ids = [...this.shownFresh];
    this.shownFresh.clear();
    questOp(this.g, 'questSeen', ids);
  }

  /** Twice a second from the UI: redraw when something changed, and once a second while a countdown runs. */
  update(dt: number) {
    this.timer -= dt;
    const tick = this.timer <= 0;
    if (tick) this.timer = 1;
    if (this.isOpen && (this.dirty || tick)) this.render();
    if (tick) {
      // once a second the goal card is drawn again (cheap: it only touches the DOM when its text changed): countdowns
      // move, and in the realm the server's patch can land after the event that announced it
      this.host.goalsDirty();
      this.riddleCard();
    }
  }

  render() {
    this.dirty = false;
    if (!this.isOpen) return;
    const g = this.g;
    if (!bookOpen(g)) return void this.el.classList.remove('open');
    const m = questbookModel(g);
    if (this.direct) m.welcome = false;
    const phone = this.phone();
    const html = bookHtml(m, this.tab, (id) => (phone ? !this.unfolded.has(id) : null));
    if (html === this.lastHtml) return;
    const scroll = this.el.scrollTop;
    const draw = () => void (this.el.innerHTML = signs(html));
    // (the headless tests have a book and no page)
    if (typeof document === 'undefined') draw();
    else keepFocus(this.el, draw);
    this.lastHtml = html;
    this.el.scrollTop = scroll;
    if (this.tab === 'available') for (const c of m.available) if (c.fresh) this.shownFresh.add(c.id);
    if (this.tab === 'notices') for (const s of m.board) if (s.card?.fresh) this.shownFresh.add(s.id);
  }
  private lastHtml = '';
  private direct = false;

  private click(e: MouseEvent) {
    const t = e.target as HTMLElement;
    const g = this.g;
    if (t.closest('[data-close]')) return this.toggle(false);
    const tab = t.closest<HTMLElement>('[data-qt]');
    if (tab) {
      this.flushSeen();
      this.tab = tab.dataset.qt as BookTab;
      this.el.scrollTop = 0;
      return this.render();
    }
    const btn = t.closest<HTMLElement>('[data-qa]');
    if (btn) {
      e.stopPropagation();
      const id = btn.dataset.q ?? '';
      switch (btn.dataset.qa) {
        case 'welcome':
          questOp(g, 'questWelcome');
          this.tab = this.pickTab();
          break;
        case 'accept': {
          const r = questOp(g, 'questAccept', id);
          if (typeof r === 'string') this.host.toast(r, '#ff9a7a');
          else if (r === true) {
            this.shownFresh.delete(id);
            this.tab = 'active';
            this.unfolded.add(id);
          }
          break;
        }
        case 'abandon':
          if (questOp(g, 'questAbandon', id) === true) this.host.toast(`Set aside: ${defOf(g, id)?.title ?? ''}. Your progress is kept.`, '#cfc0a0');
          break;
        case 'pin': {
          const was = g.p.quests?.pin === id;
          questOp(g, 'questPin', was ? null : id);
          if (!was) this.host.toast(currentGoal(g.p.goalsDone, g.chunked) ? 'Pinned: it shows under your goal.' : 'Pinned: it shows on screen.', BOOK_COLOR);
          break;
        }
        case 'claim':
          questOp(g, 'questClaim', id);
          break;
        case 'handover': {
          const r = questOp(g, 'questHandOver', id);
          if (typeof r === 'string') this.host.toast(r, '#ff9a7a');
          break;
        }
        case 'title':
          questOp(g, 'questTitle', btn.dataset.t || null);
          break;
      }
      this.dirty = true;
      this.host.goalsDirty();
      return this.render();
    }
    const fold = t.closest<HTMLElement>('[data-qfold]');
    if (fold && this.phone()) {
      const id = fold.dataset.qfold!;
      if (this.unfolded.has(id)) this.unfolded.delete(id);
      else this.unfolded.add(id);
      this.render();
    }
  }

  /** Feedback on every quest event: a toast, and the HUD line flashes when the quest is on it. `paid`: what a claim paid. */
  private feedback(kind: string, id: string, paid?: Reward) {
    const def = defOf(this.g, id);
    if (!def) return;
    const g = this.g;
    this.dirty = true;
    const h = hudQuest(g);
    const onHud = h.id === id && h.place !== 'none' && !h.hint;
    if (h.id === id || onHud) this.flash = true;
    this.host.goalsDirty();
    const v = questView(g, id);
    switch (kind) {
      case 'tick':
        if (!onHud && v?.need) this.host.note(`${v.steps.find((s) => s.state === 'current')?.icon ?? BOOK_ICON} ${def.title}: ${v.have}/${v.need}`, BOOK_COLOR, 2200);
        break;
      case 'step': {
        const cur = v?.steps.findIndex((s) => s.state === 'current') ?? -1;
        this.host.note(`✓ ${def.title}: step ${cur} of ${def.steps.length} done`, BOOK_COLOR);
        const next = cur >= 0 ? v!.steps[cur] : null;
        if (next?.text) this.host.note(`Next: ${next.text.replace(/\{(\w+)\}/g, (_, k: string) => `a ${k}`)}`, '#e8dcc4', 4200);
        break;
      }
      case 'ready':
        this.host.note(`✓ ${def.title}: every step done. Claim your reward in the Questbook.`, BOOK_COLOR, 4500);
        break;
      case 'claim': {
        // what was paid comes with the event: once claimed, a notice's def is the one posted now, maybe another week's
        const bits = paid ? rewardBits(paid).filter((b) => !b.includes('reward chest')) : [];
        if (bits.length) this.host.note(`Reward: ${bits.join(' · ')}`, '#ffd75a', 4000);
        break;
      }
      case 'nudge':
        this.host.note(`${BOOK_ICON} A new hint for ${def.title} in the Questbook.`, BOOK_COLOR, 4000);
        break;
    }
  }

  /** A riddle newly on offer: its clue pops up once, as a card (never over another dialog or the book itself). */
  private riddleCard() {
    if (this.riddleUp || this.isOpen || document.querySelector('.modal-back')) return;
    const d = freshRiddle(this.g);
    if (!d) return;
    this.riddleUp = true;
    const seen = () => {
      this.riddleUp = false;
      questOp(this.g, 'questSeen', [d.id]);
    };
    this.host.modal(
      riddleCardHtml(d),
      (m, close) => {
        m.classList.add('q-riddle');
        (m.querySelector('[data-later]') as HTMLElement).onclick = close;
        (m.querySelector('[data-open-book]') as HTMLElement).onclick = () => {
          close();
          this.toggle(true, d.id);
        };
      },
      seen,
    );
  }
}
