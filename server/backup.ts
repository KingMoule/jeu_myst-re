// Backups (docs/design/server-s1.md "Backups, export and import"): a copy of the data folder's current files into
// `<backupDir>/<YYYY-MM-DD>T<HHmm>-<reason>/` with a manifest (sha256 per file), retention, an optional mirror, and
// the nightly schedule of service mode. The files the server writes are only ever replaced by rename, so a copy made
// while it runs never reads half a file.
//
// A backup folder and a directory export share one layout: `manifest.json` beside `data/<the files>`. `move.ts`
// verifies and imports either, so restoring a backup is `server:move import <backup folder>`.
import { createHash, randomBytes } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { dirname, join } from 'node:path';
import { RENAME_WAITS } from './storage';

/** The manifest's own format (backups and exports). */
export const MANIFEST_FORMAT = 1;
/** A file path inside an archive: lowercase segments, no `..`, no absolute path, no backslash. */
export const FILE_PATH = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/;
/** Pre-update backups kept (nightly and manual ones keep `backupKeep`). */
export const KEEP_UPDATE = 3;

export type BackupReason = 'nightly' | 'update' | 'manual';
const REASONS: BackupReason[] = ['nightly', 'update', 'manual'];
const BACKUP_NAME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})-(nightly|update|manual)(-\d+)?$/;

export interface FileEntry {
  path: string;
  bytes: number;
  sha256: string;
}

export interface Manifest {
  format: number;
  kind: 'backup' | 'export';
  createdAt: number;
  /** The server build that wrote it. */
  version: string;
  reason?: BackupReason;
  files: FileEntry[];
}

export const sha256hex = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** True for a path an archive may hold. */
export function validPath(p: unknown): p is string {
  return typeof p === 'string' && p.length <= 255 && FILE_PATH.test(p) && p.split('/').length <= 12;
}

/** Never part of a backup or an export: the lock, temp files, logs and the admin socket belong to a running server. */
const NEVER = new Set(['server.lock', 'tmp', 'logs', 'admin.sock']);

/**
 * The data folder's files as sorted relative paths (`/` separators). Backups leave out `secrets/` and the documents'
 * `.versions` folders; the machine move takes both. Names an archive could not hold are skipped and counted.
 */
export async function listData(dataDir: string, o: { secrets: boolean; versions: boolean }): Promise<{ files: string[]; skipped: number }> {
  const files: string[] = [];
  let skipped = 0;
  async function walk(abs: string, rel: string) {
    let entries;
    try {
      entries = await fsp.readdir(abs, { withFileTypes: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT' && rel) return; // removed while listing
      throw e;
    }
    for (const d of entries) {
      const path = rel ? `${rel}/${d.name}` : d.name;
      if (!rel && (NEVER.has(d.name) || (!o.secrets && d.name === 'secrets'))) continue;
      if (d.isDirectory()) {
        if (!o.versions && d.name.endsWith('.versions')) continue;
        if (!validPath(path)) skipped++;
        else await walk(join(abs, d.name), path);
      } else if (d.isFile()) {
        if (validPath(path)) files.push(path);
        else skipped++;
      } // links and special files are never data
    }
  }
  await walk(dataDir, '');
  files.sort();
  return { files, skipped };
}

/** Absolute path of an archive path under `root`. */
export const under = (root: string, path: string) => join(root, ...path.split('/'));

/** Creates a file's folders; secrets get owner-only modes (POSIX; on Windows the home folder's ACL applies). */
export async function writeEntry(root: string, path: string, data: Buffer) {
  const file = under(root, path);
  const secret = path.startsWith('secrets/');
  await fsp.mkdir(dirname(file), { recursive: true, mode: secret ? 0o700 : 0o777 });
  const fh = await fsp.open(file, 'wx', secret ? 0o600 : 0o666);
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
  if (secret && process.platform !== 'win32') {
    await fsp.chmod(dirname(file), 0o700);
    await fsp.chmod(file, 0o600);
  }
}

/** Rename with the storage's Windows retries (an antivirus or indexer may hold a file for a moment). */
export async function renameRetry(from: string, to: string) {
  for (let i = 0; ; i++) {
    try {
      return await fsp.rename(from, to);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? '';
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(code) || i >= RENAME_WAITS.length) throw e;
      await new Promise((ok) => setTimeout(ok, RENAME_WAITS[i]));
    }
  }
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
/** `YYYY-MM-DDTHHmm` in local time. */
export function stamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export interface BackupInfo {
  name: string;
  reason: BackupReason;
  /** From the name (local time, minute precision). */
  at: number;
}

/** The finished backups in a folder, oldest first (half-made `.partial-*` folders are not listed). */
export async function listBackups(dir: string): Promise<BackupInfo[]> {
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const out: BackupInfo[] = [];
  for (const name of names) {
    const m = BACKUP_NAME.exec(name);
    if (!m) continue;
    const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
    out.push({ name, reason: m[6] as BackupReason, at });
  }
  return out.sort((a, b) => a.at - b.at || (a.name < b.name ? -1 : 1));
}

/** Retention: the newest `keep` nightly and manual backups, the newest `KEEP_UPDATE` pre-update ones. */
export async function pruneBackups(dir: string, keep: number, now = Date.now()): Promise<number> {
  const all = await listBackups(dir);
  let pruned = 0;
  for (const reason of REASONS) {
    const mine = all.filter((b) => b.reason === reason);
    const limit = reason === 'update' ? KEEP_UPDATE : keep;
    for (const b of mine.slice(0, Math.max(0, mine.length - limit))) {
      await fsp.rm(join(dir, b.name), { recursive: true, force: true });
      pruned++;
    }
  }
  // half-made folders of a crashed run (an hour old: never one being written now)
  for (const name of await fsp.readdir(dir).catch(() => [] as string[])) {
    if (!name.startsWith('.partial-')) continue;
    const st = await fsp.stat(join(dir, name)).catch(() => null);
    if (st && now - st.mtimeMs > 3_600_000) await fsp.rm(join(dir, name), { recursive: true, force: true });
  }
  return pruned;
}

export interface BackupContext {
  dataDir: string;
  backupDir: string;
  backupMirrorDir: string;
  backupKeep: number;
  version: string;
  now?: () => number;
  log?: (line: string) => void;
  /** Writes what the running server holds in memory (pending saves) before the copy. */
  flush?: () => Promise<void>;
  /** Tests: after each file is read. */
  onRead?: (path: string) => unknown;
}

export interface BackupResult {
  name: string;
  dir: string;
  files: number;
  bytes: number;
  /** Data files an archive cannot name, left out. */
  skipped: number;
  mirrored: boolean;
  pruned: number;
}

/** A free folder name for a backup made at `ms` (`-2`, `-3`... for several in one minute). */
async function freeName(dir: string, ms: number, reason: BackupReason) {
  const base = `${stamp(ms)}-${reason}`;
  for (let i = 1; ; i++) {
    const name = i === 1 ? base : `${base}-${i}`;
    if (!(await fsp.stat(join(dir, name)).catch(() => null))) return name;
  }
}

/** Copies `src` (a finished backup) into `<destDir>/<name>` through a partial folder, checking every file. */
async function mirrorBackup(src: string, destDir: string, name: string, manifest: Manifest) {
  await fsp.mkdir(destDir, { recursive: true });
  const stage = join(destDir, `.partial-${randomBytes(4).toString('hex')}`);
  try {
    for (const f of manifest.files) {
      const data = await fsp.readFile(under(join(src, 'data'), f.path));
      if (data.length !== f.bytes || sha256hex(data) !== f.sha256) throw new Error('the backup changed while mirroring');
      await writeEntry(join(stage, 'data'), f.path, data);
    }
    await fsp.copyFile(join(src, 'manifest.json'), join(stage, 'manifest.json'));
    // same name = the same backup (a mirror is ours alone): the fresh copy replaces an older one
    await fsp.rm(join(destDir, name), { recursive: true, force: true });
    await renameRetry(stage, join(destDir, name));
  } catch (e) {
    await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
}

/** Tries, and the wait between two (ms), for a realm's files to hold still while they are read. */
const REALM_TRIES = 40;
const REALM_WAIT_MS = 250;

/**
 * S3.6a: the files of the realm whose document is `state`, as one moment. A save writes `state` first, with a copy of everyone
 * it may have traded with, then the characters: files read while `state` stays the same belong together, whoever is saving
 * (this server, or another process: `npm run server:backup`). Read across two saves they would hold goods twice, or not at all.
 */
async function readRealm(dataDir: string, state: string, read: (path: string) => Promise<Buffer | null>): Promise<{ path: string; data: Buffer }[]> {
  const folder = dirname(state) + '/';
  for (let i = 0; i < REALM_TRIES; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, REALM_WAIT_MS));
    const before = await read(state);
    if (!before) continue;
    const out = [{ path: state, data: before }];
    // (listed again each time: someone new may have come)
    for (const path of (await listData(dataDir, { secrets: false, versions: false })).files) {
      const data = path !== state && path.startsWith(folder) ? await read(path) : null;
      if (data) out.push({ path, data });
    }
    if ((await read(state))?.equals(before)) return out;
  }
  throw new Error(`${folder} was being saved all the while: try again`);
}

/**
 * One backup now: flush, copy the current files (not secrets, not `.versions`, not temp files) with a manifest,
 * rename the finished folder into place, mirror it when `backupMirrorDir` is set, then apply retention.
 * The pre-update backup of the updater (S1.7) is `backupNow(ctx, 'update')`.
 */
export async function backupNow(ctx: BackupContext, reason: BackupReason): Promise<BackupResult> {
  const now = ctx.now ?? Date.now;
  const log = ctx.log ?? (() => {});
  const t0 = Date.now();
  await ctx.flush?.();
  const { files, skipped } = await listData(ctx.dataDir, { secrets: false, versions: false });
  if (!files.includes('server.json')) throw new Error(`${ctx.dataDir} is not a server data folder (no server.json)`);
  await fsp.mkdir(ctx.backupDir, { recursive: true });
  const stage = join(ctx.backupDir, `.partial-${randomBytes(4).toString('hex')}`);
  const createdAt = now();
  const manifest: Manifest = { format: MANIFEST_FORMAT, kind: 'backup', createdAt, version: ctx.version, reason, files: [] };
  let bytes = 0;
  let name: string;
  try {
    const read = async (path: string) => {
      const data = await fsp.readFile(under(ctx.dataDir, path)).catch((e: NodeJS.ErrnoException) => {
        if (e.code === 'ENOENT') return null; // removed since the listing (a pruned version)
        throw e;
      });
      await ctx.onRead?.(path);
      return data;
    };
    const add = async (path: string, data: Buffer) => {
      await writeEntry(join(stage, 'data'), path, data);
      manifest.files.push({ path, bytes: data.length, sha256: sha256hex(data) });
      bytes += data.length;
    };
    const realms = files.filter((f) => /^realms\/[^/]+\/state\.json\.gz$/.test(f));
    for (const state of realms) for (const f of await readRealm(ctx.dataDir, state, read)) await add(f.path, f.data);
    for (const path of files) {
      if (realms.some((r) => path.startsWith(dirname(r) + '/'))) continue;
      const data = await read(path);
      if (data) await add(path, data);
    }
    manifest.files.sort((a, b) => (a.path < b.path ? -1 : 1));
    await fsp.writeFile(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
    name = await freeName(ctx.backupDir, createdAt, reason);
    await renameRetry(stage, join(ctx.backupDir, name));
  } catch (e) {
    await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
  const dir = join(ctx.backupDir, name);
  let mirrored = false;
  if (ctx.backupMirrorDir) {
    try {
      await mirrorBackup(dir, ctx.backupMirrorDir, name, manifest);
      await pruneBackups(ctx.backupMirrorDir, ctx.backupKeep, now());
      mirrored = true;
    } catch (e) {
      log(`backup: mirror failed (${(e as NodeJS.ErrnoException).code ?? 'error'})`);
    }
  }
  const pruned = await pruneBackups(ctx.backupDir, ctx.backupKeep, now());
  log(
    `backup ${reason}: ${manifest.files.length} files, ${(bytes / 1048576).toFixed(1)} MB in ${Date.now() - t0} ms` +
      `${mirrored ? ', mirrored' : ''}${pruned ? `, ${pruned} old removed` : ''}${skipped ? `, ${skipped} unnamed files skipped` : ''}`,
  );
  return { name, dir, files: manifest.files.length, bytes, skipped, mirrored, pruned };
}

/** The next local `HH:MM` strictly after `nowMs`. */
export function nextRun(at: string, nowMs: number): number {
  const [h, m] = at.split(':').map(Number);
  const d = new Date(nowMs);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= nowMs) {
    d.setDate(d.getDate() + 1);
    d.setHours(h, m, 0, 0); // a daylight-saving change in between keeps the wall-clock time
  }
  return d.getTime();
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}
const realTimers: Timers = {
  set: (fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref();
    return t;
  },
  clear: (h) => clearTimeout(h as NodeJS.Timeout),
};

/** Runs `job` every day at `at` (local time) until `stop()`. A failed run is the job's to log; the next day still runs. */
export function scheduleDaily(at: string, job: () => Promise<unknown>, o: { now?: () => number; timers?: Timers } = {}) {
  const now = o.now ?? Date.now;
  const timers = o.timers ?? realTimers;
  let handle: unknown = null;
  let next = 0;
  let stopped = false;
  const arm = () => {
    if (stopped) return;
    next = nextRun(at, now());
    handle = timers.set(() => {
      handle = null;
      void job()
        .catch(() => {})
        .finally(arm);
    }, Math.max(1000, next - now()));
  };
  arm();
  return {
    nextAt: () => next,
    stop() {
      stopped = true;
      if (handle !== null) timers.clear(handle);
      handle = null;
    },
  };
}
