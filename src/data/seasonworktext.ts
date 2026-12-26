// The words of the season's work (docs/design/works2.md sections 6 and 7). Never a word of CLOSED_TALK (data/realmclosed.ts),
// solo or realm alike; `realm` wordings hold no word of a season's end and no countdown. The works' names go in without
// their "The". Tests: tests/seasonwork-ui.test.ts.
import { hash2 } from '../core/rng';
import { MAT } from './items';
import type { SeasonWorkDef, WorkLine } from './seasonwork';

/** One sentence each on what it is, by work id. */
export const SEASON_WORK_DESC: Record<string, string> = {
  tw_green_arch: 'A tall arch of bent poles, lashed green, with leaves and blossom at its crown.',
  tw_cinder_stack: 'The new chimney of the town kiln, square and tall, with a throat that glows.',
  tw_slip_hull: 'A river hull built on dry land: ribs first, then planks, then a mast with a pennant.',
  tw_long_tent: 'A long tent of poles and hides, hung with lanterns, with room for the whole town.',
};

/** What to bring for a line, in the window under its bar. */
export const LINE_HINT: Record<WorkLine, string> = {
  wood: 'logs, planks',
  stone: 'stone, blocks',
  metal: 'bars',
  hide: 'hides, leather',
  herb: 'any herb',
  food: 'fish, crops, meals',
};

/** "pine logs" for 6, "pine log" for 1; what is not counted by the piece stays as it is ("6 fenslate", "6 pike stew"). */
export function goodsWord(n: number, good: string): string {
  const name = (Object.hasOwn(MAT, good) ? MAT[good].name : good).toLowerCase();
  return n !== 1 && /(log|plank|block|bar|hide|root|petal|thistle|bell|pepper|cap|gourd|pie|cake|bake|roast|crock|parcel|eel|minnow)$/.test(name) ? `${name}s` : name;
}

export type SeasonChatKey = 'gave' | 'bought' | 'wage' | 'crew' | 'crowned' | 'beside';
/** What adventurers say, each from a real event: a line claims nothing that the event does not tell. */
export const SEASON_CHAT: Record<SeasonChatKey, readonly string[]> = {
  /** From their own bags. {n}, {good}, {work}. */
  gave: [
    '{n} {good} for the {work}. if it leans one day, it was not my share',
    'left {n} {good} with the crew of the {work}. my bag shuts again',
    'the {work} has {n} of my {good} now. it did not say thank you',
    'gave {n} {good} to the {work}. a small load, but i carried it myself',
    '{n} {good} off my back and over to the {work}',
    'had more {good} than i need, so the {work} gets {n}',
    'somebody write down {n} {good} from me for the {work}',
    'does the {work} still want {good}? too late, i left {n}',
  ],
  /** Off the book, with nothing of their own to give. {n}, {good}, {work}. */
  bought: [
    'bought {n} {good} off the book, straight to the {work}',
    'had nothing to spare for the {work}, so i bought {n} {good}',
    '{n} {good} for the {work}, bought and paid for. coin is lighter to carry',
    'whoever sold me {n} {good}: it all went to the {work}',
  ],
  /** Gold into the chest. {gold}, {work}. */
  wage: [
    '{gold} gold in the chest of the {work}. ropes do not pull themselves',
    'paid {gold} gold toward the crew of the {work}. cheaper than lifting it myself',
    'put {gold} gold by for whoever hoists the {work}',
    'my purse was getting heavy. the {work} took {gold} gold of it',
    '{gold} gold for the crew at the {work}. no, i do not want it carved anywhere',
    'the crew of the {work} eats on me for a while. {gold} gold, so no seconds',
  ],
  /** Was of the crew, at the end of a raising (a stage may not have gone up: no line says so). {n} the crew, {work}. */
  crew: [
    '{n} of us hauled at the {work}. i can still feel every finger',
    'done at the {work}, {n} on the crew and nobody under it',
    'my hands smell of rope. good shift at the {work}, {n} of us',
    'worked the {work} with a crew of {n}. somebody kept shouting heave. it was me',
    'a crew of {n} at the {work}. half pulled, half gave advice',
    '{n} of us at the {work}, and for once all pulling the same way',
    'the crew of the {work} is packing up, all {n} of us. i need to sit down',
    'took my turn on the crew at the {work}. {n} of us, and not one knew the song',
  ],
  /** Was of the crew that raised the crown. {work}, {player} (whose load made it ready: a player or an adventurer). */
  crowned: [
    'the {work} is crowned. {player} brought the load that settled it, we only did the lifting',
    'the top is on the {work}. thank {player} for the goods and us for the noise',
    'look up! the {work} has its crown, and {player} brought what it was waiting for',
    'we crowned the {work}. without that load from {player} we would still be looking at it',
    'the scaffold is down and the {work} is up. {player} had the goods, i had a rope',
    'if they ask who finished the {work}: {player} with the load, and us with the ropes',
  ],
  /** A player took a rope beside them. {player}, {work}. */
  beside: [
    '{player} took the rope next to mine at the {work}. pulls well',
    'good to have had {player} on a rope beside me at the {work}',
    'when {player} took hold beside me, the {work} got lighter',
    'ask {player} about the {work}. we were on the ropes side by side',
    '{player} took hold right beside me at the {work}. brave, nobody had said how i pull',
  ],
};

/**
 * A line of `key` with its words in; `pick` is any whole number of the event (no die is thrown). `good`: a material's id or
 * its name, written as chat writes it ("6 pine logs").
 */
export function seasonLine(key: SeasonChatKey, pick: number, vars: Record<string, string | number>): string {
  const bank = SEASON_CHAT[key];
  const say = vars.good === undefined ? vars : { ...vars, good: goodsWord(Number(vars.n ?? 2), String(vars.good)) };
  const word = (v: string | number | undefined, all: string) => (typeof v === 'number' ? v.toLocaleString('en-US') : (v ?? all));
  return bank[Math.floor(hash2(pick, bank.length, 7177) * bank.length)].replace(/\{(\w+)\}/g, (all, k: string) => word((say as Record<string, string | number>)[k], all));
}

/** "a, b and c" */
export const andList = (l: readonly string[]): string => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
const WANTS: Record<WorkLine, string> = { wood: 'wood', stone: 'stone', metal: 'metal', hide: 'hides', herb: 'herbs', food: 'food' };
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** "stage 1", "stage 2", "the crown" */
export const stageWord = (stage: number): string => (stage >= 3 ? 'the crown' : `stage ${stage}`);
/** A season's name in a ribbon's: "Sapwake", never "The Sapwake". */
const short = (season: string) => season.replace(/^The /, '');

/** The realm's own lines (system chat, toasts, the Chronicle). */
export const SEASON_SAID = {
  /** A new work. `carried`: solo, what the festival left went into it. */
  begun: (def: SeasonWorkDef, realm: boolean, carried: boolean) =>
    `The ${def.name} is staked out by the Mason's Yard. It wants ${andList(def.lines.map((l) => WANTS[l]))}.${!realm && carried ? ' What was left of the pile went to the first stakes.' : ''}`,
  /** A stage (1 to 3) waits for the crew. */
  ready: (def: SeasonWorkDef, stage: number, who?: string) => `The ${def.name}: ${stageWord(stage)} is ready to raise.${who ? ` Last load: ${who}.` : ''}`,
  /** A stage below the crown went up. */
  raised: (def: SeasonWorkDef, stage: number) => `The crew has raised the ${def.name}: ${stage} of 3.`,
  crowned: (def: SeasonWorkDef, who?: string) => `The ${def.name} is crowned.${who ? ` The last load was brought by ${who}.` : ''}`,
  /** To the player who earned it. `season`: its name, with or without "The". */
  ribbon: (season: string) => `${short(season)} ribbon earned. It is yours for good.`,
  gilded: (season: string) => `Your ${short(season)} ribbon is gilded, for good.`,
  /** To a player who held a rope or had put their name down. */
  rope: (others: number, marks: number) => `Held a rope${others > 0 ? ` with ${NUMBERS[others] ?? others} other${others === 1 ? '' : 's'}` : ''}: +${marks} marks.`,
  /** To a player whose name was down when the season turned with no stage to raise. */
  called: (marks: number) => `Your name was down as the season turned: +${marks} marks.`,
  /** The Chronicle's row on the work before. */
  story: (def: SeasonWorkDef, crowned: boolean, who?: string) => (crowned ? `The ${def.name} was crowned${who ? `; the last load was ${who}'s` : ''}.` : `The ${def.name} made way for the next work.`),
};

/** What stands under the cursor at the site (hover). */
export const seasonSiteLabel = (def: SeasonWorkDef): string => `The ${def.name}`;

/** Why the season's ops were refused, by op and code (raising.ts `CallWhy`); a code not here falls back on ops.ts REFUSAL. */
export const SEASON_REFUSED: Record<string, Record<string, string>> = {
  callCrew: {
    none: 'Nothing stands there to raise.',
    rest: 'The crew is resting. Try again a little later.',
    empty: 'They come for 500 gold in the chest, or for a stage that waits.',
    raising: 'The crew is already at work.',
    down: 'Your name is already down.',
  },
  takeRope: { none: 'No crew is at work right now.', had: 'You already hold a rope.', full: 'Every rope is taken.' },
};
