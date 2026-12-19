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
   latest commit message is `chore: session end`, or the branch is the head of a merged/closed PR
   (`gh api "repos/kingmoule/jeu_myst-re/pulls?state=closed&head=KingMoule:<branch>" --jq length` > 0). The cloud
   proxy may refuse remote branch deletion, so finished branches can linger.
4. Older `origin/feat/*` branches are leftovers of a dead session: if the work is valuable and nearly done, finish and
   merge it; otherwise delete it (see "Deleting a remote branch" in step 5).
5. Claim the slot: create your first branch, `git commit --allow-empty -m "chore: session start"`, push it now.

## 1. Orient (keep it short)
- Read CLAUDE.md, docs/TEAM.md, docs/SPRINT.md, docs/ROADMAP.md, the last 3 entries of docs/DEVLOG.md. `npm ci`,
  then `npm test`.
- Look at the game: `npm run shot` (see "Visual QA") and Read a few of the PNGs. Note what looks broken, ugly or
  confusing: it feeds the Polish lane.
- If main is red (tests, build or the last deploy run failed), fixing it is the first job.

## 2. Plan
- SINGLE: the top unchecked roadmap item, or a more valuable fix/feature. If the latest docs/DEVLOG.md entry is not
  a `Polish:` entry, make this session's item a Polish item instead (so polish ships at least every other session).
- NIGHT: you are the Producer of the studio (docs/TEAM.md). Sprint planning if docs/SPRINT.md is not for tonight,
  stand-up otherwise, retrospective at the 7:30 session. Pick this hour's squad from the board: 2-4 independent items
  that touch mostly different files, plus one QA item and one Polish item (below). Prefer meaningful
  additions that make the game deeper and more fun (new systems, zones, skills, bosses, crafting tiers, events, richer
  simulated players, better feel/juice/UX) over tiny tweaks, but every PR must be complete and tested.
- Nobody playtests the game but you: the QA item hunts bugs and regressions in recently merged code. It writes
  scenario tests that drive `Game`/`Sim` headlessly (new player flow, combat, gathering, crafting, market, save/load,
  offline catch-up, long simulations) and fixes what it finds.

### Owner priorities (2026-12-14, standing until the owner changes them)
The owner asked for non-stop development (cloud sessions now run every hour, around the clock) across all of these.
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
- The roles are defined in `.claude/agents/` and described in docs/TEAM.md (who owns what, the pipeline, the ticket
  format, the squad size). Call each with the Agent tool and `subagent_type: "<role>"`; run builders **in parallel**
  (several Agent calls in one message). If a role is not available as a subagent type, use a general-purpose agent and
  start its prompt with "Read .claude/agents/<role>.md and act as that role."
- Give each builder its own worktree: `git worktree add ../wt-<name> -b feat/<name> origin/main && (cd ../wt-<name> &&
  npm ci)`. The ticket (docs/TEAM.md "A ticket") names it; the role definition already carries the studio rules.
- Every branch passes a `qa-tester` review before it merges. Live-ops triages player reports when there are new ones.
- The critics panel (`critic-*`, docs/TEAM.md "Critics panel") greenlights new features before they are built and
  playtests the night's releases at the retrospective; follow its decision rules and record each decision.
- You, the Producer, own all remote git operations, version bumps, ROADMAP/DEVLOG/SPRINT, conflict resolution,
  merges, and any comment or closing on GitHub issues (spoiler-free: the reporter is the owner).

## 4. Heartbeat
Push progress to at least one of your `feat/*` branches every 20 minutes or less (a WIP commit is fine; PRs are
squash-merged), so other sessions' guards see you are alive.

## 5. Ship (one PR per item, merged one at a time)
For each finished item:
1. Rebase its branch on the latest `origin/main`; resolve conflicts.
2. Bump `version` in package.json (minor for features, patch for fixes), append a dated docs/DEVLOG.md entry, update
   docs/ROADMAP.md (check off, add new ideas). Add 0-2 teaser lines to `src/data/news.ts` for the new version (rules
   at its top: hint at the kind and the area of the change, never mechanics, numbers or names; at most 90 characters;
   tech-only releases get the generic line or nothing), and replace `v: 'vNEXT'` there with the bare version (`v: '0.161.0'`, no "v"). The owner
   reads these in the game after an update: they are the only window into development they want.
3. `npm run build` and the affected tests (`npx vitest run --changed origin/main`, plus the scenario tests of the
   systems touched) must pass; the full suite runs on GitHub for every PR and gates the merge. Economy or sim touched: run the diag and sanity-check prices and gold flows.
4. Commit (message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), push, `gh pr create` with a
   short generic title (e.g. `v0.5.0: new content`), wait for checks, `gh pr merge --squash --delete-branch`.
   If PRs cannot be opened or merged from this environment, push the tested commit to main directly.
5. Check that the deploy run on main succeeded; if not, fix it immediately.
Never force-push main. Never leave main broken. Remove worktrees when done.
Deleting a remote branch: the cloud git proxy refuses `git push --delete`, so use the REST API instead:
`gh api -X DELETE repos/KingMoule/jeu_myst-re/git/refs/heads/feat/<name>`. Delete each merged branch right after its
merge, and your claim branch at the very end (after its `chore: session end` commit). If even that fails, leave them
(step 0.3 ignores finished branches).

## 6. Time box (NIGHT)
Start no new item after ~40 minutes. By ~55 minutes everything is merged or abandoned (abandoned remote branches
deleted). A smaller finished feature beats a big half-done one.

## 7. Final message
Last git action: push an empty `chore: session end` commit to your claim branch (or merge it in a PR whose last
commit is that), so the next session's guard does not wait on you.

Update docs/SPRINT.md with what shipped (in the PR of your last item, or a small docs PR).

A short summary: versions shipped.
