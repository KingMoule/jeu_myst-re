// S1.1: the data folder: atomic gzip documents, versions, fallback after damage, crashes between steps, the lock,
// Windows rename retries and server.json. Temp folders only.
import { afterAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { promises as fsp } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { startServer } from '../server/app';
import { adminSocketPath } from '../server/auth';
import { defaultConfig } from '../server/config';
import { DataLockedError, lockData, openStorage, RENAME_WAITS, type StorageDeps, type WriteStep } from '../server/storage';

const root = mkdtempSync(join(tmpdir(), 'hm-storage-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = () => join(root, `d${++n}`);
const open = (dataDir: string, deps: StorageDeps = {}, keep = 3) => openStorage({ dataDir, saveVersionsKeep: keep }, deps);
const unzip = (file: string) => JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));

describe('server storage (S1.1)', () => {
  it('round-trips a document as gzip JSON with rev and savedAt, and writes server.json once', async () => {
    const dir = fresh();
    const s = await open(dir, { now: () => 1234 });
    expect(await s.readDoc('players/index')).toBeNull();
    const doc = { format: 1, players: [{ id: 'p_abcdefghij', label: 'Émile' }], n: 3.5 };
    expect((await s.writeDoc('players/index', doc)).rev).toBe(1);
    const back = await s.readDoc('players/index');
    expect(back).toEqual({ doc, rev: 1, savedAt: 1234, from: 'current' });
    expect(unzip(join(dir, 'players', 'index.json.gz'))).toEqual({ format: 1, rev: 1, savedAt: 1234, doc });
    const info = JSON.parse(readFileSync(join(dir, 'server.json'), 'utf8'));
    expect(info).toEqual({ format: 1, createdAt: 1234, realms: ['main'] });
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
    // names are validated: no dots, no traversal, no absolute paths, never inside tmp/
    for (const bad of ['../x', 'a/../b', '/abs', 'A', 'x.json', 'tmp/x', '', 'a//b', 'C:/x']) {
      await expect(s.writeDoc(bad, {}), bad).rejects.toThrow(/bad document name/);
    }
    await s.close();
    // a later server reads the same data and keeps the rev sequence
    const again = await open(dir);
    expect((await again.readDoc('players/index'))?.rev).toBe(1);
    expect((await again.writeDoc('players/index', { v: 2 })).rev).toBe(2);
    await again.close();
  });

  it('keeps the previous N versions of a document', async () => {
    const dir = fresh();
    const s = await open(dir, {}, 3);
    for (let i = 1; i <= 7; i++) await s.writeDoc('realms/main/realm', { i });
    const versions = readdirSync(join(dir, 'realms', 'main', 'realm.versions')).sort();
    expect(versions).toEqual(['4.json.gz', '5.json.gz', '6.json.gz']);
    expect(unzip(join(dir, 'realms', 'main', 'realm.versions', '6.json.gz')).doc).toEqual({ i: 6 });
    expect((await s.readDoc('realms/main/realm'))?.doc).toEqual({ i: 7 });
    // concurrent writes to one document are applied in order
    await Promise.all([s.writeDoc('realms/main/realm', { i: 8 }), s.writeDoc('realms/main/realm', { i: 9 })]);
    expect(await s.readDoc('realms/main/realm')).toMatchObject({ rev: 9, doc: { i: 9 } });
    await s.close();
  });

  it('says that a document is damaged once, however often it is read, and again if it is damaged anew', async () => {
    const dir = fresh();
    const lines: string[] = [];
    const s = await open(dir, { log: (l) => void lines.push(l) }, 0);
    await s.writeDoc('realms/main/realm', { i: 1 });
    const file = join(dir, 'realms', 'main', 'realm.json.gz');
    const good = readFileSync(file);
    const said = async () => {
      const from = lines.length;
      for (let i = 0; i < 3; i++) expect(await s.readDoc('realms/main/realm')).toBeNull();
      return lines.slice(from).filter((l) => l.includes('realms/main/realm')).length;
    };
    writeFileSync(file, 'broken');
    expect([await said(), await said()]).toEqual([2, 0]);
    writeFileSync(file, good); // (put back by hand)
    expect((await s.readDoc('realms/main/realm'))?.doc).toEqual({ i: 1 });
    writeFileSync(file, 'broken');
    expect(await said()).toBe(2);
    await s.writeDoc('realms/main/realm', { i: 2 });
    writeFileSync(file, 'broken');
    expect(await said()).toBe(2);
    await s.close();
  });

  it('falls back to the newest good version when the current file is damaged', async () => {
    const dir = fresh();
    const s = await open(dir, {}, 5);
    for (let i = 1; i <= 4; i++) await s.writeDoc('players/p_aaaaaaaaaa', { i });
    await s.close();
    const file = join(dir, 'players', 'p_aaaaaaaaaa.json.gz');
    const bytes = readFileSync(file);
    bytes[bytes.length - 6] ^= 0xff; // flip a byte: gzip's CRC catches it
    writeFileSync(file, bytes);
    // and the newest version is truncated: it is skipped too
    const v3 = join(dir, 'players', 'p_aaaaaaaaaa.versions', '3.json.gz');
    writeFileSync(v3, readFileSync(v3).subarray(0, 10));
    const lines: string[] = [];
    const s2 = await open(dir, { log: (l) => lines.push(l) }, 5);
    const r = await s2.readDoc('players/p_aaaaaaaaaa');
    expect(r).toMatchObject({ doc: { i: 2 }, rev: 2, from: 'version' });
    expect(s2.stats.corruptReads).toBe(2);
    expect(lines.some((l) => /damaged/.test(l))).toBe(true);
    // the next write replaces the damaged file with a rev above every earlier one
    expect((await s2.writeDoc('players/p_aaaaaaaaaa', { i: 5 })).rev).toBe(5);
    expect(await s2.readDoc('players/p_aaaaaaaaaa')).toMatchObject({ doc: { i: 5 }, from: 'current' });
    await s2.close();
  });

  it('leaves a readable document when a crash hits between any two steps of a write', async () => {
    const steps: WriteStep[] = ['temp-written', 'version-copied', 'renamed'];
    for (const step of steps) {
      const dir = fresh();
      const s = await open(dir);
      await s.writeDoc('realms/main/realm', { v: 'old' });
      await s.close();
      const crashing = await open(dir, {
        failAt: (at) => {
          if (at === step) throw new Error(`crash at ${at}`);
        },
      });
      await expect(crashing.writeDoc('realms/main/realm', { v: 'new' })).rejects.toThrow(`crash at ${step}`);
      await crashing.close();
      // the next start (another process in real life) reads the old or the new document, never nothing
      const after = await open(dir);
      const r = await after.readDoc('realms/main/realm');
      expect(r?.from, step).toBe('current');
      expect(r?.doc, step).toEqual(step === 'renamed' ? { v: 'new' } : { v: 'old' });
      expect(readdirSync(join(dir, 'tmp')), step).toEqual([]); // leftovers are cleared at start
      expect((await after.writeDoc('realms/main/realm', { v: 'later' })).rev, step).toBe(step === 'renamed' ? 3 : 2);
      await after.close();
    }
  });

  it('retries a rename that Windows refuses for a moment (EPERM, EBUSY, EACCES), then gives up', async () => {
    const dir = fresh();
    const waits: number[] = [];
    let fails = 3;
    const codes = ['EPERM', 'EBUSY', 'EACCES'];
    const rename = async (a: string, b: string) => {
      if (fails > 0) {
        fails--;
        throw Object.assign(new Error('held'), { code: codes[fails % 3] });
      }
      await fsp.rename(a, b);
    };
    const s = await open(dir, { rename, sleep: async (ms) => void waits.push(ms) });
    await s.writeDoc('players/index', { ok: 1 });
    expect(waits).toEqual([20, 40, 80]);
    expect(s.stats.renameRetries).toBe(3);
    expect((await s.readDoc('players/index'))?.doc).toEqual({ ok: 1 });
    // always held: 10 retries, then the error; the current document is untouched and no temp file stays
    fails = 1e9;
    waits.length = 0;
    await expect(s.writeDoc('players/index', { ok: 2 })).rejects.toThrow('held');
    expect(waits).toEqual(RENAME_WAITS);
    expect(waits[waits.length - 1]).toBe(500);
    expect(s.stats.failures).toBe(1);
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
    expect((await s.readDoc('players/index'))?.doc).toEqual({ ok: 1 });
    // other errors are not retried
    fails = 0;
    const other = await open(fresh(), { rename: async () => Promise.reject(Object.assign(new Error('gone'), { code: 'ENOENT' })), sleep: async (ms) => void waits.push(ms) });
    waits.length = 0;
    await expect(other.writeDoc('x', {})).rejects.toThrow('gone');
    expect(waits).toEqual([]);
    await Promise.all([s.close(), other.close()]);
  });

  it('L2: a lock whose number now belongs to another program does not stop a start; one whose server lives does, whatever its number says', async () => {
    const dir = fresh();
    const file = join(dir, 'server.lock');
    await (await open(dir)).close(); // (lays the folder out)
    // a server in a process of its own, then a power cut
    const child = spawn(process.execPath, [join('node_modules', 'vite-node', 'vite-node.mjs'), join('tests', 'fixtures', 'holdlock.ts'), dir], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((ok, no) => {
      child.stdout.on('data', (d) => String(d).includes('held') && ok());
      child.on('exit', () => no(new Error('the holder ended')));
    });
    // it lives: refused, though its lock names a number nobody has
    await expect(open(dir)).rejects.toThrow(/in use by another server \(pid \d+\): stop it first/);
    const left = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...left, pid: 2147483000 }));
    await expect(open(dir)).rejects.toBeInstanceOf(DataLockedError);
    writeFileSync(file, JSON.stringify(left));
    child.removeAllListeners('exit');
    const over = new Promise((ok) => child.on('exit', ok));
    child.kill('SIGKILL');
    await over;
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(left); // (nothing tidied up)
    // its number is given out again: to a program that runs, or to the new server itself
    for (const pid of [process.ppid, process.pid]) {
      writeFileSync(file, JSON.stringify({ ...left, pid }) + '\n');
      const s = await open(dir);
      expect(JSON.parse(readFileSync(file, 'utf8')).id).not.toBe(left.id);
      await expect(open(dir)).rejects.toBeInstanceOf(DataLockedError);
      await s.close();
      expect(existsSync(file)).toBe(false);
    }
  }, 30_000);

  it('L2: an older version\'s lock with a running number is refused, with what to do; its own number is no obstacle', async () => {
    const dir = fresh();
    const file = join(dir, 'server.lock');
    await (await open(dir)).close();
    const old = { startedAt: Date.now(), host: hostname(), id: 'ab12' };
    writeFileSync(file, JSON.stringify({ ...old, pid: process.ppid }));
    const e = await open(dir).then(() => null, (x: Error) => x);
    expect(e).toBeInstanceOf(DataLockedError);
    expect(e!.message).toContain(`pid ${process.ppid}`);
    expect(e!.message).toContain(`delete the file ${file} and start again`);
    expect(JSON.parse(readFileSync(file, 'utf8')).id).toBe('ab12'); // (left alone)
    writeFileSync(file, JSON.stringify({ ...old, pid: process.pid }));
    await (await open(dir)).close();
  });

  it('L2: a clock set forward while an older server runs does not make its lock a dead one: it answers on its admin path', async () => {
    const dir = fresh();
    const file = join(dir, 'server.lock');
    await (await open(dir)).close();
    writeFileSync(file, JSON.stringify({ pid: process.ppid, startedAt: Date.now(), host: hostname(), id: 'ab12' }));
    const now = () => Date.now() + 365 * 86_400_000;
    const old = createServer().listen(adminSocketPath(dir));
    await new Promise((ok) => old.once('listening', ok));
    await expect(open(dir, { now })).rejects.toBeInstanceOf(DataLockedError);
    await new Promise((ok) => old.close(ok));
    await (await open(dir, { now })).close();
  });

  it('L2: of eight servers that find the same dead lock at once, one starts', async () => {
    for (let round = 0; round < 10; round++) {
      const dir = fresh();
      await (await open(dir)).close();
      writeFileSync(join(dir, 'server.lock'), JSON.stringify({ pid: process.ppid, startedAt: 1, host: hostname(), id: `dead${round}`, sign: true }));
      const got = await Promise.allSettled(Array.from({ length: 8 }, () => lockData(dir)));
      const won = got.filter((r) => r.status === 'fulfilled');
      expect([round, won.length]).toEqual([round, 1]);
      for (const r of got) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(DataLockedError);
      await (won[0] as PromiseFulfilledResult<{ release(): Promise<void> }>).value.release();
    }
  });

  it('refuses a second server on the same data folder, and takes over a stale lock', async () => {
    const dir = fresh();
    const s = await open(dir);
    await expect(open(dir)).rejects.toBeInstanceOf(DataLockedError);
    await expect(open(dir)).rejects.toThrow(/in use by another server \(pid \d+\)/);
    await s.close();
    expect(existsSync(join(dir, 'server.lock'))).toBe(false);
    // a lock left by a crashed process (pid not running) is taken over
    writeFileSync(join(dir, 'server.lock'), JSON.stringify({ pid: 999999, startedAt: 1, host: 'this-pc' }));
    const s2 = await open(dir, { host: 'this-pc', isAlive: () => false });
    expect(JSON.parse(readFileSync(join(dir, 'server.lock'), 'utf8')).pid).toBe(process.pid);
    await s2.close();
    // a lock from another machine (a copied folder) is refused, even if that pid means nothing here
    writeFileSync(join(dir, 'server.lock'), JSON.stringify({ pid: 999999, startedAt: 1, host: 'other-pc' }));
    await expect(lockData(dir, { host: 'this-pc', isAlive: () => false })).rejects.toThrow(/another machine/);
    rmSync(join(dir, 'server.lock'));

    // through the HTTP server: the second start fails before listening, the first keeps running
    const config = { ...defaultConfig(root, join(root, 'app')), port: 0, dataDir: join(dir, 'srv'), buildDir: join(root, 'none') };
    const a = await startServer(config, { log: () => {} });
    await expect(startServer(config, { log: () => {} })).rejects.toBeInstanceOf(DataLockedError);
    expect((await fetch(`${a.url}/api/health`)).status).toBe(200);
    await a.close();
    const b = await startServer(config, { log: () => {} }); // free again after a clean stop
    await b.close();
  });

  it('refuses a data folder written by a newer build', async () => {
    const dir = fresh();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'server.json'), JSON.stringify({ format: 99, createdAt: 1, realms: ['main'] }));
    await expect(open(dir)).rejects.toThrow(/format 99, newer than this build/);
    expect(existsSync(join(dir, 'server.lock'))).toBe(false); // the lock is released on the way out
  });
});
