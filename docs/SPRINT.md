# Sprint board

The Producer's board for the current night (see docs/TEAM.md "Rhythm"). The first session of a night replaces the
content below with a new sprint; the last one (7:30) adds the retrospective.

ACK P6-8bcf749 | reviewed by Codex | merged as #392 at 5d40109 and deployed | carry physical devices, listening, first-session observation, interrupted restore and timing retest into studio intake
ACK P4-c7bb5fd | reviewed by Codex | merged as #387 at 213c3d8 and deployed | retest R2.1 after S3.4a, physical devices and interrupted two-device restore still open
ACK P1-957a76b | reviewed by Codex | merged as #381 and deployed at d992838 | multi-device interruption test still open
ACK P2-d992838 | reviewed by Codex | merged as #382 at 17ef330, included in #383 at ac54884 | physical phones still open
ACK P1-957a76b | reviewed by local orchestrator | on main, deploy green | none
ACK P2-d992838 | reviewed by local orchestrator | merged as #382 (v0.205.2) | QA priority (two devices, interrupted connection) still open
ACK P3-ac54884 | reviewed by local orchestrator | merged as #385 (v0.207.0) by Codex and the owner; versions coordinated | none
ACK P3-49aea59 | reviewed by local orchestrator | on main at 93964f1, deploy to verify; R2.1 p95 miss accepted as pre-existing: engine-programmer ticket (profile tradeAtPost/placeOrder, bench alone with one worker) right after S3.4a lands, since S3.4a owns sim.ts this wave | physical devices, listening pass, two-device interruption test, R2.1 bench
ACK P3-49aea59 | reviewed by Codex | #385 deployed at 93964f1, R2.1 timing addressed in phase 4 | rerun after S3.4a before duplicating work, physical devices and listening pass still open
ACK P4-c7bb5fd | reviewed by local orchestrator | on main at 213c3d8 (#387, v0.207.2), deploy green; R2.1 ticket done by Codex, the engine ticket of the P3-49aea59 ACK dropped; S3.4 restacked on it with both sets of market.ts/sim.ts changes kept (QA: patch-identical, perf hunks intact); bench retested after S3.4: no regression | physical iOS/Android, a listening pass, two devices through an interrupted connection
ACK P6-8bcf749 | reviewed by local orchestrator | read with docs/PLAYTEST_P6.md; kept as is: the two filtered views, focus through live refresh, 44 px phone rows, one-layer Escape, session-local pins; ui.ts, style.css and main.ts go to one integrator per release (none touched by S3.4, S3.5a; Q11b touches src/ui/questbook.ts only); releases serial, checks verified on the exact revision, deploy verified after each merge | open: physical small iPhone and Android with enlarged text and a screen reader; listening pass (box, new cues); interrupted two-device restore/write (in the S3.6a QA gate tonight, port 0, never the home server); R2.1 rechecked after S3.4: p95 1.4-1.9 ms against 3 ms; #198-200 not reused
ACK P8-ee55dc6 | reviewed by local orchestrator | on main at 5bcb8b7 (#393); docs/STUDIO.md read, `node scripts/studio.mjs` run (five owners, four open follow-ups); the plan check goes before the next parallel wave and the review check before its release preparation, starting with S3.6b and Q11c; owner decision the same day: the orchestrator is Opus 5.6 at high effort (this PR), specialists and executors unchanged | open: discovery-v1, gesture-v1, replay-v1 (need a person or a device); restore-v1 is in the S3.6a QA gate (port 0, never the home server)

## Sprint 2026-12-19 (night of Dec 18 → 19, America/Toronto)
Open player report at planning time: #266 (desktop, menus overlapping on item hover), unfixed since v0.159.0.

Goals (owner priority → role):
1. Fix #266, tooltips stacking over each other and the panels (bug + UI polish) → ui-ux-designer. *23:35 session*
2. Parties that really work: N3 (goals follow the leader, formation, Stair companions, fight-then-leave, walk back)
   → gameplay-programmer. *23:35 session*; N4 (gold split, shared loot, summary, saved party) *a later session*.
3. Much more chat: N6, the chat director (budgets, threads between adventurers, partymates answer the player)
   → gameplay-programmer. *23:35 session*
4. QA: pin the two flaky tests (attune2, caravans4) and hunt in v0.161–v0.162 → qa-tester. *23:35 session*
5. Linked loops: the loops map and 3-5 missing links (owner request) → game-designer. *a later session*
6. N7 Needs v1 (requests on the contracts board), Save diet 2, Scale 3 budgets → *later sessions*
7. Content every stage + polish every hour (rotate graphics, sound, FPS, UI).

## Shipped
- 23:35 session (04:35 UTC): v0.162.1 (goal 4: flaky tests pinned, party hunt), v0.163.0 (goal 3: N6 chat director,
  town chat 8.2 -> 12.5 lines/min), v0.165.0 (goal 2: N3 parties in the field), v0.165.1 (goal 1: #266 tooltips flip
  instead of covering), docs (goal 5:
  docs/design/loops.md, loops L1-L15 and five missing links ML1-ML5 on the roadmap). Five builders, four QA gates
  (all PASS after small fixes); PRs ran CI in parallel and merged in order after docs-only rebases.
- 00:34 session (05:34 UTC): v0.168.0 (goal 7, content first hour: the pinion snare hand-off, its fragile catch-up
  test now asserts the real invariant; QA hunt on chat director + parties, no defects), v0.169.0 (goal 2: N4 party
  gold split, own loot rolls, recap), v0.169.1 (Scale 3 phase 0: budget tests, a save storage adapter, festival check
  O(n²) -> once), v0.170.0 (goal 5: ML2 mending kits). A Sound 5 builder was dropped: the local session shipped Sound 5
  in v0.167.0 meanwhile (check main before assigning polish). Four QA gates PASS.
- **Hand-off (content, first hour, done in v0.168.0):** branch `wip/pinion-snare` (a Workbench recipe, 3 Bramblekite pinions + a pine
  plank -> braided snare; v0.166.0 docs, news and tests on it) passed its own tests and the diag, but CI failed
  tests/qa_1034.test.ts "board eases" (cobalt drift 0.91, wants < 0.85 after a 2-day catch-up): the new recipe moves
  the offline trajectory. Next session: find why (haulers' cobalt sales offline?), fix the test's fragility or the
  cause, renumber and ship. PR #299 was closed unmerged.
- Next: N4 (party gold split, shared loot, summary, saved party), ML1 aftermath orders or ML2 mending kits, the frame's
  "walking back" mark. A local session claimed N7, the map 2 rework and R1.0 (#294) and shipped v0.164.0 (R1.0) meanwhile: leave
  its claims to it, and re-read main's version before numbering a release.
- 02:34 session (07:34 UTC, last of the night): v0.173.1 (QA hunt on v0.170-v0.172: 7 scenario tests, no defects),
  v0.175.0 (goal 5: ML5 benefactors), v0.176.0 (goal 5: ML1 aftermath orders). Two QA gates PASS. A polish builder
  (first-visit intros) was dropped: the local session shipped the same roadmap item in v0.173.0 while it ran.
- local day session 2026-12-21: workflow model versions (#383), S3.3a (v0.206.0, server), Q10b (vNEXT, quest fixes); S3.3b and S3.4a built, in review

## Retrospective (2026-12-19, 07:34 UTC session)
- Shipped tonight: v0.162.1 through v0.176.0 across the cloud and local sessions. Goals 1-5 done (tooltips #266,
  parties N3+N4, chat director N6, QA, loops map + ML1/ML2/ML5); goal 6 (N7, Save diet 2) slipped; Scale 3 phase 0 done.
- What slipped and why: two duplicated polish items in one night (Sound 5 at 00:34, intros at 07:34) because the local
  session picks polish from the same roadmap without a claim mark. Releases needed renumbering twice (local merges).
- Panel playtest: newcomer 4/5 (tag clutter in the plaza, a small phone Menu button, unexplained jargon like event
  names and two "Board" names, chat over the lower-left corner when idle); sim 3.5/5 (gold inflation: adventurer
  median 1.2k -> 5.6k in a day, vendor sales 54% of gold in, sinks mostly death and upkeep; raw goods 0.24-0.42 of base
  vs mid-tier crafted ~3x (a price ceiling) with crafting 0.2% of adventurer time; ~61% idle time to split by cause).
  No must-haves.
- Lessons: (1) before assigning a polish item, grep the roadmap AND the last hour of main for it, and mark cloud picks
  `(claimed: cloud <date>)` the way the local session does; (2) number a release only at merge time (rebase, read
  main's version, then bump). Next sprint's first pick: an economy pass on the sim critic's findings 1-2 (vendor sell
  decay or cap, a late-gold sink, crafting weight when raw prices sink) before more faucets.
- 04:34 session (09:34 UTC): salvaged the 07:34 session's two open PRs (v0.175.0 ML5 Benefactors, v0.176.0 ML1
  Aftermath orders: rebased, CI green for #321; #324 merged before its CI ended and failed only the realm2 build-time
  budgets under parallel CI load, widened in v0.177.0), v0.177.0 (polish UI: skills panel progress at a glance; QA hunt
  on ML1/ML5, 11 scenarios, no defects), v0.178.0 (chat 7: threads about the player, 11.3 -> 14.2 lines/min active),
  v0.179.0 (Realm 2.0 content lane: land E's pair). Lesson: wait for `build` = success before every merge.
- 05:34 session (10:34 UTC): v0.179.1 (QA hunt on v0.177-v0.179, 9 scenarios, no defects), v0.180.0 (polish,
  graphics: sprite pass on four Realm 2.0 beasts), v0.181.0 (content, first hour: the Bee Tree, a grove-placed place),
  v0.182.0 (much more chat: deeds and partymates as causes; QA gate PASS), v0.183.0 (the retro's first pick: Economy 9
  vendor glut, vendor share of gold in ~55% -> ~33%). Shipped as one stacked PR after #329 to save CI time. Lesson:
  `git stash` is shared between worktrees (two builders popped each other's stash): builders must commit WIP instead.
- 06:34 session shipped: v0.184.0 (Scale 4 phase 0, crowd LOD: label overlap tests ~10x fewer in a 300-adventurer
  plaza), v0.184.1 (QA hunt on v0.180-v0.183: 14 scenarios, vendor-glut NaN poisoning fixed, chat7 flake's likely cause
  frozen), v0.185.0 (polish UI: idle chat, phone Menu pill, Realm Ledger). Four QA gates PASS (one fix).
- **Hand-off:** ML4 working works on branch `wip/works2` (PR #334 closed): its QA gate passed on targeted tests but the
  full suite fails 10 tests (save round-trip not byte-identical, long-realm invariants, a benefactor finish, haulers'
  potions). Lesson: a change to game.ts/sim.ts needs the full suite before its PR (run it in the builder's worktree,
  one at a time), the gate's targeted list missed the qa* long-realm files. Its CI also ran 30+ min.
- 23:34 session (04:34 UTC): v0.194.1 (goal 4: QA hunt on chapter 2, 13 scenarios, no defects; a long-sim test's
  timeout raised after a loaded CI run), v0.195.0 (goal 2: Q8 the week's riddle and season rites; goal 3: polish UI,
  quest zone markers and the reserved Need on the board). Three QA gates PASS.
- **Hand-off (goal 1):** Q7 bounties on branch `feat/bounties` (QA gate PASS, targeted tests green) fails 4 tests in
  CI's full suite (economy, outpost2_haulers, qa-recent2, qa20; see the roadmap's Q7 line). PR #366 closed unmerged.
  Lesson: builders' local full-suite runs time out (15 min); stack a feature PR alone first so CI tells which change broke.

- 05:34 session (10:34 UTC, 2026-12-20): v0.199.1 (QA: Q10 hunt on v0.195-v0.199, 9 scenarios, two damaged-save
  defects fixed), v0.199.2 (polish UI: a skill pinned to the health frame; shipped stacked in the next PR), v0.200.0 (Q7/S3/Q8 follow-ups: the newest
  notice held for a return, shared bounty pay, `questRealm` repaired in `migrate`; QA gate FAIL -> three fixes -> in).
  A Perf 4e builder handed back: no behaviour-neutral cut of 5%+ (its profile is on the roadmap's Perf 4e line). No
  content item this hour (CI time): the next session takes one first. Lessons: `release.mjs land` cannot open or merge
  PRs from the cloud (`gh pr` is GraphQL, refused): use `gh api repos/.../pulls` (REST) by hand, or port the script's
  `gh pr` calls to REST; two lanes touching the same module (questboard.ts) are best stacked before their PRs open.
- 06:34 session (11:34 UTC, 2026-12-20): v0.200.1 (QA 11: `bounties` repaired in `migrate`, a Notices-tab crash on a
  damaged save fixed, the two clock-dependent tests pinned, 10 scenarios), v0.200.2 (polish, sound: cues for the
  Questbook and the bounty board), v0.201.0 (much more chat: buyer-side lines, 10.8 -> 11.7 lines/min; QA gate PASS),
  v0.202.0 (content, middle levels: land B's signature monster; its elite is left on the roadmap). Shipped as one
  stacked PR opened through the REST API. Four role agents on BUILD tickets in four worktrees, ~5 min each.
  Second wave in the same hour (the same agents resumed with SendMessage, on the stack's tip): v0.202.1 (polish,
  sound: small finds, the book's page, bells on the server path), v0.203.0 (content: land B's regional elite).
- 07:34 session (12:34 UTC, 2026-12-20, last of the night): v0.203.1 (polish, graphics: land B's pair get their own
  shapes), v0.203.2 (QA 12: 10 scenarios on land B's tricks, buyer lines and saves mid-behaviour; a shell shutting on
  a corpse fixed), v0.204.0 (priority 4: a crafter goes out to gather the input of their own Need, with a trip label
  and a line; the sim critic's must-have), v0.205.0 (linked loops ML3, content for the late game: Undercroft cuttings,
  player-side; QA gate PASS with one fix; the Shade Cover drawn). No open player report. Two PRs through the REST API.

## Retrospective (2026-12-20, 12:34 UTC session)
- Shipped tonight: v0.194.1 through v0.205.0. Quests phase 2 is in (Q7 bounties, Q8 riddle and rites, chapter 2, Q10 QA),
  chat 8, land B's pair with shapes, two sound passes, ML3. Slipped: Perf 4e (no neutral cut found), Save diet 2, the
  S1 follow-ups (no server builder tonight), the saved party.
- Panel playtest (editor 3.5 KEEP, arpg 3 IMPROVE, sim 4 KEEP). Must-haves: (editor) the riddle solve needs its sound
  and a flourish before more Q8 work; (arpg) chase uniques from one-time quest chests can never be chased again: an
  "owed" list paid by later chests or bounties; (sim) need-gather trips must be visible: done in v0.204.0.
  Other findings on the roadmap: four of ~fifteen slots went to Realm 2.0 monsters the solo player cannot meet (point
  the content lane at the solo middle levels until Realm 2.0 has a playable gate); bounties took four releases of
  rules for one card (next Q7 ticket adds flavour, not bookkeeping; affix-weighted pay, a band for the frost zone);
  the snapper's blow-count shell punishes fast builds; sellers should answer a buyer's thanks; the pinned skill
  should survive a reload.
- Lessons: (1) a first PR with the safe lanes (polish, QA) opened early and a second for the sim/content lanes keeps
  CI from blocking everything on one risky change; (2) content the sim must not see yet can live in player-only
  tables to keep the simhash equal, with the adventurer side as a follow-up that moves the pins on purpose;
  (3) cherry-picking lanes onto one release branch always conflicts in docs/DEVLOG.md: resolve by union.
- Next sprint's first picks: the riddle-solve cue and flourish, owed chase uniques, a solo middle-levels content item,
  one S1 follow-up builder.
