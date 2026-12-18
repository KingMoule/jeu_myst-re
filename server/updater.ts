// The updater's parts (docs/design/server-s1.md "Operations", S1.7): the supervisor's own clone, the CI check, the
// release folders and their builds, the supervisor's state file, and the pre-update backup and its restore.
// `run.ts` (the supervisor) puts them together; every command goes through an injected `Runner` (tests: a fake one).
//
// Trust: only `main` commits whose deploy workflow concluded `success` on a push to `main` of `repo` are ever built.
// No pull request code, no fork, no other ref; every SHA is checked against `SHA_RE` before it reaches a command or a
// path. Commands are spawned with argument arrays (`shell: false`), npm through `node npm-cli.js` (never `npm.cmd`).
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync, promises as fsp } from 'node:fs';
import { constants as osConstants, setPriority } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { backupNow } from './backup';
import type { ServerConfig } from './config';
import { importData } from './move';

/** A full commit id: the only form a release, a state entry or a command argument may take. */
export const SHA_RE = /^[0-9a-f]{40}$/;
/** The workflow whose success on `main` lets a commit run here (`.github/workflows/deploy.yml`). */
export const WORKFLOW_FILE = 'deploy.yml';
export const STATE_FORMAT = 1;
export const RELEASE_FORMAT = 1;
/** Build failures of one commit before it is marked bad (an npm registry hiccup should not skip a commit). */
export const BUILD_ATTEMPTS = 3;
/** Bad commits remembered (the newest). */
export const BAD_KEEP = 50;
/** Build logs kept in `runLogDir`. */
export const BUILD_LOGS_KEEP = 10;

export const short = (sha: string | null | undefined) => (sha ? sha.slice(0, 10) : 'none');

// ---------------------------------------------------------------------------------------------------------------
// Commands

export interface CmdResult {
  /** Exit code; null when it could not start, was killed or timed out. */
  code: number | null;
  /** The last 4 KB of stdout and stderr (for an error line; the whole output goes to `logFile`). */
  out: string;
}
export interface RunOptions {
  cwd: string;
  timeoutMs: number;
  /** Appends the command's whole output here (build logs). */
  logFile?: string;
  signal?: AbortSignal;
}
export type Runner = (cmd: string, args: string[], o: RunOptions) => Promise<CmdResult>;

/** The environment for commands and the server child: ours, without what `npm run` added (a supervisor started by
 * `npm run` must not hand npm's own settings to `npm ci` in a release), and git never asks for a password. */
export function cleanEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!k.startsWith('npm_') && k !== 'INIT_CWD') out[k] = v;
  out.GIT_TERMINAL_PROMPT = '0';
  return out;
}

/** Kills a command and what it started (npm runs vite, which runs esbuild). */
function killTree(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, shell: false }).on('error', () => child.kill());
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL'); // its own process group (spawned detached)
    } catch {
      child.kill('SIGKILL');
    }
  }
}

/** The real runner: `shell: false`, output to the log file, a timeout and an abort that kill the whole tree. With
 * `lowPriority`, commands run below normal priority (the test PC stays smooth while a release builds). */
export function spawnRunner(lowPriority: boolean): Runner {
  return (cmd, args, o) =>
    new Promise((ok) => {
      let tail = '';
      let done = false;
      const log = o.logFile ? createWriteStream(o.logFile, { flags: 'a' }) : null;
      log?.write(`\n$ ${[cmd, ...args].join(' ')}\n`);
      const finish = (code: number | null, extra = '') => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (extra) tail = (tail + extra).slice(-4096);
        if (log) log.end(extra ? extra + '\n' : undefined);
        ok({ code, out: tail });
      };
      let child: ChildProcess;
      try {
        child = spawn(cmd, args, {
          cwd: o.cwd,
          env: cleanEnv(),
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: process.platform !== 'win32',
        });
      } catch (e) {
        return finish(null, `could not start ${cmd}: ${(e as Error).message}`);
      }
      if (lowPriority && child.pid) {
        try {
          setPriority(child.pid, osConstants.priority.PRIORITY_BELOW_NORMAL);
        } catch {
          // not allowed here: it still runs
        }
      }
      const onData = (b: Buffer) => {
        log?.write(b);
        tail = (tail + b.toString('utf8')).slice(-4096);
      };
      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);
      const timer = setTimeout(() => {
        killTree(child);
        finish(null, `timed out after ${Math.round(o.timeoutMs / 1000)} s`);
      }, o.timeoutMs);
      o.signal?.addEventListener('abort', () => {
        killTree(child);
        finish(null, 'stopped');
      });
      child.on('error', (e) => finish(null, `could not start ${cmd}: ${e.message}`));
      child.on('close', (code) => finish(code));
    });
}

/** How to run npm without a shell: `[node, npm-cli.js]` next to this Node (Windows and POSIX layouts), else `npm`
 * itself on POSIX (a script with a shebang). Null on Windows without npm-cli.js: spawning `npm.cmd` needs a shell. */
export function npmCommand(execPath = process.execPath, exists: (p: string) => boolean = existsSync, platform = process.platform): string[] | null {
  // the path rules of the platform asked about (not the one running this: tests check Windows layouts on Linux CI)
  const P = platform === 'win32' ? win32 : posix;
  const dir = P.dirname(execPath);
  for (const cli of [P.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), P.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')]) {
    if (exists(cli)) return [execPath, cli];
  }
  return platform === 'win32' ? null : ['npm'];
}

// ---------------------------------------------------------------------------------------------------------------
// The CI check

export type CiState = 'success' | 'pending' | 'failed' | 'unknown';

interface Run {
  head_sha?: unknown;
  head_branch?: unknown;
  event?: unknown;
  status?: unknown;
  conclusion?: unknown;
  path?: unknown;
  repository?: { full_name?: unknown };
  head_repository?: { full_name?: unknown };
}

/**
 * Did the deploy workflow succeed on a push to `main` of `repo` for exactly this commit? Asks GitHub's public API
 * (no token needed for a public repo; a token lifts the rate limit and is dropped if GitHub refuses it). Runs from a
 * fork, a pull request, another branch or another workflow never count. `pending`: no run yet or still running;
 * `failed`: every run ended without success (a cancelled run counts as failed: a newer commit replaced it);
 * `unknown`: GitHub could not answer.
 */
export async function ciStatus(o: {
  repo: string;
  sha: string;
  token?: string | null;
  fetch?: typeof fetch;
  apiBase?: string;
  timeoutMs?: number;
}): Promise<CiState> {
  if (!SHA_RE.test(o.sha)) return 'unknown';
  const base = (o.apiBase ?? 'https://api.github.com').replace(/\/+$/, '');
  const url = `${base}/repos/${o.repo}/actions/workflows/${WORKFLOW_FILE}/runs?head_sha=${o.sha}&branch=main&event=push&per_page=20`;
  const get = async (token: string | null) => {
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hollowmarch-server' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return (o.fetch ?? fetch)(url, { headers, signal: AbortSignal.timeout(o.timeoutMs ?? 20_000) });
  };
  let body: { workflow_runs?: unknown };
  try {
    let r = await get(o.token ?? null);
    if ((r.status === 401 || r.status === 403) && o.token) r = await get(null); // a token without that right: go public
    if (r.status !== 200) return 'unknown';
    body = (await r.json()) as { workflow_runs?: unknown };
  } catch {
    return 'unknown';
  }
  if (!Array.isArray(body.workflow_runs)) return 'unknown';
  const repo = o.repo.toLowerCase();
  const name = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : '');
  const runs = (body.workflow_runs as Run[]).filter(
    (r) =>
      r &&
      r.head_sha === o.sha &&
      r.head_branch === 'main' &&
      r.event === 'push' &&
      typeof r.path === 'string' &&
      r.path.split('@')[0] === `.github/workflows/${WORKFLOW_FILE}` &&
      name(r.repository?.full_name) === repo &&
      name(r.head_repository?.full_name) === repo,
  );
  if (runs.some((r) => r.status === 'completed' && r.conclusion === 'success')) return 'success';
  if (!runs.length || runs.some((r) => r.status !== 'completed')) return 'pending';
  return 'failed';
}

/**
 * `HM_UPDATE_FAKE_CI=pass` skips the GitHub check, for the end-to-end test of the updater on a local bare clone only.
 * Refused (an error: the supervisor does not start) unless the config is test mode AND the origin is a local folder,
 * so a service fetching from GitHub can never run a commit CI did not pass. It is an environment variable only, never
 * a config key, so it cannot stay behind in `config.json`.
 */
export function fakeCi(config: Pick<ServerConfig, 'mode' | 'updateOrigin'>, env: NodeJS.ProcessEnv = process.env): { on: boolean; error?: string } {
  const v = env.HM_UPDATE_FAKE_CI;
  if (v === undefined || v === '') return { on: false };
  if (v !== 'pass') return { on: false, error: 'HM_UPDATE_FAKE_CI only takes "pass"' };
  if (config.mode !== 'test') return { on: false, error: 'HM_UPDATE_FAKE_CI is refused in service mode' };
  if (!config.updateOrigin || /^https:/i.test(config.updateOrigin)) {
    return { on: false, error: 'HM_UPDATE_FAKE_CI needs updateOrigin set to a local folder (never GitHub)' };
  }
  return { on: true };
}

// ---------------------------------------------------------------------------------------------------------------
// The supervisor's clone

export interface GitDeps {
  run: Runner;
  git?: string;
  signal?: AbortSignal;
}

/** The repository the updater fetches from. */
export const originOf = (c: Pick<ServerConfig, 'repo' | 'updateOrigin'>) => c.updateOrigin || `https://github.com/${c.repo}.git`;

/**
 * Every git command names the bare clone with `--git-dir` (never found from the working folder): machines with
 * `safe.bareRepository=explicit` (a common hardening, set on the test PC) refuse a bare repository found implicitly.
 *
 * Fetches `main` into the supervisor's bare clone (created on first use) and returns its commit, or an error. Only
 * `refs/heads/main` is fetched, into `refs/remotes/origin/main`: no tags, no other branch, no pull request refs.
 */
export async function fetchMain(c: Pick<ServerConfig, 'repo' | 'updateOrigin' | 'repoDir'>, d: GitDeps): Promise<{ sha: string } | { error: string }> {
  const git = d.git ?? 'git';
  if (!existsSync(join(c.repoDir, 'HEAD'))) {
    await fsp.mkdir(c.repoDir, { recursive: true });
    const init = await d.run(git, ['init', '--bare', '--quiet', c.repoDir], { cwd: c.repoDir, timeoutMs: 60_000, signal: d.signal });
    if (init.code !== 0) return { error: `git init failed (${init.code})` };
  }
  const f = await d.run(git, ['--git-dir', c.repoDir, 'fetch', '--quiet', '--no-tags', originOf(c), '+refs/heads/main:refs/remotes/origin/main'], {
    cwd: c.repoDir,
    timeoutMs: 300_000,
    signal: d.signal,
  });
  if (f.code !== 0) {
    // git's last line says why (network, proxy, certificate...): public, no secret in it
    const why = f.out.trim().split(/\r?\n/).pop()?.replace(/[^\x20-\x7e]/g, '').slice(0, 200) ?? '';
    return { error: `git fetch failed (${f.code ?? 'no exit code'})${why ? `: ${why}` : ''}` };
  }
  const r = await d.run(git, ['--git-dir', c.repoDir, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'], { cwd: c.repoDir, timeoutMs: 60_000, signal: d.signal });
  const sha = r.out.trim();
  if (r.code !== 0 || !SHA_RE.test(sha)) return { error: 'origin/main is not a commit id' };
  return { sha };
}

// ---------------------------------------------------------------------------------------------------------------
// Releases and the state file

export interface ReleaseInfo {
  format: number;
  sha: string;
  version: string;
  builtAt: number;
}

export interface UpdaterState {
  format: number;
  /** The release the supervisor runs, and the one before it (the rollback target). */
  current: string | null;
  previous: string | null;
  /** Commits that failed their health check (or failed to build `BUILD_ATTEMPTS` times): never tried again. */
  bad: string[];
  /** Build failures so far, per commit. */
  attempts: Record<string, number>;
  /** The backup taken before switching `from` -> `to`: restored if `from` meets data newer than it reads. */
  updateBackup: { dir: string; from: string | null; to: string } | null;
  updatedAt: number;
}

export const releaseDir = (releasesDir: string, sha: string) => {
  if (!SHA_RE.test(sha)) throw new Error('not a commit id');
  return join(releasesDir, sha);
};
const stateFile = (releasesDir: string) => join(releasesDir, 'state.json');

export const emptyState = (): UpdaterState => ({ format: STATE_FORMAT, current: null, previous: null, bad: [], attempts: {}, updateBackup: null, updatedAt: 0 });

/** Reads the state; anything that is not a commit id is dropped (the file is ours, but never trusted blindly). */
export async function readState(releasesDir: string): Promise<UpdaterState> {
  let raw: Partial<UpdaterState>;
  try {
    raw = JSON.parse(await fsp.readFile(stateFile(releasesDir), 'utf8'));
  } catch {
    return emptyState();
  }
  const sha = (v: unknown) => (typeof v === 'string' && SHA_RE.test(v) ? v : null);
  const st = emptyState();
  st.current = sha(raw.current);
  st.previous = sha(raw.previous);
  st.bad = Array.isArray(raw.bad) ? raw.bad.filter((s): s is string => !!sha(s)).slice(-BAD_KEEP) : [];
  for (const [k, v] of Object.entries(raw.attempts ?? {})) if (sha(k) && Number.isInteger(v)) st.attempts[k] = v as number;
  const ub = raw.updateBackup;
  if (ub && typeof ub.dir === 'string' && sha(ub.to)) st.updateBackup = { dir: ub.dir, from: sha(ub.from), to: ub.to };
  st.updatedAt = Number(raw.updatedAt) || 0;
  return st;
}

export async function writeState(releasesDir: string, st: UpdaterState, now = Date.now()) {
  await fsp.mkdir(releasesDir, { recursive: true });
  st.updatedAt = now;
  const tmp = `${stateFile(releasesDir)}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(st, null, 1) + '\n');
  await fsp.rename(tmp, stateFile(releasesDir));
}

/** A finished release (its `release.json` matches), or null. */
export async function readRelease(releasesDir: string, sha: string): Promise<ReleaseInfo | null> {
  if (!SHA_RE.test(sha)) return null;
  try {
    const r = JSON.parse(await fsp.readFile(join(releasesDir, sha, 'release.json'), 'utf8')) as ReleaseInfo;
    return r && r.sha === sha && typeof r.version === 'string' ? r : null;
  } catch {
    return null;
  }
}

/** Folder names under `releasesDir` that are releases (finished or not). */
export async function releaseNames(releasesDir: string): Promise<string[]> {
  const names = await fsp.readdir(releasesDir).catch(() => [] as string[]);
  return names.filter((n) => SHA_RE.test(n));
}

/** Removes a release folder and its git worktree entry. */
export async function removeRelease(c: Pick<ServerConfig, 'releasesDir' | 'repoDir'>, sha: string, d: GitDeps) {
  const dir = releaseDir(c.releasesDir, sha);
  const git = d.git ?? 'git';
  if (existsSync(join(c.repoDir, 'HEAD'))) await d.run(git, ['--git-dir', c.repoDir, 'worktree', 'remove', '--force', dir], { cwd: c.repoDir, timeoutMs: 120_000 });
  await fsp.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  if (existsSync(join(c.repoDir, 'HEAD'))) await d.run(git, ['--git-dir', c.repoDir, 'worktree', 'prune'], { cwd: c.repoDir, timeoutMs: 60_000 });
}

export interface BuildDeps extends GitDeps {
  /** `[node, npm-cli.js]` (see `npmCommand`). */
  npm: string[];
  log: (line: string) => void;
  now?: () => number;
}

/**
 * Builds `sha` into `<releasesDir>/<sha>`: a git worktree of the supervisor's clone, `npm ci`, `npm run build`,
 * `npm run server:build` (which checks the `dist-server/` layout), then `npm prune --omit=dev` (the server runs on
 * Node built-ins: dev tools are dead weight on a shared machine) and `release.json` last, so a folder without it is
 * an unfinished build. A failed build leaves nothing behind.
 */
export async function buildRelease(
  c: Pick<ServerConfig, 'releasesDir' | 'repoDir' | 'runLogDir'>,
  sha: string,
  d: BuildDeps,
): Promise<{ ok: true; info: ReleaseInfo } | { ok: false; step: string; code: number | null; out: string }> {
  const dir = releaseDir(c.releasesDir, sha);
  const git = d.git ?? 'git';
  const now = d.now ?? Date.now;
  await fsp.mkdir(c.releasesDir, { recursive: true });
  await fsp.mkdir(c.runLogDir, { recursive: true });
  const logFile = join(c.runLogDir, `build-${short(sha)}.log`);
  if (existsSync(dir)) await removeRelease(c, sha, d); // an unfinished build from an earlier try
  const [npm, ...npmPre] = d.npm;
  const steps: [string, string, string[], string, number][] = [
    ['worktree prune', git, ['--git-dir', c.repoDir, 'worktree', 'prune'], c.repoDir, 60_000],
    ['checkout', git, ['--git-dir', c.repoDir, 'worktree', 'add', '--detach', '--quiet', dir, sha], c.repoDir, 300_000],
    ['npm ci', npm, [...npmPre, 'ci', '--include=dev', '--no-audit', '--no-fund'], dir, 900_000],
    ['client build', npm, [...npmPre, 'run', 'build'], dir, 900_000],
    ['server build', npm, [...npmPre, 'run', 'server:build'], dir, 600_000],
  ];
  const fail = async (step: string, code: number | null, out: string) => {
    await removeRelease(c, sha, d);
    return { ok: false as const, step, code, out };
  };
  for (const [step, cmd, args, cwd, timeoutMs] of steps) {
    d.log(`update: ${short(sha)} ${step}`);
    const r = await d.run(cmd, args, { cwd, timeoutMs, logFile, signal: d.signal });
    if (r.code !== 0) return fail(step, r.code, r.out);
  }
  if (!existsSync(join(dir, 'dist', 'index.html')) || !existsSync(join(dir, 'dist-server', 'main.js'))) return fail('outputs', null, 'dist/ or dist-server/ missing');
  let version = '';
  try {
    version = String(JSON.parse(await fsp.readFile(join(dir, 'package.json'), 'utf8')).version ?? '');
  } catch {
    // checked below
  }
  if (!/^\d+\.\d+\.\d+$/.test(version)) return fail('version', null, 'package.json has no version');
  const pruned = await d.run(npm, [...npmPre, 'prune', '--omit=dev', '--no-audit', '--no-fund'], { cwd: dir, timeoutMs: 300_000, logFile, signal: d.signal });
  if (pruned.code !== 0) d.log(`update: ${short(sha)} npm prune failed (${pruned.code}): the release keeps its dev tools`);
  const info: ReleaseInfo = { format: RELEASE_FORMAT, sha, version, builtAt: now() };
  await fsp.writeFile(join(dir, 'release.json'), JSON.stringify(info, null, 1) + '\n');
  await pruneBuildLogs(c.runLogDir);
  return { ok: true, info };
}

async function pruneBuildLogs(dir: string) {
  const logs = (await fsp.readdir(dir).catch(() => [] as string[])).filter((n) => /^build-[0-9a-f]{10}\.log$/.test(n));
  if (logs.length <= BUILD_LOGS_KEEP) return;
  const dated = await Promise.all(logs.map(async (n) => ({ n, t: (await fsp.stat(join(dir, n)).catch(() => null))?.mtimeMs ?? 0 })));
  dated.sort((a, b) => b.t - a.t);
  for (const { n } of dated.slice(BUILD_LOGS_KEEP)) await fsp.rm(join(dir, n), { force: true });
}

/** Keeps `current`, `previous` and the newest finished releases up to `keep`; removes the rest (and unfinished ones). */
export async function pruneReleases(c: Pick<ServerConfig, 'releasesDir' | 'repoDir'>, st: UpdaterState, keep: number, d: GitDeps): Promise<number> {
  const names = await releaseNames(c.releasesDir);
  const infos = await Promise.all(names.map(async (sha) => ({ sha, info: await readRelease(c.releasesDir, sha) })));
  const protect = new Set([st.current, st.previous].filter((s): s is string => !!s));
  const finished = infos.filter((r) => r.info && !protect.has(r.sha)).sort((a, b) => b.info!.builtAt - a.info!.builtAt);
  const keepSet = new Set([...protect, ...finished.slice(0, Math.max(0, keep - protect.size)).map((r) => r.sha)]);
  let removed = 0;
  for (const { sha } of infos) {
    if (keepSet.has(sha)) continue;
    await removeRelease(c, sha, d);
    removed++;
  }
  return removed;
}

// ---------------------------------------------------------------------------------------------------------------
// Data: the pre-update backup and its restore

/** True when the data folder has been used by a server (a first install has nothing to back up). */
export const hasData = (dataDir: string) => existsSync(join(dataDir, 'server.json'));

/** The pre-update backup (S1.5's `backupNow(ctx, 'update')`), taken while the server is stopped. Returns its folder. */
export async function preUpdateBackup(config: ServerConfig, version: string, log: (line: string) => void): Promise<string> {
  return (await backupNow({ ...config, version, log }, 'update')).dir;
}

/**
 * Puts a backup back as the data folder: the newer folder is moved aside (`<dataDir>.replaced-<stamp>`, never
 * deleted), and since a backup holds no secrets, the admin key and the GitHub token come back from that folder.
 */
export async function restoreBackup(dataDir: string, backupDir: string, log: (line: string) => void): Promise<void> {
  const r = await importData(dataDir, backupDir, { force: true });
  if (r.replaced) {
    const from = join(r.replaced, 'secrets');
    if (existsSync(from)) await fsp.cp(from, join(dataDir, 'secrets'), { recursive: true, force: false, errorOnExist: false });
  }
  log(`restore: the data folder is back to the pre-update backup (${r.files} files); the newer one was moved to ${r.replaced ?? 'nowhere'}`);
}
