// Screenshots of the running game, for visual QA (a cloud session has no screen: take shots, then Read the PNGs).
// Usage: npm run shot -- [--views town,night,wild,panels,mobile,classic] [--eval "<js run in the page>"] [--out shots]
//   --eval: set up any state through window.__game / window.__renderer, then a `custom.png` is taken
//   (and `custom-mobile.png` too when the mobile view is in the set). What it returns (or resolves to) is printed
//   as JSON: handy for measurements (e.g. draw calls: window.__renderer.three.stats()).
// Needs a Chromium: an installed Chrome/Edge works, else `npx playwright-core install --with-deps chromium`.
// Each run starts a fresh character in a fresh browser profile (nothing touches anyone's save).
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const views = opt('views', 'town,night,wild,panels,mobile,classic').split(',');
const out = resolve(opt('out', 'shots'));
const evalJs = opt('eval', '');
mkdirSync(out, { recursive: true });

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];

async function launch() {
  const flags = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-webgl'];
  const tries = [process.env.SHOT_CHANNEL && { channel: process.env.SHOT_CHANNEL }, {}, { channel: 'chrome' }, { channel: 'msedge' }, { channel: 'chromium' }].filter(Boolean);
  for (const t of tries) {
    try {
      return await chromium.launch({ headless: true, args: flags, ...t });
    } catch {}
  }
  throw new Error('No Chromium found. Run: npx playwright-core install --with-deps chromium');
}

const browser = await launch();
const errors = [];
const shots = [];

async function openGame({ width = 1280, height = 720, query = '', mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${query || 'page'}] ${e.stack || e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${query || 'console'}] ${m.text()}`));
  await page.goto(url + query);
  await page.waitForSelector('#nm', { timeout: 30000 });
  await page.click('#nm');
  await page.keyboard.type('Shotbot', { delay: 15 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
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
    const m = await openGame({ width: 390, height: 844, mobile: true });
    await shot(m.page, 'mobile');
    if (evalJs) {
      // the same staged scene on a phone
      await m.page.evaluate(evalJs);
      await m.page.waitForTimeout(2500);
      await shot(m.page, 'custom-mobile');
    }
  }
  if (views.includes('classic')) {
    const c = await openGame({ query: '?2d' });
    await shot(c.page, 'classic-2d');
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
  console.log('Page errors:');
  for (const e of [...new Set(errors)]) console.log('  ' + e);
} else console.log('No page errors.');
