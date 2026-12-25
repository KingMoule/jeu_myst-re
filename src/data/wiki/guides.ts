import type { Words } from '../wikidefs';

/**
 * The Marchbook's guides (docs/design/wiki2.md §4.11): how a thing works, 80 to 150 words and one small table. Every number
 * here is the game's own and tests/wikisite.test.ts holds it to the code. No chances: a guide says what helps, not how much.
 */

/** No article is written here (index.ts and tests/wikiwords.test.ts read this name from every file of the folder). */
export const WORDS: Words = {};

export interface Guide {
  /** The page's id: `guide.<id>`. */
  id: string;
  title: string;
  /** The first sentence, for a card and a list. */
  lead: string;
  /** The rest, one string a paragraph. */
  text: readonly string[];
  table: { title: string; cols: readonly string[]; rows: readonly (readonly string[])[] };
  /** Ids of lists, trades and other guides. */
  see: readonly string[];
  /** What is left out until the reader has met it: the beginning of a paragraph or a row's first cell, and what opens it. */
  until?: Readonly<Record<string, Until>>;
}
/** The Questbook in hand, a piece of that quality held, or the page of a good known. */
export type Until = 'questbook' | 'legendary' | 'mythic' | `item.${string}`;

export const GUIDES: readonly Guide[] = [
  {
    id: 'trading',
    title: 'The Trading Post',
    lead: 'The Trading Post is where everyone in the realm buys and sells, and nobody sets the prices but them and you.',
    text: [
      'An order to buy or to sell trades at once with the best price waiting on the other side. What is left over waits in the book until somebody takes it, and yours do not run out. The order that was waiting sets the price, so you never pay more than you offered.',
      'Gold for a buying order is set aside when you place it. Take the order down and it comes back, and so do goods you had up for sale. Arms and armour are sold piece by piece, at a price you name.',
      'The seller pays a small tax out of each sale. If your bags are full, what you bought waits in the mailbox there.',
    ],
    table: {
      title: 'The small print',
      cols: ['What', 'How much'],
      rows: [
        ['Tax on goods sold', '4 coins in every 100'],
        ['Tax on gear sold', '6 coins in every 100'],
        ['Tax on buying', 'none'],
        ['Orders you can have waiting', '40'],
      ],
    },
    see: ['list.goods', 'guide.quality'],
  },
  {
    id: 'quality',
    title: 'Item quality and item level',
    lead: 'Two things make a piece of gear good: its item level and its quality.',
    text: [
      'Item level sets the base figures: damage, armour, health. It also sets how strong an affix can be, and the Combat level needed to wear the piece, which is four below it. What you make rises in item level with your level in the trade.',
      'Quality is the colour of the name. It sets how many affixes a piece carries, and lifts the base figures a little.',
      'A bench can turn out anything from Common to Epic, and does better the further you are past the recipe’s level. What is better still comes from the wilds. So a plain piece of high item level may still beat a fine old one: compare the figures, not the colours.',
      'The Runestone Circle can raise a piece one quality at a time, as far as Legendary.',
    ],
    table: {
      title: 'Affixes by quality',
      cols: ['Quality', 'Affixes'],
      rows: [
        ['Common', 'none'],
        ['Uncommon', '1'],
        ['Rare', '2 to 3'],
        ['Epic', '3 to 4'],
        ['Legendary', '4 to 5'],
        ['Mythic', '5 to 6'],
      ],
    },
    see: ['skill.enchanting', 'list.gear.weapon', 'list.gear.armour', 'guide.mending'],
    until: { 'The Runestone Circle': 'legendary', Legendary: 'legendary', Mythic: 'mythic' },
  },
  {
    id: 'mending',
    title: 'Mending',
    lead: 'Gear wears with use, and a piece worn down to nothing is broken: it stays on you and gives nothing until it is mended.',
    text: [
      'Nothing is ever lost to wear. General Goods in town mends all you wear and carry for gold. The bill grows with item level, with quality and with how much is missing, so there is no saving in waiting, and none in hurrying either.',
      'A mending kit does part of the same work out in the wilds, on everything you wear at once. Four trades make one, and each kit is best on its own kind of gear. Kits can also be bought at the Trading Post.',
      'Before a long walk, look at your gear in the character window. A weapon that breaks far from home is a long way from the counter.',
    ],
    table: {
      title: 'What wears, and who makes a kit',
      cols: ['What', 'Which'],
      rows: [
        ['Each kill', 'your weapon, a little'],
        ['Each blow you take', 'one piece you wear, a little'],
        ['Each death', 'every piece you wear, by a tenth'],
        ['Kit for metal armour', 'Smithing 16, at the Forge'],
        ['Kit for leather', 'Leatherwork 17, at the Tannery'],
        ['Kits for weapons and shields', 'Woodcraft 9, Leatherwork 10 or Stonewright 18, each at its own station'],
      ],
    },
    see: ['list.making.forge', 'list.making.tannery', 'list.making.yard', 'guide.rest'],
    until: { 'Kit for metal armour': 'item.kit_mend_1', 'Kit for leather': 'item.kit_mend_2', 'Kits for weapons and shields': 'item.kit_mend_3' },
  },
  {
    id: 'rest',
    title: 'Resting and time away',
    lead: 'Health comes back by itself, quickly once a fight is over, and the realm carries on while you are gone.',
    text: [
      'Six seconds after the last blow you took, your health begins to climb quickly. In a fight it hardly moves, so eat or drink a draught there. Resting is faster still by a lit camp fire or inside the fence of your own croft once a cottage stands on it.',
      'If you fall, you wake with full health, as a rule in town. You lose a tenth of the gold you carry and your gear takes some wear. Your bags stay yours.',
      'You can leave whenever you like. Your own character waits where you left it and is never the worse for it, while what you set going carries on.',
    ],
    table: {
      title: 'While you are away',
      cols: ['What', 'What becomes of it'],
      rows: [
        ['Crops', 'ripen, then wait for you'],
        ['Snares', 'fill up, then wait for you'],
        ['Your orders', 'can be filled by others'],
        ['Your goods and gold', 'stay as they were'],
        ['The other folk', 'go on working, trading and talking'],
      ],
    },
    see: ['list.food', 'skill.cultivation', 'skill.trapping', 'guide.mending'],
  },
  {
    id: 'levels',
    title: 'Levels and trades',
    lead: 'There are sixteen trades, Combat among them, and each is raised by doing it.',
    text: [
      'Nothing has to be chosen: one character can learn them all. Every level asks more than the last, and harder work pays more, so move on when something new opens. The page of a trade lists what each level opens for a good way ahead of you.',
      'The trades feed one another. What one gathers another makes, and what is made helps you fight and gather better. Whatever you would rather not do yourself can be bought from somebody who likes it.',
      'Combat gives health and damage at every level, a technique at some, and a point to spend on attunements at others. The gathering trades earn points of their own.',
    ],
    table: {
      title: 'What Combat brings, and when',
      cols: ['Combat level', 'What it brings'],
      rows: [
        ['1', 'the first technique'],
        ['6', 'the second technique'],
        ['12', 'the third technique'],
        ['20', 'the fourth technique'],
        ['10, 20, 30, 45, 60', 'a point for attunements'],
      ],
    },
    see: ['list.trades', 'skill.combat', 'guide.quality'],
  },
  {
    id: 'goals',
    title: 'Goals, contracts and quests',
    lead: 'Wherever you are, something close by is worth doing next, and the realm keeps a list or two of it.',
    text: [
      'Your goals come first: they show a trade or a place in town, one step after another, and each pays some gold the moment it is done. There is nothing to hand in. None of them runs out, so go your own way and come back to them when you like.',
      'The Contract Board in town has notices from the patrons there. Each asks for a number of one good. Bring it in your bags and hand it in at the board. A notice goes when its time is up or another adventurer is quicker, and a new one takes its place.',
      'The Questbook holds the longer stories, with the step you are on and where it leads. Press J to open it, or find it in the menu.',
    ],
    table: {
      title: 'What each pays',
      cols: ['What', 'What it pays'],
      rows: [
        ['A goal', 'gold'],
        ['A contract', 'gold, XP in the trade of the good, and standing with the patron'],
      ],
    },
    see: ['list.trades', 'guide.trading', 'guide.levels'],
    until: { 'The Questbook': 'questbook' },
  },
  {
    id: 'vault',
    title: 'The Vault',
    lead: 'The Vault in town keeps what your bags cannot hold, for as long as you like.',
    text: [
      'It is made of chambers of 40 places each. The first is yours from the start and the others are bought with gold, once and for good. Each can have a name of your choosing.',
      'While you stand in town, every bench there takes what a recipe needs from your bags first and then from the Vault. There is no need to carry it across: this book counts it too when it says what you can make.',
      'Out in the wilds only your bags count. What you sell at the Trading Post, and what you hand in, comes out of them as well.',
    ],
    table: {
      title: 'What a chamber costs',
      cols: ['Chamber', 'Gold'],
      rows: [
        ['The first', 'none'],
        ['The second', '750'],
        ['The third', '4,000'],
        ['The fourth', '15,000'],
        ['The fifth', '50,000'],
      ],
    },
    see: ['list.goods', 'list.ready', 'guide.trading'],
  },
  {
    id: 'book',
    title: 'The Marchbook itself',
    lead: 'This book holds a page on everything you have met, and on everything a bench or a counter has shown you.',
    text: [
      'Figures such as levels, healing and recipes are the same for everyone. Counts are yours alone: how many you felled, what was left, how often. Where the book says how often a thing comes, it is speaking of your own luck so far and promising nothing.',
      'The longer notes are by Archivist Pell. They open one after another as you fell, gather, make and find, and the line at the foot of the box says how far the next one is.',
      'A page that is still short says what to do next. When a name cannot be found, it is not in your copy, and the book will not say more than that.',
    ],
    table: {
      title: 'Ways to look a thing up',
      cols: ['With', 'Do this'],
      rows: [
        ['Mouse', 'right click it, then Look it up'],
        ['Keyboard', 'point at it and press L'],
        ['Finger', 'hold it, then Look it up'],
        ['Its name', 'type it in the search box'],
      ],
    },
    see: ['list.beasts', 'list.goods', 'list.trades'],
  },
];
