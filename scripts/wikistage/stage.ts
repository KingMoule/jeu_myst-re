/**
 * The Marchbook on its fixtures, without the game (tests/fixtures/wikipages.ts). Not in the build. `npm run dev`, then
 *   /scripts/wikistage/                      the window at its main page
 *   /scripts/wikistage/?at=beast.wolf        at a page or a list
 *   /scripts/wikistage/?at=list.food&chip=can
 *   /scripts/wikistage/?type=bar             with something typed in the search
 *   /scripts/wikistage/?new                  a newcomer's copy;  ?none  an empty one;  ?missing  L on what has no page
 *   /scripts/wikistage/?full                 every list, every trade and 900 more names
 *   /scripts/wikistage/?bare=beast.wolf&w=700   the renderer alone (src/ui/wiki/page.ts), in a column so wide; `uiz=1.2` the interface's size
 * Pictures of all of it: `node scripts/wikistage/shot.mjs`.
 */
import '../../src/ui/kit/kit.css';
import '../../src/ui/style.css';
import '../../src/ui/font/font.css';
import { FIXTURE_KNOWN, FIXTURE_LISTS, FIXTURES } from '../../tests/fixtures/wikipages';

const q = new URLSearchParams(location.search);
const ui = document.getElementById('ui')!;
if (q.has('uiz')) document.documentElement.style.setProperty('--uiz', q.get('uiz'));

const parts = import.meta.glob('../../src/ui/wiki/*.ts') as Record<string, () => Promise<Record<string, (...a: never[]) => string>>>;
const bare = q.get('bare');
if (bare !== null) {
  const box = document.createElement('div');
  box.className = 'bare panel open';
  if (q.has('w')) box.style.setProperty('--bare', `${q.get('w')}px`);
  ui.appendChild(box);
  const page = await parts['../../src/ui/wiki/page.ts']?.();
  box.innerHTML = page ? page.pageHtml((FIXTURES[bare] ?? FIXTURE_LISTS[bare]) as never) : 'src/ui/wiki/page.ts is not there yet';
} else {
  for (const [name, css] of [
    ['player', 'left:10px;top:10px;width:250px;height:84px'],
    ['minimap', 'right:10px;top:10px;width:196px;height:230px'],
    ['menu', 'right:214px;top:10px;width:40px;height:420px'],
    ['hotbar', 'left:50%;bottom:10px;width:420px;height:46px;transform:translateX(-50%)'],
  ]) ui.insertAdjacentHTML('beforeend', `<div class="hud" style="${css}">${name}</div>`);
  const { Marchbook } = await import('../../src/ui/wiki');
  const { fixtureSource } = await import('./source');
  const book = new Marchbook(fixtureSource(q), ui);
  Object.assign(window, { book, FIXTURE_KNOWN });
  book.open(q.get('at') ?? '', q.has('missing'));
  if (q.has('chip')) book.go({ id: q.get('at')!, text: '', chip: q.get('chip')! });
  if (q.has('type')) {
    const box = document.querySelector<HTMLInputElement>('#marchbook input[type=search]')!;
    box.focus();
    box.value = q.get('type')!;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
document.body.dataset.ready = '';
