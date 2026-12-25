import { nameMenu } from './kit/menus';

// L2: the page's calm word while it is not connected to the realm's server (src/net/realmclient.ts). Under the windows' dialogs,
// over everything else; it never takes a click.
export const LINK_LOST = 'Connection lost. Reconnecting…';

/** Puts the notice on the page, hidden; the answer shows a text, or hides it (null). */
export function mountLinkNotice(): (text: string | null) => void {
  const el = document.createElement('div');
  el.id = 'linknotice';
  nameMenu(el, 'link');
  el.className = 'frame';
  el.setAttribute('role', 'status');
  document.body.appendChild(el);
  return (text) => {
    if (text !== null) el.textContent = text;
    el.classList.toggle('on', text !== null);
  };
}
