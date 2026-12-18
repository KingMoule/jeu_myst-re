// The `dist-server/` layout guard, run by `npm run server:build` after Vite (so CI, the updater's release builds and
// local builds all check it). The server finds the app folder as the parent of its own folder (server/config.ts
// APP_ROOT), so every entry and shared chunk must sit at the root of `dist-server/`: a Vite change once put chunks under
// `assets/` and the server looked for the client in the wrong folder. `node scripts/serverlayout.mjs [folder]`.
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ENTRIES = ['main', 'admin', 'datacli', 'run', 'setup'];
/** Rollup's `[name]-[hash].js` (Vite's hash is 8 url-safe characters). */
export const CHUNK = /^[A-Za-z0-9_.]+(-[A-Za-z0-9_.]+)*-[A-Za-z0-9_-]{8}\.js$/;

/** The problems with a `dist-server/` folder (empty: the layout is right). */
export function checkServerLayout(dir) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return [`${dir} does not exist: run the server build first`];
  }
  const problems = [];
  for (const e of ENTRIES) if (!names.includes(`${e}.js`)) problems.push(`entry ${e}.js is not at the root of dist-server/`);
  for (const n of names) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) {
      problems.push(`dist-server/${n}/ is a folder: every file must sit at the root (no assets/ or chunks/)`);
      continue;
    }
    if (n.endsWith('.map')) continue;
    if (!n.endsWith('.js')) {
      problems.push(`dist-server/${n} is not a script`);
      continue;
    }
    if (ENTRIES.includes(n.slice(0, -3))) continue;
    if (!CHUNK.test(n)) problems.push(`dist-server/${n} is not named [name]-[hash].js`);
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? 'dist-server');
  const problems = checkServerLayout(dir);
  for (const p of problems) console.log(`server layout: ${p}`);
  if (problems.length) process.exit(1);
  console.log(`server layout: ok (${ENTRIES.length} entries at the root of ${dir})`);
}
