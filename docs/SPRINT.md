# Sprint board

The Producer's board for the current night (see docs/TEAM.md "Rhythm"). The first session of a night replaces the
content below with a new sprint; the last one (7:30) adds the retrospective.

ACK P8-ee55dc6 | reviewed by Codex | #393 at 5bcb8b7 deployed, studio plan and evidence checks used | physical phones, listening, unprompted sessions and interrupted restore still open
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
- ACK P5-e01077f | reviewed by the local lead (Opus 5.6) | accepted: town art v1 kept whole, FPS round two rebased on it | open: visual QA of the combined build (running), save stalls and the DIFFERENT restart at high --folk (server QA), 1440p

## Sprint 2026-12-22 (night of Dec 21 -> 22, America/Toronto)
No open player report at planning time; main green at v0.210.0. The local session holds S3.5b and S3.6b (claims on the
roadmap): no `homestead.ts` or `server/` work from the cloud tonight. Older boards and retrospectives: git history.

Goals (owner priority -> role):
1. Linked loops and livelier adventurers: ML3 follow-up, adventurers find and sell cuttings -> gameplay-programmer. *01:34 session*
2. Content, solo middle levels (retrospective of 2026-12-20, first pick) -> world-builder. *01:34 session*
3. Polish, UI: pinned skill saved, phone toasts, quest marker label, a Chronicle headline -> ui-ux-designer. *01:34 session*
4. QA hunt on v0.207-v0.210 and tonight's merges -> qa-tester. *each session*
5. Tools: `release.mjs` works from cloud sessions (REST only) -> orchestrator. *01:34 session*
6. Later sessions: bounties by affix and a t4 band (arpg), sellers answer a bargain's thanks (sim), Save diet 2, FPS.

Hand-off still open: ML4 working works on `wip/works2` (10 failures in the full suite, see the roadmap).

## Shipped
- 01:34 session (06:34 UTC): #399 (goal 5, `release.mjs` over REST, proved by merging itself), v0.212.0 in one combined
  release (goal 2: the Keeping Pool; goal 3: Polish UI 4; goal 4: QA 13, two small defects fixed). QA's gate on the pool
  failed first and found a real spawn flaw, live since Old Rootgrubber. The merge waited for #398 (the server's launch) at
  the local session's request.
- **Hand-off (goal 1, not shipped):** ML3 slice 2 on branch `feat/cuttings2` (plan docs/design/ml3-cuttings2.md): the
  loop, its 7 scenarios and the trading post row are done. It moves the simhash on purpose (full 655f9b4e, core 24fb5128
  on v0.210.0), so the solo pins must be recorded again. Left: rebase on main after #398; re-record s33-save, s34b-save,
  s34c-save, s35-save and qa_s34c (their `*_LIVE` values only on the Windows PC); about 300 test files never ran on it; a QA
  gate; a shot of the post; the release alone in its own PR. `qa-recent2` was moved from seed 4242 to 4243 there: QA to confirm.
- Lessons: a change to `state.ts` or `places.ts` makes `--changed` nearly the full suite (337 of 373 files): plan one
  combined release an hour, not several. Check open PRs of the local session before merging: each merge costs it a CI run.
- Lesson on local checks in the cloud: three `prepare` runs of 14 minutes were lost to this release. A new world gen step
  touches tests far from it: run every test that builds a world first (`grep -lE "new World\(|places" tests`, 2 minutes).
  Timing budgets fail under four workers: `release.mjs` now gives cloud containers GitHub's slack.
- 11:34 session (UTC): goal 1 finished (ML3 slice 2) with Polish UI 5 and a QA gate, one combined release (v0.214.0; the "alone in its own PR" advice was dropped: no file in common, and the pins show nothing but the slice moved the sim).
- Lesson: a feature that moves the sim on purpose does not need its pins recorded again. Take it out in the test instead (`tests/before-ml3.ts`): the old pins hold and prove the rest did not move.
- Its first full local run failed 4 tests (two by design, a seed-lucky staging, one more pinned file) and pushed the release past 7:30.
- Left for the next night's planning: the retrospective (critics playtest of v0.210 to tonight), goal 6.
