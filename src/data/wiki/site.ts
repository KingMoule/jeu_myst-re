import { fmtNum } from '../../core/util';
import type { SkillId } from '../skills';
import type { Words } from '../wikidefs';

/**
 * The Marchbook's own words, second edition (docs/design/wiki2.md §2, §3.2, §4, §5): what the site says of a thing before
 * Pell says anything. Plain, short, exact. No name of a thing stands here, no chance and no count of what is missing: names
 * and numbers come in as parameters, from what the reader already knows.
 * In a lead, `**x**` is bold and `[[id|text]]` a link; `bold` and `linked` write them.
 */

/** No article is written here (index.ts and tests/wikiwords.test.ts read this name from every file of the folder). */
export const WORDS: Words = {};

// ------------------------------------------------------------------ small tools

export const bold = (title: string): string => `**${title}**`;
/** A name in a lead: a link when it has a page, plain text when not. */
export const linked = (r: { id: string; text: string }): string => (r.id ? `[[${r.id}|${r.text}]]` : r.text);
/** "The Greenwood" inside a sentence: "the Greenwood". Also for the text of a link. */
export const midway = (name: string): string => name.replace(/^The /, 'the ');
const count = (n: number, one: string, many = `${one}s`): string => (n === 1 ? `one ${one}` : `${n} ${many}`);

// ------------------------------------------------------------------ the frame

export const SITE = {
  name: 'The Marchbook',
  search: 'Search the Marchbook',
  contents: 'Contents',
  sortBy: 'Sort by',
  sortTurn: 'The other way round',
  hide: 'hide',
  show: 'show',
  back: 'Back',
  forward: 'Forward',
  close: 'Close',
  menu: 'Menu',
  see: 'See also',
  cats: 'Categories',
  all: 'All',
  showAll: 'Show all',
  /** Over a trade's levels: the rows folded away. */
  showBehind: (n: number): string => `Show all, with ${n} behind you`,
  showLess: 'Show fewer',
  loading: 'Finding the page.',
} as const;

/** The navigation column: groups, then entries by list id. A resource list and a bench have theirs below. */
export const NAV_GROUPS = {
  creatures: 'Creatures',
  goods: 'Goods',
  gear: 'Arms and armour',
  trades: 'Trades',
  making: 'Making',
  land: 'The land',
  people: 'People and quests',
  guides: 'Guides',
  recent: 'Recent',
} as const;
export const NAV_HOME = 'Main page';

export const HOME = {
  welcome: 'Welcome to the Marchbook',
  /** Under it: what the copy holds and, of that, what the reader's own work put there. It never says of how many. */
  pages: (n: number, own: number): string => (n ? `**${fmtNum(n)} ${n === 1 ? 'page' : 'pages'}**, ${own === n ? (n === 1 ? 'from your own work' : 'all from your own work') : `${own ? fmtNum(own) : 'none'} of them from your own work`}` : '**No pages yet**'),
  sub: 'Look up what you hold, what you fight and what you mean to make.',
  portals: 'Browse',
  trades: 'Trades',
  fresh: 'New in your copy',
  featured: 'Featured page',
  readOn: 'Read on',
  start: 'Good places to start',
  near: 'Close to opening',
  /** In `fresh`: a page that is new, the pages a level brought, a page with more than one new section. */
  newPage: 'New page',
  brought: (n: number): string => `${n} new ${n === 1 ? 'page' : 'pages'}`,
  sections: (n: number): string => `${n} new sections`,
  /** The last entry: the profile and its patterns. */
  ferry: 'The ferryman’s box',
} as const;

/** The main page's tiles, one line each. The three last lead straight to a list. */
export const PORTALS = {
  creatures: { name: 'Creatures', line: 'What you have fought, and what it left.' },
  goods: { name: 'Goods', line: 'What it is, where from, what for.' },
  gear: { name: 'Arms and armour', line: 'What to wear, and who makes it.' },
  trades: { name: 'Trades', line: 'What each level opens.' },
  making: { name: 'Making', line: 'Every bench and its recipes.' },
  land: { name: 'The land', line: 'Where things grow, lie and live.' },
  guides: { name: 'Guides', line: 'How things work, in one page each.' },
  food: { name: 'Food', line: 'What heals, and how much.' },
  ready: { name: 'What can I make?', line: 'Recipes you have all the parts for.' },
} as const;

/** A newcomer's box on the main page. */
export const START = {
  trade: (name: string, level: number): string => `${name}, your best trade so far (level ${level})`,
  food: 'Food, for when a fight goes badly',
  forge: 'The Forge, where arms and armour begin',
  book: 'How to use this book',
} as const;

export const SEARCH = {
  all: (typed: string): string => `All results for "${typed}"`,
  results: (typed: string): string => `Results for "${typed}"`,
  none: 'Nothing by that name in your copy.',
  /** Over names a slip or two from what was typed. */
  near: 'Nothing by that name in your copy. Close to it:',
  /** Under `none`: what to do next. The same for a thing that exists and one that does not. */
  noneNext: 'Try a shorter word, or browse here:',
  /** The heading over pages found by Pell's text and not by their name. */
  said: 'Mentioned in',
} as const;

/** L on something with no page: the main page opens with this. */
export const NO_PAGE = 'No page on that yet.';
/** The words when Pell's text did not load. The tables are there all the same. */
export const NO_WORDS = 'Pell’s notes would not load. The rest of the page is complete.';

/** What a thing is, in a word or three, under its name in a suggestion or a card. */
export const UNDER = {
  beast: (land?: string): string => (land ? `Beast of ${midway(land)}` : 'Beast'),
  great: 'Great one',
  trade: 'Trade',
  land: 'Land',
  place: (land?: string): string => (land ? `Place in ${midway(land)}` : 'Place'),
  list: 'List',
  guide: 'Guide',
  station: 'Station',
  shop: 'Shop',
  unique: 'Named piece',
  set: 'Set',
} as const;

// ------------------------------------------------------------------ the lists

export interface ListWords {
  /** In the navigation column and at the head of the page. */
  name: string;
  /** One sentence under the title. */
  lead: string;
}

/** By list id, without `list.`. */
export const LISTS: Readonly<Record<string, ListWords>> = {
  beasts: { name: 'Beasts', lead: 'Every beast you have felled, with its level, its land and your own count.' },
  greats: { name: 'Great ones', lead: 'The great ones you have helped bring down, and where each was met.' },
  food: { name: 'Food', lead: 'What can be eaten, even in the middle of a fight, and how much health it gives back.' },
  draughts: { name: 'Draughts and tonics', lead: 'Draughts heal at once; tonics lend you something for a while.' },
  materials: { name: 'Materials', lead: 'What the trades work with: gathered, taken from beasts, or made at one bench for another.' },
  finds: { name: 'Finds', lead: 'The rarer things you have come home with. Each page says what it is good for.' },
  goods: { name: 'All goods', lead: 'Everything that stacks in a bag, by the groups the Trading Post uses.' },
  'gear.weapon': { name: 'Weapons', lead: 'What can be held to hit with, from the first level to make to the last you can see.' },
  'gear.offhand': { name: 'Off hand', lead: 'What goes in the other hand.' },
  'gear.armour': { name: 'Armour', lead: 'What is worn from head to foot. The chips narrow it to one part of you.' },
  'gear.jewel': { name: 'Rings and amulets', lead: 'Small pieces, worn for what they add and not for their armour.' },
  named: { name: 'Named gear', lead: 'The named pieces and the sets that have passed through your hands.' },
  quests: { name: 'Quests', lead: 'What you have under way, what is on offer to you, and what you have done.' },
  people: { name: 'People and shops', lead: 'Those you have spoken with, and the counters you have stood at.' },
  trades: { name: 'Trades', lead: 'Every trade there is, each raised by doing it, and where you stand in it.' },
  lands: { name: 'Lands', lead: 'The lands of the realm by the levels that suit them.' },
  places: { name: 'Places', lead: 'The places you have found on foot.' },
  'res.logging': { name: 'Trees', lead: 'Trees to fell, by the Logging level each one asks.' },
  'res.mining': { name: 'Veins', lead: 'Veins to break, by the Mining level each one asks.' },
  'res.fishing': { name: 'Waters', lead: 'Waters to fish, by the Fishing level each one asks.' },
  'res.herbalism': { name: 'Herbs', lead: 'Wild herbs to pick, by the Herbalism level each one asks.' },
  'res.cultivation': { name: 'Crops', lead: 'Crops to sow, by the Cultivation level each one asks. They ripen while you are elsewhere.' },
  'res.trapping': { name: 'Warrens', lead: 'Warrens to set snares at, by the Trapping level each one asks.' },
  'res.stone': { name: 'Crags and clays', lead: 'Stone to cut and clay to dig, by the level each one asks.' },
  ready: { name: 'What can I make?', lead: 'Every recipe you have all the parts for just now, at any bench, the most XP a minute first.' },
  'making.forge': { name: 'Forge', lead: 'Bars, arms and armour, all by Smithing.' },
  'making.hearth': { name: 'Hearth', lead: 'Meals that heal, all by Cooking.' },
  'making.workbench': { name: 'Workbench', lead: 'Planks and what is shaped from them, by Woodcraft.' },
  'making.alembic': { name: 'Alembic', lead: 'Draughts and tonics, all by Alchemy.' },
  'making.lodge': { name: 'Trophy Lodge', lead: 'Rings and amulets carved from trophies, by Talismanry.' },
  'making.tannery': { name: 'Tannery', lead: 'Leather and the light gear stitched from it, by Leatherwork.' },
  'making.yard': { name: 'Mason’s Yard', lead: 'Raw stone dressed into blocks, and what is made of them, by Stonewright.' },
  'making.kiln': { name: 'Kiln', lead: 'Clay fired into wares that other trades use, by Kilncraft.' },
  guides: { name: 'Guides', lead: 'How things work, one page each. Open from the first day.' },
};

/** The chips that are not a land, a slot or a group of goods. */
export const CHIPS = { can: 'Can make', work: 'Can work', carried: 'Carried', ready: 'Ready' } as const;

/** A list whose chips let nothing through. */
export const LIST_EMPTY: Readonly<Record<'any' | keyof typeof CHIPS, string>> = {
  any: 'Nothing here fits that. Choose All to see the whole list.',
  can: 'Nothing here is within your level yet. Choose All to see what comes first.',
  work: 'Nothing here is within your level yet. Choose All to see what comes first.',
  carried: 'You carry none of these. Choose All to see where to get some.',
  ready: 'You lack a part for each of these. Choose All, and look under Takes.',
};

// ------------------------------------------------------------------ leads, one sentence or two

export type ResWord = 'tree' | 'vein' | 'water' | 'herb' | 'crop' | 'warren' | 'crag' | 'clay';

/** How a resource is worked. `{t}` is the trade, `{n}` its level. */
const RES_LEAD: Readonly<Record<ResWord, string>> = {
  tree: 'is a tree, felled with {t} from level {n}.',
  vein: 'is a vein, worked with {t} from level {n}.',
  water: 'is a water to fish, open to {t} from level {n}.',
  herb: 'is a wild herb, picked with {t} from level {n}.',
  crop: 'is a crop, sown with {t} from level {n}.',
  warren: 'is a warren, where snares can be set with {t} from level {n}.',
  crag: 'is a crag, cut with {t} from level {n}.',
  clay: 'is a clay bank, dug with {t} from level {n}.',
};

/** Where a good comes from, for its lead: the first of these that is known. */
export type GoodFrom =
  | { how: 'made'; station: string; trade: string; level: number }
  | { how: 'gathered' | 'left'; by: string }
  | { how: 'sold'; by: string }
  | { how: 'unknown' };

const goodFrom = (f: GoodFrom): string => {
  switch (f.how) {
    case 'made': return `is made at ${f.station} from ${f.trade} level ${f.level}.`;
    case 'gathered': return `is gathered from ${f.by}.`;
    case 'left': return `is left by ${f.by}.`;
    case 'sold': return `is sold by ${f.by}.`;
    case 'unknown': return 'is known here by name, from a recipe that takes it.';
  }
};

/**
 * One pattern per kind of page. `title` is plain and set in bold here; every other name comes ready (`linked`, `midway`),
 * a station with its article ("the Forge").
 */
export const LEAD = {
  beast: (p: { title: string; land?: string }): string => `${bold(p.title)} is a beast ${p.land ? `of ${p.land}` : 'met in more than one land'}.`,
  /** `rift`: it comes out of rifts. Neither: it has no land of its own. */
  great: (p: { title: string; land?: string; rift?: boolean }): string =>
    `${bold(p.title)} is a great one${p.land ? ` of ${p.land}` : p.rift ? ', met in rifts in any land' : ''}.`,
  /** `gives` is left out where the good has the resource's own name. */
  res: (p: { title: string; word: ResWord; trade: string; level: number; gives?: string }): string =>
    `${bold(p.title)} ${RES_LEAD[p.word].replace('{t}', p.trade).replace('{n}', String(p.level))}${p.gives ? ` It gives ${p.gives}.` : ''}`,
  /** `uses`: recipes the reader can see that take it. */
  good: (p: { title: string; from: GoodFrom; uses: number }): string =>
    `${bold(p.title)} ${goodFrom(p.from)}${p.uses > 0 ? ` It is used in ${count(p.uses, 'thing')} you know of.` : ''}`,
  /** `what`: SLOT_IS. */
  gear: (p: { title: string; what: string; station: string; trade: string; level: number }): string =>
    `${bold(p.title)} is ${p.what}, made at ${p.station} from ${p.trade} level ${p.level}.`,
  /** `at`: TRADE_AT, or a linked station with its article. */
  trade: (p: { title: string; at: string; level: number }): string => `${bold(p.title)} is ${p.at}. You stand at level ${p.level}.`,
  land: (p: { title: string; from: number; to: number }): string => `${bold(p.title)} is a land that suits levels ${p.from} to ${p.to}.`,
  place: (p: { title: string; land?: string }): string => `${bold(p.title)} is a place${p.land ? ` in ${p.land}` : ''} that you have found.`,
  /** `where`: STATION_WHERE. */
  station: (p: { title: string; trade: string; where: string }): string => `${bold(p.title)} is where ${p.trade} is done. It stands ${p.where}.`,
} as const;

/** What a piece of gear is, by its slot (items.ts `Slot`). */
export const SLOT_IS = {
  weapon: 'a weapon',
  offhand: 'a piece for the off hand',
  head: 'armour for the head',
  chest: 'armour for the chest',
  legs: 'armour for the legs',
  hands: 'armour for the hands',
  feet: 'armour for the feet',
  ring: 'a ring',
  amulet: 'an amulet',
} as const;

/** Where a trade is done, after "Mining is". */
export const TRADE_AT: Readonly<Record<SkillId, string>> = {
  combat: 'learned by fighting',
  logging: 'done wherever trees stand',
  mining: 'done at the veins in the wilds',
  fishing: 'done from any shore with fish in the water',
  herbalism: 'done wherever wild herbs grow',
  cultivation: 'done on the Tilled Field by the town',
  trapping: 'done at warrens in the wilds',
  smithing: 'worked at the Forge',
  cooking: 'worked at the Hearth',
  woodcraft: 'worked at the Workbench',
  alchemy: 'worked at the Alembic',
  enchanting: 'worked at the Runestone Circle',
  talismanry: 'worked at the Trophy Lodge',
  leatherwork: 'worked at the Tannery',
  stonewright: 'begun at the crags and finished at the Mason’s Yard',
  kilncraft: 'begun at the clay banks and finished at the Kiln',
};

/** Where a station stands, after "It stands". */
export const STATION_WHERE = {
  forge: 'in town',
  hearth: 'in town',
  workbench: 'in town',
  alembic: 'in town',
  lodge: 'outside the west gate',
  tannery: 'outside the north wall',
  yard: 'outside town, to the east',
  kiln: 'in the Mason’s Yard, east of town',
} as const;

/** The same on the home server, whose town has streets (data/towns/brindlehollow.ts). */
export const STATION_WHERE_REALM: Readonly<Record<keyof typeof STATION_WHERE, string>> = {
  forge: 'in Bell Yard, east of the well',
  hearth: 'south-west of the well',
  workbench: 'on Sawyers’ Way, south-east of the well',
  alembic: 'in the north-east of town',
  lodge: 'on Highside, in the north-west of town',
  tannery: 'on Sawyers’ Way, past the Workbench',
  yard: 'on Axle Street, on the east side of town',
  kiln: 'on Axle Street, on the east side of town',
};

// ------------------------------------------------------------------ stubs: short, and what to do next (§3.2)

/** The next step for a good the reader has not had. `ready`: the level is there. */
export type NextStep =
  | { how: 'make'; station: string; trade: string; level: number; have: number }
  | { how: 'gather'; from: string; trade: string; level: number; have: number }
  | { how: 'buy'; from: string }
  | { how: 'none' };

const reach = (trade: string, level: number, have: number): string => `It asks ${trade} level ${level}; you stand at ${have}.`;

/** The line at the head of a page that is not the reader's own yet. */
export const STUB = {
  good: (s: NextStep): string => {
    switch (s.how) {
      case 'make': return s.have < s.level ? `You have not had one yet. ${reach(s.trade, s.level, s.have)}` : `You have not had one yet. Make one at ${s.station} to start your own notes.`;
      case 'gather': return s.have < s.level ? `You have not had one yet. ${reach(s.trade, s.level, s.have)}` : `You have not had one yet. Work ${s.from} to start your own notes.`;
      case 'buy': return `You have not had one yet. ${s.from} sells it.`;
      case 'none': return 'You have not had one yet. See below for what it is used in.';
    }
  },
  /** `do`: RES_DO. */
  res: (p: { do: string; trade: string; level: number; have: number }): string =>
    p.have < p.level ? `You have not worked this yet. ${reach(p.trade, p.level, p.have)}` : `You have not worked this yet. ${p.do}`,
  gear: (p: { station: string; trade: string; level: number; have: number }): string =>
    p.have < p.level ? `You have not had one yet. ${reach(p.trade, p.level, p.have)}` : `You have not had one yet. Make the first in the table at ${p.station}.`,
  /** `do`: TRADE_BEGIN. */
  trade: (p: { do: string }): string => `You have not begun this trade. ${p.do}`,
  /** Behind the door `named`. */
  named: 'Only a recipe has named this so far. Its page fills in once you hold one.',
} as const;

/** What starts the notes on a resource. */
export const RES_DO: Readonly<Record<ResWord, string>> = {
  tree: 'Fell one to start your own notes.',
  vein: 'Break one to start your own notes.',
  water: 'Land one catch to start your own notes.',
  herb: 'Pick one to start your own notes.',
  crop: 'Sow a seed and bring in the harvest to start your own notes.',
  warren: 'Set a snare there, and come back to empty it.',
  crag: 'Cut one to start your own notes.',
  clay: 'Dig once to start your own notes.',
};

/** The first thing to do in a trade. */
export const TRADE_BEGIN: Readonly<Record<SkillId, string>> = {
  combat: 'Strike any beast outside the walls.',
  logging: 'Click a tree outside town.',
  mining: 'Click a vein of ore in the wilds.',
  fishing: 'Click a fishing spot by the water.',
  herbalism: 'Click a wild herb.',
  cultivation: 'Buy a seed at General Goods and sow it on the Tilled Field.',
  trapping: 'Click a warren in the wilds and set a snare.',
  smithing: 'Bring ore to the Forge and smelt a bar.',
  cooking: 'Bring raw fish to the Hearth.',
  woodcraft: 'Bring logs to the Workbench and saw a plank.',
  alchemy: 'Bring herbs to the Alembic.',
  enchanting: 'Bring a piece of gear you can spare to the Runestone Circle.',
  talismanry: 'Bring a beast’s trophy to the Trophy Lodge.',
  leatherwork: 'Bring hides to the Tannery and cure them.',
  stonewright: 'Cut stone at a crag, then dress it at the Mason’s Yard.',
  kilncraft: 'Dig clay from a bank by the water, then fire it at the Kiln.',
};

/** The one plain sentence where a reader expects something and nothing is noted. */
export const EMPTY = {
  /** What it has left you. */
  left: 'Nothing yet but the coin. Whatever else it leaves you is written here.',
  /** The same for a kill older than the count: what it gave is not known. */
  leftBefore: 'What it left you before you began to count was not written down.',
  /** Trade: no order either way. */
  trade: 'Nobody is buying or selling it just now. Place an order and it waits for you.',
  /** What it is for: no recipe in sight takes it. */
  uses: 'No recipe you can see takes it. It can still be sold.',
  /** Works of your hands. */
  works: 'Nothing made yet. The first row above you can reach is a good start.',
  /** The tip on an en dash. */
  cell: 'not noted yet',
} as const;

/** What a dash means, by what its column tells; anywhere else it is `EMPTY.cell`. */
export const NONE = {
  price: 'no price just now',
  ask: 'nobody is selling',
  bid: 'nobody is buying',
  above: 'above your level',
  came: 'none came to you this way',
  often: 'too few yet to say',
  inAll: 'came before you counted',
  made: 'no recipe you can see makes it',
  from: 'you have not found where it comes from',
  yet: 'none yet',
  parts: 'a part is missing',
  unwatched: 'fired with nobody by',
  land: 'not one land alone',
  cost: 'something it takes has no price',
  xpEach: 'not counted yet',
  worth: 'too few yet to say',
  profit: 'no price to sell it at',
  gain: 'above your level, or no price to sell it at',
} as const;

// ------------------------------------------------------------------ infobox labels

export const FACTS = {
  land: 'Land',
  anyRift: 'Any rift',
  habit: 'Habit',
  felled: 'Felled',
  xpEach: 'XP a kill',
  worth: 'Worth a kill',
  elites: 'Elites felled',
  levels: 'Levels',
  haunts: 'Haunts',
  health: 'Health',
  blow: 'Blow',
  best: 'Best count',
  trade: 'Trade',
  level: 'Level',
  gives: 'Gives',
  xp: 'XP',
  taken: 'Taken',
  perk: 'Learned',
  nextPerk: 'Next to learn',
  tier: 'Tier',
  heals: 'Heals',
  effect: 'Effect',
  lasts: 'Lasts',
  counter: 'General Goods pays',
  price: 'Price now',
  held: 'Held',
  had: 'Had in all',
  slot: 'Slot',
  hand: 'Hand',
  reach: 'Reach',
  speed: 'Speed',
  madeAt: 'Made at',
  yourLevel: 'Your level',
  toNext: 'XP to the next',
  bestMake: 'Best you can make',
  bestWork: 'Best you can work',
  pages: 'Pages open',
  where: 'Where',
} as const;

/** Beside Health and Blow: they are those of a plain one at its lowest level. */
export const AT_LEVEL = (level: number): string => `at level ${level}`;
/** "Had in all" at the counter's cap. */
export const OR_MORE = (n: number): string => `${n} or more`;
export const ACTS = { mark: 'Mark on map', goto: 'Go to it', way: 'Show me the way' } as const;

// ------------------------------------------------------------------ headings: sections and tables

/** Sections worked out from the tables. Pell's five keep their own (wikidefs.ts HEADINGS). */
export const TITLES = {
  left: 'What it has left you',
  elites: 'From its elites',
  arms: 'Arms and armour',
  where: 'Where it is',
  gives: 'What it gives',
  hands: 'What your hands know',
  from: 'Where from',
  made: 'How it is made',
  uses: 'What it is for',
  trade: 'Trade',
  byMetal: 'By metal',
  byWood: 'By wood',
  byLeather: 'By leather',
  named: 'Named patterns',
  quality: 'How quality works',
  opens: 'What each level opens',
  every: 'What every level gives',
  feeds: 'What it feeds',
  works: 'Works of your hands',
  creatures: 'Creatures',
  grows: 'What grows and lies there',
  places: 'Places found',
} as const;

export const COLS = {
  cost: 'Cost',
  profit: 'Profit',
  gain: 'Profit a minute',
  thing: 'Thing',
  came: 'Came',
  often: 'How often',
  inAll: 'In all',
  price: 'Price',
  base: 'Base',
  pieces: 'Pieces',
  land: 'Land',
  levels: 'Levels',
  haunts: 'Haunts',
  harvests: 'Harvests',
  does: 'What it does',
  from: 'From',
  how: 'How',
  level: 'Level',
  cameToYou: 'Came to you',
  makes: 'Makes',
  where: 'Where',
  takes: 'Takes',
  gives: 'Gives',
  xp: 'XP',
  piece: 'Piece',
  itemLevel: 'Item level',
  damage: 'Damage',
  perSecond: 'Damage a second',
  armour: 'Armour',
  health: 'Health',
  opens: 'Opens',
  kind: 'Kind',
  creature: 'Creature',
  habit: 'Habit',
  felled: 'Felled',
  xpEach: 'XP a kill',
  worth: 'Worth a kill',
  name: 'Name',
  food: 'Food',
  heals: 'Heals',
  toMake: 'Level to make',
  draught: 'Draught',
  effect: 'Does',
  lasts: 'Lasts',
  good: 'Good',
  comesFrom: 'Comes from',
  usedFor: 'Used for',
  had: 'Had',
  slot: 'Slot',
  madeAt: 'Made at',
  taken: 'Taken',
  yours: 'Your level',
  station: 'Station',
  seconds: 'Seconds',
  enough: 'Enough for',
  away: 'XP away',
  about: 'What it is about',
} as const;

/** The How of a good's Where from. */
export const HOW = {
  felled: 'Felled',
  mined: 'Mined',
  fished: 'Fished',
  picked: 'Picked',
  grown: 'Grown',
  snared: 'Snared',
  cut: 'Cut',
  dug: 'Dug',
  made: 'Made',
  left: 'Left by it',
  sold: (gold: string): string => `Sold at ${gold}`,
  asked: (gold: string): string => `Asked from ${gold}`,
} as const;

/** The Trade section's four facts. */
export const MARKET = { price: 'Price now', ask: 'Lowest ask', bid: 'Highest bid', hour: 'Sold in the last hour' } as const;

/** The line over what a beast has left. */
export const FELLED_LINE = (n: number, gold?: string): string => `${n} felled${gold ? `, about ${gold} in coin each` : ''}.`;
/** Came, for a find older than the count. */
export const BEFORE_COUNT = 'before you counted';

export const NOTES = {
  /** Beside a number that comes of an old price, and its line under the table. */
  oldMark: 'old',
  shortMark: 'short',
  old: 'Old: the last sale of something in it was more than a day ago.',
  short: 'Short: a part is not for sale now, or not enough of it.',
  /** Under a table with dashes in it, for each column that has some. */
  dash: (column: string, none: string): string => `A dash under ${column}: ${none}.`,
  /** Under a beast's finds. */
  own: 'These are your own counts, and nobody else’s.',
  /** Under a gear table. */
  common: 'Figures are for a Common piece made at your level.',
  /** On the rule across it. */
  you: (level: number): string => `You are here: level ${level}`,
} as const;

/** The small sentences between the tables, which the builders of the pages share (game/wikikit.ts). */
export const SAY = {
  /** The infobox's last row; its value is `leftLine`. */
  nextPage: 'Next page of notes',
  /** Where from, when only the Trading Post is left to say. */
  noSource: 'You have not found where it comes from yet.',
  /** Where it is, before the page that tells it: with `leftLine`. */
  notNoted: (left: string): string => `Not noted yet: ${left}.`,
  noAsk: 'Nobody is selling one now',
  /** The infobox's price when none was sold: what is bid, or nothing to go by. */
  bidAt: (gold: string): string => `bid ${gold}`,
  noPrice: 'none just now',
  /** A good in the bags that never came by the reader's own hands. */
  bought: 'You hold some, but none came by your own hands. Your notes start when one does.',
  notHad: 'You have not had one yet.',
  /** The lead of a good with neither a source nor a use in sight. */
  listed: (title: string, group: string): string => `**${title}** is a good the Trading Post lists under ${group}.`,
  collected: 'Collected',
  coop: 'Hen coop',
  hive: 'Beehive',
  field: 'Tilled Field',
  shadeBed: 'Shaded croft bed',
  post: 'Trading Post',
  counter: 'General Goods',
  inVault: (n: number): string => `${fmtNum(n)} in the Vault`,
  edge: (pct: number): string => `+${pct}% Damage, twice that against elites and bosses`,
  mends: 'Mends the gear you wear',
  gives: 'Gives',
  time: 'Time',
  xpTo: (n: number, trade: string, level: number): string => `${fmtNum(n)} more to ${trade} ${level}`,
  /** The table of what a node can be worked for, and its column. */
  aims: 'What you can work it for',
  perMinute: 'XP a minute',
  atBench: 'XP a minute at the bench',
  rateNote: 'XP a minute: at your level, with your speed and your XP bonuses.',
  /** The same under a bench's list, whose goods run out. */
  /** What a kill was worth; `least` when some of what fell has no price. */
  worth: (gold: string, least: boolean): string => `${least ? 'At least ' : ''}${gold} in coin and goods`,
  xpNote: 'XP a kill: what yours gave on average, your bonuses in it.',
  worthNote: 'Worth a kill: the coin and the goods yours left on average, at Trading Post prices. Gear is not counted.',
  oldPrice: (gold: string): string => `${gold}, by an old price`,
  unsold: (gold: string): string => `${gold}, but a part is not for sale now`,
  costNote: 'Cost: what it takes, bought now from the Trading Post and the counter in town, the lowest first. What nobody sells is at the last hour’s prices.',
  profitNote: 'Profit: what it sells for at the last hour’s prices, after the Trading Post’s tax, less the cost.',
  makeNote: 'XP a minute at the bench: at your level, with your XP bonuses. The time to gather what it takes is not counted.',
  wareNote: 'A batch is counted with the pine logs that bank its fire. A fire you tend by hand burns more.',
  gainNote: 'Profit a minute: at the bench, at your level.',
  /** The same where the cost has no column. */
  leftNote: 'Profit: what it sells for at the last hour’s prices, after the Trading Post’s tax, less what its parts would cost you now.',
  gear: 'Gear',
  /** Two ways to make one good, told apart by what the other does without: "Copper Bar ×6, with a crucible". */
  withA: (thing: string): string => `with ${/^[aeiou]/i.test(thing) ? 'an' : 'a'} ${thing.toLowerCase()}`,
  withSome: (thing: string): string => `with ${thing}`,
  /** Under what can be made now. */
  readyNote: 'XP a minute at the bench: at your level, with your XP bonuses. The time to gather what it takes is not counted.',
  batch: (time: string): string => `${time} a batch`,
  bankNote: 'The time of a ware is that of a banked batch, which fires with nobody by. The Kiln takes from your bags only.',
  /** The same page when nothing can. */
  readyNone: 'You lack a part for every recipe within your level just now. These come closest.',
  /** Under a trade's level table. */
  onward: (ahead: number): string => `Shown up to ${ahead} levels past your own.`,
  /** The Kind of what opens in a trade, when it is no recipe. */
  kinds: { work: 'To work', technique: 'Technique', rune: 'At the runes', more: 'Room for more' },
  plots: (n: number): string => `${n} plots on the Tilled Field`,
  snares: (n: number): string => `${n} snares set at once`,
  /** What it feeds: the goods a trade hands another. */
  feedTrade: 'Trade',
  feedWith: 'With',
  everyTime: 'every time',
  next: (what: string): string => `Next: ${what}`,
  health: (n: number, level: number): string => `${fmtNum(n)} at level ${level}`,
  stands: 'Stands',
  /** A patron's recipe the reader may not make yet. */
  secret: 'Patron secret',
  /** A quest's, while that quest is under way. */
  taught: 'Not taught yet',
  trust: (tier: string, patron: string): string => `needs ${tier} with ${patron}`,
  /** What a good is gathered from when both have one name. */
  wild: { herb: 'the wild herb of its name', crop: 'the crop of its name', clay: 'a clay bank' } as Partial<Record<ResWord, string>>,
} as const;

/** Under "How quality works"; the guide has the rest. */
export const HOW_QUALITY: readonly string[] = [
  'Item level sets the base figures, and rises with your level in the trade.',
  'Quality sets how many affixes a piece carries. A Common piece has none.',
  'The further you are past a recipe’s level, the better the pieces turn out.',
  'What each quality is worth: [[guide.quality|the guide to it]].',
];

/** "What every level gives": true at each level of the trade, with nothing new to open. */
export const EACH_LEVEL = {
  combat: (hp: number, dmg: number): string => `Every level adds ${hp} health and ${dmg} damage.`,
  gather: (): string => 'Every level past what a thing asks makes the work on it quicker, up to a point.',
  make: (): string => 'Every level past a recipe’s own makes the work quicker, up to a point.',
  gear: (levels: number): string => `Every ${levels} levels past a tier’s start add one to the item level of what you make, up to that tier’s best. Good quality comes more often as well.`,
  grow: (): string => 'Every level past what a crop asks makes one more at harvest likelier, up to a point.',
  snare: (): string => 'Every level past what a warren asks makes one more catch likelier, up to a point.',
  enchant: (level: number): string => `Every level past ${level} makes it likelier that a piece can be raised a rarity, up to a point.`,
} as const;
export type EachLevel = keyof typeof EACH_LEVEL;
/** Which of them a trade's page says, in order. */
export const EACH_LEVEL_OF: Readonly<Record<SkillId, readonly EachLevel[]>> = {
  combat: ['combat'],
  logging: ['gather'],
  mining: ['gather'],
  fishing: ['gather'],
  herbalism: ['gather'],
  cultivation: ['grow'],
  trapping: ['snare'],
  smithing: ['make', 'gear'],
  cooking: ['make'],
  woodcraft: ['make', 'gear'],
  alchemy: ['make'],
  enchanting: ['enchant'],
  talismanry: ['make', 'gear'],
  leatherwork: ['make', 'gear'],
  stonewright: ['gather', 'make'],
  kilncraft: ['gather'],
};

// ------------------------------------------------------------------ everyday words

/** Words a player types that name no page: the search offers `to` for them, first; `or` while that has no page yet. Lower case; a prefix of three letters is enough. */
export const EVERYDAY: readonly { words: readonly string[]; to: string; or?: string }[] = [
  { words: ['heal', 'healing', 'eat', 'meal', 'hungry'], to: 'list.food' },
  { words: ['potion', 'drink', 'buff', 'flask'], to: 'list.draughts' },
  { words: ['weapon', 'damage', 'attack'], to: 'list.gear.weapon' },
  { words: ['armor', 'armour', 'helmet', 'boots', 'gloves', 'defence', 'defense'], to: 'list.gear.armour' },
  { words: ['shield', 'offhand'], to: 'list.gear.offhand' },
  { words: ['jewelry', 'jewellery', 'necklace', 'ring'], to: 'list.gear.jewel' },
  { words: ['monster', 'enemy', 'mob', 'animal', 'creature'], to: 'list.beasts' },
  { words: ['boss'], to: 'list.greats' },
  { words: ['wood', 'log', 'timber', 'lumber'], to: 'list.res.logging' },
  { words: ['metal', 'ore', 'rock'], to: 'list.res.mining' },
  { words: ['plant', 'flower'], to: 'list.res.herbalism' },
  { words: ['farm', 'farming', 'seed', 'garden'], to: 'list.res.cultivation' },
  { words: ['bank', 'storage', 'vault', 'chest', 'stash', 'inventory'], to: 'guide.vault' },
  { words: ['skill', 'job', 'profession'], to: 'list.trades' },
  { words: ['map', 'zone', 'area', 'region'], to: 'list.lands' },
  { words: ['sell', 'buy', 'market', 'shop', 'money', 'gold', 'tax', 'auction'], to: 'guide.trading' },
  { words: ['rarity', 'quality', 'affix', 'epic'], to: 'guide.quality' },
  { words: ['repair', 'broken', 'durability', 'mend'], to: 'guide.mending' },
  { words: ['death', 'die', 'rest', 'offline', 'away', 'regen'], to: 'guide.rest' },
  { words: ['goal', 'task', 'contract', 'notice', 'reward'], to: 'guide.goals' },
  { words: ['quest', 'mission', 'errand', 'riddle'], to: 'list.quests', or: 'guide.goals' },
  { words: ['npc', 'person', 'townsfolk', 'vendor', 'merchant'], to: 'list.people', or: 'guide.trading' },
  { words: ['unique', 'legendary', 'set'], to: 'list.named', or: 'guide.quality' },
  { words: ['level', 'levelling', 'leveling', 'experience', 'xp', 'technique'], to: 'guide.levels' },
  { words: ['craft', 'crafting', 'recipe', 'recipes'], to: 'list.ready' },
  { words: ['help', 'wiki', 'guide', 'how'], to: 'guide.book' },
];

// ------------------------------------------------------------------ the ways in (§5; wired in ui.ts, bags.ts, keyhints.ts)

export { BOOK_CARD, HELP_DESK, HELP_TOUCH, LOOK_IT_UP } from '../wikidefs';
