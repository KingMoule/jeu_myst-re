# Cloud sessions (nightly, or `/dev-cloud`)

What a cloud session does differently from a local one. Everything else (planning, building, releasing) is in
`docs/WORKFLOW.md`. The prompt names the mode:
- **SINGLE**: one meaningful improvement, one pull request (a polish item if the last DEVLOG entry is not `Polish:`).
- **NIGHT**: about 50 minutes, as many good pull requests as fit, agents in parallel. Be ambitious in what you build, and count
  the checks: a pull request takes 10 to 20 minutes on GitHub, the deploy as much again. Two releases an hour is a lot;
  put several finished items in one.

Nobody answers questions during the run: decide, and write the reason down.

## 1. Guard (before anything else)
1. `date -u`: your start time.
2. `git fetch origin --prune`, then
   `git for-each-ref refs/remotes/origin/feat --format='%(committerdate:unix) %(refname:short)'`.
3. A `feat/*` branch with a commit less than 60 minutes old means another session is at work: stop at once and end with
   the single line `Another session is active - skipped.` Three kinds do not count: a branch whose last commit is
   `chore: session end`; a branch that the body of such a commit lists as `left: <branch> <sha>`, still at that commit; and
   one whose **current commit** is the head of a closed pull request
   (`gh api "repos/kingmoule/jeu_myst-re/pulls?state=closed&head=KingMoule:<branch>" --jq '.[].head.sha'` contains
   `git rev-parse origin/<branch>`; the name alone may have been reused).
4. Claim the slot: create your first branch, `git commit --allow-empty -m "chore: session start"`, push it now.

While you work, push something to one of your branches at least every 20 minutes (a work-in-progress commit is fine:
pull requests are squash-merged). That is what other sessions' guards look at.

## 2. Setting up
- `npm ci`. The machine is yours: `HM_TEST_WORKERS=4`, no queue. About six agents at once is what its cores bear.
- Pictures: `npm run shot` (below). No Chromium: `npx playwright-core install --with-deps chromium`. If that fails, carry on
  with tests only and say so in the DEVLOG entry.
- Look at the game before planning: `shot-checker` on main, then one or two pictures yourself. What looks broken, ugly or
  confusing feeds the polish item.
- You see stills, not the game in motion, and you cannot listen. Prefer visual work that a still can prove; leave
  motion, frame times and mixing to a local session, as a roadmap line that says so.
- An agent type is missing: `docs/WORKFLOW.md` "Three tiers", last line.

`npm run shot` starts a fresh character in a fresh profile and writes to `shots/`: `town`, `wild`, `night`, `panel-*`,
`mobile`, `classic-2d`, and `custom` with `--eval "<js>"` (stage anything through `window.__game` / `window.__renderer`).
`--views town,wild` limits the set. Any page error it prints is a bug to fix: a throwing frame once froze the game.

## 3. A night is one sprint
`docs/SPRINT.md` is its board; the hourly sessions share it.
- **First session of the night** (the board is not tonight's): player reports, then 3 to 6 goals from `docs/OWNER.md`, the
  reports and the specced backlog, each with its role. Replace the old board; what it taught goes where it belongs
  (`docs/README.md`), not into a longer board.
- **Every session**: read the board, take this hour's work, update it when you ship. NIGHT takes one or two features
  through the loop (performance or adventurers at least every other session), plus one QA item and one polish item.
- **From the 6:30 session on**: only what can be released by 7:30; nothing new is started.
- **Last session (7:30)**: the critics play the night's releases (`docs/TEAM.md`). On the board: what shipped, what slipped and
  why, the main findings.

QA item: nobody plays the game before the players do. Hunt bugs in recently merged code with scenario tests that drive
`Game` / `Sim` without a page (new player, combat, gathering, crafting, market, save and load, offline catch-up, long
runs), and fix what you find.

## 4. Time box (NIGHT) and end
- No new item after about 40 minutes. A smaller finished feature beats a big half-done one.
- At about 55 minutes: what is still pending goes on the board, with its pull request, commit and next check. Unfinished
  work stays on its branch, pushed.
- Last git action: an empty `chore: session end` commit on your claim branch, its body with one line `left: <branch> <sha>` for
  each unfinished branch you pushed. Without it the next session takes them for live work and skips its hour.
- Final message: the versions shipped, nothing about their content.
