// Smoke-test the production build. Fresh contexts, fake clipboard, loopback preview only.
// node scripts/qa.mjs [--baseline reports/previous.json] [--quick | --stress]
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch } from './browser.mjs';
import { testBox } from './ferryqa.mjs';
import { testProfiles } from './profilesqa.mjs';
import { preview } from 'vite';

const args = process.argv.slice(2);
const base = args.indexOf('--baseline');
const prior = base < 0 ? null : JSON.parse(readFileSync(args[base + 1], 'utf8'));
const quick = args.includes('--quick');
const stress = args.includes('--stress');
if (quick && stress) throw Error('Phone stress checks need the full browser run. Omit --quick.');
const report = { version: JSON.parse(readFileSync('package.json', 'utf8')).version, cases: [], errors: [] };
mkdirSync('reports', { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 5196 }, logLevel: 'error' });
const url = server.resolvedUrls.local[0];
let browser;
try {
  browser = await launch();
  report.chromium = browser.version();
  for (const [name, width, height, mobile, flat] of [
    ['desktop', 1280, 720, false, false],
    ['phone', 360, 800, true, false],
    ['fallback', 1024, 768, false, true],
  ]) {
    if (quick && !flat) continue;
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage();
    const errors = report.errors;
    page.setDefaultTimeout(30000);
    page.on('pageerror', e => errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(name + ': ' + m.text().slice(0, 200)); });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async s => { window.qaCode = s; } } });
    });
    try {
      const start = Date.now();
      await page.goto(url + (flat ? '?2d' : ''));
      await page.fill('#nm', 'Labbot');
      await page.click('#go');
      await page.waitForFunction(() => window.__game && window.__renderer && window.__perf?.worst > 0);
      const bootMs = Date.now() - start;
      for (let i = 0; i < 4; i++) {
        const next = page.getByRole('button', { name: /^(Got it|Continue|OK)$/ }).first();
        if (!await next.isVisible()) break;
        await next.click();
      }
      await page.waitForFunction(() => window.__game.s.time > 0 && window.__perf.worst > 0);
      const metrics = await page.evaluate(async () => {
        const time = window.__game.s.time;
        const start = performance.now();
        for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
        const frameMs = (performance.now() - start) / 20;
        const canvas = document.querySelector('#game');
        const rect = canvas.getBoundingClientRect();
        return {
          frameMs: +frameMs.toFixed(2), advanced: window.__game.s.time > time,
          webgl: !!window.__renderer.three, full: rect.width >= innerWidth - 1 && rect.height >= innerHeight - 1,
        };
      });
      assert.equal(metrics.webgl, !flat, 'unexpected renderer');
      assert(metrics.advanced && metrics.full, 'stalled or undersized canvas');
      const png = await page.screenshot({ path: 'reports/' + name + '.png' });
      // Sample the centre of the composed image (WebGL + overlay), excluding most HUD elements.
      const colors = await page.evaluate(async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const c = document.createElement('canvas').getContext('2d');
        c.drawImage(image, image.width / 4, image.height / 4, image.width / 2, image.height / 2, 0, 0, 64, 64);
        return new Set(new Uint32Array(c.getImageData(0, 0, 64, 64).data.buffer)).size;
      }, png.toString('base64'));
      assert(colors >= 16, 'blank centre');
      const row = { name, width, height, bootMs, ...metrics, colors };
      const old = prior?.cases.find(x => x.name === name && x.width === width && x.height === height);
      if (old) row.deltaPct = Object.fromEntries(['bootMs', 'frameMs'].map(k => [k, Math.round(100 * (row[k] / old[k] - 1))]));
      report.cases.push(row);
      await testHud(page, mobile);
      await testProfiles(page, mobile);
      if (!quick) await testBox(page, mobile);
      if (mobile && stress) row.stress = await phoneStress(page);
      await page.evaluate(() => window.__ui.settings());
      await page.click('#exp');
      await page.waitForFunction(() => !!window.qaCode);
      await page.click('#imp');
      const ok = page.locator('.modal [data-ok]').last();
      await ok.scrollIntoViewIfNeeded();
      assert(await ok.evaluate(el => {
        const box = el.closest('.modal');
        const r = el.getBoundingClientRect();
        return box.scrollWidth <= box.clientWidth + 1 && r.left >= 0 && r.right <= innerWidth + 1 &&
          r.top >= 0 && r.bottom <= innerHeight + 1 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), 'dialog overflow or obstructed action');
      if (flat) await testRestore(page, ok);
      console.log(name, JSON.stringify(row));
    } catch (err) {
      errors.push(name + ': ' + err.message.slice(0, 500));
    } finally {
      await ctx.close();
    }
  }
  if (report.errors.length) {
    console.error(report.errors);
    process.exitCode = 1;
  }
} catch (err) {
  report.errors.push(err.message);
  throw err;
} finally {
  writeFileSync('reports/quality.json', JSON.stringify(report, null, 2) + '\n');
  await browser?.close();
  await server.close();
}

// Opt-in. CDP slows the emulated page, never the host or the user's browser.
// Heap and listener counts include unrelated live activity, so report trends
// and assert only the invariants we can attribute to these interactions.
async function phoneStress(page) {
  const session = await page.context().newCDPSession(page);
  const samples = [];
  const cpuRate = 4;
  try {
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
    await page.evaluate(() => { window.qaOpeners = []; });
    for (let batch = 0; batch <= 4; batch++) {
      if (batch) {
        await page.evaluate(async () => {
          const ui = window.__ui;
          const time = window.__game.s.time;
          for (let i = 0; i < 25; i++) {
            ui.toggle('skills', true);
            ui.renderSkills();
            const opener = document.querySelector('[data-ferry]');
            window.qaOpeners.push(new WeakRef(opener));
            opener.click();
            document.querySelector('.ferry-box [data-close]').click();
            ui.closeAll();
            if (document.querySelector('.ferry-box')) throw Error('dialog still mounted');
            if (i % 5 === 4) await new Promise(requestAnimationFrame);
          }
          if (window.__game.s.time <= time || ui.tipCache.size > 3000) throw Error('clock stalled or tooltip cache over budget');
        });
      }
      await session.send('HeapProfiler.collectGarbage');
      const retained = await page.evaluate(() => window.qaOpeners.filter(ref => {
        const button = ref.deref();
        return button && !button.isConnected;
      }).length);
      // Allow a recent focus transition, but never a chain of detached launchers.
      assert(retained <= 2, 'detached launchers survived collection: ' + retained);
      const { nodes, jsEventListeners } = await session.send('Memory.getDOMCounters');
      const { usedSize } = await session.send('Runtime.getHeapUsage');
      samples.push({ cycles: batch * 25, retained, nodes, jsEventListeners, heapBytes: usedSize });
    }
    return { cpuRate, samples };
  } finally {
    await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.evaluate(() => { delete window.qaOpeners; });
    await session.detach();
  }
}

async function testHud(page, mobile) {
  const control = page.locator('#hotbar [data-ab="0"]');
  await control.focus();
  const stable = await page.evaluate(() => {
    const ui = window.__ui;
    const btn = document.activeElement;
    const target = document.querySelector('#hotbar');
    for (const svg of target.querySelectorAll('svg')) {
      const box = svg.getBBox();
      if (box.width < 8 || box.height < 8 || box.x < 0 || box.y < 0 ||
        box.x + box.width > 16 || box.y + box.height > 16) throw Error('action icon out of bounds');
    }
    const observer = new MutationObserver(() => {});
    observer.observe(target, { childList: true, subtree: true, attributes: true });
    const before = ui.tipId;
    for (let i = 0; i < 100; i++) ui.renderHotbar();
    const mutations = observer.takeRecords().length;
    observer.disconnect();
    return mutations === 0 && document.activeElement === btn && before === ui.tipId;
  });
  assert(stable, 'unchanged HUD refresh replaced controls, rewrote attributes or registered tips');
  // Exercise real keyboard and touch events while intercepting the game action itself.
  await page.evaluate(() => {
    window.qaUses = 0;
    window.qaAbility = window.__game.useAbility;
    window.__game.useAbility = () => { window.qaUses++; };
  });
  await control.press('Enter');
  await control.press('Space');
  if (mobile) {
    const session = await page.context().newCDPSession(page);
    const box = await control.boundingBox();
    const touch = (type, dx = 0) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width / 2 + dx, y: box.y + box.height / 2 }],
    });
    await touch('touchStart');
    await page.locator('#tip').waitFor({ state: 'visible', timeout: 3000 });
    await touch('touchEnd');
    await touch('touchStart');
    await touch('touchMove', 32);
    await touch('touchEnd');
    await session.detach();
    assert.equal(await page.evaluate(() => window.qaUses), 2, 'hold or swipe triggered the action');
    await control.tap();
  }
  assert.equal(await page.evaluate(() => {
    window.__game.useAbility = window.qaAbility;
    return window.qaUses;
  }), mobile ? 3 : 2, 'one activation per gesture');
  if (!mobile) return;
  const fits = await page.evaluate(() => {
    const ui = window.__ui;
    const frame = document.querySelector('#pframe');
    const name = document.querySelector('#pf-name');
    const saved = name.textContent;
    name.textContent = 'W'.repeat(16);
    const ok = frame.scrollWidth <= frame.clientWidth + 1 &&
      frame.getBoundingClientRect().bottom <= document.querySelector('#menubar').getBoundingClientRect().top;
    name.textContent = saved;
    ui.toggle('inv', true);
    ui.renderInv();
    ui.toast('Check short feedback above a sheet.');
    const gap = document.querySelector('#inv').getBoundingClientRect().top - document.querySelector('#toasts').getBoundingClientRect().bottom;
    document.querySelector('#toasts').replaceChildren();
    ui.closeAll();
    // with the card up, a toast keeps to the lane beside it
    const card = document.querySelector('#goals');
    ui.toast('Check a longer toast that wraps beside the goal card on a phone.');
    const beside = card.offsetParent === null || document.querySelector('#toasts').getBoundingClientRect().right <= card.getBoundingClientRect().left;
    document.querySelector('#toasts').replaceChildren();
    return ok && gap >= 0 && beside;
  });
  assert(fits, 'phone HUD overflow or message obscures the sheet or the goal card');
}

async function testRestore(page, ok) {
  await page.fill('#code', 'e30=');
  await ok.click();
  await page.getByRole('alert').filter({ hasText: 'not valid' }).waitFor();
  await page.evaluate(() => {
    document.querySelector('#code').value = window.qaCode;
    window.__game.p.name = 'Changed';
    window.qaSet = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('QA blocked', 'SecurityError'); };
  });
  // Only this one deliberately injected error is expected. Keep all other errors.
  const [fault] = await Promise.all([
    page.waitForEvent('console', m => m.type() === 'error' && m.text().startsWith('Save failed SecurityError: QA blocked')),
    ok.click(),
  ]);
  const expected = fault.text().slice(0, 200);
  const index = report.errors.indexOf('fallback: ' + expected);
  assert(index >= 0);
  report.errors.splice(index, 1);
  await page.getByRole('alert').filter({ hasText: 'Restore failed' }).waitFor();
  assert(await page.evaluate(() => {
    Storage.prototype.setItem = window.qaSet;
    const before = localStorage.getItem('hollowmarch.save');
    window.dispatchEvent(new Event('beforeunload'));
    return window.__game.p.name === 'Changed' && before !== localStorage.getItem('hollowmarch.save');
  }), 'auto-save stopped after a failed restore');
  await Promise.all([page.waitForEvent('load'), ok.click()]);
  await page.waitForFunction(() => window.__game?.p.name === 'Labbot');
}
