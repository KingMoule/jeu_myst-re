// What every panel of ui/panels/ shares. The look itself (rows, cells, chips, headers) is the kit: ../kit/kit.ts.
import { AFFIXES, type Item } from '../../data/items';
import { touchWords } from '../touch';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
/** The extra class of a unique or set piece's cell. */
export const cellX = (it: Item) => (it.uniqueId ? ' uq' : it.setId ? ' st' : '');
const STAT_LABEL: Record<string, string> = Object.fromEntries(AFFIXES.map((a) => [a.stat, a.name]));

export function affixText(stat: string, v: number) {
  return (STAT_LABEL[stat] ?? stat).replace('{v}', String(Math.round(v * 10) / 10)); // (a unique's is a product: 13.200000000000001)
}

/** Key hints in tooltips and panels: on touch screens "Click" reads "Tap" and "Right-click" reads "Long-press". */
export const keyHints = (html: string) => touchWords(html);
