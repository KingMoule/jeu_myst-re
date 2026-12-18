// The supervisor (docs/design/server-s1.md "Operations", S1.7): `node dist-server/run.js [--config <file>]`, started
// by hand on the test PC or by the OS service on the final machine (server/setup.ts writes it).
//
// - Runs the current release's server as a child process with an IPC channel; stops it cleanly with the IPC
//   `shutdown` message (the server saves first; on Windows a parent cannot send a catchable signal).
// - Restarts it after a crash with backoff (1 s .. 60 s); 5 crashes in 10 minutes and it stays down.
// - The updater, every `updateEveryMin`: fetch `main` into its own clone; when it moved and the deploy workflow passed
//   on that exact commit, build it into `releases/<sha>`; stop the server, take the pre-update backup, switch, start,
//   health-check (`/api/health`, `/status` version); on failure roll back and never try that commit again.
// - Data format guard: when a rolled-back build meets data newer than it reads (the server exits with
//   `EXIT_DATA_NEWER`), the pre-update backup is restored and the build started again.
// Everything slow or external (commands, GitHub, the child process, health checks, backups) is injected: tests drive
// it with fakes (tests/server-run.test.ts).
import { spawn } from 'node:child_process';
import type { EventEmitter } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { constants as osConstants, setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';
import { EXIT_DATA_NEWER, heapCapMB, loadConfig, type ServerConfig } from './config';
import { openLog } from './log';
import { readToken } from './reports';
import { lockData } from './storage';
import {
  BAD_KEEP,
  BUILD_ATTEMPTS,
  buildRelease,
  ciStatus,
  cleanEnv,
  fakeCi,
  fetchMain,
  hasData,
  npmCommand,
  preUpdateBackup,
  pruneReleases,
  readRelease,
  readState,
  releaseDir,
  releaseNames,
  removeRelease,
  restoreBackup,
  short,
  spawnRunner,
  writeState,
  type CiState,
  type ReleaseInfo,
  type Runner,
  type UpdaterState,
} from './updater';

/** Restart delays after consecutive crashes. */
export const BACKOFF_MS = [1000, 2000, 5000, 15_000, 60_000];
/** Crashes within `CRASH_WINDOW_MS` that keep the server down. */
export const CRASH_CAP = 5;
export const CRASH_WINDOW_MS = 10 * 60_000;

/** What the supervisor needs from a child process (a real `ChildProcess`, or a fake in tests). */
export interface ChildLike extends EventEmitter {
  pid?: number;
  send(message: unknown): boolean;
  kill(signal?: NodeJS.Signals | number): boolean;
}

export interface SupervisorDeps {
  config: ServerConfig;
  /** The config file the supervisor read: passed on to the server (`--config`). */
  configFile: string | null;
  log: (line: string) => void;
  now?: () => number;
  run: Runner;
  git?: string;
  /** `[node, npm-cli.js]`; null: the updater cannot build here. */
  npm: string[] | null;
  ci: (sha: string) => Promise<CiState>;
  spawnServer: (dir: string, o: { heapMB: number; configFile: string | null }) => ChildLike;
  /** One health probe: true when `/api/health` answers and `/status` shows `version` running. */
  health: (url: string, version: string) => Promise<boolean>;
  /** The pre-update backup (server stopped); returns its folder. */
  backup: (version: string) => Promise<string>;
  restore: (backupDir: string) => Promise<void>;
  backoffMs?: number[];
  listenTimeoutMs?: number;
  healthTimeoutMs?: number;
  healthEveryMs?: number;
  stopTimeoutMs?: number;
}

export type Outcome =
  | 'off'
  | 'stopping'
  | 'fetch-failed'
  | 'up-to-date'
  | 'bad'
  | 'ci-pending'
  | 'ci-failed'
  | 'ci-unknown'
  | 'build-failed'
  | 'backup-failed'
  | 'updated'
  | 'install-failed'
  | 'rolled-back';

interface Running {
  child: ChildLike;
  sha: string;
  version: string;
  startedAt: number;
  /** Resolves with the address once the server reports `listening`, or null if it exits first. */
  listening: Promise<{ url: string } | null>;
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  exitCode?: number | null;
  /** A stop we asked for: not a crash. */
  stopping: boolean;
  /** Crashes restart it (false while an update decides about it). */
  managed: boolean;
}

const delay = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export class Supervisor {
  private d: SupervisorDeps;
  private now: () => number;
  private state: UpdaterState | null = null;
  private child: Running | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private stopping = false;
  private crashes: number[] = [];
  private consecutive = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private updateTimer: ReturnType<typeof setTimeout> | null = null;
  private abort = new AbortController();
  private lastNote = '';
  /** Stayed down after a crash loop or an unreadable data folder (a successful update clears it). */
  down = false;
  /** Children started so far (tests). */
  spawned = 0;

  constructor(d: SupervisorDeps) {
    this.d = d;
    this.now = d.now ?? Date.now;
  }

  get running(): { sha: string; version: string; managed: boolean } | null {
    return this.child ? { sha: this.child.sha, version: this.child.version, managed: this.child.managed } : null;
  }
  get current(): UpdaterState | null {
    return this.state;
  }

  /** One operation at a time: updates, restarts and the start itself never overlap. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  private async save() {
    await writeState(this.d.config.releasesDir, this.state!, this.now());
  }

  /** Reads the state, drops unfinished builds, starts the current release, and schedules the updater. */
  async start(): Promise<void> {
    await this.serial(async () => {
      const c = this.d.config;
      this.state = await readState(c.releasesDir);
      const st = this.state;
      for (const sha of await releaseNames(c.releasesDir)) {
        if (!(await readRelease(c.releasesDir, sha)) && sha !== st.current) await removeRelease(c, sha, this.git());
      }
      if (st.current && !(await readRelease(c.releasesDir, st.current))) {
        this.d.log(`error supervisor: release ${short(st.current)} is missing: waiting for the updater`);
        st.current = null;
        await this.save();
      }
      if (st.current) {
        const info = (await readRelease(c.releasesDir, st.current))!;
        this.launch(st.current, info.version, true);
      } else {
        this.d.log('supervisor: no release installed yet');
      }
    });
    if (this.updaterOn()) this.scheduleUpdate(this.state?.current ? 60_000 : 1000);
    else if (!this.state?.current) this.d.log('error supervisor: no release installed and the updater is off: nothing to run');
  }

  private updaterOn() {
    return this.d.config.updateEveryMin > 0 && !!this.d.npm;
  }

  private scheduleUpdate(ms: number) {
    if (this.stopping) return;
    this.updateTimer = setTimeout(() => {
      this.updateTimer = null;
      void this.checkForUpdate()
        .catch((e) => this.d.log(`error update: ${(e as Error)?.message ?? e}`))
        .finally(() => this.scheduleUpdate(this.d.config.updateEveryMin * 60_000));
    }, ms);
    // never unref'd: with no release yet (or after a crash loop) this timer is all that keeps the supervisor alive, and
    // the next update is what brings the server (back) up; an unref'd timer let it exit at once on a fresh install
  }

  private git() {
    return { run: this.d.run, git: this.d.git, signal: this.abort.signal };
  }

  /** Logs a note once until it changes (a pending CI or an offline fetch every 5 minutes is one line, not hundreds). */
  private note(line: string) {
    if (line === this.lastNote) return;
    this.lastNote = line;
    this.d.log(line);
  }

  // -------------------------------------------------------------------------------------------------------------
  // The child

  /** Starts a release's server. Null while stopping. */
  private launch(sha: string, version: string, managed: boolean): Running | null {
    if (this.stopping) return null;
    const dir = releaseDir(this.d.config.releasesDir, sha);
    const child = this.d.spawnServer(dir, { heapMB: heapCapMB(this.d.config), configFile: this.d.configFile });
    this.spawned++;
    let onListen: (v: { url: string } | null) => void = () => {};
    const listening = new Promise<{ url: string } | null>((ok) => (onListen = ok));
    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((ok) => {
      child.once('exit', (code: number | null, signal: NodeJS.Signals | null) => {
        run.exitCode = code;
        onListen(null);
        ok({ code, signal });
      });
      child.once('error', () => {
        run.exitCode = null;
        onListen(null);
        ok({ code: null, signal: null });
      });
    });
    const run: Running = { child, sha, version, startedAt: this.now(), listening, exited, stopping: false, managed };
    child.on('message', (m: unknown) => {
      const msg = m as { event?: unknown; url?: unknown };
      if (msg && msg.event === 'listening' && typeof msg.url === 'string' && /^http:\/\/[^\s/]+$/.test(msg.url)) onListen({ url: msg.url });
    });
    this.child = run;
    void exited.then(({ code, signal }) => {
      if (this.child === run) this.child = null;
      if (!run.stopping && run.managed && !this.stopping) {
        void this.serial(() => this.onCrash(run, code, signal)).catch((e) => this.d.log(`error supervisor: ${(e as Error)?.message ?? e}`));
      }
    });
    return run;
  }

  /** Asks the server to stop (it saves first); kills it if it does not exit in time. */
  private async stopChild(): Promise<void> {
    const run = this.child;
    if (!run) return;
    run.stopping = true;
    try {
      run.child.send({ cmd: 'shutdown' });
    } catch {
      // the channel is gone: the kill below
    }
    const t = this.d.stopTimeoutMs ?? 20_000;
    const done = await Promise.race([run.exited.then(() => true), delay(t).then(() => false)]);
    if (!done) {
      this.d.log(`error supervisor: the server did not stop within ${Math.round(t / 1000)} s: killed`);
      run.child.kill('SIGKILL');
      await Promise.race([run.exited, delay(5000)]);
    }
    if (this.child === run) this.child = null;
  }

  /** Starts a release and waits until it serves `version` (or exits, or the time is up). */
  private async launchChecked(sha: string, version: string): Promise<{ ok: boolean; code?: number | null; run: Running | null }> {
    const run = this.launch(sha, version, false);
    if (!run) return { ok: false, run };
    const listenT = this.d.listenTimeoutMs ?? 30_000;
    const l = await Promise.race([run.listening, delay(listenT).then(() => null)]);
    if (l) {
      const deadline = this.now() + (this.d.healthTimeoutMs ?? 60_000);
      while (run.exitCode === undefined && !this.stopping) {
        if (await this.d.health(l.url, version)) return { ok: true, run };
        if (this.now() >= deadline) break;
        await delay(this.d.healthEveryMs ?? 1000);
      }
    }
    // let a child that is on its way out report its exit code (the data format guard reads it)
    await Promise.race([run.exited, delay(200)]);
    return { ok: false, code: run.exitCode, run };
  }

  /** The data format guard may restore only the backup taken when updating away from this very release. */
  private canRestore(sha: string) {
    const ub = this.state?.updateBackup;
    return !!ub && ub.from === sha;
  }

  private async restoreFor(sha: string): Promise<boolean> {
    const ub = this.state!.updateBackup!;
    this.d.log(`supervisor: release ${short(sha)} finds data newer than it reads: restoring the pre-update backup`);
    try {
      await this.d.restore(ub.dir);
    } catch (e) {
      this.d.log(`error supervisor: the restore failed: ${(e as Error).message}`);
      return false;
    }
    this.state!.updateBackup = null; // once: a second restore would lose what was played since
    await this.save();
    return true;
  }

  /** Starts a release checked, with the data format guard; marks it managed when healthy. */
  private async startChecked(sha: string, version: string): Promise<boolean> {
    let r = await this.launchChecked(sha, version);
    if (!r.ok && r.code === EXIT_DATA_NEWER && this.canRestore(sha) && !this.stopping) {
      await this.stopChild();
      if (await this.restoreFor(sha)) r = await this.launchChecked(sha, version);
    }
    if (r.ok && r.run) r.run.managed = true;
    return r.ok;
  }

  private async onCrash(run: Running, code: number | null, signal: NodeJS.Signals | null) {
    if (this.stopping || this.child) return;
    const st = this.state!;
    if (code === EXIT_DATA_NEWER) {
      if (this.canRestore(run.sha) && (await this.restoreFor(run.sha))) {
        this.launch(run.sha, run.version, true);
        return;
      }
      this.down = true;
      this.d.log(`error supervisor: the data folder is newer than release ${short(run.sha)} reads: staying down (restore a backup or wait for an update)`);
      return;
    }
    const t = this.now();
    if (t - run.startedAt > CRASH_WINDOW_MS) this.consecutive = 0;
    this.crashes = [...this.crashes.filter((at) => t - at < CRASH_WINDOW_MS), t];
    this.consecutive++;
    if (this.crashes.length >= CRASH_CAP) {
      this.down = true;
      this.d.log(`error supervisor: the server crashed ${this.crashes.length} times in ${CRASH_WINDOW_MS / 60_000} minutes: staying down until an update or a restart`);
      return;
    }
    const backoff = this.d.backoffMs ?? BACKOFF_MS;
    const wait = backoff[Math.min(this.consecutive - 1, backoff.length - 1)];
    this.d.log(`error supervisor: the server exited (${code ?? signal ?? 'unknown'}): restart in ${Math.round(wait / 1000)} s`);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      void this.serial(async () => {
        if (!this.stopping && !this.child && st.current === run.sha) this.launch(run.sha, run.version, true);
      }).catch((e) => this.d.log(`error supervisor: ${(e as Error)?.message ?? e}`));
    }, wait);
  }

  // -------------------------------------------------------------------------------------------------------------
  // The updater

  /** One update check; returns what happened. */
  checkForUpdate(): Promise<Outcome> {
    return this.serial(() => this.update());
  }

  private async update(): Promise<Outcome> {
    if (this.stopping) return 'stopping';
    if (!this.updaterOn()) return 'off';
    const c = this.d.config;
    const st = this.state ?? (this.state = await readState(c.releasesDir));
    const fetched = await fetchMain(c, this.git());
    if ('error' in fetched) {
      this.note(`update: ${fetched.error}: trying again in ${c.updateEveryMin} min`);
      return this.stopping ? 'stopping' : 'fetch-failed';
    }
    const sha = fetched.sha;
    if (sha === st.current) {
      this.note(`update: up to date (${short(sha)})`);
      return 'up-to-date';
    }
    if (st.bad.includes(sha)) {
      this.note(`update: ${short(sha)} is marked bad: waiting for a newer commit`);
      return 'bad';
    }
    const ci = await this.d.ci(sha);
    if (ci !== 'success') {
      this.note(`update: ${short(sha)} CI ${ci}: not installed`);
      return ci === 'pending' ? 'ci-pending' : ci === 'failed' ? 'ci-failed' : 'ci-unknown';
    }
    let info = await readRelease(c.releasesDir, sha);
    if (!info) {
      this.d.log(`update: building ${short(sha)}`);
      const b = await buildRelease(c, sha, { ...this.git(), npm: this.d.npm!, log: this.d.log, now: this.now });
      if (!b.ok) {
        if (this.stopping) return 'stopping';
        const n = (st.attempts[sha] ?? 0) + 1;
        st.attempts[sha] = n;
        if (n >= BUILD_ATTEMPTS) this.markBad(sha);
        await this.save();
        this.d.log(`error update: ${short(sha)} ${b.step} failed (${b.code ?? 'no exit code'}), try ${n} of ${BUILD_ATTEMPTS}; the server was not touched`);
        this.lastNote = '';
        return 'build-failed';
      }
      info = b.info;
      delete st.attempts[sha];
    }
    if (this.stopping) return 'stopping';
    return this.switchTo(sha, info);
  }

  private markBad(sha: string) {
    const st = this.state!;
    st.bad = [...st.bad.filter((s) => s !== sha), sha].slice(-BAD_KEEP);
    delete st.attempts[sha];
  }

  /** Stop, back up, switch, start, check; roll back on failure. */
  private async switchTo(sha: string, info: ReleaseInfo): Promise<Outcome> {
    const c = this.d.config;
    const st = this.state!;
    const from = st.current;
    const fromInfo = from ? await readRelease(c.releasesDir, from) : null;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    await this.stopChild(); // the server saves everything first
    if (this.stopping) return 'stopping';
    let backupDir: string | null = null;
    if (hasData(c.dataDir)) {
      try {
        backupDir = await this.d.backup(fromInfo?.version ?? info.version);
      } catch (e) {
        this.d.log(`error update: the pre-update backup failed (${(e as Error).message}): staying on ${short(from)}`);
        if (from && fromInfo) await this.startChecked(from, fromInfo.version);
        return 'backup-failed';
      }
    }
    st.previous = from;
    st.current = sha;
    st.updateBackup = backupDir ? { dir: backupDir, from, to: sha } : null;
    await this.save();
    this.d.log(`update: switching ${short(from)} -> ${short(sha)} (v${info.version})`);
    if (await this.startChecked(sha, info.version)) {
      this.down = false;
      this.crashes = [];
      this.consecutive = 0;
      this.lastNote = '';
      const removed = await pruneReleases(c, st, c.releasesKeep, this.git());
      this.d.log(`update: v${info.version} (${short(sha)}) is running${removed ? `, ${removed} old release${removed > 1 ? 's' : ''} removed` : ''}`);
      return 'updated';
    }
    await this.stopChild();
    if (this.stopping) {
      // stopped before the check could finish: the next start runs the release that was known good, and the
      // updater tries this one again (its build is kept)
      st.current = from;
      st.previous = null;
      await this.save();
      return 'stopping';
    }
    this.markBad(sha);
    st.current = from;
    st.previous = null;
    await this.save();
    this.lastNote = '';
    if (!from || !fromInfo) {
      this.d.log(`error update: ${short(sha)} failed its health check and there is no earlier release: marked bad, waiting for a newer commit`);
      await removeRelease(c, sha, this.git());
      return 'install-failed';
    }
    this.d.log(`error update: ${short(sha)} failed its health check: marked bad, back to ${short(from)}`);
    const back = await this.startChecked(from, fromInfo.version);
    if (!back && !this.stopping) {
      this.d.log(`error update: ${short(from)} does not come back either: restarting it on crash rules`);
      if (!this.child) this.launch(from, fromInfo.version, true);
      else this.child.managed = true;
    }
    await removeRelease(c, sha, this.git());
    return 'rolled-back';
  }

  /** Stops the updater and the server (it saves first); no restart after this. */
  async stop(reason = 'stop'): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    this.d.log(`supervisor: stopping (${reason})`);
    if (this.updateTimer) clearTimeout(this.updateTimer);
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.abort.abort(); // a build in progress is killed; its folder is removed at the next start
    await this.stopChild();
    await Promise.race([this.queue, delay(20_000)]);
    await this.stopChild(); // a child an update started meanwhile
    this.d.log('supervisor: stopped');
  }
}

/** One health probe against a running server. */
export async function checkHealth(url: string, version: string, f: typeof fetch = fetch): Promise<boolean> {
  try {
    const h = await f(`${url}/api/health`, { signal: AbortSignal.timeout(3000) });
    if (h.status !== 200 || ((await h.json()) as { ok?: unknown }).ok !== true) return false;
    const s = await f(`${url}/status`, { signal: AbortSignal.timeout(3000) });
    if (s.status !== 200) return false;
    const j = (await s.json()) as { version?: unknown; state?: unknown };
    return j.version === version && j.state === 'running';
  } catch {
    return false;
  }
}

/** The real server child: `node --max-old-space-size=<cap> <release>/dist-server/main.js --config <file>`, serving
 * that release's `dist/` whatever the config says (`HM_BUILD_DIR`). */
export function spawnServer(dir: string, o: { heapMB: number; configFile: string | null }): ChildLike {
  const args = [`--max-old-space-size=${o.heapMB}`, join(dir, 'dist-server', 'main.js')];
  if (o.configFile) args.push('--config', o.configFile);
  return spawn(process.execPath, args, {
    cwd: dir,
    env: { ...cleanEnv(), HM_BUILD_DIR: join(dir, 'dist') },
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    windowsHide: true,
    shell: false,
  });
}

async function main() {
  let loaded;
  try {
    loaded = loadConfig();
  } catch (e) {
    console.log(`[hm-run] config error: ${(e as Error).message}`);
    process.exit(2);
  }
  const c = loaded.config;
  const fake = fakeCi(c);
  if (fake.error) {
    console.log(`[hm-run] ${fake.error}`);
    process.exit(2);
  }
  const log = openLog({ dir: c.runLogDir, name: 'supervisor', maxBytes: c.logMaxMB * 1048576, keep: c.logKeep, echo: (l) => console.log(`[hm-run] ${l}`) }).line;
  // one supervisor per server home: a second one (another terminal, or the service) stops here
  let lock;
  try {
    await mkdir(c.releasesDir, { recursive: true });
    lock = await lockData(c.releasesDir);
  } catch (e) {
    log(`error supervisor: ${(e as Error).message}`);
    process.exit(1);
  }
  if (c.mode === 'test') {
    try {
      setPriority(osConstants.priority.PRIORITY_BELOW_NORMAL); // builds and the server inherit it
    } catch {
      // not allowed here
    }
  }
  const npm = npmCommand();
  if (!npm) log('warning: npm-cli.js was not found next to this Node: the updater is off');
  if (fake.on) log('warning: HM_UPDATE_FAKE_CI=pass: the CI check is skipped (local test origin, test mode)');
  log(`supervisor: start pid=${process.pid} mode=${c.mode} releases=${c.releasesDir} updates=${c.updateEveryMin ? `every ${c.updateEveryMin} min` : 'off'}`);
  const sup = new Supervisor({
    config: c,
    configFile: loaded.file ? resolve(loaded.file) : null,
    log,
    run: spawnRunner(c.mode === 'test'),
    npm,
    ci: fake.on ? async () => 'success' : async (sha) => ciStatus({ repo: c.repo, sha, token: await readToken(c.dataDir) }),
    spawnServer,
    health: (url, version) => checkHealth(url, version),
    backup: (version) => preUpdateBackup(c, version, log),
    restore: (dir) => restoreBackup(c.dataDir, dir, log),
  });
  const stop = (why: string) => {
    sup.stop(why).then(
      async () => {
        await lock.release();
        process.exit(0);
      },
      () => process.exit(1),
    );
  };
  const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
  if (process.platform === 'win32') signals.push('SIGBREAK');
  for (const sig of signals) process.on(sig, () => stop(sig));
  process.on('message', (m) => {
    if (m && typeof m === 'object' && (m as { cmd?: unknown }).cmd === 'shutdown') stop('ipc');
  });
  process.on('uncaughtException', (e) => {
    log(`error supervisor uncaught: ${(e as Error)?.message ?? e}`);
    stop('error');
  });
  await sup.start();
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
const self = fileURLToPath(import.meta.url);
if (entry && (process.platform === 'win32' ? entry.toLowerCase() === self.toLowerCase() : entry === self)) {
  main().catch((e) => {
    console.log(`[hm-run] failed to start: ${(e as Error)?.message ?? e}`);
    process.exit(1);
  });
}
