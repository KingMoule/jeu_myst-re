// An op's own answer, told to the page (the residents' buttons wait on it: src/ui/townsfolk.ts). The game's event 'op':
// (name, ok, err, msg, left), `left`: how many NEWER ops of that name still wait for theirs. Answers come in the order the
// ops left, so an older one that still waits was lost: it is not counted, or it would be given the answer of another.
import type { Game } from '../game/game';
import type { RealmView } from './realmview';

/** After `bindGame`, whose own hook still runs first (its toast, its guard). */
export function echoAnswers(g: Game, view: Pick<RealmView, 'onOpAnswer' | 'pending'>) {
  const first = view.onOpAnswer;
  view.onOpAnswer = (o, ok, err, msg, s = -Infinity) => {
    first?.(o, ok, err, msg, s);
    let left = 0;
    for (const [n, p] of view.pending) if (p.o === o && n > s) left++;
    g.emit('op', o, ok, err, msg, left);
  };
}
