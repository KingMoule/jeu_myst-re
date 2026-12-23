// The two slates on the Contract Board of the residents' town (docs/design/town/ui.md §5): Kit's answer and the
// wardens', at every hour, whoever is home. The rows are the card's own (townanswers/road.ts), drawn and pressed by the
// card's own code (townsfolk.ts). ui.ts holds the tab and writes the window. Loaded the first time that board is open.
// The wardens' tally stands over their beasts (slice B2): the card's row, drawn and pressed through their desk.
import { escapeHtml } from '../core/util';
import { MAT, NODE_DEFS } from '../data/items';
import { matIcon } from './maticon';
import { SKILLS } from '../data/skills';
import { TOWNSFOLK, type SeatId } from '../data/townsfolk';
import type { Game } from '../game/game';
import type { Key } from '../game/realm/bandkit';
import { levelText } from '../game/townanswers/common';
import { companyRow } from '../game/townanswers/company';
import { aimsAt } from '../game/aims';
import { beastRows, groundRows, groundsFor, lacksOf, type BeastRowModel } from '../game/townanswers/road';
import { tallyRow } from '../game/townanswers/tasks';
import { type BeastState, type CardModel, type CardRow } from '../game/townkit';
import { answerHtml, bindAnswer, deskOf } from './townsfolk';

export type SlateTab = 'where' | 'beasts';
export type BoardTab = 'notices' | SlateTab;

const TABS: readonly (readonly [BoardTab, string])[] = [['notices', 'Contracts'], ['where', 'Where to find it'], ['beasts', 'Beasts']];
/** Whose answer a slate is. */
const SEAT: Readonly<Record<SlateTab, SeatId>> = { where: 'courier', beasts: 'gate_wardens' };
/** A beast's chip: always a word, never the colour alone. */
const CHIP: Readonly<Record<BeastState, readonly [word: string, cls: string]>> = { 1: ['Up', 'good'], 2: ['Due back', 'warn'], 0: ['Fallen', 'dim'] };

/** Rows as a card holds them: what `answerHtml` draws and `bindAnswer` presses. */
function modelOf(seat: SeatId, rows: CardRow[]): CardModel {
  const { name, trade, place, question, station } = TOWNSFOLK[seat];
  return { seat, name, trade, place, question, station, line: [], rows, facts: {} };
}

/** One row as the card draws it (one at a time: a card's answer is cut at three, a slate lists them all). */
const rowHtml = (seat: SeatId, row: CardRow): string => answerHtml(modelOf(seat, [row]), {}, 'slate');

/** A good's open grounds; a level more than 5 over the player's Combat level is in red. */
function groundsHtml(g: Game, mat: string): string {
  const grounds = groundsFor(g, mat);
  // (before the snapshot told the grounds, nothing is known: not that there is none)
  if (!grounds) return '';
  const rows = groundRows(g, mat);
  if (!rows.length) return '<p class="dim">Nowhere you can walk. Try the Trading Post.</p>';
  return rows
    .map((row, i) => {
      const [, , , [lo, hi]] = grounds[i];
      const html = rowHtml('courier', row);
      const band = levelText(lo, hi);
      return lo > g.level('combat') + 5 ? html.replace(`${band}</div>`, `<span class="bad">${band}</span></div>`) : html;
    })
    .join('');
}

/** A beast's row, its chip before the button (a fallen one has none: at its end). */
function beastHtml(row: BeastRowModel): string {
  const [word, cls] = CHIP[row.state];
  const chip = `<span class="fs-xs ${cls}" style="flex:none;border:1px solid currentColor;border-radius:3px;padding:0 var(--sp-2)">${word}</span>`;
  const html = rowHtml('gate_wardens', row);
  const at = row.act ? html.indexOf('<button') : html.lastIndexOf('</div>');
  return html.slice(0, at) + chip + html.slice(at);
}

/**
 * A row with an op, as the wardens' card draws it, with what their desk is doing about it: a button out on the card is out
 * here. No row (`id`'s is gone): only what was last done about it, or said.
 */
function deskRowHtml(g: Game, id: string, row: CardRow | null, pre: string): string {
  const desk = deskOf(g, 'gate_wardens');
  // (only what is this row's: a row drawn alone would show what was done about the card's mark as its own)
  const own = <T extends { id: string }>(x: T | undefined) => (x?.id === id ? x : undefined);
  return answerHtml(modelOf('gate_wardens', row ? [row] : []), { sent: desk.sent, done: own(desk.done), note: own(desk.note) }, pre);
}

/** Who would come for the tally or a beast, under its row. */
const companyHtml = (g: Game, key: Key): string => deskRowHtml(g, `company:${key}`, companyRow(g, key), `slate-${key}`);

/** The tally. The card is closed under the board, so what left from here is settled here, each time the slate is drawn. */
function tallyHtml(g: Game): string {
  deskOf(g, 'gate_wardens').tick(performance.now());
  const row = tallyRow(g, g.now);
  return row ? deskRowHtml(g, row.id, row, 'slate') + companyHtml(g, 'tally') : '';
}

export function beastsHtml(g: Game): string {
  const rows = beastRows(g);
  const none = rows.length && rows.every((r) => r.state === 0) ? '<p>Nothing with a name out there. Plenty without one.</p>' : '';
  // (a beast row's id is its key)
  return `<p class="dim">Chalked by the wardens. Tib checks the spelling.</p><div class="tf-answer">${tallyHtml(g)}${none}${rows.map((r) => beastHtml(r) + companyHtml(g, r.id as Key)).join('')}</div>`;
}

/** The rows of the wardens' slate that `beastsHtml` draws, in its order: nothing gives way here. */
function beastsRows(g: Game): CardRow[] {
  const tally = tallyRow(g, g.now);
  return [...(tally ? [tally] : []), ...beastRows(g)].flatMap((r) => {
    const company = companyRow(g, r.id as Key);
    return company ? [r, company] : [r];
  });
}

/** Kit's slate: the goods lacking as chips (`chips`, `lacksOf`), any other in a list, the grounds of the one picked. */
export function whereHtml(g: Game, chips: readonly string[], mat: string | undefined): string {
  const buttons = chips.map((id) => `<button data-good="${id}" class="${id === mat ? 'on' : ''}" aria-pressed="${id === mat}">${matIcon(id)} ${escapeHtml(MAT[id].name)}</button>`);
  const groups = SKILLS.map((skill) => {
    const nodes = NODE_DEFS.filter((n) => n.skill === skill.id);
    const goods = [...new Set([...nodes.map((n) => n.yields), ...nodes.flatMap((n) => aimsAt(n.id).map((x) => x.id))])].filter((id) => !chips.includes(id));
    const options = goods.map((id) => `<option value="${id}"${id === mat ? ' selected' : ''}>${escapeHtml(MAT[id].name)}</option>`);
    return options.length ? `<optgroup label="${escapeHtml(skill.name)}">${options.join('')}</optgroup>` : '';
  });
  return `<p class="dim">As Kit tells it, in somebody else's hand. Pick a good.</p>
    ${buttons.length ? `<div class="row" style="flex-wrap:wrap">${buttons.join('')}</div>` : '<p>You lack nothing just now. Look up any good below.</p>'}
    <div class="row" style="margin:var(--sp-3) 0"><select aria-label="Any other good"><option value="">Any other good</option>${groups.join('')}</select></div>
    <div class="tf-answer">${mat ? groundsHtml(g, mat) : ''}</div>`;
}

/** The control of the board's window that has the keyboard, as a selector: the window is written anew under it. */
function focused(): string | null {
  const had = document.activeElement as HTMLElement | null;
  if (!had?.closest?.('#station')) return null;
  const { bt, good } = had.dataset;
  if (bt) return `[data-bt="${bt}"]`;
  if (good) return `[data-good="${good}"]`;
  const row = had.closest<HTMLElement>('[data-row]')?.dataset.row;
  return row ? `[data-row="${row}"] button` : had.tagName === 'SELECT' ? '.sl select' : null;
}

export class Slates {
  /** The good Kit's slate shows: the first chip until one is picked, kept while the page is open. */
  private mat?: string;
  /** What had the keyboard as the slate was last asked for. */
  private focus: string | null = null;
  /** A pointer is down on a slate: it is not written again under a finger. */
  held = false;

  constructor(private g: Game) {}

  /** The board's three tabs, on one row (a phone too). */
  tabsHtml(tab: BoardTab): string {
    // (no row, no word of it)
    const tally = !!tallyRow(this.g, this.g.now);
    return `<div class="tabs2" style="flex-wrap:nowrap">${TABS.map(([id, label]) => `<button data-bt="${id}" class="${id === tab ? 'on' : ''}" aria-pressed="${id === tab}">${tally && id === 'beasts' ? 'Beasts and tally' : label}</button>`).join('')}</div>`;
  }

  html(tab: SlateTab): string {
    this.focus = focused();
    if (tab === 'beasts') return `<div class="sl">${beastsHtml(this.g)}</div>`;
    const chips = lacksOf(this.g, this.g.now);
    this.mat ??= chips[0];
    return `<div class="sl">${whereHtml(this.g, chips, this.mat)}</div>`;
  }

  /** The slate drawn in `el`. `changed`: something is to be drawn again. */
  bind(el: HTMLElement, tab: SlateTab, changed: () => void) {
    const box = el.querySelector<HTMLElement>('.sl')!;
    this.held = false;
    box.onpointerdown = () => (this.held = true);
    box.onpointerup = box.onpointercancel = box.onpointerleave = () => (this.held = false);
    const pick = (mat: string) => {
      if (!mat) return;
      this.mat = mat;
      changed();
    };
    box.querySelectorAll<HTMLElement>('[data-good]').forEach((b) => (b.onclick = () => pick(b.dataset.good!)));
    const other = box.querySelector<HTMLSelectElement>('select');
    if (other) other.onchange = () => pick(other.value);
    const rows = tab === 'beasts' ? beastsRows(this.g) : this.mat ? groundRows(this.g, this.mat) : [];
    bindAnswer(box.querySelector<HTMLElement>('.tf-answer')!, modelOf(SEAT[tab], rows), deskOf(this.g, SEAT[tab]), () => {}, changed);
    // (a button gone, or waiting: the tab it is on, never the top of the page)
    if (this.focus) (el.querySelector<HTMLElement>(`${this.focus}:not([disabled])`) ?? el.querySelector<HTMLElement>(`[data-bt="${tab}"]`))?.focus({ preventScroll: true });
  }
}
