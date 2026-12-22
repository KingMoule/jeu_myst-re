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

  await press(panel.locator('[data-sk=lore]'));
  const missing = panel.locator('[data-lore-view=missing]');
  await press(missing);
  const rows = panel.locator('.lore-next');
  assert(await rows.count() > 0);
  await missing.focus();
  assert(await page.evaluate(() => {
    const el = document.querySelector('#skills');
    el.scrollTop = el.scrollHeight;
    const top = el.scrollTop;
    for (let i = 0; i < 20; i++) window.__ui.renderSkills();
    const ok = document.activeElement.dataset.loreView === 'missing' && Math.abs(el.scrollTop - top) <= 1;
    el.scrollTop = 0;
    return ok;
  }), 'reading position or focus lost on refresh');
  for (const viewport of mobile ? [{ width: 320, height: 568 }, { width: 812, height: 375 }] : [size]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(w => innerWidth === w, viewport.width);
    assert(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert(await rows.evaluateAll(list => list.length > 0 && list.every(row => row.scrollWidth <= row.clientWidth + 1)));
  }
  await page.setViewportSize(size);
  await press(panel.locator('[data-lore-view=started]'));
  await panel.getByRole('status').waitFor();
  await press(panel.locator('[data-lore-view=all]'));

  // Escape from a focused control must not clear the panel underneath.
  const opener = panel.locator('[data-ferry]');
  await opener.focus();
  await page.keyboard.press('h');
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.keyboard.press('Shift+Tab');
  assert(await focused(dialog.getByRole('button').last()));
  await page.keyboard.press('Tab');
  assert(await focused(dialog.getByRole('button').first()));
  await escape();
  assert.equal(await dialog.count(), 0);
  assert(await focused(opener));
  await press(panel.locator('[data-sk=skills]'));
  await escape();
  assert(!await panel.isVisible());

  // Cancel with the destructive button focused. Never click it.
  await page.evaluate(() => window.__ui.settings());
  await press(page.locator('#wipe'));
  await dialog.locator('[data-ok]').focus();
  await escape();
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.evaluate(() => window.__game.p.name), 'Labbot');
}
