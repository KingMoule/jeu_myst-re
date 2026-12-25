/**
 * One name for each window, dialog and card: `data-menu` on its root, for a shape and a colour of its own in the css
 * (`[data-menu='bags']`). A station's window also says which one it is: `data-kind` (`forge`, `market`, ...).
 */
export const MENUS = [
  // the windows
  'bags', 'character', 'skills', 'realm', 'quests', 'station', 'marchbook', 'worldmap', 'realmmap', 'profile',
  // the cards of who and what stands in the world
  'resident', 'town', 'wayside', 'sidecard',
  // who is with you
  'party', 'party-invite', 'guild-invite', 'company', 'outing',
  // the dialogs
  'title', 'wait', 'welcome-back', 'news', 'help', 'settings', 'report', 'backup', 'destroy', 'list', 'delve', 'riddle', 'ferry', 'fingerpost', 'barter', 'dialog',
  // the small ones
  'chat', 'tip', 'context', 'link',
] as const;
export type MenuId = (typeof MENUS)[number];

/** Writes a window's name on its root. */
export const nameMenu = (el: Element, menu: MenuId): void => el.setAttribute('data-menu', menu);

/** A dialog on its dark ground, not yet on the page: `UI.modal`, and what shows before there is a UI. */
export function modalBack(html: string, menu: MenuId): HTMLDivElement {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal frame" data-menu="${menu}">${html}</div>`;
  return back;
}
