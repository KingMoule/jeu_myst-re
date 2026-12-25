/**
 * The frame of the Marchbook (docs/design/wiki2.md §2.1, 2.2): where the reader is and has been, the header, the column of lists. Pure
 * html and plain state (tests/wikishell.test.ts); the window itself is `Marchbook` (ui/wiki.ts). What is not known has no entry here.
 */
import { escapeHtml } from '../../core/util';
import { SKILLS } from '../../data/skills';
import { LISTS, NAV_GROUPS, NAV_HOME, SITE } from '../../data/wiki/site';
import type { Known } from '../../game/wikiknown';
import type { Entry } from '../../game/wikitypes';
import type { GroupId } from './search';

// ------------------------------------------------------------------ where the reader is

/** A page, or the results for `find`. `id` '' without `find` is the main page. */
export interface Stop {
  id: string;
  /** The chip a list stands at. */
  chip?: string;
  /** The line of a table to bring into view. */
  row?: string;
  find?: string;
}
/** One stop from another; the line it was come to for is not a place of its own. */
export const stopKey = (s: Stop): string => (s.find === undefined ? s.id : `?${s.find}`);

/** Back and forward, 30 pages deep. A chip set on a list is kept with it, and is no page of its own. */
export class Track {
  static readonly DEEP = 30;
  private past: Stop[] = [];
  private ahead: Stop[] = [];
  at: Stop = { id: '' };
  go(to: Stop): void {
    if (stopKey(to) === stopKey(this.at)) {
      this.at = to;
      return;
    }
    this.past = [...this.past, this.at].slice(-Track.DEEP);
    this.ahead = [];
    this.at = to;
  }
  get canBack(): boolean {
    return this.past.length > 0;
  }
  get canForward(): boolean {
    return this.ahead.length > 0;
  }
  back(): boolean {
    const to = this.past.pop();
    if (!to) return false;
    this.ahead.push(this.at);
    this.at = to;
    return true;
  }
  forward(): boolean {
    const to = this.ahead.pop();
    if (!to) return false;
    this.past.push(this.at);
    this.at = to;
    return true;
  }
}

/** The pages read this session, newest first: the last group of the column. */
export const RECENT = 6;
export const readNow = (recent: readonly string[], id: string): string[] => [id, ...recent.filter((x) => x !== id)].slice(0, RECENT);

// ------------------------------------------------------------------ the column

/** The lists of a group in their order, by list id without `list.`. Trades and guides are pages, not lists. */
const NAV_LISTS: readonly (readonly [GroupId, readonly string[]])[] = [
  ['creatures', ['beasts', 'greats']],
  ['goods', ['food', 'draughts', 'materials', 'finds', 'goods']],
  ['gear', ['gear.weapon', 'gear.offhand', 'gear.armour', 'gear.jewel', 'named']],
  ['trades', []],
  ['making', ['ready', 'making.forge', 'making.hearth', 'making.workbench', 'making.alembic', 'making.lodge', 'making.tannery', 'making.yard', 'making.kiln']],
  ['land', ['lands', 'places', 'res.logging', 'res.mining', 'res.fishing', 'res.herbalism', 'res.cultivation', 'res.trapping', 'res.stone']],
  ['people', ['quests', 'people']],
  ['guides', []],
];
export interface NavGroup {
  id: GroupId | 'recent';
  title: string;
  links: { id: string; name: string }[];
}
/** Only what has a page, and only groups with something in them. */
export function navGroups(k: Known, recent: readonly string[] = []): NavGroup[] {
  const lists = new Set(k.lists.map((e) => e.id));
  const link = (e: Entry | undefined) => (e ? [{ id: e.id, name: e.title }] : []);
  const groups = NAV_LISTS.map(([id, ids]): NavGroup => ({
    id,
    title: NAV_GROUPS[id],
    links:
      id === 'trades' ? SKILLS.flatMap((s) => link(k.entries.get(`skill.${s.id}`)))
      : id === 'guides' ? k.listed.filter((e) => e.kind === 'guide').flatMap(link)
      : ids.filter((l) => lists.has(`list.${l}`)).map((l) => ({ id: `list.${l}`, name: LISTS[l].name })),
  }));
  groups.push({ id: 'recent', title: NAV_GROUPS.recent, links: recent.flatMap((id) => link(k.entries.get(id))) });
  return groups.filter((g) => g.links.length);
}

/** `at`: the page open now ('' the main page, null results). `inside`, the list its crumbs lead through, is marked more quietly: that is where it stands. */
export function navHtml(groups: readonly NavGroup[], at: string | null, inside?: string): string {
  const link = (id: string, name: string, g = '') => {
    const here = id === at && g !== 'recent';
    return `<li><button type="button" class="wk-nl${here ? ' on' : id === inside ? ' in' : ''}" data-go="${escapeHtml(id)}"${here ? ' aria-current="page"' : ''}>${escapeHtml(name)}</button></li>`;
  };
  return `<ul>${link('', NAV_HOME)}</ul>${groups.map((g) => `<h3 id="wk-g-${g.id}">${g.title}</h3><ul aria-labelledby="wk-g-${g.id}">${g.links.map((l) => link(l.id, l.name, g.id)).join('')}</ul>`).join('')}`;
}

// ------------------------------------------------------------------ the header

const button = (cls: string, data: string, sign: string, name: string, off = false): string =>
  `<button type="button" class="wk-hb ${cls}" ${data} aria-label="${name}" title="${name}"${off ? ' disabled' : ''}>${sign}</button>`;

/** The window's fixed parts: the header with its search, the column, the page. Only their contents are written again. */
export const frameHtml = (): string =>
  `<h2 class="title wk-head"><span class="wk-ways"></span><span class="wk-find" role="search"><input type="search" class="wk-in" placeholder="${SITE.search}" aria-label="${SITE.search}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="wk-hits"><kbd aria-hidden="true">/</kbd><span class="wk-hits" id="wk-hits" role="listbox" aria-label="${SITE.search}" hidden></span></span>${button('wk-open-find', 'data-find', '<i class="wk-lens"></i>', SITE.search)}${button('x', 'data-close', '✕', SITE.close)}</h2><div class="mb-body"><nav class="mb-nav" aria-label="${SITE.name}"></nav><div class="wk-shade" data-shade></div><article class="mb-page"></article></div>`;

/** Its left end: menu (a phone's), the name, back and forward. */
export const waysHtml = (canBack: boolean, canForward: boolean, drawer: boolean): string =>
  `<button type="button" class="wk-hb wk-menu" data-menu aria-label="${SITE.menu}" aria-expanded="${drawer}"><i class="wk-bars"></i></button><button type="button" class="wk-brand" data-go="" title="${NAV_HOME}"><span class="wk-book" aria-hidden="true">📖</span>${SITE.name}</button>${button('wk-back', 'data-back', '‹', SITE.back, !canBack)}${button('wk-fwd', 'data-fwd', '›', SITE.forward, !canForward)}`;

// ------------------------------------------------------------------ a list's picture

/** What stands for a list in a tile or a suggestion: a good, a piece of gear, or a plain sign. */
const LIST_PIC: Readonly<Record<string, { good?: string; gear?: string; sign?: string }>> = {
  beasts: { sign: '🐾' }, greats: { sign: '👑' }, food: { good: 'food_trout' }, draughts: { good: 'pot_heal_1' }, materials: { good: 'bar_copper' }, finds: { sign: '💎' }, goods: { sign: '🎒' },
  'gear.weapon': { gear: 'sword' }, 'gear.offhand': { gear: 'shield' }, 'gear.armour': { gear: 'helm' }, 'gear.jewel': { gear: 'ring' },
  trades: { sign: '🏆' }, ready: { sign: '🛠' }, lands: { sign: '🗺' }, places: { sign: '🧭' }, guides: { sign: '📖' }, named: { sign: '✨' }, quests: { sign: '📜' }, people: { sign: '👤' },
  'res.logging': { sign: '🪓' }, 'res.mining': { sign: '⛏' }, 'res.fishing': { sign: '🎣' }, 'res.herbalism': { sign: '🌿' }, 'res.cultivation': { sign: '🌱' }, 'res.trapping': { sign: '🕸️' }, 'res.stone': { sign: '🧱' },
  'making.forge': { sign: '🔨' }, 'making.hearth': { sign: '🍳' }, 'making.workbench': { sign: '🏹' }, 'making.alembic': { sign: '⚗' }, 'making.lodge': { sign: '🧿' }, 'making.tannery': { sign: '🧵' }, 'making.yard': { sign: '🧱' }, 'making.kiln': { sign: '🏺' },
};
export const listPic = (key: string): { good?: string; gear?: string; sign?: string } => LIST_PIC[key] ?? { sign: '📖' };
