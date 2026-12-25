// What the windows cost: each opened several times in a still page (script, style and layout, painting), what it leaves on
// the page, then the frame with three windows open.
// Usage: node scripts/menucost.mjs [--root C:/dev/other-tree] [--only bags,skills] [--times 5] [--cpu 1] [--frames 6] [--port 5197] [--eval "js"] [--why [--selectors]] [--threads] [--open bags,skills]
// --eval runs in the page before the first opening: drop a rule, take a sheet away, and see what it cost.
// --why lists each style pass of an opening and who asked for it; --selectors, the css selectors that take the longest to
// match (the times beside it are then far too high: use it apart).
// --threads tells what each thread of the browser does in a frame (tracing costs a little: compare it with itself only);
// --open, the windows that stand open for it.
// --root measures another checkout with this script: the version before, for instance. Frame times need both browser seats.
import { tmpdir } from 'node:os';
import { basename, resolve } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { stageUi, UI_SCENES } from './lib/uiscenes.mjs';

const args = process.argv.slice(2), opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const root = resolve(opt('root', '.')), only = opt('only', '').split(',').filter(Boolean), times = +opt('times', '5'), cpu = +opt('cpu', '1'), frames = +opt('frames', '6'), why = args.includes('--why');
const THREE = opt('open', 'skills,station-market,bags').split(',');
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1] ?? 0, ms = (n) => n.toFixed(1).padStart(6);
const PARTS = { UpdateLayoutTree: 'style', Layout: 'layout', PrePaint: 'paint', Paint: 'paint', Layerize: 'paint', Commit: 'paint' };

process.chdir(root);
// (a cache of its own: the other checkout is only read; no watch: a file saved meanwhile does not reload the page)
const server = await createServer({ root, cacheDir: resolve(tmpdir(), 'hm-menucost-' + basename(root)), server: { port: +opt('port', '5197'), hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await launch(['--enable-precise-memory-info']);
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // (held: the game's own frames stop, so that what is measured is the window alone)
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window), kept = [];
    window.requestAnimationFrame = (f) => (window.__hold ? kept.push(f) : raf(f));
    window.__still = (on) => { window.__hold = on; if (!on) for (const f of kept.splice(0)) raf(f); };
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('#nm', { timeout: 60000 });
  await page.click('#nm');
  await page.keyboard.type('Costbot', { delay: 15 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game && window.__ui, null, { timeout: 60000 }).catch((e) => { throw new Error(`the game does not start: ${errors.join(' | ') || e.message}`); });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { window.__game.invuln = 1e9; for (const b of document.querySelectorAll('button')) if (/^(Got it|Continue|OK)$/.test(b.textContent || '')) b.click(); });
  await stageUi(page, true);
  await page.waitForTimeout(500);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const memory = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    return { heap: m.JSHeapUsedSize / 1048576, nodes: m.Nodes };
  };
  console.log(`${root}  cpu ${cpu}x  ${times} openings each, medians in ms (first opening in brackets)`);
  console.log('window               script  style layout  paint | drawn, 1st frame | frames after it | raster | svg elements, KB');
  if (opt('eval', '')) console.log('eval:', await page.evaluate((code) => (0, eval)(code), opt('eval', '')));
  await page.evaluate(() => window.__still(true));
  const before = await memory();
  for (const [name, open] of UI_SCENES.filter(([n, , extra]) => (only.length ? only.includes(n) : !extra))) {
    const runs = [];
    let svg = [0, 0], picks = new Map(), passes = [];
    for (let i = 0; i < times; i++) {
      await page.evaluate(() => { window.__stage.reset(); window.__ui.update(1); });
      await page.waitForTimeout(150);
      await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing', ...(why ? ['disabled-by-default-devtools.timeline.stack', ...(args.includes('--selectors') ? ['disabled-by-default-blink.debug'] : [])] : [])] });
      // (as in a frame of the game: the key opens it, the interface's turn writes it)
      await page.evaluate((code) => new Promise((done) => {
        window.__still(false);
        requestAnimationFrame(() => { performance.mark('cost-from'); (0, eval)(code); window.__ui.update(1); performance.mark('cost-to'); done(); });
        window.__still(true);
      }), open);
      await page.waitForTimeout(350);
      svg = await page.evaluate(() => { const s = [...document.querySelectorAll('.cut-sheet, .cut-block')].filter((e) => e.getBoundingClientRect().width); return [s.reduce((n, e) => n + e.querySelectorAll('*').length, 0), s.reduce((n, e) => n + e.outerHTML.length, 0) / 1024]; });
      const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents, mark = (n) => ev.find((e) => e.name === n), from = mark('cost-from'), to = mark('cost-to');
      const main = ev.filter((e) => e.ph === 'X' && e.pid === from.pid && e.tid === from.tid && e.ts >= from.ts), end = Math.min(...main.filter((e) => e.name === 'Commit' && e.ts >= to.ts).map((e) => e.ts + e.dur));
      const sum = { script: (to.ts - from.ts) / 1000, style: 0, layout: 0, paint: 0, raster: 0, after: 0, frames: 0 };
      for (const e of main) {
        const part = PARTS[e.name];
        if (!part) continue;
        if (e.ts > end) { sum.after += e.dur / 1000; if (e.name === 'Commit') sum.frames++; continue; }
        sum[part] += e.dur / 1000;
        if (e.ts < to.ts) sum.script -= e.dur / 1000; // (style and layout that the script asked for)
      }
      for (const e of ev) if (e.ph === 'X' && e.name === 'RasterTask' && e.ts >= from.ts) sum.raster += e.dur / 1000;
      runs.push(sum);
      if (why) {
        passes = main.filter((e) => e.name === 'UpdateLayoutTree' && e.ts <= end).map((e) => `${(e.dur / 1000).toFixed(1)} ms for ${e.args?.elementCount ?? '?'} elements${e.ts < to.ts ? '  asked by ' + (e.args?.beginData?.stackTrace ?? e.args?.stackTrace ?? []).slice(0, 5).map((f) => `${f.functionName || '-'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber}`).join(' < ') : ''}`);
        for (const e of main) if (e.name === 'SelectorStats' && e.ts <= end + 1000) for (const t of e.args.selector_stats?.selector_timings ?? []) { const k = picks.get(t.selector) ?? { us: 0, tries: 0, hits: 0 }; k.us += (t['elapsed (us)'] ?? 0) / times; k.tries += (t.match_attempts ?? 0) / times; k.hits += (t.match_count ?? 0) / times; picks.set(t.selector, k); }
      }
    }
    const m = (k) => med(runs.map((r) => r[k])), draw = (r) => r.style + r.layout + r.paint;
    console.log(`${name.padEnd(20)} ${ms(m('script'))} ${ms(m('style'))} ${ms(m('layout'))} ${ms(m('paint'))} | ${ms(med(runs.map(draw)))} (${ms(draw(runs[0]))}) | ${ms(m('after'))} in ${String(m('frames')).padStart(2)} | ${ms(m('raster'))} | ${svg[0]}, ${svg[1].toFixed(1)}`);
    if (why) {
      console.log('  style passes, last opening:\n    ' + passes.join('\n    '));
      for (const [sel, k] of [...picks].sort((a, b) => b[1].us - a[1].us).slice(0, 14)) console.log(`  ${(k.us / 1000).toFixed(2).padStart(6)} ms  ${String(Math.round(k.tries)).padStart(6)} tries ${String(Math.round(k.hits)).padStart(5)} hits  ${sel.slice(0, 150)}`);
    }
  }
  await page.evaluate(() => window.__stage.reset());
  const after = await memory();
  console.log(`page after all of them: heap ${before.heap.toFixed(1)} -> ${after.heap.toFixed(1)} MB, nodes ${before.nodes} -> ${after.nodes}`);
  if (frames) {
    await page.evaluate(() => window.__still(false));
    const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const time = async (label) => {
      await page.waitForTimeout(2500);
      if (args.includes('--threads')) {
        // (each event less what runs inside it, by thread and name: the page's process and the GPU's)
        await browser.startTracing(page, { categories: ['devtools.timeline', 'cc', 'viz', 'gpu', 'toplevel', 'disabled-by-default-devtools.timeline'] });
        await page.waitForTimeout(3000);
        const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents, sum = new Map(), names = new Map();
        for (const e of ev) if (e.name === 'thread_name') names.set(e.pid + ':' + e.tid, e.args.name.replace(/ThreadPoolForegroundWorker|CompositorTileWorker\d*/, 'raster'));
        const by = new Map();
        for (const e of ev) if (e.ph === 'X') { const k = e.pid + ':' + e.tid; (by.get(k) ?? by.set(k, []).get(k)).push(e); }
        for (const [k, list] of by) {
          const stack = [];
          for (const e of list.sort((a, b) => a.ts - b.ts || b.dur - a.dur)) {
            while (stack.length && stack.at(-1).end <= e.ts) stack.pop();
            const add = (n, us) => { const key = `${names.get(k)} | ${n}`; sum.set(key, (sum.get(key) ?? 0) + us); };
            if (stack.length) add(stack.at(-1).name, -(e.dur ?? 0));
            add(e.name, e.dur ?? 0);
            stack.push({ name: e.name, end: e.ts + (e.dur ?? 0) });
          }
        }
        const drawn = ev.filter((e) => e.name === 'Commit').length || 1;
        console.log(`${label}: ${drawn} commits, ms per commit`);
        for (const [n, us] of [...sum].sort((a, b) => b[1] - a[1]).slice(0, 26)) console.log(`  ${(us / 1000 / drawn).toFixed(2).padStart(7)}  ${n}`);
      }
      const m0 = await metrics();
      const gaps = await page.evaluate((secs) => new Promise((done) => {
        const gaps = [], t0 = performance.now(); let last = t0;
        const step = (t) => { gaps.push(t - last); last = t; t - t0 < secs * 1000 ? requestAnimationFrame(step) : done(gaps); };
        requestAnimationFrame(step);
      }), frames);
      const m1 = await metrics(), n = gaps.length, s = gaps.slice(2).sort((a, b) => a - b), q = (p) => s[Math.floor((s.length - 1) * p)].toFixed(1), per = (k) => (((m1[k] - m0[k]) * 1000) / n).toFixed(2);
      console.log(`${label}: ${n} frames, gap median ${q(0.5)} p95 ${q(0.95)} p99 ${q(0.99)} ms; per frame, main thread ${per('TaskDuration')} ms (script ${per('ScriptDuration')}, style ${per('RecalcStyleDuration')}, layout ${per('LayoutDuration')}); heap ${(m1.JSHeapUsedSize / 1048576).toFixed(0)} MB`);
    };
    await time('frame, nothing open ');
    const shown = await page.evaluate((codes) => { for (const c of codes) (0, eval)(c); return [...document.querySelectorAll('.panel.open')].map((e) => e.id); }, THREE.map((n) => UI_SCENES.find(([s]) => s === n)[1]));
    await time(`frame, open: ${shown.join(' + ')}`);
  }
  if (errors.length) console.log('page errors:', errors.slice(0, 5));
} finally { await browser.close(); await server.close(); }
