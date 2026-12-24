#!/usr/bin/env node
/**
 * One-command release of the current feature branch (docs/WORKFLOW.md "Release"). Run it from the branch's worktree
 * with everything committed. Steps can be run one by one and run again safely:
 *
 *   node scripts/release.mjs prepare <minor|patch|none> <what> [--dry-run] [--no-checks]
 *       rebase on origin/main (auto-resolving news / DEVLOG conflicts only), typecheck + affected tests +
 *       build, bump the version, name the vNEXT entries, commit. --dry-run undoes the bump and commits nothing
 *       (the local rebase stays); --no-checks (dry run only) skips typecheck, tests and build.
 *   node scripts/release.mjs land [--wait <minutes>] [--dry-run]
 *       push, open the PR (generic title), wait for its checks, squash-merge; if main moved, prepare again and retry.
 *   node scripts/release.mjs deploy [--wait <minutes>]
 *       status of the push run for the current main SHA (waits for it).
 *   node scripts/release.mjs all <minor|patch|none> <what> [--wait <minutes>]
 *       prepare, then land.
 *
 * <what> is one generic word (see WHATS): PR titles are read by the owner and must not describe the game.
 * Exit codes: 0 done · 1 usage or state · 2 checks failed locally · 3 push failed · 4 conflict needs a human brain ·
 *             5 pending (repeat land or deploy) · 6 CI failed · 7 not merged after the retries.
 * Env: HM_TEST_WORKERS (default 2 on Windows, 4 elsewhere), HM_COAUTHOR (commit trailer name).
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
const LOCAL_TESTS = Number(process.env.HM_LOCAL_TESTS ?? 120); // (0 on a busy PC: the pull request runs them all)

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
  // An ordinary "chore: docs" commit must never be reset as a prior release.
  if (!git('log', '-1', '--format=%B').split(/\r?\n/).includes('Studio-Release: prepared')) return null;
  const m = REL.exec(git('log', '-1', '--format=%s')) || /^(chore): (\w+)$/.exec(git('log', '-1', '--format=%s'));
  if (!m || tryGit('merge-base', '--is-ancestor', 'HEAD', 'origin/main').ok) return null;
  return { version: m[1] === 'chore' ? null : m[1], what: m[2] };
}

/** Resolve conflict hunks in one of the AUTO files. In a rebase "ours" is main, "theirs" is the branch's commit. */
export function resolveText(file, text) {
  const hunk = /<<<<<<< [^\n]*\n([\s\S]*?)(?:\|\|\|\|\|\|\| [^\n]*\n[\s\S]*?)?=======\r?\n([\s\S]*?)>>>>>>> [^\n]*\n/g;
  return text.replace(hunk, (conflict, main, mine) => {
    if (file.endsWith('news.ts')) return mine.includes('vNEXT') ? mine + main : conflict;
    if (file.endsWith('DEVLOG.md')) return `${main.replace(/\s+$/, '')}\n\n${mine.replace(/^\s+/, '')}`;
    return conflict;
  });
}

function rebase() {
  git('fetch', '-q', 'origin');
  let r = tryGit('rebase', 'origin/main');
  for (let i = 0; i < 60 && !r.ok; i++) {
    const unmerged = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
    const hard = unmerged.filter((f) => f === 'docs/ROADMAP.md' || !AUTO.includes(f));
    if (!unmerged.length || hard.length) {
      tryGit('rebase', '--abort');
      die(4, `CONFLICT (rebase aborted, branch untouched): ${hard.join(', ') || r.out.split('\n').slice(-3).join(' | ')}`);
    }
    for (const f of unmerged) {
      const s = resolveText(f, read(f));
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
  const before = git('rev-parse', 'HEAD');
  if (headRelease()) {
    if (dry) die(1, 'Already prepared. Use land --dry-run to inspect this release.');
    git('fetch', '-q', 'origin');
    if (!headRelease()) die(1, 'Release already on main.');
    if (!clean()) die(1, 'Worktree changed during fetch.');
    // The release commit is about to be undone: a fix amended into it would vanish without a word.
    const extra = git('diff', '--name-only', 'HEAD~1', 'HEAD').split('\n').filter((f) => f && f !== 'package.json' && !AUTO.includes(f));
    if (extra.length) die(1, `The release commit also holds ${extra.join(', ')}: git reset --soft HEAD~1, commit those files on their own (not the version or the named notes), then prepare again.`);
    git('reset', '-q', '--keep', 'HEAD~1');
    console.log('previous release commit undone');
  }
  rebase();
  if (git('rev-list', '--count', 'origin/main..HEAD') === '0') die(1, 'Nothing to release: the branch has no commit ahead of origin/main.');
  const { cur, next } = bump(kind);
  const news = existsSync(AUTO[0]) ? read(AUTO[0]) : '';
  const pending = (news.match(/\{ v: 'vNEXT'/g) || []).length;
  if (pending > 1) die(4, `${pending} vNEXT entries in ${AUTO[0]}: merge them into one (0-2 lines) first.`);
  if (!next && (pending || /vNEXT/.test(read(AUTO[1]) + read(AUTO[2])))) die(1, 'vNEXT entries present: this release needs a version (minor or patch), not "none".');
  console.log(next ? `main ${cur} -> ${next}  (${br})` : `no version bump  (${br})`);
  // Never discard or stage unrelated edits if another agent starts work during the checks.
  const edits = new Map();
  const change = (file, after) => {
    const before = read(file);
    if (before === after) return;
    edits.set(file, { before, after });
    write(file, after);
  };
  const undo = () => {
    for (const [file, { before, after }] of edits) {
      if (read(file) === after) write(file, before);
      else die(1, `Concurrent change to ${file}. Inspect before retrying.`);
    }
  };
  const run = (name, cmd, env = {}) => {
    // On the owner's PC the heavy steps wait for their turn (Git Bash only: another shell's `bash` may be WSL's).
    const queue = process.env.MSYSTEM && !process.env.HM_IN_SLOT && existsSync('scripts/slot.sh') ? 'bash scripts/slot.sh ' : '';
    const r = sh(queue + cmd, env);
    if (!r.ok) {
      undo();
      // (what failed, not every passed test with "error" or a "×" in its title)
      const all = r.out.replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => !/^\s*✓/.test(l));
      const lines = all.filter((l) => /^\s*FAIL |^\s*× |✗|error|Error|Tests /.test(l)).slice(0, 60);
      die(2, `CHECK FAILED: ${name}\n${(lines.length ? lines : r.out.split('\n').slice(-30)).join('\n')}`);
    }
    const sum = r.out.replace(/\x1b\[[0-9;]*m/g, '').split('\n').find((l) => /^\s*Tests\s/.test(l));
    console.log(`ok: ${name}${sum ? ` (${sum.trim()})` : ''}`);
  };
  const workers = { HM_TEST_WORKERS: process.env.HM_TEST_WORKERS || (process.platform === 'win32' ? '2' : '4') };
  // A cloud container is a shared machine, like GitHub's: timing budgets get the same slack there (CI_SLACK in tests).
  if (process.env.CLAUDE_CODE_REMOTE) workers.CI = 'true';
  // Before the bump: a changed package.json makes vitest's --changed run every test file.
  if (checks) {
    run('typecheck', 'npm run typecheck');
    // Above LOCAL_TESTS files it is nearly the whole suite, which the pull request runs on six machines before it may merge.
    const listed = sh('npx vitest list --changed origin/main --filesOnly --passWithNoTests');
    const files = listed.out.split('\n').filter((l) => /\.test\.[jt]s\s*$/.test(l)).length;
    if (listed.ok && files > LOCAL_TESTS) console.log(`left to GitHub: ${files} affected test files (more than ${LOCAL_TESTS})`);
    else run('affected tests', 'npx vitest run --changed origin/main --passWithNoTests', workers);
    run('build', 'npx vite build');
  }
  if (!clean()) die(1, 'Worktree changed during checks. Inspect before retrying.');
  if (next) {
    change('package.json', read('package.json').replace(/"version": "[0-9.]+"/, `"version": "${next}"`));
    for (const p of [AUTO[1], AUTO[2]]) change(p, read(p).replaceAll('vNEXT', `v${next}`));
    if (news) change(AUTO[0], news.replace("{ v: 'vNEXT'", `{ v: '${next}'`));
    if (checks && existsSync('tests/news.test.ts')) run('news rules', 'npx vitest run tests/news.test.ts', workers);
  }
  const title = next ? `v${next}: ${what}` : `chore: ${what}`;
  if (dry) { undo(); console.log(`DRY RUN OK: would commit "${title}"`); return; }
  for (const [p, { after }] of edits) if (read(p) !== after) die(1, `Concurrent change to ${p}.`);
  if (!tryGit('diff', '--cached', '--quiet').ok) die(1, 'Unexpected staged changes.');
  if (edits.size) git('add', '--', ...edits.keys());
  const who = process.env.HM_COAUTHOR || 'Claude Opus 5.6';
  const c = tryGit('commit', '-q', '--allow-empty', '-m', title, '-m', `Studio-Release: prepared\nStudio-Base: ${before}`, '-m', `Co-Authored-By: ${who} <noreply@anthropic.com>`);
  if (!c.ok) die(1, `commit failed: ${c.out}`);
  console.log(`PREPARED ${title}`);
}

// REST only: cloud sessions refuse GraphQL, which `gh pr` needs.
const REPO = 'repos/{owner}/{repo}';
function api(path, ...a) {
  const r = gh('api', `${REPO}/${path}`, ...a);
  if (!r.ok) die(1, `gh api ${path} failed: ${r.err || r.out}`);
  return JSON.parse(r.out);
}
function prNumber(br) {
  for (let page = 1; ; page++) {
    const list = api(`pulls?state=open&base=main&per_page=100&page=${page}`);
    const hit = list.find((p) => p.head.ref === br && p.head.repo?.full_name === p.base.repo.full_name);
    if (hit) return String(hit.number);
    if (list.length < 100) return null;
  }
}

/** The PR and the checks of exactly this revision, in the shape checkState reads. */
function prChecks(pr, sha) {
  const p = api(`pulls/${pr}`);
  const runs = api(`actions/runs?head_sha=${sha}&event=pull_request&per_page=100`).workflow_runs;
  const checks = api(`commits/${sha}/check-runs?per_page=100`);
  if (checks.total_count > checks.check_runs.length) die(1, `Too many checks on ${sha} to read at once.`);
  const statuses = api(`commits/${sha}/status?per_page=100`).statuses;
  const up = (v) => (v ? v.toUpperCase() : '');
  return {
    headRefOid: p.head.sha,
    baseRefName: p.base.ref,
    statusCheckRollup: [
      ...checks.check_runs.map((c) => {
        const id = c.app?.slug === 'github-actions' && /\/actions\/runs\/(\d+)/.exec(c.details_url ?? '')?.[1];
        return { name: c.name, status: up(c.status), conclusion: up(c.conclusion), workflowName: runs.find((w) => String(w.id) === id)?.name };
      }),
      ...statuses.map((c) => ({ name: c.context, state: up(c.state) })),
    ],
  };
}

// Read the SHA and its checks together. An empty rollup or a skipped build is not a green build.
export function checkState(pr, sha) {
  if (pr.baseRefName !== 'main' || pr.headRefOid !== sha) return 'pending';
  const list = pr.statusCheckRollup ?? [];
  const states = list.map((c) => (c.status ? (c.status === 'COMPLETED' ? c.conclusion : 'PENDING') : c.state));
  if (states.some((s) => ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'STALE'].includes(s))) return 'fail';
  if (!list.some((c, i) => c.name === 'build' && states[i] === 'SUCCESS' && c.workflowName === 'Test & deploy')) return 'pending';
  return states.every((s) => s === 'SUCCESS' || s === 'SKIPPED') ? 'pass' : 'pending';
}

function waitForChecks(pr, sha, wait) {
  const until = Date.now() + wait * 60000;
  for (;;) {
    const state = checkState(prChecks(pr, sha), sha);
    if (state === 'pass') return;
    if (state === 'fail') die(6, `CI FAILED on PR #${pr} (${sha}). Inspect with gh api ${REPO}/commits/${sha}/check-runs`);
    if (Date.now() >= until) die(5, `PENDING: waiting for PR #${pr} (${sha}). Run "land" again.`);
    sleep(15);
  }
}

export function land() {
  const br = branch();
  const wait = opt('--wait', 8);
  if (!headRelease()) die(1, 'HEAD is not a release commit: run "prepare" first.');
  if (!clean()) die(1, 'Uncommitted changes.');
  if (DRY) { console.log(`DRY RUN: would push ${br}, open PR, check CI (up to ${wait} min), squash-merge.`); return; }
  const push = (previous) => {
    // A fetch must not silently authorise overwriting a teammate's new revision.
    const lease = previous ? [`--force-with-lease=refs/heads/${br}:${previous}`] : [];
    const p = tryGit('push', '-q', ...lease, '-u', 'origin', `HEAD:refs/heads/${br}`);
    if (!p.ok) die(3, `PUSH FAILED: ${p.out.split('\n').slice(-2).join(' | ')}`);
  };
  git('fetch', '-q', 'origin');
  // Cloud sessions can have pushed a heartbeat before prepare rebased the branch.
  const base = /^Studio-Base: ([a-f0-9]{40})$/m.exec(git('log', '-1', '--format=%B'))?.[1];
  const remote = tryGit('rev-parse', '--verify', `refs/remotes/origin/${br}`);
  const heartbeat = remote.ok && base && tryGit('merge-base', '--is-ancestor', remote.out, base).ok;
  push(heartbeat ? remote.out : undefined);
  let title = git('log', '-1', '--format=%s');
  let pr = prNumber(br);
  if (!pr) {
    const c = gh('api', `${REPO}/pulls`, '-f', `head=${br}`, '-f', 'base=main', '-f', `title=${title}`, '--jq', '.number', '-f', 'body=Iteration.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)');
    if (!c.ok) die(3, `PR CREATE FAILED: ${c.err}`);
    pr = c.out;
  }
  // A draft that ran the suite early: open it (GraphQL, so local only) and give it the release's title.
  const opened = api(`pulls/${pr}`);
  if (opened.draft && !gh('pr', 'ready', pr).ok) die(3, `PR #${pr} is a draft and could not be marked ready.`);
  if (opened.title !== title && !gh('api', '-X', 'PATCH', `${REPO}/pulls/${pr}`, '-f', `title=${title}`).ok) die(3, 'PR title update failed');
  console.log(`PR #${pr}: ${title}`);
  // Verify every pushed revision, including a new release commit after a rebase.
  for (let attempt = 1; attempt <= 5; attempt++) {
    git('fetch', '-q', 'origin');
    if (!tryGit('merge-base', '--is-ancestor', 'origin/main', 'HEAD').ok) {
      const rel = headRelease();
      const previous = git('rev-parse', 'HEAD');
      console.log(`try ${attempt}: main moved, preparing again`);
      prepare(rel.version ? (rel.version.endsWith('.0') ? 'minor' : 'patch') : 'none', rel.what);
      push(previous);
      title = git('log', '-1', '--format=%s');
      if (!gh('api', '-X', 'PATCH', `${REPO}/pulls/${pr}`, '-f', `title=${title}`).ok) die(3, 'PR title update failed');
    }
    const sha = git('rev-parse', 'HEAD');
    waitForChecks(pr, sha, wait);
    git('fetch', '-q', 'origin');
    if (!tryGit('merge-base', '--is-ancestor', 'origin/main', sha).ok) continue;
    const m = gh('api', '-X', 'PUT', `${REPO}/pulls/${pr}/merge`, '-f', 'merge_method=squash', '-f', `commit_title=${title} (#${pr})`, '-f', `sha=${sha}`);
    if (api(`pulls/${pr}`).merged) {
      if (!tryGit('push', '-q', `--force-with-lease=refs/heads/${br}:${sha}`, 'origin', '--delete', br).ok)
        console.log('Branch was already removed, changed or protected. Leave cleanup to the janitor.');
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

export function deploy() {
  const until = Date.now() + opt('--wait', 8) * 60000;
  for (;;) {
    const tip = gh('api', 'repos/{owner}/{repo}/commits/main', '--jq', '.sha');
    if (!tip.ok || !/^[0-9a-f]{40}$/.test(tip.out)) die(1, `Could not read main: ${tip.err}`);
    const r = gh('run', 'list', '--branch', 'main', '--workflow', 'deploy.yml', '--event', 'push', '--commit', tip.out, '--limit', '1', '--json', 'databaseId,status,conclusion,headSha');
    if (!r.ok) die(1, `gh failed: ${r.err}`);
    const run = JSON.parse(r.out)[0];
    if (run?.headSha === tip.out && run.status === 'completed') {
      if (run.conclusion !== 'success') die(6, `DEPLOY ${run.conclusion}: gh run view ${run.databaseId} --log-failed`);
      console.log(`DEPLOY OK: run ${run.databaseId} (${tip.out.slice(0, 7)})`);
      return;
    }
    if (Date.now() >= until) die(5, `PENDING: deploy for ${tip.out}. Run "deploy" again.`);
    sleep(15);
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const pos = args.filter((a, i) => !a.startsWith('--') && !['--wait'].includes(args[i - 1]));
  const [cmd, kind, what] = pos;
  if (flag('--no-wait')) die(1, 'Use --wait 0 to poll without bypassing CI.');
  if (!Number.isFinite(opt('--wait', 8)) || opt('--wait', 8) < 0) die(1, 'Invalid --wait');
  if (flag('--no-checks') && !DRY) die(1, '--no-checks is only allowed with --dry-run');
  if (cmd === 'prepare') prepare(kind, what, { checks: !flag('--no-checks'), dry: DRY });
  else if (cmd === 'land') land();
  else if (cmd === 'deploy') deploy();
  else if (cmd === 'all') { prepare(kind, what, { dry: DRY }); if (!DRY) land(); }
  else die(1, read(new URL(import.meta.url)).split('\n').slice(1, 22).join('\n'));
}
