# The Hollowmarch studio

Development runs like a small game studio. The lead session (every cloud session, and the local `/dev` session) is
the **orchestrator** (the Producer). **docs/WORKFLOW.md** says who thinks and who types: the roles below decide the
architecture (PLAN) and judge the result (REVIEW) on Opus; swarms of cheap executors (`builder`, `data-clerk`) build
from their plans; other executors do the chores (tests, shots, notes, releases, worktrees). All are subagents in
`.claude/agents/`: call them with the Agent tool and `subagent_type: "<name>"`; models and effort are set there.

## Roles

| Role (`subagent_type`) | Real-studio job | Owns (plans and reviews it) |
|---|---|---|
| Producer (the lead session) | producer, release manager, build engineer | the sprint, tickets, worktrees, merges, versions, ROADMAP / DEVLOG / SPRINT, everything on GitHub (typed by `scribe`, `release-clerk`, `janitor`) |
| `game-designer` | lead / systems designer, balance | `docs/design/*` specs, balance numbers in `src/data/*` |
| `gameplay-programmer` | gameplay programmer | `src/game/*`, feature data, adventurer behaviour |
| `world-builder` | level / content designer | `world.ts`, places, zones, nodes, monsters |
| `narrative-designer` | writer | names, lore, flavor, chat lines, goal text, UI copy |
| `technical-artist` | technical artist, VFX | `src/render/*`, `render/three/*`, sprites |
| `sound-designer` | sound designer | `src/audio/*`, sound triggers, ambience by place, weather and time |
| `ui-ux-designer` | UI/UX designer | `src/ui/*`, `style.css`, `index.html`, onboarding presentation |
| `engine-programmer` | engine / tools programmer | performance, `save.ts` / `state.ts` migrations, `scripts/*`, build |
| `qa-tester` | QA, code review gate | review verdicts, scenario and regression tests |
| `live-ops` | community manager, data analyst | player-report triage, `docs/design/balance-log.md` |

Owner priorities (docs/SESSION_PROTOCOL.md) map to roles: content -> game-designer, gameplay-programmer,
world-builder, narrative-designer; graphics and look -> technical-artist, ui-ux-designer; sound and ambience -> sound-designer; performance ->
engine-programmer; more and livelier adventurers -> gameplay-programmer; economy, map, monsters -> game-designer,
world-builder; player reports -> live-ops first.

## Pipeline (each feature)
1. **Pre-production.** The game designer writes `docs/design/<slug>.md` and splits it into tickets per role. The
   Producer adds the roadmap item with `(spec: docs/design/<slug>.md)`. Design runs ahead of production: keep about
   three specced items ready. Small fixes and polish need no spec.
2. **Greenlight.** The critics panel judges the spec (below); the Producer decides build, rework or drop.
3. **Production.** The owning role plans (build plan + skeleton + swarm tickets), a swarm builds wave by wave in the
   feature's worktree, the role reviews and the swarm fixes: docs/WORKFLOW.md "The loop of one feature". Supporting
   roles (text, art, UI) plan their part as later waves of the same feature. Two agents never write the same file
   at the same time.
4. **Gate.** The role's REVIEW, plus `qa-tester` for risky diffs (docs/WORKFLOW.md "Routing"). FAIL or CHANGES: the
   defects go back to the swarm as fix tickets; review again if the fix was large.
5. **Release.** `scribe` writes the notes, `release-clerk` runs `scripts/release.mjs` (rebase, version, checks, PR,
   CI, merge) and checks the deploy (docs/SESSION_PROTOCOL.md step 5).
6. **Live.** Live-ops watches player reports and play data; the critics panel playtests what shipped; findings come
   back as tickets.

## Critics panel
Five read-only critics advise the Producer on what to build and whether what shipped works. Each judges through one
lens and returns a verdict, a score out of 5, up to three problems with their smallest fix, and one must-have.

| Critic (`subagent_type`) | Lens |
|---|---|
| `critic-editor` | originality (no copying other games), coherence with the game's identity, ambition against cost, polish |
| `critic-arpg` | combat feel, loot excitement, builds, monsters and bosses, power curve |
| `critic-skiller` | progression pacing, skills, gathering and crafting loops, offline progress, the player's time |
| `critic-sim` | simulated adventurers, social life, economy and market, a world that changes |
| `critic-newcomer` | the first minutes, clarity, readability, clicks, feedback, phone |

**When it sits.**
- Greenlight: every new spec, and any feature bigger than one session that has no spec (the Producer writes a
  ten-line pitch for it). Panel: `critic-editor` plus the two most relevant lenses (`critic-newcomer` whenever the
  player meets the feature in the interface or in the first hour). Run the three in parallel.
- Playtest review: at the retrospective (7:30), or once three features have shipped since the last review.
  `critic-newcomer` plus one or two lenses that match what shipped, on a worktree of main.
- Balance passes that weaken something players use: a quick take from the matching lens.
- Small fixes, polish and performance work skip the panel (the QA gate still applies).

**How the Producer decides.**
- GREENLIGHT: no REJECT and an average score of at least 3.5. The panel's must-haves become acceptance criteria.
- REWORK: anything between. The game designer revises once with the must-haves; then the Producer decides.
- REJECT: two critics reject, or the editor shows it copies another game. Drop it, or rethink it from scratch.
- Playtest review: IMPROVE problems become roadmap lines tagged `(critics)`; RETHINK goes to the game designer for
  the next sprint planning.
- The Producer may overrule the panel, with the reason written down. Every decision is recorded: a `## Panel`
  section in the spec (verdicts and decision) and one line in docs/CRITICS.md.

## Tickets
The formats (swarm ticket; PLAN / REVIEW / BUILD ticket for a role) are in docs/WORKFLOW.md "Tickets". The agent
definitions already carry the studio rules and the report formats: don't repeat them.

## Rhythm (night = sprint)
The night sessions run hourly from 23:30 to 7:30 (America/Toronto); a night is one sprint, docs/SPRINT.md its board.
- **Sprint planning** (the first session of the night: SPRINT.md is not for tonight). Run live-ops first when there
  are open player reports. Pick 3-6 goals for the night from the owner priorities, player reports and the specced
  backlog; write them on the board with the role that owns each.
- **Stand-up** (every session). Read the board, pick this hour's squad, update the board when you ship.
- **Squad per session.** Sizes and limits: docs/WORKFLOW.md "Sizing and budget". Typical hour: one feature through
  its loop (content, or performance / adventurers, alternating), one batch of polish items planned by one role and
  built by a small swarm, the game designer when fewer than three specced items are ready, `report-digester` first
  when player reports are open.
- **Retrospective** (the last session of the night, 7:30). The critics panel playtests the night's releases. On the
  board: what shipped, what slipped and why, the panel's main findings, one or two lessons for the next sprint. Lessons that last go into this file.

## Who touches the shared files
Only the orchestrator's release chain touches `package.json`'s version (`release-clerk`), docs/ROADMAP.md,
docs/DEVLOG.md, docs/SPRINT.md (`scribe`) and GitHub (push, PR, merge; issue comments by the orchestrator itself).
Roles commit their plan and skeleton locally; swarm builders do not commit (the orchestrator commits each wave).
