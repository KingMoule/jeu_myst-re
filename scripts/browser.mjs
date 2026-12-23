import { chromium } from 'playwright-core';

export async function launch(more = []) {
  const flags = [...more, '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-webgl'];
  const tries = [process.env.SHOT_CHANNEL && { channel: process.env.SHOT_CHANNEL }, {}, { channel: 'chrome' }, { channel: 'msedge' }, { channel: 'chromium' }].filter(Boolean);
  for (const t of tries) {
    try {
      return await chromium.launch({ headless: true, args: flags, ...t });
    } catch {}
  }
  throw new Error('No Chromium found. Run: npx playwright-core install --with-deps chromium');
}
