// Pictures of the Marchbook on its fixtures (stage.ts), without the game.
// Usage: bash scripts/slot.sh --browser node scripts/wikistage/shot.mjs [--out <dir>] [--only home-1280,page-390] [--q "at=beast.wolf" --size 1280x720 [--phone]]
//   --q: one picture of that query, `q.png`. Page errors, sideways scroll, small targets and small print on a phone are printed; exit 1 on an error.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launch } from '../browser.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const out = resolve(opt('out', 'shots/wiki'));
const only = opt('only', '').split(',').filter(Boolean);
mkdirSync(out, { recursive: true });

const DESK = [[1280, 720], [1600, 900]], PHONE = [[390, 844]];
let scenes = [];
const add = (name, query, sizes, more = {}) => sizes.forEach(([w, h]) => scenes.push({ name: `${name}-${w}`, query, w, h, ...more }));
add('home', '', DESK);
add('full', 'full', DESK);
add('list', 'at=list.making.forge', DESK);
add('page', 'at=beast.wolf', DESK);
add('good', 'at=item.bar_copper', DESK);
add('search', 'at=beast.wolf&type=co', DESK);
add('results', 'type=copper', [[1280, 720]], { keys: ['ArrowUp', 'Enter'] });
add('nothing', 'type=zzz', [[1280, 720]]);
add('new', 'new', [[1280, 720]]);
add('none', 'none', [[1280, 720]]);
add('missing', 'missing', [[1280, 720]]);
add('m-home', '', [...PHONE, [320, 568]], { phone: true });
add('m-full', 'full', PHONE, { phone: true });
add('m-nav', 'full', PHONE, { phone: true, tap: '[data-menu]' });
add('m-drawer', '', PHONE, { phone: true, tap: '[data-menu]' });
add('m-search', '', PHONE, { phone: true, tap: '[data-find]' });
add('m-typed', 'type=co', PHONE, { phone: true });
add('m-page', 'at=beast.wolf', PHONE, { phone: true });
add('m-list', 'at=list.making.forge', PHONE, { phone: true });
add('m-side', 'at=beast.wolf', [[844, 390]], { phone: true });
if (only.length) scenes = scenes.filter((s) => only.some((o) => s.name.startsWith(o)));
if (opt('q', null) !== null) {
  const [w, h] = opt('size', '1280x720').split('x').map(Number);
  scenes = [{ name: 'q', query: opt('q', ''), w, h, phone: args.includes('--phone') }];
}

const server = await createServer({ server: { port: Number(opt('port', 5231)) }, logLevel: 'error' });
await server.listen();
const base = `${server.resolvedUrls.local[0]}scripts/wikistage/index.html`;
const browser = await launch();
const errors = [];
try {
  for (const s of scenes) {
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1, isMobile: !!s.phone, hasTouch: !!s.phone });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${s.name}: ${e.stack || e}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${s.name}: ${m.text()}`));
    await page.goto(`${base}?${s.query}`);
    await page.waitForSelector('body[data-ready]', { timeout: 60000 });
    if (s.tap) await page.tap(s.tap);
    for (const k of s.keys ?? []) await page.keyboard.press(k);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/${s.name}.png` });
    const seen = await page.evaluate((phone) => {
      const root = document.querySelector('#marchbook, .bare');
      const all = [...root.querySelectorAll('*')].filter((e) => e.getClientRects().length);
      const say = (e) => `${e.tagName.toLowerCase()}.${e.className?.baseVal ?? e.className} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24)}"`;
      const side = all.filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX) && e.clientWidth).map(say);
      const small = phone ? all.filter((e) => e.matches('button, input, select, summary')).filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => `${say(e)} ${Math.round(e.getBoundingClientRect().height)}`) : [];
      const print = phone ? all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map(say) : [];
      return { side, small: [...new Set(small)].slice(0, 12), print: [...new Set(print)].slice(0, 12) };
    }, !!s.phone);
    console.log(s.name, JSON.stringify(seen));
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (errors.length) console.log(`${errors.length} errors\n${errors.join('\n')}`);
process.exit(errors.length ? 1 : 0);
