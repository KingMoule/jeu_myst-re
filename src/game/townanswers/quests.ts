// The quest row of a resident's card, and who carries a scroll (docs/design/town/people.md §8, ui.md §4 item 4). Slice B2,
// written with the runner's change (quests.ts `talkTo`, `handOverTo`), so the card, the scroll and the ops can never
// disagree. Pure; the card asks once a second, the scrolls are asked as the event 'quests' comes and once a second.
// A riddle whose answer is a person (`StepDef.guess` on a talk) gives nothing away: every card offers to be asked, no
// scroll shows, and the button takes the place of nothing else.
import { STAND_INS, type QuestDef, type StepDef } from '../../data/quests';
import { PERSON, type PersonId } from '../../data/townsfolk';
import type { Game } from '../game';
import { countMat } from '../inventory';
import { activeRuns, choicesAt, defOf, giveBranches, handOverBlock, laterChoices, offer, questStatus, questView, talkBranches, type QuestRun } from '../quests';
import type { CardQuest } from '../townkit';

/** Is this person asked for by the step, in a way the player already knows? */
const talksTo = (st: StepDef | undefined, who: PersonId): boolean => !st?.guess && talkBranches(st).some((b) => b.id === who);

/** A running step of theirs, and whether it can be done now: the goods in the bags, and its hour, where the card may tell it. */
function stepRow(g: Game, d: QuestDef, run: QuestRun, who: PersonId): { row: CardQuest; now: boolean } | null {
  const st = d.steps[run.s];
  const row = { id: d.id, title: d.title, text: st?.text };
  if (talksTo(st, who)) {
    const picks = choicesAt(st, who);
    const acts: CardQuest['acts'] = st.choices ? picks.map((c) => ({ label: c.label, op: 'townTalk', args: [who, d.id, c.id] })) : [{ label: st.holding?.length && st.take ? 'Hand over' : `Tell ${STAND_INS[who].name}`, op: 'townTalk', args: [who, d.id, ''] }];
    // (a riddle's hour that is not told yet counts as the right one: `waitPart` is what the Questbook shows)
    const v = questView(g, d.id);
    if (acts.length) return { row: { ...row, acts }, now: !(v?.waitPart && v.waitMs! > 0) && (st.holding ?? []).every((h) => countMat(g.p.inv, h.id) >= h.qty) };
  }
  const gifts = giveBranches(st).filter((c) => c.extra === who);
  const bar = gifts.length ? handOverBlock(g, d.id) : 'none';
  if (bar === 'none') return null;
  // (away from them the runner says "far" first: the goods are counted here)
  const now = gifts.some((c) => countMat(g.p.inv, c.id!) >= Math.max(1, c.n - run.c));
  return { row: { ...row, acts: [{ label: (gifts.length > 1 && questView(g, d.id)?.handOver) || 'Hand over', op: 'questHandOver', args: [d.id], ...(bar === 'short' && { why: 'You do not carry them all.' }) }] }, now };
}

/** The first matter `who` has a scroll for: what can be done now (a reward, a step), a step that cannot yet, a quest they offer. */
function matterOf(g: Game, who: PersonId): CardQuest | null {
  const runs = activeRuns(g);
  for (const [d] of runs)
    if ('person' in d.giver && d.giver.person === who && questStatus(g, d.id) === 'ready') return { id: d.id, title: d.title, text: 'Done, all of it.', acts: [{ label: 'Take the reward', op: 'questClaim', args: [d.id] }] };
  let later: CardQuest | null = null;
  for (const [d, run] of runs) {
    const s = stepRow(g, d, run, who);
    if (s?.now) return s.row;
    later ??= s?.row ?? null;
  }
  if (later) return later;
  for (const d of offer(g))
    if ('person' in d.giver && d.giver.person === who) return { id: d.id, title: d.title, text: d.clue ?? questView(g, d.id)!.steps[0].text, acts: [{ label: 'Take it on', op: 'questAccept', args: [d.id] }] };
  return null;
}

/** What may be said to them besides, with no scroll: an answer that may still be changed; a riddle that asks whom to ask. */
function asidesTo(g: Game, who: PersonId): CardQuest[] {
  const out: CardQuest[] = [];
  for (const id in g.p.quests?.ch ?? {}) {
    const later = laterChoices(g, id, who);
    if (later.length) out.push({ id, title: defOf(g, id)!.title, text: 'It is not too late to change your mind.', acts: later.map((c) => ({ label: c.label, op: 'townTalk', args: [who, id, c.id] })) });
  }
  for (const [d, run] of activeRuns(g)) {
    const st = d.steps[run.s];
    if (st?.guess && talkBranches(st).length) out.push({ id: d.id, title: d.title, text: 'Is this who the riddle means?', acts: [{ label: ASK, op: 'townTalk', args: [who, d.id, ''] }] });
  }
  return out;
}
const ASK = 'Ask';

/**
 * The row for `who`, or null: the matter of their scroll (`matterOf`), else the first thing that may be said besides
 * (`asidesTo`). Whatever else may be said is a button more on that row, which names its quest: a riddle's "Ask" is on
 * every card and tells nothing, and never hides what that person has for the player.
 */
export function questFor(g: Game, who: PersonId): CardQuest | null {
  const asides = asidesTo(g, who);
  const row = matterOf(g, who) ?? asides.shift();
  if (!row) return null;
  for (const { title, acts } of asides) for (const act of acts) row.acts.push({ ...act, label: act.label === ASK ? `Ask about ${title}` : `${act.label} (${title})` });
  return row;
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
