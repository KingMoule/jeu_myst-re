// S1.8: first-time setup in a temp home (a dry run writes nothing; a real run writes only inside the temp home and
// installs nothing at boot without --service), the service file of each OS, and the dist-server layout guard.
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config';
import { launchdPlist, runSetup, systemdUnit, windowsTask, type Check, type ServiceSpec } from '../server/setup';

const root = mkdtempSync(join(tmpdir(), 'hm-setup-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;

/** A fake app folder holding a built dist-server. */
const app = join(root, 'app');
mkdirSync(join(app, 'dist-server'), { recursive: true });
for (const f of ['main', 'run', 'admin', 'datacli', 'setup']) writeFileSync(join(app, 'dist-server', `${f}.js`), `// ${f}\n`);
writeFileSync(join(app, 'dist-server', 'main.js.map'), '{}');

function setup(args: string[], o: { platform?: NodeJS.Platform; node?: string; home?: string } = {}) {
  const home = o.home ?? join(root, `home${++n}`);
  mkdirSync(home, { recursive: true });
  const calls: string[] = [];
  const check: Check = (cmd, a) => {
    calls.push(`${cmd} ${a.join(' ')}`);
    return cmd === 'git' ? { code: 0, out: 'git version 2.50.0\n' } : { code: 0, out: '' };
  };
  const lines: string[] = [];
  const run = runSetup(args, (l) => lines.push(l), {
    home,
    appRoot: app,
    platform: o.platform ?? 'win32',
    nodeVersion: o.node ?? '24.11.0',
    execPath: 'C:\\Program Files\\nodejs\\node.exe',
    env: { PATH: '/usr/bin', USERDOMAIN: 'PC' },
    check,
    user: 'PC\\owner',
  });
  return run.then((code) => ({ code, home, calls, lines, out: lines.join('\n') }));
}

/** Every file under a folder, relative. */
function tree(dir: string, base = ''): string[] {
  return readdirSync(join(dir, base), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? tree(dir, join(base, d.name)) : [join(base, d.name).replace(/\\/g, '/')],
  );
}

describe('server setup (S1.8)', () => {
  it('a dry run checks and explains, and writes nothing', async () => {
    const r = await setup(['--dry-run']);
    expect(r.code).toBe(0);
    expect(readdirSync(r.home)).toEqual([]);
    expect(r.calls).toEqual(['git --version']);
    expect(r.out).toMatch(/\[dry run\] write .*config\.json/);
    expect(r.out).toMatch(/\[dry run\] make the admin key/);
    expect(r.out).toContain('Dry run: nothing was written.');
  });

  it('a real run writes only inside the home, never prints the key, installs nothing without --service', async () => {
    const r = await setup(['--port', '8790']);
    expect(r.code).toBe(0);
    expect(readdirSync(r.home)).toEqual(['hollowmarch-server']);
    const files = tree(join(r.home, 'hollowmarch-server'));
    expect(files).toEqual(
      expect.arrayContaining(['config.json', 'data/secrets/admin.key', 'service/hollowmarch-server.xml', 'supervisor/dist-server/run.js', 'supervisor/dist-server/main.js']),
    );
    expect(files).not.toContain('supervisor/dist-server/main.js.map');
    for (const d of ['data', 'releases', 'logs', 'backups']) expect(readdirSync(join(r.home, 'hollowmarch-server'))).toContain(d);
    const config = JSON.parse(readFileSync(join(r.home, 'hollowmarch-server', 'config.json'), 'utf8'));
    expect(config).toEqual({ mode: 'test', port: 8790, publicUrl: '', updateEveryMin: 5, dataDir: 'data', backupDir: 'backups', releasesDir: 'releases', repoDir: 'repo', runLogDir: 'logs' });
    // whoever reads it resolves the folders inside this home, never the account's real one
    const loaded = loadConfig({ argv: ['--config', join(r.home, 'hollowmarch-server', 'config.json')], env: {}, appRoot: app });
    for (const k of ['dataDir', 'backupDir', 'releasesDir', 'repoDir', 'runLogDir'] as const) expect(loaded.config[k].startsWith(join(r.home, 'hollowmarch-server'))).toBe(true);
    const key = readFileSync(join(r.home, 'hollowmarch-server', 'data', 'secrets', 'admin.key'), 'utf8').trim();
    expect(key).toMatch(/^hma_/);
    expect(r.out).not.toContain(key);
    expect(r.calls).toEqual(['git --version']); // no schtasks
    expect(r.out).toMatch(/1\. Start the server by hand/);
    expect(r.out).toMatch(/tailscale funnel --bg 8790/);
    expect(r.out).toMatch(/admin\.js" invite "<name>"/);

    // again: the config and the key are kept, the supervisor refreshed
    writeFileSync(join(r.home, 'hollowmarch-server', 'supervisor', 'dist-server', 'stale.js'), '');
    const again = await setup(['--mode', 'service'], { home: r.home });
    expect(again.code).toBe(0);
    expect(again.out).toMatch(/--mode and --port are ignored/);
    expect(JSON.parse(readFileSync(join(r.home, 'hollowmarch-server', 'config.json'), 'utf8')).port).toBe(8790);
    expect(readFileSync(join(r.home, 'hollowmarch-server', 'data', 'secrets', 'admin.key'), 'utf8').trim()).toBe(key);
    expect(readdirSync(join(r.home, 'hollowmarch-server', 'supervisor', 'dist-server'))).not.toContain('stale.js');
  });

  it('an old Node or a missing build stops it before anything is written', async () => {
    const r = await setup([], { node: '22.12.0' });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/Node 24 or newer is needed/);
    expect(readdirSync(r.home)).toEqual([]);
  });

  it('--service installs the user service (Linux: systemd --user), never with admin rights', async () => {
    const r = await setup(['--service'], { platform: 'linux' });
    expect(r.code).toBe(0);
    expect(r.calls).toContain('systemctl --user daemon-reload');
    expect(r.calls).toContain('systemctl --user enable --now hollowmarch-server.service');
    expect(r.calls.some((c) => c.startsWith('sudo'))).toBe(false);
    expect(r.out).toMatch(/The service is installed/);
  });

  it('Windows service mode: --service prints the one admin command instead of running it', async () => {
    const r = await setup(['--service', '--mode', 'service']);
    expect(r.code).toBe(0);
    expect(r.calls).toEqual(['git --version']);
    expect(r.out).toMatch(/one admin command: schtasks \/Create \/TN "Hollowmarch server" \/XML ".*hollowmarch-server\.xml" \/F/);
  });
});

describe('service files (S1.8)', () => {
  const spec = (o: Partial<ServiceSpec> = {}): ServiceSpec => ({
    node: 'C:\\Program Files\\nodejs\\node.exe',
    runJs: 'C:\\Users\\A&B\\hollowmarch-server\\supervisor\\dist-server\\run.js',
    configFile: 'C:\\Users\\A&B\\hollowmarch-server\\config.json',
    home: 'C:\\Users\\A&B\\hollowmarch-server',
    logDir: 'C:\\Users\\A&B\\hollowmarch-server\\logs',
    mode: 'service',
    heapMB: 1536,
    user: 'PC\\owner',
    path: '/usr/local/bin:/usr/bin',
    ...o,
  });

  it('Windows: a Task Scheduler task in UTF-16, at startup (service) or at logon (test)', () => {
    const f = windowsTask(spec());
    expect([...f.content.subarray(0, 2)]).toEqual([0xff, 0xfe]);
    const xml = f.content.subarray(2).toString('utf16le');
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-16"?>');
    expect(xml).toContain('<BootTrigger>');
    expect(xml).toContain('<LogonType>S4U</LogonType>');
    expect(xml).toContain('<RunLevel>LeastPrivilege</RunLevel>');
    expect(xml).toContain('<Command>C:\\Program Files\\nodejs\\node.exe</Command>');
    expect(xml).toContain('<Arguments>&quot;C:\\Users\\A&amp;B\\hollowmarch-server\\supervisor\\dist-server\\run.js&quot; --config &quot;C:\\Users\\A&amp;B\\hollowmarch-server\\config.json&quot;</Arguments>');
    expect(xml).toContain('<RestartOnFailure><Interval>PT1M</Interval><Count>10</Count></RestartOnFailure>');
    expect(xml).toContain('<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>');
    expect(f.install).toEqual([]);
    expect(f.adminHint).toMatch(/administrator/);
    const t = windowsTask(spec({ mode: 'test' })).content.subarray(2).toString('utf16le');
    expect(t).toContain('<LogonTrigger><Enabled>true</Enabled><UserId>PC\\owner</UserId>');
    expect(t).toContain('<LogonType>InteractiveToken</LogonType>');
    expect(t).toContain('<Priority>7</Priority>');
  });

  it('Linux: a systemd user unit; only the supervisor gets the stop signal', () => {
    const u = systemdUnit(spec({ node: '/usr/bin/node', runJs: '/home/hm/hollowmarch-server/supervisor/dist-server/run.js', configFile: '/home/hm/100%/config.json', home: '/home/hm/hollowmarch-server', user: 'hm' }));
    const text = u.content.toString('utf8');
    expect(text).toContain('ExecStart="/usr/bin/node" "/home/hm/hollowmarch-server/supervisor/dist-server/run.js" --config "/home/hm/100%%/config.json"');
    expect(text).toContain('KillMode=mixed');
    expect(text).toContain('Restart=on-failure');
    expect(text).toContain('MemoryMax=3072M');
    expect(text).toContain('WantedBy=default.target');
    expect(text).not.toMatch(/NODE_ENV/); // npm ci in a release needs the dev tools
    expect(u.adminHint).toBe('sudo loginctl enable-linger hm   (once: starts it at boot, before anyone logs in)');
  });

  it('macOS: a launchd agent that restarts a failed supervisor', () => {
    const p = launchdPlist(spec({ node: '/opt/homebrew/bin/node', runJs: '/Users/hm/hollowmarch-server/supervisor/dist-server/run.js', configFile: '/Users/hm/hollowmarch-server/config.json', home: '/Users/hm/hollowmarch-server', logDir: '/Users/hm/hollowmarch-server/logs' }));
    const text = p.content.toString('utf8');
    expect(text).toContain('<key>Label</key><string>com.hollowmarch.server</string>');
    expect(text).toContain('<key>ProgramArguments</key><array><string>/opt/homebrew/bin/node</string><string>/Users/hm/hollowmarch-server/supervisor/dist-server/run.js</string><string>--config</string>');
    expect(text).toContain('<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>');
    expect(p.install.map(([c]) => c)).toEqual(['mkdir', 'cp', 'launchctl']);
  });
});

describe('the dist-server layout guard', () => {
  const check = (files: string[]) => {
    const dir = join(root, `layout${++n}`);
    for (const f of files) {
      mkdirSync(join(dir, f, '..'), { recursive: true });
      writeFileSync(join(dir, f), '');
    }
    const r = spawnSync(process.execPath, ['scripts/serverlayout.mjs', dir], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout };
  };
  const entries = ['main.js', 'admin.js', 'datacli.js', 'run.js', 'setup.js'];

  it('passes entries and [name]-[hash].js chunks at the root', () => {
    const r = check([...entries, 'main.js.map', 'config-D_it7ktj.js', 'config-D_it7ktj.js.map']);
    expect(r.out).toMatch(/server layout: ok/);
    expect(r.code).toBe(0);
  });

  it('refuses a missing entry, a chunk under assets/ and a chunk without a hash', () => {
    const r = check([...entries.slice(1), 'assets/config-D_it7ktj.js', 'config.js']);
    expect(r.code).toBe(1);
    expect(r.out).toContain('entry main.js is not at the root');
    expect(r.out).toContain('dist-server/assets/ is a folder');
    expect(r.out).toContain('dist-server/config.js is not named [name]-[hash].js');
  });
});
