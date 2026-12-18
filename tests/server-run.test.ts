// S1.7: the supervisor and its pull-based updater, driven with a fake runner (git, npm), a fake GitHub, fake server
// children and fake health checks. Temp folders only: never the network, the real repo or the home folder.
import { afterAll, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, win32 } from 'node:path';
import { backupNow } from '../server/backup';
import { defaultConfig, validateConfig, type ServerConfig } from '../server/config';
import { Supervisor, type ChildLike } from '../server/run';
import { ciStatus, fakeCi, npmCommand, readState, restoreBackup, SHA_RE, type CiState, type Runner } from '../server/updater';

const root = mkdtempSync(join(tmpdir(), 'hm-run-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function until(cond: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await wait(5);
  return cond();
}

type Behave = 'ok' | 'unhealthy' | 'crash';

/** The fake world: what origin/main points at, what CI says, how each release's server behaves. */
interface World {
  origin: string;
  ci: Record<string, CiState>;
  versions: Record<string, string>;
  failBuild: Set<string>;
  behave: Record<string, Behave>;
  /** The data folder's format, and the newest each release reads; `migrate` raises it when a release starts. */
  dataFormat: number;
  reads: Record<string, number>;
  migrate: Record<string, number>;
  calls: string[];
  ciCalls: string[];
  backups: string[];
  restored: string[];
  children: FakeChild[];
}

class FakeChild extends EventEmitter implements ChildLike {
  pid = 4242;
  got: unknown[] = [];
  constructor(readonly sha: string) {
    super();
  }
  exit(code: number | null) {
    setTimeout(() => this.emit('exit', code, null), 1);
  }
  send(m: unknown) {
    this.got.push(m);
    if ((m as { cmd?: string }).cmd === 'shutdown') this.exit(0);
    return true;
  }
  kill() {
    this.exit(null);
    return true;
  }
}

function make(o: { updateEveryMin?: number; config?: ServerConfig } = {}) {
  const home = join(root, `home${++n}`);
  const config: ServerConfig = o.config ?? { ...defaultConfig(home, join(root, 'app')), updateEveryMin: o.updateEveryMin ?? 5, updateOrigin: join(root, 'origin.git') };
  mkdirSync(config.dataDir, { recursive: true });
  writeFileSync(join(config.dataDir, 'server.json'), '{"format":1}\n');
  const w: World = {
    origin: A,
    ci: {},
    versions: { [A]: '1.0.0', [B]: '1.1.0', [C]: '1.2.0' },
    failBuild: new Set(),
    behave: {},
    dataFormat: 1,
    reads: {},
    migrate: {},
    calls: [],
    ciCalls: [],
    backups: [],
    restored: [],
    children: [],
  };
  const run: Runner = async (cmd, argv, ro) => {
    w.calls.push(`${cmd} ${argv.join(' ')}`);
    let args = argv;
    if (cmd === 'git') {
      // like a machine with safe.bareRepository=explicit (the test PC): the bare clone must be named with --git-dir
      if (args[0] === '--git-dir') args = args.slice(2);
      else if (args[0] !== 'init') return { code: 128, out: "fatal: cannot use bare repository (safe.bareRepository is 'explicit')\n" };
      if (args[0] === 'init') {
        mkdirSync(args[3], { recursive: true });
        writeFileSync(join(args[3], 'HEAD'), 'ref: refs/heads/main\n');
      }
      if (args[0] === 'rev-parse') return { code: 0, out: w.origin + '\n' };
      if (args[0] === 'worktree' && args[1] === 'add') {
        const [dir, sha] = args.slice(-2);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: w.versions[sha] }));
      }
      if (args[0] === 'worktree' && args[1] === 'remove') rmSync(args[3], { recursive: true, force: true });
      return { code: 0, out: '' };
    }
    // npm: [node, npm-cli.js, ...]
    const sha = basename(ro.cwd);
    if (args[1] === 'run' && args[2] === 'build') {
      if (w.failBuild.has(sha)) return { code: 1, out: 'build error' };
      mkdirSync(join(ro.cwd, 'dist'), { recursive: true });
      writeFileSync(join(ro.cwd, 'dist', 'index.html'), '<html>');
    }
    if (args[1] === 'run' && args[2] === 'server:build') {
      mkdirSync(join(ro.cwd, 'dist-server'), { recursive: true });
      writeFileSync(join(ro.cwd, 'dist-server', 'main.js'), '');
    }
    return { code: 0, out: '' };
  };
  const lines: string[] = [];
  const sup = new Supervisor({
    config,
    configFile: null,
    log: (l) => lines.push(l),
    run,
    npm: ['node', 'npm-cli.js'],
    ci: async (sha) => {
      w.ciCalls.push(sha);
      return w.ci[sha] ?? 'success';
    },
    spawnServer: (dir) => {
      const sha = basename(dir);
      const child = new FakeChild(sha);
      w.children.push(child);
      setTimeout(() => {
        if (w.dataFormat > (w.reads[sha] ?? 1)) return child.exit(3); // EXIT_DATA_NEWER
        if (w.migrate[sha]) w.dataFormat = w.migrate[sha];
        child.emit('message', { event: 'listening', url: `http://fake-${sha.slice(0, 4)}:1`, version: w.versions[sha] });
        if (w.behave[sha] === 'crash') child.exit(1);
      }, 2);
      return child;
    },
    health: async (url, version) => {
      const sha = Object.keys(w.versions).find((s) => url.includes(s.slice(0, 4)))!;
      return w.behave[sha] !== 'unhealthy' && w.behave[sha] !== 'crash' && version === w.versions[sha];
    },
    backup: async (version) => {
      w.backups.push(version);
      return join(root, `backup-${n}-${w.backups.length}`);
    },
    restore: async (dir) => {
      w.restored.push(dir);
      w.dataFormat = 1;
    },
    backoffMs: [5],
    listenTimeoutMs: 1000,
    healthTimeoutMs: 100,
    healthEveryMs: 5,
    stopTimeoutMs: 1000,
  });
  return { sup, w, config, lines };
}

const npmCalls = (w: World) => w.calls.filter((c) => c.startsWith('node ')).length;

describe('supervisor and updater (S1.7)', () => {
  it('installs the first release, then updates to a newer commit that passed CI', async () => {
    const { sup, w, config, lines } = make();
    expect(await sup.checkForUpdate()).toBe('updated');
    expect(sup.running).toMatchObject({ sha: A, version: '1.0.0', managed: true });
    expect(w.calls).toContain(`git --git-dir ${config.repoDir} fetch --quiet --no-tags ${config.updateOrigin} +refs/heads/main:refs/remotes/origin/main`);
    expect(w.calls.some((c) => c.startsWith('node npm-cli.js ci --include=dev'))).toBe(true);
    expect(w.calls).toContain('node npm-cli.js run server:build');
    expect(JSON.parse(readFileSync(join(config.releasesDir, A, 'release.json'), 'utf8'))).toMatchObject({ sha: A, version: '1.0.0' });
    expect(await sup.checkForUpdate()).toBe('up-to-date');

    w.origin = B;
    expect(await sup.checkForUpdate()).toBe('updated');
    expect(sup.running).toMatchObject({ sha: B, version: '1.1.0' });
    expect(w.children[0].got).toEqual([{ cmd: 'shutdown' }]); // the old server was asked to stop (it saves first)
    expect(w.backups).toEqual(['1.0.0', '1.0.0']); // the pre-update backups, made by the version that wrote the data
    const st = await readState(config.releasesDir);
    expect(st).toMatchObject({ current: B, previous: A, bad: [] });
    expect(st.updateBackup).toMatchObject({ from: A, to: B });
    expect(lines.join('\n')).not.toMatch(/undefined/);
    await sup.stop();
  });

  it('a failed build switches nothing, and three failures mark the commit bad', async () => {
    const { sup, w, config } = make();
    await sup.checkForUpdate();
    w.origin = B;
    w.failBuild.add(B);
    for (let i = 0; i < 3; i++) expect(await sup.checkForUpdate()).toBe('build-failed');
    expect(sup.running).toMatchObject({ sha: A, managed: true });
    expect(w.children).toHaveLength(1); // never stopped, never restarted
    expect(w.backups).toHaveLength(1); // only the first install's
    expect(existsSync(join(config.releasesDir, B))).toBe(false); // a failed build leaves nothing
    expect((await readState(config.releasesDir)).bad).toEqual([B]);
    expect(await sup.checkForUpdate()).toBe('bad');
    await sup.stop();
  });

  it('a failed health check rolls back, and that commit is never tried again', async () => {
    const { sup, w, config } = make();
    await sup.checkForUpdate();
    w.origin = B;
    w.behave[B] = 'unhealthy';
    expect(await sup.checkForUpdate()).toBe('rolled-back');
    expect(sup.running).toMatchObject({ sha: A, version: '1.0.0', managed: true });
    const st = await readState(config.releasesDir);
    expect(st).toMatchObject({ current: A, bad: [B] });
    expect(existsSync(join(config.releasesDir, B))).toBe(false);

    const before = { calls: w.calls.length, ci: w.ciCalls.length, children: w.children.length };
    expect(await sup.checkForUpdate()).toBe('bad');
    expect(w.ciCalls.length).toBe(before.ci); // no CI call, no build, no restart
    expect(npmCalls(w)).toBe(npmCalls({ ...w, calls: w.calls.slice(0, before.calls) }));
    expect(w.children.length).toBe(before.children);

    w.origin = C; // a newer commit is tried
    expect(await sup.checkForUpdate()).toBe('updated');
    expect(sup.running?.sha).toBe(C);
    await sup.stop();
  });

  it('CI pending, failed or unknown: nothing is built or touched', async () => {
    const { sup, w } = make();
    await sup.checkForUpdate();
    w.origin = B;
    const npmBefore = npmCalls(w);
    for (const [state, outcome] of [
      ['pending', 'ci-pending'],
      ['failed', 'ci-failed'],
      ['unknown', 'ci-unknown'],
    ] as const) {
      w.ci[B] = state;
      expect(await sup.checkForUpdate()).toBe(outcome);
    }
    expect(npmCalls(w)).toBe(npmBefore);
    expect(w.children).toHaveLength(1);
    expect(sup.running?.sha).toBe(A);
    w.ci[B] = 'success';
    expect(await sup.checkForUpdate()).toBe('updated');
    await sup.stop();
  });

  it('a commit id that is not one stops the update before anything runs with it', async () => {
    const { sup, w } = make();
    w.origin = 'main; rm -rf /';
    expect(await sup.checkForUpdate()).toBe('fetch-failed');
    expect(w.ciCalls).toEqual([]);
    expect(npmCalls(w)).toBe(0);
    expect(SHA_RE.test(A)).toBe(true);
    expect(SHA_RE.test('A'.repeat(40))).toBe(false);
  });

  it('data newer than the rolled-back build reads: the pre-update backup is restored', async () => {
    const { sup, w, lines } = make();
    await sup.checkForUpdate();
    w.origin = B;
    w.migrate[B] = 2; // B raises the data format at start...
    w.reads[B] = 2;
    w.behave[B] = 'unhealthy'; // ...then fails its health check
    expect(await sup.checkForUpdate()).toBe('rolled-back');
    expect(w.restored).toEqual([join(root, `backup-${n}-2`)]); // the backup taken before switching A -> B
    expect(w.dataFormat).toBe(1);
    expect(sup.running).toMatchObject({ sha: A, managed: true });
    expect(lines.some((l) => l.includes('restoring the pre-update backup'))).toBe(true);
    await sup.stop();
  });

  it('a crash loop is capped: restarts with backoff, then stays down', async () => {
    const { sup, w, lines } = make();
    await sup.checkForUpdate();
    w.behave[A] = 'crash';
    w.children[0].exit(1); // the running server crashes
    expect(await until(() => sup.down)).toBe(true);
    expect(w.children).toHaveLength(5); // the first run and 4 restarts: 5 crashes
    await wait(50);
    expect(w.children).toHaveLength(5);
    expect(lines.some((l) => l.startsWith('error supervisor: the server crashed 5 times'))).toBe(true);
    await sup.stop();
  });

  it('a clean stop asks the server to stop and never restarts it; a new supervisor starts the current release', async () => {
    const { sup, w, config } = make();
    await sup.checkForUpdate();
    await sup.stop('test');
    expect(w.children[0].got).toEqual([{ cmd: 'shutdown' }]);
    expect(sup.running).toBeNull();
    await wait(30);
    expect(w.children).toHaveLength(1);
    expect(await sup.checkForUpdate()).toBe('stopping');

    const again = make({ config });
    await again.sup.start();
    expect(await until(() => again.w.children.length === 1)).toBe(true);
    expect(again.sup.running).toMatchObject({ sha: A, managed: true });
    await again.sup.stop();
    expect(again.w.children[0].got).toEqual([{ cmd: 'shutdown' }]);
  });

  it('the updater off: no fetch at all', async () => {
    const { sup, w } = make({ updateEveryMin: 0 });
    expect(await sup.checkForUpdate()).toBe('off');
    expect(w.calls).toEqual([]);
  });
});

describe('the CI check (S1.7)', () => {
  const run = (o: Record<string, unknown>) => ({
    head_sha: A,
    head_branch: 'main',
    event: 'push',
    status: 'completed',
    conclusion: 'success',
    path: '.github/workflows/deploy.yml',
    repository: { full_name: 'KingMoule/jeu_myst-re' },
    head_repository: { full_name: 'KingMoule/jeu_myst-re' },
    ...o,
  });
  const gh = (runs: unknown[], status = 200) => {
    const urls: string[] = [];
    const auth: (string | undefined)[] = [];
    const f = (async (url: string, init: { headers: Record<string, string> }) => {
      urls.push(url);
      auth.push(init.headers.Authorization);
      if (init.headers.Authorization && status === 401) return new Response('{}', { status: 401 });
      return new Response(JSON.stringify({ workflow_runs: runs }), { status: status === 401 ? 200 : status });
    }) as unknown as typeof fetch;
    return { f, urls, auth };
  };
  const ask = (runs: unknown[], o: { status?: number; token?: string; sha?: string } = {}) => {
    const g = gh(runs, o.status);
    return ciStatus({ repo: 'KingMoule/jeu_myst-re', sha: o.sha ?? A, fetch: g.f, token: o.token }).then((s) => ({ s, ...g }));
  };

  it('success only for a push to main of this repo, on the deploy workflow, for this exact commit', async () => {
    const ok = await ask([run({})]);
    expect(ok.s).toBe('success');
    expect(ok.urls[0]).toBe(`https://api.github.com/repos/KingMoule/jeu_myst-re/actions/workflows/deploy.yml/runs?head_sha=${A}&branch=main&event=push&per_page=20`);
    expect((await ask([run({ head_repository: { full_name: 'someone/fork' } })])).s).toBe('pending');
    expect((await ask([run({ event: 'pull_request' })])).s).toBe('pending');
    expect((await ask([run({ head_branch: 'feat/x' })])).s).toBe('pending');
    expect((await ask([run({ head_sha: B })])).s).toBe('pending');
    expect((await ask([run({ path: '.github/workflows/other.yml' })])).s).toBe('pending');
    expect((await ask([run({ status: 'in_progress', conclusion: null })])).s).toBe('pending');
    expect((await ask([])).s).toBe('pending');
    expect((await ask([run({ conclusion: 'failure' })])).s).toBe('failed');
    expect((await ask([run({ conclusion: 'cancelled' }), run({})])).s).toBe('success'); // a re-run passed
    expect((await ask([], { status: 500 })).s).toBe('unknown');
  });

  it('a token GitHub refuses is dropped; a bad commit id never reaches GitHub', async () => {
    const r = await ask([run({})], { status: 401, token: 'github_pat_xxxxxxxxxxxxxxxxxxxx' });
    expect(r.s).toBe('success');
    expect(r.auth).toEqual(['Bearer github_pat_xxxxxxxxxxxxxxxxxxxx', undefined]);
    const bad = await ask([run({})], { sha: `${A}&branch=x` });
    expect(bad.s).toBe('unknown');
    expect(bad.urls).toEqual([]);
  });

  it('the fake CI switch: test mode and a local origin only', () => {
    const local = { mode: 'test' as const, updateOrigin: join(root, 'origin.git') };
    expect(fakeCi(local, {})).toEqual({ on: false });
    expect(fakeCi(local, { HM_UPDATE_FAKE_CI: 'pass' })).toEqual({ on: true });
    expect(fakeCi({ ...local, mode: 'service' }, { HM_UPDATE_FAKE_CI: 'pass' }).error).toMatch(/service mode/);
    expect(fakeCi({ ...local, updateOrigin: '' }, { HM_UPDATE_FAKE_CI: 'pass' }).error).toMatch(/local folder/);
    expect(fakeCi({ ...local, updateOrigin: 'https://github.com/x/y.git' }, { HM_UPDATE_FAKE_CI: 'pass' }).error).toMatch(/local folder/);
    expect(fakeCi(local, { HM_UPDATE_FAKE_CI: '1' }).error).toBeTruthy();
  });

  it('config: the origin is an https address or an absolute folder, never an option or another transport', () => {
    const c = (o: Partial<ServerConfig>) => validateConfig({ ...defaultConfig(join(root, 'h'), join(root, 'app')), ...o }, join(root, 'app'));
    expect(c({ updateOrigin: 'https://github.com/KingMoule/jeu_myst-re.git' })).toEqual([]);
    expect(c({ updateOrigin: join(root, 'origin.git') })).toEqual([]);
    expect(c({ updateOrigin: 'ext::sh -c touch% /tmp/x' }).join()).toMatch(/updateOrigin/);
    expect(c({ updateOrigin: '--upload-pack=touch /tmp/x' }).join()).toMatch(/updateOrigin/);
    expect(c({ updateOrigin: 'http://github.com/x/y' }).join()).toMatch(/updateOrigin/);
    expect(c({ releasesKeep: 1 }).join()).toMatch(/releasesKeep/);
    expect(c({ releasesDir: join(root, 'h', 'hollowmarch-server', 'data', 'r') }).join()).toMatch(/releasesDir must not overlap/);
    expect(c({ repoDir: join(root, 'app', 'repo') }).join()).toMatch(/repoDir must be outside the app folder/);
  });

  it('npm runs through node and npm-cli.js, never npm.cmd', () => {
    const win = 'C:\\Program Files\\nodejs\\node.exe';
    const has = (p: string) => p.replace(/\\/g, '/').endsWith('node_modules/npm/bin/npm-cli.js') && !p.includes('lib');
    expect(npmCommand(win, has, 'win32')).toEqual([win, win32.join('C:\\Program Files\\nodejs', 'node_modules', 'npm', 'bin', 'npm-cli.js')]);
    const lin = '/usr/local/bin/node';
    expect(npmCommand(lin, (p) => p === '/usr/local/lib/node_modules/npm/bin/npm-cli.js', 'linux')).toEqual([lin, '/usr/local/lib/node_modules/npm/bin/npm-cli.js']);
    expect(npmCommand(win, () => false, 'win32')).toBeNull();
    expect(npmCommand('/usr/local/bin/node', () => false, 'linux')).toEqual(['npm']);
  });
});

describe('the pre-update backup and its restore (S1.7)', () => {
  it('restores the data, keeps the secrets, and keeps the newer folder aside', async () => {
    const home = join(root, `restore${++n}`);
    const dataDir = join(home, 'data');
    const backupDir = join(home, 'backups');
    mkdirSync(join(dataDir, 'secrets'), { recursive: true });
    mkdirSync(join(dataDir, 'players'), { recursive: true });
    writeFileSync(join(dataDir, 'server.json'), '{"format":1}\n');
    writeFileSync(join(dataDir, 'players', 'index.json.gz'), 'old');
    writeFileSync(join(dataDir, 'secrets', 'admin.key'), 'hma_secret\n');
    const b = await backupNow({ dataDir, backupDir, backupMirrorDir: '', backupKeep: 14, version: '1.0.0' }, 'update');
    writeFileSync(join(dataDir, 'server.json'), '{"format":2}\n'); // a newer build migrated it
    writeFileSync(join(dataDir, 'players', 'index.json.gz'), 'new');
    const lines: string[] = [];
    await restoreBackup(dataDir, b.dir, (l) => lines.push(l));
    expect(readFileSync(join(dataDir, 'server.json'), 'utf8')).toBe('{"format":1}\n');
    expect(readFileSync(join(dataDir, 'players', 'index.json.gz'), 'utf8')).toBe('old');
    expect(readFileSync(join(dataDir, 'secrets', 'admin.key'), 'utf8')).toBe('hma_secret\n');
    expect(lines.join()).not.toContain('hma_secret');
    const aside = lines[0].match(/moved to (.+)$/)![1];
    expect(readFileSync(join(aside, 'players', 'index.json.gz'), 'utf8')).toBe('new');
  });
});
