// The rows of slice B2 on a resident's card and on the board (docs/design/town/people.md §8, ui.md §4-5; ticket B2-8): the
// wardens' tally, Kit's parcels, who mended a mark last. Pure, as the other answers. `wardens` (road.ts) puts `tallyRow`
// first (three rows in all), `kit` puts `parcelRow` first, `markRow` (common.ts) takes `lastMended` as its `sub`. The same
// functions' facts gain what stands (townlines.ts, the triggers marked B2), `tallyFacts` and `parcelFacts`: `tallyNew`
// { n: TALLY_KILLS, mobs: mobsName(mob) } with one waiting, `tallyTwo` {} with two, `tallyWay` { qty: n, n: TALLY_KILLS - n }
// while one runs under twelve; `parcel` { dest, gold: goldWord, who } for a row that may be taken, `parcelsDone` {} after
// the third with none in hand. What was just done is the card's to say (ticket B2-10).
import { REALM2_HUBS } from '../../data/realm2';
import type { FactsOf } from '../../data/townlines';
import type { MarkId } from '../../data/townsfolk';
import { fmtDuration, fmtGold } from '../../core/util';
import type { Game } from '../game';
import { carriedRow, parcelBar, questBag } from '../parcels';
import { realmDay, untilNextDay } from '../ruins';
import { mobsName, tallyView } from '../tally';
import { PARCELS_DAY, PARCEL_LIFE, TALLY_KILLS, tallyLevel, townWire, type CardRow, type PostRow } from '../townkit';
import { goldWord, levelText, wayText } from './common';
import { pinAct } from './road';

/**
 * id `tally`, icon '⚔'. From `tallyView(g, now)`; null when that is null, or before the lands are told (`mob` null while `left`).
 * - offered: `12 Hedge Bandits · 80g and the wardens' thanks`, sub `<levelText(max(1, lv - 5), lv + 1)> · <wayText of at>` (a second
 *   one waiting: ` · 2 tallies waiting`; lv under the player's own level and the highest the open lands serve:
 *   ` · The strongest that is out there.`), act { 'Take the tally', 'tallyTake', [] }.
 * - running: `Hedge Bandits: 7 of 12`, `bar: [7, 12]`, the same sub; act `pinAct` to `at`, by its levels, named by the kind.
 *   (No `at`, a kind no open land has any more: no way in the sub, no button.)
 * - twelve: `Hedge Bandits: 12 of 12`, bar, act { 'Hand it in · 80g', 'tallyPay', [] }.
 * - none left: `The tally is clear.`, sub `The next is chalked in 5h 12m.` (fmtDuration(untilNextDay(now))), no act.
 * Never `danger`: a tally is of the player's own level or under it.
 */
export function tallyRow(g: Game, now: number): CardRow | null {
  const t = tallyView(g, now);
  if (!t) return null;
  const { mob, lv, n, left, at } = t;
  const row: CardRow = { id: 'tally', icon: '⚔', text: 'The tally is clear.' };
  if (!mob) return left ? null : { ...row, sub: `The next is chalked in ${fmtDuration(untilNextDay(now))}.` };
  const name = mobsName(mob);
  const gold = fmtGold(t.gold);
  row.text = n < 0 ? `${TALLY_KILLS} ${name} · ${gold} and the wardens' thanks` : `${name}: ${n} of ${TALLY_KILLS}`;
  if (n >= 0) row.bar = [n, TALLY_KILLS];
  if (n >= TALLY_KILLS) {
    row.act = { label: `Hand it in · ${gold}`, op: 'tallyPay', args: [] };
    return row;
  }
  const lo = Math.max(1, lv - 5);
  const hi = lv + 1;
  const combat = g.level('combat');
  let sub = levelText(lo, hi);
  if (at) sub += ` · ${wayText(g, at[1], at[2], at[5])}`;
  if (n < 0 && left > 1) sub += ` · ${left} tallies waiting`;
  // (a running one the player has since outlevelled is not the strongest)
  if (lv < combat && lv === tallyLevel(townWire(g).hunts, combat)) sub += ' · The strongest that is out there.';
  row.sub = sub;
  if (n < 0) row.act = { label: 'Take the tally', op: 'tallyTake', args: [] };
  else if (at) row.act = pinAct(g, at[1], at[2], name, lo, hi);
  return row;
}

/** The wardens' words for the tally: none once it has its twelve, or none is left. */
export function tallyFacts(g: Game, now: number): FactsOf<'gate_wardens'> {
  const t = tallyView(g, now);
  if (!t?.mob || t.n >= TALLY_KILLS) return {};
  if (t.n >= 0) return { tallyWay: { qty: t.n, n: TALLY_KILLS - t.n } };
  return t.left > 1 ? { tallyTwo: {} } : { tallyNew: { n: TALLY_KILLS, mobs: mobsName(t.mob) } };
}

const hubName = (hub: string): string => REALM2_HUBS.find((h) => h.id === hub)?.name ?? hub;
const postOf = (g: Game, hub: string): PostRow | undefined => townWire(g).posts?.find((p) => p[0] === hub);
const wayTo = (g: Game, post: PostRow): string => wayText(g, post[2], post[3], post[4]);

/**
 * id `parcel`, icon '📦'. One row. In hand (`carriedRow`): `For Sallowmere · 64g`, sub `<wayText to its post> · 20h 5m left`, act
 * `pinAct` to the post (the town has no post: a bag for it says the time only, with no button; the town's own bag, no gold).
 * Else a bag for a quest (`questBag`): `The town's own bag for Gullwick`, sub `<way> · No fee. A quest asks
 * for it.`, act { 'Take it', 'parcelTake', [0] }. Else of the rows not taken: the one that pays most among those `parcelBar` lets the
 * player take, else the nearest: `A parcel for Sallowmere · 64g`, sub `<way>, for Bram`, act { 'Take it', 'parcelTake', [id] }, and
 * the `why` of the bar: 'had' `Three today. The next in 5h 12m.`, 'locked' `Its road is too hard for you yet.` None waits: null.
 */
export function parcelRow(g: Game, now: number): CardRow | null {
  const row = { id: 'parcel', icon: '📦' };
  const held = carriedRow(g);
  if (held) {
    const [, , to, gold, at] = held;
    const post = postOf(g, to);
    const left = `${fmtDuration(at + PARCEL_LIFE - now)} left`;
    return {
      ...row, text: `For ${hubName(to)}${gold ? ` · ${fmtGold(gold)}` : ''}`, sub: post ? `${wayTo(g, post)} · ${left}` : left,
      ...(post && { act: pinAct(g, post[2], post[3], post[1], post[5], post[5]) }),
    };
  }
  const bag = questBag(g, now);
  if (bag) {
    const post = postOf(g, bag);
    const free = 'No fee. A quest asks for it.';
    return { ...row, text: `The town's own bag for ${hubName(bag)}`, sub: post ? `${wayTo(g, post)} · ${free}` : free, act: { label: 'Take it', op: 'parcelTake', args: [0] } };
  }
  const waiting = (townWire(g).parcels ?? []).flatMap((p) => {
    const bar = parcelBar(g, p, now);
    const post = postOf(g, p[2]);
    return bar === 'gone' || !post ? [] : [{ p, bar, post }];
  });
  // (a stable sort: a tie goes to the one that has waited longest)
  waiting.sort((a, b) => Number(!!a.bar) - Number(!!b.bar) || (a.bar ? a.post[4] - b.post[4] : b.p[3] - a.p[3]));
  if (!waiting.length) return null;
  const { p: [id, name, to, gold], bar, post } = waiting[0];
  const out: CardRow = { ...row, text: `A parcel for ${hubName(to)} · ${fmtGold(gold)}`, sub: `${wayTo(g, post)}, for ${name}`, act: { label: 'Take it', op: 'parcelTake', args: [id] } };
  if (bar === 'had') out.why = `Three today. The next in ${fmtDuration(untilNextDay(now))}.`;
  else if (bar === 'locked') out.why = 'Its road is too hard for you yet.';
  return out;
}

/** Kit's words for the parcels, `row` being what `parcelRow` shows: only a waiting one that may be taken is called. */
export function parcelFacts(g: Game, now: number, row: CardRow | null): FactsOf<'courier'> {
  const facts: FactsOf<'courier'> = {};
  const had = g.p.town?.parcel;
  if (had && had.day === realmDay(now) && had.n >= PARCELS_DAY && !carriedRow(g)) facts.parcelsDone = {};
  // (0 is the town's own bag: nobody pays for it)
  const id = row?.act?.op === 'parcelTake' && !row.why ? row.act.args[0] : 0;
  const offer = id ? townWire(g).parcels?.find((p) => p[0] === id) : undefined;
  if (offer) facts.parcel = { dest: hubName(offer[2]), gold: goldWord(offer[3]), who: offer[1] };
  return facts;
}

/** `Last mended by Bram.` from the fifth part of the mark in `townWire(g).marks`; undefined: nobody yet. */
export function lastMended(g: Game, id: MarkId): string | undefined {
  const last = townWire(g).marks.find((m) => m[0] === id)?.[4];
  return last ? `Last mended by ${last}.` : undefined;
}
