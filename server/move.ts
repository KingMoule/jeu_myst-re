// The machine move (docs/design/server-s1.md "Backups, export and import", docs/SERVER.md "Two machines"): export the
// whole data folder (documents, their versions, server.json and the secrets) from a stopped server, then import it on
// the new machine after checking every byte.
//
// Two shapes, one manifest:
// - an `.hmx` file: the line `HMX1`, one JSON header line (the manifest plus `sha256` of everything after it), then
//   the files' bytes in manifest order;
// - a folder: `manifest.json` beside `data/<the files>` (the same layout as a backup folder, so a backup can be
//   imported too: that is the restore).
// The import checks the magic, the header, every path, every size and checksum and the total before it writes a byte,
// writes into `<dataDir>.importing/`, and renames that into place at the end. It never overwrites a data folder that
// holds anything without `force` (and even then the old folder is moved aside, never deleted).
import { createHash, randomBytes } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  listData,
  MANIFEST_FORMAT,
  renameRetry,
  sha256hex,
  stamp,
  under,
  validPath,
  writeEntry,
  type FileEntry,
  type Manifest,
} from './backup';
import { DATA_FORMAT, lockData } from './storage';

export const HMX_MAGIC = 'HMX1';
/** Largest header (or folder manifest) read: far above any real one, small enough to never exhaust memory. */
export const MAX_HEADER = 16 * 1048576;
/** Largest single file accepted. */
export const MAX_FILE = 2 * 1024 ** 3 - 1;

/** A refused export or import: the message says what and why, for the CLI. */
export class MoveError extends Error {}

export interface MoveSummary {
  files: number;
  bytes: number;
  /** Secret files (admin key, GitHub token) carried. */
  secrets: number;
  version: string;
  createdAt: number;
}

interface Source {
  manifest: Manifest;
  kind: 'hmx' | 'folder';
  /** The bytes of one entry, read again on every call (they are hashed each time). */
  read(f: FileEntry): Promise<Buffer>;
  /** `sha256` of all files' bytes in order, from the `.hmx` header (folders have none). */
  total: string | null;
  close(): Promise<void>;
}

const isHmxTarget = (p: string) => p.toLowerCase().endsWith('.hmx');

/** The manifest's shape, paths and sizes; throws `MoveError` on anything off. */
export function checkManifest(m: unknown): Manifest {
  const bad = (why: string): never => {
    throw new MoveError(`refused: ${why}`);
  };
  if (!m || typeof m !== 'object' || Array.isArray(m)) bad('the manifest is not an object');
  const o = m as Record<string, unknown>;
  if (o.format !== MANIFEST_FORMAT) bad(`unknown manifest format ${String(o.format)} (this build reads ${MANIFEST_FORMAT})`);
  if (o.kind !== 'backup' && o.kind !== 'export') bad('unknown archive kind');
  if (typeof o.createdAt !== 'number' || typeof o.version !== 'string') bad('the manifest has no date or version');
  if (!Array.isArray(o.files) || o.files.length === 0 || o.files.length > 1_000_000) bad('the manifest lists no files');
  const seen = new Set<string>();
  for (const f of o.files as unknown[]) {
    const e = f as Record<string, unknown>;
    if (!e || typeof e !== 'object') bad('a file entry is not an object');
    if (!validPath(e.path)) bad(`a file path is not allowed: ${JSON.stringify(String(e.path).slice(0, 80))}`);
    const path = e.path as string;
    if (path === 'server.lock' || path.startsWith('tmp/') || path.startsWith('logs/')) bad(`${path} never travels`);
    // case-insensitive file systems (Windows, macOS) would merge two names that differ by case only
    if (seen.has(path.toLowerCase())) bad(`${path} is listed twice`);
    seen.add(path.toLowerCase());
    if (!Number.isInteger(e.bytes) || (e.bytes as number) < 0 || (e.bytes as number) > MAX_FILE) bad(`${path} has a bad size`);
    if (typeof e.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(e.sha256)) bad(`${path} has a bad checksum`);
  }
  if (!seen.has('server.json')) bad('not a server data folder (no server.json)');
  return m as Manifest;
}

/** Opens an `.hmx` file or an export/backup folder, checking its structure (not yet the bytes). */
async function openSource(src: string): Promise<Source> {
  const st = await fsp.stat(src).catch(() => null);
  if (!st) throw new MoveError(`${src} does not exist`);
  if (st.isDirectory()) {
    const raw = await fsp.readFile(join(src, 'manifest.json')).catch(() => null);
    if (!raw) throw new MoveError(`refused: ${src} has no manifest.json`);
    if (raw.length > MAX_HEADER) throw new MoveError('refused: the manifest is too large');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new MoveError('refused: the manifest is not valid JSON');
    }
    const manifest = checkManifest(parsed);
    const root = join(src, 'data');
    return {
      manifest,
      kind: 'folder',
      total: null,
      async read(f) {
        const file = under(root, f.path);
        const s = await fsp.lstat(file).catch(() => null);
        if (!s || !s.isFile()) throw new MoveError(`refused: ${f.path} is missing`);
        if (s.size !== f.bytes) throw new MoveError(`refused: ${f.path} has ${s.size} bytes, the manifest says ${f.bytes}`);
        return fsp.readFile(file);
      },
      close: async () => {},
    };
  }
  const fh = await fsp.open(src, 'r');
  try {
    // the head: `HMX1\n{header}\n`, read in 1 MB chunks up to MAX_HEADER
    const chunks: Buffer[] = [];
    let got = 0;
    let headEnd = -1;
    while (headEnd < 0 && got < MAX_HEADER + 6) {
      const buf = Buffer.alloc(1048576);
      const { bytesRead } = await fh.read(buf, 0, buf.length, got);
      if (bytesRead === 0) break;
      chunks.push(buf.subarray(0, bytesRead));
      got += bytesRead;
      const head = Buffer.concat(chunks);
      const first = head.indexOf(10);
      if (first >= 0 && head.subarray(0, first).toString('latin1') !== HMX_MAGIC) break;
      if (first >= 0) headEnd = head.indexOf(10, first + 1);
    }
    const head = Buffer.concat(chunks);
    const first = head.indexOf(10);
    if (first < 0 || head.subarray(0, first).toString('latin1') !== HMX_MAGIC) throw new MoveError(`refused: ${basename(src)} is not an .hmx export`);
    if (headEnd < 0) throw new MoveError('refused: the header is cut or too large');
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(head.subarray(first + 1, headEnd).toString('utf8'));
    } catch {
      throw new MoveError('refused: the header is not valid JSON');
    }
    const manifest = checkManifest(parsed);
    if (manifest.kind !== 'export') throw new MoveError('refused: the header is not an export');
    const total = typeof parsed.sha256 === 'string' && /^[0-9a-f]{64}$/.test(parsed.sha256) ? parsed.sha256 : null;
    if (!total) throw new MoveError('refused: the header has no total checksum');
    const offsets = new Map<FileEntry, number>();
    let at = headEnd + 1;
    for (const f of manifest.files) {
      offsets.set(f, at);
      at += f.bytes;
    }
    const size = (await fh.stat()).size;
    if (size < at) throw new MoveError(`refused: the file is truncated (${size} bytes, ${at} expected)`);
    if (size > at) throw new MoveError(`refused: the file has ${size - at} unexpected bytes at its end`);
    return {
      manifest,
      kind: 'hmx',
      total,
      async read(f) {
        const buf = Buffer.alloc(f.bytes);
        let done = 0;
        while (done < f.bytes) {
          const { bytesRead } = await fh.read(buf, done, f.bytes - done, offsets.get(f)! + done);
          if (bytesRead === 0) throw new MoveError(`refused: ${f.path} is cut short`);
          done += bytesRead;
        }
        return buf;
      },
      close: () => fh.close(),
    };
  } catch (e) {
    await fh.close();
    throw e;
  }
}

/** Every file's size and checksum, the total, and server.json's data format; nothing is written. */
async function verify(source: Source): Promise<MoveSummary> {
  const total = createHash('sha256');
  let bytes = 0;
  let secrets = 0;
  for (const f of source.manifest.files) {
    const data = await source.read(f);
    if (data.length !== f.bytes) throw new MoveError(`refused: ${f.path} has a wrong size`);
    if (sha256hex(data) !== f.sha256) throw new MoveError(`refused: ${f.path} does not match its checksum (damaged or changed)`);
    total.update(data);
    bytes += data.length;
    if (f.path.startsWith('secrets/')) secrets++;
    if (f.path === 'server.json') {
      let format = NaN;
      try {
        format = Number(JSON.parse(data.toString('utf8')).format);
      } catch {
        // checked below
      }
      if (!Number.isInteger(format) || format < 1) throw new MoveError('refused: server.json has no valid format');
      if (format > DATA_FORMAT) throw new MoveError(`refused: the data is format ${format}, newer than this build reads (${DATA_FORMAT}): update first`);
    }
  }
  if (source.total && total.digest('hex') !== source.total) throw new MoveError('refused: the total checksum does not match');
  const m = source.manifest;
  return { files: m.files.length, bytes, secrets, version: m.version, createdAt: m.createdAt };
}

/** True when the folder is absent or holds nothing. */
async function isEmptyDir(dir: string): Promise<boolean> {
  try {
    return (await fsp.readdir(dir)).length === 0;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw e;
  }
}

export interface ExportOptions {
  version: string;
  now?: () => number;
  /** Lock checks (tests). */
  isAlive?: (pid: number) => boolean;
}

/**
 * Exports the data folder to `target`: an `.hmx` file when the name ends with `.hmx`, else a folder (absent or empty).
 * The server must be stopped: the export holds the data folder's lock while it reads, so nothing changes under it.
 */
export async function exportData(dataDir: string, target: string, o: ExportOptions): Promise<MoveSummary & { target: string }> {
  const now = o.now ?? Date.now;
  target = resolve(target);
  if (!(await fsp.stat(join(dataDir, 'server.json')).catch(() => null))) throw new MoveError(`${dataDir} is not a server data folder (no server.json)`);
  const hmx = isHmxTarget(target);
  if (hmx ? await fsp.stat(target).catch(() => null) : !(await isEmptyDir(target))) {
    throw new MoveError(`${target} already exists${hmx ? '' : ' and is not empty'}: choose a new name`);
  }
  let lock;
  try {
    lock = await lockData(dataDir, { now, isAlive: o.isAlive });
  } catch (e) {
    throw new MoveError(`${(e as Error).message} (stop the server before exporting)`);
  }
  try {
    const { files } = await listData(dataDir, { secrets: true, versions: true });
    // first pass: sizes and checksums for the header
    const entries: FileEntry[] = [];
    const total = createHash('sha256');
    for (const path of files) {
      const data = await fsp.readFile(under(dataDir, path));
      entries.push({ path, bytes: data.length, sha256: sha256hex(data) });
      total.update(data);
    }
    const manifest: Manifest = { format: MANIFEST_FORMAT, kind: 'export', createdAt: now(), version: o.version, files: entries };
    // second pass writes the bytes, checking each file is still what the header says
    const again = async (f: FileEntry) => {
      const data = await fsp.readFile(under(dataDir, f.path));
      if (data.length !== f.bytes || sha256hex(data) !== f.sha256) throw new MoveError(`${f.path} changed during the export: is something else writing the data folder?`);
      return data;
    };
    if (hmx) {
      await fsp.mkdir(dirname(target), { recursive: true });
      const partial = `${target}.partial-${randomBytes(4).toString('hex')}`;
      // owner-only: the export carries the admin key and the GitHub token
      const fh = await fsp.open(partial, 'wx', 0o600);
      try {
        await fh.write(`${HMX_MAGIC}\n${JSON.stringify({ ...manifest, sha256: total.digest('hex') })}\n`);
        for (const f of entries) await fh.write(await again(f));
        await fh.sync();
        await fh.close();
        await renameRetry(partial, target);
      } catch (e) {
        await fh.close().catch(() => {});
        await fsp.rm(partial, { force: true }).catch(() => {});
        throw e;
      }
    } else {
      const partial = join(dirname(target), `.${basename(target)}.partial-${randomBytes(4).toString('hex')}`);
      try {
        for (const f of entries) await writeEntry(join(partial, 'data'), f.path, await again(f));
        await fsp.writeFile(join(partial, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
        if (process.platform !== 'win32') await fsp.chmod(partial, 0o700);
        await fsp.rm(target, { recursive: true, force: true }); // absent or empty (checked above)
        await renameRetry(partial, target);
      } catch (e) {
        await fsp.rm(partial, { recursive: true, force: true }).catch(() => {});
        throw e;
      }
    }
    const secrets = entries.filter((f) => f.path.startsWith('secrets/')).length;
    return { files: entries.length, bytes: entries.reduce((s, f) => s + f.bytes, 0), secrets, version: o.version, createdAt: manifest.createdAt, target };
  } finally {
    await lock.release();
  }
}

export interface ImportOptions {
  dryRun?: boolean;
  /** Replace a data folder that holds files (it is moved aside to `<dataDir>.replaced-<stamp>`, never deleted). */
  force?: boolean;
  now?: () => number;
  isAlive?: (pid: number) => boolean;
}

export interface ImportResult extends MoveSummary {
  dryRun: boolean;
  /** Where a replaced data folder was moved (with `force`). */
  replaced: string | null;
}

/** Checks `src` completely, then (unless `dryRun`) installs it as `dataDir`. */
export async function importData(dataDir: string, src: string, o: ImportOptions = {}): Promise<ImportResult> {
  const now = o.now ?? Date.now;
  dataDir = resolve(dataDir);
  const source = await openSource(resolve(src));
  try {
    const summary = await verify(source);
    if (o.dryRun) return { ...summary, dryRun: true, replaced: null };

    const empty = await isEmptyDir(dataDir);
    if (!empty && !o.force) throw new MoveError(`${dataDir} is not empty: import refused (add --force to move the old folder aside)`);
    // a server running on the folder keeps it, even with force
    let lock = null;
    if (!empty) {
      try {
        lock = await lockData(dataDir, { now, isAlive: o.isAlive });
      } catch (e) {
        throw new MoveError(`${(e as Error).message} (stop it before importing)`);
      }
    }
    const stage = `${dataDir}.importing`;
    let replaced: string | null = null;
    try {
      await fsp.rm(stage, { recursive: true, force: true }); // a stage left by a failed import: ours
      await fsp.mkdir(stage, { recursive: true });
      // second read: the bytes written are checked again (the source could change between the passes)
      for (const f of source.manifest.files) {
        const data = await source.read(f);
        if (data.length !== f.bytes || sha256hex(data) !== f.sha256) throw new MoveError(`refused: ${f.path} changed during the import`);
        await writeEntry(stage, f.path, data);
      }
      if (!empty) {
        replaced = `${dataDir}.replaced-${stamp(now()).replace(/[-:]/g, '')}-${randomBytes(2).toString('hex')}`;
        await lock!.release();
        lock = null;
        await renameRetry(dataDir, replaced);
      } else {
        await fsp.rmdir(dataDir).catch((e: NodeJS.ErrnoException) => {
          if (e.code !== 'ENOENT') throw e;
        });
      }
      await fsp.mkdir(dirname(dataDir), { recursive: true });
      await renameRetry(stage, dataDir);
    } catch (e) {
      await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
      throw e;
    } finally {
      await lock?.release();
    }
    return { ...summary, dryRun: false, replaced };
  } finally {
    await source.close();
  }
}
