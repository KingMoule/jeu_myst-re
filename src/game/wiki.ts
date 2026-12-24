import type { ArticleKind, Step } from '../data/wikidefs';
import type { Game } from './game';
import type { Haul } from './spoils';

/**
 * The Marchbook (docs/design/wiki.md): which articles are open for the acting player, and what each holds beside its words.
 * Everything is worked out from the game's tables and the player's own record; nothing not yet found is named or counted.
 * DOM-free; reads only.
 */

/** A line of a worked-out part: `link` an article id (open ones only), `mark` a kind of beast, for "Mark on map". */
export interface Line {
  text: string;
  link?: string;
  mark?: string;
}

/** A part worked out from data, after the named section. `title` '' has no heading. */
export interface Note {
  after: 'look' | 'life';
  title: string;
  lines: Line[];
}

export interface ArticleHead {
  /** `<kind>.<key>`. */
  id: string;
  kind: ArticleKind;
  key: string;
  name: string;
  /** Its fold in the contents. */
  group: string;
  /** How far the player is, in the unit of `steps`. */
  have: number;
  steps: readonly Step[];
}

export interface ArticleView extends ArticleHead {
  under: string;
  color?: string;
  unit: string;
  rank?: number;
  /** An item's hint. */
  motto?: string;
  /** An item's description, a place's text. */
  opening?: string;
  /** What it has left (or given) the player; of a beast, those that were not elites. */
  spoils?: Haul;
  /** A beast's elites and camp captains, a table of their own. */
  elites?: Haul;
  notes: Note[];
  /** Up to six other open articles. */
  see: string[];
}

export function openArticles(g: Game): ArticleHead[] {
  return [];
}

/** null: not open for this player. */
export function article(g: Game, id: string): ArticleView | null {
  return null;
}

/** The article of a thing in the world; null too when it is not open. */
export function articleOf(g: Game, what: { mob?: string; boss?: string; node?: string; mat?: string; place?: string; skill?: string }): string | null {
  return null;
}
