// The Marchbook under mouse, keyboard and finger, on its fixtures (stage.ts), and how long opening and typing take with 900 pages.
// Usage: bash scripts/slot.sh --browser node scripts/wikistage/hands.mjs [--port 5232]      exit 1 when something does not answer
import { createServer } from 'vite';
import { launch } from '../browser.mjs';

const port = process.argv.includes('--port') ? Number(process.argv[process.argv.indexOf('--port') + 1]) : 5232;
const server = await createServer({ server: { port }, logLevel: 'error' });
await server.listen();
const base = `${server.resolvedUrls.local[0]}scripts/wikistage/index.html`;
const browser = await launch();
let bad = 0;
const ok = (what, is, more = '') => (is || bad++, console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : ` ${JSON.stringify(more)}`}`));

async function stage(query, phone = false) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(`no page error (${query})`, false, String(e)));
  await page.goto(`${base}?${query}`);
  await page.waitForSelector('body[data-ready]', { timeout: 60000 });
  const at = () => page.evaluate(() => window.book.at);
  const see = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0; }, sel);
  const focus = () => page.evaluate(() => { const e = document.activeElement; return `${e.className || e.tagName} ${(e.textContent || '').trim().slice(0, 30)}`; });
  const top = () => page.evaluate(() => Math.round(document.querySelector('.mb-page').scrollTop));
  return { page, at, see, focus, top, end: () => ctx.close() };
}

try {
  { // mouse
    const { page, at, see, top, end } = await stage('');
    await page.click('.mb-nav [data-go="list.making.forge"]');
    ok('a click in the column opens the list', (await at()) === 'list.making.forge', await at());
    await page.click('.wp [data-pick="ready"]');
    ok('a chip filters', await page.evaluate(() => document.querySelector('[data-pick="ready"]').getAttribute('aria-pressed') === 'true' || document.querySelector('[data-pick="ready"]').className.includes('on')));
    await page.click('.wp [data-pick=""]');
    const first = () => page.evaluate(() => document.querySelector('.wp-t tbody tr').textContent);
    const was = await first();
    await page.click('.wp-sort >> nth=0');
    await page.click('.wp-sort >> nth=0');
    ok('a heading sorts', (await first()) !== was, was);
    const gap = await page.evaluate(() => (document.querySelector('.mb-page').scrollTop = 320, document.querySelector('.wp-t thead th').getBoundingClientRect().top - document.querySelector('.mb-page').getBoundingClientRect().top));
    ok('the headings of a table stay at the very top', Math.abs(gap) < 2, gap);
    await page.screenshot({ path: 'shots/wiki/stuck-1280.png' });
    await page.evaluate(() => (document.querySelector('.mb-page').scrollTop = 200));
    await page.evaluate(() => window.book.go({ id: 'beast.wolf' }));
    ok('a page starts at its top', (await top()) === 0, await top());
    await page.click('[data-back]');
    ok('back leads to the list, where it was left', (await at()) === 'list.making.forge' && (await top()) === 200, [await at(), await top()]);
    await page.click('[data-fwd]');
    ok('forward', (await at()) === 'beast.wolf', await at());
    await page.click('.wp-toc [data-to] >> nth=4');
    ok('the contents lead to a section', (await top()) > 200, await top());
    await page.waitForTimeout(100);
    await page.evaluate(() => (document.querySelector('.mb-page').scrollTop = 0));
    await page.waitForTimeout(100);
    await page.hover('.wp-lead [data-go]');
    await page.waitForTimeout(500);
    ok('a card over a link', await see('.wk-card'));
    ok('the card is inside the window', await page.evaluate(() => { const c = document.querySelector('.wk-card').getBoundingClientRect(), w = document.querySelector('#marchbook').getBoundingClientRect(); return c.left >= w.left && c.right <= w.right && c.bottom <= w.bottom; }));
    await page.screenshot({ path: 'shots/wiki/card-1280.png' });
    await page.mouse.move(5, 500);
    ok('a place has its picture', await page.evaluate(() => { window.book.go({ id: 'land.1' }); const l = [...document.querySelectorAll('.wp-t [data-go="place.gw_lookout"]')][0]; return !!l?.closest('tr').querySelector('img,canvas'); }));
    await page.screenshot({ path: 'shots/wiki/land-1280.png' });
    await page.click('.wk-in');
    await page.keyboard.type('copper sw');
    await page.click('.wk-hit');
    ok('a click on a row found opens it', (await at()) !== 'beast.wolf' && !(await see('.wk-hits')), await at());
    await end();
  }
  { // keyboard
    const { page, at, see, focus, end } = await stage('at=beast.wolf');
    await page.keyboard.press('/');
    ok('/ goes to the search', (await focus()).startsWith('wk-in'), await focus());
    ok('and writes no slash there', (await page.inputValue('.wk-in')) === '', await page.inputValue('.wk-in'));
    await page.keyboard.type('forge');
    await page.keyboard.press('Enter');
    ok('Enter opens the first row', (await at()) === 'list.making.forge', await at());
    ok('focus goes to the title', (await focus()).includes('Forge'), await focus());
    await page.keyboard.press('Alt+ArrowLeft');
    ok('Alt+Left goes back', (await at()) === 'beast.wolf', await at());
    await page.focus('.wp-fold');
    await page.keyboard.press('Enter');
    ok('a fold keeps the focus', (await focus()).startsWith('wp-fold'), await focus());
    await page.focus('.mb-page [data-go="land.1"]');
    await page.evaluate(() => { const b = window.book; b.asked = 0; b.render(); });
    ok('a redraw keeps the focus', (await page.evaluate(() => document.activeElement.dataset.go)) === 'land.1', await focus());
    await page.keyboard.press('Enter');
    ok('Enter follows a link', (await at()) === 'land.1', await at());
    await page.keyboard.press('Control+f');
    await page.keyboard.type('zzz');
    await page.keyboard.press('Escape');
    ok('Escape empties the search first', (await page.inputValue('.wk-in')) === '' && (await see('#marchbook')));
    await page.keyboard.press('Escape');
    ok('then closes the window', !(await see('#marchbook')));
    await end();
  }
  { // finger
    const { page, at, see, focus, end } = await stage('', true);
    await page.waitForTimeout(250);
    await page.tap('[data-menu]');
    ok('the menu opens the drawer, with the focus in it', (await see('.mb-nav')) && (await focus()).startsWith('wk-nl'), await focus());
    await page.waitForTimeout(250);
    await page.touchscreen.tap(370, 500);
    await page.waitForTimeout(250);
    ok('a tap beside it closes it', !(await see('.mb-nav')));
    await page.tap('[data-menu]');
    await page.waitForTimeout(250);
    await page.tap('.mb-nav [data-go="list.beasts"]');
    await page.waitForTimeout(250);
    ok('a tap in it opens the list and closes it', (await at()) === 'list.beasts' && !(await see('.mb-nav')), await at());
    await page.tap('.wk-open-find');
    ok('the search is a sheet with something on it', await see('.wk-hits .wk-hit'));
    await page.tap('[data-close]');
    ok('its cross closes the sheet, not the book', (await see('#marchbook')) && !(await see('.wk-in')));
    await page.goBack().catch(() => {});
    await page.waitForTimeout(250);
    ok('the phone goes one page back', (await see('#marchbook')) && (await at()) === '', await at());
    await page.goBack().catch(() => {});
    await page.waitForTimeout(250);
    ok('and from the main page out of the book', !(await see('#marchbook')));
    await end();
  }
  { // how long
    const { page, end } = await stage('full');
    const ms = await page.evaluate(() => {
      const b = window.book, box = document.querySelector('.wk-in'), out = {};
      const time = (n, f) => { let worst = 0; for (let i = 0; i < 12; i++) { const t = performance.now(); f(i); document.querySelector('.mb-page').offsetHeight; if (i > 1) worst = Math.max(worst, performance.now() - t); } out[n] = +worst.toFixed(1); };
      time('open', () => (b.close(), b.open()));
      time('page', (i) => b.go({ id: i % 2 ? 'beast.wolf' : 'list.making.forge' }));
      box.focus();
      time('letter', (i) => { box.value = 'filler 12'.slice(0, 1 + (i % 9)); box.dispatchEvent(new Event('input', { bubbles: true })); });
      time('redraw', () => ((b.asked = 0), b.render()));
      return out;
    });
    console.log(`ms, the longest of ten: ${JSON.stringify(ms)}`);
    ok('nothing waits: each under a frame at 30 a second', Object.values(ms).every((x) => x < 33), ms);
    await end();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(bad ? 1 : 0);
