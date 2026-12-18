// S1.6: ops basics: the full /status (every block, numbers only), the rotated log file with spoiler-free lines, the
// disk budget, test and service modes, and the new config keys. In-process servers on port 0, temp folders only.
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adminCall } from '../server/admin';
import { startServer, type ServerApp } from '../server/app';
import { defaultConfig, heapCapMB, loadConfig, type ServerConfig } from '../server/config';
import { logFile, openLog, scrub } from '../server/log';
import { countErrors } from '../server/ops';

const root = mkdtempSync(join(tmpdir(), 'hm-ops-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = (tag = 'd') => join(root, `${tag}${++n}`);
const configFor = (o: Partial<ServerConfig> = {}): ServerConfig => {
  const home = fresh('home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), ...o };
};
const status = async (app: ServerApp) => (await (await fetch(`${app.url}/status`)).json()) as Record<string, any>;

describe('server ops (S1.6)', () => {
  it('/status has every block, numbers and generic words only', async () => {
    const app = await startServer(configFor(), { log: () => {} });
    try {
      await app.storage.writeDoc('realms/main/realm', { format: 1, name: 'Some realm text' });
      const s = await status(app);
      expect(Object.keys(s).sort()).toEqual(
        ['backups', 'disk', 'errors', 'heapMB', 'memMB', 'mode', 'ok', 'players', 'reports', 'saves', 'state', 'tick', 'uptimeS', 'version'].sort(),
      );
      expect(s.reports).toEqual({ queued: 0, sentToday: 0, failed: 0 }); // S1.4
      expect(s.state).toBe('running');
      expect(s.mode).toBe('test');
      expect(s.heapMB.cap).toBe(512);
      expect(s.heapMB.limit).toBeGreaterThan(0);
      expect(s.saves).toMatchObject({ failures: 0, damaged: 0 });
      expect(s.saves.lastAgoS).toBe(0);
      expect(s.backups).toEqual({ lastAgoS: null, kept: 0, failures: 0, nextInS: null }); // test mode: no schedule
      expect(s.disk.budgetMB).toBe(5000);
      expect(s.disk.over).toBe(false);
      expect(s.disk.dataMB).toBeGreaterThanOrEqual(0);
      expect(s.errors).toEqual({ count: 0, lastAgoS: null });
      expect(s.tick).toEqual({ hz: 0, p50Ms: 0, p95Ms: 0, overruns: 0 });
      // only numbers, booleans, null and the fixed words (version, state, mode) anywhere in the body
      const leaves: unknown[] = [];
      const walk = (v: unknown) => (v && typeof v === 'object' ? Object.values(v).forEach(walk) : leaves.push(v));
      walk(s);
      for (const v of leaves) {
        if (typeof v === 'string') expect([s.version, 'running', 'test']).toContain(v);
        else expect(v === null || typeof v === 'number' || typeof v === 'boolean').toBe(true);
      }
      // a backup made by the server shows up
      await app.ops.backup('manual');
      const after = await status(app);
      expect(after.backups).toMatchObject({ lastAgoS: 0, kept: 1, failures: 0 });
      expect(after.disk.backupsMB).toBeGreaterThanOrEqual(0);
    } finally {
      await app.close();
    }
  });

  it('service mode schedules the nightly backup; the schedule stops with the server', async () => {
    const app = await startServer(configFor({ mode: 'service', backupAt: '04:30' }), { log: () => {} });
    const s = await status(app);
    expect(s.mode).toBe('service');
    expect(s.heapMB.cap).toBe(1536);
    expect(s.backups.nextInS).toBeGreaterThan(0);
    expect(s.backups.nextInS).toBeLessThanOrEqual(24 * 3600);
    await app.close();
  });

  it('rotates the log file by size and keeps logKeep files', () => {
    const dir = fresh('logs');
    const echoed: string[] = [];
    const log = openLog({ dir, maxBytes: 300, keep: 3, echo: (l) => echoed.push(l), now: () => 0 });
    for (let i = 0; i < 60; i++) log.line(`line ${String(i).padStart(3, '0')} ${'.'.repeat(30)}`);
    expect(echoed.length).toBe(60);
    expect(readdirSync(dir).sort()).toEqual(['server.1.log', 'server.2.log', 'server.log']);
    for (const f of readdirSync(dir)) expect(statSync(join(dir, f)).size).toBeLessThanOrEqual(300);
    // the newest lines are in server.log, the ones before in server.1.log, in order
    const cur = readFileSync(logFile(dir), 'utf8').trim().split('\n');
    const prev = readFileSync(logFile(dir, 1), 'utf8').trim().split('\n');
    expect(cur[cur.length - 1]).toContain('line 059');
    const num = (l: string) => Number(/line (\d+)/.exec(l)![1]);
    expect(num(prev[prev.length - 1]) + 1).toBe(num(cur[0]));
    // a new logger on the same folder appends and keeps rotating
    const again = openLog({ dir, maxBytes: 300, keep: 3, echo: () => {} });
    again.line('after restart');
    expect(readFileSync(logFile(dir), 'utf8')).toContain('after restart');
    // keep 1: only the current file
    const one = fresh('logs');
    const single = openLog({ dir: one, maxBytes: 100, keep: 1, echo: () => {} });
    for (let i = 0; i < 20; i++) single.line(`x${i} ${'.'.repeat(30)}`);
    expect(readdirSync(one)).toEqual(['server.log']);
  });

  it('log lines are spoiler-free: no keys, labels or game data, even from a busy server', async () => {
    const config = configFor();
    const lines: string[] = [];
    const log = openLog({ dir: join(config.dataDir, 'logs'), maxBytes: 1 << 20, keep: 2, echo: (l) => lines.push(l) });
    const app = await startServer(config, { log: log.line });
    const label = 'Zephyrine Quill';
    const lore = 'Gloomfang the Unbroken';
    let key = '';
    try {
      const r = await adminCall(config.dataDir, 'POST', '/api/admin/invites', { label });
      key = String(r.body.link).split('#k=')[1];
      expect((await fetch(`${app.url}/api/me`, { headers: { 'X-HM-Key': key } })).status).toBe(200);
      expect((await fetch(`${app.url}/api/me`, { headers: { 'X-HM-Key': key.slice(0, -2) + 'zz' } })).status).toBe(401);
      await app.storage.writeDoc('realms/main/realm', { format: 1, boss: lore });
      await app.ops.backup('manual');
    } finally {
      await app.close();
    }
    const adminKey = readFileSync(join(config.dataDir, 'secrets', 'admin.key'), 'utf8').trim();
    const text = readFileSync(log.file, 'utf8');
    expect(text).toMatch(/start v.* mode=test/);
    expect(text).toMatch(/backup manual: \d+ files/);
    expect(text).toMatch(/stop \(close\)/);
    expect(text.trim().split('\n').length).toBe(lines.length);
    for (const secret of [label, 'Zephyrine', lore, 'Gloomfang', key, adminKey]) expect(text, secret).not.toContain(secret);
    expect(text).not.toMatch(/p_[a-z2-7]{10}/); // no player id either
    // the scrubber masks anything shaped like a key, flattens line breaks and cuts long lines
    expect(scrub(`oops ${key} and ${adminKey}`)).not.toMatch(/hm[a-z0-9]_[A-Za-z0-9_-]{8}/);
    expect(scrub('a\nb\r\nc')).toBe('a b c');
    expect(scrub('y'.repeat(1000)).length).toBeLessThan(450);
  });

  it('warns in the log and in /status when the data folder grows past its budget', async () => {
    const config = configFor({ diskBudgetMB: 1 });
    const lines: string[] = [];
    const app = await startServer(config, { log: (l) => lines.push(l) });
    try {
      expect((await status(app)).disk.over).toBe(false);
      writeFileSync(join(config.dataDir, 'reports-big.bin'), randomBytes(1_300_000));
      await app.ops.measure();
      const s = await status(app);
      expect(s.disk.over).toBe(true);
      expect(s.disk.dataMB).toBeGreaterThan(1);
      expect(lines.filter((l) => l.startsWith('warning: the data folder'))).toHaveLength(1);
      await app.ops.measure(); // still over: no second warning
      expect(lines.filter((l) => l.startsWith('warning: the data folder'))).toHaveLength(1);
      rmSync(join(config.dataDir, 'reports-big.bin'));
      await app.ops.measure();
      expect((await status(app)).disk.over).toBe(false);
      expect(lines.some((l) => l.includes('back under its budget'))).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('counts error lines for /status', () => {
    const seen: string[] = [];
    let t = 1000;
    const c = countErrors((l) => seen.push(l), () => t);
    c.log('start');
    c.log('error something failed');
    t = 5000;
    c.log('Error: another');
    c.log('no error here');
    expect(c.stats).toEqual({ count: 2, lastAt: 5000 });
    expect(seen).toHaveLength(4);
  });

  it('reads and validates the S1.5/S1.6 config keys', () => {
    const home = fresh('home');
    const appRoot = join(root, 'app');
    mkdirSync(appRoot, { recursive: true });
    const load = (env: Record<string, string>) => loadConfig({ env, argv: [], home, appRoot, cwd: root });
    const d = load({}).config;
    expect(d).toMatchObject({ mode: 'test', backupAt: '04:30', backupMirrorDir: '', maxHeapMB: 0, diskBudgetMB: 5000, logMaxMB: 10, logKeep: 5 });
    expect(heapCapMB(d)).toBe(512);
    const s = load({ HM_MODE: 'service', HM_BACKUP_AT: '23:05', HM_BACKUP_MIRROR_DIR: 'mirror', HM_DISK_BUDGET_MB: '200' }).config;
    expect(s).toMatchObject({ mode: 'service', backupAt: '23:05', backupMirrorDir: join(root, 'mirror'), diskBudgetMB: 200 });
    expect(heapCapMB(s)).toBe(1536);
    expect(heapCapMB({ ...s, maxHeapMB: 700 })).toBe(700);
    // an empty mirror in the config file stays empty (not the file's folder)
    const cfg = join(fresh('cfg'), 'c.json');
    mkdirSync(join(cfg, '..'), { recursive: true });
    writeFileSync(cfg, JSON.stringify({ backupMirrorDir: '' }));
    expect(load({ HM_CONFIG: cfg }).config.backupMirrorDir).toBe('');
    for (const [k, v, re] of [
      ['HM_MODE', 'fast', /mode/],
      ['HM_BACKUP_AT', '4:30', /backupAt/],
      ['HM_BACKUP_AT', '24:00', /backupAt/],
      ['HM_BACKUP_MIRROR_DIR', join(appRoot, 'm'), /backupMirrorDir must be outside/],
      ['HM_BACKUP_DIR', join(home, 'hollowmarch-server', 'data', 'b'), /overlap/],
      ['HM_MAX_HEAP_MB', '64', /maxHeapMB/],
      ['HM_DISK_BUDGET_MB', '0', /diskBudgetMB/],
      ['HM_LOG_KEEP', '0', /logKeep/],
      ['HM_LOG_MAX_MB', 'x', /integer/],
    ] as const) {
      expect(() => load({ [k]: v }), `${k}=${v}`).toThrow(re);
    }
    expect(existsSync(join(home, 'hollowmarch-server'))).toBe(false); // loading a config creates nothing
  });
});
