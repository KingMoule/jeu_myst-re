// The data folder (docs/design/server-s1.md "Storage"): atomic gzip JSON documents with their previous versions, the
// layout file `server.json`, and the lock that keeps a second server off the same folder.
//
// A write never leaves a document missing or half-written: the new bytes go to `tmp/` (same volume), are flushed to
// disk, the current file is copied into `<doc>.versions/<rev>.json.gz`, then the temp file is renamed over the current
// one. A crash leaves the old or the new document, and a read that finds a damaged file falls back to the newest good
// version.
import { promises as fsp } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { connect, createServer } from 'node:net';
import { hostname, uptime } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip as gunzipCb, gzip as gzipCb } from 'node:zlib';
import { adminSocketPath } from './auth';

const gzip = promisify(gzipCb);
const gunzip = promisify(gunzipCb);

/** The data layout this build reads and writes (`server.json`). A newer one is refused: never start on data it cannot read. */
export const DATA_FORMAT = 1;
/** The envelope around every document. */
export const DOC_FORMAT = 1;

/** A document name: lowercase segments, no dots (so `..` and the `.versions` folders can never be named). */
export const DOC_NAME = /^[a-z0-9][a-z0-9_-]{0,63}(\/[a-z0-9][a-z0-9_-]{0,63}){0,4}$/;

/** Windows: an antivirus or the indexer can hold a file for a moment; rename is retried with these waits (ms). */
export const RENAME_WAITS = [20, 40, 80, 160, 320, 500, 500, 500, 500, 500];
const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** The steps of a write, for injected crashes in tests. */
export type WriteStep = 'temp-written' | 'version-copied' | 'renamed';

export interface StorageDeps {
  log?: (line: string) => void;
  now?: () => number;
  /** Called after each write step; a test throws here to simulate a crash between steps. */
  failAt?: (step: WriteStep, name: string) => void;
  /** `fs.rename`, replaceable to simulate Windows' transient EPERM/EBUSY. */
  rename?: (from: string, to: string) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
  /** Tests: whether the lock's owner is running (instead of its sign of life and its process id). */
  isAlive?: (pid: number) => boolean;
  pid?: number;
  host?: string;
}

export interface ReadResult<T> {
  doc: T;
  rev: number;
  savedAt: number;
  /** `version` when the current file was missing or damaged and an older version was used. */
  from: 'current' | 'version';
}

export interface StorageStats {
  writes: number;
  lastWriteAt: number;
  lastWriteMs: number;
  failures: number;
  corruptReads: number;
  renameRetries: number;
}

/** A document already in words (its JSON): written as it stands (a large one is put into words once, not copied first). */
export class Worded {
  constructor(readonly json: string) {}
}

export interface Storage {
  readonly dataDir: string;
  readonly stats: StorageStats;
  readDoc<T = unknown>(name: string): Promise<ReadResult<T> | null>;
  writeDoc(name: string, doc: unknown): Promise<{ rev: number; bytes: number }>;
  /** S3.6c: a document and its older versions, gone for good (the versions first: a stop between the two leaves it whole). None: nothing happens. */
  removeDoc(name: string): Promise<void>;
  /** S3.6: the last segment of every document directly under `folder` (`realms/x/players`), sorted; none: an empty list. */
  listDocs(folder: string): Promise<string[]>;
  /** Waits for pending writes, then releases the lock. Safe to call twice. */
  close(): Promise<void>;
}

/** Thrown when another live server holds the data folder. */
export class DataLockedError extends Error {
  code = 'ELOCKED';
}

interface Envelope {
  format: number;
  rev: number;
  savedAt: number;
  doc: unknown;
}

const realSleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'; // exists, owned by someone else
  }
}

/** Creates the data folder's layout, takes the lock and checks `server.json`. Throws `DataLockedError` when another
 * server holds the folder, and a plain error when the data is in a newer format than this build reads. */
export async function openStorage(cfg: { dataDir: string; saveVersionsKeep: number }, deps: StorageDeps = {}): Promise<Storage> {
  const dataDir = cfg.dataDir;
  const keep = cfg.saveVersionsKeep;
  const log = deps.log ?? (() => {});
  const now = deps.now ?? Date.now;
  const rename = deps.rename ?? fsp.rename;
  const sleep = deps.sleep ?? realSleep;
  const pid = deps.pid ?? process.pid;
  const tmpDir = join(dataDir, 'tmp');
  await fsp.mkdir(tmpDir, { recursive: true });

  const lock = await lockData(dataDir, { pid, host: deps.host ?? hostname(), now, isAlive: deps.isAlive });
  try {
    // temp files of a crashed run: never a current document, safe to drop now that the folder is ours
    for (const f of await fsp.readdir(tmpDir)) await fsp.rm(join(tmpDir, f), { force: true, recursive: true });
    await checkLayout(dataDir, now, tmpDir);
  } catch (e) {
    await lock.release();
    throw e;
  }

  const stats: StorageStats = { writes: 0, lastWriteAt: 0, lastWriteMs: 0, failures: 0, corruptReads: 0, renameRetries: 0 };
  /** Last known rev per document (the current file's, or the newest version's when the current one is damaged). */
  const revs = new Map<string, { rev: number; currentOk: boolean }>();
  const queues = new Map<string, Promise<unknown>>();
  /** Damaged documents the log has heard of. */
  const told = new Set<string>();
  let closed = false;

  const fileOf = (name: string) => join(dataDir, ...name.split('/')) + '.json.gz';
  const versionsOf = (name: string) => join(dataDir, ...name.split('/')) + '.versions';
  const badName = (name: string) =>
    typeof name !== 'string' || !DOC_NAME.test(name) || name === 'tmp' || name.startsWith('tmp/') ? Promise.reject(new Error('bad document name')) : null;

  /** A document file: its envelope, or `missing`, or `damaged` (fails to gunzip, parse or validate). */
  async function decode(file: string): Promise<Envelope | 'missing' | 'damaged'> {
    let buf: Buffer;
    try {
      buf = await fsp.readFile(file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 'missing';
      throw e;
    }
    try {
      const env = JSON.parse((await gunzip(buf)).toString('utf8')) as Envelope;
      const ok =
        env && typeof env === 'object' && Number.isInteger(env.rev) && env.rev >= 1 && typeof env.savedAt === 'number' && 'doc' in env;
      // a newer envelope than this build reads counts as damaged: never overwrite what we cannot read
      return ok && env.format <= DOC_FORMAT ? env : 'damaged';
    } catch {
      return 'damaged';
    }
  }

  async function versionRevs(name: string): Promise<number[]> {
    let files: string[];
    try {
      files = await fsp.readdir(versionsOf(name));
    } catch {
      return [];
    }
    return files
      .map((f) => /^(\d+)\.json\.gz$/.exec(f))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => Number(m[1]))
      .sort((a, b) => b - a);
  }

  async function readUnqueued<T>(name: string): Promise<ReadResult<T> | null> {
    const cur = await decode(fileOf(name));
    if (typeof cur === 'object') {
      told.delete(name);
      revs.set(name, { rev: cur.rev, currentOk: true });
      return { doc: cur.doc as T, rev: cur.rev, savedAt: cur.savedAt, from: 'current' };
    }
    const damaged = cur === 'damaged';
    const say = told.has(name) ? () => {} : log; // (a document is asked for as often as its player tries: said once until it is whole)
    if (damaged) told.add(name);
    if (damaged) {
      stats.corruptReads++;
      say(`storage: ${name} is damaged, trying its versions`);
    }
    const older = await versionRevs(name);
    // the next write gets a rev above every rev this document had (a damaged current one was probably newest + 1);
    // a damaged current file is replaced by that write, never kept as a version
    revs.set(name, { rev: (older[0] ?? 0) + (damaged ? 1 : 0), currentOk: false });
    for (const rev of older) {
      const env = await decode(join(versionsOf(name), `${rev}.json.gz`));
      if (typeof env === 'object') {
        say(`storage: ${name} read from version ${env.rev}`);
        return { doc: env.doc as T, rev: env.rev, savedAt: env.savedAt, from: 'version' };
      }
      stats.corruptReads++;
    }
    if (damaged) say(`storage: ${name} has no readable version`);
    return null;
  }

  async function renameRetry(from: string, to: string) {
    for (let i = 0; ; i++) {
      try {
        return await rename(from, to);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code ?? '';
        if (!RETRY_CODES.has(code) || i >= RENAME_WAITS.length) throw e;
        stats.renameRetries++;
        await sleep(RENAME_WAITS[i]);
      }
    }
  }

  async function writeUnqueued(name: string, doc: unknown): Promise<{ rev: number; bytes: number }> {
    const t0 = Date.now();
    if (!revs.has(name)) await readUnqueued(name);
    const known = revs.get(name)!;
    const rev = known.rev + 1;
    const savedAt = now();
    const env: Envelope = { format: DOC_FORMAT, rev, savedAt, doc: doc instanceof Worded ? null : doc };
    // (`doc` is the envelope's last key)
    const text = doc instanceof Worded ? `${JSON.stringify(env).slice(0, -'null}'.length)}${doc.json}}` : JSON.stringify(env);
    const bytes = await gzip(Buffer.from(text, 'utf8'));
    const file = fileOf(name);
    const tmp = join(tmpDir, `${basename(file)}.${pid}.${randomBytes(6).toString('hex')}`);
    let renamed = false;
    try {
      const fh = await fsp.open(tmp, 'wx');
      try {
        await fh.writeFile(bytes);
        await fh.sync();
      } finally {
        await fh.close();
      }
      deps.failAt?.('temp-written', name);
      await fsp.mkdir(dirname(file), { recursive: true });
      if (known.currentOk && keep > 0) {
        // the current file becomes a version; a damaged current file is not worth keeping
        await fsp.mkdir(versionsOf(name), { recursive: true });
        await fsp.copyFile(file, join(versionsOf(name), `${known.rev}.json.gz`));
        deps.failAt?.('version-copied', name);
      }
      await renameRetry(tmp, file);
      renamed = true;
      told.delete(name);
      revs.set(name, { rev, currentOk: true });
      await syncDir(dirname(file));
      deps.failAt?.('renamed', name);
      await prune(name, rev);
    } catch (e) {
      stats.failures++;
      if (!renamed) await fsp.rm(tmp, { force: true }).catch(() => {});
      throw e;
    }
    stats.writes++;
    stats.lastWriteAt = savedAt;
    stats.lastWriteMs = Date.now() - t0;
    return { rev, bytes: bytes.length };
  }

  async function prune(name: string, rev: number) {
    const older = (await versionRevs(name)).filter((r) => r < rev);
    for (const r of older.slice(keep)) await fsp.rm(join(versionsOf(name), `${r}.json.gz`), { force: true });
  }

  /** One operation at a time per document, in call order. */
  function queued<T>(name: string, op: () => Promise<T>): Promise<T> {
    const prev = queues.get(name) ?? Promise.resolve();
    const next = prev.then(op, op);
    const tail = next.catch(() => {});
    queues.set(name, tail);
    void tail.then(() => {
      if (queues.get(name) === tail) queues.delete(name);
    });
    return next;
  }

  return {
    dataDir,
    stats,
    readDoc<T>(name: string) {
      return badName(name) ?? queued(name, () => readUnqueued<T>(name));
    },
    writeDoc(name: string, doc: unknown) {
      const bad = badName(name);
      if (bad) return bad;
      if (closed) return Promise.reject(new Error('storage is closed'));
      return queued(name, () => writeUnqueued(name, doc));
    },
    removeDoc(name: string) {
      const bad = badName(name);
      if (bad) return bad;
      if (closed) return Promise.reject(new Error('storage is closed'));
      return queued(name, async () => {
        // (an antivirus or an indexer may hold a file for a moment on Windows)
        await fsp.rm(versionsOf(name), { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
        await fsp.rm(fileOf(name), { force: true, maxRetries: 10, retryDelay: 50 });
        await syncDir(dirname(fileOf(name)));
        revs.delete(name);
        told.delete(name);
      });
    },
    async listDocs(folder: string) {
      await badName(folder);
      const files = await fsp.readdir(join(dataDir, ...folder.split('/'))).catch((e: NodeJS.ErrnoException) => {
        if (e.code === 'ENOENT') return [] as string[];
        throw e;
      });
      // (a document whose current file is gone still has its versions)
      return [...new Set(files.flatMap((f) => /^(.+)\.(?:json\.gz|versions)$/.exec(f)?.[1] ?? []))].filter((n) => DOC_NAME.test(n)).sort();
    },
    async close() {
      if (closed) return;
      closed = true;
      await Promise.all([...queues.values()]);
      await lock.release();
    },
  };
}

/** fsync a folder after a rename, where the OS allows it (not on Windows). */
async function syncDir(dir: string) {
  if (process.platform === 'win32') return;
  try {
    const fh = await fsp.open(dir, 'r');
    try {
      await fh.sync();
    } finally {
      await fh.close();
    }
  } catch {
    // some file systems refuse: the rename itself is still atomic
  }
}

/** The data folder is in a newer format than this build reads: `main.ts` exits with `EXIT_DATA_NEWER` so the
 * supervisor can restore the pre-update backup after a rollback (S1.7). */
export class DataFormatError extends Error {}

/** `server.json`: the data layout version. Created on first start; a newer format than this build reads is refused. */
async function checkLayout(dataDir: string, now: () => number, tmpDir: string) {
  const file = join(dataDir, 'server.json');
  let info: { format?: unknown } | null = null;
  try {
    info = JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`server.json is unreadable: ${(e as Error).message}`);
  }
  if (info) {
    const format = Number(info.format);
    if (!Number.isInteger(format) || format < 1) throw new Error('server.json has no valid format');
    if (format > DATA_FORMAT) throw new DataFormatError(`the data folder is format ${format}, newer than this build reads (${DATA_FORMAT})`);
    return;
  }
  const tmp = join(tmpDir, `server.json.${randomBytes(6).toString('hex')}`);
  await fsp.writeFile(tmp, JSON.stringify({ format: DATA_FORMAT, createdAt: now(), realms: ['main'] }, null, 2) + '\n', { flag: 'wx' });
  await fsp.rename(tmp, file);
}

export interface DataLock {
  release(): Promise<void>;
}

/**
 * L2: a sign of life the system takes away with its process, however it ends: a listening pipe (Windows) or abstract socket
 * (Linux) of this name. A process id is not one: after a power cut the id in the lock may be any program's.
 */
const signPath = (name: string) => (process.platform === 'win32' ? `\\\\.\\pipe\\hollowmarch-${name}` : process.platform === 'linux' ? `\0hollowmarch-${name}` : null);

/** Puts up a sign: how to take it down, `taken` when it is up already, null when this system will not have it. */
function putSign(name: string): Promise<{ down(): Promise<void> } | 'taken' | null> {
  const path = signPath(name);
  if (!path) return Promise.resolve(null);
  return new Promise((ok) => {
    const s = createServer((c) => {
      c.on('error', () => {});
      c.destroy();
    });
    s.on('error', (e: NodeJS.ErrnoException) => ok(e.code === 'EADDRINUSE' ? 'taken' : null));
    s.listen(path, () => {
      s.unref();
      ok({ down: () => new Promise<void>((done) => void s.close(() => done())) });
    });
  });
}

/** Does a program listen there? Only an answer that nobody does is a no. */
function listening(path: string | null): Promise<boolean> {
  if (!path) return Promise.resolve(true);
  return new Promise((ok) => {
    const c = connect(path);
    const end = (up: boolean) => (clearTimeout(t), c.destroy(), ok(up));
    const t = setTimeout(() => end(true), 2000);
    c.on('connect', () => end(true));
    c.on('error', (e: NodeJS.ErrnoException) => end(e.code !== 'ENOENT' && e.code !== 'ECONNREFUSED'));
  });
}

/** A lock without a sign this much older (ms) than the machine's start is of a server that is gone. */
const BOOT_MARGIN = 5 * 60_000;

/** The locks this process holds, by id. */
const holding = new Set<string>();

/**
 * `server.lock`, created with `wx`: one server per data folder. A lock from another machine (a copied or synced folder) is
 * refused with a hint. One of this machine is taken over when its server is gone for certain: its sign of life is down, or
 * no process has its number. One without a sign (an older version's) whose number is some running program's: gone too when it
 * is from before this machine started and no server answers on the folder's admin path; else refused, with what to do, for that
 * program may be the server. (The clock: set back since, the lock looks younger, and is refused. Set forward by more than
 * BOOT_MARGIN while an old server runs, its lock looks older than the start: hence the admin path. The supervisor's folder
 * has none: a second one would then start, but its server is stopped by the data folder's lock.)
 */
export async function lockData(
  dataDir: string,
  o: { pid?: number; host?: string; now?: () => number; isAlive?: (pid: number) => boolean } = {},
): Promise<DataLock> {
  const file = join(dataDir, 'server.lock');
  const pid = o.pid ?? process.pid;
  const host = o.host ?? hostname();
  const now = o.now ?? Date.now;
  const isAlive = o.isAlive ?? pidAlive;
  // (tests: a crash that only `isAlive` knows of, its process being the test's own)
  const lives = o.isAlive ? async (h: { pid?: number }) => o.isAlive!(h.pid!) : (h: { id?: string }) => listening(signPath(h.id!));
  const id = randomBytes(8).toString('hex');
  // (up before the lock is there to be read)
  const sign = await putSign(id);
  const body = JSON.stringify({ pid, startedAt: now(), host, id, ...(sign && sign !== 'taken' ? { sign: true } : {}) }) + '\n';
  const down = async () => void (sign && sign !== 'taken' && (await sign.down()));
  try {
    return await take();
  } catch (e) {
    await down();
    throw e;
  }

  async function take(): Promise<DataLock> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await fsp.writeFile(file, body, { flag: 'wx' });
        holding.add(id);
        return {
          async release() {
            holding.delete(id);
            try {
              const held = JSON.parse(await fsp.readFile(file, 'utf8'));
              if (held?.id === id) await fsp.rm(file, { force: true });
            } catch {
              // already gone
            }
            await down();
          },
        };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
      let held: { pid?: number; host?: string; startedAt?: number; id?: string; sign?: boolean } | null = null;
      let text = '';
      try {
        text = await fsp.readFile(file, 'utf8');
        held = JSON.parse(text);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue; // (just released)
        // unreadable: a crash between create and write, unless it is brand new (another server is writing it now); one
        // from the future is not: the clock was set back
        const st = await fsp.stat(file).catch(() => null);
        if (st && Math.abs(now() - st.mtimeMs) < 5000) throw new DataLockedError(`the data folder ${dataDir} is being locked by another server`);
      }
      if (held && typeof held.pid === 'number') {
        if (held.host && held.host !== host) {
          throw new DataLockedError(
            `the data folder ${dataDir} is locked by a server on another machine (${held.host}); if none runs there, delete server.lock`,
          );
        }
        const signed = held.sign === true && typeof held.id === 'string';
        if (signed ? await lives(held) : held.pid === pid && holding.has(held.id ?? '')) {
          throw new DataLockedError(`the data folder ${dataDir} is in use by another server (pid ${held.pid}): stop it first`);
        }
        // (this very process does not hold it: its number is one the system has given out again)
        const before = typeof held.startedAt === 'number' && held.startedAt > 0 && held.startedAt < now() - uptime() * 1000 - BOOT_MARGIN;
        if (!signed && held.pid !== pid && isAlive(held.pid) && !(before && !(await listening(adminSocketPath(dataDir))))) {
          throw new DataLockedError(
            `the data folder ${dataDir} may be in use by another server (pid ${held.pid}): stop it first. If no Hollowmarch server is running (after a power cut, number ${held.pid} can belong to another program), delete the file ${file} and start again`,
          );
        }
      }
      // stale: its server is gone. Two that see this at once must not both clear the way (the second would take the first
      // one's new lock away): one at a time, and only the very lock that was judged
      const clearing = await putSign(`clear-${createHash('sha256').update(`${await fsp.realpath(dataDir)}\n${text}`).digest('hex').slice(0, 24)}`);
      if (clearing === 'taken') throw new DataLockedError(`the data folder ${dataDir} is being locked by another server`);
      try {
        if ((await fsp.readFile(file, 'utf8').catch(() => null)) === text) await fsp.rm(file, { force: true });
      } finally {
        await clearing?.down();
      }
    }
    throw new DataLockedError(`could not lock the data folder ${dataDir}`);
  }
}
