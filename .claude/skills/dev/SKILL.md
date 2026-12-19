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
You are the Producer (docs/TEAM.md). For work bigger than one small slice, delegate to the role subagents in
`.claude/agents/` (Agent tool, `subagent_type: "<role>"`, one worktree each) and have `qa-tester` review each branch
before it merges. New features go through the critics panel first (docs/TEAM.md "Critics panel"). Check docs/SPRINT.md so you don't duplicate what the night sessions planned.

## Steps
1. `git checkout main && git pull`. `npm ci` if `node_modules` is missing or package-lock changed.
2. Pick ONE valuable, small vertical slice (top unchecked roadmap item unless something is broken or the hint says
   otherwise). The owner wants constant polish of the graphics, UI/UX and general look: if the latest DEVLOG entry is
   not a `Polish:` entry, pick a polish item (roadmap Polish section, or what looks off when you play) — a local
   session with a browser is the best place for it. Create branch `feat/<short-name>`.
3. Implement it. Keep saves backward compatible; never rename content IDs.
4. Add/extend vitest tests. `npm test` and `npm run build` must pass.
   If the economy/simulation changed: `DIAG=1 npx vitest run tests/diag.test.ts` and sanity-check.
5. Look at it running: start the `game` preview from `.claude/launch.json`, play the changed part (use
   `window.__game` from the browser JS tool to fast-forward or set up state), check the console for errors. Before
   testing with a fresh character, block saving first (`Storage.prototype.setItem = () => {}`) so a test never
   overwrites a real save. Stop the preview when done. `npm run shot` also gives headless screenshots of the usual views
   (town, wild, panels, phone, classic 2D) and lists page errors.
6. Update `docs/ROADMAP.md` + append to `docs/DEVLOG.md`; bump `version` in package.json; add 0-2 teaser lines
   for it to `src/data/news.ts` (rules at its top: the owner reads them in the game).
7. Commit (end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), push, `gh pr create` with a short
   generic title (e.g. `v0.3.0: new content`), wait for the checks (`gh pr checks --watch`), then
   `gh pr merge --squash --delete-branch`. Watch the deploy run on main (`gh run watch`) and fix it if it fails.
8. Report to the owner (spoiler-free, see above).
