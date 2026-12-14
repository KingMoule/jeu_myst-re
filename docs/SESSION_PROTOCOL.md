# Autonomous session protocol (cloud sessions)

Every cloud dev session (nightly, scheduled, `/dev-cloud`) follows this protocol. The trigger prompt names the MODE:
- **SINGLE**: ship one meaningful improvement (one PR).
- **NIGHT**: time-boxed (~50 min), ship as many good PRs as fit, run subagents in parallel. Be ambitious.

The owner's rules in CLAUDE.md always apply (no spoilers toward the owner, English game text, original mechanics,
never-ending, save compatibility, immutable content IDs).

## 0. Concurrency guard (always first)
1. `date -u` (note your start time).
2. `git fetch origin --prune` then
   `git for-each-ref refs/remotes/origin/feat --format='%(committerdate:unix) %(refname:short)'`.
3. If any `origin/feat/*` branch has a commit less than 60 minutes old, another session is working: stop at once and
   end with the single line `Another session is active - skipped.` **Ignore** branches that are finished: the branch's
   latest commit message is `chore: session end`, or the branch is the head of a merged/closed PR
   (`gh api "repos/kingmoule/jeu_myst-re/pulls?state=closed&head=KingMoule:<branch>" --jq length` > 0). The cloud
   proxy may refuse remote branch deletion, so finished branches can linger.
4. Older `origin/feat/*` branches are leftovers of a dead session: if the work is valuable and nearly done, finish and
   merge it; otherwise delete it (see "Deleting a remote branch" in step 5).
5. Claim the slot: create your first branch, `git commit --allow-empty -m "chore: session start"`, push it now.

## 1. Orient (keep it short)
- Read CLAUDE.md, docs/ROADMAP.md, the last 3 entries of docs/DEVLOG.md. `npm ci`, then `npm test`.
- If main is red (tests, build or the last deploy run failed), fixing it is the first job.

## 2. Plan
- SINGLE: the top unchecked roadmap item, or a more valuable fix/feature.
- NIGHT: pick 2-4 independent items that touch mostly different files, plus one QA item (below). Prefer meaningful
  additions that make the game deeper and more fun (new systems, zones, skills, bosses, crafting tiers, events, richer
  simulated players, better feel/juice/UX) over tiny tweaks, but every PR must be complete and tested.
- Nobody playtests the game but you: the QA item hunts bugs and regressions in recently merged code. It writes
  scenario tests that drive `Game`/`Sim` headlessly (new player flow, combat, gathering, crafting, market, save/load,
  offline catch-up, long simulations) and fixes what it finds.

## 3. Subagents (NIGHT mode; optional in SINGLE)
- Use the Agent tool to run subagents **in parallel** (send several Agent calls in one message). Give each its own
  worktree: `git worktree add ../wt-<name> -b feat/<name> origin/main && (cd ../wt-<name> && npm ci)`.
- A subagent knows only its brief. Include: the goal, the worktree path, files to touch and to avoid, the CLAUDE.md
  rules (save compat + migrations, immutable content IDs, English text, original design, no runtime deps), the tests to
  add, and: "run `npm test && npm run build` in your worktree, commit locally, do NOT push, do NOT edit package.json's
  version, docs/ROADMAP.md or docs/DEVLOG.md; report what changed and a 3-line devlog note".
- Useful roles: feature implementer (one per item), QA/bug hunter, economy balancer (`DIAG=1 npx vitest run
  tests/diag.test.ts`), reviewer (reads a finished diff before you merge it and reports bugs).
- You, the lead, own all remote git operations, version bumps, ROADMAP/DEVLOG, conflict resolution and merges.

## 4. Heartbeat
Push progress to at least one of your `feat/*` branches every 20 minutes or less (a WIP commit is fine; PRs are
squash-merged), so other sessions' guards see you are alive.

## 5. Ship (one PR per item, merged one at a time)
For each finished item:
1. Rebase its branch on the latest `origin/main`; resolve conflicts.
2. Bump `version` in package.json (minor for features, patch for fixes), append a dated docs/DEVLOG.md entry, update
   docs/ROADMAP.md (check off, add new ideas).
3. `npm test && npm run build` must pass. Economy or sim touched: run the diag and sanity-check prices and gold flows.
4. Commit (message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), push, `gh pr create` with a
   short generic title (e.g. `v0.5.0: new content`), wait for checks, `gh pr merge --squash --delete-branch`.
   If PRs cannot be opened or merged from this environment, push the tested commit to main directly.
5. Check that the deploy run on main succeeded; if not, fix it immediately.
Never force-push main. Never leave main broken. Remove worktrees when done.
Deleting a remote branch: the cloud git proxy refuses `git push --delete`, so use the REST API instead:
`gh api -X DELETE repos/KingMoule/jeu_myst-re/git/refs/heads/feat/<name>`. Delete each merged branch right after its
merge, and your claim branch at the very end (after its `chore: session end` commit). If even that fails, leave them
(step 0.3 ignores finished branches).

## 6. Time box (NIGHT)
Start no new item after ~40 minutes. By ~55 minutes everything is merged or abandoned (abandoned remote branches
deleted). A smaller finished feature beats a big half-done one.

## 7. Final message
Last git action: push an empty `chore: session end` commit to your claim branch (or merge it in a PR whose last
commit is that), so the next session's guard does not wait on you.

A short summary: versions shipped.
