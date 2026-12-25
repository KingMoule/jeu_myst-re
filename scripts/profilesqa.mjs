import assert from 'node:assert/strict';

// Run after the fresh-start and HUD checks, before any stateful scenarios.
// Use real keys/taps for navigation. Force refreshes to hit the timing boundary reliably.
export async function testProfiles(page, mobile) {
  const size = page.viewportSize();
  const press = async button => mobile ? button.tap() : button.press('Enter');
  const focused = el => el.evaluate(node => document.activeElement === node);
  const panel = page.locator('#skills');
  const pin = panel.locator('[data-pin]').first();
  const escape = () => page.keyboard.press('Escape');
  if (mobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.keyboard.press('k');
  await pin.waitFor({ state: 'visible' });
  if (mobile) assert((await pin.boundingBox()).height >= 44);
  await press(pin);
  assert.equal(await pin.getAttribute('aria-pressed'), 'true');
  if (!mobile) assert(await focused(pin));
  await escape();
  await page.keyboard.press('k');
  assert.equal(await pin.getAttribute('aria-pressed'), 'true');
  await press(pin);
  assert.equal(await pin.getAttribute('aria-pressed'), 'false');

  // The Marchbook, from the panel's own door.
  const book = page.locator('#marchbook');
  await press(panel.locator('[data-read=""]'));
  await book.waitFor({ state: 'visible' });
  const opener = book.locator('[data-ferry]');
  await opener.waitFor();
  await opener.focus();
  assert(await page.evaluate(() => {
    const m = window.__ui.marchbook.book;
    const el = [...document.querySelectorAll('#marchbook .mb-page, #marchbook .mb-body')].find(e => e.scrollHeight > e.clientHeight + 1);
    if (el) el.scrollTop = el.scrollHeight;
    const top = el?.scrollTop;
    for (let i = 0; i < 20; i++) {
      m.drawn = {};
      m.render();
    }
    const ok = document.activeElement.dataset.ferry !== undefined && (!el || Math.abs(el.scrollTop - top) <= 1);
    if (el) el.scrollTop = 0;
    return ok;
  }), 'reading position or focus lost on refresh');
  for (const viewport of mobile ? [{ width: 320, height: 568 }, { width: 812, height: 375 }] : [size]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(w => innerWidth === w, viewport.width);
    // (the window itself scrolls nothing: its sheet hangs over its edge on purpose, so only what stands in it is measured)
    assert(await book.evaluate(el => getComputedStyle(el).overflowX === 'visible' && [...el.querySelectorAll('.mb-page, .mb-nav, .mb-body')].every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1)), 'the Marchbook scrolls sideways');
  }
  await page.setViewportSize(size);

  // Escape from a focused control must not clear the panel underneath.
  await opener.focus();
  await page.keyboard.press('h');
  const dialog = page.locator('.modal[role=dialog]');
  await dialog.waitFor();
  await page.keyboard.press('Shift+Tab');
  assert(await focused(dialog.getByRole('button').last()));
  await page.keyboard.press('Tab');
  assert(await focused(dialog.getByRole('button').first()));
  await escape();
  assert.equal(await dialog.count(), 0);
  assert(await focused(opener));
  await escape();
  assert(!await book.isVisible());
  if (await panel.isVisible()) await escape();
  assert(!await panel.isVisible());

  // Cancel with the destructive button focused. Never click it.
  await page.evaluate(() => window.__ui.settings());
  await press(page.locator('#wipe'));
  await dialog.locator('[data-ok]').focus();
  await escape();
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.evaluate(() => window.__game.p.name), 'Labbot');
}
