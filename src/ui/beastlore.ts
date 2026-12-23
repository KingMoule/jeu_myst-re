// The hunter's notes in the Lore tab (docs/design/monster-lore.md §2.3, §2.4): a row a met kind, and its page in the row's tip.
// HTML strings from what game/beastlore.ts gives (`beastPage`, `beastLands`): what a rank hides is not in a page at all, so the
// view decides nothing about it. A dark box is only ever its silhouette. The words for a rank's rules are the module's too.
import { escapeHtml, fmtNum } from '../core/util';
import { BEAST_TAB } from '../data/beastlore';
import type { Slot } from '../data/items';
import { LORE_COLOR, LORE_MAX, LORE_RANK_NAMES } from '../data/lore';
import { MONSTER } from '../data/monsters';
import type { BeastBox, BeastLand, BeastPage } from '../game/beastlore';
import { lookOfMonster, monsterSprite } from '../render/sprites';
import type { LoreView } from './lore';
import { plural } from './text';
import './beastlore.css';

/** What the shape of a dark piece tells: where it is worn, no more. */
const SHAPE: Record<Slot, string> = {
  weapon: 'a weapon', offhand: 'something for the off-hand', head: 'something for the head', chest: 'something for the chest', legs: 'something for the legs',
  hands: 'something for the hands', feet: 'something for the feet', ring: 'a ring', amulet: 'an amulet',
};
const shapeOf = (b: BeastBox): string => (b.slot ? SHAPE[b.slot] : 'something');

/** The page's own ground (beastlore.css, `#tip:has(.beast-page)`). */
const PAGE_GROUND = [18, 14, 11];
const linear = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (c: readonly number[]): number => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);

/** A thing's colour as the page writes with it: a dark one lifted until it reads at 4.5:1. Anything but `#rrggbb` is left alone. */
export function readable(color: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const least = 4.5 * (luminance(PAGE_GROUND) + 0.05) - 0.05;
  let rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  if (luminance(rgb) >= least) return color;
  while (luminance(rgb) < least) rgb = rgb.map((v) => Math.min(255, Math.ceil(v + (255 - v) * 0.05)));
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const pips = (rank: number): string =>
  `<span class="bl-pips" aria-hidden="true">${'◆'.repeat(rank)}<i>${'◆'.repeat(Math.max(0, LORE_MAX - rank))}</i></span>`;

const pictures = new Map<string, string>();
/** The kind as it stands in the world, once drawn kept ('' without a canvas: the tests). */
function picture(kind: string): string {
  let src = pictures.get(kind);
  if (src === undefined) {
    const def = MONSTER[kind];
    src = def && typeof document !== 'undefined' ? monsterSprite(lookOfMonster(def.id, def.shape), def.color, def.accent, 0, false).toDataURL() : '';
    pictures.set(kind, src);
  }
  return `<span class="bl-pic" aria-hidden="true">${src ? `<img src="${src}" alt="" draggable="false">` : ''}</span>`;
}

/** A box's picture: a silhouette while dark, grey when only told, a gold edge for a unique. */
function boxIcon(b: BeastBox, label = ''): string {
  const cls = `bl-box${b.dark ? ' dark' : ''}${b.told ? ' told' : ''}${b.what === 'unique' ? ' uq' : ''}`;
  const icon = escapeHtml(b.icon);
  return `<span class="${cls}" ${label ? `role="img" aria-label="${escapeHtml(label)}"` : 'aria-hidden="true"'}>${b.dark ? `<span class="lore-unk">${icon}</span>` : icon}</span>`;
}

const boxLabel = (b: BeastBox): string =>
  !b.dark ? (b.name ?? '') : b.what === 'good' ? 'Something not seen yet' : b.what === 'gear' ? `Not seen yet: ${shapeOf(b)}` : `One thing of its own, not seen yet: ${shapeOf(b)}`;

/** One thing in a line: its picture, what is known of it, and how often it falls. */
function boxLine(b: BeastBox): string {
  const often = b.often ? `<span class="bl-often">${escapeHtml(b.often)}</span>` : '';
  let what: string;
  if (!b.dark) {
    const color = b.color && !b.told ? ` style="color:${escapeHtml(readable(b.color))}"` : '';
    what = `<b${b.told ? ' class="dim"' : color}>${escapeHtml(b.name ?? '')}</b>${b.qty ? ` <span class="dim">×${escapeHtml(b.qty)}</span>` : ''}`;
  } else if (b.what === 'unique') what = `One thing of its own: ${shapeOf(b)}.`;
  else what = b.hint ? '' : '<span class="dim">Something not seen yet</span>';
  const more = [
    b.dark && b.hint ? `<div class="bl-hand">${escapeHtml(b.hint)}</div>` : '',
    b.from ? `<div class="dim fs-xs">${escapeHtml(b.from)}</div>` : '',
    b.note ? `<div class="dim fs-xs">${escapeHtml(b.note)}</div>` : '',
  ].join('');
  return `<div class="bl-line">${boxIcon(b)}<div class="bl-what">${what}${more}</div>${often}</div>`;
}

/** The dark ones nothing is known of share a line: their shapes side by side, and what can be said of them. */
function darkLine(list: readonly BeastBox[], what: 'good' | 'gear', anyKnown: boolean): string {
  if (!list.length) return '';
  const words =
    what === 'gear'
      ? `Not seen yet: ${list.map(shapeOf).join(', and ')}.`
      : `${list.length === 1 ? (anyKnown ? 'One more thing' : 'Something') : `${list.length}${anyKnown ? ' more' : ''} things`} you have not seen fall.`;
  return `<div class="bl-line"><span class="bl-boxes">${list.map((b) => boxIcon(b)).join('')}</span><div class="bl-what dim">${words}</div></div>`;
}

/** A part of the page, with its heading only when it has something under it. */
function part(title: string, boxes: readonly BeastBox[], what: 'good' | 'gear'): string {
  if (!boxes.length) return '';
  const bare = (b: BeastBox): boolean => b.dark && !b.often && !b.hint && !b.note;
  const lines = boxes.filter((b) => !bare(b));
  return `<div class="bl-part"><div class="bl-head">${title}</div>${lines.map(boxLine).join('')}${darkLine(boxes.filter(bare), what, lines.length > 0)}</div>`;
}

/** A kind's page: the tip of its row. */
export function beastTipHtml(page: BeastPage): string {
  const of = (what: BeastBox['what']): BeastBox[] => page.boxes.filter((b) => b.what === what);
  const uniques = of('unique');
  const near = page.at ? `${page.where ? ' · nearest' : 'Nearest'} in ${escapeHtml(page.at.district)}` : '';
  // (at Seasoned the next rank teaches nothing but a unique of its own: without one, say what is true and promise nothing)
  const seasoned = page.rank === 3 && !page.boxes.some((b) => b.what === 'unique' && b.dark);
  let foot = page.nextTells ? `Know it better to learn ${escapeHtml(page.nextTells)}.` : '';
  if (seasoned) foot = page.dark ? BEAST_TAB.seasonedDark : BEAST_TAB.seasonedAll;
  if (page.next === null) foot = 'Nothing about it is news to you.';
  return `<div class="beast-page">
    <div class="bl-top">${picture(page.kind)}<div><div class="nm" style="color:${LORE_COLOR}">${escapeHtml(page.name)}</div><div class="dim">${escapeHtml(page.levels)}</div><div class="fs-xs" style="color:${LORE_COLOR}">${LORE_RANK_NAMES[page.rank]} ${pips(page.rank)}</div></div></div>
    ${page.habits ? `<div class="bl-hand">${escapeHtml(page.habits)}</div>` : ''}
    ${page.trick ? `<div class="bl-trick">${escapeHtml(page.trick)}.</div>` : ''}
    ${page.where || near ? `<div>📍 ${escapeHtml(page.where ?? '')}${near}</div>` : ''}
    ${page.coin ? `<div>💰 Carries ${escapeHtml(page.coin)}</div>` : ''}
    ${part('What it leaves', of('good'), 'good')}
    ${part('The gear it favours', of('gear'), 'gear')}
    ${uniques.length ? `<div class="bl-part">${uniques.map(boxLine).join('')}</div>` : ''}
    ${foot ? `<div class="bl-foot dim fs-xs">${foot}</div>` : ''}
  </div>`;
}

/** A met kind in the list. "Mark on map" stands beside the row (a tip takes no click). */
function rowHtml(page: BeastPage, tip: (fn: () => string) => string): string {
  const kind = escapeHtml(page.kind);
  const count = page.next === null ? '' : `<span class="dim fs-xs bl-count">${fmtNum(page.marks)}/${fmtNum(page.next)}</span>`;
  const mark = page.at
    ? `<button type="button" class="small bl-mark" data-beast-mark="${kind}" title="Mark on map: ${escapeHtml(page.at.district)}" aria-label="Mark on map: ${escapeHtml(page.name)}, ${escapeHtml(page.at.district)}">📍</button>`
    : '';
  return `<div class="bl-row"><button type="button" class="skill lore beast" data-beast="${kind}" data-tip="${tip(() => beastTipHtml(page))}">${picture(page.kind)}<span class="bl-body"><span class="row"><span class="bl-name">${escapeHtml(page.name)}</span><span class="spacer"></span><span class="fs-xs" style="color:${LORE_COLOR}">${LORE_RANK_NAMES[page.rank]}</span>${pips(page.rank)}</span><span class="bar"><i style="width:${Math.round(page.pct * 1000) / 10}%"></i></span><span class="row"><span class="bl-boxes">${page.boxes.map((b) => boxIcon(b, boxLabel(b))).join('')}</span><span class="spacer"></span>${count}</span></span></button>${mark}</div>`;
}

const unmetLine = (land: BeastLand): string =>
  land.unmet > 0 ? `<div class="dim fs-xs bl-unmet">${plural(land.unmet, `${land.met.length ? 'more ' : ''}kind`)} you have not met</div>` : '';

/** The Beasts half of the Lore tab: its filters (the Lore tab's own), then the lands with their met kinds. */
export function beastTabHtml(lands: readonly BeastLand[], page: (kind: string) => BeastPage | null, tip: (fn: () => string) => string, view: LoreView = 'all'): string {
  const filter = (id: LoreView, name: string): string =>
    `<button data-lore-view="${id}" aria-pressed="${view === id}" class="${view === id ? 'on' : ''}">${name}</button>`;
  const filters = `<div role="group" aria-label="Show beasts" class="lore-views">${filter('all', BEAST_TAB.all)}${filter('started', BEAST_TAB.started)}${filter('missing', BEAST_TAB.missing)}</div>`;
  let met = 0;
  let shown = 0;
  const sections = lands
    .map((land) => {
      const pages = land.met.map(page).filter((p): p is BeastPage => !!p);
      met += pages.length;
      const list = pages.filter((p) => (view === 'missing' ? p.dark > 0 : view === 'started' ? p.next !== null : true));
      shown += list.length;
      const unmet = view === 'all' ? unmetLine(land) : '';
      return list.length || unmet ? `<div class="bl-land"><b>${escapeHtml(land.name)}</b></div>${list.map((p) => rowHtml(p, tip)).join('')}${unmet}` : '';
    })
    .join('');
  const empty = shown ? '' : view === 'started' ? BEAST_TAB.emptyStarted : !met ? BEAST_TAB.emptyNotes : view === 'missing' ? BEAST_TAB.emptyMissing : '';
  return `${filters}${view === 'all' ? `<div class="dim fs-xs bl-intro">${BEAST_TAB.intro}</div>` : ''}${empty ? `<p role="status">${empty}</p>` : ''}${sections}`;
}

/**
 * The pages without a mouse: a row reached with the keyboard shows its page beside it, and leaving the row puts it away. Once, on the
 * panel itself (its rows are redrawn). A click or a tap focuses a row too, but not visibly: hover and touch.ts show the tip there.
 */
export function wireBeastKeys(panel: HTMLElement, showTip: (id: string, x: number, y: number) => void, hideTip: () => void): void {
  const rowOf = (e: Event): HTMLElement | null => (e.target as HTMLElement).closest<HTMLElement>('[data-beast]');
  panel.addEventListener('focusin', (e) => {
    const row = rowOf(e);
    if (!row?.matches(':focus-visible')) return;
    const at = row.getBoundingClientRect();
    showTip(row.dataset.tip!, at.left, at.top + at.height / 2);
    row.setAttribute('aria-describedby', 'tip');
  });
  panel.addEventListener('focusout', (e) => {
    const row = rowOf(e);
    if (!row?.hasAttribute('aria-describedby')) return;
    row.removeAttribute('aria-describedby');
    hideTip();
  });
}

/** On a good's own tip: the beasts on whose page it is named. '' for none. */
export const sourcesLine = (names: readonly string[]): string => (names.length ? `<div class="dim">From: ${names.map(escapeHtml).join(', ')}</div>` : '');

/** On an empty gear slot's tip: the beasts known to favour a piece for it. '' for none. */
export const favourLine = (names: readonly string[]): string => (names.length ? `<div class="dim">Known to favour it: ${names.map(escapeHtml).join(', ')}</div>` : '');
