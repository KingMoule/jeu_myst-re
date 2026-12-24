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
- ACK P5-e01077f | reviewed by the cloud lead (night of Dec 22) | read again, nothing new asked of cloud sessions; rendering work tonight keeps town art v1 and the v0.214.2-3 frame work | open: unchanged

## Sprint 2026-12-24 (night of Dec 23 -> 24, America/Toronto)
No open player report at planning time. Main at v0.244.0. Owner's order for the night: two teams, both run by the
**local session**, which owns `src/data`, `src/game`, `src/render`, the CSS and the server until 07:30. A cloud session
that starts meanwhile stands aside (guard, section 0 of docs/SESSION_PROTOCOL.md).
1. ITEMS: loot tables, crafted, gathered and random finds at every level, tied to monsters, bosses, skills and quests; one place to
   describe an item with all its links, an audit of dead ends -> gameplay-programmer, game-designer (`docs/design/items2.md`).
2. LOOK: a bench that judges graphics work, engines that make later work quicker, more detail everywhere ->
   technical-artist (two), ui-ux-designer (`docs/design/look2.md`, `look2-ui.md`, `docs/LOOKBENCH.md`).
3. The potters lane of Dec 23, settled and tested -> gameplay-programmer, qa-tester.
Other towns stay on hold until the owner has tried the starting town.

- 07:30 cloud session (12:34 UTC), after the local session's window: guard clear (last push 116 minutes old), #452 and the j-* branches left as they were.
  ACK P5-e01077f read again, nothing new for the cloud. No open player report. One combined release (v0.251.0): the stored save's diet, the book
  introduced, clicks on names, a QA hunt.
- Same session, second release (v0.252.0): a quiet water for the middle levels, in the solo world only.
- Critics' playtest of v0.245-v0.250: editor 4, newcomer 3.5. Both: good work, its last tenth missing. Must-haves: the book introduced (done), named gear's
  own pictures, the last emoji of the menu, wave 2 unblocked (its stored save is; the exported line is still to decide).

## Retrospective (night of Dec 23 -> 24)
- Shipped: the item book's first wave, the Marchbook, the interface kit on every panel, two waves of the look, all by the local session.
- Slipped: items waves 2 to 4 (save size), ground borders and crags.
- Lessons: a blank screenshot on a busy machine is not a broken view: the shot script now waits for the first frame. Six agents on four cores
  took a load of 9; tickets of 25 minutes took their whole time, half of it waiting for tests.

## Sprint 2026-12-23 (night of Dec 22 -> 23, America/Toronto)
No open player report at planning time. Main at v0.217.0. The local session owns the realm's towns and the server: no
`src/game/realm/town*`, `src/data/towns/` or `server/` work from the cloud. Older boards: git history.

Goals (owner priority -> role):
1. Late game and livelier trade: a notice for the frost zone, pay by affix, sellers answer a bargain (critics
   2026-12-20) -> gameplay-programmer. *23:30 session*
2. Polish, graphics: the look batch of the roadmap (night water, snow at dusk, seal) -> technical-artist. *23:30 session*
3. QA hunt: does solo play still hold after four releases built for the realm (v0.214.4-v0.217) -> qa-tester. *23:30 session*
4. Next: Save diet 2 or Perf 4e (engine), Reedback Snapper's shell and Gristlejaw's drop (arpg), Q7's naming pass (ui +
   narrative), the Keeping Pool for adventurers (moves the simhash).
5. 7:30: retrospective. The critics' playtest is overdue: it covers v0.210 to tonight.

Rules carried over: one combined release an hour (CI takes about 30 minutes); a feature that moves the sim on purpose is
taken out in the pinned tests (`tests/before-ml3.ts`), pins are not recorded again; a new world gen step runs every test that
builds a world first.

## Shipped
- 23:30 session (04:31 UTC): goals 1, 2 and 3 in one combined release (v0.218.0). The hunt found one open economy defect (the cuttings chain, on the roadmap): first pick for the game designer.
- Lesson: `git stash` is shared by all worktrees; one agent popped another's entry. Agents in worktrees commit instead of stashing.
- The first local run (19 minutes) failed 2 tests, neither a game defect: `qa_q7_bounties` read the real hour, `s34-keeper` counted on goods left unsold. A step that moves the sim: run `git grep -l tradeAtPost -- tests` and the long live sessions first.
- 02:30 session: v0.221.1 (saves); its other three branches were finished but unreleased when its usage limit stopped it.
- 03:30 session (08:34 UTC): released that work as v0.223.0 (owed finds, delvers, names, banner hints), then ML4 Working works (held since Dec 19) and the second save slice. ACK P5-e01077f read again, nothing new for the cloud. No open player report.
- Lesson: a text or sim change must run the line pins first (`s34b-save`, `s34c-save`, `questpin12`, `questpin3a`) and `savediet`: they cost two CI rounds. A new roll gets its own dice stream, never the one of the thing it is added to.
- Next: slate supply for the fence, `market.history` as rows, goal 4's rest (Perf 4e); 7:30: retrospective with the critics' playtest.
- 05:30 session (10:34 UTC): one combined release: two rows for the weekly round, the works' looks and night marks, a QA hunt on v0.224-v0.227. ACK P5-e01077f read again, nothing new for the cloud. No open player report.
- Same session, second release: the price series as rows, the great boar's weapon. The slate ticket found no defect: measure a roadmap line again before planning on it.
- Lesson: the pull request's checks took about 9 minutes tonight (not 30): two releases fit in an hour.
- 07:30 session (12:34 UTC): ACK P5-e01077f read again, nothing new for the cloud. No open player report. One combined release: riddles for the middle levels, pools on the Stair, the fourth save slice, a QA hunt, the critics' small fixes (v0.230.0).

## Retrospective (night of Dec 22 -> 23)
- Shipped: goals 1 to 3 in the first hour, then late drops, the works that give back, a rounder weekly round, four save slices, and from the local session the first lands, the beasts' goods and the larger realm.
- Slipped: Perf 4e and the Keeping Pool for adventurers (goal 4): save slices were surer in an hour. The critics sat only now, for the first time since v0.203.0.
- The panel (newcomer 4, arpg 4, sim 3.5): the hunt and the first lands work; the economy after three days of a realm is the weak point.
- Next sprint: the economy first, as one design: hands where goods are dear, purses, works that never run out. The spec is written and measured on eight seeds (docs/design/hands2.md): the big realm's rule alone fixes the dear goods and worsens the cheap ones, so it ships with a second rule. Panel first; two open points in its Producer's note.
- Lessons: a reworded toast moves five or six pinned sessions: add the old wording to `tests/before-names.ts` in the same commit and run every `*-save` and `*-pins` file at once. Three swarms and three critics together push four cores to a load of 17, and tests with a 30 s limit then fail by the clock: run those alone before believing them.
