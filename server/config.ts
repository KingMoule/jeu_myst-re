// Server config: defaults, then an optional JSON file, then environment variables (docs/design/server-s1.md "Config").
// No machine-specific path lives in code: every folder derives from the home folder or the app folder, or comes from
// the config file or the environment.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
};
const PATH_KEYS = new Set<keyof ServerConfig>(['dataDir', 'buildDir', 'backupDir']);
const INT_KEYS = new Set<keyof ServerConfig>(['port', 'backupKeep', 'saveVersionsKeep']);
const BOOL_KEYS = new Set<keyof ServerConfig>(['trustProxy']);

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
  };
}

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
    (c as unknown as Record<string, unknown>)[k] = PATH_KEYS.has(k) ? resolve(base, v) : v;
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
  for (const k of ['dataDir', 'backupDir'] as const) {
    if (isInside(appRoot, c[k])) errors.push(`${k} must be outside the app folder (updates replace it)`);
  }
  if (c.publicUrl && !/^https?:\/\/[^\s/]+/.test(c.publicUrl)) errors.push('publicUrl must start with http:// or https://');
  return errors;
}
