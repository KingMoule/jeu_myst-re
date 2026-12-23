@AGENTS.md

# Claude Code only

## Session start
After the cloud concurrency guard, before switching branches or assigning work, read
`docs/CODEX_HANDOFF.md` and follow its acknowledgement step. Keep it internal. Repeat on the
updated checkout if the handoff ID changed. See `docs/WORKFLOW.md` for the studio rules.

## Development loop (each session)
1. Fetch origin. Fast-forward only on a clean main checkout. **Player reports first:** `npx vite-node scripts/report.ts` lists open GitHub issues labelled
   `player-report` (sent from the in-game 🐞 button / Settings); `npx vite-node scripts/report.ts <n>` decodes one's game
   data into a digest (errors, gear, time split, xp/h, kills, deaths, economy). Fix bugs before anything else; use
   balance reports and `npx vite-node scripts/balance.ts [days] [seed]` (simulated adventurers) for tuning. Close a
   fixed issue with a spoiler-free comment ("Fixed in vX.Y.Z"). Then read `docs/ROADMAP.md` (pick the top unchecked item, or the most valuable small one) and the latest
   entries of `docs/DEVLOG.md`.
2. Create a branch `feat/<short-name>`. Implement a small vertical slice. Keep it fun, readable, original.
3. `npm run build` must pass, and the tests your change touches: `npx vitest run --changed origin/main` (add the
   scenario tests of the systems you touched). The full `npm test` runs on GitHub for every PR and gates the merge, so
   do not run it again on the owner's PC (several agents at once pinned it at 100% CPU, 2026-12-19). Never bump
   package.json by hand before testing: a changed package.json makes `--changed` run every file (the release script bumps after). For gameplay/visual changes, look at the game: the dev server in the
   browser (preview tools) locally, or `npm run shot` (headless screenshots into `shots/`, then Read the PNGs) —
   check for console/page errors.
   Every session also ships polish (graphics, UI/UX, general look): see "Polish lane" in docs/SESSION_PROTOCOL.md.
4. If the economy changed, run `DIAG=1 npx vitest run tests/diag.test.ts` and sanity-check prices/gold flows.
5. Update `docs/ROADMAP.md` (check off / add ideas) and append a short entry to `docs/DEVLOG.md`.
6. Leave the version bump to the release script (minor for features, patch for fixes). Add 0-2 teaser lines for it to
   `src/data/news.ts` (the owner reads them in the game after an update; rules at the top of that file).
7. Release with `node scripts/release.mjs all <minor|patch> <word>` (steps 6's version and the `vNEXT` entries are
   set by it; it rebases, checks, opens the PR with a generic title, waits for CI, squash-merges), then
   `node scripts/release.mjs deploy` to see the deploy workflow publish it.
8. Never break the live game: if unsure, keep the change behind a small flag or leave it for next session.

## Ways a dev iteration starts
- Recurring cloud scheduled task "Mystery game - nightly dev sessions": every hour at :30 from 23:30 to 7:30
  (America/Toronto), NIGHT mode (2026-12-15: the owner asked for nights only again after a 24/7 period).
- `/dev [hint]` in a local session in this folder — `.claude/skills/dev/SKILL.md` (local, can test in the browser).
- `/dev-cloud` — starts the cloud scheduled task immediately (`.claude/skills/dev-cloud/SKILL.md`).
Cloud sessions follow `docs/SESSION_PROTOCOL.md` (concurrency guard, SINGLE/NIGHT modes, parallel subagents).
The work is split like a game studio in three tiers (owner decisions, 2026-12-15 and 2026-12-20; `docs/WORKFLOW.md`):
the lead session is the orchestrator (Opus 5.6, high effort; owner decision 2026-12-21, Fable 5.2 before); the role subagents in `.claude/agents/` (game designer, gameplay
programmer, world builder, narrative designer, technical artist, UI/UX designer, sound designer, engine programmer,
QA tester, live-ops; Opus 5.6, high effort) decide the architecture and judge the result, with a critics panel
(`critic-*`); swarms of Sonnet 5.6 / Haiku executors (`builder`, `data-clerk`) build from their plans and others do the
chores (`test-runner`, `shot-checker`, `scribe`, `release-clerk`, `janitor`, `report-digester`). Roles and pipeline:
`docs/TEAM.md`; the night's board is `docs/SPRINT.md`, feature specs live in `docs/design/`.
All of them follow the loop above and must stay spoiler-free toward the owner.
