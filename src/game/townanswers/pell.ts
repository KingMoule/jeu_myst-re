// Archivist Pell (docs/design/town/people.md §8, ticket B2-13): *Am I close?* A row for each riddle that can be weighed, and
// what is true for the words. The three pickers (`weighLists`) and what comes of a press are the card's (ticket B2-16), which
// asks `weighAct` for its button and `weighReply` for what Pell says of the count. Pure, as the other answers.
import type { FactsOf, Slots, Trigger } from '../../data/townlines';
import { mine } from '../actor';
import { playerTitle, qtyName } from '../contracts';
import type { Game } from '../game';
import { countMat } from '../inventory';
import { activeRuns } from '../quests';
import { realmDay } from '../ruins';
import { ROWS_MAX, WEIGH_COST, WEIGH_MAT, type CardAct, type CardRow, type SeatAnswer } from '../townkit';
import { weighable, type Guess } from '../weigh';
import { beginner, hourFacts, questFacts } from './common';

/** Is today's free weighing still to come? */
const isFree = (g: Game, now: number): boolean => g.p.town?.weigh?.day !== realmDay(now);

/** The last answer in a row's words: "Last weighed: 2 are right, and there is more to find." */
function lastSaid(right: number, all: 0 | 1): string {
  if (all) return 'Last weighed: all of it is right.';
  if (!right) return 'Last weighed: none of it is right.';
  return `Last weighed: ${right} ${right > 1 ? 'are' : 'is'} right, and there is more to find.`;
}

/**
 * Rows: for each of `weighable(g)`, id `weigh:<quest>`, icon '⚖️', text `<title>: what do you make of it?`, sub the last answer
 * when it was of this riddle (`weigh.said`: a count, never which). No act: a guess is made of three (ticket B2-16).
 * Facts (`FactsOf<'registrar'>`): `title` { title } for a title worn (a quest's, else a patron's); `noRiddle` {} (a beginner: `closed`) when no riddle runs at
 * all; with one to weigh, `free` {} before the day's first, else `price` { qty, mat }. Then `hourFacts`. No `mark`.
 */
export function pell(g: Game, now: number): SeatAnswer {
  const said = g.p.town?.weigh?.said;
  const riddles = weighable(g);
  const rows: CardRow[] = riddles.slice(0, ROWS_MAX).map((d) => ({
    id: `weigh:${d.id}`, icon: '⚖️', text: `${d.title}: what do you make of it?`, ...(said?.[0] === d.id && { sub: lastSaid(said[1], said[2]) }),
  }));
  const facts: FactsOf<'registrar'> = {};
  const title = g.p.quests?.title ?? playerTitle(mine(g));
  if (title) facts.title = { title };
  if (riddles.length) {
    if (isFree(g, now)) facts.free = {};
    else facts.price = { qty: WEIGH_COST, mat: WEIGH_MAT };
  } else if (!activeRuns(g).some(([d]) => d.kind === 'riddle')) facts[beginner(g) ? 'closed' : 'noRiddle'] = {};
  return { rows, facts: { ...facts, ...hourFacts(g, now), ...questFacts(g, 'registrar') } };
}

/** The button under the three pickers, with its price from the day's second on; `why`: it cannot be pressed now. */
export function weighAct(g: Game, quest: string, guess: Guess, now: number): { act: CardAct; why?: string } {
  const free = isFree(g, now);
  const act: CardAct = { label: free ? 'Weigh it' : `Weigh it · ${qtyName(WEIGH_MAT, WEIGH_COST)}`, op: 'weigh', args: [quest, guess.place, guess.part, guess.item] };
  if (!guess.place && !guess.part && !guess.item) return { act, why: 'Name a place, an hour or a thing first.' };
  if (!free && countMat(g.p.inv, WEIGH_MAT) < WEIGH_COST) return { act, why: `Another today costs ${qtyName(WEIGH_MAT, WEIGH_COST)}. You do not carry that.` };
  return { act };
}

/** What Pell says of the count (`weigh.said`): the trigger of his bank and its slots, for `greet`'s `did`. */
export function weighReply(right: number, all: 0 | 1): { did: Trigger<'registrar'>; slots: Slots } {
  if (all) return { did: 'all', slots: {} };
  return right > 1 ? { did: 'some', slots: { n: right } } : { did: right ? 'one' : 'none', slots: {} };
}
