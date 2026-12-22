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
   latest commit message is `chore: session end`, or its **current commit** matches a closed PR head
   (`gh api "repos/kingmoule/jeu_myst-re/pulls?state=closed&head=KingMoule:<branch>" --jq '.[].head.sha'`
   contains `git rev-parse origin/<branch>`). A branch name alone may have been reused.
4. Age is not evidence of abandonment. Leave unfamiliar branches, work in progress, and open PRs intact.
   Check the actual head SHA against merged PRs before any cleanup. Record uncertain cases for the orchestrator.
5. Claim the slot: create your first branch, `git commit --allow-empty -m "chore: session start"`, push it now.

## 1. Orient (keep it short)
- Read and acknowledge `docs/CODEX_HANDOFF.md` internally per docs/WORKFLOW.md before assigning work.
- Use the local studio digest and the plan/review steps of docs/STUDIO.md for parallel tickets after the guard.
- Read CLAUDE.md, docs/WORKFLOW.md, docs/TEAM.md, docs/SPRINT.md, the top of docs/ROADMAP.md, the last 3 entries of
  docs/DEVLOG.md. `npm ci`. Main's health: `node scripts/release.mjs deploy --wait 0` (the full suite runs on GitHub;
  do not run `npm test` here). Open player reports: `report-digester`.
- Look at the game: `shot-checker` on main (see "Visual QA"), then Read one or two PNGs yourself. What looks broken,
  ugly or confusing feeds the Polish lane.
- If main is red (tests, build or the last deploy run failed), fixing it is the first job.

## 2. Plan
- SINGLE: the top unchecked roadmap item, or a more valuable fix/feature. If the latest docs/DEVLOG.md entry is not
  a `Polish:` entry, make this session's item a Polish item instead (so polish ships at least every other session).
- NIGHT: you are the orchestrator (docs/WORKFLOW.md; the Producer of docs/TEAM.md). Sprint planning if docs/SPRINT.md is not for tonight,
  stand-up otherwise, retrospective at the 7:30 session. Pick this hour's work from the board: one or two features to
  take through the plan / swarm / review loop, plus one QA item and one Polish item (below). Prefer meaningful
  additions that make the game deeper and more fun (new systems, zones, skills, bosses, crafting tiers, events, richer
  simulated players, better feel/juice/UX) over tiny tweaks, but every PR must be complete and tested.
- Nobody playtests the game but you: the QA item hunts bugs and regressions in recently merged code. It writes
  scenario tests that drive `Game`/`Sim` headlessly (new player flow, combat, gathering, crafting, market, save/load,
  offline catch-up, long simulations) and fixes what it finds.

### Owner priorities (2026-12-14, standing until the owner changes them)
Use the nightly schedule in CLAUDE.md. On-demand sessions use the same priorities.
Spread each session's items over them, and say in the DEVLOG which one each item serves:
1. **Content and features**: new systems, zones, skills, items, events, bosses (horizontal first).
2. **Graphics and the general look**: the Polish lane below.
3. **Performance / FPS**: measure before and after (per-frame cost of `Game.update`, `Sim` and `Renderer.render`;
   sim tick budgets in tests). Cut draw calls, allocations and per-frame work in the 3D view; spatial hashing;
   cheaper offline catch-up. Never trade away correctness or the look.
4. **More simulated adventurers, interacting more with the game**: more of them online, doing more with the map, the
   monsters and the economy (hunting together, clearing camps, escorting, defending, exploring, trading, reacting to
   the player and to events). Grow the population only as fast as performance (3) and the economy (diag) allow.
5. **Economy, map and monsters**: deeper economy loops, a larger and more varied world, more monster kinds and
   behaviours.
Owner decision (2026-12-16): **a server on a computer at home**, and a **fresh start much bigger** (directions in
docs/SERVER.md: ~100x the map and the adventurers, density around players, adventurers paced on the real players, a
map of regions instead of rings). This program (roadmap: FIRST item, Scale 3, Home server, Realm 2.0) gets one or two
builders in every session.
Owner decision (2026-12-16, evening): the server is **first tested on the owner's current PC**, then **moved to a
dedicated computer** shared with a few other things: S1 must be portable, start and stop on demand while testing,
and come with a move procedure (docs/SERVER.md "Two machines").
Owner request (2026-12-18): **link the game's systems and loops to each other** (every new feature should feed and
draw on other loops: gathering, crafting, trade, combat, the croft...), and for adventurers **much more chat** (more
lines, more variety, conversations; still only from real sim events, capped per area) and **a party system that
really works for the player**. The "now" items for these (roadmap top) come before other content picks.
Owner request (2026-12-16, later): **keep adding content at every stage of the game** and **keep improving graphics,
sound, FPS, ambience and UI**, with the role teams. So every session also ships: one content item (rotate the stage
it serves: the first hour, the middle levels, the late game; say which in the DEVLOG) and one polish item (rotate
graphics, sound and ambience (sound-designer), FPS, UI). New content must fit the
coming world: data-driven and placeable in any region; skip additions tied to today's ring layout of the 200x200 map.
The solo GitHub Pages game must keep working at every step.
Owner feedback (2026-12-14, evening): **the water needs reworking** (the local session takes the 3D water look; cloud
sessions: leave water shaders/meshes to it unless a roadmap item says otherwise), and **add content everywhere**: the
first minutes of play (onboarding, the early areas and goals), skills (new ones and deeper existing ones), the map
(new places, landmarks, secrets), and new mechanics. Weight priority 1 (content) higher than before in every session.
NIGHT mode: every session includes at least one item from 3 or 4 (alternate them), plus QA and Polish.
A local `/dev` session may run at the same time (it usually takes the graphics/FPS work that needs a real browser):
rebase before merging; version and docs conflicts are expected and easy.
Claims: a roadmap item starting with `(claimed: local <date>)` is being built by the local session or its subagents.
Skip it (pick another item) unless the claim is more than 24 hours old; the local session removes the mark when it
ships. Two sessions doing the same item cost the owner's plan twice (it happened with Perf 3e).

### Polish lane (owner request, 2026-12-14: constant improvement of the graphics, the UI/UX and the general look)
- Every session ships polish. Graphics: 3D models, lighting, materials, effects, animation, camera feel. UI/UX: panel
  layout, readability, typography, icons, tooltips, feedback on actions, onboarding, flows that take too many clicks,
  mobile. Feel: juice, transitions, sound.
- Sources: the roadmap's Polish section, and what you see in the shots. Fix one thing well, or a few small ones.
- Refine, don't restyle wholesale: the owner likes the game's general look. English text, no new runtime deps.
- Take shots before and after (`npm run shot`, `--eval` to stage the scene) and Read them; no page errors; the
  classic 2D (`classic-2d.png`) and phone (`mobile.png`) views must still look right.
- Its DEVLOG entry title starts with `Polish:`.

### Visual QA (`npm run shot`)
- Headless Chromium screenshots of a fresh character (fresh profile: no save is touched) into `shots/`: `town`,
  `wild`, `panel-*` (character, bags, skills, realm), `mobile`, `classic-2d`, plus `custom` with
  `--eval "<js>"` (stage anything through `window.__game` / `window.__renderer`). `--views town,wild` limits the set.
  It also prints page errors: any error there is a bug to fix (a throwing frame once froze the game).
- First run in a fresh environment: if no Chromium is found, `npx playwright-core install --with-deps chromium`. If
  that is impossible here, carry on with tests only and say so in the DEVLOG entry.

## 3. The team (NIGHT mode; optional in SINGLE)
- Follow docs/WORKFLOW.md: roles (Opus) plan and review, swarms of `builder` / `data-clerk` build, chore executors
  test, shoot, write notes, release and clean up. Run the tickets of a wave **in parallel** (several Agent calls in
  one message). If an agent type is not available here, use a general-purpose agent with the alias of the
  definition's model family (`opus` or `sonnet`, docs/WORKFLOW.md "Model versions") and start its prompt with
  "Read .claude/agents/<name>.md and act as that agent."
- One worktree per feature: `node scripts/wt.mjs add <name>` (from origin/main, on `feat/<name>`).
- The critics panel (docs/TEAM.md "Critics panel") greenlights new features before they are planned and playtests
  the night's releases at the retrospective; follow its decision rules and record each decision.
- You own every decision, the verification (docs/WORKFLOW.md "Verify"), conflict resolution that needs judgment, and
  any comment or closing on GitHub issues (spoiler-free: the reporter is the owner).

## 4. Heartbeat
Push progress to at least one of your `feat/*` branches every 20 minutes or less (a WIP commit is fine; PRs are
squash-merged), so other sessions' guards see you are alive.

## 5. Ship (one PR per item, merged one at a time)
For each finished item:
1. Notes (`scribe`, on the branch, with `vNEXT` for the version): a docs/DEVLOG.md entry, docs/ROADMAP.md check-offs
   and new ideas, and 0-2 teaser lines in `src/data/news.ts` that you dictate or approve (rules at its top: hint at
   the kind and the area of the change, never mechanics, numbers or names; at most 90 characters; tech-only releases
   get the generic line or nothing). The owner reads these in the game: they are the only window into development
   they want.
2. Economy or sim touched: `test-runner` runs the diag and simhash; sanity-check prices and gold flows.
3. Release (`release-clerk`, one at a time): `node scripts/release.mjs all <minor|patch|none> <word>` rebases on
   origin/main (only news and DEVLOG have automatic resolutions, roadmap conflicts go back to the orchestrator), sets the version
   (minor for features, patch for fixes), names the vNEXT entries, runs typecheck + affected tests + build, commits,
   pushes, opens a PR with a generic title (`v0.5.0: content`), **waits for the PR's checks** (the full suite; main
   is not protected, so nothing else gates the merge), squash-merges and deletes the branch. Exit codes: top of the script.
   Several branches ready: `prepare` then `land --wait 0` on each (opens the PR, exits 5 while CI runs), then `land`
   again in order. If main moved, the script prepares again and waits for the new revision's build.
   If PRs cannot be opened or merged, keep the branch and hand it back with the error. Never bypass the checks.
4. `node scripts/release.mjs deploy`: the run on main must be green. If not, fixing it is the next job, before
   any other release. A test that fails only under load or by the clock is a bug: fix the test, never retry it away.
Never force-push main. Never leave main broken. Remove worktrees when done (`janitor`, `node scripts/wt.mjs rm`).
For merged branches the release script attempts deletion against the exact checked SHA. If it fails, leave the
branch for review. End the session with step 7. Keep the claim branch marker visible for the next guard.

## 6. Time box (NIGHT)
Start no new item after ~40 minutes. At ~55 minutes record any pending PR, revision and next check in the
sprint notes. Preserve unfinished work and hand it over. A smaller finished feature beats a big half-done one.

## 7. Final message
Last git action: push an empty `chore: session end` commit to your claim branch (or merge it in a PR whose last
commit is that), so the next session's guard does not wait on you.

Update docs/SPRINT.md with what shipped (in the PR of your last item, or a small docs PR).

A short summary: versions shipped.
