import { BEAST_AT, oddsWords } from './beastlore';
import { FIELD_LORE_AT, isCurio, LORE_AT } from './lore';
import { ROOTGRUBBER } from './places';
import { PEATMAW } from './keepingpool';
import { RIFT_BOSSES } from './monsters';
import { TRAP_TIERS } from './trapping';
import { WORLD_BOSSES } from './worldbosses';

/** The Marchbook's shapes and numbers (docs/design/wiki.md §1, §2.2, §6, §7.1). Pure data: the words are in data/wiki/. */

/** The five written sections, the same names for every kind. */
export type SectionId = 'look' | 'signs' | 'life' | 'tale' | 'truth';
export type ArticleWords = Partial<Record<SectionId, string>>;
/** By article id. A link in the words is `[[beast.wolf|wolves]]`. */
export type Words = Record<string, ArticleWords>;

export type ArticleKind = 'beast' | 'boss' | 'res' | 'skill' | 'item' | 'land' | 'place';

/** At `at` (of the article's own unit) `what` opens: a written section, or what a rank gives. */
export interface Step {
  at: number;
  what: SectionId | 'ground' | 'perk' | 'badge';
}

const step = (at: number, what: Step['what']): Step => ({ at, what });

/** A beast's row by its scale of marks (beastlore.ts BEAST_AT: rank 1 the look, 2 its ground, 3 the badge, 4 the last word). */
const beast = (ranks: readonly number[], signs: number, life: number, tale: number): readonly Step[] => [
  step(ranks[1], 'look'),
  step(signs, 'signs'),
  step(ranks[2], 'ground'),
  step(life, 'life'),
  step(ranks[3], 'badge'),
  step(tale, 'tale'),
  step(ranks[4], 'truth'),
];

/** A resource with perks: its four ranks' harvests (lore.ts), with the written sections on and between them. */
const gathered = (ranks: readonly number[], signs: number, life: number, tale: number): readonly Step[] => [
  step(1, 'look'),
  step(signs, 'signs'),
  step(ranks[1], 'perk'),
  step(life, 'life'),
  step(ranks[2], 'perk'),
  step(tale, 'tale'),
  step(ranks[3], 'perk'),
  step(ranks[4], 'truth'),
  step(ranks[4], 'perk'),
];

const written = (look: number, signs: number, life: number, tale: number, truth: number): readonly Step[] => [
  step(look, 'look'),
  step(signs, 'signs'),
  step(life, 'life'),
  step(tale, 'tale'),
  step(truth, 'truth'),
];

/** Unit by row: marks (beasts), kills (boss), harvests or catches (resources), level (skill), open articles (land), got (item). */
export const STEPS: Record<string, readonly Step[]> = {
  common: beast(BEAST_AT.common, 5, 35, 120),
  quick: beast(BEAST_AT.quick, 5, 35, 80),
  camp: beast(BEAST_AT.camp, 3, 18, 60),
  named: beast(BEAST_AT.named, 2, 5, 13),
  boss: written(1, 2, 3, 6, 12),
  /** One who is beaten once in a life (Old Rootgrubber): the whole page at once. */
  once: written(1, 1, 1, 1, 1),
  node: gathered(LORE_AT, 10, 80, 300),
  crop: gathered(FIELD_LORE_AT.cultivation, 3, 18, 60),
  warren: gathered(FIELD_LORE_AT.trapping, 10, 60, 200),
  /** Crags and clays: no perks. */
  plain: written(1, 10, 40, 120, 400),
  skill: written(1, 5, 15, 30, 60),
  land: written(1, 3, 6, 9, 13),
  item: [step(1, 'look'), step(50, 'tale')],
  rare: [step(1, 'look'), step(5, 'tale')],
  place: [step(1, 'look')],
};

/** The headings of the written sections (`look` has none; what is worked out from data is headed by game/wiki.ts). */
export const HEADINGS: Record<ArticleKind, Partial<Record<SectionId, string>>> = {
  beast: { signs: 'Signs of it', life: 'How it lives', tale: 'What is said of it', truth: 'The last word' },
  boss: { signs: 'How it comes', life: 'What it was', tale: 'What is said of it', truth: 'The last word' },
  res: { signs: 'Where to look', life: 'How it grows', tale: 'What people make of it', truth: 'The last word' },
  skill: { signs: 'How it is begun', life: 'The craft', tale: 'Those who do it', truth: 'The last word' },
  item: { tale: 'A word on it' },
  land: { signs: 'The way in', life: 'How it came to be', tale: 'What is said of it', truth: 'The last word' },
  place: {},
};

export const SECTIONS: readonly SectionId[] = ['look', 'signs', 'life', 'tale', 'truth'];
/** The heading of a written section of an article ('' for the look). */
export const headingOf = (a: { kind: ArticleKind; key: string }, what: SectionId): string =>
  a.kind === 'res' && what === 'life' && /^(rock|crag|clay)_/.test(a.key) ? 'How it lies' : (HEADINGS[a.kind][what] ?? '');
/** One thing opened: an article, and which of its sections. */
export interface Opened {
  id: string;
  what: SectionId;
}

// ---- the ways in (docs/design/wiki2.md §5). Here and not in wiki/site.ts: the page has them before the book is loaded (§6).

export const LOOK_IT_UP = 'Look it up';

/** The teaching card `key:book`. `touch` keeps "Menu, then ", which keyhints.ts drops where the buttons stand open. */
export const BOOK_CARD = {
  name: 'The Marchbook',
  card: 'Press L over anything to look it up: where it comes from and what it is for.',
  touch: 'Hold a finger on a thing to look it up, or tap Menu, then Marchbook to search.',
} as const;

/** The Help window's lines, as [key, words]. */
export const HELP_DESK: readonly (readonly [string, string])[] = [
  ['L', 'look up what is under the mouse, or open the Marchbook'],
  ['Right click', 'an item, a beast or a tree: look it up'],
];
export const HELP_TOUCH: readonly (readonly [string, string])[] = [['Long-press', 'an item for its menu, or a beast, a tree or a vein to look it up']];

/** The twelve great ones: `key` the article's (`boss.<key>`), `record` its key in the record (game/spoils.ts), `land` its zone. */
export const BOSSES: readonly { key: string; record: string; name: string; land?: number; once?: boolean }[] = [
  ...WORLD_BOSSES.map((b) => ({ key: b.id, record: b.id, name: b.name, land: b.zone })),
  // (a rift opens in any land)
  ...RIFT_BOSSES.map((b) => ({ key: b.id, record: b.id, name: b.name })),
  { key: 'gw_den', record: 'gw_den', name: ROOTGRUBBER.name, land: 1, once: true },
  { key: 'mf_pool', record: 'mf_pool', name: PEATMAW.name, land: 2 },
  // (whatever beast wears the part: game/spoils.ts STAIR_WARDEN)
  { key: 'stair_warden', record: 'stair_warden', name: 'Warden of the Stair' },
];

/** From this many kills, and for a thing had this often, a row says its rate. */
export const RATE = { kills: 25, times: 3 };

/** What a row says of a thing that fell `times` of `kills`: the player's own count, and past RATE the words for it. */
export function rateLine(times: number, kills: number): string {
  if (kills < RATE.kills || times < RATE.times) return times === 1 ? 'once' : times === 2 ? 'twice' : `${times} times`;
  return `${times} of ${kills}, ${oddsWords(times / kills)}`;
}

const CRITTER_GOODS: ReadonlySet<string> = new Set(TRAP_TIERS.map((t) => t.rareGood));

/** A rare good: a curio or a rare critter's. Its "word on it" comes sooner (STEPS.rare), and fewer need counting. */
export const isRare = (id: string): boolean => isCurio(id) || CRITTER_GOODS.has(id);
