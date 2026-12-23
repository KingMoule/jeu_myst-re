// What a resident answers (docs/design/town/people.md §2): one question a seat, from the state the player can already see.
// The same code runs on the page (the card, the station's slate) and on the server (an op checks what it was offered).
// Pure: nothing is changed, nothing is kept. A caller guards it: a throw rests that card a minute (people.md §7).
import { TOWNSFOLK, type SeatId } from '../data/townsfolk';
import type { Game } from './game';
import { ROWS_MAX, type CardModel, type SeatAnswer } from './townkit';
import { dorcas, hilde } from './townanswers/gear';
import { pell } from './townanswers/pell';
import { questFor } from './townanswers/quests';
import { kit, ressa, wardens } from './townanswers/road';
import { linus, sabeth } from './townanswers/trade';

const ANSWERS: Readonly<Record<SeatId, (g: Game, now: number) => SeatAnswer>> = {
  trader: sabeth,
  vault_clerk: linus,
  apothecary: dorcas,
  smith: hilde,
  gate_wardens: wardens,
  courier: kit,
  innkeeper: ressa,
  registrar: pell,
};

/** A seat's card for the acting player at game time `now`. `line` is empty: the card asks `greet` (townvoice.ts) with `facts`. */
export function townAnswer(g: Game, seat: SeatId, now: number): CardModel {
  const { name, trade, place, question, station } = TOWNSFOLK[seat];
  const a = ANSWERS[seat](g, now);
  const quest = questFor(g, seat);
  return { seat, name, trade, place, question, station, line: [], rows: a.rows.slice(0, ROWS_MAX), ...(a.mark && { mark: a.mark }), ...(quest && { quest }), facts: a.facts };
}
