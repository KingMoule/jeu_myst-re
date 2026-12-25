/**
 * The interface kit's markup (look: kit.css; rules and examples: docs/design/look2-ui.md). Small functions that give html
 * for what every window is made of, so a panel says what it shows and never how a row or a cell looks. All of them are
 * pure (tests/uikit.test.ts) but `keepFocus` and `bindCells`, which need the page. Text that a player or a server wrote
 * goes through `escapeHtml` before it comes here: `name`, `small` and the like are html.
 */
import { escapeHtml, fmtNum } from '../../core/util';
import { MAT, type Item } from '../../data/items';
import { itemColor, itemRarityName } from '../../game/sets';
import { gearIcon as gearPicture, matIcon } from '../maticon';

type Data = Readonly<Record<string, string | number>>;
const cls = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');
const dataHtml = (d?: Data) => (d ? Object.entries(d).map(([k, v]) => ` data-${k}="${escapeHtml(String(v))}"`).join('') : '');
const tipAttr = (tip?: string) => (tip ? ` data-tip="${tip}"` : '');

// ---- pictures: the one door to an item's icon. The icon kit (docs/design/look2.md) comes in here, and nowhere else.
/** The picture of a good (a material's id). */
export const goodIcon = (id: string): string => matIcon(id);
/** The picture of a piece of gear (its base's id), in what its tier is made of. With its name, a named piece has its own picture. */
export const gearIcon = (base: string, tier?: number, name?: string): string => gearPicture(base, tier, name);

// ---- cells
export interface CellOpts {
  /** Its tooltip (`ui.regTip`). */
  tip?: string;
  /** data-* of the cell: what the panel's click handler reads. */
  data?: Data;
  /** The player can press it: it takes the focus and Enter (with `bindCells` on the grid). Its name is then read aloud. */
  press?: boolean;
  drag?: boolean;
  /** `sel` chosen, `off` not what is looked for, `hint` a reason to look: put them together with spaces. */
  state?: string;
}
interface Cell extends CellOpts {
  icon: string;
  name: string;
  /** Top left: the tier or the item level. */
  lvl?: number;
  /** Bottom right: how many. */
  qty?: number;
  rarity?: string;
}
function cellHtml(c: Cell): string {
  const press = c.press ? ` role="button" tabindex="-1" aria-label="${escapeHtml(c.name)}"` : '';
  return `<div class="${cls('cell', c.rarity, c.state)}"${press}${c.drag ? ' draggable="true"' : ''}${dataHtml(c.data)}${tipAttr(c.tip)}>${c.icon}${c.qty === undefined ? '' : `<span class="q">${fmtNum(c.qty)}</span>`}${c.lvl === undefined ? '' : `<span class="tier">${c.lvl}</span>`}</div>`;
}
/** A good in its cell. Without `qty` it shows no number (a recipe's picture). */
export const goodCell = (id: string, qty?: number, o: CellOpts = {}): string =>
  cellHtml({ icon: goodIcon(id), name: `${MAT[id].name}${qty === undefined ? '' : `, ${qty}`}`, lvl: MAT[id].tier, qty, ...o });
/** A piece of gear in its cell, in its rarity. */
export const gearCell = (it: Item, o: CellOpts = {}): string =>
  cellHtml({ icon: gearIcon(it.base, it.tier, it.name), name: `${it.name}, ${itemRarityName(it)}`, lvl: it.ilvl, rarity: `r${it.rarity}${it.uniqueId ? ' uq' : it.setId ? ' st' : ''}`, ...o });
/** Any other picture in a cell's place (a pack, a lock, gear not made yet). */
export const plainCell = (icon: string, name: string, o: CellOpts & { lvl?: number } = {}): string => cellHtml({ icon, name, ...o });
export const emptyCell = (data?: Data): string => `<div class="cell"${dataHtml(data)}></div>`;

// ---- rows
export interface Row {
  /** A cell (`goodCell` ...) or an icon's html, which gets a plate of its own. */
  pic: string;
  name: string;
  /** Under the name: small print, chips. */
  small?: string;
  /** On the right, before the buttons: a price, a tag. */
  right?: string;
  /** Buttons, the main one last. */
  acts?: string;
  tip?: string;
  data?: Data;
  /** The whole row can be pressed (then `bindCells` its list: the keyboard goes about in it). */
  press?: boolean;
  /** `locked` out of reach for now, `nd-reserved` what a goal or a card points at, or the panel's own. */
  state?: string;
}
export function rowHtml(r: Row): string {
  const pic = r.pic.startsWith('<div class="cell') ? r.pic : `<span class="ic">${r.pic}</span>`;
  return `<div class="${cls('recipe', r.state)}"${r.press ? ' role="button" tabindex="0"' : ''}${dataHtml(r.data)}${tipAttr(r.tip)}>${pic}<div class="k-main"><div class="k-name">${r.name}</div>${r.small ?? ''}</div>${r.right ?? ''}${r.acts ? `<div class="k-acts">${r.acts}</div>` : ''}</div>`;
}
/** A short word about a row. `lock`: what it waits for ("Lv 15"); `gold`: something special about it. */
export const tagHtml = (text: string, kind: '' | 'lock' | 'gold' = '', title = ''): string => `<span class="${cls('k-tag', kind)}"${title ? ` title="${escapeHtml(title)}"` : ''}>${text}</span>`;

// ---- chips
export interface Need {
  id: string;
  need: number;
  have: number;
  /** How many of them are not in the bags but in the Vault. */
  vault?: number;
  /** It will do in place of the one before it. */
  or?: boolean;
  /** Not asked for, only wise to carry: it is never short, and never ticked. */
  advised?: boolean;
  tip?: string;
}
/** What it is wise to carry, in words and without a count that could be short: "Advised: 3 Pine Log · you have 1". */
const adviceHtml = (n: Need): string => `<span class="k-chip advice"${tipAttr(n.tip)}><i>Advised:</i><span class="k-i">${goodIcon(n.id)}</span>${fmtNum(n.need)} ${escapeHtml(MAT[n.id].name)}<span class="k-far">you have ${fmtNum(n.have)}</span></span>`;
/** What something asks for: "✓ 12/2 Copper Ore". */
export function needsHtml(list: readonly Need[]): string {
  return `<div class="k-chips">${list.map((n) => n.advised ? adviceHtml(n) : `${n.or ? '<span class="k-or">or</span>' : ''}<span class="${cls('k-chip', n.have >= n.need ? 'ok' : 'no')}"${tipAttr(n.tip)}><span class="k-i">${goodIcon(n.id)}</span><b>${fmtNum(n.have)}/${fmtNum(n.need)}</b> ${escapeHtml(MAT[n.id].name)}${n.vault ? `<span class="k-far">${fmtNum(n.vault)} in vault</span>` : ''}</span>`).join('')}</div>`;
}

// ---- header, sections, filters, bars, nothing
/** A window's title: its sign, its name, a line about it, and (0 to 1) how far its skill is from the next level. */
export const headHtml = (h: { crest?: string; title: string; sub?: string; pct?: number }): string =>
  `${h.crest ? `<span class="k-crest" aria-hidden="true">${h.crest}</span>` : ''}<span>${h.title}</span>${h.sub ? ` <span class="sub">${h.sub}</span>` : ''}${h.pct === undefined ? '' : `<span class="k-prog"><i style="width:${Math.round(Math.min(1, Math.max(0, h.pct)) * 1000) / 10}%"></i></span>`}`;
/** A section's title, with how many things stand under it. */
export const sectHtml = (title: string, n?: number): string => `<div class="title sect">${title}${n === undefined ? '' : `<span class="k-n">${fmtNum(n)}</span>`}</div>`;
export interface Choice {
  id: string;
  name: string;
  n?: number;
}
/** A search box, with the words typed in it; `attr` is the data-* the panel binds. */
export interface Find { attr: string; value: string; label: string }
export const findHtml = (f: Find): string => `<input type="search" data-${f.attr} value="${escapeHtml(f.value)}" placeholder="${f.label}" aria-label="${f.label}">`;
/** One line of choices over a list; `attr` is the data-* the panel binds. `find`: a search box after them, with its words. */
export function filterHtml(attr: string, choices: readonly Choice[], on: string, find?: Find): string {
  const buttons = choices.map((c) => `<button data-${attr}="${escapeHtml(c.id)}" class="${c.id === on ? 'on' : ''}" aria-pressed="${c.id === on}">${c.name}${c.n === undefined ? '' : ` <span class="k-n">${fmtNum(c.n)}</span>`}</button>`).join('');
  return `<div class="k-filter" role="group" aria-label="Show">${buttons}${find ? findHtml(find) : ''}</div>`;
}
/** Does `name` have every word that was typed? (nothing typed: yes) */
export function found(name: string, typed: string): boolean {
  const n = name.toLowerCase();
  return typed.toLowerCase().split(/\s+/).every((w) => n.includes(w));
}
/** A bar that fills by itself: `at` seconds of `of` are done. Drawn once; no redraw moves it. */
export const runBar = (at: number, of: number): string => `<div class="bar thin run" style="--run:${of.toFixed(2)}s;--from:${(-Math.min(at, of)).toFixed(2)}s"><i></i></div>`;
export const emptyHtml = (icon: string, text: string, act = ''): string => `<div class="k-empty"><span class="k-i" aria-hidden="true">${icon}</span><div>${text}</div>${act}</div>`;

// ---- tooltips
export interface Tip {
  /** A cell (`gearCell`, `goodCell`). */
  cell: string;
  name: string;
  /** The thing's own colour: its name and the head's edge. */
  color: string;
  sub: string;
  /** Each part under its own fine line; the empty ones are left out. */
  parts: readonly string[];
  /** The last, set apart: what a click does. */
  keys?: string;
}
export function tipHtml(t: Tip): string {
  const parts = t.parts.map((p) => p.trim()).filter(Boolean);
  return `<div class="k-th" style="--tc:${t.color}">${t.cell}<div><div class="nm" style="color:${t.color}">${t.name}</div><div class="tip-sub">${t.sub}</div></div></div>${parts.map((p, i) => (i ? `<div class="k-part">${p}</div>` : `<div>${p}</div>`)).join('')}${t.keys ? `<div class="tip-keys">${t.keys}</div>` : ''}`;
}
export const gearTipHead = (it: Item, sub: string): Pick<Tip, 'cell' | 'name' | 'color' | 'sub'> => {
  const color = itemColor(it);
  return { cell: gearCell(it), name: escapeHtml(it.name), color, sub: `<span class="tip-rar" style="color:${color};border-color:${color}">${itemRarityName(it)}</span> ${sub}` };
};

// ---- the page's side
/**
 * A selector that finds the same control again after its panel was written anew: its tag, its id, its data-*. Not
 * `data-n`: how many "All (36)" makes changes while it is held, so `keepFocus` goes by its place among its like.
 */
export function focusKey(el: { tagName: string; id?: string; attributes: ArrayLike<{ name: string; value: string }> }): string {
  const all = Array.from(el.attributes).filter((a) => a.name.startsWith('data-') && a.name !== 'data-tip');
  const named = all.filter((a) => a.name !== 'data-n');
  const data = named.length ? named : all;
  if (!el.id && !data.length) return '';
  return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${data.map((a) => `[${a.name}="${a.value.replace(/["\\]/g, '\\$&')}"]`).join('')}`;
}
/**
 * Writes a panel anew (`draw`) and gives the focus back to the control that had it (a search box: its caret too). Only to
 * one reached with the keyboard: a button that was clicked must not press itself again when Enter is meant for the chat.
 * What was typed in a plain text field and not used yet (a guild's name) is written back, focus or not.
 */
export function keepFocus(root: HTMLElement, draw: () => void): void {
  const had = document.activeElement as HTMLInputElement | null;
  const key = had && root.contains(had) && had.matches(':focus-visible') ? focusKey(had) : '';
  const caret = key && (had!.type === 'search' || had!.type === 'text') ? had!.selectionStart : null;
  const like = () => (key ? [...root.querySelectorAll<HTMLInputElement>(key)] : []);
  const at = like().indexOf(had!);
  const typed = [...root.querySelectorAll<HTMLInputElement>('input')].filter((i) => i.type === 'text' && i.value !== i.defaultValue).map((i) => [focusKey(i), i.value]);
  draw();
  for (const [field, value] of typed) {
    const now = field && root.querySelector<HTMLInputElement>(field);
    if (now && now.value === now.defaultValue) now.value = value;
  }
  const after = like();
  const now = after[at] ?? after.at(-1);
  if (!now || now === document.activeElement) return;
  now.focus({ preventScroll: true });
  if (caret !== null) now.setSelectionRange(caret, caret);
}
/** Where an arrow key goes from cell `i` of `n`, `cols` to a line; undefined: not a key of the grid. */
export function gridStep(key: string, i: number, n: number, cols: number): number | undefined {
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: n - 1 }[key];
  return to === undefined ? undefined : to < 0 || to >= n ? i : to;
}
/** The keyboard in a grid of cells (or a list of rows) that can be pressed: one stop for Tab, the arrows go about, Enter or Space presses. */
export function bindCells(grid: HTMLElement): void {
  const cells = () => [...grid.querySelectorAll<HTMLElement>(':is(.cell, .recipe)[role="button"]')];
  const stop = (at?: HTMLElement) => cells().forEach((c, i) => (c.tabIndex = (at ? c === at : !i) ? 0 : -1));
  stop();
  grid.addEventListener('focusin', (e) => stop(e.target as HTMLElement));
  grid.addEventListener('keydown', (e) => {
    const all = cells();
    const i = all.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    const press = e.key === 'Enter' || e.key === ' ';
    const line = all.filter((c) => c.offsetTop === all[0].offsetTop).length;
    const to = gridStep(e.key, i, all.length, line);
    if (!press && to === undefined) return;
    // (the page's own keys walk, open the chat and strike)
    e.preventDefault();
    e.stopPropagation();
    if (press) all[i].click();
    else all[to!].focus();
  });
}
