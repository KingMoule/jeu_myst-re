// Screenshots of the running game, for visual QA (a cloud session has no screen: take shots, then Read the PNGs).
// Usage: npm run shot -- [--views town,night,wild,panels,book,mobile,classic,ui,kit] [--eval "<js run in the page>"] [--out shots]
//   [--query "?realm=big"] (a query every page opens with; the classic view adds `2d` to it: the R1.5 dev realm)
//   [--size 1366x640] (the desktop's window; that one is a short laptop)
//   [--phone 360] or 844x390, on its side (phone viewport width for the mobile / ui-m views; default 390, 360 = the narrowest common phone)
//   book: the Marchbook's main page as a newcomer has it, then five of its pages with a hunter's record, on desktop (`book-*.png`) and
//     phone (`book-m-*.png`); --pages beast.wolf,list.places: these pages instead
//   ui (not in the default set): every panel, station window and modal, on desktop (`ui-*.png`) and phone
//   (`ui-m-*.png`), with a few items in the bags. Use it for UI/UX polish (compare before/after).
//   kit (not in the default set): every piece of the interface kit in every state, on one sheet, desktop and phone
//     (`kit.png`, `kit-m.png`; src/ui/kit/sheet.ts, docs/design/look2-ui.md)
//   --rich: the ui view with a veteran's character (full bags, skills in the forties): long lists, every rarity
//   --only bags,station-forge: the ui view with those scenes alone
//   --eval: (js, or @file for a longer one) set up any state through window.__game / window.__renderer, then a `custom.png` is taken (and
//     `custom-mobile.png` / `custom-2d.png` with the mobile / classic views)
//   (and `custom-mobile.png` too when the mobile view is in the set). What it returns (or resolves to) is printed
//   as JSON: handy for measurements (e.g. draw calls: window.__renderer.three.stats()).
// Needs a Chromium: an installed Chrome/Edge works, else `npx playwright-core install --with-deps chromium`.
// Each run starts a fresh character in a fresh browser profile (nothing touches anyone's save).
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { BOOK_PAGES, faults, openPage, stageBook } from './lib/bookscenes.mjs';
import { stageUi, UI_SCENES } from './lib/uiscenes.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const views = opt('views', 'town,night,wild,panels,book,mobile,classic').split(',');
const out = resolve(opt('out', 'shots'));
const evalArg = opt('eval', '');
const evalJs = evalArg.startsWith('@') ? readFileSync(evalArg.slice(1), 'utf8') : evalArg;
const rich = args.includes('--rich');
const pages = opt('pages', '').split(',').filter(Boolean).map((id) => [id, id === 'home' ? '' : id]);
const only = opt('only', '').split(',').filter(Boolean);
const [phoneW, phoneH] = opt('phone', '390x844').split('x').map(Number).map((n, i) => n || [390, 844][i]);
// (a short laptop: --size 1366x640)
const [deskW, deskH] = opt('size', '1280x720').split('x').map(Number);
const baseQuery = opt('query', '').replace(/^\?/, '');
/** The page's query: the run's own (`--query`) and the view's (`?2d`). */
const withBase = (q) => {
  const parts = [baseQuery, q.replace(/^\?/, '')].filter(Boolean);
  return parts.length ? '?' + parts.join('&') : '';
};
mkdirSync(out, { recursive: true });

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];

const browser = await launch();
const errors = [];
const shots = [];

async function openGame({ width = deskW, height = deskH, query = '', mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${query || 'page'}] ${e.stack || e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${query || 'console'}] ${m.text()}`));
  await page.goto(url + withBase(query));
  await page.waitForSelector('#nm', { timeout: 30000 });
  await page.click('#nm');
  await page.keyboard.type('Shotbot', { delay: 15 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  // the first 3D frame can take ten seconds on a busy machine: a shot before it shows a blank world
  await page
    .waitForFunction(() => !window.__renderer.three || window.__renderer.three.stats().calls > 0, null, { timeout: 30000 })
    .catch(() => errors.push(`[${query || 'page'}] no 3D frame drawn after 30 s`));
  await page.waitForTimeout(1500);
  await dismiss(page);
  await page.waitForTimeout(2500);
  return { ctx, page };
}

async function dismiss(page) {
  for (let i = 0; i < 4; i++) {
    const b = page.locator('button:visible', { hasText: /^(Got it|Continue|OK)$/ });
    if (!(await b.count())) break;
    await b.first().click();
    await page.waitForTimeout(300);
  }
}

async function shot(page, name) {
  const file = resolve(out, `${name}.png`);
  await page.screenshot({ path: file });
  shots.push(file);
}

async function shootUi(page, prefix) {
  await stageUi(page, rich);
  for (const [name, js, asked] of UI_SCENES) {
    if (only.length ? !only.includes(name) : asked) continue;
    try {
      await page.evaluate(js);
    } catch (e) {
      errors.push(`[ui ${name}] ${e.message || e}`);
    }
    await page.waitForTimeout(700);
    if (!name.startsWith('tip-')) await page.mouse.move(2, 2);
    await shot(page, `${prefix}-${name}`);
    await page.evaluate(() => window.__stage.reset());
    await page.waitForTimeout(150);
  }
}

async function shootBook(page, prefix, phone) {
  if (!pages.length) {
    await openPage(page, '');
    await shot(page, `${prefix}-newcomer`);
  }
  await stageBook(page);
  for (const [name, id] of pages.length ? pages : BOOK_PAGES) {
    await openPage(page, id);
    if (id && (await page.evaluate(() => window.__ui.marchbook.at)) !== id) errors.push(`[book ${name}] no such page`);
    await shot(page, `${prefix}-${name}`);
    for (const f of await faults(page, phone)) errors.push(`[${prefix}-${name}] ${f}`);
  }
  await page.evaluate(() => window.__ui.closeAll());
}

try {
  const { page } = await openGame();
  if (views.includes('town')) await shot(page, 'town');
  if (views.includes('night')) {
    // the same place after dark (the day/night cycle pinned to deep night), then back to the clock
    await page.evaluate(() => (window.__renderer.dayOverride = 0.8));
    await page.waitForTimeout(800);
    await shot(page, 'night');
    await page.evaluate(() => (window.__renderer.dayOverride = null));
  }
  if (views.includes('panels')) {
    for (const [key, name] of [['c', 'panel-character'], ['b', 'panel-bags'], ['k', 'panel-skills'], ['r', 'panel-realm']]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(600);
      await shot(page, name);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
  }
  if (views.includes('wild')) {
    // walk-free trip: drop the character on open ground away from town
    await page.evaluate(() => {
      const g = window.__game;
      for (let r = 22; r < 60; r++)
        for (let a = 0; a < 16; a++) {
          const x = Math.floor(g.p.x + Math.cos(a * 0.39 + 0.3) * r);
          const y = Math.floor(g.p.y + Math.sin(a * 0.39 + 0.3) * r);
          if (g.world.walkable(x, y)) {
            g.p.x = x + 0.5;
            g.p.y = y + 0.5;
            g.path = [];
            return;
          }
        }
    });
    await page.waitForTimeout(5000);
    await shot(page, 'wild');
  }
  if (evalJs) {
    const r = await page.evaluate(evalJs);
    if (r !== undefined) console.log('eval: ' + JSON.stringify(r, null, 1));
    await page.waitForTimeout(2500);
    await shot(page, 'custom');
  }
  if (views.includes('mobile')) {
    const m = await openGame({ width: phoneW, height: phoneH ?? 844, mobile: true });
    await shot(m.page, 'mobile');
    if (evalJs) {
      // the same staged scene on a phone
      const r = await m.page.evaluate(evalJs);
      if (r !== undefined) console.log('eval-mobile: ' + JSON.stringify(r));
      await m.page.waitForTimeout(2500);
      await shot(m.page, 'custom-mobile');
    }
  }
  if (views.includes('book')) {
    // (a character of its own: the record it is given would show in the other views)
    const d = await openGame();
    await shootBook(d.page, 'book', false);
    await d.ctx.close();
    const m = await openGame({ width: phoneW, height: phoneH ?? 844, mobile: true });
    await shootBook(m.page, 'book-m', true);
    await m.ctx.close();
  }
  if (views.includes('kit')) {
    const sheet = async (p, name) => {
      await p.evaluate(async () => (await import('/src/ui/kit/sheet.ts')).showSheet());
      await p.waitForTimeout(300);
      await p.screenshot({ path: resolve(out, `${name}.png`) });
      shots.push(resolve(out, `${name}.png`));
      await p.evaluate(() => document.getElementById('kitsheet').remove());
    };
    await sheet(page, 'kit');
    const m = await openGame({ width: phoneW, height: 1400, mobile: true });
    await sheet(m.page, 'kit-m');
  }
  if (views.includes('ui')) {
    await shootUi(page, 'ui');
    const m = await openGame({ width: phoneW, height: phoneH ?? 844, mobile: true });
    await shootUi(m.page, 'ui-m');
  }
  if (views.includes('classic')) {
    const c = await openGame({ query: '?2d' });
    await shot(c.page, 'classic-2d');
    if (evalJs) {
      // the same staged scene in classic 2D
      const r = await c.page.evaluate(evalJs);
      if (r !== undefined) console.log('eval-2d: ' + JSON.stringify(r, null, 1));
      await c.page.waitForTimeout(1500);
      await shot(c.page, 'custom-2d');
      await c.page.evaluate(() => (window.__renderer.dayOverride = null));
    }
    if (views.includes('night')) {
      // classic 2D after dark: the night tint, with lamps and windows shining through it
      await c.page.evaluate(() => (window.__renderer.dayOverride = 0.8));
      await c.page.waitForTimeout(1500);
      await shot(c.page, 'classic-2d-night');
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log('Screenshots (open them with the Read tool):');
for (const f of shots) console.log('  ' + f);
if (errors.length) {
  process.exitCode = 1;
  console.log('Page errors:');
  for (const e of [...new Set(errors)]) console.log('  ' + e);
} else console.log('No page errors.');
