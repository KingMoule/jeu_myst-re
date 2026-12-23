// Server config: defaults, then an optional JSON file, then environment variables (docs/design/server-s1.md "Config").
// No machine-specific path lives in code: every folder derives from the home folder or the app folder, or comes from
// the config file or the environment.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Exit codes of `main.ts` that the supervisor reads (S1.7): a config error, and a data folder in a newer format than
 * the build reads (after a rollback: the supervisor restores the pre-update backup). */
export const EXIT_CONFIG = 2;
export const EXIT_DATA_NEWER = 3;

/** Ports the server never takes: the Vite dev server and the privileged web ports. */
export const FORBIDDEN_PORTS = [80, 443, 5173];

export interface ServerConfig {
  /** Interface to listen on: loopback by default (the tunnel connects locally, no port is opened). */
  host: string;
  /** TCP port; 0 picks any free port (tests). */
  port: number;
  /** The server's own data (realms, players, secrets): always outside the app folder. */
  dataDir: string;
  /** The client build it serves. */
  buildDir: string;
  /** Where nightly backups go, and how many are kept. */
  backupDir: string;
  backupKeep: number;
  /** Previous versions kept for every saved file. */
  saveVersionsKeep: number;
  /** The public address (the tunnel's), used in invite links; empty means the server's own address. */
  publicUrl: string;
  /** Rate limits key anonymous requests by the first `X-Forwarded-For` hop instead of the socket's address (behind
   * the tunnel every request comes from loopback). Off by default: only for a tunnel known to set that header. */
  trustProxy: boolean;
  /** `test` (on the dev PC: lower priority, no background jobs) or `service` (the final machine: nightly backups). */
  mode: 'test' | 'service';
  /** Local time of the nightly backup in service mode, `HH:MM`. */
  backupAt: string;
  /** A second copy of every backup (another disk or a synced folder); empty: none. */
  backupMirrorDir: string;
  /** Heap cap in MB for the launch flag (`--max-old-space-size`); 0: by mode (512 test, 1536 service). */
  maxHeapMB: number;
  /** The data folder's size budget: past it, a warning in the log and in `/status`. */
  diskBudgetMB: number;
  /** Log file rotation: size of one file, and how many files are kept (the current one included). */
  logMaxMB: number;
  logKeep: number;
  /** The GitHub repository reports are filed in (`owner/name`); the updater runs only commits whose CI passed there. */
  repo: string;
  /** The supervisor's updater (S1.7): minutes between checks of `main` (0: off). */
  updateEveryMin: number;
  /** Where the updater fetches `main` from: empty means `https://github.com/<repo>.git`. A local folder is allowed (a
   * mirror, or the end-to-end test's bare clone); the CI check still asks GitHub about `repo`. */
  updateOrigin: string;
  /** One folder per installed build (`<releasesDir>/<sha>`), and how many are kept. */
  releasesDir: string;
  releasesKeep: number;
  /** The supervisor's own clone (bare, fetch only), never a development checkout. */
  repoDir: string;
  /** The supervisor's log and the build logs. */
  runLogDir: string;
  /** S2.1: run the realm (Realm 2.0's authoritative `Game`, server/realm.ts) in the server. Off by default. */
  realm: boolean;
  /** R2-live: the realm's adventurers (0: none); read only with `realm`. */
  folk: number;
}

/** Environment variable for every key. */
export const ENV_KEYS: Record<keyof ServerConfig, string> = {
  host: 'HM_HOST',
  port: 'HM_PORT',
  dataDir: 'HM_DATA_DIR',
  buildDir: 'HM_BUILD_DIR',
  backupDir: 'HM_BACKUP_DIR',
  backupKeep: 'HM_BACKUP_KEEP',
  saveVersionsKeep: 'HM_SAVE_KEEP',
  publicUrl: 'HM_PUBLIC_URL',
  trustProxy: 'HM_TRUST_PROXY',
  mode: 'HM_MODE',
  backupAt: 'HM_BACKUP_AT',
  backupMirrorDir: 'HM_BACKUP_MIRROR_DIR',
  maxHeapMB: 'HM_MAX_HEAP_MB',
  diskBudgetMB: 'HM_DISK_BUDGET_MB',
  logMaxMB: 'HM_LOG_MAX_MB',
  logKeep: 'HM_LOG_KEEP',
  repo: 'HM_REPO',
  updateEveryMin: 'HM_UPDATE_EVERY_MIN',
  updateOrigin: 'HM_UPDATE_ORIGIN',
  releasesDir: 'HM_RELEASES_DIR',
  releasesKeep: 'HM_RELEASES_KEEP',
  repoDir: 'HM_REPO_DIR',
  runLogDir: 'HM_RUN_LOG_DIR',
  realm: 'HM_REALM',
  folk: 'HM_FOLK',
};
const PATH_KEYS = new Set<keyof ServerConfig>(['dataDir', 'buildDir', 'backupDir', 'backupMirrorDir', 'releasesDir', 'repoDir', 'runLogDir']);
const INT_KEYS = new Set<keyof ServerConfig>(['port', 'backupKeep', 'saveVersionsKeep', 'maxHeapMB', 'diskBudgetMB', 'logMaxMB', 'logKeep', 'updateEveryMin', 'releasesKeep', 'folk']);
const BOOL_KEYS = new Set<keyof ServerConfig>(['trustProxy', 'realm']);

/** The app folder: the parent of `server/` (sources, tests) and of `dist-server/` (the build). */
export const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The server's home: config.json, data/ and backups/ (outside the repo). */
export const serverHome = (home: string) => resolve(home, 'hollowmarch-server');

export function defaultConfig(home = homedir(), appRoot = APP_ROOT): ServerConfig {
  const root = serverHome(home);
  return {
    host: '127.0.0.1',
    port: 8787,
    dataDir: resolve(root, 'data'),
    buildDir: resolve(appRoot, 'dist'),
    backupDir: resolve(root, 'backups'),
    backupKeep: 14,
    saveVersionsKeep: 5,
    publicUrl: '',
    trustProxy: false,
    mode: 'test',
    backupAt: '04:30',
    backupMirrorDir: '',
    maxHeapMB: 0,
    diskBudgetMB: 5000,
    logMaxMB: 10,
    logKeep: 5,
    repo: 'KingMoule/jeu_myst-re',
    updateEveryMin: 5,
    updateOrigin: '',
    releasesDir: resolve(root, 'releases'),
    releasesKeep: 3,
    repoDir: resolve(root, 'repo'),
    runLogDir: resolve(root, 'logs'),
    realm: false,
    folk: 800,
  };
}

/** The heap cap in MB: `maxHeapMB`, or by mode (the npm scripts pass 512 in test mode; the supervisor uses this). */
export const heapCapMB = (c: Pick<ServerConfig, 'maxHeapMB' | 'mode'>) => c.maxHeapMB || (c.mode === 'service' ? 1536 : 512);

export interface LoadOptions {
  env?: Record<string, string | undefined>;
  argv?: string[];
  home?: string;
  appRoot?: string;
  cwd?: string;
}

export interface LoadedConfig {
  config: ServerConfig;
  /** The config file that was read, if any. */
  file: string | null;
  warnings: string[];
}

/**
 * Defaults < config file < environment. The file is `--config <path>`, else `HM_CONFIG`, else
 * `<home>/hollowmarch-server/config.json` when it exists. Relative paths in the file are relative to the file;
 * relative paths in the environment are relative to the working folder. Throws on an invalid config.
 */
export function loadConfig(o: LoadOptions = {}): LoadedConfig {
  const env = o.env ?? process.env;
  const argv = o.argv ?? process.argv.slice(2);
  const home = o.home ?? homedir();
  const appRoot = o.appRoot ?? APP_ROOT;
  const cwd = o.cwd ?? process.cwd();
  const config = defaultConfig(home, appRoot);
  const warnings: string[] = [];

  const flag = argv.indexOf('--config');
  const explicit = flag >= 0 ? argv[flag + 1] : env.HM_CONFIG;
  const candidate = explicit ? resolve(cwd, explicit) : resolve(serverHome(home), 'config.json');
  let file: string | null = null;
  if (explicit || existsSync(candidate)) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(candidate, 'utf8'));
    } catch (e) {
      throw new Error(`config file ${candidate}: ${(e as Error).message}`);
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`config file ${candidate}: not a JSON object`);
    for (const [k, v] of Object.entries(raw)) {
      if (!(k in config)) {
        warnings.push(`config file: unknown key "${k}" ignored`);
        continue;
      }
      setKey(config, k as keyof ServerConfig, v, dirname(candidate), `config file key "${k}"`);
    }
    file = candidate;
  }
  for (const k of Object.keys(ENV_KEYS) as (keyof ServerConfig)[]) {
    const v = env[ENV_KEYS[k]];
    if (v !== undefined && v !== '') setKey(config, k, v, cwd, ENV_KEYS[k]);
  }
  const errors = validateConfig(config, appRoot);
  if (errors.length) throw new Error(errors.join('; '));
  return { config, file, warnings };
}

function setKey(c: ServerConfig, k: keyof ServerConfig, v: unknown, base: string, from: string) {
  if (INT_KEYS.has(k)) {
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+\s*$/.test(v) ? Number(v) : NaN;
    if (!Number.isInteger(n)) throw new Error(`${from}: expected an integer`);
    (c as unknown as Record<string, unknown>)[k] = n;
  } else if (BOOL_KEYS.has(k)) {
    const b = v === true || v === 'true' || v === '1' ? true : v === false || v === 'false' || v === '0' ? false : null;
    if (b === null) throw new Error(`${from}: expected true or false`);
    (c as unknown as Record<string, unknown>)[k] = b;
  } else {
    if (typeof v !== 'string') throw new Error(`${from}: expected a string`);
    // an empty path stays empty (an optional folder such as backupMirrorDir), never the base folder
    (c as unknown as Record<string, unknown>)[k] = PATH_KEYS.has(k) && v !== '' ? resolve(base, v) : v;
  }
}

/** True when `child` is `parent` or inside it. */
export function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export function validateConfig(c: ServerConfig, appRoot = APP_ROOT): string[] {
  const errors: string[] = [];
  if (!c.host) errors.push('host is empty');
  if (c.port < 0 || c.port > 65535) errors.push(`port ${c.port} is out of range`);
  if (FORBIDDEN_PORTS.includes(c.port)) errors.push(`port ${c.port} is reserved (never ${FORBIDDEN_PORTS.join(', ')})`);
  if (c.backupKeep < 1 || c.backupKeep > 365) errors.push('backupKeep must be 1..365');
  if (c.saveVersionsKeep < 0 || c.saveVersionsKeep > 50) errors.push('saveVersionsKeep must be 0..50');
  for (const k of ['dataDir', 'backupDir', 'backupMirrorDir'] as const) {
    if (c[k] && isInside(appRoot, c[k])) errors.push(`${k} must be outside the app folder (updates replace it)`);
  }
  if (c.mode !== 'test' && c.mode !== 'service') errors.push('mode must be "test" or "service"');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.backupAt)) errors.push('backupAt must be HH:MM (24 h, local time)');
  for (const k of ['backupDir', 'backupMirrorDir'] as const) {
    if (c[k] && (isInside(c.dataDir, c[k]) || isInside(c[k], c.dataDir))) errors.push(`${k} must not overlap the data folder`);
  }
  if (c.maxHeapMB !== 0 && (c.maxHeapMB < 128 || c.maxHeapMB > 16384)) errors.push('maxHeapMB must be 0 (by mode) or 128..16384');
  if (c.diskBudgetMB < 1 || c.diskBudgetMB > 1_000_000) errors.push('diskBudgetMB must be 1..1000000');
  if (c.logMaxMB < 1 || c.logMaxMB > 1000) errors.push('logMaxMB must be 1..1000');
  if (c.logKeep < 1 || c.logKeep > 100) errors.push('logKeep must be 1..100');
  if (c.publicUrl && !/^https?:\/\/[^\s/]+/.test(c.publicUrl)) errors.push('publicUrl must start with http:// or https://');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(c.repo)) errors.push('repo must be owner/name');
  if (c.updateEveryMin < 0 || c.updateEveryMin > 1440) errors.push('updateEveryMin must be 0 (off)..1440');
  if (c.releasesKeep < 2 || c.releasesKeep > 20) errors.push('releasesKeep must be 2..20');
  // git takes the origin as one argument: an https address or an absolute folder, never an option or another transport
  if (c.updateOrigin && !(/^https:\/\/[^\s]+$/.test(c.updateOrigin) || (isAbsolute(c.updateOrigin) && !/^[-\s]/.test(c.updateOrigin)))) {
    errors.push('updateOrigin must be an https:// address or an absolute folder');
  }
  for (const k of ['releasesDir', 'repoDir', 'runLogDir'] as const) {
    if (isInside(appRoot, c[k])) errors.push(`${k} must be outside the app folder`);
    if (isInside(c.dataDir, c[k]) || isInside(c[k], c.dataDir)) errors.push(`${k} must not overlap the data folder`);
  }
  if (c.folk < 0 || c.folk > 1000) errors.push('folk must be 0..1000');
  return errors;
}
