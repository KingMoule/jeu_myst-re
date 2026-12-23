// The wardens' tally (docs/design/town/people.md §8, ticket B2-1): twelve beasts of one kind, for coin and the wardens'
// thanks. The only new gold of slice B2: `ledger('in', 'tally', ...)`, 80 g a realm day at level 20. DOM-free; read by the
// card and the board's slate on the page, and by the ops (ops.ts `tallyTake`, `tallyPay`) and the kill (game.ts) on the
// server. The numbers and the level: townkit.ts `TALLY_*`, `tallyLevel`, `tallyGold`. Where a kind is hunted: `TownWire.hunts`.
import { MONSTER } from '../data/monsters';
import { refOf } from './actor';
import { PATRON_BY_ID, playerRep } from './contracts';
import type { Game, Monster } from './game';
import { realmDay } from './ruins';
import { TALLY_KEPT, TALLY_KILLS, TALLY_NEAR, TALLY_STANDING, residentsTown, tallyGold, tallyLevel, townWire, type HuntRow, type TallySave } from './townkit';

/** A tally as a page shows it. */
export interface TallyView {
  /** The one running, or the one that waits first; null: none left today, or the lands are not told yet. */
  mob: string | null;
  lv: number;
  gold: number;
  /** Counted so far; -1: not taken yet. */
  n: number;
  /** Tallies waiting, the shown one included when it is not taken yet. */
  left: number;
  /** Where to hunt it: the nearest row that serves `lv`; undefined: a kind no open land has any more. */
  at?: HuntRow;
}

/** "Hedge Bandits", "Grey Wolves". */
export const mobsName = (mob: string): string => (MONSTER[mob]?.name ?? mob).replace(/olf$/, 'olve') + 's';

/** A beast this many levels under the tally still counts. */
const UNDER = 5;
/** No district is hunted above this level (townreach.ts `huntsFrom`): a run over it is damaged, and pays nothing. */
const TOP_LV = 99;

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const serves = (lv: number) => (r: HuntRow): boolean => r[3] <= lv && lv <= r[4];

/** FNV-1a, as in notices.ts: no rng drawn, so a page and the server name the same kind. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** The acting player's running tally, if the record is sound; no allocation (`tallyKill` asks on every kill). */
function runOf(g: Game): TallySave['run'] {
  const t = g.p.town?.tally;
  const run = t?.run;
  if (!run || !isCount(t.day) || !Object.hasOwn(MONSTER, run.mob) || !isCount(run.n)) return undefined;
  return isCount(run.lv) && run.lv > 0 && run.lv <= TOP_LV ? run : undefined;
}

/**
 * How many tallies wait at game time `now`, nothing written. No `tally` in the record: 1. Else `left` and one more for each
 * realm day after `day`, at most TALLY_KEPT, or TALLY_KEPT - 1 while one runs. (Ten days away: 2.)
 */
export function talliesLeft(g: Game, now: number): number {
  const t = g.p.town?.tally;
  if (t === undefined) return 1;
  // (a record with no sound day has none waiting: never in the player's favour)
  if (!isCount(t?.day)) return 0;
  // (a clock put back is behind `day`: no day has passed)
  const days = Math.max(0, realmDay(now) - t.day);
  return Math.min(runOf(g) ? TALLY_KEPT - 1 : TALLY_KEPT, (isCount(t.left) ? t.left : 0) + days);
}

/**
 * The kind the next tally is of. The level is `tallyLevel(townWire(g).hunts, g.level('combat'))`; of the kinds with a row that
 * serves it (`from <= lv <= to`), the TALLY_NEAR whose first such row is nearest by road (a tie: by id); of these, sorted by
 * id, the one at `hash32(name|day|left) % count`: `day` = realmDay(now), `left` = talliesLeft, `name` the player's, FNV-1a as
 * in notices.ts. So a page and the server name the same one. null: level 0 or no kind.
 */
export function tallyOffer(g: Game, now: number): { mob: string; lv: number } | null {
  const hunts = townWire(g).hunts;
  const lv = tallyLevel(hunts, g.level('combat'));
  if (!hunts || !lv) return null;
  const near: [mob: string, road: number][] = [];
  for (const [mob, rows] of Object.entries(hunts)) {
    const row = rows.find(serves(lv));
    if (row && Object.hasOwn(MONSTER, mob)) near.push([mob, row[5]]);
  }
  if (!near.length) return null;
  near.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const kinds = near.slice(0, TALLY_NEAR).map(([mob]) => mob).sort();
  return { mob: kinds[hash32(`${g.p.name}|${realmDay(now)}|${talliesLeft(g, now)}`) % kinds.length], lv };
}

/** What the card and the slate show; null in a realm without residents (`residentsTown`). */
export function tallyView(g: Game, now: number): TallyView | null {
  if (!residentsTown(g)) return null;
  const run = runOf(g);
  const left = talliesLeft(g, now);
  const shown = run ?? (left > 0 ? tallyOffer(g, now) : null);
  if (!shown) return { mob: null, lv: 0, gold: 0, n: -1, left };
  const { mob, lv } = shown;
  return { mob, lv, gold: tallyGold(lv), n: run ? Math.min(run.n, TALLY_KILLS) : -1, left, at: townWire(g).hunts?.[mob]?.find(serves(lv)) };
}

/**
 * Op `tallyTake`: the offered one runs: `p.town.tally = { day: realmDay(now), left: left - 1, run: { mob, lv, n: 0 } }`. 'ok';
 * 'blocked' while one runs; 'none' when none waits or nothing is offered.
 */
export function tallyTake(g: Game): string {
  if (runOf(g)) return 'blocked';
  const now = g.now;
  const left = talliesLeft(g, now);
  const offer = left > 0 ? tallyOffer(g, now) : null;
  if (!offer) return 'none';
  const was = g.p.town?.tally?.day;
  // (`day` never goes back: a clock put back would chalk the same days twice)
  const day = Math.max(isCount(was) ? was : 0, realmDay(now));
  (g.p.town ??= {}).tally = { day, left: left - 1, run: { mob: offer.mob, lv: offer.lv, n: 0 } };
  return 'ok';
}

/**
 * A credited kill of the acting player (game.ts `killMonster`, after `rewardPlayerKill`, so a share in a group's kill counts
 * as the kill does). It counts when a tally runs, `m.def.id` is its kind, `m.level >= lv - 5` and fewer than TALLY_KILLS are
 * counted; the twelfth says `g.toast('Twelve. The wardens will want to hear it.', '#e8d8a8')`. No allocation, no rng: it runs
 * on every kill.
 */
export function tallyKill(g: Game, m: Monster): void {
  if (!g.p.town?.tally?.run) return;
  const run = runOf(g);
  if (!run || run.mob !== m.def.id || !(m.level >= run.lv - UNDER) || run.n >= TALLY_KILLS) return;
  if (++run.n === TALLY_KILLS) g.toast('Twelve. The wardens will want to hear it.', '#e8d8a8');
}

/**
 * Op `tallyPay`: at TALLY_KILLS, `run` goes, the player is paid tallyGold(lv) (`g.credit(refOf(g), gold, 'tally')` and
 * `g.ledger('in', 'tally', gold)`) and TALLY_STANDING with the wardens (`playerRep(g, PATRON_BY_ID.wardens.name, 10)`). 'ok';
 * 'missing' with fewer, 'none' with none running. `day` and `left` are first brought up to today, so no day is lost or paid twice.
 */
export function tallyPay(g: Game): string {
  const run = runOf(g);
  if (!run) return 'none';
  if (run.n < TALLY_KILLS) return 'missing';
  const now = g.now;
  // (counted while it still runs, so no more than one can have been waiting behind it)
  const left = talliesLeft(g, now);
  const { day } = g.p.town!.tally!;
  // the run goes before anything is paid
  g.p.town!.tally = { day: Math.max(day, realmDay(now)), left };
  const gold = tallyGold(run.lv);
  g.credit(refOf(g), gold, 'tally');
  g.ledger('in', 'tally', gold);
  playerRep(g, PATRON_BY_ID.wardens.name, TALLY_STANDING);
  return 'ok';
}
