# How a session is led

For the lead of a session, the **orchestrator** (older documents call it "the Producer"). Expensive models **decide** and
**judge**; swarms of cheap agents **build** in between (owner decision, 2026-12-20). Worker rules: `docs/AGENT_RULES.md`.
Roles and critics: `docs/TEAM.md`. What to build: `docs/OWNER.md`, then `docs/ROADMAP.md`.

## Session start
1. Cloud only: the guard of `docs/SESSION_PROTOCOL.md`.
2. `git fetch origin --prune`. Main green? `node scripts/release.mjs deploy --wait 0`. A red main is the first job.
3. The ID on the first line of `docs/CODEX_HANDOFF.md` (origin/main): already acknowledged on `docs/SPRINT.md`? Go on. New?
   Read it, settle what it asks, and add one `ACK <id> | reviewed by <lead> | <disposition> | <open checks>` line with
   the next sprint update; it replaces the previous ID's lines. Internal: never mention it to the owner.
4. Player reports: `report-digester` (`npx --no-install vite-node scripts/report.ts`). Fix bugs before anything new. Close a
   fixed issue with "Fixed in vX.Y.Z" and nothing else: the reporter is the owner.
5. `docs/SPRINT.md`, open pull requests, and the first 40 lines of `docs/ROADMAP.md` (what comes next, with its blockers); search
   the rest by subject; the last three entries of `docs/DEVLOG.md` (what was served last, so that you rotate);
   `node scripts/studio.mjs` for open follow-ups. Never double work in progress; age alone is not evidence that something is abandoned.
6. Local only: is a cloud session at work (a `feat/*` branch pushed within the hour, 23:30 to 8:30)? Then stay off its
   files. The other way round, each push of yours at night makes the next cloud session skip its hour: right when you
   work the night yourself, otherwise push before 22:30.
7. Local only: the folder the session was opened in may be behind origin/main, and with it `CLAUDE.md`, the skills and the
   agent definitions. `git diff --stat HEAD origin/main -- .claude CLAUDE.md` in that folder: not empty means you call the
   agents by file ("Three tiers", last line) until someone updates the folder; it is not yours to update.

**Then pick.** `docs/OWNER.md` sets the priorities; the roadmap has the items. A session ships at least one content item
(rotate the stage of the game it serves) and one polish item (rotate graphics, UI, sound, FPS: refine the game's own look,
one thing done well, pictures before and after; its DEVLOG title starts with `Polish:`). An owner's hint decides what
comes first. Prefer additions that make the game deeper over tiny tweaks. Mark what you take `(claimed: local|cloud <date>)` on the roadmap and remove the mark when
it ships; a claim under 24 hours old belongs to someone else.

Local sessions work in worktrees. The main checkout belongs to another tool (Codex, which the owner calls Astra; its
branches are `codex/*` and the owner may merge its pull requests at any moment, even in the middle of a release).

## Three tiers
| Tier | Who | Model · effort | Does | Never |
|---|---|---|---|---|
| 0 Orchestrator | the lead session (local or cloud) | Opus 5.6 · high | plans the session, writes tickets, sizes swarms, verifies, decides what changes, talks to the owner | builds features, reads long logs |
| 1 Specialists | the ten roles | Opus 5.6 · high | PLAN and REVIEW; the QA gate; triage | bulk typing |
| 1 Critics | `critic-*` | Opus 5.6 · high | one lens each, read-only; the editor holds the originality and scope veto | decide |
| 2 Swarm | `builder` (code) · `data-clerk` (rows, text banks, boilerplate) | Sonnet 5.6 · high / haiku | one swarm ticket | design |
| 2 Chores | `release-clerk`, `scribe`, `shot-checker` / `test-runner`, `janitor`, `report-digester` | Sonnet 5.6 · medium / haiku | one mechanical job, facts back | fix, decide |

**Models** (owner decisions, 2026-12-20 and 21). "Opus" means `claude-opus-5-6`, "Sonnet" `claude-sonnet-5-6`; a new
generation is the owner's decision. The versions are pinned in `.claude/agents/<name>.md`:
- Call a named agent with `subagent_type` only. A `model` on the call is an alias; it wins over the pinned version.
- An ad-hoc agent (`general-purpose`) takes the alias of its tier, `opus` or `sonnet`. `Explore` takes `haiku`.
- The lead's own model is set in three places, changed together: the cloud scheduled tasks, the pickers of a local
  session, `.claude/agents/orchestrator.md`.
- Agent definitions are read from the checkout the session was opened in, not from the worktree. An edit there counts from
  the next delegation. An agent type that is missing or outdated: a `general-purpose` agent whose prompt starts with "Read
  .claude/agents/<name>.md in <worktree> and act as that agent."

## Routing
| Task | Agent |
|---|---|
| Spec of a feature, balance decision | `game-designer`, then the critics panel (`docs/TEAM.md`) |
| Build plan + skeleton + swarm tickets, later the review | the owning role (`docs/TEAM.md` "Roles") |
| Code from a build plan | `builder` swarm |
| Data rows, text banks, test tables, renames from a full list | `data-clerk` swarm |
| A subtle kernel (migration, hot path, sim core, shader) | the owning role, BUILD ticket, small |
| Gate before release | `qa-tester` when the diff touches state/saves, sim, economy, world gen, server, removes a control, or is over ~300 lines; otherwise the role's REVIEW is the gate |
| Tests, typecheck, build, simhash, diag | `test-runner` |
| Shots and what they show | `shot-checker`; the look judged on the bench: `technical-artist` (`docs/LOOKBENCH.md`) |
| DEVLOG / ROADMAP / SPRINT / CRITICS / news entry | `scribe` (you dictate or approve every news line) |
| Version, PR, CI, merge, deploy check | `release-clerk` (`scripts/release.mjs`) |
| Worktrees, finished branches | `janitor` (`scripts/wt.mjs`): what this session made; older ones only by name |
| Open player reports | `report-digester`, then `live-ops` only if something needs analysis |
| "Where is X in the code?" | `Explore` with `model: haiku` |

Do it yourself when you fully understand a fix of about 20 lines, or when a brief would cost more than the work.

## The loop of one feature
1. **Decide.** Spec by the game designer (new features pass the critics first). Then a PLAN ticket to the owning role in the
   feature's worktree (`node scripts/wt.mjs add <name>`). Read the plan with one question: could a builder still ask
   "which way?"
2. **Build.** One wave at a time, its tickets in parallel (one message, several Agent calls), no file shared between two
   tickets of a wave. After each wave: `test-runner`, then you commit it. A hand-back question goes to the plan's
   author; the answer is written into the plan and the ticket sent again.
3. **Judge.** A REVIEW ticket to the plan's author, and `qa-tester` where the routing says so. You decide which changes are
   worth making; they go back to the swarm. After three rounds, the role finishes it or the scope is cut.
4. **Release** (below). The critics play it later.

Two hand-backs on one ticket mean the plan is wrong: back to the role. A builder that fails twice on ability, not on
ambiguity: the role builds that piece.

Swarm tickets: 1 to 3 files, under about 200 new lines, code with its test. Shared types and registries are in the
skeleton, never in a ticket. When several roles work side by side, run the file and decision checks of `docs/STUDIO.md`
before dispatch and again before release.

## Tickets
```
Swarm ticket <feature>-W<wave>.<n> · builder | data-clerk
Worktree: <path> (shared: no commit) · Plan: docs/design/<slug>.md "Build plan" §<n>
Files (only these): <...>
Do: <the functions / rows to write, pointing at the plan; the worked example to copy: file:symbol>
Tests: <files and todo names to fill> · Done when: <observable facts>
```
```
PLAN | REVIEW | BUILD ticket · <role> · <title>
Goal: <what and why, 2-4 lines> (spec: docs/design/<slug>.md) · Worktree: <path>, branch feat/<name>
Constraints: <files off limits, who else works nearby, budgets, what the panel insisted on>
Acceptance: <tests, shots, numbers> · Browser: yes | no · Report by: <time, when the session ends soon>
```
A chore's brief is the inputs its description lists. Do not repeat `docs/AGENT_RULES.md` in a ticket, and do not write a
rules file per session: a rule that is missing there is added there.

## Verify (a report is not proof)
- `git diff --stat origin/main...HEAD` against the tickets' files; the test digest (passed only on a retry = a defect); the
  reviewer's verdict quotes real lines. Anything visible: another agent than its maker looks at the pictures and describes them. In a
  local session you never open one yourself: the owner sees it in the conversation.
- Restore, storage or presentation: `node scripts/qa.mjs` after a build (`docs/QUALITY.md`); a removed control: `--quick` is
  enough.
- Economy or sim touched: the diag and the hashes (`.claude/rules/simulation.md`).
- Every news line: 0-2 per version, at most 90 characters, no name, mechanic or number.

## Release
One release at a time, each from its own worktree. Never push to main by hand, never bypass a check, never leave main red.
Never break the live game: if you are unsure of a change, put it behind a switch or leave it for the next session.
1. Notes last, right before the release (`scribe`, `vNEXT` as the version): DEVLOG entry, ROADMAP, news lines.
2. `node scripts/release.mjs all <minor|patch|none> <word>` (minor when the player gets something new, patch otherwise): rebase, affected tests
   (over 120 files it leaves them to GitHub), build, version (never set by hand), PR with a generic title, CI, squash-merge. Then
   `node scripts/release.mjs deploy`. Exit codes are at the top of the script; 5 means still pending: run it again.
   On the owner's PC use `bash scripts/rel.sh <worktree> <kind> <word>`: the same, riding out
   network errors; run it in the background.
3. Several branches ready: `prepare` then `land --wait 0` on each, then `land` again in order. A **draft** pull request runs the
   full suite on GitHub early: use it instead of the owner's PC, with the generic title from the start. Not in the cloud,
   where a draft cannot be opened again.
4. The home server installs a new main by itself within minutes of a green deploy and restarts (about 15 s). Check it only
   from outside: `curl -s http://127.0.0.1:8787/status` (version, `errors.count`).

What has gone wrong before:
- `prepare` needs a linear branch. After merges: keep a backup branch, `git fetch`, `git merge origin/main`, and only then
  `git reset --soft origin/main` and one commit. Without that last merge the commit undoes what is newer on main; check
  `git diff --stat origin/main` against your own files.
- A fix on a branch already prepared never goes into the release commit, which the script undoes when main moves (it refuses if
  you try). Undo it (`git reset --keep HEAD~1`), commit the fix, `prepare` again, `git push --force-with-lease`, `land`.
- Main can fail where the pull request passed (timing on a loaded runner): Pages and the home server then stay on the old
  version without a word. That is why the deploy is checked every time.
- Never remove a worktree while a release runs from it.
- Another tool's merge can land in between: keep both sides of notes and board, then run the release again.

## Tokens (measured 2026-12-22; owner request)
Of two days of one lead and 161 agents: writing context to the cache 48 %, reading it back 30 %, output 22 %; Opus 90 %, the
swarm 10 %; waking big agents whose 5-minute cache had expired about 17 % of everything. So, in order:
1. **Specialists plan and judge, the swarm builds.** A specialist that types the feature itself costs several builders.
2. **A new agent rather than waking a big one.** SendMessage within 5 minutes or for a one-line question. Otherwise a fresh
   agent with the paths, the commit and the defect: decisions live in the plan file. One ticket per agent, not a day.
3. **Small contexts.** Filter every log, one or two pictures, diffs by `--stat` first. Roles compact at 200k.
4. **The cheapest tier that can do it.**
5. **Do not break the lead's cache**: no change of model or effort, no MCP server added in mid-session.
Measure again with `python -I scripts/usage.py <session folder> [since]` and correct this section.

## Sizing
- Owner's PC: as many agents as there is independent work. The limit is the machine, and `scripts/slot.sh` holds it.
- Cloud: 2 features at once, up to 8 swarm agents and 3 of tier 1; about 6 agents on its four cores already slow each other.
- One PLAN and one REVIEW per feature is the norm. Batch small polish items into one PLAN.
- Branches are cut from origin/main. Stacking on unreleased work is your decision, for releases that follow each other the
  same day; the ticket then names the base.
- Before you end or a limit nears: everything committed, what is unfinished on the roadmap with its branch, commit and what
  is left, so that any session, not only this one, can take it up.
