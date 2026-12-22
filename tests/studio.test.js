import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brief, current, inspect, loadRegister, changesSinceMain } from '../scripts/studio.mjs';

const present = () => true;
const rule = {
  id: 'a', topic: 'focus', owner: 'qa-tester', rule: 'Keep position.', why: 'Limit jumps.',
  files: ['src/a.ts'], checks: ['tests/a.js'], source: 'docs/notes.md', result: 'Measured.',
};
const ticket = {
  id: 't', owner: rule.owner, files: rule.files, outcome: 'Keep place.', verify: 'Check position.',
  impact: 2, confidence: 1, effort: 2,
};
const ready = { ...ticket, ack: ['a'], verdict: 'pass', observed: 'Position unchanged.' };
const review = (t, files = t.files) => inspect([t], [rule], files, present);

it('validates all live studio decisions and their agent, source and check files in this checkout', () => {
  expect(loadRegister().length).toBeGreaterThan(0);
});

it('retains history in any order, while allowing old file paths to retire', () => {
  const second = { ...rule, id: 'b', replaces: 'a', files: ['src/b.ts'] };
  expect(current([second, rule], f => f !== 'src/a.ts')).toEqual([second]);
  expect(() => current([rule], f => f !== 'src/a.ts')).toThrow(/missing file/);
  expect(() => current([rule], f => f !== 'tests/a.js')).toThrow(/missing file/);
  expect(() => current([rule], f => !f.startsWith('.claude'))).toThrow(/owner/);
});

it('rejects contradictory roots, orphan revisions, forks, cross-topic revisions and cycles', () => {
  const b = { ...rule, id: 'b', replaces: 'a' };
  const c = { ...b, id: 'c' };
  expect(() => current([rule, { ...rule, id: 'b' }], present)).toThrow(/competing/);
  expect(() => current([b], present)).toThrow(/predecessor/);
  expect(() => current([rule, b, c], present)).toThrow(/successors/);
  expect(() => current([rule, { ...b, topic: 'other' }], present)).toThrow(/unrelated/);
  expect(() => current([rule, { ...b, replaces: 'c' }, { ...c, replaces: 'b' }], present)).toThrow(/cycle/);
});

it('shows gaps even without automation and caps the intake digest', () => {
  expect(() => current([{ ...rule, checks: [] }], present)).toThrow(/follow-up/);
  const rows = Array.from({ length: 9 }, (_, i) => ({
    ...rule, checks: [], id: 'r' + i, topic: 'topic' + i, open: 'Observe in person.',
  }));
  const lines = brief(current(rows, present));
  expect(lines).toContain('qa-tester: 9 / 0 / 9');
  expect(lines.at(-1)).toContain('+4 more');
  expect(lines).toHaveLength(8);
});

it('catches two writers even across case or Unicode differences', () => {
  const a = { ...ticket, files: ['src/é.ts'] };
  const b = { ...ticket, id: 'u', files: ['SRC/e\u0301.ts'] };
  expect(inspect([a, b], [], undefined, present).issues[0]).toMatch(/overlap/);
  expect(() => inspect([a, a], [], undefined, present)).toThrow(/Duplicate ticket/);
});

it.each(['../a', '/a', 'src/../file', 'C:/a', 'src\\a', 'a*', 'a//b', 'a./b'])('rejects ambiguous path %s', path => {
  expect(() => review({ ...ready, files: [path] })).toThrow(/relative/);
});

it('routes competing decisions to the lead even when file ownership is disjoint', () => {
  const a = { ...ticket, decides: ['focus'], files: ['src/b.ts'] };
  const b = { ...a, id: 'u', files: ['src/c.ts'] };
  const { lines, issues } = inspect([a, b], [rule], undefined, present);
  expect(issues).toHaveLength(1);
  expect(issues[0]).toContain('both decide');
  expect(lines.join('\n')).toContain(rule.rule);
});

it('returns only relevant decisions and deduplicates shared evidence', () => {
  const other = { ...rule, id: 'b', topic: 'motion' };
  const unrelated = { ...rule, id: 'c', files: ['src/b.ts'], rule: 'Unrelated.' };
  const { lines, issues } = inspect([ticket], [rule, other, unrelated], undefined, present);
  expect(issues).toEqual([]);
  expect(lines.join('\n')).not.toContain('Unrelated');
  expect(lines.join('\n').match(/tests\/a\.js/g)).toHaveLength(1);
  expect(lines.join('\n')).toContain('Probe first');
  expect(() => review({ ...ready, effort: 0 })).toThrow(/rate/);
});

it('surfaces undeclared work, missing changes, stale ACKs and reports without proof', () => {
  expect(review(ready).issues).toEqual([]);
  expect(review(ready, ['src/b.ts']).issues).toHaveLength(2);
  expect(review({ ...ready, ack: [] }).issues[0]).toContain('review a');
  expect(review({ ...ready, files: ['tests/a.js'], ack: [] }).issues[0]).toContain('review a');
  expect(() => review({ ...ready, ack: ['old'] })).toThrow(/retired/);
  expect(() => review(ready, [])).toThrow(/No changes/);
  expect(review({ ...ready, observed: '' }).issues).toHaveLength(1);
  expect(review({ ...ready, verdict: 'fail' }).issues).toHaveLength(1);
});

it('counts a pass after retry separately and requires its follow-up', () => {
  const retry = { ...ready, verdict: 'retry' };
  expect(review(retry).issues).toHaveLength(1);
  const result = review({ ...retry, followUp: '#42' });
  expect(result.issues).toEqual([]);
  expect(result.lines.join('\n')).toContain('0/1 first-pass reports, 1 retries');
});

it('reads a local Git fixture including renames, spaces, committed edits and untracked files', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'studio-'));
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  const write = (name, text) => writeFileSync(join(cwd, name), text);
  const commit = () => git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'fixture', '--no-gpg-sign');
  try {
    git('init', '-q');
    mkdirSync(join(cwd, 'docs/studio'), { recursive: true });
    for (const f of ['old', 'kept', 'docs/studio/a.json']) write(f, 'original\n');
    git('add', '.');
    commit();
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    write('kept', 'updated\n');
    git('add', 'kept');
    commit();
    renameSync(join(cwd, 'old'), join(cwd, 'with space'));
    git('add', 'with space');
    write('new', 'hello\n');
    expect(changesSinceMain(cwd).sort()).toEqual(['kept', 'new', 'old', 'with space']);
    write('docs/studio/a.json', 'rewritten\n');
    expect(() => changesSinceMain(cwd)).toThrow(/successor/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
