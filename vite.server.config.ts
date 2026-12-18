// The home server's build (`npm run server:build`): `server/main.ts` for Node, into `dist-server/`. Separate from the
// client build: it never touches `dist/` (the GitHub Pages build) and copies no public files.
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  publicDir: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    ssr: 'server/main.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    sourcemap: true,
    minify: false,
    copyPublicDir: false,
  },
});
