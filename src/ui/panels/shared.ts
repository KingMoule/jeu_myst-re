// What every panel of ui/panels/ shares. The look itself (rows, cells, chips, headers) is the kit: ../kit/kit.ts.
import { AFFIXES, type Item } from '../../data/items';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
/** The extra class of a unique or set piece's cell. */
export const cellX = (it: Item) => (it.uniqueId ? ' uq' : it.setId ? ' st' : '');
/** The parts of a window that the player unfolded (`<details data-fold="name">`): a redraw leaves them open. */
export const folds = new Set<string>();
export const foldAttr = (id: string): string => ` data-fold="${id}"${folds.has(id) ? ' open' : ''}`;
export function bindFolds(el: HTMLElement): void {
  el.querySelectorAll<HTMLDetailsElement>('details[data-fold]').forEach((d) => (d.ontoggle = () => void folds[d.open ? 'add' : 'delete'](d.dataset.fold!)));
}
/** How much shorter a list of `view` px is to end, so that no heading (its top, its height) is cut by its foot or stands there alone. */
export function footGap(view: number, heads: readonly (readonly [top: number, height: number])[], row = 34): number {
  const cut = heads.find(([top, h]) => top > view * 0.6 && top < view && top + h + row > view);
  return cut ? Math.ceil(view - cut[0]) : 0;
}
/** Ends a scrolling list above a heading its foot would cut (`heads`: a selector). The list is the headings' offset parent. */
export function endAbove(list: HTMLElement, heads: string): void {
  list.style.marginBottom = '';
  const gap = footGap(list.clientHeight, [...list.querySelectorAll<HTMLElement>(heads)].map((h) => [h.offsetTop, h.offsetHeight]));
  if (gap) list.style.marginBottom = `${gap}px`;
}
const STAT_LABEL: Record<string, string> = Object.fromEntries(AFFIXES.map((a) => [a.stat, a.name]));

export function affixText(stat: string, v: number) {
  return (STAT_LABEL[stat] ?? stat).replace('{v}', String(Math.round(v * 10) / 10)); // (a unique's is a product: 13.200000000000001)
}

