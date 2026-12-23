# Workflow: who thinks, who types (owner decision, 2026-12-20)

Read by every lead session. The high tier **decides** the architecture and **judges** the result; swarms of cheap
agents **build** in between. Cheap agents never make a design call: when the plan is unclear they stop and hand back.
Roles, pipeline details and the critics' decision rules: docs/TEAM.md. Cloud guard and time box: docs/SESSION_PROTOCOL.md.

## Intake
After the cloud guard, read `docs/CODEX_HANDOFF.md` before planning, switching branches or delegating.
The lead acknowledges its ID, disposition and unresolved checks in the internal plan. Have the scribe record
the first acknowledgement of a new ID with the next SPRINT update. Do not expose the handoff to the owner.
Check open PRs and active worktrees first. Keep each wave's file list in the plan. For overlapping files
across features, sequence the integration work or assign one owner. Never infer abandonment from age alone.

Run `node scripts/studio.mjs` for a short internal coverage and follow-up digest. For parallel tickets, use
the file and decision checks in [STUDIO.md](STUDIO.md) before dispatch. Keep the local work list for the
branch. At review compare it with the actual diff and the test-runner evidence. Send only relevant rules
and checks to each ticket. The lead owns priorities, exceptions and resolution of competing decisions.

## Three tiers
| Tier | Who | Model · effort | Does | Never |
|---|---|---|---|---|
| 0 Orchestrator | the lead session (local or cloud) | Opus 5.6 · high | plans the session, writes tickets, sizes swarms, verifies, decides what changes, talks to the owner | builds features, reads long logs, does paperwork |
| 1 Specialists | the ten roles; `critic-editor` | Opus 5.6 · high | PLAN (architecture, build plan, skeleton, swarm tickets) and REVIEW (verdict + fix tickets); QA gate; triage | bulk typing |
| 1 Panel lenses | `critic-arpg`, `-skiller`, `-sim`, `-newcomer` | Opus 5.6 · high | one player lens each, read-only, 20 lines | decide |
| 2 Swarm | `builder` (code) · `data-clerk` (rows, text banks, boilerplate) | Sonnet 5.6 · high / haiku | implement one swarm ticket | design |
| 2 Chores | `release-clerk`, `scribe`, `shot-checker` / `test-runner`, `janitor`, `report-digester` | Sonnet 5.6 · medium / haiku | one mechanical job, facts back | fix, decide |

All critics are Opus 5.6 · high (owner decision, 2026-12-20: evaluation and decisions belong to the high tier). The editor
sits on every panel and holds the originality and scope veto; the four lenses add one player view each.

### Model versions (owner decision, 2026-12-21)
"Opus" in this workflow means **Opus 5.6** (`claude-opus-5-6`) and "Sonnet" means **Sonnet 5.6**
(`claude-sonnet-5-6`), for every specialist, critic and swarm or chore executor. The version is pinned in each
agent's frontmatter (`model:` in `.claude/agents/<name>.md`), so:
- Call a named agent with `subagent_type` only. **Do not pass `model` on the Agent call**: a per-call model is an
  alias (`opus`, `sonnet`), it wins over the frontmatter and replaces the pinned version with whatever the alias
  means in that environment.
- An ad-hoc agent (`general-purpose`, `claude`, the fallback of SESSION_PROTOCOL step 3) takes the alias of its tier:
  `model: opus` or `model: sonnet`. Both resolved to 5.6 when checked on 2026-12-21, but aliases move over time: if
  a session has a reason to doubt, ask a one-line agent which model it runs on before sending it real work.
- Haiku executors keep their alias.
- The orchestrator is **Opus 5.6 · high** (owner decision, 2026-12-21; it was Fable 5.2 from 2026-12-20). A lead
  session takes its model where it starts: the `model` of the cloud scheduled tasks (`claude-opus-5-6`), the model
  and effort pickers of a local session, and the frontmatter of `.claude/agents/orchestrator.md` for
  `claude --agent orchestrator`. Change all three together.
- A new model generation is an owner decision: change the IDs in `.claude/agents/*.md` and in this section in one
  PR (`grep -rn "claude-opus-\|claude-sonnet-" .claude/agents`), then check one role and one executor answer.

## Routing
| Task | Agent |
|---|---|
| Spec of a feature, balance decision | `game-designer` (then the critics panel, docs/TEAM.md) |
| Build plan + skeleton + swarm tickets, later the review | the owning role (docs/TEAM.md "Roles") |
| Code from a build plan | `builder` swarm |
| Data rows, text banks, test tables, renames from a full list | `data-clerk` swarm |
| A subtle kernel (migration, hot path, sim core, shader) | the owning role, BUILD ticket, small |
| Gate before release | `qa-tester` when the diff touches state/saves, sim, economy, world gen, server, or is over ~300 lines; otherwise the role's REVIEW is the gate |
| Tests, typecheck, build, simhash, diag | `test-runner` · Shots and what they show: `shot-checker` |
| DEVLOG / ROADMAP / SPRINT / CRITICS / news entry | `scribe` (the orchestrator dictates or approves every news line) |
| Rebase, version, PR, CI, merge, deploy check | `release-clerk` (`scripts/release.mjs`) |
| Worktrees, finished branches | `janitor` (`scripts/wt.mjs`) |
| Open player reports | `report-digester`, then `live-ops` only if something needs analysis |
| "Where is X in the code?" | `Explore` with `model: haiku` |
A fix under ~20 lines that the orchestrator fully understands: do it yourself; a ticket costs more.

## The loop of one feature
1. **Decide (tier 1).** Spec (game designer; panel greenlight for new features). Then a PLAN ticket to the owning
   role, in the feature worktree (`node scripts/wt.mjs add <name>`): it writes `## Build plan` in
   `docs/design/<slug>.md` (files, interfaces and data shapes, behaviour, test scenarios, acceptance), commits the
   skeleton (types, signatures, `it.todo` tests, one worked example per pattern) and returns swarm tickets in waves.
   A plan is ready when a builder could not ask "which way?": the orchestrator reads it with that one question.
2. **Build (tier 2 swarm).** One wave at a time, all its tickets in parallel (one message, several Agent calls), in
   the same worktree. Tickets of a wave share no file; a later wave may depend on an earlier one. Builders do not
   commit. After each wave: `test-runner` (typecheck, affected tests, build), then the orchestrator commits it.
   A HANDBACK question goes to the plan's author (SendMessage keeps its context), the answer is written into the plan,
   the ticket is sent again.
3. **Judge (tier 1).** REVIEW ticket to the plan's author (and `qa-tester` per the routing table; `shot-checker`
   first when it shows on screen): `ACCEPT`, or `CHANGES` as numbered fix tickets. The orchestrator decides which
   fixes are worth it and sends them back to the swarm (same builder via SendMessage when it is still there).
   At most 3 rounds: then the role fixes the remainder itself (BUILD), or the scope is cut and the rest goes to the roadmap.
4. **Release.** `scribe` (notes + the approved teaser), `release-clerk`, deploy check, `janitor`. Critics playtest
   later (docs/TEAM.md).

Slicing rules for swarm tickets: one ticket = 1-3 files and under ~200 new lines; code and its test file together;
shared types and registries (state.ts, item/recipe tables' shapes, event names) are in the skeleton, never in a
ticket; rows and text go to `data-clerk` only when every value is listed or generated by a stated rule with samples.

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
Constraints: <files off limits, budgets, what the panel insisted on> · Acceptance: <tests, shots, numbers>
```
Chore briefs: the inputs listed in the agent's description, nothing else. Every report starts with `DONE` or
`HANDBACK` (roles: their own format). Do not repeat rules the agent definition already carries.

## Verify (a report is not proof)
For planned branches run `node scripts/studio.mjs review reports/wave.json` before release preparation.
Resolve unexpected files, stale decisions and unsupported verdicts with the plan author. Review retries
separately. Ask the scribe to record only durable decisions with evidence, not routine task history.

Before a release the orchestrator checks, cheaply: `git diff --stat origin/main...HEAD` against the tickets' file
lists; the wave's `test-runner` digest (a test that passed only on retry is a bug: ticket it); the reviewer's verdict
quotes real lines; one or two shots Read with its own eyes for anything visible; every news line (at most 90
characters, 0-2 per version, no name, mechanic or number, emoji only from the Windows-10-safe set).
For restore, storage or presentation changes, run `node scripts/qa.mjs` after building (see docs/QUALITY.md).
After each merge, verify the current main SHA with `node scripts/release.mjs deploy`. A pending result is
not a pass. Red main stops everything else until it is green. On a roadmap conflict, preserve both sets of
unrelated changes and ask the responsible role to decide any contradictory edits.

## Escalation
Executor -> its ticket's author -> orchestrator, never sideways and never by guessing. A hand-back carries what was
tried and the verbatim error. Two hand-backs on one ticket mean the plan is wrong: back to the role, not a third try.
A sonnet builder that fails a ticket twice on ability, not ambiguity: the role builds that piece.

## Tokens (measured 2026-12-22; owner request)
Two days of the lead session and its 161 agents, in list prices: writing context to the cache 48 %, reading it back 30 %,
output 22 %. By tier: Opus 90 %, the Sonnet swarm 10 % (77 of the agents). Waking a big agent after its 5-minute cache
had expired: 118 times, 26 M tokens, about 17 % of everything. The instruction files are a small part. So, in order:
1. **Specialists plan and judge, the swarm builds.** A specialist that types the feature itself costs several builders.
   PLAN ends with tickets; the BUILD exception stays small.
2. **A new agent rather than waking a big one.** Within 5 minutes, or for a one-line question: SendMessage. Later, and
   above about 80k tokens: a fresh agent with the file paths, the commit and the defect. Decisions live in the plan
   file, so nothing is lost. An agent does one ticket, not a day.
3. **Small contexts.** Search before reading, read the lines needed, filter every log (`| grep`, `| tail`), at most
   one or two pictures. Roles compact at 200k (`autoCompactWindow`), executors do not load CLAUDE.md (`omitClaudeMd`).
4. **The cheapest tier that can do it.** `Explore` always with `model: haiku`; tests, shots and paperwork go to the chores.
5. **Do not break the lead's cache**: no change of model or effort, no MCP server added in mid-session.
6. **Short briefs, short reports**: common rules in one file that the brief names; reports under 120 words.
Measure again with `python -I scripts/usage.py <session folder> [since]` after a week and correct this section.
Facts: code.claude.com/docs/en/ memory, sub-agents, prompt-caching, costs.

## Sizing and budget
- Owner's PC (local): as many agents as there is independent work (owner, 2026-12-22: "prends plus d'agents"), but at
  most 2 heavy commands at once for all of them (tests, builds, benches, shots: one shared low-priority queue) and one
  browser. Never the full suite, never port 8787.
- Cloud: 2 feature swarms, up to 8 swarm agents, 3 tier-1 agents; time box in docs/SESSION_PROTOCOL.md.
- Tier 1 is called for decisions only: one PLAN and one REVIEW per feature is the norm. Batch small polish items
  into one PLAN. Panel: editor + 2 lenses, in parallel, only when docs/TEAM.md says it sits.
- The orchestrator keeps its own context small: agents return digests; it reads diffs by `--stat` first; it does not
  open logs, PNG sets or whole source files that an executor can summarise.
- Git: every branch is cut from origin/main (`wt.mjs add`); never build on unmerged sibling work; cherry-pick only
  your own commits. Releases are serial: one `release-clerk` at a time.

**Tests before a release (2026-12-23).** `scripts/release.mjs prepare` runs the affected tests on this computer only up to 120 files; above that it is nearly the whole suite, and the pull request's six machines run all of it before the merge. Builders and testers still run the named tests of what they touched.
