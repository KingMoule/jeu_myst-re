// The cards of The Cut (a resident's, the town's reading cards, a wayside one, the card beside the play): one crooked leaf,
// a black board across its head, as high as the name asks. Their look: leafcard.css; what is drawn under them: cut/sheets/leaf.ts.
import { dress } from './cut/sheets';
import { leaf } from './cut/sheets/leaf';

/** A window that lies over part of the chat covers it whole: half a chat beside a card is neither (it shows again while one writes in it). */
const low = new Set<Element>();
const reach = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((list) => {
  const talk = document.getElementById('chat'), chat = talk?.getBoundingClientRect();
  for (const { target } of list) {
    const at = target.getBoundingClientRect();
    const over = !!chat && at.bottom > chat.top && at.top < chat.bottom && at.left < chat.right && at.right > chat.left;
    if (over) low.add(target);
    else low.delete(target);
  }
  talk?.classList.toggle('under', low.size > 0);
});
/** Watches whether `el` lies over the chat, as long as it is there (leafcard.css: `#chat.under`). */
export const overChat = (el: HTMLElement): void => reach?.observe(el);

/** Lays the leaf under a card that has just been written and is shown. */
export function onLeaf(el: HTMLElement): void {
  el.classList.add('cut'); // (the name's height is the one it has in this look)
  dress(el, leaf, el.querySelector<HTMLElement>('h2')?.offsetHeight ?? 0);
  overChat(el);
}
