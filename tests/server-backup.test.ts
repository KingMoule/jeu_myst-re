// S1.5: backups (manifest, retention, mirror, schedule) and the machine move (export/import of the data folder with
// checksums, refusals, dry run, force). Temp folders only.
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { backupNow, listBackups, nextRun, pruneBackups, scheduleDaily, type BackupContext } from '../server/backup';
import { defaultConfig } from '../server/config';
import { runData } from '../server/datacli';
import { exportData, HMX_MAGIC, importData, MoveError } from '../server/move';
import { lockData, openStorage } from '../server/storage';

const root = mkdtempSync(join(tmpdir(), 'hm-backup-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = (tag = 'd') => join(root, `${tag}${++n}`);
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

/** Every file under a folder: relative path (with `/`) -> bytes. */
function snapshot(dir: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.set(relative(dir, p).split('\\').join('/'), readFileSync(p));
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

/** A data folder as a running server leaves it: documents with versions, secrets, a report, a lock, temp and logs. */
async function makeData(dir = fresh()) {
  const s = await openStorage({ dataDir: dir, saveVersionsKeep: 3 }, { now: () => 1_700_000_000_000 });
  for (let i = 1; i <= 4; i++) await s.writeDoc('players/index', { format: 1, players: [{ id: 'p_abcdefghij', n: i }] });
  await s.writeDoc('realms/main/realm', { format: 1, big: 'x'.repeat(5000) });
  await s.close();
  mkdirSync(join(dir, 'secrets'), { recursive: true });
  writeFileSync(join(dir, 'secrets', 'admin.key'), 'hma_' + 'k'.repeat(43) + '\n');
  writeFileSync(join(dir, 'secrets', 'github.token'), 'token-for-tests\n');
  mkdirSync(join(dir, 'reports', 'outbox'), { recursive: true });
  writeFileSync(join(dir, 'reports', 'outbox', 'r1.json'), '{"kind":"play-data"}');
  writeFileSync(join(dir, 'server.lock'), '{"pid":2147483000}'); // a dead server's lock: never copied
  writeFileSync(join(dir, 'tmp', 'half.json.gz.1'), 'half'); // never copied
  mkdirSync(join(dir, 'logs'), { recursive: true });
  writeFileSync(join(dir, 'logs', 'server.log'), 'a line\n'); // never copied
  writeFileSync(join(dir, 'Thumbs.DB'), 'x'); // a name an archive cannot hold: skipped
  return dir;
}

const moved = (snap: Map<string, Buffer>) =>
  new Map([...snap].filter(([p]) => p !== 'server.lock' && !p.startsWith('tmp/') && !p.startsWith('logs/') && p !== 'Thumbs.DB'));

/** A hand-made `.hmx` (the header can be tampered with before its line is written). */
function hmx(files: { path: string; data: Buffer }[], tamper: (h: Record<string, unknown>) => void = () => {}) {
  const header: Record<string, unknown> = {
    format: 1,
    kind: 'export',
    createdAt: 1,
    version: '0.0.0',
    files: files.map((f) => ({ path: f.path, bytes: f.data.length, sha256: sha(f.data) })),
    sha256: sha(Buffer.concat(files.map((f) => f.data))),
  };
  tamper(header);
  return Buffer.concat([Buffer.from(`${HMX_MAGIC}\n${JSON.stringify(header)}\n`), ...files.map((f) => f.data)]);
}
const serverJson = { path: 'server.json', data: Buffer.from('{"format":1}') };

const ctxFor = (dataDir: string, o: Partial<BackupContext> = {}): BackupContext => ({
  dataDir,
  backupDir: fresh('b'),
  backupMirrorDir: '',
  backupKeep: 14,
  version: '1.2.3',
  ...o,
});

describe('server backups (S1.5)', () => {
  it('copies the current files with a manifest (sha256 per file), never secrets, versions, temp files or logs, and mirrors it', async () => {
    const data = await makeData();
    const mirror = fresh('m');
    let flushed = 0;
    const ctx = ctxFor(data, { backupMirrorDir: mirror, flush: async () => void flushed++, now: () => new Date(2026, 11, 18, 4, 30).getTime() });
    const r = await backupNow(ctx, 'nightly');
    expect(flushed).toBe(1);
    expect(r.name).toBe('2026-12-18T0430-nightly');
    expect(r.skipped).toBe(1);
    expect(r.mirrored).toBe(true);
    const manifest = JSON.parse(readFileSync(join(r.dir, 'manifest.json'), 'utf8'));
    expect(manifest).toMatchObject({ format: 1, kind: 'backup', version: '1.2.3', reason: 'nightly' });
    const paths = manifest.files.map((f: { path: string }) => f.path);
    expect(paths).toEqual(['players/index.json.gz', 'realms/main/realm.json.gz', 'reports/outbox/r1.json', 'server.json']);
    for (const f of manifest.files) {
      const bytes = readFileSync(join(r.dir, 'data', ...f.path.split('/')));
      expect(bytes.length).toBe(f.bytes);
      expect(sha(bytes)).toBe(f.sha256);
      expect(bytes.equals(readFileSync(join(data, ...f.path.split('/'))))).toBe(true);
    }
    // the mirror is the same backup, byte for byte
    expect(snapshot(join(mirror, r.name))).toEqual(snapshot(r.dir));
    // a second backup in the same minute gets its own folder; no half-made folder is left
    const again = await backupNow(ctx, 'nightly');
    expect(again.name).toBe('2026-12-18T0430-nightly-2');
    expect(readdirSync(ctx.backupDir).filter((f) => f.startsWith('.'))).toEqual([]);
  });

  it('retention keeps the newest backupKeep nightly and manual backups and the last 3 pre-update ones', async () => {
    const data = await makeData();
    let day = 1;
    const ctx = ctxFor(data, { backupKeep: 4, now: () => new Date(2026, 10, day, 4, 30).getTime() });
    for (; day <= 9; day++) {
      await backupNow(ctx, 'nightly');
      await backupNow(ctx, 'update');
    }
    const list = await listBackups(ctx.backupDir);
    expect(list.filter((b) => b.reason === 'nightly').map((b) => b.name)).toEqual([
      '2026-11-06T0430-nightly',
      '2026-11-07T0430-nightly',
      '2026-11-08T0430-nightly',
      '2026-11-09T0430-nightly',
    ]);
    expect(list.filter((b) => b.reason === 'update').map((b) => b.name)).toEqual([
      '2026-11-07T0430-update',
      '2026-11-08T0430-update',
      '2026-11-09T0430-update',
    ]);
    // a half-made folder older than an hour goes too, other folders are never touched
    mkdirSync(join(ctx.backupDir, '.partial-dead'));
    mkdirSync(join(ctx.backupDir, 'my-notes'));
    expect(await pruneBackups(ctx.backupDir, 4, Date.now() + 2 * 3_600_000)).toBe(0);
    expect(existsSync(join(ctx.backupDir, '.partial-dead'))).toBe(false);
    expect(existsSync(join(ctx.backupDir, 'my-notes'))).toBe(true);
  });

  it('schedules the nightly backup at backupAt local time, every day', async () => {
    const t = new Date(2026, 11, 18, 3, 0).getTime();
    expect(nextRun('04:30', t)).toBe(new Date(2026, 11, 18, 4, 30).getTime());
    expect(nextRun('04:30', new Date(2026, 11, 18, 4, 30).getTime())).toBe(new Date(2026, 11, 19, 4, 30).getTime());
    let clock = t;
    const timers: { fn: () => void; ms: number }[] = [];
    let runs = 0;
    const s = scheduleDaily('04:30', async () => void runs++, {
      now: () => clock,
      timers: { set: (fn, ms) => timers.push({ fn, ms }), clear: () => {} },
    });
    expect(timers[0].ms).toBe(90 * 60_000);
    clock = s.nextAt();
    timers[0].fn();
    await new Promise((ok) => setTimeout(ok, 10));
    expect(runs).toBe(1);
    expect(timers[1].ms).toBe(24 * 3_600_000);
    s.stop();
  });
});

describe('server move: export and import (S1.5)', () => {
  it('round-trips the data folder byte for byte through an .hmx file and through a folder, secrets included', async () => {
    const data = await makeData();
    const before = moved(snapshot(data));
    expect(before.has('secrets/admin.key')).toBe(true);
    expect([...before.keys()].some((p) => p.includes('.versions/'))).toBe(true);
    for (const target of [join(fresh('x'), 'realm.hmx'), fresh('xdir')]) {
      const r = await exportData(data, target, { version: '1.2.3' });
      expect(r.secrets).toBe(2);
      if (process.platform !== 'win32' && target.endsWith('.hmx')) expect(statSync(target).mode & 0o777).toBe(0o600);
      const dest = join(fresh('new'), 'data');
      const imp = await importData(dest, target);
      expect(imp).toMatchObject({ dryRun: false, replaced: null, files: before.size, secrets: 2, version: '1.2.3' });
      const after = snapshot(dest);
      expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
      for (const [p, b] of before) expect(after.get(p)!.equals(b), p).toBe(true);
      if (process.platform !== 'win32') expect(statSync(join(dest, 'secrets', 'admin.key')).mode & 0o777).toBe(0o600);
      expect(existsSync(`${dest}.importing`)).toBe(false);
      // the imported folder opens as a server data folder
      const s = await openStorage({ dataDir: dest, saveVersionsKeep: 3 });
      expect((await s.readDoc<{ players: { n: number }[] }>('players/index'))?.doc.players[0].n).toBe(4);
      await s.close();
    }
  });

  it('refuses a flipped byte, a truncated file, trailing bytes and a wrong total, writing nothing', async () => {
    const data = await makeData();
    const file = join(fresh('x'), 'realm.hmx');
    await exportData(data, file, { version: '1.2.3' });
    const good = readFileSync(file);
    const dest = join(fresh('new'), 'data');
    const tryImport = async (bytes: Buffer, re: RegExp) => {
      const f = join(fresh('bad'), 'bad.hmx');
      mkdirSync(join(f, '..'), { recursive: true });
      writeFileSync(f, bytes);
      await expect(importData(dest, f)).rejects.toThrow(re);
      expect(existsSync(dest)).toBe(false);
      expect(existsSync(`${dest}.importing`)).toBe(false);
    };
    const flipped = Buffer.from(good);
    flipped[flipped.length - 100] ^= 0x01;
    await tryImport(flipped, /does not match its checksum/);
    await tryImport(good.subarray(0, good.length - 7), /truncated/);
    await tryImport(Buffer.concat([good, Buffer.from('x')]), /unexpected bytes/);
    await tryImport(Buffer.from('HMX2\n{}\n'), /not an \.hmx export/);
    await tryImport(Buffer.from(`${HMX_MAGIC}\n{"format":1`), /header is cut/);
    await tryImport(hmx([serverJson], (h) => (h.sha256 = sha('other'))), /total checksum/);
    await tryImport(hmx([{ path: 'server.json', data: Buffer.from('{"format":99}') }]), /newer than this build/);
    await tryImport(hmx([{ path: 'players/index.json.gz', data: Buffer.from('x') }]), /no server\.json/);
    // a folder source: a changed file and a missing file are refused too
    const dir = fresh('xdir');
    await exportData(data, dir, { version: '1.2.3' });
    writeFileSync(join(dir, 'data', 'reports', 'outbox', 'r1.json'), '{"kind":"play-dat4"}');
    await expect(importData(dest, dir)).rejects.toThrow(/r1\.json does not match/);
    rmSync(join(dir, 'data', 'reports'), { recursive: true });
    await expect(importData(dest, dir)).rejects.toThrow(/r1\.json is missing/);
    expect(existsSync(dest)).toBe(false);
  });

  it('refuses paths with .., absolute paths, backslashes, duplicates and server-only files', async () => {
    const dest = join(fresh('new'), 'data');
    const evil = Buffer.from('pwned');
    for (const path of ['../evil', 'a/../../evil', '/etc/evil', 'C:/evil', 'a\\..\\evil', '.hidden', 'A/b', 'a//b', 'server.lock', 'tmp/x', 'logs/x']) {
      const f = join(fresh('bad'), 'bad.hmx');
      mkdirSync(join(f, '..'), { recursive: true });
      writeFileSync(f, hmx([serverJson, { path, data: evil }]));
      await expect(importData(dest, f), path).rejects.toThrow(MoveError);
    }
    const f = join(fresh('bad'), 'dup.hmx');
    mkdirSync(join(f, '..'), { recursive: true });
    writeFileSync(f, hmx([serverJson, { path: 'players/x', data: evil }, { path: 'players/x', data: evil }]));
    await expect(importData(dest, f)).rejects.toThrow(/listed twice/);
    expect(existsSync(dest)).toBe(false);
    expect(existsSync(join(root, 'evil'))).toBe(false);
  });

  it('a dry run checks everything and writes nothing', async () => {
    const data = await makeData();
    const file = join(fresh('x'), 'realm.hmx');
    await exportData(data, file, { version: '1.2.3' });
    const parent = fresh('new');
    const dest = join(parent, 'data');
    const r = await importData(dest, file, { dryRun: true });
    expect(r).toMatchObject({ dryRun: true, secrets: 2, version: '1.2.3' });
    expect(existsSync(parent)).toBe(false);
    // into an existing folder too: not a byte changes
    const other = await makeData();
    const snap = snapshot(other);
    await importData(other, file, { dryRun: true });
    expect(snapshot(other)).toEqual(snap);
  });

  it('never overwrites a data folder that holds files without force, and with force moves the old one aside', async () => {
    const data = await makeData();
    const file = join(fresh('x'), 'realm.hmx');
    await exportData(data, file, { version: '1.2.3' });
    const dest = fresh('busy');
    mkdirSync(dest);
    writeFileSync(join(dest, 'keep.txt'), 'mine');
    await expect(importData(dest, file)).rejects.toThrow(/not empty/);
    expect(readdirSync(dest)).toEqual(['keep.txt']);
    // a server running there keeps its folder even with force
    const lock = await lockData(dest);
    await expect(importData(dest, file, { force: true, isAlive: () => true })).rejects.toThrow(/stop it before importing/);
    await lock.release();
    const r = await importData(dest, file, { force: true });
    expect(r.replaced).toBeTruthy();
    expect(readFileSync(join(r.replaced!, 'keep.txt'), 'utf8')).toBe('mine');
    expect(existsSync(join(dest, 'server.json'))).toBe(true);
    // an empty folder is fine without force
    const empty = fresh('empty');
    mkdirSync(empty);
    expect((await importData(empty, file)).replaced).toBeNull();
  });

  it('exports only from a stopped server, and never over an existing file or a non-empty folder', async () => {
    const data = await makeData();
    rmSync(join(data, 'server.lock'));
    const lock = await lockData(data);
    await expect(exportData(data, join(fresh('x'), 'a.hmx'), { version: '1', isAlive: () => true })).rejects.toThrow(/stop the server/);
    await lock.release();
    const file = join(fresh('x'), 'a.hmx');
    await exportData(data, file, { version: '1' });
    await expect(exportData(data, file, { version: '1' })).rejects.toThrow(/already exists/);
    const full = fresh('full');
    mkdirSync(full);
    writeFileSync(join(full, 'x'), 'x');
    await expect(exportData(data, full, { version: '1' })).rejects.toThrow(/not empty/);
    expect(existsSync(join(data, 'server.lock'))).toBe(false); // the export's lock is released
  });

  it('restores a backup folder with the same import, and the CLI runs backup, export and import', async () => {
    const data = await makeData();
    const home = fresh('home');
    const backupDir = join(home, 'backups');
    const out: string[] = [];
    const cli = (args: string[], dataDir = data) =>
      runData(args, (l) => out.push(l), { env: { HM_DATA_DIR: dataDir, HM_BACKUP_DIR: backupDir }, home, appRoot: fresh('app'), cwd: root });
    expect(await cli(['backup'])).toBe(0);
    const [b] = await listBackups(backupDir);
    expect(b.reason).toBe('manual');
    const restored = join(fresh('r'), 'data');
    expect(await cli(['move', 'import', join(backupDir, b.name), '--dry-run'], restored)).toBe(0);
    expect(existsSync(restored)).toBe(false);
    expect(await cli(['move', 'import', join(backupDir, b.name)], restored)).toBe(0);
    expect(existsSync(join(restored, 'secrets'))).toBe(false); // backups never hold secrets: a new admin key at start
    expect(out.join('\n')).toContain('no admin key came with it');
    const file = join(fresh('x'), 'cli.hmx');
    expect(await cli(['move', 'export', file])).toBe(0);
    expect(out.join('\n')).toContain('carry it privately');
    expect(await cli(['move', 'import', file], data)).toBe(1); // not empty, no --force
    expect(out[out.length - 1]).toMatch(/not empty/);
    expect(await cli(['move', 'oops'])).toBe(2);
    expect(await cli(['backup', '--force'])).toBe(2);
  });

  it('the default backup folder sits beside the data folder, outside the app', () => {
    const c = defaultConfig(join(root, 'h'), join(root, 'app'));
    expect(c.backupMirrorDir).toBe('');
    expect(relative(join(root, 'h'), c.backupDir).split(/[\\/]/)[0]).toBe('hollowmarch-server');
  });
});
