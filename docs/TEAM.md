# The Hollowmarch studio

Development runs like a small game studio. The lead session (every cloud session, and the local `/dev` session) is
the **Producer**. The other roles are subagents defined in `.claude/agents/`: call them with the Agent tool and
`subagent_type: "<role>"`. Each one knows its job and the studio rules; your ticket only has to say what to do.

## Roles

| Role (`subagent_type`) | Real-studio job | Owns | Model |
|---|---|---|---|
| Producer (the lead session) | producer, release manager, build engineer | the sprint, tickets, worktrees, merges, versions, ROADMAP / DEVLOG / SPRINT, everything on GitHub | session |
| `game-designer` | lead / systems designer, balance | `docs/design/*` specs, balance numbers in `src/data/*` | inherit |
| `gameplay-programmer` | gameplay programmer | `src/game/*`, feature data, adventurer behaviour | inherit |
| `world-builder` | level / content designer | `world.ts`, places, zones, nodes, monsters | inherit |
| `narrative-designer` | writer | names, lore, flavor, chat lines, goal text, UI copy | sonnet |
| `technical-artist` | technical artist, VFX | `src/render/*`, `render/three/*`, sprites | inherit |
| `sound-designer` | sound designer | `src/audio/*`, sound triggers, ambience by place, weather and time | inherit |
| `ui-ux-designer` | UI/UX designer | `src/ui/*`, `style.css`, `index.html`, onboarding presentation | inherit |
| `engine-programmer` | engine / tools programmer | performance, `save.ts` / `state.ts` migrations, `scripts/*`, build | inherit |
| `qa-tester` | QA, code review gate | review verdicts, scenario and regression tests | sonnet |
| `live-ops` | community manager, data analyst | player-report triage, `docs/design/balance-log.md` | sonnet |

Owner priorities (docs/SESSION_PROTOCOL.md) map to roles: content -> game-designer, gameplay-programmer,
world-builder, narrative-designer; graphics and look -> technical-artist, ui-ux-designer; sound and ambience -> sound-designer; performance ->
engine-programmer; more and livelier adventurers -> gameplay-programmer; economy, map, monsters -> game-designer,
world-builder; player reports -> live-ops first.

## Pipeline (each feature)
1. **Pre-production.** The game designer writes `docs/design/<slug>.md` and splits it into tickets per role. The
   Producer adds the roadmap item with `(spec: docs/design/<slug>.md)`. Design runs ahead of production: keep about
   three specced items ready. Small fixes and polish need no spec.
2. **Greenlight.** The critics panel judges the spec (below); the Producer decides build, rework or drop.
3. **Production.** One lead builder per feature, in its own worktree and branch. Supporting roles on the same feature
   (text, art, UI) work after the lead, on the same branch, or as their own follow-up ticket. Two agents never write
   the same files at the same time.
4. **QA gate.** Before any merge, `qa-tester` reviews the branch. FAIL: send the defects back to the builder
   (SendMessage to the same agent keeps its context), or fix small ones yourself; review again if the fix was large.
5. **Release.** The Producer rebases, bumps the version, writes ROADMAP and DEVLOG, opens the PR, merges, checks the
   deploy (docs/SESSION_PROTOCOL.md step 5).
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

## A ticket (the Agent prompt)
```
Ticket <night>-<n> · <role> · <short title>
Goal: <what and why, 2-4 lines> (spec: docs/design/<slug>.md, if any)
Worktree: ../wt-<name> on branch feat/<name>
Files: you may touch <...>; do not touch <...> (another ticket owns them tonight)
Acceptance: <tests, shots, numbers that prove it>
```
The role's own definition already carries the studio rules and the report format: don't repeat them.

## Rhythm (night = sprint)
The night sessions run hourly from 23:30 to 7:30 (America/Toronto); a night is one sprint, docs/SPRINT.md its board.
- **Sprint planning** (the first session of the night: SPRINT.md is not for tonight). Run live-ops first when there
  are open player reports. Pick 3-6 goals for the night from the owner priorities, player reports and the specced
  backlog; write them on the board with the role that owns each.
- **Stand-up** (every session). Read the board, pick this hour's squad, update the board when you ship.
- **Squad per session.** At most 4 agents at once and about 6 agent runs per session, the QA reviews included.
  Typical squad: one content build, one performance or adventurer build (alternate), one polish build (art or UI),
  QA reviews for each, plus the game designer when fewer than three specced items are ready, plus live-ops when new
  player reports arrived. A critics panel (three read-only critics in parallel) counts as one run.
- **Retrospective** (the last session of the night, 7:30). The critics panel playtests the night's releases. On the
  board: what shipped, what slipped and why, the panel's main findings, one or two lessons for the next sprint. Lessons that last go into this file.

## Who touches the shared files
Only the Producer edits `package.json`'s version, docs/ROADMAP.md, docs/DEVLOG.md and docs/SPRINT.md, and does
anything on GitHub (push, PR, merge, issue comments). Agents commit locally in their worktree and report.
