// What several residents' answers share: the goods somebody wants, what the bags keep back (quests, notices, the current
// goal, the belt), a keeper's thin row, the hour and the season. Nothing here is kept or changed.
import { COOP_COST, HIVE_COST } from '../../data/homestead';
import { MAT, MATERIALS, SLOT_NAMES, type Slot } from '../../data/items';
import { BEACON_FLAME, BEACON_FUEL, LANTERN_OIL } from '../../data/places';
import type { Cond } from '../../data/quests';
import { LINES, type Facts } from '../../data/townlines';
import { MARKS, type MarkId, type SeatId } from '../../data/townsfolk';
import { fmtNum } from '../../core/util';
import { arrowFor } from '../../render/signposts';
import { dayPhase, timeOfDay } from '../../render/daylight';
import { mine, refOf } from '../actor';
import { isFor, playerReward, qtyName } from '../contracts';
import type { Game } from '../game';
import { currentGoal } from '../goalmarker';
import { FIRST_COURSE_BLOCKS } from '../goals';
import { countMat } from '../inventory';
import { playerPay } from '../needs';
import { activeRuns, goodTold } from '../quests';
import { BOOK_GOAL } from '../../data/quests';
import { realmDay } from '../ruins';
import { seasonAt } from '../seasons';
import { NEWS_LIFE, fitTier, markLacks, townWire, type CardRow, type NewsRow } from '../townkit';
import { questFor } from './quests';
import { lastMended } from './tasks';

/** Goods somebody wants from the acting player. */
export interface Want {
  kind: 'quest' | 'notice' | 'need';
  /** Stable: 'quest:<quest id>:<mat>', 'notice:<id>', 'need:<id>'. */
  id: string;
  mat: string;
  qty: number;
  /** Who or what for: a quest's title, a patron's or an adventurer's name. */
  by: string;
  /** A riddle's good that no hint has named yet: kept back from a sale, never shown or spoken of. */
  quiet?: true;
  /** What the player is paid for it (gold), quests aside. */
  pay?: number;
}

/** Every leaf of a step's goal. */
const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);

/**
 * The goods the player's running quests want now (what a step asks to have, to hold or to give), then the board's
 * notices they may fill and the adventurers' needs, best paid first. Another player's commission is never among them, nor
 * another's quest; nor a request for a piece of gear (B1 counts goods only).
 */
export function wantsOf(g: Game, now: number): Want[] {
  const out: Want[] = [];
  for (const [def, run] of activeRuns(g)) {
    const st = def.steps[run.s];
    if (!st) continue;
    const goods = new Map<string, number>();
    const want = (mat: string, n: number) => void (MAT[mat] && n > 0 && goods.set(mat, Math.max(goods.get(mat) ?? 0, n)));
    for (const c of leaves(st.goal)) {
      if ('have' in c) want(c.have, c.n);
      else if ('act' in c && c.act === 'give' && c.id) want(c.id, c.n - run.c);
    }
    for (const h of st.holding ?? []) want(h.id, h.qty);
    for (const [mat, qty] of goods) out.push({ kind: 'quest', id: `quest:${def.id}:${mat}`, mat, qty, by: def.title, ...(goodTold(def, run, mat) ? {} : { quiet: true as const }) });
  }
  const paid: Want[] = [];
  const me = refOf(g);
  for (const c of g.s.contracts?.open ?? []) if (isFor(c, me) && c.expiresAt > now) paid.push({ kind: 'notice', id: `notice:${c.id}`, mat: c.mat, qty: c.qty, by: c.patron, pay: playerReward(mine(g), c) });
  // (a need with `q` is a quest role's: its quest's own step already asks for the goods)
  for (const n of g.s.contracts?.needs?.open ?? []) if (n.mat && n.qty && !n.q && n.expiresAt > now) paid.push({ kind: 'need', id: `need:${n.id}`, mat: n.mat, qty: n.qty, by: n.name, pay: playerPay(n, now) });
  paid.sort((a, b) => b.pay! - a.pay! || (a.id < b.id ? -1 : 1));
  return out.concat(paid);
}

/** How many of a good the wants above ask for, all together (what Sabeth leaves out, what Kit looks for). */
export function wantedOf(wants: readonly Want[], mat: string): number {
  let n = 0;
  for (const w of wants) if (w.mat === mat) n += w.qty;
  return n;
}

/** Draughts, and meals, each of a filled belt. */
export const BELT_EACH = 10;
export type BeltKind = 'draught' | 'meal';

/**
 * Every good of the game that heals and fits the player's level (the tier of their Combat level, the one below, or
 * higher), the most healing first. Draughts are the `pot_` ones, meals all the others.
 */
export function fitting(g: Game, kind: BeltKind): string[] {
  const least = fitTier(g.level('combat')) - 1;
  return MATERIALS.filter((m) => m.heal && m.id.startsWith('pot_') === (kind === 'draught') && m.tier >= least)
    .sort((a, b) => b.heal! - a.heal! || (a.id < b.id ? -1 : 1))
    .map((m) => m.id);
}

/** The belt, by material: up to BELT_EACH of the best fitting draughts and of the best fitting meals in the bags. */
export function beltOf(g: Game): Map<string, number> {
  const out = new Map<string, number>();
  for (const kind of ['draught', 'meal'] as const) {
    let left = BELT_EACH;
    for (const id of fitting(g, kind)) {
      const n = Math.min(left, countMat(g.p.inv, id));
      if (n) out.set(id, n);
      left -= n;
    }
  }
  return out;
}

/**
 * By material, how many of the bags' goods are not to be offered: what `wants` asks for, and the belt. A quest's goods are
 * kept whatever is held; a notice's or a need's only when bags and Vault together can fill it (best paid first, each good
 * counted once).
 */
export function keptBack(g: Game, wants: readonly Want[]): (mat: string) => number {
  const belt = beltOf(g);
  return (mat) => {
    let quests = 0;
    for (const w of wants) if (w.kind === 'quest' && w.mat === mat) quests += w.qty;
    let left = countMat(g.p.inv, mat) + countMat(g.p.stash, mat) - quests;
    let paid = 0;
    for (const w of wants) {
      if (w.kind === 'quest' || w.mat !== mat || w.qty > left) continue;
      left -= w.qty;
      paid += w.qty;
    }
    return quests + paid + (belt.get(mat) ?? 0);
  };
}

type Goods = readonly (readonly [mat: string, n: number])[];
const listed = (mats: readonly { id: string; qty: number }[]): Goods => mats.map((m) => [m.id, m.qty] as const);
/** The goods each guided goal asks for, as goals.ts words it (`firstcourse` aside). Infinity: as many as can be had. */
const GOAL_GOODS: Readonly<Record<string, Goods>> = {
  chop: [['log_pine', 6]],
  fish: [['fish_minnow', 5]],
  cook: [['fish_minnow', 5]],
  herbs: [['herb_dawnpetal', 5]],
  brew: [['herb_dawnpetal', 2]],
  fire: [['clay_red', 8], ['log_pine', 8]],
  mine: [['ore_copper', Infinity]],
  smelt: [['bar_copper', 2]],
  plank: [['plank_pine', 3]],
  pinion: [['kite_pinion', 3]],
  talisman: [['hide', 2]],
  tan: [['hide', 3], ['log_pine', 1]],
  // (6 leather is three curings: 9 hides)
  satchel: [['leather_barktan', 6], ['plank_pine', 2], ['hide', 9]],
  lantern: listed([LANTERN_OIL]),
  beacon: listed([BEACON_FUEL, BEACON_FLAME]),
  // (the most any first building on the croft asks of each)
  raise: [['plank_pine', 12], ['bar_copper', 4], ['hide', 4]],
  skep: listed(HIVE_COST.mats),
  coop: listed(COOP_COST.mats),
};

/** What the goal the panel shows asks for: [material, how many]. */
export function goalGoods(g: Game): Goods {
  const id = currentGoal(g.p.goalsDone, g.chunked)?.id;
  if (!id) return [];
  if (id === 'firstcourse') return [['blk_field', FIRST_COURSE_BLOCKS - (mine(g).works?.mine.wk_brindle_way ?? 0)]];
  return GOAL_GOODS[id] ?? [];
}
/** How many of a good the current goal asks for. */
export const goalNeed = (g: Game, mat: string): number => goalGoods(g).reduce((n, [id, qty]) => (id === mat ? n + qty : n), 0);

/**
 * A player in their first hours: the goal that opens the Questbook is still ahead (an early quest may have opened the book). Their cards leave out what they can do nothing about (a
 * gift of goods they lack, a beast that would kill them); later it is shown, with its reason.
 */
export const beginner = (g: Game): boolean => !g.p.goalsDone.includes(BOOK_GOAL);
/** Is this the goal the panel shows? */
export const atGoal = (g: Game, id: string): boolean => currentGoal(g.p.goalsDone, g.chunked)?.id === id;

/** A beast or a ground this far over the player's Combat level is marked, and warned of. */
export const tooStrong = (g: Game, level: number): boolean => level > g.level('combat') + 5;
export const TOO_STRONG = 'Too strong for you yet';

/** The words for a slot in a line ("Nothing on your head"). */
export const SLOT_WORDS: Readonly<Record<Slot, string>> = {
  weapon: 'weapon hand', offhand: 'other hand', head: 'head', chest: 'chest', legs: 'legs', hands: 'hands', feet: 'feet', ring: 'finger', amulet: 'neck',
};
/** The slot's name as the rest of the game prints it. */
export const slotName = (s: Slot): string => SLOT_NAMES[s];

/** Gold as a line says it (no letter): "1,234". */
export const goldWord = (n: number): string => fmtNum(n);

/** Tiles by road from where the player stands, as the pin's chip counts them; `road`, the town's own count, where nothing says. */
export const roadTo = (g: Game, x: number, y: number, road: number): number => g.world.guide?.tilesTo?.(x, y, g.p.x, g.p.y) ?? road;
/** "↗ 147 tiles by road": from where the player stands, to a point of the map. */
export const wayText = (g: Game, x: number, y: number, road: number): string => `${arrowFor(x - g.p.x, y - g.p.y)} ${Math.round(roadTo(g, x, y, road))} tiles by road`;
/** "Lv 14", "Lv 13-17". */
export const levelText = (lo: number, hi = lo): string => (lo === hi ? `Lv ${lo}` : `Lv ${lo}-${hi}`);

/** News of the last ten minutes, newest first, that `ok` keeps. */
export const newsOf = (g: Game, now: number, ok: (r: NewsRow) => boolean): NewsRow[] => townWire(g).news.filter((r) => now - r.t < NEWS_LIFE && ok(r)).reverse();

/** A keeper's fourth, thin row, with who mended it last. Undefined before the server told of the mark. */
export function markRow(g: Game, id: MarkId): CardRow | undefined {
  const m = townWire(g).marks.find((x) => x[0] === id);
  if (!m) return undefined;
  const { label, unit, mat, whole } = MARKS[id];
  const row: CardRow = { id: `mark:${id}`, icon: MAT[mat].icon, text: `${label}: ${m[1]} of ${whole} ${unit}` };
  const last = lastMended(g, id);
  if (last) row.sub = last;
  const lacks = markLacks(id, m[1]);
  if (!lacks) return row;
  // never a quest's goods, the current goal's or the belt's
  const carried = countMat(g.p.inv, mat);
  const quests = wantsOf(g, g.now).filter((w) => w.kind === 'quest');
  const n = Math.max(0, Math.min(lacks, carried - keptBack(g, quests)(mat) - goalNeed(g, mat)));
  // (a beginner is not asked for what they cannot give)
  if (n <= 0 && beginner(g)) return undefined;
  row.act = { label: n > 0 ? `Give ${n}` : 'Give', op: 'markGive', args: [id, n] };
  if (n <= 0) row.why = carried ? 'You carry none to spare.' : `You carry no ${qtyName(mat, 2).slice(2)}.`;
  return row;
}

/** What is true of a mark, by its keeper's triggers (`sound`...: the LINES keys of that seat), `mine`: the player's name is on it. */
export function markFacts(g: Game, id: MarkId, now: number, keys: { broken?: string; worn: string; mending: string; sound: string; mine?: string }): Facts {
  const m = townWire(g).marks.find((x) => x[0] === id);
  if (!m) return {};
  const [, pts, stage, names] = m;
  const n = markLacks(id, pts);
  const f: Facts = {};
  const gift = n > 0 ? newsOf(g, now, (r) => r.kind === 'gave' && r.at === id)[0] : undefined;
  if (gift) f[keys.mending] = { n, who: gift.who[0] };
  else if (stage === 0 && keys.broken) f[keys.broken] = { n };
  else if (stage < 2) f[keys.worn] = { n };
  else f[keys.sound] = {};
  if (keys.mine && names.includes(g.p.name)) f[keys.mine] = {};
  return f;
}

/**
 * The hour's and the season's triggers, under the keys every seat's bank uses for them: `hour` (always), `dawn`, `dusk`,
 * `night`, the season's id, and Linus's `season` (its first realm day), Ressa's `chair` (Night). A seat's bank that lacks
 * one passes over it.
 */
export function hourFacts(g: Game, now: number): Facts {
  const f: Facts = { hour: {} };
  const { part } = timeOfDay(dayPhase(g.wallClock()));
  if (part !== 'Day') f[part.toLowerCase()] = {};
  if (part === 'Night') f.chair = {};
  const s = seasonAt(now);
  f[s.def.id] = {};
  if (realmDay(now) === realmDay(s.start)) f.season = {};
  return f;
}

/**
 * The residents' quests (quests2.md §4, townlines.ts): the triggers named after a quest, those `seat` has a line for.
 * `<quest>_ask`: their card offers it. `<quest>_<n>`: it runs, and step n is the last one done. `<quest>_done`: done.
 * (`_end` and `_yes` follow a press: the card's to say, ui/townsfolk.ts.)
 */
export function questFacts(g: Game, seat: SeatId): Facts {
  const f: Facts = {};
  const say = (trigger: string) => void (Object.hasOwn(LINES[seat], trigger) && (f[trigger] = {}));
  const row = questFor(g, seat);
  if (row?.acts[0]?.op === 'questAccept') say(`${row.id}_ask`);
  for (const [d, run] of activeRuns(g)) if (run.s < d.steps.length) say(`${d.id}_${run.s}`);
  for (const id of g.p.quests?.d ?? []) say(`${id}_done`);
  return f;
}
