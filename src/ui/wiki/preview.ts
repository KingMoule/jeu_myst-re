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

/** The first facts that are noted, a button left out; a link in one reads as text. */
export function briefFacts(page: Page | ListPage, n = 3): [label: string, value: string][] {
  const facts = page.facts.filter((f) => f.label && !isBlank(f.value) && !(typeof f.value === 'object' && f.value && ('act' in f.value || 'chips' in f.value))).slice(0, n);
  return facts.map((f) => [f.label, cellHtml(f.value).replace(/<[^>]+>/g, '')]);
}

export function previewHtml(page: Page | ListPage, place?: PlacePainter): string {
  const facts = briefFacts(page);
  const under = page.entry.under;
  return `<div class="wp-card">${pictureHtml(page.picture, place)}<div class="wp-card-h"><div class="title">${escapeHtml(page.entry.title)}</div>${under ? `<div class="wp-under-t">${escapeHtml(under)}</div>` : ''}</div>${
    facts.length ? `<dl>${facts.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''
  }<p>${escapeHtml(firstSentence(page.lead))}</p></div>`;
}
