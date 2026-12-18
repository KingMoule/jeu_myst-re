// First-time setup of a server machine (docs/design/server-s1.md "Operations", S1.8):
//
//   npm run server:setup [-- --dry-run] [--service] [--mode test|service] [--port <n>] [--home <folder>]
//
// Checks Node (24+) and Git, makes the folders (data, releases, logs, backups), writes config.json (kept when it
// exists), makes the admin key (never printed), copies this build's supervisor into `<server home>/supervisor/`
// (the service runs that copy, so it never depends on a development checkout), writes the service file for this OS
// into `<server home>/service/`, and prints the next steps. `--dry-run` only says what it would do. Nothing is
// installed at boot unless `--service` is given; setup never asks for admin rights (it prints the one admin command
// where an OS needs it). Running it again is safe: it keeps the config and the key, and refreshes the supervisor.
import { spawnSync } from 'node:child_process';
import { existsSync, promises as fsp } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminKeyFile, loadAdminKey } from './auth';
import { APP_ROOT, heapCapMB, loadConfig, serverHome, validateConfig, type ServerConfig } from './config';

export const MIN_NODE = 24;
export const TASK_NAME = 'Hollowmarch server';
export const UNIT_NAME = 'hollowmarch-server.service';
export const PLIST_LABEL = 'com.hollowmarch.server';

export type Check = (cmd: string, args: string[]) => { code: number | null; out: string };

const realCheck: Check = (cmd, args) => {
  const r = spawnSync(cmd, args, { shell: false, windowsHide: true, encoding: 'utf8', timeout: 120_000 });
  return { code: r.error ? null : r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

export interface SetupOptions {
  /** The account's home folder (tests: a temp folder); the server home is `<home>/hollowmarch-server`. */
  home?: string;
  /** The folder holding `dist-server/` to copy the supervisor from. */
  appRoot?: string;
  platform?: NodeJS.Platform;
  nodeVersion?: string;
  execPath?: string;
  env?: NodeJS.ProcessEnv;
  /** Runs `git --version` and the service install commands (tests: a fake). */
  check?: Check;
  user?: string;
}

export interface ServiceSpec {
  node: string;
  runJs: string;
  configFile: string;
  home: string;
  logDir: string;
  mode: 'test' | 'service';
  heapMB: number;
  user: string;
  path: string;
}

export interface ServiceFile {
  /** File name in `<server home>/service/`. */
  name: string;
  content: Buffer;
  /** Commands `--service` runs (no admin rights needed), and the admin command to print, if any. */
  install: [string, string[]][];
  adminHint: string | null;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const winArg = (s: string) => `"${s.replace(/"/g, '')}"`;
/** A systemd argument: quoted, with `\`, `"` and the `%` specifier escaped. */
const unitArg = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%')}"`;

/** Windows: a Task Scheduler task. Service mode: at startup, whether anyone is logged on or not (S4U: no password
 * stored), normal priority; installing a startup task needs one admin command. Test mode: at the owner's logon, in a
 * visible window, below normal priority; no admin rights needed. Both restart a failed supervisor every minute. */
export function windowsTask(s: ServiceSpec): ServiceFile {
  const service = s.mode === 'service';
  const trigger = service
    ? '<BootTrigger><Enabled>true</Enabled><Delay>PT1M</Delay></BootTrigger>'
    : `<LogonTrigger><Enabled>true</Enabled><UserId>${xml(s.user)}</UserId><Delay>PT30S</Delay></LogonTrigger>`;
  const text = [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    '  <RegistrationInfo><Description>Hollowmarch home server (supervisor and updater)</Description></RegistrationInfo>',
    `  <Triggers>${trigger}</Triggers>`,
    '  <Principals>',
    '    <Principal id="Author">',
    `      <UserId>${xml(s.user)}</UserId>`,
    `      <LogonType>${service ? 'S4U' : 'InteractiveToken'}</LogonType>`,
    '      <RunLevel>LeastPrivilege</RunLevel>',
    '    </Principal>',
    '  </Principals>',
    '  <Settings>',
    '    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>',
    '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
    '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
    '    <AllowHardTerminate>true</AllowHardTerminate>',
    '    <StartWhenAvailable>true</StartWhenAvailable>',
    '    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>',
    '    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>',
    '    <AllowStartOnDemand>true</AllowStartOnDemand>',
    '    <Enabled>true</Enabled>',
    '    <Hidden>false</Hidden>',
    '    <RunOnlyIfIdle>false</RunOnlyIfIdle>',
    '    <WakeToRun>false</WakeToRun>',
    '    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>',
    `    <Priority>${service ? 5 : 7}</Priority>`,
    '    <RestartOnFailure><Interval>PT1M</Interval><Count>10</Count></RestartOnFailure>',
    '  </Settings>',
    '  <Actions Context="Author">',
    '    <Exec>',
    `      <Command>${xml(s.node)}</Command>`,
    `      <Arguments>${xml(`${winArg(s.runJs)} --config ${winArg(s.configFile)}`)}</Arguments>`,
    `      <WorkingDirectory>${xml(s.home)}</WorkingDirectory>`,
    '    </Exec>',
    '  </Actions>',
    '</Task>',
    '',
  ].join('\r\n');
  // Task Scheduler reads UTF-16 with a byte order mark, as it exports
  const content = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
  const file = join(s.home, 'service', 'hollowmarch-server.xml');
  const create: [string, string[]] = ['schtasks', ['/Create', '/TN', TASK_NAME, '/XML', file, '/F']];
  return {
    name: 'hollowmarch-server.xml',
    content,
    install: service ? [] : [create],
    adminHint: service ? `schtasks /Create /TN "${TASK_NAME}" /XML "${file}" /F   (in a terminal opened as administrator)` : null,
  };
}

/** Linux: a systemd user unit. `KillMode=mixed`: only the supervisor gets SIGTERM, it stops the server itself (the
 * server must not get a second stop request while it saves). Runs at boot without a login once lingering is on. */
export function systemdUnit(s: ServiceSpec): ServiceFile {
  const text = [
    '[Unit]',
    'Description=Hollowmarch home server (supervisor and updater)',
    'After=network-online.target',
    'Wants=network-online.target',
    '',
    '[Service]',
    'Type=simple',
    `WorkingDirectory=${unitArg(s.home)}`,
    `ExecStart=${unitArg(s.node)} ${unitArg(s.runJs)} --config ${unitArg(s.configFile)}`,
    `Environment=${unitArg(`PATH=${s.path}`)}`,
    'Restart=on-failure',
    'RestartSec=30',
    'KillMode=mixed',
    'TimeoutStopSec=60',
    // the server's heap cap, plus room for the supervisor and a release build (npm, vite)
    `MemoryMax=${s.heapMB + 1536}M`,
    `Nice=${s.mode === 'service' ? 0 : 10}`,
    'NoNewPrivileges=true',
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
  const dir = join(homedirOf(s), '.config', 'systemd', 'user');
  return {
    name: UNIT_NAME,
    content: Buffer.from(text, 'utf8'),
    install: [
      ['mkdir', ['-p', dir]],
      ['cp', [join(s.home, 'service', UNIT_NAME), join(dir, UNIT_NAME)]],
      ['systemctl', ['--user', 'daemon-reload']],
      ['systemctl', ['--user', 'enable', '--now', UNIT_NAME]],
    ],
    adminHint: `sudo loginctl enable-linger ${s.user}   (once: starts it at boot, before anyone logs in)`,
  };
}

/** macOS: a launchd agent of the account (starts at its login, restarted when it fails). */
export function launchdPlist(s: ServiceSpec): ServiceFile {
  const str = (v: string) => `<string>${xml(v)}</string>`;
  const text = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    `  <key>Label</key>${str(PLIST_LABEL)}`,
    `  <key>ProgramArguments</key><array>${[s.node, s.runJs, '--config', s.configFile].map(str).join('')}</array>`,
    `  <key>WorkingDirectory</key>${str(s.home)}`,
    `  <key>EnvironmentVariables</key><dict><key>PATH</key>${str(s.path)}</dict>`,
    '  <key>RunAtLoad</key><true/>',
    '  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>',
    '  <key>ThrottleInterval</key><integer>30</integer>',
    '  <key>ExitTimeOut</key><integer>60</integer>',
    `  <key>ProcessType</key>${str(s.mode === 'service' ? 'Standard' : 'Background')}`,
    `  <key>StandardOutPath</key>${str(join(s.logDir, 'launchd.log'))}`,
    `  <key>StandardErrorPath</key>${str(join(s.logDir, 'launchd.log'))}`,
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
  const dest = join(homedirOf(s), 'Library', 'LaunchAgents', `${PLIST_LABEL}.plist`);
  return {
    name: `${PLIST_LABEL}.plist`,
    content: Buffer.from(text, 'utf8'),
    install: [
      ['mkdir', ['-p', join(homedirOf(s), 'Library', 'LaunchAgents')]],
      ['cp', [join(s.home, 'service', `${PLIST_LABEL}.plist`), dest]],
      ['launchctl', ['load', '-w', dest]],
    ],
    adminHint: null,
  };
}

/** The account's home: the server home's parent. */
const homedirOf = (s: ServiceSpec) => resolve(s.home, '..');

export function serviceFile(platform: NodeJS.Platform, s: ServiceSpec): ServiceFile {
  if (platform === 'win32') return windowsTask(s);
  if (platform === 'darwin') return launchdPlist(s);
  return systemdUnit(s);
}

/** Runs the setup; returns the exit code (0 done, 1 a check failed or a step failed, 2 usage). */
export async function runSetup(args: string[], out: (line: string) => void = console.log, o: SetupOptions = {}): Promise<number> {
  const rest = [...args];
  const take = (flag: string) => {
    const i = rest.indexOf(flag);
    if (i < 0) return undefined;
    const v = rest[i + 1];
    rest.splice(i, 2);
    return v;
  };
  const has = (flag: string) => {
    const i = rest.indexOf(flag);
    if (i >= 0) rest.splice(i, 1);
    return i >= 0;
  };
  const dryRun = has('--dry-run');
  const service = has('--service');
  const homeArg = take('--home');
  const modeArg = take('--mode');
  const portArg = take('--port');
  if (rest.length || (modeArg !== undefined && modeArg !== 'test' && modeArg !== 'service') || (portArg !== undefined && !/^\d{1,5}$/.test(portArg))) {
    out('usage: npm run server:setup [-- --dry-run] [--service] [--mode test|service] [--port <n>] [--home <folder>]');
    return 2;
  }
  const platform = o.platform ?? process.platform;
  const check = o.check ?? realCheck;
  const env = o.env ?? process.env;
  const home = resolve(homeArg ?? o.home ?? homedir());
  const appRoot = o.appRoot ?? APP_ROOT;
  const execPath = o.execPath ?? process.execPath;
  const root = serverHome(home);
  const configFile = join(root, 'config.json');
  const say = (line: string) => out(dryRun ? `[dry run] ${line}` : line);

  // 1. checks
  const problems: string[] = [];
  const major = Number((o.nodeVersion ?? process.versions.node).split('.')[0]);
  if (!(major >= MIN_NODE)) problems.push(`Node ${MIN_NODE} or newer is needed (this is ${o.nodeVersion ?? process.versions.node}): install the current LTS from nodejs.org`);
  const git = check('git', ['--version']);
  if (git.code !== 0) problems.push('Git was not found: install it (git-scm.com) and run setup again');
  const fromDir = join(appRoot, 'dist-server');
  for (const f of ['run.js', 'main.js', 'admin.js', 'datacli.js']) {
    if (!existsSync(join(fromDir, f))) problems.push(`${join(fromDir, f)} is missing: run "npm run server:build" first`);
  }
  out(`Node ${o.nodeVersion ?? process.versions.node}, ${git.code === 0 ? git.out.trim().split('\n')[0] : 'no Git'}`);
  if (problems.length) {
    for (const p of problems) out(`problem: ${p}`);
    if (!dryRun) return 1;
  }

  // 2. config: kept when it exists (setup never overwrites a choice)
  const configExists = existsSync(configFile);
  let config: ServerConfig;
  try {
    // the folders are written relative to the file: the server, the supervisor and the CLIs that read this config
    // use this home's folders whoever runs them (a test home, or another account than the one that ran setup)
    const fileConfig = {
      mode: (modeArg ?? 'test') as ServerConfig['mode'],
      port: portArg ? Number(portArg) : 8787,
      publicUrl: '',
      updateEveryMin: 5,
      dataDir: 'data',
      backupDir: 'backups',
      releasesDir: 'releases',
      repoDir: 'repo',
      runLogDir: 'logs',
    };
    config = configExists
      ? loadConfig({ home, env: {}, argv: ['--config', configFile], appRoot }).config
      : {
          ...loadConfig({ home, env: {}, argv: [], appRoot }).config,
          ...fileConfig,
          ...Object.fromEntries((['dataDir', 'backupDir', 'releasesDir', 'repoDir', 'runLogDir'] as const).map((k) => [k, resolve(root, fileConfig[k])])),
        };
    const errors = validateConfig(config, appRoot);
    if (errors.length) throw new Error(errors.join('; '));
    if (configExists && (modeArg || portArg)) say(`config ${configFile} exists: --mode and --port are ignored (edit the file instead)`);
    if (!configExists) {
      say(`write ${configFile}`);
      if (!dryRun) {
        await fsp.mkdir(root, { recursive: true });
        await fsp.writeFile(configFile, JSON.stringify(fileConfig, null, 2) + '\n', { flag: 'wx' });
      }
    } else say(`keep ${configFile}`);
  } catch (e) {
    out(`problem: the config file: ${(e as Error).message}`);
    return 1;
  }

  // 3. folders
  for (const dir of [config.dataDir, config.releasesDir, config.runLogDir, config.backupDir]) {
    if (existsSync(dir)) continue;
    say(`make ${dir}`);
    if (!dryRun) await fsp.mkdir(dir, { recursive: true });
  }

  // 4. the admin key: made once, never printed (the admin CLI reads the file)
  if (existsSync(adminKeyFile(config.dataDir))) say(`keep the admin key in ${adminKeyFile(config.dataDir)}`);
  else {
    say(`make the admin key in ${adminKeyFile(config.dataDir)} (it is never printed)`);
    if (!dryRun) await loadAdminKey(config.dataDir);
  }

  // 5. the supervisor: a copy of this build's dist-server, replaced as a whole
  const supDir = join(root, 'supervisor', 'dist-server');
  const runJs = join(supDir, 'run.js');
  say(`${existsSync(supDir) ? 'refresh' : 'copy'} the supervisor into ${supDir}`);
  if (!dryRun) {
    const next = `${supDir}.next`;
    await fsp.rm(next, { recursive: true, force: true });
    await fsp.mkdir(next, { recursive: true });
    for (const f of await fsp.readdir(fromDir)) if (f.endsWith('.js')) await fsp.copyFile(join(fromDir, f), join(next, f));
    await fsp.rm(supDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await fsp.rename(next, supDir);
  }

  // 6. the service file for this OS
  const spec: ServiceSpec = {
    node: execPath,
    runJs,
    configFile,
    home: root,
    logDir: config.runLogDir,
    mode: config.mode,
    heapMB: heapCapMB(config),
    user: o.user ?? (platform === 'win32' && env.USERDOMAIN ? `${env.USERDOMAIN}\\${userInfo().username}` : userInfo().username),
    path: env.PATH ?? env.Path ?? '/usr/local/bin:/usr/bin:/bin',
  };
  const sf = serviceFile(platform, spec);
  const sfPath = join(root, 'service', sf.name);
  say(`write the ${platform === 'win32' ? 'Task Scheduler task' : platform === 'darwin' ? 'launchd agent' : 'systemd user unit'} ${sfPath}`);
  if (!dryRun) {
    await fsp.mkdir(join(root, 'service'), { recursive: true });
    await fsp.writeFile(sfPath, sf.content);
  }
  let installed = false;
  if (service && sf.install.length) {
    if (dryRun) for (const [cmd, a] of sf.install) say(`run ${cmd} ${a.join(' ')}`);
    else {
      installed = true;
      for (const [cmd, a] of sf.install) {
        const r = check(cmd, a);
        if (r.code !== 0) {
          out(`problem: "${cmd} ${a.join(' ')}" failed (${r.code ?? 'not found'}): ${r.out.trim().slice(0, 300)}`);
          installed = false;
          break;
        }
      }
    }
  }

  // 7. next steps, plain English (the Producer translates them for the owner)
  const startCmd = `"${execPath}" "${runJs}" --config "${configFile}"`;
  const adminCmd = `"${execPath}" "${join(supDir, 'admin.js')}" invite "<name>" --config "${configFile}"`;
  out('');
  out(dryRun ? 'Dry run: nothing was written.' : 'Setup done.');
  out('Next steps:');
  if (installed) out('1. The service is installed: it starts on its own and restarts after a failure.');
  else {
    out(`1. Start the server by hand (Ctrl+C stops it): ${startCmd}`);
    if (sf.adminHint) out(`   To start it at boot, one admin command: ${sf.adminHint}${sf.install.length ? ', and setup again with --service' : ''}`);
    else if (!service) out('   To start it with the session instead: setup again with --service.');
  }
  out(`   The first start fetches and builds the current version (a few minutes); then: http://localhost:${config.port}/status`);
  out(`2. Public address (optional for a local test): install Tailscale, run "tailscale funnel --bg ${config.port}", and put the https address it shows as "publicUrl" in ${configFile}.`);
  out(`3. Reports to GitHub (optional): a fine-grained token (Issues: read and write, this repository only) as one line in ${join(config.dataDir, 'secrets', 'github.token')}.`);
  out(`4. Invite a player (with the server running): ${adminCmd}`);
  return problems.length ? 1 : 0;
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
const self = fileURLToPath(import.meta.url);
if (entry && (process.platform === 'win32' ? entry.toLowerCase() === self.toLowerCase() : entry === self)) {
  runSetup(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.log(`setup: ${(e as Error)?.message ?? e}`);
      process.exit(1);
    },
  );
}
