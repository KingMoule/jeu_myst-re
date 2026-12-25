import type { PersonId } from '../townsfolk';
import type { Words } from '../wikidefs';
import { bold } from './site';

/**
 * The words of the pages on quests, people, the shop and named gear (docs/design/wiki2.md §4.8 to 4.12). Lazy, as all of
 * src/data/wiki. A page says nothing a reader has not met: what is still ahead is never counted here.
 */

// (every file of this folder is read for its articles)
export const WORDS: Words = {};

// ------------------------------------------------------------------ quests

export const QUEST_KIND = { riddle: 'Riddle', chain: 'Errand', rite: 'Rite' } as const;
export const QUEST_STATE = { ready: 'Ready to claim', active: 'Under way', available: 'On offer', done: 'Done' } as const;
export type QuestState = keyof typeof QUEST_STATE;

export const QUEST = {
  lead: (p: { title: string; kind: keyof typeof QUEST_KIND; state: QuestState }): string => {
    const what = p.kind === 'riddle' ? 'a riddle' : p.kind === 'chain' ? 'an errand' : 'a rite';
    const now = { ready: 'You have done it all, and its reward waits in the Questbook.', active: 'You have it under way.', available: 'It is on offer to you now.', done: 'You have done it.' };
    return `${bold(p.title)} is ${what}. ${now[p.state]}`;
  },
  stub: 'You have not taken it yet. Its steps are written here as you come to them.',
  clue: 'The clue',
  known: 'Words to know',
  steps: 'Steps',
  hints: 'Hints you have had',
  gives: 'What it gives',
  gave: 'What it gave you',
  story: 'How it went',
  others: 'Your quests',
  step: 'Step',
  state: 'State',
  stepState: { done: 'Done', current: 'Now', ahead: '' },
  by: 'Given by',
  found: 'Found',
} as const;

// ------------------------------------------------------------------ people

/** What comes of asking each one their question. */
export const ASKED: Readonly<Record<PersonId, string>> = {
  trader: 'She looks through your bags and names up to three stacks that bring more at the Trading Post than at the counter.',
  vault_clerk: 'He goes through your bags and your Vault for what a notice, an adventurer or one of your quests is waiting for.',
  apothecary: 'She counts the draughts and the plain meals on your belt. What is short for your level she fetches from the Trading Post, at the sellers’ own prices.',
  smith: 'She picks one slot to better and says how: a piece for sale that your purse can bear, or one you could make.',
  gate_wardens: 'They tell of the named beasts and where each keeps. They also hand out a tally: one kind of beast to thin out, for pay.',
  courier: 'He says where the good you lack grows or lies. He has parcels to hand on too, for pay.',
  innkeeper: 'She says how many bowls are in the common pot, and who filled it. A bowl does you good for a while.',
  registrar: 'He weighs your guess at a riddle and says how much of it is right. The first of the day costs nothing.',
  cutter: 'She points out the nearest pine with logs left in it, and says what yours are worth whole and what they are worth sawn.',
  weirkeeper: 'He says what the water gives. Once a day he swaps a raw minnow of yours for one he has grilled.',
  sparrer: 'He keeps count of your clean swings at the sack, and says what flies nearby that is worth stepping away from.',
};

export const PERSON_WORDS = {
  /** `many`: two of them under one name. */
  lead: (p: { title: string; trade: string; place: string; many: boolean; wayside: boolean }): string =>
    p.wayside ? `${bold(p.title)} is a ${p.trade}, to be found ${p.place}.` : `${bold(p.title)} ${p.many ? 'are' : 'is'} the ${p.trade} of ${p.place}.`,
  dusk: (place: string): string => `${place} at dusk`,
  ask: 'What to ask',
  question: (q: string): string => `“${q}”`,
  fetches: 'What she fetches',
  takes: 'What goes in the pot',
  takesLine: 'Raw fish, crops and plain meals. Of those you know:',
  mends: 'What the town asks for',
  mendsLine: (label: string, good: string): string => `${label} are kept whole with ${good}.`,
  quests: 'Quests from them',
  standing: 'Your standing',
  station: 'Works at',
  others: 'People you have met',
} as const;

// ------------------------------------------------------------------ the shop

export const SHOP = {
  title: 'General Goods',
  lead: `${bold('General Goods')} is the counter in town that sells the plain things and buys anything at all.`,
  where: 'In town',
  buys: 'Anything you carry',
  sells: 'For sale',
  sellsNote: 'The price at this counter never moves. The Trading Post may be cheaper, or dearer.',
  pays: 'What it pays for what you hold',
  paysLine: 'The counter pays the same whatever the day. The last column is what the Trading Post gave of late.',
  paysNone: 'You carry nothing that stacks.',
  counter: 'Pays',
  mends: 'Your gear',
  mendsLine: 'It mends worn gear for gold, and takes every Common piece you carry off your hands at once.',
  oddments: 'Oddments',
  oddmentsLine: (who: string, share: number): string => `${who} buys curios here, at ${share}% of what they are worth. The counter pays less.`,
  sellsFact: 'Sells',
  buysFact: 'Buys',
  hold: 'You hold',
  post: 'Trading Post',
} as const;

// ------------------------------------------------------------------ named gear

export const NAMED = {
  lead: (p: { title: string; base: string; what: string }): string => `${bold(p.title)} is a named piece, ${p.what}. It is made on the lines of ${p.base}.`,
  setLead: (p: { title: string }): string => `${bold(p.title)} is a set: its pieces do more for you worn together.`,
  power: 'What it does',
  powerAll: 'Worn, it always does this:',
  base: 'Made as',
  carries: 'What it carries',
  carriesNow: 'As the best of those you hold has it:',
  carriesEver: 'Whatever its item level, it carries:',
  tale: 'What is said of it',
  from: 'Who left it',
  fromNone: 'Your notes do not say who left it.',
  /** The same under a list, after "A dash under …:". */
  fromDash: 'your notes do not say',
  together: 'Worn together',
  withN: (n: number): string => `With ${n} pieces`,
  pieces: 'Pieces you have had',
  others: 'Named gear you have had',
  wornNow: 'Worn now',
  yes: 'Yes',
  wearing: 'You wear',
  kindUnique: 'Named piece',
  kindPiece: 'Set',
  manySlots: 'more than one slot',
} as const;

// ------------------------------------------------------------------ the second box at the foot of a page

/** Its rows, beside the names of the lists. */
export const NAV_ROWS = { work: 'To gather', goods: 'Goods made', gear: 'Gear made' } as const;
