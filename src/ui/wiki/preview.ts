/** The card over a link (docs/design/wiki2.md §2.6): what a thing is, before anybody opens its page. */
import { escapeHtml } from '../../core/util';
import type { ListPage, Page } from '../../game/wikitypes';
import { isBlank, cellHtml } from './table';
import { pictureHtml, type PlacePainter } from './pictures';

const LINK = /\[\[[^\]|]*\|([^\]]*)\]\]/g;
/** The first sentence, without its links: a card is not a place to click. */
export const firstSentence = (lead: string): string => {
  const plain = lead.replace(LINK, '$1').replace(/\*\*/g, '').trim();
  return /^[^]*?[.!?](?=\s|$)/.exec(plain)?.[0] ?? plain;
};

export function previewHtml(page: Page | ListPage, place?: PlacePainter): string {
  // a fact that is noted, and is no button; a link in it reads as text here
  const facts = page.facts.filter((f) => f.label && !isBlank(f.value) && !(typeof f.value === 'object' && f.value && ('act' in f.value || 'chips' in f.value))).slice(0, 3);
  const text = (html: string) => html.replace(/<[^>]+>/g, '');
  const under = page.entry.under;
  return `<div class="wp-card">${pictureHtml(page.picture, place)}<div class="wp-card-h"><div class="title">${escapeHtml(page.entry.title)}</div>${under ? `<div class="wp-under-t">${escapeHtml(under)}</div>` : ''}</div>${
    facts.length ? `<dl>${facts.map((f) => `<div><dt>${escapeHtml(f.label)}</dt><dd>${text(cellHtml(f.value))}</dd></div>`).join('')}</dl>` : ''
  }<p>${escapeHtml(firstSentence(page.lead))}</p></div>`;
}
