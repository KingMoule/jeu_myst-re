// The home server's build (`npm run server:build`): `server/main.ts` (the server), `server/admin.ts` (the admin CLI),
// `server/datacli.ts` (backups and the machine move), `server/run.ts` (the supervisor and updater) and `server/setup.ts`
// (first-time setup) for Node, into `dist-server/`; `scripts/serverlayout.mjs` then checks its layout. Separate from
// the client build: it never touches `dist/` (the GitHub Pages build) and copies no public files.
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  publicDir: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    ssr: true,
    // shared code sits next to the entries: config.ts finds the app folder as the parent of its own folder
    rollupOptions: { input: { main: 'server/main.ts', admin: 'server/admin.ts', datacli: 'server/datacli.ts', run: 'server/run.ts', setup: 'server/setup.ts' }, output: { chunkFileNames: '[name]-[hash].js' } },
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    sourcemap: true,
    minify: false,
    copyPublicDir: false,
  },
});
