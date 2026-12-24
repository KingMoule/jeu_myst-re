// Profile the running game's frame (local sessions with a GPU): headless Chrome, a staged scene, the CDP CPU profiler.
// Usage: npm run prof -- [--cpu 4] [--zoom 1.25] [--secs 6] [--warm 2.5] [--scene town|wild|wood|night|fight|busy|crowd] [--top 30] [--2d] [--who fnName]
// --who: also print who calls fnName (callers' chains, weighted by fnName's samples). An anonymous function: --who "(anon):file.ts:line"
// with the line the table shows.
// Prints the smoothed frame stats (window.__perf) and the functions with the most self time while it ran.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const secs = +opt('secs', '6');
const scene = opt('scene', 'town');
const top = +opt('top', '30');
const who = opt('who', '');
const classic = args.includes('--2d');
const warm = +opt('warm', '2.5');
const zoom = opt('zoom', '');
// --cpu 4: slow the page's CPU down 4× (CDP throttling), roughly a mid laptop next to a fast desktop
const cpu = +opt('cpu', '1');

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const flags = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-webgl'];
let browser;
for (const t of [process.env.SHOT_CHANNEL && { channel: process.env.SHOT_CHANNEL }, {}, { channel: 'chrome' }, { channel: 'msedge' }].filter(Boolean)) {
  try {
    browser = await chromium.launch({ headless: true, args: flags, ...t });
    break;
  } catch {}
}
if (!browser) throw new Error('No Chromium found');
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url + (classic ? '?2d' : ''));
  await page.waitForSelector('#nm', { timeout: 30000 });
  await page.click('#nm');
  await page.keyboard.type('Profbot', { delay: 15 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  await page.evaluate(([scene, zoomTo]) => {
    const g = window.__game;
    const R = window.__renderer;
    g.invuln = 1e9;
    for (const b of document.querySelectorAll('button')) if (/^(Got it|Continue|OK)$/.test(b.textContent || '')) b.click();
    if (scene === 'wild' || scene === 'night') (g.p.x = 100.5), (g.p.y = 128.5);
    if (scene === 'busy') {
      // the market square with every adventurer online, the way a full realm looks
      for (const a of g.s.agents) (a.online = true), (a.x = 96 + Math.random() * 8), (a.y = 96 + Math.random() * 8);
    }
    if (scene === 'crowd') {
      // Scale 4: a realm of 300 adventurers all online, spread 20 tiles around the player in the market square
      while (g.s.agents.length < 300) g.sim.addAgent(1 + (g.s.agents.length % 60), true);
      (g.p.x = 100.5), (g.p.y = 100.5);
      for (const a of g.s.agents) (a.online = true), (a.x = 80 + Math.random() * 40), (a.y = 80 + Math.random() * 40);
    }
    if (scene === 'night' || scene === 'fight') R.dayOverride = 0.8;
    if (scene === 'fight') {
      // the player at blows in the dark with ten beasts that neither fall nor hurt
      (g.p.x = 100.5), (g.p.y = 128.5);
      const defs = [...new Map(g.monsters.filter((m) => !m.boss).map((m) => [m.def.name, m.def])).values()].slice(0, 5);
      g.monsters.length = 0;
      for (let i = 0; i < 10; i++) {
        const m = g.spawnLoose(defs[i % defs.length], 1, 100.5 + Math.cos(i * 0.63) * 2, 128.5 + Math.sin(i * 0.63) * 2);
        (m.hp = m.maxHp = 1e12), (m.dmg = 0), (m.target = 'player');
      }
      window.__fight = setInterval(() => {
        const m = g.monsters[0];
        if (m && g.action?.type !== 'attack') g.clickWorld(m.x, m.y);
        for (const x of g.monsters) if (!x.target) x.target = 'player';
      }, 200);
    }
    if (scene === 'wood') {
      // the thickest wood of the map near the town, the whole of it on screen
      const W = g.world, near = (x, y) => W.nodes.reduce((n, o) => n + (Math.abs(o.x - x) < 16 && Math.abs(o.y - y) < 10 ? 1 : 0), 0);
      const best = W.nodes.map((o) => [near(o.x, o.y), o.x, o.y]).sort((a, b) => b[0] - a[0])[0];
      (g.p.x = best[1] + 0.5), (g.p.y = best[2] + 1.5);
    }
    if (zoomTo) R.zoom = +zoomTo;
    g.path = [];
  }, [scene, zoom]);
  await page.waitForTimeout(warm * 1000);
  const cdp = await ctx.newCDPSession(page);
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await page.waitForTimeout(secs * 1000);
  const { profile } = await cdp.send('Profiler.stop');
  const perf = await page.evaluate(() => {
    const p = window.__perf;
    const s = window.__renderer.three?.stats?.();
    return { fps: p.fps.toFixed(1), frame: p.frame.toFixed(2), update: p.update.toFixed(2), render: p.render.toFixed(2), ui: p.ui.toFixed(2), worst: p.worst.toFixed(1), three: s, labels: window.__renderer.labelStats, online: window.__game.s.agents.filter((a) => a.online).length, monsters: window.__game.monsters.length };
  });
  console.log('perf', JSON.stringify(perf));
  // self time per function (sample counts x interval)
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const dt = profile.timeDeltas;
  for (let i = 0; i < profile.samples.length; i++) {
    const n = byId.get(profile.samples[i]);
    const cf = n.callFrame;
    const file = (cf.url || '').replace(/^.*\/src\//, 'src/').replace(/\?.*$/, '');
    const key = `${cf.functionName || '(anon)'} ${file ? file + ':' + (cf.lineNumber + 1) : ''}`.trim();
    self.set(key, (self.get(key) || 0) + (dt[i] || 0));
  }
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  const rows = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, top);
  for (const [k, v] of rows) console.log(`${((100 * v) / total).toFixed(1).padStart(5)}%  ${(v / 1000 / secs).toFixed(2).padStart(6)} ms/s  ${k}`);
  if (who) {
    // callers of `who`: up to 4 frames above it, weighted by the samples inside it (self and children)
    const parent = new Map();
    for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
    const inside = new Map();
    for (let i = 0; i < profile.samples.length; i++) {
      let id = profile.samples[i];
      let hit = null;
      while (id !== undefined) {
        const n = byId.get(id);
        const cf0 = n.callFrame;
        if (cf0.functionName === who || `${cf0.functionName || '(anon)'}:${cf0.url.replace(/^.*\//, '').replace(/\?.*$/, '')}:${cf0.lineNumber + 1}` === who) hit = n;
        id = parent.get(id);
      }
      if (!hit) continue;
      const chain = [];
      for (let id2 = parent.get(hit.id); id2 !== undefined && chain.length < 4; id2 = parent.get(id2)) {
        const cf = byId.get(id2).callFrame;
        chain.push(`${cf.functionName || '(anon)'}:${cf.lineNumber + 1}`);
      }
      const k = chain.join(' < ');
      inside.set(k, (inside.get(k) || 0) + (dt[i] || 0));
    }
    console.log(`callers of ${who}:`);
    for (const [k, v] of [...inside.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${(v / 1000 / secs).toFixed(2).padStart(6)} ms/s  ${k}`);
  }
  if (errors.length) console.log('page errors:\n' + errors.join('\n'));
} finally {
  await browser.close();
  await server.close();
}
