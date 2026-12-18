// Operations inside the running server (docs/design/server-s1.md "Status and logs", "Operations"): the `/status`
// blocks beyond the basics (state, mode, saves, backups, disk, errors, the S2 tick placeholder), the disk budget, the
// error count, and the nightly backup schedule of service mode. Test mode runs no background job at all: the disk is
// measured at start, after a backup and when `/status` is read (at most once a minute).
import { promises as fsp } from 'node:fs';
import { constants as osConstants, setPriority } from 'node:os';
import { getHeapStatistics } from 'node:v8';
import { backupNow, listBackups, scheduleDaily, type BackupResult, type Timers } from './backup';
import { heapCapMB, type ServerConfig } from './config';
import type { Storage } from './storage';

/** How long measured disk numbers are reused before `/status` measures again. */
export const DISK_TTL_MS = 60_000;

export interface OpsStatus {
  state: 'running' | 'stopping';
  mode: 'test' | 'service';
  /** The heap cap this process runs with (`--max-old-space-size`), and the configured one. */
  heapMB: { limit: number; cap: number };
  saves: { lastAgoS: number | null; lastMs: number; failures: number; damaged: number };
  backups: { lastAgoS: number | null; kept: number; failures: number; nextInS: number | null };
  disk: { dataMB: number; backupsMB: number; budgetMB: number; over: boolean };
  errors: { count: number; lastAgoS: number | null };
  /** The realm tick arrives with S2: zeros until then. */
  tick: { hz: number; p50Ms: number; p95Ms: number; overruns: number };
}

const mb = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;
const agoS = (now: number, at: number) => (at > 0 ? Math.max(0, Math.floor((now - at) / 1000)) : null);

/** Bytes under a folder (0 when absent). Links are not followed. */
export async function folderBytes(dir: string): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const d of entries) {
    const p = `${dir}/${d.name}`;
    if (d.isDirectory()) total += await folderBytes(p);
    else if (d.isFile()) total += (await fsp.stat(p).catch(() => null))?.size ?? 0;
  }
  return total;
}

/** Wraps a log function to count error lines (lines whose first word is `error`). */
export function countErrors(log: (line: string) => void, now: () => number) {
  const stats = { count: 0, lastAt: 0 };
  return {
    stats,
    log(line: string) {
      if (/^error\b/i.test(line)) {
        stats.count++;
        stats.lastAt = now();
      }
      log(line);
    },
  };
}

export interface OpsOptions {
  config: ServerConfig;
  storage: Storage;
  version: string;
  log: (line: string) => void;
  now: () => number;
  errors: { count: number; lastAt: number };
  /** Writes what the server holds in memory before a backup. */
  flush: () => Promise<void>;
  timers?: Timers;
}

export interface Ops {
  status(): OpsStatus;
  /** A backup now (the server's own: nightly, or by hand through code). */
  backup(reason: 'nightly' | 'update' | 'manual'): Promise<BackupResult>;
  /** Measures the data and backup folders again, logs a warning when the data folder crosses its budget. */
  measure(): Promise<void>;
  /** Stops the schedule, waits for a running backup. */
  stop(): Promise<void>;
}

export async function startOps(o: OpsOptions): Promise<Ops> {
  const { config, now } = o;
  let state: OpsStatus['state'] = 'running';
  const disk = { dataBytes: 0, backupsBytes: 0, at: 0, over: false };
  const backups = { lastAt: 0, kept: 0, failures: 0 };
  let measuring: Promise<void> | null = null;
  let running: Promise<BackupResult> | null = null;

  const measure = () =>
    (measuring ??= (async () => {
      try {
        const [dataBytes, backupsBytes, list] = await Promise.all([folderBytes(config.dataDir), folderBytes(config.backupDir), listBackups(config.backupDir)]);
        disk.dataBytes = dataBytes;
        disk.backupsBytes = backupsBytes;
        disk.at = now();
        backups.kept = list.length;
        if (list.length) backups.lastAt = Math.max(backups.lastAt, list[list.length - 1].at);
        const over = dataBytes > config.diskBudgetMB * 1048576;
        if (over && !disk.over) o.log(`warning: the data folder is ${mb(dataBytes)} MB, over its budget of ${config.diskBudgetMB} MB (diskBudgetMB)`);
        if (!over && disk.over) o.log(`the data folder is back under its budget (${mb(dataBytes)} MB)`);
        disk.over = over;
      } finally {
        measuring = null;
      }
    })());

  const backup = (reason: 'nightly' | 'update' | 'manual') => {
    // one at a time: a second call waits for the running one, then makes its own
    const run = (running ?? Promise.resolve(null)).catch(() => null).then(() =>
      backupNow(
        {
          dataDir: config.dataDir,
          backupDir: config.backupDir,
          backupMirrorDir: config.backupMirrorDir,
          backupKeep: config.backupKeep,
          version: o.version,
          now,
          log: o.log,
          flush: o.flush,
        },
        reason,
      ),
    );
    running = run;
    return run.then(
      async (r) => {
        backups.lastAt = now();
        await measure();
        return r;
      },
      (e) => {
        backups.failures++;
        o.log(`error: backup ${reason} failed (${(e as NodeJS.ErrnoException).code ?? 'see the data folder'})`);
        throw e;
      },
    );
  };

  await measure();
  // service mode: the nightly backup (test mode: by hand, `npm run server:backup`)
  const nightly = config.mode === 'service' ? scheduleDaily(config.backupAt, () => backup('nightly'), { now, timers: o.timers }) : null;
  const heapLimit = Math.round(getHeapStatistics().heap_size_limit / 1048576);

  return {
    backup,
    measure,
    status() {
      const t = now();
      if (t - disk.at > DISK_TTL_MS && !measuring) void measure().catch(() => {});
      const s = o.storage.stats;
      return {
        state,
        mode: config.mode,
        heapMB: { limit: heapLimit, cap: heapCapMB(config) },
        saves: { lastAgoS: agoS(t, s.lastWriteAt), lastMs: s.lastWriteMs, failures: s.failures, damaged: s.corruptReads },
        backups: {
          lastAgoS: agoS(t, backups.lastAt),
          kept: backups.kept,
          failures: backups.failures,
          nextInS: nightly ? Math.max(0, Math.round((nightly.nextAt() - t) / 1000)) : null,
        },
        disk: { dataMB: mb(disk.dataBytes), backupsMB: mb(disk.backupsBytes), budgetMB: config.diskBudgetMB, over: disk.over },
        errors: { count: o.errors.count, lastAgoS: agoS(t, o.errors.lastAt) },
        tick: { hz: 0, p50Ms: 0, p95Ms: 0, overruns: 0 },
      };
    },
    async stop() {
      state = 'stopping';
      nightly?.stop();
      await running?.catch(() => {});
      await measuring?.catch(() => {});
    },
  };
}

/**
 * Process-level settings of the mode, called once by `main.ts` (never by in-process tests). Test mode lowers the
 * process priority where the OS allows it, so the owner can play and develop on the same PC. The heap cap is a launch
 * flag (`node --max-old-space-size=<MB>`: the npm scripts pass 512, the supervisor passes `heapCapMB`); a process
 * started without it gets a warning.
 */
export function applyProcessMode(config: ServerConfig, log: (line: string) => void) {
  if (config.mode === 'test') {
    try {
      setPriority(osConstants.priority.PRIORITY_BELOW_NORMAL);
      log('test mode: process priority below normal, no background jobs');
    } catch {
      log('test mode: no background jobs (the process priority could not be lowered here)');
    }
  }
  const limit = Math.round(getHeapStatistics().heap_size_limit / 1048576);
  const cap = heapCapMB(config);
  // the reported limit adds the young generation (about 200 MB on Node 24) to the flag's old-space size
  if (limit > cap + 384) log(`warning: the heap limit is ${limit} MB, above the ${cap} MB cap: start with node --max-old-space-size=${cap}`);
}
