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
const STAT_LABEL: Record<string, string> = Object.fromEntries(AFFIXES.map((a) => [a.stat, a.name]));

export function affixText(stat: string, v: number) {
  return (STAT_LABEL[stat] ?? stat).replace('{v}', String(Math.round(v * 10) / 10)); // (a unique's is a product: 13.200000000000001)
}

