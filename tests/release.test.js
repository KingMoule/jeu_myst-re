import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { checkState, deploy, land, resolveText } from '../scripts/release.mjs';

// No subprocess, Git operation or GitHub request leaves this test.
vi.mock('node:child_process', () => ({ execFileSync: vi.fn(), spawnSync: vi.fn() }));
vi.mock('node:fs', () => ({ existsSync: () => false, readFileSync: () => '', writeFileSync: () => { throw Error('unexpected file write'); } }));
const build = { name: 'build', status: 'COMPLETED', conclusion: 'SUCCESS', workflowName: 'Test & deploy' };
const pr = (sha, ...checks) => ({ baseRefName: 'main', headRefOid: sha, statusCheckRollup: checks });
const result = (stdout = '', status = 0) => ({ stdout, status });
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process, 'exit').mockImplementation((code) => { throw Error('exit ' + code); });
});
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); });

it('requires the expected successful build on the exact main-bound revision', () => {
  expect(checkState(pr('a', build, { ...build, name: 'deploy', conclusion: 'SKIPPED' }), 'a')).toBe('pass');
  expect(checkState(pr('old', build), 'a')).toBe('pending');
  expect(checkState({ ...pr('a', build), baseRefName: 'other' }, 'a')).toBe('pending');
  for (const check of [{ conclusion: 'SKIPPED' }, { status: 'IN_PROGRESS' }, { workflowName: 'other' }])
    expect(checkState(pr('a', { ...build, ...check }), 'a')).toBe('pending');
  expect(checkState(pr('a'), 'a')).toBe('pending');
  expect(checkState(pr('a', build, { state: 'FAILURE' }), 'a')).toBe('fail');
  expect(checkState(pr('a', { ...build, conclusion: 'CANCELLED' }), 'a')).toBe('fail');
});

it('keeps both sides of an ambiguous conflict for the owner of the plan', () => {
  const conflict = '<<<<<<< HEAD\nA\n=======\nB\n>>>>>>> ticket\n';
  for (const f of ['docs/ROADMAP.md', 'src/data/news.ts']) expect(resolveText(f, conflict)).toBe(conflict);
  expect(resolveText('docs/DEVLOG.md', conflict)).toBe('A\n\nB\n');
});

it('refuses an unmarked chore commit even if the title resembles a release', () => {
  execFileSync.mockImplementation((_, args) => args[0] === 'branch' ? 'feat/example' : 'chore: docs');
  expect(land).toThrow('exit 1');
  expect(spawnSync).not.toHaveBeenCalled();
});

it.each(['SUCCESS', 'FAILURE'])('checks a rebased commit before attempting a merge (%s)', (conclusion) => {
  let sha = 'a';
  let moved = false;
  let merged = false;
  const events = [];
  execFileSync.mockImplementation((_, args) => {
    switch (args[0]) {
      case 'branch': return 'feat/example';
      case 'log': return args.includes('--format=%B') ? 'Studio-Release: prepared' : 'chore: tools';
      case 'rev-parse': return sha;
      case 'rev-list': return '1';
      case 'show': return '{"version":"1.0.0"}';
      default: return '';
    }
  });
  spawnSync.mockImplementation((cmd, args) => {
    if (cmd === 'git') {
      if (args[0] === 'merge-base') return result('', args[2] === 'HEAD' || moved ? 1 : 0);
      if (args[0] === 'commit') { sha = 'b'; moved = false; }
    } else if (cmd === 'gh') {
      const path = args.find((a) => a.startsWith('repos/')).replace('repos/{owner}/{repo}/', '');
      const json = (v) => result(JSON.stringify(v));
      const repo = { full_name: 'o/r' };
      if (path.startsWith('pulls?')) return json([
        { number: 11, head: { ref: 'feat/example', repo: { full_name: 'fork/r' } }, base: { repo } },
        { number: 12, head: { ref: 'feat/example', repo }, base: { repo } },
      ]);
      if (path === 'pulls/12/merge') { events.push('merge ' + args.slice(-1)[0]); merged = true; }
      else if (path === 'pulls/12' && !args.includes('PATCH')) return json({ merged, head: { sha }, base: { ref: 'main' } });
      else if (path.startsWith('actions/runs?')) return json({ workflow_runs: [{ id: 7, name: 'Test & deploy' }] });
      else if (path.endsWith('/status?per_page=100')) return json({ statuses: [] });
      else if (path.startsWith('commits/')) {
        expect(path).toBe(`commits/${sha}/check-runs?per_page=100`);
        events.push('check ' + sha);
        const end = sha === 'a' ? 'success' : conclusion.toLowerCase();
        if (sha === 'a') moved = true;
        return json({ total_count: 1, check_runs: [{ name: 'build', status: 'completed', conclusion: end,
          app: { slug: 'github-actions' }, details_url: 'https://github.com/o/r/actions/runs/7/job/9' }] });
      }
    }
    return result();
  });
  if (conclusion === 'FAILURE') expect(land).toThrow('exit 6');
  else land();
  expect(events).toEqual(['check a', 'check b', ...(conclusion === 'SUCCESS' ? ['merge sha=b'] : [])]);
  const pushes = spawnSync.mock.calls.filter(([cmd, args]) => cmd === 'git' && args[0] === 'push');
  expect(pushes[0][1]).not.toContain('--force-with-lease');
  expect(pushes[1][1]).toContain('--force-with-lease=refs/heads/feat/example:a');
  if (conclusion === 'SUCCESS') expect(pushes[2][1]).toContain('--force-with-lease=refs/heads/feat/example:b');
});

it('never treats a previous green run as the new deployment', () => {
  const tip = 'a'.repeat(40);
  let calls = 0;
  spawnSync.mockImplementation((cmd, args) => {
    if (cmd !== 'gh') return result();
    if (args[0] === 'api') return result(tip);
    expect(args[args.indexOf('--commit') + 1]).toBe(tip);
    if (++calls > 3) throw Error('excess polling');
    if (calls === 1) return result('[]');
    return result(JSON.stringify([{ status: 'completed', conclusion: 'success', headSha: calls === 2 ? 'old' : tip }]));
  });
  deploy();
  expect(calls).toBe(3);
});
