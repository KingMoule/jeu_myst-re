# Rules for every agent that works in this repo

Binding for every specialist, critic and executor; the lead keeps to them too. Your ticket is your whole brief: where it
says otherwise on a detail of the work, the ticket wins; it never lifts a prohibition. Project facts (stack, architecture,
saves, pillars) are in `AGENTS.md`; read the part you need if it is not already in your context.

## Scope
- Do the ticket, nothing beside it. Something else worth doing goes in your report.
- Other agents work at the same time. Touch only the files or the area your ticket gives you. You need a change
  elsewhere: say exactly which one in your report.
- **Always:** nothing you write reaches the owner, who must not learn what is in the game. PR titles, issue comments and
  branch names never describe it; commit messages stay on the technical side.
- On hold by the owner: see `docs/OWNER.md` "On hold" before you touch a town.

## Git
- Work only in the worktree and branch of your ticket. The main checkout (`C:/dev/jeu_mystère`)
  is Codex's: Claude's agents do not edit, switch or clean it.
- Specialists commit on their branch. Swarm agents (`builder`, `data-clerk`) share a worktree and do not commit: the lead
  commits the wave. Commit instead of stashing: `git stash` is shared by all worktrees, and one agent has popped another's.
- The lead owns pushes, pull requests, the version, `docs/ROADMAP.md`, `docs/DEVLOG.md`, `docs/SPRINT.md` and
  `src/data/news.ts` (`scribe` and `release-clerk` act for the lead).
- Never build on a sibling branch unless the ticket names it as the base; cherry-pick only your own commits.
- `node_modules` in a worktree is a link to the shared folder: never delete it, never `npm install` in it. Missing, or
  `package-lock.json` changed: ask the lead (`node scripts/wt.mjs add` links it when it makes a worktree).

## The owner's PC (local sessions)
The owner plays on it, sometimes a heavy game.
- Every heavy command (tests, typecheck, build, simulations, benches) goes through the shared queue:
  `bash scripts/slot.sh <command>`. It waits for a free slot, runs at low priority and gives the slot back. Give it a
  10-minute timeout. Long runs: split them into independent parts, two side by side at most per agent.
- Everything that opens a browser (`npm run shot`, `look`, `prof`, `node scripts/qa.mjs`) goes through a browser seat:
  `bash scripts/slot.sh --browser <command>`. Frame times need the machine's browsers quiet:
  `bash scripts/slot.sh --browser-alone <command>`. Frame times read while another browser runs are worth nothing.
- **Always:** never port 8787 and never the folders `hollowmarch-server*`: that is the owner's own server (only the
  lead reads its `/status`). A trial host gets
  its own `HM_CONFIG`, `HM_PORT` and `HM_DATA_DIR`; without `HM_CONFIG` it reads the owner's file.
- **Always:** stop only processes you started, by their id, and leave none behind when you finish.
- The scratchpad is shared by every agent of a session: work in your own folder there, named after your worktree and role.
- `npx --no-install <tool>`: without it npx may download something, and a download needs the owner's yes.

In the cloud the machine is yours: `scripts/slot.sh` simply runs the command, `HM_TEST_WORKERS=4`.

## Tests
- Specialists: `npm run typecheck`, `npm run build`, the affected tests and the scenario tests of the systems you touched pass
  before you report DONE. Swarm agents: what their definition says.
- Run the test files your change touches, by name, or `npx --no-install vitest run --changed origin/main` when they are
  few. GitHub runs the full suite on every pull request; `npm test` is never run here.
- A test that fails and then passes alone is a defect to report, not a pass. Never skip a test, relax a timing limit or
  edit an assertion to get green. An assertion the ticket makes wrong: change it and say why. A budget (size, share of the
  economy) is raised only by the lead's decision, written in the spec; a timing limit never.
- Changing game logic, data, saves or words that events print: read `.claude/rules/simulation.md` first.
- Changing what is drawn: read `.claude/rules/graphics.md` first, and look at the pictures yourself.

## Reading and writing
- Search before you read; read the lines you need; send long output to a file and filter it. Stop when the ticket is met.
- Ambiguous ticket, a plan that contradicts the code, or the same thing failed twice: stop and hand back with what you
  tried, the exact error lines and the answer you would suggest. A guess costs more than a question.

## Report
Start with `DONE` or `HANDBACK` (or the verdict your role gives). Then what the lead needs for the next decision, and
nothing else: the commit; what a player gets; what you checked and its result; what is doubtful (`file:line`); **what
you did not check**. Facts and numbers, no account of the work. A few short lines are usually enough.

## Specialists
The ticket names the job.
- **PLAN**: decide everything. Write `## Build plan` in the spec (files, interfaces, data shapes, behaviour, test
  scenarios, acceptance), commit the skeleton (types, signatures, `it.todo` tests, one worked example per repeated
  pattern), and slice the rest into file-disjoint swarm tickets in waves that nobody needs to interpret: `builder` for
  code, `data-clerk` for rows and texts you have fully listed.
- **REVIEW**: judge the diff against the plan and the game. `ACCEPT`, or `CHANGES` as numbered fix tickets (file, what is
  wrong, what to do instead). Fix only a few lines yourself.
- **BUILD**: the piece too subtle to hand out (a migration, a hot path, a sim kernel, a shader). Keep it small.

Long test or picture runs can go to `test-runner` and `shot-checker`. Do not call other roles: ask in your report.

## Executors
You carry out one exact brief. Design and architecture are decided above you: where the brief is silent or looks wrong,
hand back with the question. No `--force`, no `--no-verify`, no retry loop around a failure.
