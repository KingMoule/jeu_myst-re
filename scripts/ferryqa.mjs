import assert from 'node:assert/strict';

// Real controls in the production build. Solve by following the displayed
// directions, without importing any answer or reaching into puzzle state.
export async function testBox(page, mobile) {
  await page.evaluate(() => {
    const ui = window.__ui;
    ui.closeAll();
    ui.toggle('skills', true);
    ui.renderSkills();
    window.qaMusic = window.__game.s.settings.music;
    window.__game.s.settings.music = !window.matchMedia('(pointer: coarse)').matches;
  });
  const press = async locator => mobile ? locator.tap() : locator.click();
  await press(page.locator('#skills [data-read=""]'));
  await press(page.locator('[data-ferry]'));
  const dialog = page.locator('.ferry-box');
  const status = dialog.locator('.fb-status');
  const play = dialog.locator('[data-play]');
  const home = dialog.locator('[data-home]');
  assert(await dialog.isVisible() && !await home.isVisible(), 'initial replay state');
  await press(play);
  assert.equal(await play.textContent(), 'Stop');
  if (mobile) assert.match(await dialog.locator('.fb-foot').textContent(), /Silent/);
  await press(dialog.locator('[data-reset]'));
  assert.equal(await play.textContent(), 'Play');
  for (let i = 0; i < 3; i++) {
    await press(dialog.locator('[data-air]').nth(i));
    for (let j = 0; j < 3 && await dialog.locator('.fb-lamp.lit').count() < 8; j++) {
      await press(dialog.locator('[data-hint]'));
      const clue = (await status.textContent()).match(/Turn the (\w+) roll (\w+) (\d+)/);
      assert(clue, 'a hint must name a roll, direction and distance');
      const step = dialog.getByRole('button', { name: `Turn ${clue[1]} roll ${clue[2]}` });
      for (let n = 0; n < Number(clue[3]); n++) {
        if (mobile) await step.tap();
        else await step.press('Enter');
      }
    }
    assert.equal(await dialog.locator('.fb-lamp.lit').count(), 8);
    assert(await dialog.locator('.restored').isVisible());
  }
  assert(await home.isVisible());
  await press(dialog.locator('[data-reset]'));
  const recall = dialog.getByRole('button', { name: 'Recall' });
  await press(recall);
  assert.equal(await dialog.locator('.fb-lamp.lit').count(), 8);
  // The cut outline and the close button overhang the box by design: what lies in it must not, and every button is on screen.
  assert.deepEqual(await dialog.evaluate(m => {
    const box = m.getBoundingClientRect();
    return [...m.querySelectorAll('*')].filter(e => {
      const r = e.getBoundingClientRect();
      if (!r.width || e.closest('svg')) return false;
      const over = e.matches('button.x') ? { left: 0, right: innerWidth } : box;
      return r.left < over.left - 1 || r.right > over.right + 1 || (e.matches('button') && (r.top < 0 || r.bottom > innerHeight));
    }).map(e => `${e.tagName} ${e.className}`);
  }), [], 'box overflow');
  // Desktop only since 2026-12-25: a pointer's floor (24 px), no longer a finger's (44 px).
  assert.deepEqual(await dialog.evaluate(m => [...m.querySelectorAll('button')]
    .filter(b => b.offsetWidth < 24 || b.offsetHeight < 24)
    .map(b => `${b.textContent.trim()} ${b.offsetWidth}x${b.offsetHeight}`)), [], 'small control');
  await press(home);
  assert.equal(await dialog.locator('.fb-tune span').count(), 8);
  assert(!/undefined/.test(await dialog.locator('.fb-tune').textContent()));
  await page.keyboard.press('Escape');
  assert(!await dialog.count(), 'escape during playback');
  await press(page.locator('[data-ferry]'));
  assert(await home.isVisible() && await play.textContent() === 'Play', 'reopen without lost progress or playback');
  await press(dialog.locator('[data-close]'));
  await page.evaluate(() => {
    window.__game.s.settings.music = window.qaMusic;
    window.__ui.closeAll();
  });
}
