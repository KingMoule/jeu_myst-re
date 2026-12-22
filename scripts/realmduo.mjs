// The launch rehearsal: two players on the server's realm at once, each by their plain invite link (no `?realm=`).
// Needs a running server with its realm on (never the owner's: a spare port and a scratch data folder) and two keys.
// Both join, stand side by side, one walks and the other must see it; then what each page knows of the adventurers,
// the services in reach, the windows, the bytes a second, and shots in 3D, classic 2D and on a phone.
//   node scripts/realmduo.mjs --url http://127.0.0.1:8899 --a hm1_... --b hm1_... [--out shots/duo]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const url = opt('url', 'http://127.0.0.1:8899').replace(/\/+$/, '');
const out = resolve(opt('out', 'shots/duo'));
const keys = { A: opt('a', ''), B: opt('b', '') };
if (!keys.A || !keys.B) throw new Error('--a <invite key> and --b <invite key> are required');
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const errors = [];

let browser;
for (const t of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
  try {
    browser = await chromium.launch({ headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-webgl'], ...t });
    break;
  } catch {}
}
if (!browser) throw new Error('No Chromium found');
const shot = (page, name) => page.screenshot({ path: resolve(out, `${name}.png`) }).then(() => console.log(`shot ${name}.png`));

async function open(who, query = '', viewport = { width: 1280, height: 720 }, mobile = false) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${who}${query}] ${e.stack || e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${who}${query}] ${m.text()}`));
  await page.goto(`${url}/${query}#k=${keys[who]}`);
  const ready = () => window.__realmClient?.view?.snaps >= 1 && window.__game && window.__renderer;
  await page.waitForFunction(() => document.querySelector('#nm') || (window.__realmClient?.view?.snaps >= 1 && window.__game), null, { timeout: 90_000 });
  if (await page.$('#nm')) {
    await page.fill('#nm', who === 'A' ? 'Tamsin' : 'Orrick');
    await page.click('#go');
  }
  await page.waitForFunction(ready, null, { timeout: 90_000 });
  await sleep(1500);
  await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));
  return { ctx, page };
}

const know = (page) =>
  page.evaluate(() => {
    const g = window.__game;
    const p = g.p;
    const near = g.s.agents.filter((a) => a.online && a.x >= 0 && Math.hypot(a.x - p.x, a.y - p.y) < 30);
    return {
      at: [p.x, p.y].map((v) => +v.toFixed(1)),
      place: g.world.placeName?.(p.x, p.y),
      adventurers: g.s.agents.length,
      online: g.s.agents.filter((a) => a.online).length,
      near: near.length,
      doing: near.slice(0, 6).map((a) => `${a.name}: ${a.task?.kind}`),
      stations: g.world.stations.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) < 40).map((s) => s.id),
      goal: document.querySelector('#goal, .goal')?.textContent?.trim().slice(0, 120),
      kB: Math.round(window.__realmClient.bytesIn / 1024),
    };
  });

const a = await open('A');
const b = await open('B');
await shot(a.page, 'a-joined');
console.log('A', JSON.stringify(await know(a.page)));
console.log('B', JSON.stringify(await know(b.page)));

// B walks a few steps, then back; A looks
const step = (page, dx, dy) =>
  page.evaluate(
    ([dx, dy]) => {
      const g = window.__game;
      for (let r = 0; r < 6; r++)
        for (const [ox, oy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
          const x = Math.floor(g.p.x + dx + ox);
          const y = Math.floor(g.p.y + dy + oy);
          if (g.world.walkable(x, y) && !g.world.nodeOn(x, y)) return g.clickWorld(x + 0.5, y + 0.5), [x, y];
        }
      return null;
    },
    [dx, dy],
  );
console.log('B walks to', JSON.stringify(await step(b.page, 5, 2)));
await sleep(1200);
await shot(a.page, 'a-sees-b-walk');
await sleep(4000);
await shot(a.page, 'a-sees-b');
await shot(b.page, 'b-sees-a');

const t0 = Date.now();
const b0 = await Promise.all([a, b].map((c) => c.page.evaluate(() => window.__realmClient.bytesIn)));
await sleep(60_000);
const b1 = await Promise.all([a, b].map((c) => c.page.evaluate(() => window.__realmClient.bytesIn)));
console.log('kB/s', b1.map((v, i) => ((v - b0[i]) / 1024 / ((Date.now() - t0) / 1000)).toFixed(1)).join(' '));
console.log('A', JSON.stringify(await know(a.page)));
console.log('chat', JSON.stringify(await a.page.evaluate(() => [...document.querySelectorAll('#chat .line, #chat-log > *, .chat-line')].slice(-14).map((e) => e.textContent.trim().slice(0, 130)))));
await shot(a.page, 'a-minute');
await a.ctx.close();
await sleep(1500);

const c = await open('A', '?2d');
await sleep(3000);
await shot(c.page, 'a-2d');
await c.ctx.close();
await sleep(1500);
const d = await open('A', '', { width: 390, height: 844 }, true);
await sleep(4000);
await shot(d.page, 'a-phone');
await d.ctx.close();
await b.ctx.close();
await browser.close();
console.log(errors.length ? `PAGE ERRORS ${errors.length}\n${errors.slice(0, 12).join('\n')}` : 'no page error');
process.exit(errors.length ? 1 : 0);
