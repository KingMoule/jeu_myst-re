// Private, read-only planning aid. No network, no model calls, no execution of ticket text.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = 'docs/studio';
const requireThat = (ok, reason) => { if (!ok) throw Error(reason); };
const slug = x => typeof x === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(x);
const line = x => typeof x === 'string' && x.trim() && x.length <= 180 && !/[\x00-\x1f]/.test(x);
const regular = path => statSync(path, { throwIfNoEntry: false })?.isFile();
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const key = path => path.normalize('NFC').toLowerCase();

function paths(list, id, exists) {
  requireThat(Array.isArray(list) && list.length, `${id}: missing files`);
  const seen = new Set();
  for (const path of list) {
    requireThat(line(path) && !/[\\:*?"<>|]/.test(path) &&
      path.split('/').every(part => part && part.trim() === part && !part.endsWith('.')),
    `${id}: use exact repo-relative paths with forward slashes`);
    requireThat(!seen.has(key(path)), `${id}: repeated path ${path}`);
    seen.add(key(path));
    if (exists) requireThat(exists(path), `${id}: missing file ${path}`);
  }
}

function validate(item, fields, exists) {
  requireThat(slug(item?.id), 'Invalid ID');
  requireThat(slug(item.owner) && exists(`.claude/agents/${item.owner}.md`), `${item.id}: unknown owner`);
  for (const field of fields) requireThat(line(item[field]), `${item.id}: missing or oversized ${field}`);
}

// A topic has one root and at most one successor per revision. A cycle must
// fail even if it has no visible tip. Historical paths can retire.
export function current(records, exists = regular) {
  requireThat(records.length, 'Empty decision register');
  const ids = new Map(), next = new Map(), roots = new Set();
  for (const r of records) {
    validate(r, ['rule', 'why', 'result'], exists);
    requireThat(slug(r.topic) && !ids.has(r.id), `${r.id}: invalid topic or duplicate ID`);
    ids.set(r.id, r);
  }
  for (const r of records) {
    if (r.replaces === undefined) {
      requireThat(!roots.has(r.topic), `${r.topic}: competing decisions, name the revision being replaced`);
      roots.add(r.topic);
    } else {
      requireThat(ids.get(r.replaces)?.topic === r.topic, `${r.id}: missing or unrelated predecessor`);
      requireThat(!next.has(r.replaces), `${r.id}: competing successors of ${r.replaces}`);
      next.set(r.replaces, r.id);
    }
  }
  let visited = 0;
  for (const root of records.filter(r => r.replaces === undefined)) {
    for (let id = root.id; id; id = next.get(id)) visited++;
  }
  requireThat(visited === records.length, 'Decision cycle or disconnected history');
  const live = records.filter(r => !next.has(r.id));
  for (const r of records) {
    const check = next.has(r.id) ? undefined : exists;
    paths(r.files, r.id, check);
    paths([r.source], r.id, check);
    requireThat(Array.isArray(r.checks) && (r.checks.length || r.open), `${r.id}: add a check or an open follow-up`);
    if (r.checks.length) paths(r.checks, r.id, check);
    if (r.open !== undefined) requireThat(line(r.open), `${r.id}: invalid follow-up`);
  }
  return live;
}

export function loadRegister() {
  return current(readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => {
    const record = read(`${dir}/${f}`);
    requireThat(f === record?.id + '.json', `${f}: filename must match ID`);
    return record;
  }));
}

export function brief(live) {
  const lines = ['Private | owner: decisions / linked checks / open follow-ups'];
  for (const owner of [...new Set(live.map(r => r.owner))].sort()) {
    const rows = live.filter(r => r.owner === owner);
    lines.push(`${owner}: ${rows.length} / ${rows.filter(r => r.checks.length).length} / ${rows.filter(r => r.open).length}`);
  }
  const open = live.filter(r => r.open);
  for (const r of open.slice(0, 5)) lines.push(`${r.id}: ${r.open}`);
  if (open.length > 5) lines.push(`+${open.length - 5} more in ${dir}`);
  return lines;
}

export function inspect(wave, live, changed, exists = regular) {
  requireThat(Array.isArray(wave) && wave.length, 'Expected a nonempty array of tickets');
  const owners = new Map(), tickets = new Set(), checks = new Set(), issues = [], lines = [];
  const reviews = new Map(), decisions = new Map();
  for (const t of wave) {
    validate(t, ['outcome', 'verify'], exists);
    requireThat(!tickets.has(t.id), `Duplicate ticket ${t.id}`);
    tickets.add(t.id);
    paths(t.files, t.id);
    for (const path of t.files) {
      const other = owners.get(key(path));
      if (other) issues.push(`${path}: ${other} and ${t.id} overlap. Serialize or assign one writer.`);
      owners.set(key(path), t.id);
    }
    const topics = t.decides ?? [];
    requireThat(Array.isArray(topics) && topics.every(slug), `${t.id}: invalid decision topics`);
    for (const topic of topics) {
      const prior = decisions.get(topic);
      if (prior) issues.push(`${topic}: ${prior} and ${t.id} both decide this topic. Resolve with the lead.`);
      decisions.set(topic, t.id);
    }
    const ack = t.ack ?? [];
    requireThat(Array.isArray(ack) && ack.every(id => live.some(r => r.id === id)), `${t.id}: unknown or retired ACK`);
    const touched = live.filter(r => topics.includes(r.topic) ||
      [...r.files, ...r.checks].some(f => owners.get(key(f)) === t.id));
    const ratings = [t.impact, t.confidence, t.effort];
    requireThat(ratings.every(n => [1, 2, 3].includes(n)), `${t.id}: rate impact, confidence and effort 1–3`);
    const value = t.impact * t.confidence / t.effort;
    lines.push(`${t.id} (${t.owner}) ${value.toFixed(1)}: ${t.outcome}`);
    lines.push(`  Verify: ${t.verify}`);
    if (t.confidence === 1) lines.push('  Probe first. Evidence is thin.');
    if (changed) {
      const stats = reviews.get(t.owner) ?? { total: 0, passed: 0, retries: 0 };
      reviews.set(t.owner, stats);
      stats.total++;
      if (t.verdict === 'retry') stats.retries++;
      if (line(t.observed) && (t.verdict === 'pass' || (t.verdict === 'retry' && line(t.followUp)))) {
        if (t.verdict === 'pass') stats.passed++;
        lines.push(`  Observed: ${t.observed}`);
        if (t.verdict === 'retry') lines.push(`  Retry ticket: ${t.followUp}`);
      } else {
        issues.push(`${t.id}: missing passing result or evidence. Include a follow-up ticket for retries.`);
      }
    }
    for (const r of touched) {
      lines.push(`  ${r.id}: ${r.rule}`);
      if (r.open) lines.push(`  Open: ${r.open}`);
      for (const f of r.checks) checks.add(f);
      if (changed && !ack.includes(r.id)) issues.push(`${t.id}: review ${r.id} before hand-back`);
    }
  }
  if (changed) {
    requireThat(changed.length, 'No changes against origin/main');
    for (const path of changed) {
      if (!owners.has(key(path))) issues.push(`Outside tickets: ${path}`);
    }
    for (const id of tickets) {
      if (!changed.some(path => owners.get(key(path)) === id)) issues.push(`${id}: no matching change`);
    }
  }
  for (const [owner, s] of reviews) {
    lines.push(`${owner}: ${s.passed}/${s.total} first-pass reports, ${s.retries} retries`);
  }
  if (checks.size) lines.push(`Evidence to verify: ${[...checks].join(', ')}`);
  return { lines, issues };
}

// Include committed, staged, unstaged, deleted and new files. Count both sides
// of a rename. The merge base keeps unrelated releases out of the review.
export function changesSinceMain(cwd = process.cwd()) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const base = git('merge-base', 'origin/main', 'HEAD').trim();
  const names = args => git(...args).split('\0').filter(Boolean);
  const changed = names(['diff', '--no-renames', '--name-only', '-z', base, '--']);
  const prior = new Set(names(['ls-tree', '-r', '--name-only', '-z', base, '--', dir]));
  for (const f of changed) requireThat(!prior.has(f), `${f}: keep history and add a successor`);
  return [...changed, ...names(['ls-files', '--others', '--exclude-standard', '-z'])];
}

function run([mode = 'brief', path, ...rest]) {
  const live = loadRegister();
  if (mode === 'brief' && !path) return console.log(brief(live).join('\n'));
  requireThat(['plan', 'review'].includes(mode) && path && !rest.length, 'Usage: node scripts/studio.mjs [brief | plan FILE | review FILE]');
  const { lines, issues } = inspect(read(path), live, mode === 'review' ? changesSinceMain() : undefined);
  console.log(lines.join('\n'));
  if (issues.length) throw Error(issues.join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { run(process.argv.slice(2)); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
