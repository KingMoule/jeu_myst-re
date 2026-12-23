// What the town hears of a gift (docs/design/town/people.md §3, §5): one way in for everybody, a player's op (ops.ts) and an
// adventurer at the counter (realm/folk.ts). The rules of the pot and the marks are townwork.ts's; the news and its caps are
// the bodies' (`FolkLink.tell`: a realm without adventurers has none). DOM-free, part of the solo bundle, where nothing calls it.
import { MARK_LINES } from '../data/townlines';
import { MARKS, type MarkId } from '../data/townsfolk';
import type { Game, Ref } from './game';
import { realmDay } from './ruins';
import { noteGiver } from './supper';
import { folkPot, markGive, newTown, potGive, stageOf } from './townwork';

const MARK_COLOR = '#e8d8a8';

/** Three names at most, "and others" after them. */
function namesOf(who: readonly string[]): string {
  if (who.length > 3) return `${who.slice(0, 3).join(', ')} and others`;
  return who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : (who[0] ?? 'many hands');
}

/** A mark turned: a row of news and one line for the whole realm. `who`: for 'whole', its givers, most first; a worn one names nobody. */
export function markTurned(g: Game, id: MarkId, to: 'whole' | 'worn', who: readonly string[] = []): void {
  g.sim.folk?.tell('mark', id, to, to === 'whole' ? who.slice(0, 3) : []);
  const says = MARK_LINES[id];
  if (says) g.say('', to === 'whole' ? says.turnsWhole.replace('{names}', namesOf(who)) : says.turnsWorn, 'event', MARK_COLOR);
}

/**
 * Up to `n` goods for the pot or a mark (which takes only its own): how many it took, for the caller to take from the bags
 * and count in the ledger. Told (the caps are `tell`'s); a mark that turns is told too, whoever gave last. It turns when it
 * is whole for the first time; later, when it goes from worn to sound, and then only this giver is named (the names kept are
 * the first mending's). `folk`: an adventurer (what they may give, and their bowl: townwork.ts). `ref`: who gives (a player's
 * `refOf(g)`, an adventurer's id), noted for the supper when the pot takes something; none: not noted.
 */
export function giveToTown(g: Game, to: MarkId | 'pot', mat: string, n: number, name: string, folk = false, ref?: Ref): number {
  const town = (g.s.town ??= newTown());
  if (to === 'pot') {
    const took = folk ? folkPot(town, mat, n, name).took : potGive(town, mat, n, name, realmDay(g.now));
    if (took) {
      if (ref) noteGiver(town, ref, name);
      g.sim.folk?.tell('gave', to, mat, [name], took);
    }
    return took;
  }
  const was = town.marks?.[to];
  const [first, stage] = [was?.first, was ? stageOf(to, was.pts) : 0];
  const took = markGive(town, to, n, name, folk, realmDay(g.now));
  if (!took) return 0;
  g.sim.folk?.tell('gave', to, MARKS[to].mat, [name], took);
  const m = town.marks[to];
  if (first === undefined) {
    if (m.first !== undefined) markTurned(g, to, 'whole', m.names.map(([who]) => who));
  } else if (stage < 2 && stageOf(to, m.pts) === 2) markTurned(g, to, 'whole', [name]);
  return took;
}
