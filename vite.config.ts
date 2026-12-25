/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { testWorkers } from './vitest.workers';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const workers = testWorkers(availableParallelism(), loadavg()[0], process.platform, process.env.HM_TEST_WORKERS);

// Relative base so the build works on GitHub Pages under /<repo>/.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // simulation-heavy tests can be slow on busy CI runners; agent worktrees under .claude/ are other checkouts
  // (css.include: tests read the UI stylesheet as raw text; by default vitest hands them an empty file)
  test: { testTimeout: 30_000, maxWorkers: workers, minWorkers: 1, setupFiles: ['tests/setup.ts'], css: { include: [/font\.css/, /style\.css/, /kit\.css/, /ui.panels/] }, exclude: ['**/node_modules/**', '**/dist/**', '.claude/**'] },
});
