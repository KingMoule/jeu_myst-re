/**
 * What keeps the hero alive is never covered: where the right column (the map, the goal's words) ends is written on #inv as
 * --hud-b (on #ui, the whole page would be styled again at each change), in its own pixels, and the bags stand under it (style.css). The talk, two lines while a window is open (hud.css),
 * opens whole when it is clicked.
 */
const BANNERS = ['rift', 'wboss', 'cvhud'], WIDE = ['station', 'realm', 'quests'];
/**
 * What is open, in words on #ui (`data-on="panel inv station wide band"`): the ids of the open windows, `panel` when there is
 * one, `wide` for one that takes the left of the page, `band` for a banner at its top. The css asks `[data-on~='inv']`: a
 * `:has()` on #ui is asked again at every change under it. Such a rule ends in a class, an id or a tag, never in `*`: a `*`
 * has everything under #ui styled again each time a window opens.
 */
function mountOpen(root: HTMLElement): void {
  if (typeof MutationObserver === 'undefined') return;
  const write = () => {
    const kids = [...root.children] as HTMLElement[], open = kids.filter((k) => k.classList.contains('panel') && k.classList.contains('open')).map((k) => k.id);
    const on = [open.length && 'panel', ...open, open.some((id) => WIDE.includes(id)) && 'wide', kids.some((k) => BANNERS.includes(k.id) && k.style.display !== 'none') && 'band'].filter(Boolean).join(' ');
    if (on !== (root.dataset.on ?? '')) root.dataset.on = on;
  };
  const eye = new MutationObserver((list) => { for (const m of list) m.addedNodes.forEach(look); write(); });
  const look = (n: Node) => {
    if (n instanceof HTMLElement && (n.classList.contains('panel') || BANNERS.includes(n.id))) eye.observe(n, { attributeFilter: BANNERS.includes(n.id) ? ['style'] : ['class'] });
  };
  eye.observe(root, { childList: true });
  [...root.children].forEach(look);
  write();
}
export function mountSafe(root: HTMLElement): void {
  mountOpen(root);
  const side = root.querySelector<HTMLElement>('#hudright'), bags = root.querySelector<HTMLElement>('#inv');
  if (!side || !bags || typeof ResizeObserver === 'undefined') return;
  let was = -1;
  const read = () => {
    const last = side.offsetTop + side.offsetHeight;
    if (last !== was) bags.style.setProperty('--hud-b', `${(was = last)}px`);
  };
  new ResizeObserver(read).observe(side);
  read();
  const chat = root.querySelector<HTMLElement>('#chat');
  chat?.addEventListener('click', (e) => {
    if (!root.dataset.on?.includes('wide') || (e.target as HTMLElement).closest('.n, .cplace, button, input')) return;
    chat.querySelector('input')?.focus();
  });
}

/** Whether an open station waits unseen under a sheet or a person's card (style.css `#station`): the bags do not answer to it then. */
export const stationWaits = (on: string, roomy: boolean): boolean => on.split(' ').some((id) => ['char', 'skills', 'realm', 'quests'].includes(id) || (id === 'profile' && !roomy));
