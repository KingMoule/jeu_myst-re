/**
 * Quest chat (Q9 part 1; docs/design/quests.md §4): what adventurers say about the player's quests. Every line is a
 * template for a real event the quest runner emits (`g.emit('quest', kind, id)`, game/quests.ts): the player took a
 * quest (`accept`), finished a step (`step`), finished the last one (`ready`), claimed the reward (`claim`), or a camp
 * tale gave a riddle's hint (`nudge`). The chat director (Q7) picks them; nothing here fires on its own, and a line
 * never says more than the event gave: a claim line may know the quest's name and its reward, never the riddle's answer.
 * Slots: {p} the player, {quest} the quest's title, {title} the title it paid, {item} a keepsake or unique it paid.
 * Max ~120 characters, no dashes, no emoji. Same shape as the other banks (tone by relation, a few personality lines).
 */
import type { Personality } from './names';
import type { AnswerTone } from './chatbank';

/** The `quest` events the runner emits that adventurers may remark on. */
export type QuestCause = 'accept' | 'step' | 'ready' | 'claim' | 'nudge';

export const QUEST_TALK: Record<Exclude<QuestCause, 'nudge'>, { slots: string[]; open: Record<AnswerTone, string[]>; byPers: Partial<Record<Personality, string[]>> }> = {
  accept: {
    slots: ['p', 'quest'],
    open: {
      friend: ['{p} took up "{quest}"! save me a seat when you tell it', 'so {p} is chasing "{quest}". count me in for the first round after'],
      rival: ['"{quest}", {p}? bold. I will watch from the hearth'],
      plain: ['{p} is on "{quest}", I hear', 'someone said {p} took "{quest}". good luck with that', 'a new errand for {p}: "{quest}". the book fills up'],
    },
    byPers: {
      hunter: ['"{quest}" is a trail like any other, {p}. follow it'],
      merchant: ['{p} on "{quest}"? mind the costs, and keep the receipts'],
      gatherer: ['"{quest}", {p}. pack more than you think you need'],
    },
  },
  step: {
    slots: ['p', 'quest'],
    open: {
      friend: ['saw you cross another line off "{quest}", {p}. well done'],
      rival: ['{p} is still on "{quest}"? some of us finish things'],
      plain: ['{p} is making headway on "{quest}"', 'another step of "{quest}" done, {p}? steady work', 'word is {p} is halfway through "{quest}", or near it'],
    },
    byPers: {},
  },
  ready: {
    slots: ['p', 'quest'],
    open: {
      friend: ['{p} has done everything "{quest}" asked. go collect, you have earned it', 'did it, {p}! "{quest}" is waiting for you to claim'],
      rival: ['"{quest}" finished, {p}? I hope the pay was worth the walk'],
      plain: ['{p} finished "{quest}". the book is waiting', 'every step of "{quest}" ticked off, I hear. nice, {p}'],
    },
    byPers: {},
  },
  claim: {
    slots: ['p', 'quest'],
    open: {
      friend: ['{p}! "{quest}" is done and paid. drinks, now', 'you finished "{quest}", {p}, and I never doubted it', 'proud of you, {p}. "{quest}" is not a small one', 'gz {p} on "{quest}", the whole camp heard'],
      rival: ['"{quest}" done, {p}? I would have been quicker, but congratulations', 'fine, {p}. "{quest}" was well played', 'enjoy "{quest}", {p}. the next one is mine'],
      plain: ['{p} finished "{quest}". gz', 'saw the notice: {p} closed "{quest}"', 'well done on "{quest}", {p}', 'another one for the book, {p}: "{quest}"'],
    },
    byPers: {
      grinder: ['"{quest}" cleared. you do not rest, {p}, and I respect it'],
      gatherer: ['{p} walked every mile of "{quest}", and it shows. gz'],
      crafter: ['a job like "{quest}" is built, not rushed. gz {p}'],
      merchant: ['"{quest}" paid out, {p}? good return on the legwork'],
      casual: ['oh, "{quest}" is done! {p}, how did you stay with it?'],
      hunter: ['{p} tracked "{quest}" to the end. a hunter\'s patience'],
    },
  },
};

/** After a claim that also paid a title, a keepsake or a chase unique (said by a second adventurer, or the same). */
export const QUEST_CLAIM_EXTRA: Record<'title' | 'keepsake' | 'unique', { slots: string[]; lines: string[] }> = {
  title: {
    slots: ['p', 'title'],
    lines: [
      '{title} {p}. it suits you',
      'I will have to call you "{title}" now, {p}',
      '"{title}", is it? the name carries, {p}',
      '{p}, {title}. even the fire at the hearth leaned in',
    ],
  },
  keepsake: {
    slots: ['p', 'item'],
    lines: [
      'the {item} on your wall, {p}? I will come and look',
      'a {item} for the croft. now that is a story to hang',
      '{p} earned the {item} the hard way. hang it high',
      'give the {item} a good hook, {p}',
    ],
  },
  unique: {
    slots: ['p', 'item'],
    lines: [
      '{item} out of a quest chest?? {p}, sit down',
      'the realm stirred for {p}, and now there is {item}',
      '{p} got {item}. nobody say luck, it was a long road',
    ],
  },
};

/**
 * What is said of one quest (by its id, or a notice's: `rq_week`, `rt_*`) when it is taken (`accept`, optional) and
 * claimed. No answers given away, only what the quest was like. The only slot is {p}; game/questtalk.ts reads both.
 */
export const QUEST_BY_ID: Record<string, { claim: string[]; accept?: string[]; nudge?: string[] }> = {
  q_threefold: {
    claim: ['{p} has a threefold edge now. it hums when it is drawn', 'three bars and a patient hammer. nicely done, {p}'],
    nudge: ['the old forge talks to those who bring it something, if you can read its coals', 'a smith told me the Banked Forge wants a recipe, not a gift'],
  },
  q_ring_company: {
    claim: ['{p} sat up with the old stones, I hear. they do like company', 'the rings are less lonely now, {p}. well done'],
    nudge: ['the old rings are lonelier than people think, and they keep their own hours', 'wear something you made yourself, my gran said, and the old stones will know you'],
  },
  q_sleepers_count: {
    claim: ['{p} paid the Sleeper his due. the count came out true', 'somebody finished the Sleeper\'s sum. the snow went still for a moment'],
    nudge: ['his pages count things, if you are the patient sort and can multiply', 'the man in the snow left numbers, and a stair is a good place for a number'],
  },
  q_masons_debt: {
    claim: ['{p} paid the mason\'s debt in full, and the Waystone knows it', 'dressed, laid, and read at dusk. the Yard is square with you, {p}'],
  },
  q_kiln_letters: {
    claim: ['the Scorchwell letters were answered. {p} carried them, and the beacon burned', 'a warlord quiet, a beacon warm: {p} had a busy Reach'],
  },
  q_borrowed_beat: {
    claim: ['{p} lent a heart and it was returned. somebody is on their feet again', 'a cordial given, a stair walked, a harp heard. {p} is the kind of friend you want'],
  },
};
