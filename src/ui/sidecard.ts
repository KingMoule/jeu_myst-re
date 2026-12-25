// A card beside the play that stays until its reader closes it: the welcome, and what the lookout shows. Both were chat
// lines, which scroll away. It lies in the lane of the quests' news (lane.ts sends those to the toasts meanwhile).
import { escapeHtml } from '../core/util';
import { LOOKOUT_VIEW } from '../data/places';
import { signs } from './kit/signs';
import { nameMenu } from './kit/menus';
import { closeHtml } from './kit/kit';
import { onLeaf } from './leafcard';
import './leafcard.css';

export type SideId = 'welcome' | 'view';
export interface SideCard {
  id: SideId;
  icon: string;
  title: string;
  lines: readonly string[];
  /** A last line, in small: where to find it again. */
  foot?: string;
}

const VIEW = Object.values(LOOKOUT_VIEW).map((t) => new RegExp(`^${t.split(/\{\w+\}/).map((s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('.+')}$`));
/** Is this chat line one of those the lookout's climber reads? */
export const isViewLine = (text: string): boolean => VIEW.some((r) => r.test(text));

/** The lines of one climb come together: a line later than this (ms) begins another. */
const ONE_CLIMB = 1500;
export class ViewLines {
  private lines: string[] = [];
  private at = -Infinity;
  /** The view so far, when the line belongs to one. */
  hear(text: string, now: number): readonly string[] | null {
    if (!isViewLine(text)) return null;
    if (now - this.at > ONE_CLIMB) this.lines = [];
    this.at = now;
    if (!this.lines.includes(text)) this.lines.push(text);
    return this.lines;
  }
}

export const sideHtml = (c: SideCard): string =>
  `<h2 class="g-title"><span class="k-title">${c.icon} ${escapeHtml(c.title)}</span>${closeHtml({ cls: 'sc-x' })}</h2><div class="cut-scroll">${c.lines.map((l) => `<div class="sc-l">${escapeHtml(l)}</div>`).join('')}${c.foot ? `<div class="dim fs-xs">${escapeHtml(c.foot)}</div>` : ''}</div>`;

export class SideCards {
  up: SideId | null = null;
  private el: HTMLElement | null = null;
  /** `before`: the first of the windows, which open over the card. */
  constructor(private root: HTMLElement, private before: string) {}
  show(c: SideCard) {
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.id = 'sidecard';
      nameMenu(this.el, 'sidecard');
      this.el.className = 'panel frame';
      this.el.setAttribute('role', 'status');
      this.root.insertBefore(this.el, this.root.querySelector(this.before));
    }
    this.up = c.id;
    this.el.innerHTML = signs(sideHtml(c));
    this.el.style.display = 'flex';
    onLeaf(this.el);
    this.el.querySelector<HTMLElement>('.sc-x')!.onclick = () => this.close();
  }
  close(id?: SideId) {
    if (!this.up || (id && id !== this.up)) return;
    this.up = null;
    this.el!.style.display = 'none';
  }
}
