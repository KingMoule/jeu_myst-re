/**
 * The first page and the wait before the realm stands: one print of the town, in the season's inks, that fills the screen
 * (drawn by cut/sheets/title.ts; docs/design/menus-cut.md). What is asked or told lies at its foot, on a slip.
 */
import './panels/title.css';
import { seasonAt } from '../game/seasons';
import { title } from './cut/sheets/title';
import { watchMore } from './kit/more';

/** Lays the print under a dialog's ground; cut again when the screen changes size, gone with the dialog. */
export function titlePage(back: HTMLElement): void {
  back.classList.add('tt-page');
  back.dataset.season = seasonAt(Date.now() / 1000).def.id;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'tt-print');
  svg.setAttribute('aria-hidden', 'true');
  back.prepend(svg);
  const lay = () => {
    if (!back.isConnected && svg.innerHTML) return removeEventListener('resize', lay);
    const w = innerWidth, h = innerHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = title({ w, h, n: 0 });
  };
  lay();
  addEventListener('resize', lay);
  watchMore(document.body);
}
