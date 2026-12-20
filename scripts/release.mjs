#!/usr/bin/env node
/**
 * One-command release of the current feature branch (docs/WORKFLOW.md "Release"). Run it from the branch's worktree
 * with everything committed. Steps can be run one by one and run again safely:
 *
 *   node scripts/release.mjs prepare <minor|patch|none> <what> [--dry-run] [--no-checks]
 *       rebase on origin/main (auto-resolving news / ROADMAP / DEVLOG conflicts only), typecheck + affected tests +
 *       build, bump the version, name the vNEXT entries, commit. --dry-run undoes the bump and commits nothing
 *       (the local rebase stays); --no-checks (dry run only) skips typecheck, tests and build.
 *   node scripts/release.mjs land [--no-wait] [--wait <minutes>] [--dry-run]
 *       push, open the PR (generic title), wait for its checks, squash-merge; if main moved, prepare again and retry.
 *   node scripts/release.mjs deploy [--wait <minutes>]
 *       status of the latest "Test & deploy" run on main (waits for it).
 *   node scripts/release.mjs all <minor|patch|none> <what> [--no-wait] [--wait <minutes>]
 *       prepare, then land.
 *
 * <what> is one generic word (see WHATS): PR titles are read by the owner and must not describe the game.
 * Exit codes: 0 done · 1 usage or state · 2 checks failed locally · 3 push failed · 4 conflict needs a human brain ·
 *             5 still pending (run the same command again) · 6 CI failed · 7 not merged after the retries.
 * Env: HM_TEST_WORKERS (default 4 here), HM_COAUTHOR (commit trailer name, default "Claude Opus 5.5").
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const WHATS = ['content', 'feature', 'polish', 'fix', 'performance', 'server', 'sound', 'balance', 'qa', 'tools', 'docs'];
const AUTO = ['src/data/news.ts', 'docs/ROADMAP.md', 'docs/DEVLOG.md'];
const REL = /^v(\d+\.\d+\.\d+): (\w+)$/;
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? Number(args[args.indexOf(n) + 1]) : d);
const DRY = flag('--dry-run');

function die(code, msg) { console.error(msg); process.exit(code); }
function git(...a) { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
function tryGit(...a) { const r = spawnSync('git', a, { encoding: 'utf8' }); return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() }; }
function gh(...a) { const r = spawnSync('gh', a, { encoding: 'utf8' }); return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }; }
/** npm / npx need a shell on Windows; arguments here are fixed words, never user text. */
function sh(cmd, env = {}) {
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 28 });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const read = (p) => readFileSync(p, 'utf8');
const write = (p, s) => writeFileSync(p, s);
const sleep = (s) => spawnSync(process.execPath, ['-e', `setTimeout(()=>{}, ${s * 1000})`]);

function branch() {
  const b = git('branch', '--show-current');
  if (!b) die(1, 'Detached HEAD: check out the feature branch first.');
  if (b === 'main') die(1, 'On main: releases go from a feature branch.');
  return b;
}
function clean() { return git('status', '--porcelain') === ''; }
function headRelease() {
  const m = REL.exec(git('log', '-1', '--format=%s')) || /^(chore): (\w+)$/.exec(git('log', '-1', '--format=%s'));
  if (!m || tryGit('merge-base', '--is-ancestor', 'HEAD', 'origin/main').ok) return null;
  return { version: m[1] === 'chore' ? null : m[1], what: m[2] };
}

/** Resolve conflict hunks in one of the AUTO files. In a rebase "ours" is main, "theirs" is the branch's commit. */
export function resolveText(file, text, warn = () => {}) {
  const hunk = /<<<<<<< [^\n]*\n([\s\S]*?)(?:\|\|\|\|\|\|\| [^\n]*\n[\s\S]*?)?=======\r?\n([\s\S]*?)>>>>>>> [^\n]*\n/g;
  return text.replace(hunk, (_, main, mine) => {
    if (file.endsWith('news.ts')) return mine.includes('vNEXT') ? mine + main : main;
    if (file.endsWith('DEVLOG.md')) return `${main.replace(/\s+$/, '')}\n\n${mine.replace(/^\s+/, '')}`;
    const kept = new Set(mine.split('\n'));
    const lost = main.split('\n').filter((l) => l.trim() && !kept.has(l));
    if (lost.length) warn(`ROADMAP: kept the branch side of a hunk; ${lost.length} line(s) of main dropped, check them:\n${lost.map((l) => `    ${l}`).join('\n')}`);
    return mine;
  });
}

function rebase() {
  git('fetch', '-q', 'origin');
  let r = tryGit('rebase', 'origin/main');
  for (let i = 0; i < 60 && !r.ok; i++) {
    const unmerged = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
    const hard = unmerged.filter((f) => !AUTO.includes(f));
    if (!unmerged.length || hard.length) {
      tryGit('rebase', '--abort');
      die(4, `CONFLICT (rebase aborted, branch untouched): ${hard.join(', ') || r.out.split('\n').slice(-3).join(' | ')}`);
    }
    for (const f of unmerged) {
      const s = resolveText(f, read(f), (w) => console.log(`WARNING ${w}`));
      if (s.includes('<<<<<<<')) { tryGit('rebase', '--abort'); die(4, `CONFLICT: could not resolve ${f} (rebase aborted)`); }
      write(f, s);
      git('add', f);
    }
    r = tryGit('-c', 'core.editor=true', 'rebase', '--continue');
  }
  if (!r.ok) { tryGit('rebase', '--abort'); die(4, `REBASE STUCK (aborted): ${r.out.split('\n').slice(-3).join(' | ')}`); }
}

function bump(kind) {
  const cur = JSON.parse(git('show', 'origin/main:package.json')).version;
  if (kind === 'none') return { cur, next: null };
  const [a, b, c] = cur.split('.').map(Number);
  return { cur, next: kind === 'minor' ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}` };
}

function prepare(kind, what, { checks = true, dry = false } = {}) {
  if (!['minor', 'patch', 'none'].includes(kind)) die(1, 'kind must be minor, patch or none');
  if (!WHATS.includes(what)) die(1, `what must be one of: ${WHATS.join(', ')} (generic on purpose: the owner reads PR titles)`);
  const br = branch();
  if (!clean()) die(1, 'Uncommitted changes: commit them first.');
  if (headRelease()) { git('fetch', '-q', 'origin'); git('reset', '-q', '--hard', 'HEAD~1'); console.log('previous release commit undone'); }
  rebase();
  if (git('rev-list', '--count', 'origin/main..HEAD') === '0') die(1, 'Nothing to release: the branch has no commit ahead of origin/main.');
  const { cur, next } = bump(kind);
  const news = existsSync(AUTO[0]) ? read(AUTO[0]) : '';
  const pending = (news.match(/\{ v: 'vNEXT'/g) || []).length;
  if (pending > 1) die(4, `${pending} vNEXT entries in ${AUTO[0]}: merge them into one (0-2 lines) first.`);
  if (!next && (pending || /vNEXT/.test(read(AUTO[1]) + read(AUTO[2])))) die(1, 'vNEXT entries present: this release needs a version (minor or patch), not "none".');
  console.log(next ? `main ${cur} -> ${next}  (${br})` : `no version bump  (${br})`);
  const undo = () => tryGit('checkout', '-q', '--', '.');
  const run = (name, cmd, env = {}) => {
    const r = sh(cmd, env);
    if (!r.ok) {
      undo();
      const lines = r.out.split('\n').filter((l) => /FAIL|×|✗|error|Error|Tests |AssertionError/.test(l)).slice(0, 30);
      die(2, `CHECK FAILED: ${name}\n${(lines.length ? lines : r.out.split('\n').slice(-30)).join('\n')}`);
    }
    const sum = r.out.replace(/\x1b\[[0-9;]*m/g, '').split('\n').find((l) => /^\s*Tests\s/.test(l));
    console.log(`ok: ${name}${sum ? ` (${sum.trim()})` : ''}`);
  };
  const workers = { HM_TEST_WORKERS: process.env.HM_TEST_WORKERS || '4' };
  // Before the bump: a changed package.json makes vitest's --changed run every test file.
  if (checks) {
    run('typecheck', 'npm run typecheck');
    run('affected tests', 'npx vitest run --changed origin/main --passWithNoTests', workers);
    run('build', 'npx vite build');
  }
  if (next) {
    write('package.json', read('package.json').replace(/"version": "[0-9.]+"/, `"version": "${next}"`));
    for (const p of [AUTO[1], AUTO[2]]) write(p, read(p).replaceAll('vNEXT', `v${next}`));
    if (news) write(AUTO[0], news.replace("{ v: 'vNEXT'", `{ v: '${next}'`));
    if (checks && existsSync('tests/news.test.ts')) run('news rules', 'npx vitest run tests/news.test.ts', workers);
  }
  const title = next ? `v${next}: ${what}` : `chore: ${what}`;
  if (dry) { undo(); console.log(`DRY RUN OK: would commit "${title}"`); return; }
  git('add', '-A');
  const who = process.env.HM_COAUTHOR || 'Claude Opus 5.5';
  const c = tryGit('commit', '-q', '--allow-empty', '-m', title, '-m', `Co-Authored-By: ${who} <noreply@anthropic.com>`);
  if (!c.ok) die(1, `commit failed: ${c.out}`);
  console.log(`PREPARED ${title}`);
}

function prNumber(br) { const r = gh('pr', 'list', '--head', br, '--state', 'open', '--json', 'number', '--jq', '.[0].number'); return r.ok && r.out ? r.out : null; }

/** 'pass' | 'fail' | 'pending' for the PR's checks (no checks reported yet counts as pending). */
function checks(pr) {
  const r = gh('pr', 'checks', pr, '--json', 'bucket,name,link');
  if (!r.out) return { state: 'pending', bad: [] };
  let list = [];
  try { list = JSON.parse(r.out); } catch { return { state: 'pending', bad: [] }; }
  const bad = list.filter((c) => c.bucket === 'fail' || c.bucket === 'cancel');
  if (bad.length) return { state: 'fail', bad };
  return { state: list.length && list.every((c) => c.bucket === 'pass' || c.bucket === 'skipping') ? 'pass' : 'pending', bad: [] };
}

function land() {
  const br = branch();
  const wait = opt('--wait', 8);
  if (!headRelease()) die(1, 'HEAD is not a release commit: run "prepare" first.');
  if (!clean()) die(1, 'Uncommitted changes.');
  if (DRY) { console.log(`DRY RUN: would push ${br}, open PR "${git('log', '-1', '--format=%s')}", ${flag('--no-wait') ? 'merge at once' : `wait up to ${wait} min for checks`}, squash-merge.`); return; }
  const push = () => {
    const p = tryGit('push', '-q', '--force-with-lease', '-u', 'origin', `HEAD:refs/heads/${br}`);
    if (!p.ok) die(3, `PUSH FAILED: ${p.out.split('\n').slice(-2).join(' | ')}`);
  };
  git('fetch', '-q', 'origin');
  push();
  let title = git('log', '-1', '--format=%s');
  let pr = prNumber(br);
  if (!pr) {
    const c = gh('pr', 'create', '--head', br, '--base', 'main', '--title', title, '--body', 'Iteration.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)');
    if (!c.ok) die(3, `PR CREATE FAILED: ${c.err}`);
    pr = c.out.split('/').pop();
  }
  console.log(`PR #${pr}: ${title}`);
  if (!flag('--no-wait')) {
    const until = Date.now() + wait * 60000;
    let st = checks(pr);
    while (st.state === 'pending' && Date.now() < until) { sleep(30); st = checks(pr); }
    if (st.state === 'fail') die(6, `CI FAILED on PR #${pr}: ${st.bad.map((c) => `${c.name} ${c.link}`).join(' ; ')}\nRead it with: gh run view <run id> --log-failed`);
    if (st.state === 'pending') die(5, `PENDING: checks of PR #${pr} still running. Run "land" again.`);
  }
  // Green (or not waited for). The version must be the next one after main's tip: if main moved, prepare again
  // (rebase, new number, local checks) and merge at once; main's own run covers the combination.
  for (let attempt = 1; attempt <= 5; attempt++) {
    git('fetch', '-q', 'origin');
    if (!tryGit('merge-base', '--is-ancestor', 'origin/main', 'HEAD').ok) {
      const rel = headRelease();
      console.log(`try ${attempt}: main moved, preparing again`);
      prepare(rel.version ? (rel.version.endsWith('.0') ? 'minor' : 'patch') : 'none', rel.what);
      push();
      title = git('log', '-1', '--format=%s');
      gh('pr', 'edit', pr, '--title', title);
    }
    const m = gh('pr', 'merge', pr, '--squash');
    if (gh('pr', 'view', pr, '--json', 'state', '--jq', '.state').out === 'MERGED') {
      if (!tryGit('push', '-q', 'origin', '--delete', br).ok) gh('api', '-X', 'DELETE', `repos/{owner}/{repo}/git/refs/heads/${br}`);
      git('fetch', '-q', 'origin', '--prune');
      tryGit('checkout', '-q', '--detach', 'origin/main');
      console.log(`RELEASED ${title} (PR #${pr}). Now: node scripts/release.mjs deploy`);
      return;
    }
    console.log(`try ${attempt}: not merged (${(m.err || 'unknown').split('\n')[0]})`);
    sleep(5);
  }
  die(7, 'NOT MERGED after 5 tries: hand back.');
}

function deploy() {
  const until = Date.now() + opt('--wait', 8) * 60000;
  for (;;) {
    const r = gh('run', 'list', '--branch', 'main', '--workflow', 'deploy.yml', '--event', 'push', '--limit', '1', '--json', 'databaseId,status,conclusion,headSha,displayTitle');
    if (!r.ok) die(1, `gh failed: ${r.err}`);
    const run = JSON.parse(r.out)[0];
    if (!run) die(1, 'no run found on main');
    if (run.status === 'completed') {
      if (run.conclusion === 'success') { console.log(`DEPLOY OK: run ${run.databaseId} (${run.headSha.slice(0, 7)} ${run.displayTitle})`); return; }
      // a newer push cancels the older run (concurrency group): only the newest one counts, and it is this one
      die(6, `DEPLOY ${run.conclusion.toUpperCase()}: run ${run.databaseId} (${run.displayTitle}). gh run view ${run.databaseId} --log-failed`);
    }
    if (Date.now() > until) die(5, `PENDING: run ${run.databaseId} is ${run.status}. Run "deploy" again.`);
    sleep(30);
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const pos = args.filter((a, i) => !a.startsWith('--') && !['--wait'].includes(args[i - 1]));
  const [cmd, kind, what] = pos;
  if (flag('--no-checks') && !DRY) die(1, '--no-checks is only allowed with --dry-run');
  if (cmd === 'prepare') prepare(kind, what, { checks: !flag('--no-checks'), dry: DRY });
  else if (cmd === 'land') land();
  else if (cmd === 'deploy') deploy();
  else if (cmd === 'all') { prepare(kind, what, { dry: DRY }); if (!DRY) land(); }
  else die(1, read(new URL(import.meta.url)).split('\n').slice(1, 22).join('\n'));
}
