import { expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

// The agents' instructions (docs/README.md): what they name exists, what all of them load stays small.
const read = (p) => readFileSync(p, 'utf8').replace(/\r/g, '');
const words = (p) => read(p).split(/\s+/).filter(Boolean).length;
const list = (d) => readdirSync(d).filter((f) => f.endsWith('.md')).map((f) => `${d}/${f}`);
const agents = list('.claude/agents');
const live = ['CLAUDE.md', 'AGENTS.md', ...agents, ...list('.claude/rules'), '.claude/skills/dev/SKILL.md', '.claude/skills/dev-cloud/SKILL.md',
  ...['README', 'OWNER', 'AGENT_RULES', 'WORKFLOW', 'SESSION_PROTOCOL', 'TEAM', 'QUALITY', 'STUDIO', 'LOOKBENCH'].map((n) => `docs/${n}.md`)];

it('names only files and npm scripts that exist', () => {
  const scripts = JSON.parse(read('package.json')).scripts;
  const bad = [];
  for (const f of live) {
    const text = read(f);
    for (const [, p] of text.matchAll(/(?<![\w./-])((?:docs|scripts|src|tests|server|\.claude|\.github)\/[\w./-]*[\w/])(?![\w*<{-])/g)) {
      const made = /^docs\/look\/|<|\.claude\/worktrees/.test(p);
      if (!made && !existsSync(p) && !text.includes(`${p}<`) && !text.includes(`${p}*`) && !text.includes(`${p}-<`)) bad.push(`${f}: ${p}`);
    }
    for (const [, s] of text.matchAll(/npm run ([\w:]+)/g)) if (!scripts[s]) bad.push(`${f}: npm run ${s}`);
  }
  expect(bad).toEqual([]);
});

it('never lets npx download something on the owner\'s PC', () => {
  const bad = live.flatMap((f) => read(f).split('\n').filter((l) => /npx (?!--no-install|playwright-core install|may )[a-z]/.test(l)).map((l) => `${f}: ${l.trim()}`));
  expect(bad).toEqual([]);
});

it('gives every agent the common rules, word for word the same within its group', () => {
  const blocks = {};
  for (const f of agents.filter((a) => !a.endsWith('orchestrator.md'))) {
    const text = read(f);
    expect(text, f).toContain('docs/AGENT_RULES.md');
    const at = Math.max(text.indexOf('## Before you start'), text.indexOf('## The panel'));
    expect(at, f).toBeGreaterThan(0);
    const group = f.includes('critic-') ? 'critic' : /omitClaudeMd: true/.test(text) ? 'executor' : 'role';
    (blocks[group] ??= new Set()).add(text.slice(at));
  }
  expect(Object.entries(blocks).map(([g, s]) => [g, s.size]).sort()).toEqual([['critic', 1], ['executor', 1], ['role', 1]]);
});

it('keeps what every agent loads small', () => {
  expect(words('CLAUDE.md') + words('AGENTS.md')).toBeLessThan(950);
  expect(words('docs/AGENT_RULES.md')).toBeLessThan(1100);
});
