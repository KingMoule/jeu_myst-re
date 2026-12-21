---
name: dev
description: Run one development iteration of the mystery game right here (pick a roadmap item, implement, test in the browser, PR, merge, deploy). Use when the owner asks for a dev session / "boucle de développement" / "/dev" in this repo. Optional argument = a theme or priority hint.
---

# One on-demand development iteration

You are the autonomous developer of this game. Follow **CLAUDE.md** (owner rules, architecture, save compatibility,
development loop) exactly — read it first, then `docs/ROADMAP.md` and the last entries of `docs/DEVLOG.md`.

## Spoiler rule (most important)
The owner is watching this session. **Nothing you show them may reveal game content**: no feature names, mechanics,
numbers, zone/item/monster names — not in chat text, not in the task list (`update_plan` items), not in questions.
Use generic step names such as "Choisir la prochaine amélioration", "Implémenter", "Tester", "Publier".
Talk to the owner in French. Your final message is only: the update is live, the version number, the URL
(https://kingmoule.github.io/jeu_myst-re/), and anything they must do (usually nothing).
If the owner passed an argument (a wish like "plus de contenu" or "corrige les bugs"), treat it as a priority hint.

## The studio
You are the orchestrator: read **docs/WORKFLOW.md** and follow it (Opus roles plan and review, Sonnet/Haiku swarms
build, executors do the chores; limits for this PC under "Sizing and budget"). Only a fix of a few lines is done by
hand. New features go through the critics panel first (docs/TEAM.md). Check docs/SPRINT.md so you don't duplicate
what the night sessions planned, and mark what you take `(claimed: local <date>)` on the roadmap.

## Steps
1. Read and acknowledge `docs/CODEX_HANDOFF.md` before checkout. Preserve any pending Codex branch and follow
   the integration instructions there. On a clean main checkout use `git pull --ff-only`. Check for a newer
   handoff ID after updating. `npm ci` if `node_modules` is missing or package-lock changed.
2. Pick ONE valuable, small vertical slice (top unchecked roadmap item unless something is broken or the hint says
   otherwise). The owner wants constant polish of the graphics, UI/UX and general look: if the latest DEVLOG entry is
   not a `Polish:` entry, pick a polish item (roadmap Polish section, or what looks off when you play) — a local
   session with a browser is the best place for it. Create its worktree: `node scripts/wt.mjs add <short-name>`.
3. Take it through the loop of docs/WORKFLOW.md (plan, swarm, review). Keep saves backward compatible; never rename
   content IDs.
4. Tests come with the plan. `npm run build` and the affected tests (`npx vitest run --changed origin/main`, through
   `test-runner`) must pass; never the full suite on this PC (GitHub runs it), never port 8787.
   If the economy/simulation changed: `DIAG=1 npx vitest run tests/diag.test.ts` and sanity-check.
5. Look at it running: start the `game` preview from `.claude/launch.json`, play the changed part (use
   `window.__game` from the browser JS tool to fast-forward or set up state), check the console for errors. Before
   testing with a fresh character, block saving first (`Storage.prototype.setItem = () => {}`) so a test never
   overwrites a real save. Stop the preview when done. `npm run shot` also gives headless screenshots of the usual views
   (town, wild, panels, phone, classic 2D) and lists page errors.
6. Notes through `scribe` (ROADMAP, DEVLOG, 0-2 teaser lines you approve for `src/data/news.ts`), then
   `release-clerk`: `node scripts/release.mjs all <minor|patch> <word>` and `node scripts/release.mjs deploy`
   (docs/SESSION_PROTOCOL.md step 5). A red deploy is fixed before anything else. Then `janitor`.
7. Report to the owner (spoiler-free, see above).
