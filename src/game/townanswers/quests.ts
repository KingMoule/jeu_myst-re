// The quest row of a resident's card, and who carries a scroll (docs/design/town/people.md §8, ui.md §4 item 4). Slice B2,
// written with the runner's change (quests.ts `talkTo`, `handOverTo`), so the card, the scroll and the ops can never
// disagree. Pure; the card asks once a second, the scrolls are asked as the event 'quests' comes and once a second.
// A riddle whose answer is a person (`StepDef.guess` on a talk) gives nothing away: every card offers to be asked, no
// scroll shows.
import type { StepDef } from '../../data/quests';
import { PERSON, type PersonId } from '../../data/townsfolk';
import type { Game } from '../game';
import { activeRuns, choicesAt, defOf, giveBranches, handOverBlock, laterChoices, offer, questStatus, questView, talkBranches } from '../quests';
import type { CardQuest } from '../townkit';

/** Is this person asked for by the step, in a way the player already knows? */
const talksTo = (st: StepDef | undefined, who: PersonId): boolean => !st?.guess && talkBranches(st).some((b) => b.id === who);
/** Does the step give goods to them? */
const givesTo = (st: StepDef | undefined, who: PersonId): boolean => giveBranches(st).some((c) => c.extra === who);

/**
 * The row for `who`, or null. In this order: a finished quest of theirs to claim; a running step of theirs (an answer to
 * give, goods to hand over); an answer that may still be changed; a riddle that asks whom to ask; a quest they offer.
 */
export function questFor(g: Game, who: PersonId): CardQuest | null {
  const runs = activeRuns(g);
  for (const [d] of runs)
    if ('person' in d.giver && d.giver.person === who && questStatus(g, d.id) === 'ready') return { id: d.id, title: d.title, text: 'Done, all of it.', acts: [{ label: 'Take the reward', op: 'questClaim', args: [d.id] }] };
  for (const [d, run] of runs) {
    const st = d.steps[run.s];
    if (talksTo(st, who)) {
      const picks = choicesAt(st, who);
      const acts: CardQuest['acts'] = st.choices ? picks.map((c) => ({ label: c.label, op: 'townTalk', args: [who, d.id, c.id] })) : [{ label: st.holding?.length && st.take ? 'Hand over' : 'Say so', op: 'townTalk', args: [who, d.id, ''] }];
      if (acts.length) return { id: d.id, title: d.title, text: st.text, acts };
    }
    if (givesTo(st, who)) {
      const short = handOverBlock(g, d.id) === 'short';
      return { id: d.id, title: d.title, text: st.text, acts: [{ label: 'Hand over', op: 'questHandOver', args: [d.id], ...(short && { why: 'You do not carry them all.' }) }] };
    }
  }
  for (const id in g.p.quests?.ch ?? {}) {
    const later = laterChoices(g, id, who);
    if (later.length) return { id, title: defOf(g, id)!.title, text: 'It is not too late to change your mind.', acts: later.map((c) => ({ label: c.label, op: 'townTalk', args: [who, id, c.id] })) };
  }
  for (const [d, run] of runs) {
    const st = d.steps[run.s];
    if (st?.guess && talkBranches(st).length) return { id: d.id, title: d.title, text: 'Is this who the riddle means?', acts: [{ label: 'Ask', op: 'townTalk', args: [who, d.id, ''] }] };
  }
  for (const d of offer(g))
    if ('person' in d.giver && d.giver.person === who) return { id: d.id, title: d.title, text: d.clue ?? questView(g, d.id)!.steps[0].text, acts: [{ label: 'Take it on', op: 'questAccept', args: [d.id] }] };
  return null;
}

/** Who has a scroll over their head for the acting player: a quest to give, a reward to hand out, a step of theirs. */
export function scrollsOf(g: Game): Set<PersonId> {
  const out = new Set<PersonId>();
  for (const d of offer(g)) if ('person' in d.giver) out.add(d.giver.person);
  for (const [d, run] of activeRuns(g)) {
    const st = d.steps[run.s];
    if (!st) {
      if ('person' in d.giver) out.add(d.giver.person);
      continue;
    }
    if (st.guess) continue;
    for (const b of talkBranches(st)) if (b.id) out.add(b.id as PersonId);
    if (handOverBlock(g, d.id) !== 'none') for (const c of giveBranches(st)) if (Object.hasOwn(PERSON, c.extra!)) out.add(c.extra as PersonId);
  }
  return out;
}
