#!/usr/bin/env node
/**
 * Worktrees for builders (docs/WORKFLOW.md). Always cut from origin/main, never from a sibling branch.
 *
 *   node scripts/wt.mjs add <name>        ../wt-<name> on feat/<name> from origin/main; node_modules is linked to the
 *                                         main checkout's (a junction on Windows) when it has one, else `npm ci`.
 *   node scripts/wt.mjs list              every worktree: branch, commits ahead of origin/main, dirty, lock, modules.
 *   node scripts/wt.mjs rm <name|path> [--force] [--dry-run]
 *                                         unlink node_modules FIRST (only the link, never its target), then remove
 *                                         the worktree. Refuses the main checkout, locked worktrees (a running
 *                                         agent), unreadable or dirty trees, and unpublished commits without --force.
 * The local branch is kept (squash merges make "merged" undetectable here); delete it once its PR is merged.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const die = (m) => { console.error(m); process.exit(1); };
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() }; };
const norm = (p) => resolve(p).replace(/\\/g, '/').toLowerCase();

function worktrees() {
  const out = [];
  for (const block of git('.', 'worktree', 'list', '--porcelain').split(/\r?\n\r?\n/)) {
    const w = { path: '', branch: '(detached)', locked: false };
    for (const l of block.split(/\r?\n/)) {
      if (l.startsWith('worktree ')) w.path = l.slice(9);
      else if (l.startsWith('branch ')) w.branch = l.slice(7).replace('refs/heads/', '');
      else if (l.startsWith('locked')) w.locked = true;
    }
    if (w.path) out.push(w);
  }
  return out;
}
/** 'link' (symlink or junction), 'dir' (a real folder) or 'none'. */
function modules(path) {
  const p = join(path, 'node_modules');
  let st;
  try { st = lstatSync(p); } catch { return 'none'; }
  return st.isSymbolicLink() ? 'link' : 'dir';
}
function info(w) {
  const ahead = tryGit(w.path, 'rev-list', '--count', 'origin/main..HEAD');
  const dirty = tryGit(w.path, 'status', '--porcelain');
  return { ...w, ahead: ahead.ok ? Number(ahead.out) : -1, dirty: dirty.ok && dirty.out !== '', inspected: ahead.ok && dirty.ok, modules: modules(w.path) };
}

const [cmd, name] = args.filter((a) => !a.startsWith('--'));
const all = worktrees();
const main = all[0];

if (cmd === 'list') {
  for (const w of all.map(info)) {
    console.log(`${w.path === main.path ? '*' : ' '} ${w.path}  [${w.branch}]  ahead ${w.ahead}${w.dirty ? '  DIRTY' : ''}${w.locked ? '  LOCKED' : ''}  node_modules: ${w.modules}`);
  }
} else if (cmd === 'add') {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name || '')) die('usage: wt.mjs add <name>  (lowercase letters, digits, dashes)');
  const path = join(dirname(main.path), `wt-${name}`);
  if (existsSync(path)) die(`${path} already exists`);
  git('.', 'fetch', '-q', 'origin');
  const r = tryGit('.', 'worktree', 'add', path, '-b', `feat/${name}`, 'origin/main');
  if (!r.ok) die(r.out);
  const shared = join(main.path, 'node_modules');
  if (existsSync(shared)) symlinkSync(shared, join(path, 'node_modules'), 'junction');
  else if (spawnSync('npm ci', { cwd: path, shell: true, stdio: 'inherit' }).status !== 0) die('npm ci failed');
  console.log(`${path} on feat/${name} (node_modules: ${modules(path)})`);
} else if (cmd === 'rm') {
  if (!name) die('usage: wt.mjs rm <name|path> [--force] [--dry-run]');
  const want = norm(isAbsolute(name) || name.includes('/') || name.includes('\\') ? name : join(dirname(main.path), `wt-${name}`));
  const w = all.map(info).find((x) => norm(x.path) === want);
  if (!w) die(`no worktree at ${want} (see: wt.mjs list)`);
  if (norm(w.path) === norm(main.path)) die('refused: this is the main checkout');
  if (w.locked) die('refused: locked (an agent is running in it)');
  if (!w.inspected) die('refused: unable to verify the status or unpublished commits of this worktree');
  if (w.dirty) die('refused: uncommitted changes, preserve them first');
  if (!flag('--force') && w.ahead > 0) die(`refused: ${w.ahead} commit(s) not on origin/main (released by squash? then --force; otherwise hand back)`);
  if (flag('--dry-run')) { console.log(`would unlink node_modules (${w.modules}) and remove ${w.path} [${w.branch}]`); process.exit(0); }
  const nm = join(w.path, 'node_modules');
  if (w.modules === 'link') {
    try { rmdirSync(nm); } catch { unlinkSync(nm); }
    if (modules(w.path) !== 'none') die('could not unlink node_modules: stopping before git touches it');
    if (!existsSync(join(main.path, 'node_modules'))) die('STOP: the shared node_modules vanished; tell the lead');
  }
  // Recheck for changes inside Git too, in case an agent wrote a file since info().
  const r = tryGit(main.path, 'worktree', 'remove', w.path);
  if (!r.ok) die(`git worktree remove failed: ${r.out}`);
  tryGit(main.path, 'worktree', 'prune');
  console.log(`removed ${w.path} (branch ${w.branch} kept)`);
} else {
  die('usage: wt.mjs add <name> | list | rm <name|path> [--force] [--dry-run]');
}
