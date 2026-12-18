// The data CLI: backups by hand and the machine move, on the machine that holds the data folder.
//
//   npm run server:backup                              a backup now (the server may be running)
//   npm run server:move -- export <file.hmx | folder>  the whole data folder, secrets included (server stopped)
//   npm run server:move -- import <file.hmx | folder> [--dry-run] [--force]
//
// Every command takes `--config <file>` like the server. Import checks every checksum before it writes anything; a
// backup folder can be imported too (that is how a backup is restored).
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from './app';
import { backupNow } from './backup';
import { loadConfig, type LoadOptions } from './config';
import { exportData, importData, MoveError } from './move';

const USAGE = [
  'usage:',
  '  npm run server:backup [-- --config <file>]',
  '  npm run server:move -- export <file.hmx | empty folder> [--config <file>]',
  '  npm run server:move -- import <file.hmx | folder> [--dry-run] [--force] [--config <file>]',
];

const mbText = (b: number) => `${(b / 1048576).toFixed(1)} MB`;
const secretsText = (n: number) => `${n} secret file${n === 1 ? '' : 's'}`;

/** Runs one command; returns the exit code (0 done, 1 refused or failed, 2 usage or config). */
export async function runData(args: string[], out: (line: string) => void = console.log, o: LoadOptions = {}): Promise<number> {
  const rest = [...args];
  const flag = rest.indexOf('--config');
  if (flag >= 0) rest.splice(flag, 2);
  const has = (f: string) => {
    const i = rest.indexOf(f);
    if (i >= 0) rest.splice(i, 1);
    return i >= 0;
  };
  const dryRun = has('--dry-run');
  const force = has('--force');
  let config;
  try {
    config = loadConfig({ ...o, argv: args }).config;
  } catch (e) {
    out(`config error: ${(e as Error).message}`);
    return 2;
  }
  const [group, cmd, target] = rest;
  try {
    if (group === 'backup' && rest.length === 1 && !dryRun && !force) {
      const r = await backupNow({ ...config, version: VERSION, log: out }, 'manual');
      out(`backup written to ${r.dir}`);
      return 0;
    }
    if (group === 'move' && cmd === 'export' && target && rest.length === 3 && !dryRun && !force) {
      const r = await exportData(config.dataDir, resolve(o.cwd ?? process.cwd(), target), { version: VERSION });
      out(`exported ${r.files} files (${mbText(r.bytes)}, ${secretsText(r.secrets)}) from ${config.dataDir} to ${r.target}`);
      out('it holds the admin key: carry it privately, delete it once the import is done');
      return 0;
    }
    if (group === 'move' && cmd === 'import' && target && rest.length === 3) {
      const r = await importData(config.dataDir, resolve(o.cwd ?? process.cwd(), target), { dryRun, force });
      const what = `${r.files} files, ${mbText(r.bytes)}, ${secretsText(r.secrets)}, made by v${r.version} on ${new Date(r.createdAt).toISOString().slice(0, 16)}`;
      if (r.dryRun) {
        out(`dry run: every checksum matches (${what}); nothing was written`);
        out(`a real import goes into ${config.dataDir}`);
      } else {
        out(`imported into ${config.dataDir} (${what})`);
        if (r.replaced) out(`the previous data folder was moved to ${r.replaced}`);
        if (!r.secrets) out('no admin key came with it: the server makes a new one at its next start');
      }
      return 0;
    }
  } catch (e) {
    out(e instanceof MoveError ? e.message : `failed: ${(e as Error)?.message ?? e}`);
    return 1;
  }
  for (const line of USAGE) out(line);
  return 2;
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
const self = fileURLToPath(import.meta.url);
if (entry && (process.platform === 'win32' ? entry.toLowerCase() === self.toLowerCase() : entry === self)) {
  runData(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.log(`data: ${(e as Error)?.message ?? e}`);
      process.exit(1);
    },
  );
}
