/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Relative base so the build works on GitHub Pages under /<repo>/.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // simulation-heavy tests can be slow on busy CI runners; agent worktrees under .claude/ are other checkouts
  // (css.include: tests read the UI stylesheet as raw text; by default vitest hands them an empty file)
  test: { testTimeout: 30_000, setupFiles: ['tests/setup.ts'], css: { include: [/style\.css/] }, exclude: ['**/node_modules/**', '**/dist/**', '.claude/**'] },
});
