// What the three waysiders answer (docs/design/first-lands.md §3), which of their lines are true (data/waysidelines.ts),
// Marten's swap, and the one bubble. The card: ui/waysidecard.ts. DOM-free; only `waysideSwap` changes anything.
import { FIRST_HAUNTS, KNOCK_RANGE } from '../../data/firstlands';
import { MAT } from '../../data/items';
import { BOOK_GOAL } from '../../data/quests';
import type { Bank, Facts } from '../../data/townlines';
import { COUNT_WORDS, WAYSIDE_LINES } from '../../data/waysidelines';
import { WAYSIDERS, WAYSIDE_IDS, type WaysideId } from '../../data/waysiders';
import { dist } from '../../core/util';
import { qtyName } from '../contracts';
import { landCard } from '../firstlands';
import { carried, doneToday, give, landNum, markToday, take } from '../firstlands/common';
import { secondSack } from '../places';
import { sackRun } from '../firstlands/sack';
import { dawnsAt } from '../firstlands/weir';
import type { Game } from '../game';
import { currentGoal } from '../goalmarker';
import { placeFound } from '../places';
import { activeRuns } from '../quests';
import { compass, each, farWord, residentsTown, townWire, type CardLine, type CardQuest, type CardRow } from '../townkit';
import { fill, type Memory } from '../townvoice';
import type { GatherNode } from '../world';
import { TOO_STRONG, hourFacts, levelText, roadTo, tooStrong } from './common';
import { questFor } from './quests';

const SACK_ID = 'fl_sack';
const WEIR_ID = 'fl_weir';
const GAUGE_ID = 'fl_gauge';
/** The day of Marten's swap, in `places.d` (the `realm.` prefix: a key a save keeps that is no place's own). */
export const SWAP_MARK = 'realm.swap_weirkeeper';
const RAW = 'fish_minnow';
const GRILLED = 'food_minnow';
const PINE = 'log_pine';
const PLANK = 'plank_pine';

// ------------------------------------------------------------------------------------------------ the card
/** A row's button: `pin` is the page's own, `swap` is Marten's, `step` sends the player to the sack. */
export type WaysideAct = { label: string; do: 'pin'; to: [x: number, y: number, name: string, lo: number, hi: number] } | { label: string; do: 'swap' | 'step' };
export interface WaysideRow extends Omit<CardRow, 'act'> {
  act?: WaysideAct;
}
/** A waysider's card: as a resident's, with no station. */
export interface WaysideModel {
  id: WaysideId;
  name: string;
  trade: string;
  place: string;
  question: string;
  rows: WaysideRow[];
  quest?: CardQuest;
  /** What is true now, for the words: never shown. */
  facts: Facts;
}

/** The nearest node of a good with something left, `within` tiles of the player; `fullest`: the fullest first. */
function nodeOf(g: Game, good: string, within: number, fullest: boolean): { n: GatherNode; d: number } | null {
  let best: GatherNode | null = null;
  let bd = 0;
  for (const n of g.world.nodes) {
    if (n.def.yields !== good || n.charges <= 0 || n.respawnAt > g.now) continue;
    const d = dist(g.p.x, g.p.y, n.x + 0.5, n.y + 0.5);
    if (d > within) continue;
    const more = fullest && best ? n.charges - best.charges : 0;
    if (!best || more > 0 || (more === 0 && d < bd)) ((best = n), (bd = d));
  }
  return best && { n: best, d: bd };
}
const dirTo = (g: Game, x: number, y: number): string => compass(x - g.p.x, y - g.p.y);
const worth = (g: Game, mat: string, n: number): string => each((townWire(g).fair[mat] ?? MAT[mat].baseValue) * n);
const boonRuns = (g: Game, id: string): boolean => !!g.p.tonics?.some((t) => t.id === id && t.until > g.now);

/** The kites' ground, where this realm's land holds it. */
function kitesAt(g: Game): { x: number; y: number; lo: number; hi: number; road: number } | null {
  const t = residentsTown(g);
  const row = FIRST_HAUNTS.find((r) => r.kind === 'bramblekite');
  if (!t || !row) return null;
  const x = t.x + row.at[0];
  const y = t.y + row.at[1];
  const [lo, hi] = row.levels;
  const band = g.world.bandAt?.(x, y);
  if (!band || band[0] !== lo || band[1] !== hi) return null;
  return { x, y, lo, hi, road: roadTo(g, x, y, dist(g.p.x, g.p.y, x, y)) };
}

function cutter(g: Game): { rows: WaysideRow[]; facts: Facts } {
  const rows: WaysideRow[] = [];
  const facts: Facts = { sign: {} };
  const logs = carried(g, PINE);
  const pine = nodeOf(g, PINE, KNOCK_RANGE, true);
  if (pine) {
    const { n, d } = pine;
    const dir = dirTo(g, n.x + 0.5, n.y + 0.5);
    facts.pine = { dir, n: n.charges };
    rows.push({ id: 'pine', icon: '🌲', text: `A Pine Tree to the ${dir}, ${n.charges} ${n.charges === 1 ? 'log' : 'logs'} in it`, sub: `${Math.round(d)} tiles from you`, act: { label: 'Show me', do: 'pin', to: [n.x + 0.5, n.y + 0.5, n.def.name, n.def.level, n.def.level] } });
  } else {
    facts.bare = {};
    rows.push({ id: 'pine', icon: '🌲', text: 'No pine near has a log left.' });
  }
  const planks = Math.floor(logs / 2);
  const gauge = landCard(g, GAUGE_ID)!.acts;
  if (logs) {
    rows.push({ id: 'logs', icon: MAT[PINE].icon, text: `${qtyName(PINE, logs)} as they are: about ${worth(g, PINE, logs)}`, sub: planks ? `Sawn into ${qtyName(PLANK, planks)}: about ${worth(g, PLANK, planks)}` : 'Two logs make a plank.' });
    // (the gauge's own word: the larger load it can take now, else why it takes none)
    const open = !gauge[1].why ? gauge[1] : gauge[0];
    rows.push({ id: 'load', icon: '⚖️', text: 'As a load on The Back-Load Gauge', sub: open.why ?? `${open.cost} for ${open.gain}` });
  } else facts.empty = {};
  if (logs >= 4) facts.planks = { n: planks };
  if (logs >= 6 && currentGoal(g.p.goalsDone, g.chunked)?.id === 'plank') facts.enough = { qty: logs, mat: PINE };
  if (logs >= 10 && !doneToday(g, GAUGE_ID)) facts.load = { qty: logs, mat: PINE };
  if (g.p.goalsDone.includes('plank')) facts.planked = {};
  if (g.level('logging') >= 10) facts.practised = {};
  if (boonRuns(g, 'boon_lightload')) facts.light = {};
  return { rows, facts };
}

/** Why Marten does not swap now; undefined: he does. */
function swapWhy(g: Game): string | undefined {
  if (doneToday(g, SWAP_MARK)) return 'One a day. Come back tomorrow.';
  return carried(g, RAW) < 1 ? `You carry no ${MAT[RAW].name}.` : undefined;
}

/** Marten's swap: one Raw Minnow for one he has grilled, once a realm day. True, or the reason: then nothing was taken. */
export function waysideSwap(g: Game): true | string {
  if (g.delve || g.p.hp <= 0 || !g.nearPerson('weirkeeper')) return 'Go closer first.';
  const why = swapWhy(g);
  if (why) return why;
  markToday(g, SWAP_MARK);
  take(g, RAW, 1);
  give(g, GRILLED, 1);
  g.toast(`Marten takes your ${MAT[RAW].name} and hands you a ${MAT[GRILLED].name}.`, '#9fc6d6');
  g.emit('sfx', 'pickup');
  return true;
}

function weirkeeper(g: Game): { rows: WaysideRow[]; facts: Facts } {
  const rows: WaysideRow[] = [];
  const facts: Facts = { pipe: {} };
  const shoal = nodeOf(g, RAW, Infinity, false);
  if (shoal) {
    const { n, d } = shoal;
    const dir = dirTo(g, n.x + 0.5, n.y + 0.5);
    facts.shoal = { dir, n: n.charges };
    rows.push({ id: 'shoal', icon: '🎣', text: `A shoal to the ${dir}, ${n.charges} fish in it`, sub: `${Math.round(d)} tiles from you` });
  } else {
    facts.still = {};
    rows.push({ id: 'shoal', icon: '🎣', text: 'No shoal near holds a fish just now.' });
  }
  const why = swapWhy(g);
  rows.push({ id: 'swap', icon: MAT[GRILLED].icon, text: `Your ${MAT[RAW].name} for one he has grilled`, sub: 'Once a day.', act: { label: 'Swap one', do: 'swap' }, ...(why && { why }) });
  if (!why) facts.swap = {};
  if (g.world.placeSpot?.(WEIR_ID, true)) {
    // (as the weir's own handler counts: firstlands/weir.ts)
    const shut = landNum(g, WEIR_ID);
    if (!shut) facts[carried(g, 'st_fieldstone') ? 'weirStone' : 'weirOpen'] = {};
    else facts[dawnsAt(g.wallClock()) >= shut ? 'weirFull' : 'weirShut'] = {};
  }
  if (g.p.goalsDone.includes('cook')) facts.cooked = {};
  if (g.level('fishing') >= 10) facts.practised = {};
  return { rows, facts };
}

function sparrer(g: Game): { rows: WaysideRow[]; facts: Facts } {
  const rows: WaysideRow[] = [];
  const facts: Facts = { how: {}, boots: {} };
  const run = sackRun(g);
  const best = g.s.places?.best;
  const post = !!g.world.placeSpot?.(SACK_ID, true);
  rows.push({
    id: 'step',
    icon: '🥾',
    text: `Your run: ${run ?? 0} clean`,
    sub: best ? `Best on the post: ${best.n}, ${best.name}` : 'No best run on the post yet.',
    ...(post && { act: { label: 'Step up', do: 'step' as const }, ...(run !== null && { why: 'You are in the chalk already.' }) }),
  });
  const kites = kitesAt(g);
  if (kites) {
    const { x, y, lo, hi, road } = kites;
    const dir = dirTo(g, x, y);
    const far = farWord(road);
    const strong = tooStrong(g, lo);
    rows.push({ id: 'kites', icon: MAT.kite_pinion.icon, text: `Bramblekites, ${dir} of here`, sub: `${far} · ${levelText(lo, hi)}. They ring the ground before they drop.`, ...(strong && { danger: TOO_STRONG }) });
    if (!strong) facts.kites = { dir, far };
  }
  if (run !== null) facts.run = { n: run };
  if (best) {
    if (best.name === g.p.name) facts.mine = { n: best.n };
    else facts.best = { who: best.name, n: best.n };
  }
  if (g.p.goalsDone.includes('pinion')) facts.feathers = {};
  if (placeFound(g, 'gw_den')) facts.boar = {};
  if (g.p.stats.deaths > 0) facts.fell = {};
  if (boonRuns(g, 'boon_lightfeet')) facts.light = {};
  return { rows, facts };
}

const ANSWERS: Readonly<Record<WaysideId, (g: Game) => { rows: WaysideRow[]; facts: Facts }>> = { cutter, weirkeeper, sparrer };

/** A waysider's card for the acting player at game time `now`. */
export function waysideAnswer(g: Game, id: WaysideId, now = g.now): WaysideModel {
  const { name, trade, place, question } = WAYSIDERS[id];
  const { rows, facts } = ANSWERS[id](g);
  const quest = questFor(g, id) ?? undefined;
  // (as `questFacts` for a resident: `<quest>_ask`, `_<n>` while it runs and step n is the last done, `_done`; `_end`
  // follows a press, the card's to say)
  if (quest?.acts[0]?.op === 'questAccept') facts[`${quest.id}_ask`] = {};
  for (const [d, run] of activeRuns(g)) if (run.s < d.steps.length) facts[`${d.id}_${run.s}`] = {};
  for (const q of g.p.quests?.d ?? []) facts[`${q}_done`] = {};
  // ("I'm sewing a second sack": no longer, once it hangs)
  if (secondSack(g)) delete facts.q_three_clean_done;
  return { id, name, trade, place, question, rows, ...(quest && { quest }), facts: { ...facts, ...hourFacts(g, now) } };
}

// ------------------------------------------------------------------------------------------------ the words
const banksOf = (id: WaysideId): Readonly<Record<string, Bank>> => WAYSIDE_LINES[id];
/** A line with the habit (`*`), by `<trigger>#<variant>`. */
const isHabit = (id: WaysideId, key: string): boolean => {
  const [trigger, i] = key.split('#');
  return !!banksOf(id)[trigger]?.says.split(' / ')[Number(i)]?.endsWith('*');
};

/**
 * What they say when their card opens, or something was just done there: townvoice.ts `greet` and `lineFor`, rule for
 * rule, over the waysiders' banks (those two read the seats' alone).
 */
export function waysideGreet(id: WaysideId, facts: Facts, mem: Memory, nowMs: number, day: number, player: string, hash: number, did?: string): CardLine[] {
  const business = did !== undefined && facts[did] !== undefined;
  const again = !business && mem.at !== undefined && nowMs - mem.at < 60_000;
  const times = again ? (mem.times ?? 1) + 1 : 1;
  mem.at = nowMs;
  mem.times = times;
  if (times >= 3) return [];
  const above = times === 2 ? (mem.rung ?? 0) : 0;
  const spiced = mem.last.slice(0, 2).some((key) => isHabit(id, key));
  const found: { key: string; trigger: string; bank: Bank; line: CardLine[] }[] = [];
  for (const [trigger, bank] of Object.entries(banksOf(id))) {
    if (found.length && !(found[0].bank.rung === 4 && bank.rung === 4)) break;
    const slots = facts[trigger];
    if (!slots || bank.kind !== 'r' || bank.rung <= above) continue;
    if ((bank.once && mem.once.includes(trigger)) || (bank.rung === 2 && mem.hook === day)) continue;
    bank.says.split(' / ').forEach((says, i) => {
      const key = `${trigger}#${i}`;
      const line = fill(says, slots, player);
      if (line && !mem.last.includes(key) && !(spiced && isHabit(id, key))) found.push({ key, trigger, bank, line });
    });
  }
  const said = found[(hash >>> 0) % found.length];
  if (!said) return [];
  mem.last = [said.key, ...mem.last].slice(0, 3);
  if (said.bank.once) mem.once.push(said.trigger);
  mem.rung = said.bank.rung;
  if (said.bank.rung === 2) mem.hook = day;
  return said.line;
}

// ------------------------------------------------------------------------------------------------ the one bubble
/** How near one must be for a waysider to speak first, or to be heard counting (tiles). */
export const BUBBLE_NEAR = 8;
/** What a page remembers of the bubbles until it is loaded again. A new one: `{ said: [] }`. */
export interface BubbleMemory {
  /** The first words said: `<person>:<goal>`. */
  said: string[];
  /** The sack as last seen: the run, the best on the post, and whether this run's record was told. */
  run?: number;
  best?: number;
  beat?: boolean;
}
export interface Bubble {
  who: WaysideId;
  text: string;
}

const near = (g: Game, id: WaysideId): boolean => {
  const at = g.residentAt(id);
  return !!at && dist(g.p.x, g.p.y, at.x, at.y) <= BUBBLE_NEAR;
};
function bubble(g: Game, who: WaysideId, trigger: string, slots: Record<string, string | number> = {}): Bubble | null {
  const variants = banksOf(who)[trigger].says.split(' / ');
  const line = fill(variants[Math.floor(g.now) % variants.length], slots, g.p.name);
  return line && { who, text: line[0].text };
}

/** Dunstan on the player's own run: a catch, a new best (once a run), or the count. */
function sackBubble(g: Game, mem: BubbleMemory): Bubble | null {
  const run = sackRun(g);
  const best = g.s.places?.best;
  const { run: was, best: had = 0 } = mem;
  mem.run = run ?? undefined;
  mem.best = best?.n ?? 0;
  if (run === null || was === undefined) {
    mem.beat = false;
    return null;
  }
  if (run === was || !near(g, 'sparrer')) return null;
  if (run < was) {
    mem.beat = false;
    return bubble(g, 'sparrer', 'hit');
  }
  if (!mem.beat && best && best.n > had && best.name === g.p.name) {
    const told = bubble(g, 'sparrer', 'record', { n: best.n });
    if (told) {
      mem.beat = true;
      return told;
    }
  }
  return run >= 2 ? bubble(g, 'sparrer', 'count', { count: COUNT_WORDS[run] ?? run }) : null;
}

/**
 * The bubble to show now, if any: ask a few times a second and show what comes back, once. A first word is for a player at
 * the goal the speaker serves, once a goal, and never after `gear`; Dunstan's count answers the player's own swings.
 */
export function waysideBubble(g: Game, mem: BubbleMemory): Bubble | null {
  const counted = sackBubble(g, mem);
  if (counted) return counted;
  if (g.p.goalsDone.includes(BOOK_GOAL)) return null;
  const goal = currentGoal(g.p.goalsDone, g.chunked)?.id;
  if (!goal) return null;
  for (const id of WAYSIDE_IDS) {
    const key = `${id}:${goal}`;
    if (!WAYSIDERS[id].goals.includes(goal) || mem.said.includes(key) || !near(g, id)) continue;
    mem.said.push(key);
    return bubble(g, id, `first_${goal}`);
  }
  return null;
}
